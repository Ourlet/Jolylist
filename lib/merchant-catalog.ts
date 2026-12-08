import type { ComparedOffer } from "@/lib/concierge";
import { areProductTitlesSimilar, normalizeMatchText } from "@/lib/product-sourcing";
import { isSafeHttpsProductUrl, sanitizePromptText } from "@/lib/security";
import { getSupabaseAdminClient } from "@/lib/stripe";

const ACTIVE_CATALOG_CACHE_TTL_MS = 5 * 60_000;

let activeCatalogCache: { value: boolean; expiresAt: number } | null = null;

const EXCLUDED_CATALOG_RE =
  /\b(?:occasion|d['’]occasion|reconditionn[ée]s?|seconde\s+main|second\s+hand|refurbished|pi[èe]ces?\s+d[ée]tach[ée]es?|bo[îi]te\s+vide|notice\s+seule)\b/i;

const CATALOG_ACCESSORY_KEYWORDS = [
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
  "notice",
  "cable",
  "cables",
  "coque",
];

export interface MerchantCatalogOffer {
  id: string;
  source: string;
  merchantId: string;
  merchantName: string;
  ean: string | null;
  title: string;
  brand: string | null;
  category: string | null;
  description: string | null;
  priceCents: number;
  rrpCents: number | null;
  deliveryCents: number;
  totalPriceCents: number;
  currency: string;
  inStock: boolean;
  imageUrl: string | null;
  affiliateUrl: string;
  lastSeenAt: string;
  similarityScore: number;
}

interface RawMerchantOfferRow {
  id?: unknown;
  source?: unknown;
  merchant_id?: unknown;
  merchant_name?: unknown;
  ean?: unknown;
  title?: unknown;
  brand?: unknown;
  category?: unknown;
  description?: unknown;
  price_cents?: unknown;
  rrp_cents?: unknown;
  delivery_cents?: unknown;
  total_price_cents?: unknown;
  currency?: unknown;
  in_stock?: unknown;
  image_url?: unknown;
  affiliate_url?: unknown;
  last_seen_at?: unknown;
  similarity_score?: unknown;
}

function normalizeEanDigits(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 14) return null;
  return digits;
}

function buildTrigrams(text: string): Set<string> {
  const padded = `  ${text} `;
  const set = new Set<string>();
  for (let i = 0; i <= padded.length - 3; i += 1) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

/**
 * Calcule une similarité trigramme (style `pg_trgm`) entre deux titres normalisés.
 */
function computeTitleTrigramSimilarity(rawA: string, rawB: string): number {
  const a = normalizeMatchText(rawA);
  const b = normalizeMatchText(rawB);
  if (!a || !b) return 0;
  if (a === b) return 1;

  const triA = buildTrigrams(a);
  const triB = buildTrigrams(b);
  if (triA.size === 0 || triB.size === 0) return 0;

  let shared = 0;
  for (const t of triA) {
    if (triB.has(t)) shared += 1;
  }

  const union = triA.size + triB.size - shared;
  return union > 0 ? shared / union : 0;
}

function mapRawMerchantOffer(
  raw: RawMerchantOfferRow
): MerchantCatalogOffer | null {
  if (!raw || raw.in_stock !== true) return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const title = sanitizePromptText(raw.title, 200);
  const merchantName = sanitizePromptText(raw.merchant_name, 80);
  const affiliateUrl = isSafeHttpsProductUrl(raw.affiliate_url);
  if (!id || !title || !merchantName || !affiliateUrl) return null;
  if (EXCLUDED_CATALOG_RE.test(title)) return null;

  const priceCents = Number(raw.price_cents);
  const deliveryCents = Math.max(0, Number(raw.delivery_cents ?? 0));
  const computedTotal = Number(raw.total_price_cents ?? priceCents + deliveryCents);
  if (
    !Number.isFinite(priceCents) ||
    priceCents <= 0 ||
    !Number.isFinite(computedTotal) ||
    computedTotal <= 0
  ) {
    return null;
  }

  const rrpRaw = raw.rrp_cents !== null && raw.rrp_cents !== undefined
    ? Number(raw.rrp_cents)
    : null;
  const rrpCents =
    rrpRaw !== null && Number.isFinite(rrpRaw) && rrpRaw > computedTotal
      ? Math.round(rrpRaw)
      : null;

  const imageUrl = isSafeHttpsProductUrl(raw.image_url) ?? null;

  return {
    id,
    source: typeof raw.source === "string" ? raw.source : "awin",
    merchantId: typeof raw.merchant_id === "string" ? raw.merchant_id : "",
    merchantName,
    ean: normalizeEanDigits(typeof raw.ean === "string" ? raw.ean : null),
    title,
    brand: raw.brand ? sanitizePromptText(raw.brand, 80) || null : null,
    category: raw.category ? sanitizePromptText(raw.category, 80) || null : null,
    description: raw.description
      ? sanitizePromptText(raw.description, 400) || null
      : null,
    priceCents: Math.round(priceCents),
    rrpCents,
    deliveryCents: Math.round(deliveryCents),
    totalPriceCents: Math.round(computedTotal),
    currency:
      typeof raw.currency === "string" && raw.currency.trim()
        ? raw.currency.trim().toUpperCase()
        : "EUR",
    inStock: true,
    imageUrl,
    affiliateUrl,
    lastSeenAt:
      typeof raw.last_seen_at === "string" && raw.last_seen_at.trim()
        ? raw.last_seen_at
        : new Date().toISOString(),
    similarityScore: Number.isFinite(Number(raw.similarity_score))
      ? Number(raw.similarity_score)
      : 0,
  };
}

/**
 * Vérifie (avec cache mémoire de 5 min) si `public.merchant_offers` contient au moins une offre en stock.
 * Renvoie `false` silencieusement tant que la table est vide ou absente.
 */
export async function hasActiveCatalog(): Promise<boolean> {
  const now = Date.now();
  if (activeCatalogCache && now < activeCatalogCache.expiresAt) {
    return activeCatalogCache.value;
  }

  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin) {
    activeCatalogCache = { value: false, expiresAt: now + 60_000 };
    return false;
  }

  try {
    const { data, error } = await supabaseAdmin
      .from("merchant_offers")
      .select("id")
      .eq("in_stock", true)
      .limit(1);

    const hasOffers = !error && Array.isArray(data) && data.length > 0;
    activeCatalogCache = {
      value: hasOffers,
      expiresAt: now + ACTIVE_CATALOG_CACHE_TTL_MS,
    };
    return hasOffers;
  } catch {
    activeCatalogCache = { value: false, expiresAt: now + 60_000 };
    return false;
  }
}

/**
 * Recherche des offres vérifiées dans `public.merchant_offers` via la RPC `search_merchant_offers`,
 * en filtrant les doublons normalisés et les titres à exclure.
 */
export async function searchCatalogOffers(params: {
  query: string;
  maxPriceCents?: number | null;
  currency?: string;
  excludeTitles?: string[];
  limit?: number;
}): Promise<MerchantCatalogOffer[]> {
  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin) return [];

  const cleanQuery = sanitizePromptText(params.query, 150);
  if (cleanQuery.length < 2) return [];

  const safeLimit = Math.max(1, Math.min(Math.round(params.limit ?? 12), 50));
  const safeMaxPrice =
    typeof params.maxPriceCents === "number" &&
    Number.isFinite(params.maxPriceCents) &&
    params.maxPriceCents > 0
      ? Math.round(params.maxPriceCents)
      : null;

  try {
    const { data, error } = await supabaseAdmin.rpc("search_merchant_offers", {
      query_text: cleanQuery,
      max_price_cents: safeMaxPrice,
      currency_filter: (params.currency ?? "EUR").trim().toUpperCase() || "EUR",
      result_limit: Math.min(50, safeLimit * 2),
    });

    if (error || !Array.isArray(data)) return [];

    const excludeList = (params.excludeTitles ?? [])
      .map((t) => sanitizePromptText(t, 120))
      .filter(Boolean);

    const out: MerchantCatalogOffer[] = [];
    for (const raw of data as RawMerchantOfferRow[]) {
      const mapped = mapRawMerchantOffer(raw);
      if (!mapped) continue;
      if (excludeList.some((ex) => areProductTitlesSimilar(mapped.title, ex))) {
        continue;
      }
      if (out.some((existing) => areProductTitlesSimilar(existing.title, mapped.title))) {
        continue;
      }
      out.push(mapped);
      if (out.length >= safeLimit) break;
    }

    return out;
  } catch {
    return [];
  }
}

function computeMedianCents(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Recherche des offres comparables fiables dans `public.merchant_offers` :
 * 1) Par correspondance EAN exacte (`total_price_cents ASC`) -> 100 % fiable.
 * 2) Sinon par similarité trigramme forte (>= 0.55) sur le titre normalisé + filtre anti-aberration [55 %, 180 %].
 */
export async function findComparableOffers(params: {
  ean?: string | null;
  title: string;
  referencePriceCents?: number | null;
  currency?: string;
}): Promise<ComparedOffer[]> {
  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin) return [];

  const cleanCurrency = (params.currency ?? "EUR").trim().toUpperCase() || "EUR";
  const cleanEan = normalizeEanDigits(params.ean);

  // 1. Correspondance exacte EAN (100 % fiable)
  if (cleanEan) {
    try {
      const { data: eanRows, error: eanErr } = await supabaseAdmin
        .from("merchant_offers")
        .select(
          "id, source, merchant_id, merchant_name, ean, title, brand, category, description, price_cents, rrp_cents, delivery_cents, total_price_cents, currency, in_stock, image_url, affiliate_url, last_seen_at"
        )
        .eq("ean", cleanEan)
        .eq("in_stock", true)
        .eq("currency", cleanCurrency)
        .order("total_price_cents", { ascending: true })
        .limit(20);

      if (!eanErr && Array.isArray(eanRows) && eanRows.length > 0) {
        const bestByMerchant = new Map<string, MerchantCatalogOffer>();
        for (const raw of eanRows as RawMerchantOfferRow[]) {
          const mapped = mapRawMerchantOffer(raw);
          if (!mapped) continue;
          const mKey = mapped.merchantName.toLowerCase();
          const prev = bestByMerchant.get(mKey);
          if (!prev || mapped.totalPriceCents < prev.totalPriceCents) {
            bestByMerchant.set(mKey, mapped);
          }
        }

        const sorted = Array.from(bestByMerchant.values()).sort(
          (a, b) => a.totalPriceCents - b.totalPriceCents
        );

        if (sorted.length > 0) {
          return sorted.map((offer, idx) => ({
            merchant: offer.merchantName,
            priceEuros: Math.round(offer.totalPriceCents) / 100,
            url: offer.affiliateUrl,
            inStock: true,
            priceVerified: true,
            verifiedAt: offer.lastSeenAt,
            ...(idx === 0 ? { isRecommended: true } : {}),
          }));
        }
      }
    } catch {
      // Poursuivre sur la voie 2 par titre
    }
  }

  // 2. Correspondance par similarité forte sur le titre normalisé (>= 0.55)
  const cleanTitle = sanitizePromptText(params.title, 150);
  if (cleanTitle.length < 3) return [];

  try {
    const { data: rpcRows, error: rpcErr } = await supabaseAdmin.rpc(
      "search_merchant_offers",
      {
        query_text: cleanTitle,
        max_price_cents: null,
        currency_filter: cleanCurrency,
        result_limit: 24,
      }
    );

    if (rpcErr || !Array.isArray(rpcRows) || rpcRows.length === 0) {
      return [];
    }

    const normTarget = normalizeMatchText(cleanTitle);
    const strongCandidates: MerchantCatalogOffer[] = [];

    for (const raw of rpcRows as RawMerchantOfferRow[]) {
      const mapped = mapRawMerchantOffer(raw);
      if (!mapped) continue;

      const normCand = normalizeMatchText(mapped.title);
      const hasForeignAccessory = CATALOG_ACCESSORY_KEYWORDS.some(
        (kw) => normCand.includes(kw) && !normTarget.includes(kw)
      );
      if (hasForeignAccessory) continue;

      const titleSim = computeTitleTrigramSimilarity(normTarget, normCand);
      if (titleSim < 0.55) continue;

      strongCandidates.push(mapped);
    }

    if (strongCandidates.length === 0) return [];

    // Filtre anti-aberration : [55 %, 180 %] du prix de référence (ou médiane des offres trouvées)
    const refCents =
      typeof params.referencePriceCents === "number" &&
      Number.isFinite(params.referencePriceCents) &&
      params.referencePriceCents > 0
        ? Math.round(params.referencePriceCents)
        : computeMedianCents(strongCandidates.map((c) => c.totalPriceCents));

    const minAllowed = Math.round(refCents * 0.55);
    const maxAllowed = Math.round(refCents * 1.8);

    const bestByMerchant = new Map<string, MerchantCatalogOffer>();
    for (const cand of strongCandidates) {
      if (
        refCents > 0 &&
        (cand.totalPriceCents < minAllowed || cand.totalPriceCents > maxAllowed)
      ) {
        continue;
      }
      const mKey = cand.merchantName.toLowerCase();
      const prev = bestByMerchant.get(mKey);
      if (!prev || cand.totalPriceCents < prev.totalPriceCents) {
        bestByMerchant.set(mKey, cand);
      }
    }

    const sorted = Array.from(bestByMerchant.values())
      .sort((a, b) => a.totalPriceCents - b.totalPriceCents)
      .slice(0, 8);

    return sorted.map((offer, idx) => ({
      merchant: offer.merchantName,
      priceEuros: Math.round(offer.totalPriceCents) / 100,
      url: offer.affiliateUrl,
      inStock: true,
      priceVerified: true,
      verifiedAt: offer.lastSeenAt,
      ...(idx === 0 ? { isRecommended: true } : {}),
    }));
  } catch {
    return [];
  }
}
