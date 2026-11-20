import { isSafeHttpsProductUrl, sanitizePromptText } from "@/lib/security";

export interface ComparedOffer {
  merchant: string;
  priceEuros: number;
  url: string | null;
  inStock: boolean;
  isRecommended?: boolean;
}

export const DIGITAL_GIFT_CARD_BRANDS = [
  "Carte multi-enseignes (Illicado / Ethi'Kdo — montant exact)",
  "Fnac / Darty",
  "Decathlon",
  "Cultura",
  "Amazon",
  "Autre enseigne (à préciser à la conciergerie)",
] as const;

export const CUSTOM_GIFT_CARD_BRAND_OPTION =
  "Autre enseigne (à préciser à la conciergerie)";

/**
 * Valide et normalise une enseigne de carte-cadeau (préréglée ou saisie manuellement).
 */
export function resolveGiftCardBrand(
  rawBrand: string | undefined
): string | null {
  const trimmed = rawBrand?.trim() ?? "";
  if (!trimmed) return null;
  const canonical = DIGITAL_GIFT_CARD_BRANDS.find(
    (b) => b.toLowerCase() === trimmed.toLowerCase()
  );
  if (canonical) {
    return canonical === CUSTOM_GIFT_CARD_BRAND_OPTION ? null : canonical;
  }
  const sanitized = sanitizePromptText(trimmed, 75);
  if (
    sanitized.length < 2 ||
    sanitized.toLowerCase() === CUSTOM_GIFT_CARD_BRAND_OPTION.toLowerCase()
  ) {
    return null;
  }
  return sanitized;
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
  orderKind?: "physical_gift" | "digital_gift_card";
  brand?: string;
  originalGiftTitle?: string;
}

/**
 * Indique si une commande conciergerie correspond à l'émission d'une carte-cadeau digitale.
 */
export function isDigitalGiftCardOrder(
  proposal: PurchaseProposal | null | undefined
): boolean {
  return proposal?.orderKind === "digital_gift_card";
}

export type ConciergeWorkflowStatus =
  | "proposal_ready"
  | "parent_approved"
  | "ordered"
  | "cancelled";

export interface ConciergeOrderSummary {
  id: string;
  giftId: string;
  workflowStatus: ConciergeWorkflowStatus;
  proposal: PurchaseProposal | null;
  approvedMerchant: string | null;
  approvedPriceEuros: number | null;
  approvedUrl: string | null;
  approvedAt: string | null;
  orderMerchant: string | null;
  orderActualCostEuros: number | null;
  orderReference: string | null;
  orderTrackingUrl: string | null;
  orderedAt: string | null;
  savingsTransferredEuros: number;
}

/**
 * Indique si la suppression d'un cadeau est verrouillée (validé par le parent ou déjà commandé).
 */
export function isGiftDeletionLocked(gift: {
  status?: string | null;
  conciergeOrder?: { workflowStatus?: string | null } | null;
}): boolean {
  if (gift.status === "purchased") return true;
  const wf = gift.conciergeOrder?.workflowStatus ?? null;
  return wf === "parent_approved" || wf === "ordered";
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
    });
  };

  if (Array.isArray(input.comparedOffers)) {
    for (const raw of input.comparedOffers) {
      if (!raw || typeof raw !== "object") continue;
      const candidate = raw as {
        merchant?: unknown;
        priceEuros?: unknown;
        price?: unknown;
        url?: unknown;
        inStock?: unknown;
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
  });

  registerOffer({
    merchant: recommendedMerchant,
    priceEuros: recommendedPriceEuros,
    url: recommendedUrl,
    inStock: stockConfirmed,
    isRecommended: true,
  });

  const offers = Array.from(byKey.values()).sort(
    (a, b) => a.priceEuros - b.priceEuros
  );

  const savingsEuros =
    recommendedPriceEuros <= safeTargetPrice
      ? Math.round((safeTargetPrice - recommendedPriceEuros) * 100) / 100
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
