/**
 * CadeauBot V2 — Paiement direct au parent (IBAN / QR Code SEPA EPC / Twint / Wero)
 * et tarification centralisée des 3 Pass Premium en paiement unique.
 */

export type PremiumTier = "free" | "radar_pack" | "event_pack" | "full_pack";
export type PaidPremiumTier = Exclude<PremiumTier, "free">;

export const PREMIUM_PASS_PRICES_CENTS: Record<PaidPremiumTier, number> = {
  radar_pack: 490,
  event_pack: 790,
  full_pack: 990,
};

export interface PremiumPassDefinition {
  tier: PaidPremiumTier;
  name: string;
  shortLabel: string;
  priceCents: number;
  priceEuros: number;
  description: string;
}

export const PREMIUM_PASSES: Record<PaidPremiumTier, PremiumPassDefinition> = {
  radar_pack: {
    tier: "radar_pack",
    name: "Radar Prix IA",
    shortLabel: "Radar Prix",
    priceCents: PREMIUM_PASS_PRICES_CENTS.radar_pack,
    priceEuros: PREMIUM_PASS_PRICES_CENTS.radar_pack / 100,
    description:
      "Générations IA illimitées, comparateur multi-marchands complet et veille prix quotidienne à 06h.",
  },
  event_pack: {
    tier: "event_pack",
    name: "Pack Fête",
    shortLabel: "Pack Fête",
    priceCents: PREMIUM_PASS_PRICES_CENTS.event_pack,
    priceEuros: PREMIUM_PASS_PRICES_CENTS.event_pack / 100,
    description:
      "Thèmes visuels, bannière, invitations IA, QR code imprimable, module RSVP & allergies et remerciements IA.",
  },
  full_pack: {
    tier: "full_pack",
    name: "Pack Complet (Fête + Radar Prix)",
    shortLabel: "Pack Complet",
    priceCents: PREMIUM_PASS_PRICES_CENTS.full_pack,
    priceEuros: PREMIUM_PASS_PRICES_CENTS.full_pack / 100,
    description:
      "Tous les avantages Pack Fête + Radar Prix IA réunis pour une seule fête sans limite.",
  },
};

const IBAN_COUNTRY_LENGTHS: Record<string, number> = {
  AT: 20,
  BE: 16,
  CH: 21,
  DE: 22,
  ES: 24,
  FR: 27,
  GB: 22,
  IE: 22,
  IT: 27,
  LI: 21,
  LU: 20,
  MC: 27,
  NL: 18,
  PT: 25,
};

const BIC_RE = /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/;

export function isValidPremiumTier(value: unknown): value is PremiumTier {
  return (
    value === "free" ||
    value === "radar_pack" ||
    value === "event_pack" ||
    value === "full_pack"
  );
}

export function isPaidPremiumTier(value: unknown): value is PaidPremiumTier {
  return (
    value === "radar_pack" || value === "event_pack" || value === "full_pack"
  );
}

export function normalizePremiumTier(
  value: unknown,
  legacyIsPremium = false
): PremiumTier {
  if (isValidPremiumTier(value)) {
    if (value === "free" && legacyIsPremium) return "full_pack";
    return value;
  }
  return legacyIsPremium ? "full_pack" : "free";
}

export function hasRadarAccess(
  tier: unknown,
  legacyIsPremium = false
): boolean {
  const normalized = normalizePremiumTier(tier, legacyIsPremium);
  return normalized === "radar_pack" || normalized === "full_pack";
}

export function hasEventPackAccess(
  tier: unknown,
  legacyIsPremium = false
): boolean {
  const normalized = normalizePremiumTier(tier, legacyIsPremium);
  return normalized === "event_pack" || normalized === "full_pack";
}

export function resolveUpgradedTier(
  currentTierRaw: unknown,
  purchasedTier: PaidPremiumTier
): PaidPremiumTier {
  const current = normalizePremiumTier(currentTierRaw, false);
  if (purchasedTier === "full_pack" || current === "full_pack") {
    return "full_pack";
  }
  if (
    (current === "radar_pack" && purchasedTier === "event_pack") ||
    (current === "event_pack" && purchasedTier === "radar_pack")
  ) {
    return "full_pack";
  }
  return purchasedTier;
}

export function normalizeIban(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

/**
 * Valide un IBAN selon la norme ISO 13616 (longueur par pays FR/CH/UE + modulo 97).
 */
export function isValidIban(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== "string") return false;
  const clean = normalizeIban(raw);
  if (clean.length < 15 || clean.length > 34) return false;
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(clean)) return false;

  const countryCode = clean.slice(0, 2);
  const expectedLength = IBAN_COUNTRY_LENGTHS[countryCode];
  if (expectedLength && clean.length !== expectedLength) {
    return false;
  }

  const rearranged = clean.slice(4) + clean.slice(0, 4);
  let remainder = 0;

  for (let i = 0; i < rearranged.length; i += 1) {
    const code = rearranged.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      remainder = (remainder * 10 + (code - 48)) % 97;
    } else if (code >= 65 && code <= 90) {
      const value = code - 55; // A=10 .. Z=35
      remainder = (remainder * 10 + Math.floor(value / 10)) % 97;
      remainder = (remainder * 10 + (value % 10)) % 97;
    } else {
      return false;
    }
  }

  return remainder === 1;
}

export function formatIban(raw: string): string {
  const clean = normalizeIban(raw);
  return clean.replace(/(.{4})/g, "$1 ").trim();
}

export function maskIban(raw: string): string {
  const clean = normalizeIban(raw);
  if (clean.length <= 8) return clean;
  const head = clean.slice(0, 4);
  const tail = clean.slice(-4);
  const maskedMiddle = "•"
    .repeat(Math.max(4, clean.length - 8))
    .replace(/(.{4})/g, "$1 ")
    .trim();
  return `${head} ${maskedMiddle} ${tail}`;
}

export function normalizeBic(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

export function isValidBic(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== "string") return false;
  const clean = normalizeBic(raw);
  return BIC_RE.test(clean);
}

export interface SepaEpcQrInput {
  beneficiary: string;
  iban: string;
  bic?: string | null;
  amountEuros?: number | null;
  reference?: string | null;
}

/**
 * Construit un payload QR Code SEPA EPC (EPC069-12 v002) scannable par les applis bancaires.
 */
export function buildSepaEpcQrPayload(input: SepaEpcQrInput): string | null {
  if (!isValidIban(input.iban)) return null;

  const beneficiary = input.beneficiary
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 70);

  if (!beneficiary) return null;

  const iban = normalizeIban(input.iban);
  const bic = isValidBic(input.bic) ? normalizeBic(input.bic!) : "";

  const amount =
    typeof input.amountEuros === "number" &&
    Number.isFinite(input.amountEuros) &&
    input.amountEuros > 0 &&
    input.amountEuros <= 999_999_999.99
      ? `EUR${input.amountEuros.toFixed(2)}`
      : "";

  const reference = (input.reference ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);

  return [
    "BCD",
    "002",
    "1",
    "SCT",
    bic,
    beneficiary,
    iban,
    amount,
    "",
    "",
    reference,
  ].join("\n");
}
