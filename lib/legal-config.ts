/**
 * Configuration centralisée de l'éditeur et des URLs publiques pour les pages légales
 * (`/cgv`, `/confidentialite`, `/mentions-legales`) et les métadonnées OpenGraph.
 */

export function getPublicSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && configured.startsWith("http")) {
    return configured.replace(/\/+$/, "");
  }
  return "http://localhost:3000";
}

const legalName =
  process.env.NEXT_PUBLIC_LEGAL_ENTITY_NAME?.trim() ||
  "[Raison sociale / Nom de l'exploitant à compléter avant mise en production]";
const legalForm =
  process.env.NEXT_PUBLIC_LEGAL_FORM?.trim() || "[Forme juridique à compléter]";
const siret =
  process.env.NEXT_PUBLIC_LEGAL_SIRET?.trim() || "[SIRET / RCS à compléter]";
const registeredAddress =
  process.env.NEXT_PUBLIC_LEGAL_ADDRESS?.trim() ||
  "[Adresse du siège social à compléter]";
const directorName =
  process.env.NEXT_PUBLIC_LEGAL_DIRECTOR?.trim() ||
  "[Nom du directeur de la publication]";
const contactEmail =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || "contact@cadeaubot.fr";

export const LEGAL_ENTITY = {
  brandName: "CadeauBot",
  legalName,
  legalForm,
  siret,
  registeredAddress,
  directorName,
  contactEmail,
  lastUpdated: "20 novembre 2026",
  hasPlaceholders: [
    legalName,
    legalForm,
    siret,
    registeredAddress,
    directorName,
  ].some((value) => value.includes("[")),
} as const;
