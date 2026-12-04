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

const LOCAL_IMAGE_PATH_RE = /^\/images\/[a-zA-Z0-9._-]+$/;

/**
 * Valide une URL HTTPS publique sûre (bloque `javascript:`, `data:`, identifiants intégrés).
 */
export function toSafeHttpsUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Valide une source d'image produit (chemin `/images/...` local ou URL HTTPS publique).
 */
export function toSafeImageSrc(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (LOCAL_IMAGE_PATH_RE.test(trimmed)) return trimmed;
  return toSafeHttpsUrl(trimmed);
}

/**
 * Décode un corps de requête JSON explicitement en UTF-8 avec plafond d'octets.
 */
export async function readJsonUtf8<T>(
  request: Request,
  maxBytes = 128_000
): Promise<T> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new Error("Payload too large");
  }
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > maxBytes) {
    throw new Error("Payload too large");
  }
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

/**
 * Retourne une réponse JSON UTF-8 non cachée (`Cache-Control: no-store`).
 */
export function jsonNoStore(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
