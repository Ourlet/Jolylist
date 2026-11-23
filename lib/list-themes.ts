/**
 * Thèmes visuels éditoriaux et bannières de couverture réservés au Pass Liste Magique (V2).
 */

export type ListThemePreset =
  | "classic"
  | "starry"
  | "pastel"
  | "festive"
  | "adventure";

export interface ListThemeDefinition {
  id: ListThemePreset;
  label: string;
  description: string;
  swatchPrimary: string;
  swatchAccent: string;
  bannerClass: string;
  badgeClass: string;
  titleClass: string;
  textClass: string;
  quoteBgClass: string;
}

export const LIST_THEMES: readonly ListThemeDefinition[] = [
  {
    id: "classic",
    label: "Classique Forêt",
    description: "Élégance éditoriale verte & terracotta",
    swatchPrimary: "#1F4D36",
    swatchAccent: "#C65D3B",
    bannerClass:
      "border-forest/20 bg-gradient-to-br from-forest-soft/85 via-white to-cream",
    badgeClass: "bg-forest text-white",
    titleClass: "text-ink",
    textClass: "text-forest-ink",
    quoteBgClass: "border-forest/20 bg-white/85 text-ink",
  },
  {
    id: "starry",
    label: "Nuit Étoilée",
    description: "Bleu nuit profond & éclats dorés",
    swatchPrimary: "#1E293B",
    swatchAccent: "#F59E0B",
    bannerClass:
      "border-slate-700 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-800 text-white",
    badgeClass: "bg-amber-400 text-slate-950",
    titleClass: "text-white",
    textClass: "text-slate-200",
    quoteBgClass: "border-white/15 bg-white/10 text-slate-100",
  },
  {
    id: "pastel",
    label: "Douceur Pastel",
    description: "Pêche tendre & rose poudré",
    swatchPrimary: "#F4A28C",
    swatchAccent: "#9D5C63",
    bannerClass:
      "border-rose-200 bg-gradient-to-br from-rose-50 via-amber-50/70 to-white",
    badgeClass: "bg-rose-700 text-white",
    titleClass: "text-rose-950",
    textClass: "text-rose-900/85",
    quoteBgClass: "border-rose-200 bg-white/85 text-rose-950",
  },
  {
    id: "festive",
    label: "Noël Doré",
    description: "Sapin chaleureux & dorures festives",
    swatchPrimary: "#1B4332",
    swatchAccent: "#D97706",
    bannerClass:
      "border-amber-300/70 bg-gradient-to-br from-emerald-950 via-emerald-900 to-amber-950 text-white",
    badgeClass: "bg-amber-300 text-emerald-950",
    titleClass: "text-amber-50",
    textClass: "text-emerald-100",
    quoteBgClass: "border-amber-300/30 bg-white/10 text-amber-50",
  },
  {
    id: "adventure",
    label: "Aventure & Nature",
    description: "Sauge apaisante & ocre chaleureux",
    swatchPrimary: "#3F6212",
    swatchAccent: "#EA580C",
    bannerClass:
      "border-lime-700/25 bg-gradient-to-br from-lime-50 via-amber-50/60 to-emerald-50",
    badgeClass: "bg-lime-800 text-white",
    titleClass: "text-lime-950",
    textClass: "text-lime-900",
    quoteBgClass: "border-lime-700/20 bg-white/85 text-lime-950",
  },
] as const;

export const EDITORIAL_COVER_PRESETS: readonly {
  url: string;
  label: string;
}[] = [
  { url: "/images/hero-gift-box.svg", label: "Coffret Cadeau" },
  { url: "/images/space-kit.svg", label: "Univers Espace" },
  { url: "/images/dino-kit.svg", label: "Aventure Dinosaures" },
  { url: "/images/telescope.svg", label: "Nuit & Astronomie" },
] as const;

const VALID_THEME_SET = new Set<ListThemePreset>(
  LIST_THEMES.map((t) => t.id)
);

export function isValidListThemePreset(
  value: unknown
): value is ListThemePreset {
  return typeof value === "string" && VALID_THEME_SET.has(value as ListThemePreset);
}

export function resolveListTheme(
  value: unknown
): ListThemeDefinition {
  if (isValidListThemePreset(value)) {
    return LIST_THEMES.find((t) => t.id === value) ?? LIST_THEMES[0];
  }
  return LIST_THEMES[0];
}

export function isValidCoverImageUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  if (trimmed.length > 500) return false;
  if (/^\/images\/[a-zA-Z0-9._-]+$/.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}
