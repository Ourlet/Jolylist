/**
 * Configuration centralisée de l'éditeur et des URLs publiques pour les pages légales
 * (`/cgv`, `/confidentialite`, `/mentions-legales`) et les métadonnées OpenGraph.
 */

export function normalizeCanonicalSiteUrl(rawUrl: string): string {
  const cleaned = rawUrl.trim().replace(/\/+$/, "");
  try {
    const parsed = new URL(cleaned);
    if (parsed.hostname.toLowerCase() === "jolylist.com") {
      parsed.protocol = "https:";
      parsed.hostname = "www.jolylist.com";
      return parsed.toString().replace(/\/+$/, "");
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return cleaned;
  }
}

export function getPublicSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && configured.startsWith("http")) {
    return normalizeCanonicalSiteUrl(configured);
  }
  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  if (vercelHost) {
    return normalizeCanonicalSiteUrl(
      `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`
    );
  }
  return "http://localhost:3000";
}

export const LEGAL_CONFIG = {
  brandName: "Jolylist",
  appUrl: normalizeCanonicalSiteUrl(
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://www.jolylist.com"
  ),
  entityName: process.env.NEXT_PUBLIC_LEGAL_ENTITY_NAME?.trim() || "",
  legalForm:
    process.env.NEXT_PUBLIC_LEGAL_FORM?.trim() ||
    "Raison individuelle de droit suisse",
  address: process.env.NEXT_PUBLIC_LEGAL_ADDRESS?.trim() || "",
  director: process.env.NEXT_PUBLIC_LEGAL_DIRECTOR?.trim() || "",
  contactEmail:
    process.env.NEXT_PUBLIC_LEGAL_CONTACT_EMAIL?.trim() ||
    process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() ||
    "contact@jolylist.com",
  // Optionnel au démarrage en Suisse (non obligatoire sous 100 000 CHF de CA)
  ide:
    process.env.NEXT_PUBLIC_LEGAL_IDE?.trim() ||
    process.env.NEXT_PUBLIC_LEGAL_SIRET?.trim() ||
    "",
  // Médiateur de la consommation français (obligatoire dès l'activation des Pass payants B2C en France)
  mediatorName: process.env.NEXT_PUBLIC_LEGAL_MEDIATOR_NAME?.trim() || "",
  mediatorUrl: process.env.NEXT_PUBLIC_LEGAL_MEDIATOR_URL?.trim() || "",
  mediatorAddress: process.env.NEXT_PUBLIC_LEGAL_MEDIATOR_ADDRESS?.trim() || "",
  lastUpdated: "1er décembre 2026",
} as const;

export function isLegalIdentityComplete(): boolean {
  return Boolean(
    LEGAL_CONFIG.entityName &&
      LEGAL_CONFIG.address &&
      LEGAL_CONFIG.contactEmail
  );
}

export function isMediatorConfigured(): boolean {
  return Boolean(LEGAL_CONFIG.mediatorName && LEGAL_CONFIG.mediatorUrl);
}

export const LEGAL_ENTITY = {
  brandName: LEGAL_CONFIG.brandName,
  legalName:
    LEGAL_CONFIG.entityName ||
    "Jolylist — [Prénom Nom de l'exploitant à compléter]",
  legalForm: LEGAL_CONFIG.legalForm,
  siret:
    LEGAL_CONFIG.ide ||
    "Non inscrite au Registre du commerce (sous le seuil légal suisse de CHF 100 000)",
  registeredAddress:
    LEGAL_CONFIG.address || "[Adresse postale complète en Suisse à compléter]",
  directorName:
    LEGAL_CONFIG.director || "[Nom du directeur de la publication]",
  contactEmail: LEGAL_CONFIG.contactEmail,
  mediatorName:
    LEGAL_CONFIG.mediatorName || "[Nom du médiateur français agréé à compléter]",
  mediatorUrl: LEGAL_CONFIG.mediatorUrl || "[URL du médiateur à compléter]",
  lastUpdated: LEGAL_CONFIG.lastUpdated,
  hasPlaceholders: !isLegalIdentityComplete() || !isMediatorConfigured(),
} as const;
