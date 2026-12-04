/**
 * Jolylist V2 — Paiement direct au parent (IBAN / QR Code SEPA EPC / Twint / Wero)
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
    name: "Radar Prix",
    shortLabel: "Radar Prix",
    priceCents: PREMIUM_PASS_PRICES_CENTS.radar_pack,
    priceEuros: PREMIUM_PASS_PRICES_CENTS.radar_pack / 100,
    description:
      "Idées cadeaux à volonté, comparateur complet entre boutiques et alertes automatiques dès qu'un prix baisse.",
  },
  event_pack: {
    tier: "event_pack",
    name: "Pack Fête",
    shortLabel: "Pack Fête",
    priceCents: PREMIUM_PASS_PRICES_CENTS.event_pack,
    priceEuros: PREMIUM_PASS_PRICES_CENTS.event_pack / 100,
    description:
      "Thèmes illustrés, carte d'invitation PDF avec QR code, messages WhatsApp, suivi des présences/allergies et mots de remerciement.",
  },
  full_pack: {
    tier: "full_pack",
    name: "Pack Complet (Fête + Radar Prix)",
    shortLabel: "Pack Complet",
    priceCents: PREMIUM_PASS_PRICES_CENTS.full_pack,
    priceEuros: PREMIUM_PASS_PRICES_CENTS.full_pack / 100,
    description:
      "Le Radar Prix et le Pack Fête réunis pour organiser toute la fête l'esprit léger, en un seul paiement.",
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

export type BankQrFormat = "swiss_qr_bill" | "sepa_epc" | "none";

export interface CreditorAddressInput {
  street?: string | null;
  postalCode?: string | null;
  city?: string | null;
  country?: string | null;
}

export interface SwissQrBillInput {
  beneficiary: string;
  iban: string;
  amountEuros?: number | null;
  currency?: "EUR" | "CHF";
  reference?: string | null;
  creditorAddress?: CreditorAddressInput | null;
  includeStreet?: boolean;
}

export interface DirectTransferQrResult {
  countryCode: string;
  format: BankQrFormat;
  recommendedByDefault: boolean;
  payload: string | null;
  missingReason?: "missing_creditor_address" | "qr_iban_unsupported" | null;
}

const SEPA_EPC_NATIVE_COUNTRIES = new Set(["DE", "AT", "BE", "NL", "FI"]);

const COUNTRY_TO_ISO2: Record<string, string> = {
  ch: "CH",
  suisse: "CH",
  switzerland: "CH",
  schweiz: "CH",
  svizzera: "CH",
  "confederation suisse": "CH",
  li: "LI",
  liechtenstein: "LI",
  fr: "FR",
  france: "FR",
  be: "BE",
  belgique: "BE",
  belgium: "BE",
  belgie: "BE",
  belgien: "BE",
  lu: "LU",
  luxembourg: "LU",
  luxemburg: "LU",
  de: "DE",
  allemagne: "DE",
  germany: "DE",
  deutschland: "DE",
  at: "AT",
  autriche: "AT",
  austria: "AT",
  osterreich: "AT",
  nl: "NL",
  "pays-bas": "NL",
  "pays bas": "NL",
  netherlands: "NL",
  nederland: "NL",
  hollande: "NL",
  it: "IT",
  italie: "IT",
  italy: "IT",
  italia: "IT",
  es: "ES",
  espagne: "ES",
  spain: "ES",
  espana: "ES",
  pt: "PT",
  portugal: "PT",
  mc: "MC",
  monaco: "MC",
};

export function getIbanCountryCode(iban: string): string {
  return normalizeIban(iban).slice(0, 2);
}

export function isSwissIban(iban: string | null | undefined): boolean {
  if (!isValidIban(iban)) return false;
  const code = getIbanCountryCode(iban!);
  return code === "CH" || code === "LI";
}

/**
 * Détecte un QR-IBAN suisse/liechtensteinois (IID entre 30000 et 31999),
 * qui exige obligatoirement une référence QRR à 27 chiffres.
 */
export function isSwissQrIban(iban: string | null | undefined): boolean {
  if (!isSwissIban(iban)) return false;
  const clean = normalizeIban(iban!);
  const iid = Number(clean.slice(4, 9));
  return Number.isInteger(iid) && iid >= 30000 && iid <= 31999;
}

export function normalizeCountryToIso2(
  rawCountry: string | null | undefined,
  fallbackCode = "CH"
): string {
  const raw = (rawCountry ?? "").trim();
  if (!raw) return fallbackCode;
  const folded = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (COUNTRY_TO_ISO2[folded]) {
    return COUNTRY_TO_ISO2[folded];
  }
  const upper = raw.toUpperCase();
  if (/^[A-Z]{2}$/.test(upper)) {
    return upper;
  }
  return fallbackCode;
}

/**
 * Nettoie une chaîne selon le jeu de caractères Latin autorisé par SIX Swiss Payment Standards.
 */
export function sanitizeSixLatin(value: string, maxLen: number): string {
  return value
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\u0020-\u007E\u00A0-\u017F\u20AC]/g, "")
    .replace(/[\u007F-\u009F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function splitStreetAndBuildingNumber(
  rawStreet: string | null | undefined
): { street: string; buildingNumber: string } {
  const cleaned = sanitizeSixLatin(rawStreet ?? "", 86);
  if (!cleaned) {
    return { street: "", buildingNumber: "" };
  }

  const leadingMatch = cleaned.match(
    /^(\d{1,5}(?:\s*(?:bis|ter|quater|[A-Za-z]))?)\s*,?\s+([A-Za-z\u00C0-\u017F].+)$/i
  );
  if (leadingMatch) {
    return {
      street: leadingMatch[2].trim().slice(0, 70),
      buildingNumber: leadingMatch[1].trim().slice(0, 16),
    };
  }

  const trailingMatch = cleaned.match(
    /^([A-Za-z\u00C0-\u017F].*?)\s+(\d{1,5}[A-Za-z0-9\-\/]{0,10})$/i
  );
  if (trailingMatch) {
    return {
      street: trailingMatch[1].trim().slice(0, 70),
      buildingNumber: trailingMatch[2].trim().slice(0, 16),
    };
  }

  return {
    street: cleaned.slice(0, 70),
    buildingNumber: "",
  };
}

/**
 * Construit un payload QR Code SEPA EPC (EPC069-12 v002) scannable par les applis bancaires européennes compatibles.
 */
export function buildSepaEpcQrPayload(input: SepaEpcQrInput): string | null {
  if (!isValidIban(input.iban)) return null;

  const beneficiary = input.beneficiary
    .replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]+/g, " ")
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
    .replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]+/g, " ")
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

/**
 * Construit un payload QR-facture suisse conforme SIX Swiss Payment Standards v2.3
 * (SPC / 0200 / 1, adresse structurée S, 31 lignes exactes).
 */
export function buildSwissQrBillPayload(
  input: SwissQrBillInput
): string | null {
  if (!isSwissIban(input.iban) || isSwissQrIban(input.iban)) {
    return null;
  }

  const beneficiary = sanitizeSixLatin(input.beneficiary, 70);
  const postalCode = sanitizeSixLatin(
    input.creditorAddress?.postalCode ?? "",
    16
  );
  const city = sanitizeSixLatin(input.creditorAddress?.city ?? "", 35);

  if (!beneficiary || !postalCode || !city) {
    return null;
  }

  const iban = normalizeIban(input.iban);
  const countryFallback = getIbanCountryCode(iban) === "LI" ? "LI" : "CH";
  const country = normalizeCountryToIso2(
    input.creditorAddress?.country,
    countryFallback
  );

  const shouldIncludeStreet = input.includeStreet !== false;
  const { street, buildingNumber } = shouldIncludeStreet
    ? splitStreetAndBuildingNumber(input.creditorAddress?.street)
    : { street: "", buildingNumber: "" };

  const amount =
    typeof input.amountEuros === "number" &&
    Number.isFinite(input.amountEuros) &&
    input.amountEuros > 0 &&
    input.amountEuros <= 999_999_999.99
      ? input.amountEuros.toFixed(2)
      : "";

  const currency = input.currency === "CHF" ? "CHF" : "EUR";
  const unstructuredMessage = sanitizeSixLatin(input.reference ?? "", 140);

  return [
    "SPC",
    "0200",
    "1",
    iban,
    "S",
    beneficiary,
    street,
    buildingNumber,
    postalCode,
    city,
    country,
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    amount,
    currency,
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "NON",
    "",
    unstructuredMessage,
    "EPD",
  ].join("\n");
}

/**
 * Sélectionne le format de QR code bancaire adapté au pays de l'IBAN.
 */
export function buildDirectTransferQr(
  input: SepaEpcQrInput & {
    creditorAddress?: CreditorAddressInput | null;
    includeStreet?: boolean;
    currency?: "EUR" | "CHF";
  }
): DirectTransferQrResult {
  if (!isValidIban(input.iban)) {
    return {
      countryCode: "",
      format: "none",
      recommendedByDefault: false,
      payload: null,
      missingReason: null,
    };
  }

  const countryCode = getIbanCountryCode(input.iban);

  if (countryCode === "CH" || countryCode === "LI") {
    if (isSwissQrIban(input.iban)) {
      return {
        countryCode,
        format: "none",
        recommendedByDefault: false,
        payload: null,
        missingReason: "qr_iban_unsupported",
      };
    }

    const swissPayload = buildSwissQrBillPayload({
      beneficiary: input.beneficiary,
      iban: input.iban,
      amountEuros: input.amountEuros,
      currency: input.currency ?? "EUR",
      reference: input.reference,
      creditorAddress: input.creditorAddress,
      includeStreet: input.includeStreet,
    });

    if (!swissPayload) {
      return {
        countryCode,
        format: "none",
        recommendedByDefault: false,
        payload: null,
        missingReason: "missing_creditor_address",
      };
    }

    return {
      countryCode,
      format: "swiss_qr_bill",
      recommendedByDefault: true,
      payload: swissPayload,
      missingReason: null,
    };
  }

  const sepaPayload = buildSepaEpcQrPayload(input);
  return {
    countryCode,
    format: sepaPayload ? "sepa_epc" : "none",
    recommendedByDefault: SEPA_EPC_NATIVE_COUNTRIES.has(countryCode),
    payload: sepaPayload,
    missingReason: null,
  };
}
