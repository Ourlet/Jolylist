import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildStructuredProposal,
  type ComparedOffer,
  type PurchaseProposal,
} from "@/lib/concierge";
import { findComparableOffers } from "@/lib/merchant-catalog";
import { sourceVerifiedOffersForGift } from "@/lib/product-sourcing";
import {
  isSafeHttpsProductUrl,
  safeFetchPublicHtml,
  sanitizePromptText,
} from "@/lib/security";

export const PRICE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export interface CompareGiftInput {
  listId: string;
  listTitle: string;
  giftId: string;
  giftTitle: string;
  merchant: string;
  priceCents: number;
  externalUrl?: string | null;
  ean?: string | null;
}

function isAmazonDomainUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  return /(?:^|\.|\/\/)(?:www\.)?amazon\.[a-z.]{2,6}(?:\/|$|:)/i.test(rawUrl);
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

const TITLE_STOP_WORDS = new Set([
  "pour",
  "avec",
  "sans",
  "dans",
  "chez",
  "des",
  "les",
  "une",
  "mon",
  "mes",
  "jeu",
  "jeux",
  "jouet",
  "jouets",
  "coffret",
  "kit",
  "set",
  "pack",
  "cadeau",
  "cadeaux",
]);

const ACCESSORY_KEYWORDS = [
  "recharge",
  "recharges",
  "accessoire",
  "accessoires",
  "boite vide",
  "housse",
  "housses",
  "etui",
  "etuis",
  "pile",
  "piles",
  "piece detachee",
  "pieces detachees",
  "autocollant",
  "autocollants",
  "sticker",
  "stickers",
  "porte-cles",
  "porte cles",
  "miniature",
  "notice",
  "cable",
  "cables",
  "coque",
];

const BOT_WALL_PATTERNS = [
  /just a moment/i,
  /attention required/i,
  /access denied/i,
  /captcha/i,
  /robot check/i,
  /403 forbidden/i,
  /enable javascript and cookies/i,
];

function normalizeCompareText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function extractSignificantTokens(normalized: string): string[] {
  return Array.from(
    new Set(
      normalized
        .split(" ")
        .filter((tok) => tok.length >= 3 && !TITLE_STOP_WORDS.has(tok))
    )
  );
}

function parsePriceNumber(raw: unknown): number | undefined {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 && raw < 50_000
      ? Math.round(raw * 100) / 100
      : undefined;
  }
  if (typeof raw !== "string") return undefined;
  const cleaned = raw
    .replace(/[\s\u00A0]/g, "")
    .replace(/€/g, "")
    .replace(",", ".");
  const match = cleaned.match(/(\d+(?:\.\d{1,2})?)/);
  if (!match) return undefined;
  const num = Number.parseFloat(match[1]);
  if (!Number.isFinite(num) || num <= 0 || num >= 50_000) return undefined;
  return Math.round(num * 100) / 100;
}

function isAcceptableCurrency(rawCurrency: unknown): boolean {
  if (typeof rawCurrency !== "string" || !rawCurrency.trim()) return true;
  return rawCurrency.trim().toUpperCase() === "EUR";
}

function extractOfferPriceFromNode(offerNode: unknown): number | undefined {
  if (!offerNode || typeof offerNode !== "object") return undefined;
  const obj = offerNode as Record<string, unknown>;
  if (!isAcceptableCurrency(obj.priceCurrency)) return undefined;

  const direct = parsePriceNumber(obj.price ?? obj.lowPrice);
  if (direct !== undefined) return direct;

  const specs = Array.isArray(obj.priceSpecification)
    ? obj.priceSpecification
    : obj.priceSpecification && typeof obj.priceSpecification === "object"
      ? [obj.priceSpecification]
      : [];

  for (const rawSpec of specs) {
    if (!rawSpec || typeof rawSpec !== "object") continue;
    const spec = rawSpec as Record<string, unknown>;
    if (!isAcceptableCurrency(spec.priceCurrency)) continue;
    const specPrice = parsePriceNumber(spec.price ?? spec.minPrice);
    if (specPrice !== undefined) return specPrice;
  }
  return undefined;
}

function extractProductFromJsonLd(html: string): {
  title?: string;
  price?: number;
  inStockConfirmed: boolean;
} {
  const lowerHtml = html.toLowerCase();
  let searchPos = 0;

  while (searchPos < lowerHtml.length) {
    const startIdx = lowerHtml.indexOf("<script", searchPos);
    if (startIdx < 0) break;
    const openEnd = lowerHtml.indexOf(">", startIdx);
    if (openEnd < 0) break;
    const closeIdx = lowerHtml.indexOf("</script>", openEnd + 1);
    if (closeIdx < 0) break;

    searchPos = closeIdx + 9;
    const openTag = lowerHtml.slice(startIdx, openEnd + 1);
    if (!openTag.includes("application/ld+json")) continue;

    const jsonText = html.slice(openEnd + 1, closeIdx);
    if (jsonText.length > 200_000) continue;

    try {
      const raw = JSON.parse(jsonText) as unknown;
      const queue: unknown[] = Array.isArray(raw) ? raw.slice(0, 500) : [raw];
      let head = 0;
      while (head < queue.length && head < 500) {
        const node = queue[head];
        head += 1;
        if (!node || typeof node !== "object") continue;
        const obj = node as Record<string, unknown>;
        if (Array.isArray(obj["@graph"]) && queue.length < 500) {
          const remaining = 500 - queue.length;
          for (const g of (obj["@graph"] as unknown[]).slice(0, remaining)) {
            queue.push(g);
          }
        }
        const typeVal = obj["@type"];
        const isProduct =
          typeVal === "Product" ||
          (Array.isArray(typeVal) && typeVal.includes("Product"));
        if (!isProduct) continue;

        const title =
          typeof obj.name === "string" && obj.name.trim()
            ? obj.name.trim()
            : undefined;

        const rawOffers = Array.isArray(obj.offers)
          ? obj.offers
          : obj.offers
            ? [obj.offers]
            : [];

        const inStockPrices: number[] = [];
        const otherAvailablePrices: number[] = [];
        for (const o of rawOffers.slice(0, 50)) {
          const p = extractOfferPriceFromNode(o);
          if (p === undefined) continue;
          const avail =
            o && typeof o === "object"
              ? String((o as Record<string, unknown>).availability ?? "")
              : "";
          if (/(outofstock|discontinued|soldout)/i.test(avail)) {
            continue;
          }
          if (/instock/i.test(avail)) {
            inStockPrices.push(p);
          } else if (!avail) {
            otherAvailablePrices.push(p);
          }
        }

        if (inStockPrices.length > 0) {
          return {
            title,
            price: Math.min(...inStockPrices),
            inStockConfirmed: true,
          };
        }
        if (otherAvailablePrices.length > 0) {
          return {
            title,
            price: Math.min(...otherAvailablePrices),
            inStockConfirmed: false,
          };
        }

        return { title, inStockConfirmed: false };
      }
    } catch {
      // Ignorer un bloc JSON-LD malformé
    }
  }
  return { inStockConfirmed: false };
}

function readMetaAttribute(tag: string, attrName: string): string | null {
  const re = new RegExp(
    `(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,
    "i"
  );
  const m = tag.match(re);
  return (m?.[1] ?? m?.[2] ?? "").trim() || null;
}

function extractMetaTagPrice(html: string): number | undefined {
  const metaMatches = html.matchAll(/<meta\b[^>]{1,600}>/gi);
  let priceAmount: number | undefined;
  let itempropPrice: number | undefined;

  for (const m of metaMatches) {
    const tag = m[0];
    const key = (
      readMetaAttribute(tag, "property") ??
      readMetaAttribute(tag, "name") ??
      ""
    ).toLowerCase();
    const itemprop = (readMetaAttribute(tag, "itemprop") ?? "").toLowerCase();
    const content = readMetaAttribute(tag, "content");
    if (!content) continue;

    if (
      key === "product:price:currency" ||
      key === "og:price:currency" ||
      itemprop === "pricecurrency"
    ) {
      if (!isAcceptableCurrency(content)) {
        return undefined;
      }
      continue;
    }

    if (
      priceAmount === undefined &&
      (key === "product:price:amount" || key === "og:price:amount")
    ) {
      const parsed = parsePriceNumber(content);
      if (parsed !== undefined) priceAmount = parsed;
      continue;
    }

    if (itempropPrice === undefined && itemprop === "price") {
      const parsed = parsePriceNumber(content);
      if (parsed !== undefined) itempropPrice = parsed;
    }
  }

  return priceAmount ?? itempropPrice;
}

function extractHtmlTitle(html: string): string | null {
  let ogTitle = "";
  for (const m of html.matchAll(/<meta\b[^>]{1,600}>/gi)) {
    const prop = (readMetaAttribute(m[0], "property") ?? "").toLowerCase();
    if (prop === "og:title") {
      ogTitle = readMetaAttribute(m[0], "content") ?? "";
      if (ogTitle) break;
    }
  }
  const titleMatch = html.match(/<title\b[^>]{0,200}>([\s\S]{0,400}?)<\/title>/i);
  const raw = ogTitle || titleMatch?.[1] || "";
  const clean = sanitizePromptText(raw.replace(/<[^>]{0,200}>/g, " "), 200);
  return clean || null;
}

/**
 * Extrait le prix réel en EUR depuis un bloc JSON-LD `schema.org/Product` confirmé `InStock`
 * sur une page non-Amazon.
 */
export function extractVerifiedJsonLdPriceFromHtml(
  html: string,
  url?: string
): number | undefined {
  if (url && isAmazonDomainUrl(url)) {
    return undefined;
  }
  const ld = extractProductFromJsonLd(html);
  if (
    ld.inStockConfirmed &&
    ld.price !== undefined &&
    Number.isFinite(ld.price) &&
    ld.price > 0 &&
    ld.price < 50_000
  ) {
    return ld.price;
  }
  return undefined;
}

/**
 * Extrait le prix réel en EUR depuis les données structurées d'une page produit non-Amazon
 * (JSON-LD `schema.org/Product` puis balises meta). Ne scrape jamais Amazon.
 */
export function extractStructuredPriceFromHtml(
  html: string,
  url?: string
): number | undefined {
  if (url && isAmazonDomainUrl(url)) {
    return undefined;
  }
  const ldPrice = extractProductFromJsonLd(html).price;
  if (ldPrice !== undefined && Number.isFinite(ldPrice) && ldPrice > 0 && ldPrice < 50_000) {
    return ldPrice;
  }
  const metaPrice = extractMetaTagPrice(html);
  if (metaPrice !== undefined && Number.isFinite(metaPrice) && metaPrice > 0 && metaPrice < 50_000) {
    return metaPrice;
  }
  return undefined;
}

function isPageCoherentWithGift(
  giftTitle: string,
  pageTitle: string | null,
  pagePrice: number | undefined,
  targetPriceEuros: number
): boolean {
  if (!pageTitle) return true;
  const giftNorm = normalizeCompareText(giftTitle);
  const pageNorm = normalizeCompareText(pageTitle);
  if (!pageNorm) return true;

  const effectivePrice = pagePrice ?? targetPriceEuros;
  const hasForeignAccessoryKeyword = ACCESSORY_KEYWORDS.some(
    (kw) => pageNorm.includes(kw) && !giftNorm.includes(kw)
  );
  if (hasForeignAccessoryKeyword && effectivePrice < targetPriceEuros * 0.65) {
    return false;
  }

  const giftTokens = extractSignificantTokens(giftNorm);
  const pageTokens = extractSignificantTokens(pageNorm);
  if (giftTokens.length >= 1 && pageTokens.length >= 1) {
    let shared = 0;
    for (const gt of giftTokens) {
      if (
        pageTokens.some(
          (pt) =>
            pt === gt ||
            (gt.length >= 5 && pt.includes(gt)) ||
            (pt.length >= 5 && gt.includes(pt))
        )
      ) {
        shared += 1;
      }
    }
    if (shared === 0) return false;
    if (giftTokens.length >= 3 && shared / giftTokens.length < 0.35) {
      return false;
    }
  }

  return true;
}

/**
 * Vérifie directement la page marchande cible (JSON-LD `Product` / balises meta `price:amount`)
 * et rejette les pages d'accessoires ou les prix anormalement bas non prouvés.
 */
async function verifyOfferOnTargetPage(
  offer: ComparedOffer,
  giftTitle: string,
  targetPriceEuros: number
): Promise<ComparedOffer | null> {
  if (!offer.url) {
    if (offer.priceEuros > 0 && offer.priceEuros < targetPriceEuros * 0.45) {
      return null;
    }
    return {
      ...offer,
      priceVerified: false,
      verifiedAt: null,
    };
  }

  // Conformité Amazon Partenaires : ne jamais scraper amazon.* pour en extraire un prix
  if (isAmazonDomainUrl(offer.url)) {
    return {
      merchant: offer.merchant || "Amazon",
      priceEuros: 0,
      url: offer.url,
      inStock: true,
      priceVerified: false,
      verifiedAt: null,
    };
  }

  try {
    const fetched = await safeFetchPublicHtml(offer.url, 4500, 450_000, 3, {
      requireHttpsOnly: true,
    });
    if (fetched.ok && fetched.html) {
      const ld = extractProductFromJsonLd(fetched.html);
      const pageTitle = ld.title || extractHtmlTitle(fetched.html);
      const isBotWall =
        Boolean(pageTitle) &&
        BOT_WALL_PATTERNS.some((pat) => pat.test(pageTitle!));

      if (!isBotWall) {
        const structuredPrice =
          ld.price ??
          extractStructuredPriceFromHtml(
            fetched.html,
            fetched.finalUrl || offer.url
          );
        if (
          !isPageCoherentWithGift(
            giftTitle,
            pageTitle,
            structuredPrice ?? offer.priceEuros,
            targetPriceEuros
          )
        ) {
          return null;
        }

        if (
          ld.inStockConfirmed &&
          ld.price !== undefined &&
          Number.isFinite(ld.price) &&
          ld.price > 0 &&
          ld.price < 50_000
        ) {
          if (targetPriceEuros > 1 && ld.price < targetPriceEuros * 0.25) {
            return null;
          }
          const verifiedAt = new Date().toISOString();
          return {
            ...offer,
            priceEuros: ld.price,
            priceVerified: true,
            verifiedAt,
          };
        }
      }
    }
  } catch {
    // Basculer en mode lien non vérifié ci-dessous
  }

  if (offer.priceEuros > 0 && offer.priceEuros < targetPriceEuros * 0.45) {
    return null;
  }

  return {
    ...offer,
    priceVerified: false,
    verifiedAt: null,
  };
}

function sortOffersByVerification(offers: ComparedOffer[]): ComparedOffer[] {
  return [...offers].sort((a, b) => {
    const aVerified = a.priceVerified === true && a.inStock !== false ? 0 : 1;
    const bVerified = b.priceVerified === true && b.inStock !== false ? 0 : 1;
    if (aVerified !== bVerified) return aVerified - bVerified;
    return a.priceEuros - b.priceEuros;
  });
}

function normalizeCachedOffers(rawOffers: unknown): {
  offers: ComparedOffer[];
  hasLegacyUnverifiedSchema: boolean;
} {
  if (!Array.isArray(rawOffers)) {
    return { offers: [], hasLegacyUnverifiedSchema: false };
  }
  const clean: ComparedOffer[] = [];
  let hasLegacyUnverifiedSchema = false;

  for (const item of rawOffers) {
    if (!item || typeof item !== "object") continue;
    const raw = item as {
      merchant?: unknown;
      priceEuros?: unknown;
      url?: unknown;
      inStock?: unknown;
      isRecommended?: unknown;
      priceVerified?: unknown;
      verifiedAt?: unknown;
    };
    if (typeof raw.priceVerified !== "boolean") {
      hasLegacyUnverifiedSchema = true;
    }
    const merchant = sanitizePromptText(raw.merchant, 60);
    const priceEuros = Number(raw.priceEuros);
    const isVerified = raw.priceVerified === true;
    if (
      !merchant ||
      !Number.isFinite(priceEuros) ||
      (isVerified ? priceEuros <= 0 : priceEuros < 0)
    ) {
      continue;
    }
    clean.push({
      merchant,
      priceEuros: Math.round(priceEuros * 100) / 100,
      url: isSafeHttpsProductUrl(raw.url) ?? null,
      inStock: raw.inStock !== false,
      ...(raw.isRecommended && isVerified ? { isRecommended: true } : {}),
      priceVerified: isVerified,
      verifiedAt: typeof raw.verifiedAt === "string" ? raw.verifiedAt : null,
    });
  }
  return {
    offers: sortOffersByVerification(clean),
    hasLegacyUnverifiedSchema,
  };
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

  const { offers: rawNormalizedCached, hasLegacyUnverifiedSchema } =
    normalizeCachedOffers(rawCachedOffers);
  const cachedOffers = rawNormalizedCached.filter(
    (o) =>
      o.priceVerified !== true ||
      priceEuros <= 1 ||
      o.priceEuros >= priceEuros * 0.25
  );
  const hasVerifiedCachedOffer = cachedOffers.some(
    (o) => o.priceVerified === true && o.inStock !== false && o.priceEuros > 0
  );
  if (
    cachedRow &&
    cachedOffers.length > 0 &&
    !hasLegacyUnverifiedSchema &&
    hasVerifiedCachedOffer
  ) {
    const verifiedInStock = cachedOffers.filter(
      (o) => o.priceVerified === true && o.inStock !== false && o.priceEuros > 0
    );
    const bestOffer =
      verifiedInStock.find((o) => o.isRecommended) ??
      verifiedInStock[0] ??
      cachedOffers[0];
    const bestPriceCents = verifiedInStock[0]
      ? Math.max(100, Math.round(verifiedInStock[0].priceEuros * 100))
      : 0;
    const savingsEuros =
      bestPriceCents > 0 && bestPriceCents < safePriceCents
        ? Math.round(safePriceCents - bestPriceCents) / 100
        : 0;
    const nowIso = new Date().toISOString();

    const agentLogDetail =
      verifiedInStock.length > 0
        ? `Offres récentes vérifiées (${verifiedInStock.length}/${cachedOffers.length} boutique(s) confirmée(s)).`
        : `Liens boutiques prêts (${cachedOffers.length} boutique(s) comparée(s)).`;
    const proposal: PurchaseProposal = {
      checkedAt: nowIso,
      source: "price-cache-24h",
      recommendedMerchant: bestOffer?.merchant ?? input.merchant,
      recommendedPriceEuros: bestOffer?.priceEuros ?? priceEuros,
      recommendedUrl: bestOffer?.url ?? input.externalUrl ?? null,
      savingsEuros,
      stockConfirmed: bestOffer ? bestOffer.inStock !== false : true,
      badge:
        verifiedInStock.length > 0 ? "Prix vérifiés" : "Boutiques comparées",
      agentLogDetail,
      offers: cachedOffers,
    };

    await Promise.all([
      supabaseAdmin
        .from("gifts")
        .update({
          compared_offers_json: cachedOffers,
          best_price_cents: bestPriceCents > 0 ? bestPriceCents : null,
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
        badge:
          verifiedInStock.length > 0 ? "Prix vérifiés" : "Liens marchands",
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

  // 2. Cache miss : Option B (`public.merchant_offers` Awin par EAN ou titre strict) puis repli unifié/n8n
  let source = "concierge-fallback";
  let n8nData: N8nPurchaseAgentResponse | null = null;

  const catalogOffers = await findComparableOffers({
    ean: input.ean ?? null,
    title: input.giftTitle,
    referencePriceCents: safePriceCents,
    currency: "EUR",
  });

  const nowIso = new Date().toISOString();
  const safeCallerUrl = isSafeHttpsProductUrl(input.externalUrl) ?? null;

  let finalOffers: ComparedOffer[] = [];
  let rawProposal: PurchaseProposal;

  if (catalogOffers.length > 0) {
    source = "merchant-catalog";
    const mergedOffers: ComparedOffer[] = [...catalogOffers];
    const hasCallerMerchant = mergedOffers.some(
      (o) => o.merchant.toLowerCase() === input.merchant.trim().toLowerCase()
    );
    if (!hasCallerMerchant && safeCallerUrl && input.merchant.trim()) {
      mergedOffers.push({
        merchant: input.merchant,
        priceEuros: isAmazonDomainUrl(safeCallerUrl) ? 0 : priceEuros,
        url: safeCallerUrl,
        inStock: true,
        priceVerified: false,
        verifiedAt: null,
      });
    }
    finalOffers = sortOffersByVerification(mergedOffers).map((o) => ({
      ...o,
      isRecommended: false,
    }));
    const bestCatalog = catalogOffers[0];
    rawProposal = {
      checkedAt: nowIso,
      source,
      recommendedMerchant: bestCatalog.merchant,
      recommendedPriceEuros: bestCatalog.priceEuros,
      recommendedUrl: bestCatalog.url,
      savingsEuros: 0,
      stockConfirmed: true,
      badge: "Prix vérifiés",
      agentLogDetail: `Offres certifiées catalogue Awin (${catalogOffers.length} boutique(s) en stock) pour « ${input.giftTitle} ».`,
      offers: finalOffers,
    };
  } else {
    const unified = await sourceVerifiedOffersForGift({
      giftTitle: input.giftTitle,
      targetPriceEuros: priceEuros,
      ean: input.ean ?? null,
      supabaseClient: supabaseAdmin,
    });

    const verifiedUnified = await Promise.all(
      unified.offers.map((offer) =>
        offer.priceVerified
          ? Promise.resolve(offer)
          : verifyOfferOnTargetPage(offer, input.giftTitle, priceEuros)
      )
    );
    const cleanedUnified = sortOffersByVerification(
      verifiedUnified.filter((o): o is ComparedOffer => Boolean(o))
    );
    const verifiedUnifiedCount = cleanedUnified.filter(
      (o) => o.priceVerified === true && o.inStock !== false
    ).length;

    const webhookUrl = process.env.N8N_PURCHASE_AGENT_WEBHOOK_URL?.trim();
    const hasN8nWebhook = Boolean(
      webhookUrl && !webhookUrl.includes("votre-instance-n8n")
    );

    if (
      verifiedUnifiedCount >= 2 ||
      (cleanedUnified.length >= 1 && !hasN8nWebhook)
    ) {
      source = "unified-sourcing";
      const mergedOffers: ComparedOffer[] = [...cleanedUnified];
      const hasParentMerchant = mergedOffers.some(
        (o) => o.merchant.toLowerCase() === input.merchant.trim().toLowerCase()
      );
      if (!hasParentMerchant && input.merchant.trim()) {
        mergedOffers.push({
          merchant: input.merchant,
          priceEuros: isAmazonDomainUrl(safeCallerUrl) ? 0 : priceEuros,
          url: safeCallerUrl,
          inStock: true,
          priceVerified: false,
          verifiedAt: null,
        });
      }
      finalOffers = sortOffersByVerification(mergedOffers).map((o) => ({
        ...o,
        isRecommended: false,
      }));
      const bestUnified =
        finalOffers.find((o) => o.priceVerified === true) ?? finalOffers[0];
      rawProposal = {
        checkedAt: nowIso,
        source,
        recommendedMerchant: bestUnified?.merchant ?? input.merchant,
        recommendedPriceEuros: bestUnified?.priceEuros || priceEuros,
        recommendedUrl: bestUnified?.url ?? safeCallerUrl,
        savingsEuros: 0,
        stockConfirmed: true,
        badge:
          verifiedUnifiedCount > 0 ? "Prix vérifiés" : "Boutiques comparées",
        agentLogDetail:
          verifiedUnifiedCount > 0
            ? `Offres vérifiées en temps réel (${verifiedUnifiedCount} boutique(s) certifiée(s)) pour « ${input.giftTitle} ».`
            : `Liens marchands trouvés (${finalOffers.length} boutique(s)) pour « ${input.giftTitle} ».`,
        offers: finalOffers,
      };
    } else {
      if (hasN8nWebhook && webhookUrl) {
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
            signal: AbortSignal.timeout(25000),
          });

          if (upstream.ok) {
            n8nData = (await upstream.json()) as N8nPurchaseAgentResponse;
            source = "n8n-purchase-agent";
          }
        } catch {
          // Repli propre si le serveur n8n est indisponible
        }
      }

      rawProposal = buildStructuredProposal({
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

      // Vérification réelle sur les pages cibles (JSON-LD Product InStock uniquement, jamais Amazon)
      const verifiedResults = await Promise.all(
        rawProposal.offers.map((offer) =>
          verifyOfferOnTargetPage(offer, input.giftTitle, priceEuros)
        )
      );
      const mergedByMerchant = new Map<string, ComparedOffer>();
      for (const offer of [
        ...cleanedUnified,
        ...verifiedResults.filter((o): o is ComparedOffer => Boolean(o)),
      ]) {
        const key = offer.merchant.toLowerCase();
        const prev = mergedByMerchant.get(key);
        if (
          !prev ||
          (offer.priceVerified && !prev.priceVerified) ||
          (offer.priceVerified === prev.priceVerified &&
            offer.priceEuros < prev.priceEuros)
        ) {
          mergedByMerchant.set(key, { ...offer, isRecommended: false });
        }
      }

      const filteredOffers = sortOffersByVerification(
        Array.from(mergedByMerchant.values())
      );

      if (cleanedUnified.length > 0 && source !== "n8n-purchase-agent") {
        source = "unified-sourcing";
      }

      // Toujours conserver au moins l'offre parent d'origine en secours si toutes ont été filtrées
      finalOffers =
        filteredOffers.length > 0
          ? filteredOffers
          : [
              {
                merchant: input.merchant,
                priceEuros: isAmazonDomainUrl(safeCallerUrl) ? 0 : priceEuros,
                url: safeCallerUrl,
                inStock: true,
                priceVerified: false,
                verifiedAt: null,
              },
            ];
    }
  }

  const firstVerifiedIdx = finalOffers.findIndex(
    (o) => o.priceVerified === true && o.inStock !== false && o.priceEuros > 0
  );
  if (firstVerifiedIdx >= 0) {
    finalOffers[firstVerifiedIdx] = {
      ...finalOffers[firstVerifiedIdx],
      isRecommended: true,
    };
  }

  const verifiedInStock = finalOffers.filter(
    (o) => o.priceVerified === true && o.inStock !== false && o.priceEuros > 0
  );
  const bestOffer =
    verifiedInStock[0] ?? finalOffers[0];
  const bestPriceCents = verifiedInStock[0]
    ? Math.max(100, Math.round(verifiedInStock[0].priceEuros * 100))
    : 0;
  const savingsEuros =
    bestPriceCents > 0 && bestPriceCents < safePriceCents
      ? Math.round(safePriceCents - bestPriceCents) / 100
      : 0;

  const proposal: PurchaseProposal = {
    ...rawProposal,
    checkedAt: nowIso,
    recommendedMerchant: bestOffer?.merchant ?? input.merchant,
    recommendedPriceEuros: bestOffer?.priceEuros ?? priceEuros,
    recommendedUrl: bestOffer?.url ?? input.externalUrl ?? null,
    savingsEuros,
    stockConfirmed: bestOffer ? bestOffer.inStock !== false : true,
    badge:
      verifiedInStock.length > 0 ? "Prix vérifiés" : "Boutiques comparées",
    offers: finalOffers,
  };

  // Ne mettre en cache mutualisé QUE les offres issues du catalogue Awin, du sourcing unifié ou de l'agent n8n et vérifiées,
  // jamais les données fournies par l'appelant (`defaultUrl` / `targetPriceEuros`).
  const cacheableOffers: ComparedOffer[] = (() => {
    if (
      source !== "merchant-catalog" &&
      source !== "unified-sourcing" &&
      (source !== "n8n-purchase-agent" || !n8nData)
    ) {
      return [];
    }

    return finalOffers.filter(
      (o) =>
        o.priceVerified === true &&
        Boolean(o.url) &&
        (!safeCallerUrl || o.url !== safeCallerUrl)
    );
  })();

  const upsertPriceCache = async () => {
    if (cacheableOffers.length === 0) return;

    const cacheVerified = cacheableOffers.filter(
      (o) => o.priceVerified === true && o.inStock !== false && o.priceEuros > 0
    );
    const cacheBestPriceCents = cacheVerified[0]
      ? Math.max(100, Math.round(cacheVerified[0].priceEuros * 100))
      : null;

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
        best_price_cents: bestPriceCents > 0 ? bestPriceCents : null,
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
      badge:
        verifiedInStock.length > 0 ? "Prix vérifiés" : "Boutiques comparées",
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
  const { data: initialGifts, error: giftsErr } = await supabaseAdmin
    .from("gifts")
    .select("id, title, merchant, price_cents, external_url, ean")
    .eq("list_id", listId)
    .in("status", ["available", "funding"])
    .order("position", { ascending: true })
    .limit(10);

  let gifts = initialGifts;
  if (
    giftsErr &&
    (giftsErr.code === "42703" || /does not exist|column/i.test(giftsErr.message))
  ) {
    const legacy = await supabaseAdmin
      .from("gifts")
      .select("id, title, merchant, price_cents, external_url")
      .eq("list_id", listId)
      .in("status", ["available", "funding"])
      .order("position", { ascending: true })
      .limit(10);
    gifts = (legacy.data ?? []).map((row) => ({ ...row, ean: null }));
  }

  const rows = gifts ?? [];
  if (rows.length === 0) {
    return { count: 0 };
  }

  const deadline = Date.now() + 40_000;
  const concurrency = Math.min(3, rows.length);
  let cursor = 0;
  let fulfilledCount = 0;

  async function worker() {
    while (cursor < rows.length) {
      if (Date.now() >= deadline) break;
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
          ean: typeof row.ean === "string" ? row.ean : null,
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
