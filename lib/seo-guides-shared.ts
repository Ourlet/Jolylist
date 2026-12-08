export interface SeoGiftIdea {
  title: string;
  brand: string;
  category: string;
  estimatedPriceEur: number;
  whyIdeal: string;
  searchQuery: string;
  productUrl?: string | null;
  imageUrl?: string | null;
  merchantName?: string | null;
}

export interface SeoFaqItem {
  question: string;
  answer: string;
}

export interface SeoGiftGuide {
  id: string;
  slug: string;
  title: string;
  metaDescription: string;
  h1: string;
  intro: string;
  occasion: string;
  ageRange: string;
  theme: string | null;
  tips: string[];
  giftIdeas: SeoGiftIdea[];
  faq: SeoFaqItem[];
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export function formatOccasionLabel(occasion: string): string {
  const lower = occasion.trim().toLowerCase();
  if (lower === "noel" || lower === "noël") return "Noël";
  if (lower === "naissance") return "Naissance";
  if (lower === "anniversaire") return "Anniversaire";
  return occasion;
}
