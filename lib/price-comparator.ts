import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildStructuredProposal,
  type ComparedOffer,
  type PurchaseProposal,
} from "@/lib/concierge";
import { isSafeHttpsProductUrl, sanitizePromptText } from "@/lib/security";

export const PRICE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export interface CompareGiftInput {
  listId: string;
  listTitle: string;
  giftId: string;
  giftTitle: string;
  merchant: string;
  priceCents: number;
  externalUrl?: string | null;
}

export interface CompareGiftResult {
  ok: boolean;
  fromCache: boolean;
  source: string;
  proposal: PurchaseProposal;
  offers: ComparedOffer[];
  bestPriceCents: number;
  savingsEuros: number;
  updatedAt: string;
}

interface N8nPurchaseAgentResponse {
  verifiedMerchant?: unknown;
  verifiedPriceEuros?: unknown;
  verifiedUrl?: unknown;
  stockConfirmed?: unknown;
  badge?: unknown;
  agentLogDetail?: unknown;
  comparedOffers?: unknown;
}

/**
 * Normalise un titre de produit pour obtenir une clé de cache stable (insensible aux accents,
 * à la casse et à la ponctuation).
 */
export function normalizePriceCacheKey(title: string): {
  cacheKey: string;
  normalizedTitle: string;
} {
  const normalizedTitle = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  const effectiveTitle = normalizedTitle || title.trim().toLowerCase();
  const cacheKey = createHash("sha256")
    .update(effectiveTitle, "utf8")
    .digest("hex");

  return {
    cacheKey,
    normalizedTitle: effectiveTitle,
  };
}

function normalizeCachedOffers(rawOffers: unknown): ComparedOffer[] {
  if (!Array.isArray(rawOffers)) return [];
  const clean: ComparedOffer[] = [];
  for (const item of rawOffers) {
    if (!item || typeof item !== "object") continue;
    const raw = item as {
      merchant?: unknown;
      priceEuros?: unknown;
      url?: unknown;
      inStock?: unknown;
      isRecommended?: unknown;
    };
    const merchant = sanitizePromptText(raw.merchant, 60);
    const priceEuros = Number(raw.priceEuros);
    if (!merchant || !Number.isFinite(priceEuros) || priceEuros <= 0) continue;
    clean.push({
      merchant,
      priceEuros: Math.round(priceEuros * 100) / 100,
      url: isSafeHttpsProductUrl(raw.url) ?? null,
      inStock: raw.inStock !== false,
      ...(raw.isRecommended ? { isRecommended: true } : {}),
    });
  }
  return clean.sort((a, b) => a.priceEuros - b.priceEuros);
}

/**
 * Compare les prix multi-marchands pour un cadeau en consultant d'abord
 * `public.product_price_cache` (TTL 24h) avant d'invoquer l'Agent 2 n8n.
 * Met à jour `gifts` (`compared_offers_json`, `best_price_cents`, `offers_updated_at`)
 * sans modifier `gifts.status`.
 */
export async function compareGiftPricesWithCache(
  supabaseAdmin: SupabaseClient,
  input: CompareGiftInput
): Promise<CompareGiftResult> {
  const safePriceCents = Math.max(100, Math.round(input.priceCents));
  const priceEuros = safePriceCents / 100;
  const { cacheKey, normalizedTitle } = normalizePriceCacheKey(input.giftTitle);
  const cutoffIso = new Date(Date.now() - PRICE_CACHE_TTL_MS).toISOString();

  // 1. Lecture du cache mutualisé < 24h (double compatibilité normalized_key / cache_key)
  interface CachedPriceRow {
    offers_json?: unknown;
    compared_offers_json?: unknown;
    best_price_cents?: unknown;
    updated_at?: unknown;
  }

  const cachedRow: CachedPriceRow | null = await (async () => {
    const { data: dualCached, error: dualCacheErr } = await supabaseAdmin
      .from("product_price_cache")
      .select("offers_json, compared_offers_json, best_price_cents, updated_at")
      .or(`normalized_key.eq.${cacheKey},cache_key.eq.${cacheKey}`)
      .gte("updated_at", cutoffIso)
      .maybeSingle();

    if (dualCacheErr) {
      const { data: legacyCached } = await supabaseAdmin
        .from("product_price_cache")
        .select("offers_json, best_price_cents, updated_at")
        .eq("cache_key", cacheKey)
        .gte("updated_at", cutoffIso)
        .maybeSingle();
      return (legacyCached as CachedPriceRow | null) ?? null;
    }
    return (dualCached as CachedPriceRow | null) ?? null;
  })();

  const rawCachedOffers =
    Array.isArray(cachedRow?.compared_offers_json) &&
    cachedRow.compared_offers_json.length > 0
      ? cachedRow.compared_offers_json
      : cachedRow?.offers_json;

  const cachedOffers = normalizeCachedOffers(rawCachedOffers);
  if (cachedRow && cachedOffers.length > 0) {
    const inStockOffers = cachedOffers.filter((o) => o.inStock !== false);
    const bestOffer =
      cachedOffers.find((o) => o.isRecommended) ??
      inStockOffers[0] ??
      cachedOffers[0];
    const lowestEuros =
      inStockOffers[0]?.priceEuros ?? cachedOffers[0]?.priceEuros ?? priceEuros;
    const computedBestCents = Math.max(100, Math.round(lowestEuros * 100));
    const bestPriceCents =
      typeof cachedRow.best_price_cents === "number" && cachedRow.best_price_cents > 0
        ? Math.min(cachedRow.best_price_cents, computedBestCents)
        : computedBestCents;
    const savingsEuros =
      bestPriceCents < safePriceCents
        ? Math.round(safePriceCents - bestPriceCents) / 100
        : 0;
    const nowIso = new Date().toISOString();

    const agentLogDetail = `Offres récentes vérifiées (${cachedOffers.length} boutique(s) comparée(s)).`;
    const proposal: PurchaseProposal = {
      checkedAt: nowIso,
      source: "price-cache-24h",
      recommendedMerchant: bestOffer?.merchant ?? input.merchant,
      recommendedPriceEuros: bestOffer?.priceEuros ?? lowestEuros,
      recommendedUrl: bestOffer?.url ?? input.externalUrl ?? null,
      savingsEuros,
      stockConfirmed: bestOffer ? bestOffer.inStock !== false : true,
      badge: "Prix vérifiés",
      agentLogDetail,
      offers: cachedOffers,
    };

    await Promise.all([
      supabaseAdmin
        .from("gifts")
        .update({
          compared_offers_json: cachedOffers,
          best_price_cents: bestPriceCents,
          offers_updated_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", input.giftId)
        .eq("list_id", input.listId),
      supabaseAdmin.from("agent_logs").insert({
        list_id: input.listId,
        gift_id: input.giftId,
        status: "done",
        title: `Comparatif instantané : ${input.giftTitle}`,
        detail: agentLogDetail,
        badge: "Prix récents",
      }),
    ]);

    return {
      ok: true,
      fromCache: true,
      source: "price-cache-24h",
      proposal,
      offers: cachedOffers,
      bestPriceCents,
      savingsEuros,
      updatedAt: nowIso,
    };
  }

  // 2. Cache miss : appel Agent 2 n8n si configuré (repli propre sinon)
  let source = "concierge-fallback";
  let n8nData: N8nPurchaseAgentResponse | null = null;

  const webhookUrl = process.env.N8N_PURCHASE_AGENT_WEBHOOK_URL?.trim();
  if (webhookUrl && !webhookUrl.includes("votre-instance-n8n")) {
    try {
      const upstream = await fetch(webhookUrl, {
        method: "POST",
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          ...(process.env.N8N_WEBHOOK_SECRET
            ? { "x-cadeaubot-secret": process.env.N8N_WEBHOOK_SECRET }
            : {}),
        },
        body: JSON.stringify({
          listId: input.listId,
          listTitle: input.listTitle,
          giftId: input.giftId,
          giftTitle: input.giftTitle,
          merchant: input.merchant,
          priceEuros,
          externalUrl: input.externalUrl ?? null,
        }),
        signal: AbortSignal.timeout(50000),
      });

      if (upstream.ok) {
        n8nData = (await upstream.json()) as N8nPurchaseAgentResponse;
        source = "n8n-purchase-agent";
      }
    } catch {
      // Repli propre si le serveur n8n est indisponible
    }
  }

  const proposal = buildStructuredProposal({
    giftTitle: input.giftTitle,
    targetPriceEuros: priceEuros,
    defaultMerchant: input.merchant,
    defaultUrl: input.externalUrl ?? null,
    source,
    verifiedMerchant: n8nData?.verifiedMerchant ?? input.merchant,
    verifiedPriceEuros: n8nData?.verifiedPriceEuros ?? priceEuros,
    verifiedUrl: n8nData?.verifiedUrl ?? input.externalUrl ?? null,
    stockConfirmed: n8nData?.stockConfirmed ?? true,
    badge: n8nData?.badge ?? "Prix comparés",
    agentLogDetail: n8nData?.agentLogDetail,
    comparedOffers: n8nData?.comparedOffers,
  });

  const inStockOffers = proposal.offers.filter(
    (o) => o.inStock !== false && o.priceEuros > 0
  );
  const lowestPriceEuros =
    inStockOffers[0]?.priceEuros ?? proposal.offers[0]?.priceEuros ?? priceEuros;
  const bestPriceCents = Math.max(100, Math.round(lowestPriceEuros * 100));
  const savingsEuros =
    bestPriceCents < safePriceCents
      ? Math.round(safePriceCents - bestPriceCents) / 100
      : 0;
  const nowIso = new Date().toISOString();

  const safeCallerUrl = isSafeHttpsProductUrl(input.externalUrl) ?? null;

  // Ne mettre en cache mutualisé QUE les offres vérifiées retournées par l'agent n8n,
  // jamais les données fournies par l'appelant (`defaultUrl` / `targetPriceEuros`).
  const cacheableOffers: ComparedOffer[] = (() => {
    if (source !== "n8n-purchase-agent" || !n8nData) return [];

    const byMerchant = new Map<string, ComparedOffer>();
    const addVerified = (
      rawMerchant: unknown,
      rawPrice: unknown,
      rawUrl: unknown,
      inStock = true,
      isRecommended = false
    ) => {
      const cleanMerchant = sanitizePromptText(rawMerchant, 60);
      const numericPrice = Number(rawPrice);
      const cleanUrl = isSafeHttpsProductUrl(rawUrl) ?? null;
      if (
        !cleanMerchant ||
        !Number.isFinite(numericPrice) ||
        numericPrice <= 0 ||
        !cleanUrl ||
        (safeCallerUrl && cleanUrl === safeCallerUrl)
      ) {
        return;
      }
      const key = cleanMerchant.toLowerCase();
      if (!byMerchant.has(key)) {
        byMerchant.set(key, {
          merchant: cleanMerchant,
          priceEuros: Math.round(numericPrice * 100) / 100,
          url: cleanUrl,
          inStock,
          ...(isRecommended ? { isRecommended: true } : {}),
        });
      }
    };

    if (Array.isArray(n8nData.comparedOffers)) {
      for (const raw of n8nData.comparedOffers) {
        if (!raw || typeof raw !== "object") continue;
        const candidate = raw as {
          merchant?: unknown;
          priceEuros?: unknown;
          price?: unknown;
          url?: unknown;
          inStock?: unknown;
        };
        addVerified(
          candidate.merchant,
          candidate.priceEuros ?? candidate.price,
          candidate.url,
          candidate.inStock !== false,
          false
        );
      }
    }

    addVerified(
      n8nData.verifiedMerchant,
      n8nData.verifiedPriceEuros,
      n8nData.verifiedUrl,
      n8nData.stockConfirmed !== false,
      true
    );

    return Array.from(byMerchant.values()).sort(
      (a, b) => a.priceEuros - b.priceEuros
    );
  })();

  const upsertPriceCache = async () => {
    if (cacheableOffers.length === 0) return;

    const cacheInStock = cacheableOffers.filter(
      (o) => o.inStock !== false && o.priceEuros > 0
    );
    const cacheLowest =
      cacheInStock[0]?.priceEuros ?? cacheableOffers[0]?.priceEuros ?? priceEuros;
    const cacheBestPriceCents = Math.max(100, Math.round(cacheLowest * 100));

    const { error: dualErr } = await supabaseAdmin
      .from("product_price_cache")
      .upsert(
        {
          normalized_key: cacheKey,
          title: normalizedTitle,
          compared_offers_json: cacheableOffers,
          cache_key: cacheKey,
          normalized_title: normalizedTitle,
          offers_json: cacheableOffers,
          best_price_cents: cacheBestPriceCents,
          updated_at: nowIso,
        },
        { onConflict: "cache_key" }
      );

    if (dualErr) {
      await supabaseAdmin.from("product_price_cache").upsert(
        {
          cache_key: cacheKey,
          normalized_title: normalizedTitle,
          offers_json: cacheableOffers,
          best_price_cents: cacheBestPriceCents,
          updated_at: nowIso,
        },
        { onConflict: "cache_key" }
      );
    }
  };

  await Promise.all([
    upsertPriceCache(),
    supabaseAdmin
      .from("gifts")
      .update({
        compared_offers_json: proposal.offers,
        best_price_cents: bestPriceCents,
        offers_updated_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", input.giftId)
      .eq("list_id", input.listId),
    supabaseAdmin.from("agent_logs").insert({
      list_id: input.listId,
      gift_id: input.giftId,
      status: "done",
      title: `Comparatif multi-marchands : ${input.giftTitle}`,
      detail: proposal.agentLogDetail,
      badge: "Prix comparés",
    }),
  ]);

  return {
    ok: true,
    fromCache: false,
    source,
    proposal,
    offers: proposal.offers,
    bestPriceCents,
    savingsEuros,
    updatedAt: nowIso,
  };
}

/**
 * Lance la comparaison multi-marchands (avec cache 24h) sur tous les cadeaux
 * ouverts (`available` ou `funding`) d'une liste.
 */
export async function compareAvailableListGifts(
  supabaseAdmin: SupabaseClient,
  listId: string,
  listTitle: string
): Promise<{ count: number }> {
  const { data: gifts } = await supabaseAdmin
    .from("gifts")
    .select("id, title, merchant, price_cents, external_url")
    .eq("list_id", listId)
    .in("status", ["available", "funding"])
    .order("position", { ascending: true });

  const rows = gifts ?? [];
  if (rows.length === 0) {
    return { count: 0 };
  }

  const concurrency = Math.min(3, rows.length);
  let cursor = 0;
  let fulfilledCount = 0;

  async function worker() {
    while (cursor < rows.length) {
      const row = rows[cursor];
      cursor += 1;
      if (!row) continue;
      try {
        await compareGiftPricesWithCache(supabaseAdmin, {
          listId,
          listTitle,
          giftId: String(row.id),
          giftTitle: sanitizePromptText(row.title, 140) || "Cadeau",
          merchant: sanitizePromptText(row.merchant, 80) || "Boutique partenaire",
          priceCents: Number(row.price_cents ?? 100),
          externalUrl: isSafeHttpsProductUrl(row.external_url) ?? null,
        });
        fulfilledCount += 1;
      } catch {
        // Poursuivre sur les cadeaux suivants
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return { count: fulfilledCount };
}
