/**
 * Configuration centralisée de l'éditeur et des URLs publiques pour les pages légales
 * (`/cgv`, `/confidentialite`, `/mentions-legales`) et les métadonnées OpenGraph.
 */

export function getPublicSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && configured.startsWith("http")) {
    return configured.replace(/\/+$/, "");
  }
  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  if (vercelHost) {
    return `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return "http://localhost:3000";
}

const legalName =
  process.env.NEXT_PUBLIC_LEGAL_ENTITY_NAME?.trim() ||
  "Jolylist — [Prénom Nom de l'exploitant à compléter]";
const legalForm =
  process.env.NEXT_PUBLIC_LEGAL_FORM?.trim() ||
  "Raison individuelle (droit suisse)";
const siret =
  process.env.NEXT_PUBLIC_LEGAL_SIRET?.trim() ||
  "Non inscrite au Registre du commerce (sous le seuil légal suisse de CHF 100 000)";
const registeredAddress =
  process.env.NEXT_PUBLIC_LEGAL_ADDRESS?.trim() ||
  "[Adresse postale complète en Suisse à compléter]";
const directorName =
  process.env.NEXT_PUBLIC_LEGAL_DIRECTOR?.trim() ||
  "[Nom du directeur de la publication]";
const contactEmail =
  process.env.NEXT_PUBLIC_LEGAL_CONTACT_EMAIL?.trim() ||
  process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() ||
  "contact@jolylist.com";
const mediatorName =
  process.env.NEXT_PUBLIC_LEGAL_MEDIATOR_NAME?.trim() ||
  "[Nom du médiateur français agréé à compléter]";
const mediatorUrl =
  process.env.NEXT_PUBLIC_LEGAL_MEDIATOR_URL?.trim() ||
  "[URL du médiateur à compléter]";

export const LEGAL_ENTITY = {
  brandName: "Jolylist",
  legalName,
  legalForm,
  siret,
  registeredAddress,
  directorName,
  contactEmail,
  mediatorName,
  mediatorUrl,
  lastUpdated: "25 novembre 2026",
  hasPlaceholders: [
    legalName,
    legalForm,
    registeredAddress,
    directorName,
    mediatorName,
    mediatorUrl,
  ].some((value) => value.includes("[")),
} as const;
