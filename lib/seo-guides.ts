import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  hasActiveCatalog,
  searchCatalogOffers,
  type MerchantCatalogOffer,
} from "@/lib/merchant-catalog";
import {
  formatOccasionLabel,
  type SeoFaqItem,
  type SeoGiftGuide,
  type SeoGiftIdea,
} from "@/lib/seo-guides-shared";
import { getSupabaseAdminClient } from "@/lib/stripe";
import { sanitizePromptText } from "@/lib/security";

export {
  formatOccasionLabel,
  type SeoFaqItem,
  type SeoGiftGuide,
  type SeoGiftIdea,
};

export interface SeoGiftIdeaWithOffer {
  idea: SeoGiftIdea;
  matchedOffer: MerchantCatalogOffer | null;
}

function getSeoReadClient(): SupabaseClient | null {
  const admin = getSupabaseAdminClient();
  if (admin) return admin;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (
    !url ||
    !anonKey ||
    url.includes("votre-projet") ||
    anonKey.includes("votre-cle")
  ) {
    return null;
  }

  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function sanitizeSafeHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 1024) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".local")) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function mapRawGuide(raw: Record<string, unknown>): SeoGiftGuide | null {
  const id = typeof raw.id === "string" ? raw.id : "";
  const slug = typeof raw.slug === "string" ? raw.slug.trim() : "";
  const title = sanitizePromptText(raw.title, 140);
  const metaDescription = sanitizePromptText(raw.meta_description, 220);
  const h1 = sanitizePromptText(raw.h1, 160);
  const intro = sanitizePromptText(raw.intro, 800);
  const occasion = sanitizePromptText(raw.occasion, 40) || "anniversaire";
  const ageRange = sanitizePromptText(raw.age_range, 40) || "3-8 ans";
  const theme = raw.theme ? sanitizePromptText(raw.theme, 50) || null : null;

  if (!id || !slug || !title || !h1) return null;

  const rawTips = Array.isArray(raw.tips) ? raw.tips : [];
  const tips = rawTips
    .map((t) => sanitizePromptText(t, 280))
    .filter(Boolean)
    .slice(0, 5);

  const rawIdeas = Array.isArray(raw.gift_ideas) ? raw.gift_ideas : [];
  const giftIdeas: SeoGiftIdea[] = [];
  for (const item of rawIdeas.slice(0, 12)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const ideaTitle = sanitizePromptText(obj.title, 140);
    const brand = sanitizePromptText(obj.brand, 70) || "Marque sélectionnée";
    const category = sanitizePromptText(obj.category, 70) || "Jeux & Jouets";
    const whyIdeal = sanitizePromptText(obj.whyIdeal, 320);
    const searchQuery =
      sanitizePromptText(obj.searchQuery, 110) || `${brand} ${ideaTitle}`;
    const price = Number(obj.estimatedPriceEur);
    const estimatedPriceEur =
      Number.isFinite(price) && price >= 1 && price <= 2000
        ? Math.round(price)
        : 25;
    if (!ideaTitle) continue;
    const productUrl = sanitizeSafeHttpsUrl(obj.productUrl);
    const imageUrl = sanitizeSafeHttpsUrl(obj.imageUrl);
    const merchantName = obj.merchantName
      ? sanitizePromptText(obj.merchantName, 60) || null
      : null;
    giftIdeas.push({
      title: ideaTitle,
      brand,
      category,
      estimatedPriceEur,
      whyIdeal:
        whyIdeal ||
        "Une idée appréciée par les enfants et choisie pour sa durabilité.",
      searchQuery,
      productUrl,
      imageUrl,
      merchantName,
    });
  }

  const rawFaq = Array.isArray(raw.faq) ? raw.faq : [];
  const faq: SeoFaqItem[] = [];
  for (const item of rawFaq.slice(0, 6)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const question = sanitizePromptText(obj.question, 220);
    const answer = sanitizePromptText(obj.answer, 500);
    if (!question || !answer) continue;
    faq.push({ question, answer });
  }

  return {
    id,
    slug,
    title,
    metaDescription,
    h1,
    intro,
    occasion,
    ageRange,
    theme,
    tips,
    giftIdeas,
    faq,
    published: Boolean(raw.published),
    createdAt:
      typeof raw.created_at === "string"
        ? raw.created_at
        : new Date().toISOString(),
    updatedAt:
      typeof raw.updated_at === "string"
        ? raw.updated_at
        : new Date().toISOString(),
  };
}

export function mapOccasionToListOccasion(
  occasion: string
): "Noël" | "Anniversaire" | "Naissance" {
  const lower = occasion.trim().toLowerCase();
  if (lower === "noel" || lower === "noël") return "Noël";
  if (lower === "naissance") return "Naissance";
  return "Anniversaire";
}

export function extractPrefillAge(ageRange: string): number {
  const nums = Array.from(ageRange.matchAll(/\d{1,2}/g))
    .map((m) => Number.parseInt(m[0], 10))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 18);

  if (nums.length === 0) return 5;
  if (nums.length === 1) return nums[0];
  return Math.round((nums[0] + nums[1]) / 2);
}

/**
 * Récupère tous les guides SEO publiés pour le hub `/idees-cadeaux`.
 */
export async function fetchPublishedSeoGuides(): Promise<SeoGiftGuide[]> {
  const client = getSeoReadClient();
  if (!client) return [];

  try {
    const { data, error } = await client
      .from("seo_gift_guides")
      .select(
        "id, slug, title, meta_description, h1, intro, occasion, age_range, theme, tips, gift_ideas, faq, published, created_at, updated_at"
      )
      .eq("published", true)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error || !Array.isArray(data)) return [];
    return data
      .map((row) => mapRawGuide(row as Record<string, unknown>))
      .filter((g): g is SeoGiftGuide => Boolean(g));
  } catch {
    return [];
  }
}

/**
 * Récupère un guide publié par son slug.
 */
export async function fetchPublishedSeoGuideBySlug(
  slug: string
): Promise<SeoGiftGuide | null> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug || !/^[a-z0-9-]+$/.test(cleanSlug)) return null;

  const client = getSeoReadClient();
  if (!client) return null;

  try {
    const { data, error } = await client
      .from("seo_gift_guides")
      .select(
        "id, slug, title, meta_description, h1, intro, occasion, age_range, theme, tips, gift_ideas, faq, published, created_at, updated_at"
      )
      .eq("slug", cleanSlug)
      .eq("published", true)
      .maybeSingle();

    if (error || !data) return null;
    return mapRawGuide(data as Record<string, unknown>);
  } catch {
    return null;
  }
}

/**
 * Sélectionne 3 autres guides publiés similaires pour le maillage interne.
 */
export async function fetchRelatedSeoGuides(
  currentGuide: SeoGiftGuide,
  limit = 3
): Promise<SeoGiftGuide[]> {
  const all = await fetchPublishedSeoGuides();
  const others = all.filter((g) => g.slug !== currentGuide.slug);
  if (others.length === 0) return [];

  const scored = others.map((g) => {
    let score = 0;
    if (g.occasion === currentGuide.occasion) score += 2;
    if (g.ageRange === currentGuide.ageRange) score += 2;
    if (currentGuide.theme && g.theme === currentGuide.theme) score += 3;
    return { guide: g, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.guide);
}

/**
 * Récupère les slugs & dates de mise à jour des guides publiés pour `app/sitemap.ts`.
 */
export async function fetchPublishedSeoGuideSlugs(): Promise<
  Array<{ slug: string; updatedAt: string }>
> {
  const client = getSeoReadClient();
  if (!client) return [];

  try {
    const { data, error } = await client
      .from("seo_gift_guides")
      .select("slug, updated_at")
      .eq("published", true)
      .order("updated_at", { ascending: false })
      .limit(200);

    if (error || !Array.isArray(data)) return [];
    return data
      .filter(
        (row): row is { slug: string; updated_at: string } =>
          typeof row?.slug === "string" && row.slug.trim().length > 0
      )
      .map((row) => ({
        slug: row.slug.trim(),
        updatedAt:
          typeof row.updated_at === "string"
            ? row.updated_at
            : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

/**
 * Si Option B (`merchant_offers`) contient des offres actives, tente de faire matcher chaque idée du guide.
 * Tant que `merchant_offers` est vide, retourne immédiatement les idées éditoriales sans requête superflue.
 */
export async function enrichGuideIdeasWithMerchantOffers(
  ideas: SeoGiftIdea[]
): Promise<SeoGiftIdeaWithOffer[]> {
  if (ideas.length === 0) return [];

  const catalogActive = await hasActiveCatalog();
  if (!catalogActive) {
    return ideas.map((idea) => ({ idea, matchedOffer: null }));
  }

  return Promise.all(
    ideas.map(async (idea) => {
      try {
        const hits = await searchCatalogOffers({
          query: idea.searchQuery || idea.title,
          currency: "EUR",
          limit: 2,
        });
        return {
          idea,
          matchedOffer: hits[0] ?? null,
        };
      } catch {
        return { idea, matchedOffer: null };
      }
    })
  );
}
