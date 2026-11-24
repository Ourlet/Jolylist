import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Fusionne proprement des classes Tailwind CSS sans conflit.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Formate un montant numérique en euros (ex: 79,90 € ou 80 €).
 */
export function formatEuro(amount: number, showDecimals = false): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: showDecimals ? 2 : Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

const FRENCH_CHAR_MAP: Record<string, string> = {
  à: "a",
  á: "a",
  â: "a",
  ã: "a",
  ä: "a",
  å: "a",
  ç: "c",
  è: "e",
  é: "e",
  ê: "e",
  ë: "e",
  ì: "i",
  í: "i",
  î: "i",
  ï: "i",
  ñ: "n",
  ò: "o",
  ó: "o",
  ô: "o",
  õ: "o",
  ö: "o",
  ù: "u",
  ú: "u",
  û: "u",
  ü: "u",
  ý: "y",
  ÿ: "y",
  œ: "oe",
  æ: "ae",
};

/**
 * Normalise une chaîne française en slug URL sans accents ni caractères perdus.
 */
export function slugifyFrench(input: string): string {
  const lowered = input.toLowerCase();
  const mapped = Array.from(lowered, (ch) => FRENCH_CHAR_MAP[ch] ?? ch).join("");
  return mapped
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Formate une date d'événement ISO (`YYYY-MM-DD`) en français lisible (`24 décembre 2026`).
 */
export function formatEventDateFr(rawDate?: string | null): string {
  const clean = rawDate?.trim() || "";
  if (!clean) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const parsed = new Date(`${clean}T12:00:00Z`);
    if (!Number.isNaN(parsed.getTime())) {
      return new Intl.DateTimeFormat("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(parsed);
    }
  }
  return clean;
}

/**
 * Décode un corps de requête JSON explicitement en UTF-8.
 */
export async function readJsonUtf8<T>(request: Request): Promise<T> {
  const bytes = await request.arrayBuffer();
  const decoded = new TextDecoder("utf-8").decode(bytes);
  return JSON.parse(decoded) as T;
}

/**
 * Retourne une réponse JSON avec en-tête UTF-8 explicite.
 */
export function jsonUtf8(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}
