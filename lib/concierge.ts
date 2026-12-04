import { isSafeHttpsProductUrl, sanitizePromptText } from "@/lib/security";

export interface ComparedOffer {
  merchant: string;
  priceEuros: number;
  url: string | null;
  inStock: boolean;
  isRecommended?: boolean;
  priceVerified?: boolean;
  verifiedAt?: string | null;
}

export interface PurchaseProposal {
  checkedAt: string;
  source: string;
  recommendedMerchant: string;
  recommendedPriceEuros: number;
  recommendedUrl: string | null;
  savingsEuros: number;
  stockConfirmed: boolean;
  badge: string;
  agentLogDetail: string;
  offers: ComparedOffer[];
}

const SKIPPED_LABELS = new Set([
  "prix",
  "cagnotte",
  "budget",
  "total",
  "livraison",
  "economie",
  "économie",
  "mode",
  "produit",
]);

function extractOffersFromDetailText(
  detail: string,
  giftTitle: string
): ComparedOffer[] {
  if (!detail) return [];

  const cleanedTitle = giftTitle.trim().toLowerCase();
  const pattern =
    /(?:^|[:.,;]\s*|auprès de\s+|chez\s+|et\s+|avec\s+)([A-ZÀ-Ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9'’&.+-]*(?:\s+[A-Za-zÀ-ÖØ-öø-ÿ0-9'’&.+-]{2,20}){0,2})\s*\(\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*€([^)]*)\)/g;

  const extracted: ComparedOffer[] = [];
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(detail)) !== null) {
    const rawName = sanitizePromptText(match[1], 50)
      .replace(/^(?:de|du|des|le|la|les|pour)\s+/i, "")
      .trim();
    if (!rawName || rawName.length < 2) continue;

    const lower = rawName.toLowerCase();
    if (SKIPPED_LABELS.has(lower)) continue;
    if (cleanedTitle.length >= 4 && cleanedTitle.includes(lower)) continue;

    const parsedPrice = Number.parseFloat(match[2].replace(",", "."));
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) continue;

    const note = (match[3] ?? "").toLowerCase();
    const outOfStock =
      note.includes("rupture") ||
      note.includes("indisponible") ||
      note.includes("épuisé");

    extracted.push({
      merchant: rawName,
      priceEuros: Math.round(parsedPrice * 100) / 100,
      url: null,
      inStock: !outOfStock,
      priceVerified: false,
    });
  }

  return extracted;
}

export interface BuildProposalInput {
  giftTitle: string;
  targetPriceEuros: number;
  defaultMerchant: string;
  defaultUrl?: string | null;
  source: string;
  verifiedMerchant?: unknown;
  verifiedPriceEuros?: unknown;
  verifiedUrl?: unknown;
  stockConfirmed?: unknown;
  badge?: unknown;
  agentLogDetail?: unknown;
  comparedOffers?: unknown;
}

/**
 * Construit un comparatif structuré multi-marchands prêt pour validation humaine 2 étapes.
 */
export function buildStructuredProposal(
  input: BuildProposalInput
): PurchaseProposal {
  const safeTargetPrice =
    Number.isFinite(input.targetPriceEuros) && input.targetPriceEuros > 0
      ? Math.round(input.targetPriceEuros * 100) / 100
      : 1;
  const fallbackMerchant =
    sanitizePromptText(input.defaultMerchant, 80) || "Boutique partenaire";
  const safeDefaultUrl = isSafeHttpsProductUrl(input.defaultUrl) ?? null;

  const rawPrice = Number(input.verifiedPriceEuros);
  const recommendedPriceEuros =
    Number.isFinite(rawPrice) && rawPrice > 0
      ? Math.round(rawPrice * 100) / 100
      : safeTargetPrice;
  const recommendedMerchant =
    sanitizePromptText(input.verifiedMerchant, 80) || fallbackMerchant;
  const rawRecommendedUrl = isSafeHttpsProductUrl(input.verifiedUrl) ?? null;
  const isSameAsDefaultMerchant =
    recommendedMerchant.toLowerCase() === fallbackMerchant.toLowerCase();
  const recommendedUrl = isSameAsDefaultMerchant
    ? rawRecommendedUrl ?? safeDefaultUrl
    : rawRecommendedUrl && rawRecommendedUrl !== safeDefaultUrl
      ? rawRecommendedUrl
      : null;
  const stockConfirmed = input.stockConfirmed !== false;
  const badge =
    sanitizePromptText(input.badge, 60) || "Agent IA • Offre à valider";
  const agentLogDetail =
    sanitizePromptText(input.agentLogDetail, 600) ||
    `Comparatif prêt : ${recommendedMerchant} (${recommendedPriceEuros.toFixed(2)} €) pour « ${input.giftTitle} ». En attente de validation parent.`;

  const byKey = new Map<string, ComparedOffer>();
  const registerOffer = (offer: ComparedOffer) => {
    const cleanName = sanitizePromptText(offer.merchant, 60);
    if (!cleanName || !Number.isFinite(offer.priceEuros) || offer.priceEuros <= 0) {
      return;
    }
    const key = cleanName.toLowerCase();
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...offer, merchant: cleanName });
      return;
    }
    byKey.set(key, {
      merchant: offer.isRecommended ? cleanName : existing.merchant,
      priceEuros: offer.isRecommended
        ? offer.priceEuros
        : Math.min(existing.priceEuros, offer.priceEuros),
      url: offer.url ?? existing.url,
      inStock: offer.inStock ?? existing.inStock,
      isRecommended: Boolean(existing.isRecommended || offer.isRecommended),
      priceVerified: Boolean(existing.priceVerified || offer.priceVerified),
      verifiedAt: offer.verifiedAt ?? existing.verifiedAt ?? null,
    });
  };

  if (Array.isArray(input.comparedOffers)) {
    for (const raw of input.comparedOffers.slice(0, 8)) {
      if (!raw || typeof raw !== "object") continue;
      const candidate = raw as {
        merchant?: unknown;
        priceEuros?: unknown;
        price?: unknown;
        url?: unknown;
        inStock?: unknown;
        priceVerified?: unknown;
        verifiedAt?: unknown;
      };
      const name = sanitizePromptText(candidate.merchant, 60);
      const price = Number(candidate.priceEuros ?? candidate.price);
      if (!name || !Number.isFinite(price) || price <= 0) continue;
      const candidateUrl = isSafeHttpsProductUrl(candidate.url) ?? null;
      const offerUrl =
        safeDefaultUrl &&
        candidateUrl === safeDefaultUrl &&
        name.toLowerCase() !== fallbackMerchant.toLowerCase()
          ? null
          : candidateUrl;
      registerOffer({
        merchant: name,
        priceEuros: Math.round(price * 100) / 100,
        url: offerUrl,
        inStock: candidate.inStock !== false,
        priceVerified: candidate.priceVerified === true,
        verifiedAt:
          typeof candidate.verifiedAt === "string" ? candidate.verifiedAt : null,
      });
    }
  }

  for (const parsed of extractOffersFromDetailText(
    agentLogDetail,
    input.giftTitle
  )) {
    registerOffer(parsed);
  }

  registerOffer({
    merchant: fallbackMerchant,
    priceEuros: safeTargetPrice,
    url: safeDefaultUrl,
    inStock: true,
    priceVerified: false,
  });

  registerOffer({
    merchant: recommendedMerchant,
    priceEuros: recommendedPriceEuros,
    url: recommendedUrl,
    inStock: stockConfirmed,
    isRecommended: true,
    priceVerified: false,
  });

  const offers = Array.from(byKey.values())
    .sort((a, b) => a.priceEuros - b.priceEuros)
    .slice(0, 10);

  const verifiedInStock = offers.filter(
    (o) => o.priceVerified === true && o.inStock !== false && o.priceEuros > 0
  );
  const savingsEuros =
    verifiedInStock[0] &&
    verifiedInStock[0].priceEuros < safeTargetPrice - 0.01
      ? Math.round((safeTargetPrice - verifiedInStock[0].priceEuros) * 100) / 100
      : 0;

  return {
    checkedAt: new Date().toISOString(),
    source: input.source,
    recommendedMerchant,
    recommendedPriceEuros,
    recommendedUrl,
    savingsEuros,
    stockConfirmed,
    badge,
    agentLogDetail,
    offers,
  };
}
