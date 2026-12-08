import type { ComparedOffer } from "@/lib/concierge";
import type { PremiumTier } from "@/lib/payment-direct";

export type ChildGender = "Fille" | "Garçon" | "Neutre";

export type ListOccasion =
  | "Anniversaire"
  | "Noël"
  | "Naissance"
  | "Naissance / Baptême"
  | "Autre";

export const LIST_OCCASIONS: ListOccasion[] = [
  "Anniversaire",
  "Noël",
  "Naissance",
  "Autre",
];

export const EDITORIAL_IMAGES = {
  heroGiftBox: "/images/hero-gift-box.svg",
  spaceKit: "/images/space-kit.svg",
  dinoKit: "/images/dino-kit.svg",
  telescope: "/images/telescope.svg",
  bookKit: "/images/book-kit.svg",
  robotKit: "/images/robot-kit.svg",
  creativeKit: "/images/creative-kit.svg",
} as const;

export interface ChildProfile {
  childName: string;
  age: number;
  gender: ChildGender;
  occasion: ListOccasion;
  passions: string[];
  description: string;
}

export interface GiftSuggestion {
  id: string;
  title: string;
  category: string;
  passions: string[];
  price: number;
  originalPrice: number;
  merchant: string;
  aiScore: number;
  isTopPick: boolean;
  imageUrl: string;
  whyIdeal: string;
  stockStatus: string;
  externalUrl?: string;
  ean?: string | null;
  priceVerified?: boolean;
  productSource?:
    | "awin_feed"
    | "amazon_api"
    | "google_shopping"
    | "curated_catalog"
    | "ai_estimate";
  fundedAmount?: number;
  fundedCents?: number;
  shippingIncluded?: number;
  status?: "available" | "funding" | "reserved" | "funded" | "purchased";
  comparedOffers?: ComparedOffer[];
  offersUpdatedAt?: string | null;
  bestPriceEuros?: number | null;
}

export interface Contribution {
  id: string;
  giftId: string;
  guestName: string;
  amount: number;
  message: string;
  createdAtLabel: string;
  paymentMethod: "Apple Pay" | "Google Pay" | "Carte Bancaire";
}

export interface AgentLog {
  id: string;
  listId?: string;
  giftId?: string | null;
  timestamp: string;
  listTitle: string;
  status: "done" | "active" | "warning";
  title: string;
  detail: string;
  badge: string;
}

export interface GiftList {
  id: string;
  slug: string;
  title: string;
  childName: string;
  childAge: number;
  occasion: ListOccasion;
  eventDateLabel: string;
  parentName: string;
  shareUrl: string;
  targetTotal: number;
  collectedTotal: number;
  isPremium?: boolean;
  premiumTier?: PremiumTier;
  partialFundingEnabled?: boolean;
  hasBankTransfer?: boolean;
  hasTwintWero?: boolean;
  hasExternalPot?: boolean;
  externalPotUrl?: string | null;
  externalPotLabel?: string | null;
  shareShippingOnReserve?: boolean;
  themePreset?: "classic" | "starry" | "pastel" | "festive" | "adventure";
  themeStyle?: "sage" | "terracotta" | "cosmos" | "pastel";
  welcomeMessage?: string | null;
  coverImageUrl?: string | null;
  eventTime?: string | null;
  eventLocation?: string | null;
  rsvpEnabled?: boolean;
  gifts: (GiftSuggestion & { fundedAmount: number; agentPurchased?: boolean })[];
  contributions: Contribution[];
}

export interface PassionTag {
  id: string;
  label: string;
}

export const PASSION_TAGS: PassionTag[] = [
  { id: "espace", label: "Espace" },
  { id: "dinosaures", label: "Dinosaures" },
  { id: "sciences", label: "Sciences" },
  { id: "sport", label: "Sport" },
  { id: "lecture", label: "Lecture" },
  { id: "tech", label: "Tech" },
  { id: "creativite", label: "Créativité" },
  { id: "nature", label: "Nature" },
  { id: "musique", label: "Musique" },
];

export const THEMATIC_COLLECTIONS = [
  {
    id: "explorateur-spatial",
    title: "Explorateur Spatial",
    price: 49,
    description: "Construction logique & découverte de l'astronomie.",
    imageUrl: EDITORIAL_IMAGES.spaceKit,
  },
  {
    id: "petit-paleontologue",
    title: "Petit Paléontologue",
    price: 34,
    description: "Fouille de fossiles et apprentissage tactile.",
    imageUrl: EDITORIAL_IMAGES.dinoKit,
  },
  {
    id: "nuit-etoilee",
    title: "Nuit Étoilée",
    price: 89,
    description: "Observation de la Lune, idéal en cadeau groupé.",
    imageUrl: EDITORIAL_IMAGES.telescope,
  },
];

export const QUICK_PERSONALITY_PRESETS = [
  {
    label: "Astronomie & Dinos (Léo, 7 ans)",
    childName: "Léo",
    age: 7,
    gender: "Garçon" as ChildGender,
    occasion: "Anniversaire" as ListOccasion,
    passions: ["Espace", "Dinosaures"],
    description:
      "Adore construire des fusées et poser mille questions sur les planètes. Il a déjà plusieurs petites figurines de dinosaures mais aucun instrument d'observation.",
  },
  {
    label: "Atelier Créatif & Nature (Maya, 4 ans)",
    childName: "Maya",
    age: 4,
    gender: "Fille" as ChildGender,
    occasion: "Noël" as ListOccasion,
    passions: ["Créativité", "Lecture", "Nature"],
    description:
      "Très douce, elle dessine tous les jours et aime les histoires du soir sans écran.",
  },
  {
    label: "Sciences & Logique (Sacha, 10 ans)",
    childName: "Sacha",
    age: 10,
    gender: "Neutre" as ChildGender,
    occasion: "Anniversaire" as ListOccasion,
    passions: ["Tech", "Sciences", "Espace"],
    description:
      "Curieux de mécanique et de programmation logique sans rester collé à une tablette.",
  },
];

interface CatalogItem extends Omit<GiftSuggestion, "whyIdeal" | "isTopPick"> {
  minAge: number;
  maxAge: number;
  baseReason: string;
}

const GIFT_CATALOG: CatalogItem[] = [
  {
    id: "gift-fusee-apollo",
    title: "Kit Fusée Spatiale Apollo",
    category: "Astronomie & Construction",
    passions: ["Espace", "Sciences"],
    minAge: 5,
    maxAge: 12,
    price: 49,
    originalPrice: 57,
    merchant: "JouéClub",
    aiScore: 99,
    imageUrl: EDITORIAL_IMAGES.spaceKit,
    stockStatus: "En stock • -14 % vs prix moyen",
    baseReason: "Stimule la logique spatiale sans écran.",
  },
  {
    id: "gift-fouille-trex",
    title: "Coffret Fouille T-Rex",
    category: "Paléontologie & Éveil",
    passions: ["Dinosaures", "Sciences", "Nature"],
    minAge: 4,
    maxAge: 11,
    price: 34,
    originalPrice: 41,
    merchant: "Oxybul Éveil",
    aiScore: 97,
    imageUrl: EDITORIAL_IMAGES.dinoKit,
    stockStatus: "En stock • Livraison 48h",
    baseReason: "Véritable expérience tactile de paléontologie.",
  },
  {
    id: "gift-telescope-junior",
    title: "Télescope Junior Explorer",
    category: "Astronomie & Observation",
    passions: ["Espace", "Sciences"],
    minAge: 5,
    maxAge: 13,
    price: 89,
    originalPrice: 105,
    merchant: "Nature & Découvertes",
    aiScore: 98,
    imageUrl: EDITORIAL_IMAGES.telescope,
    stockStatus: "En stock • Meilleur prix vérifié",
    baseReason: "Un grand cadeau durable qui marque les esprits.",
  },
  {
    id: "gift-atelier-botanique",
    title: "Coffret Atelier Créatif & Herbier en Bois",
    category: "Créativité & Nature",
    passions: ["Créativité", "Nature", "Lecture"],
    minAge: 3,
    maxAge: 9,
    price: 39,
    originalPrice: 46,
    merchant: "Cultura",
    aiScore: 96,
    imageUrl: EDITORIAL_IMAGES.creativeKit,
    stockStatus: "En stock • Bois certifié FSC",
    baseReason: "Encourage l'imagination manuelle et l'observation de la nature.",
  },
  {
    id: "gift-robot-logique",
    title: "Robot Éducatif Sans Écran & Cartes Défis",
    category: "Tech & Sciences",
    passions: ["Tech", "Sciences"],
    minAge: 5,
    maxAge: 12,
    price: 68,
    originalPrice: 79,
    merchant: "Boulanger Junior",
    aiScore: 96,
    imageUrl: EDITORIAL_IMAGES.robotKit,
    stockStatus: "En stock • Garantie 2 ans",
    baseReason: "Initiation ludique à la logique et au codage avec de vraies pièces.",
  },
  {
    id: "gift-atlas-dinos-sonore",
    title: "Grand Atlas Pop-Up des Dinosaures",
    category: "Lecture & Découverte",
    passions: ["Dinosaures", "Lecture"],
    minAge: 3,
    maxAge: 9,
    price: 29,
    originalPrice: 34,
    merchant: "Librairie Mollat",
    aiScore: 95,
    imageUrl: EDITORIAL_IMAGES.bookKit,
    stockStatus: "En stock • Expédié sous 24h",
    baseReason: "Planches illustrées en relief pour nourrir sa curiosité avant le coucher.",
  },
  {
    id: "gift-kit-sport-plein-air",
    title: "Kit Explorateur Sport & Orientation",
    category: "Plein air & Sport",
    passions: ["Sport", "Nature"],
    minAge: 4,
    maxAge: 12,
    price: 42,
    originalPrice: 52,
    merchant: "Decathlon",
    aiScore: 94,
    imageUrl: EDITORIAL_IMAGES.heroGiftBox,
    stockStatus: "En stock • Sac de transport inclus",
    baseReason: "Allie dépense physique en plein air et jeu d'aventure en équipe.",
  },
  {
    id: "gift-boite-musique-histoires",
    title: "Fabrique à Histoires & Mélodies Douces",
    category: "Lecture & Musique",
    passions: ["Lecture", "Musique", "Créativité"],
    minAge: 3,
    maxAge: 8,
    price: 64,
    originalPrice: 74,
    merchant: "Fnac Kids",
    aiScore: 97,
    imageUrl: EDITORIAL_IMAGES.heroGiftBox,
    stockStatus: "En stock • Sans écran",
    baseReason: "Développe le vocabulaire et l'écoute en toute autonomie.",
  },
];

/**
 * Simule la curation Gemini Pro orchestrée par n8n selon le profil enfant.
 */
export function generateMockGiftSuggestions(profile: ChildProfile): GiftSuggestion[] {
  const safeName = profile.childName.trim() || "ton enfant";
  const selectedPassions =
    profile.passions.length > 0 ? profile.passions : ["Espace", "Dinosaures"];
  const descLower = profile.description.toLowerCase();

  const scored = GIFT_CATALOG.map((item, catalogIndex) => {
    let score = 0;

    const matchingPassions = item.passions.filter((p) =>
      selectedPassions.some((sp) => sp.toLowerCase() === p.toLowerCase())
    );
    score += matchingPassions.length * 45;

    if (profile.age >= item.minAge && profile.age <= item.maxAge) {
      score += 20;
    } else {
      const dist = Math.min(
        Math.abs(profile.age - item.minAge),
        Math.abs(profile.age - item.maxAge)
      );
      score -= dist * 6;
    }

    if (descLower.includes("fusée") && item.id === "gift-fusee-apollo") score += 20;
    if (descLower.includes("planète") && item.passions.includes("Espace")) score += 15;
    if (descLower.includes("écran") && item.baseReason.toLowerCase().includes("écran")) {
      score += 12;
    }

    return { item, score, catalogIndex };
  });

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.item.aiScore - a.item.aiScore ||
      a.catalogIndex - b.catalogIndex
  );

  return scored.slice(0, 5).map(({ item }, index) => ({
    id: item.id,
    title: item.title,
    category: item.category,
    passions: item.passions,
    price: item.price,
    originalPrice: item.originalPrice,
    merchant: item.merchant,
    aiScore: Math.max(92, Math.min(99, item.aiScore - index)),
    isTopPick: index < 3,
    imageUrl: item.imageUrl,
    whyIdeal: `${item.baseReason} Adapté pour ${safeName} (${profile.age} ans).`,
    stockStatus: item.stockStatus,
  }));
}

export const DEMO_AGENT_LOGS: AgentLog[] = [
  {
    id: "log-1",
    listId: "demo",
    giftId: "gift-fusee-apollo",
    timestamp: "Aujourd'hui, 09:42",
    listTitle: "Anniversaire de Léo (7 ans)",
    status: "done",
    title: "Meilleur prix vérifié : Kit Fusée Apollo",
    detail: "49 € chez JouéClub (-14 % vs prix moyen) • En stock",
    badge: "Vérifié",
  },
  {
    id: "log-2",
    listId: "demo",
    giftId: "gift-telescope-junior",
    timestamp: "Aujourd'hui, 06:05",
    listTitle: "Anniversaire de Léo (7 ans)",
    status: "active",
    title: "Alerte baisse de prix (-12 %) : Télescope Junior",
    detail: "78 € chez Nature & Découvertes au lieu de 89 € • En stock",
    badge: "Alerte Prix • -12 %",
  },
  {
    id: "log-3",
    listId: "demo",
    giftId: "gift-fusee-apollo",
    timestamp: "Hier, 18:30",
    listTitle: "Anniversaire de Léo (7 ans)",
    status: "done",
    title: "Réservation proche enregistrée",
    detail: "Tonton Marc a réservé « Kit Fusée Apollo » (zéro doublon)",
    badge: "Réservé ✓",
  },
];

export const DEMO_LISTS: Record<string, GiftList> = {
  demo: {
    id: "demo",
    slug: "demo",
    title: "Anniversaire de Léo (7 ans)",
    childName: "Léo",
    childAge: 7,
    occasion: "Anniversaire",
    eventDateLabel: "J-6 • Samedi prochain",
    parentName: "Camille",
    shareUrl: "jolylist.com/liste/leo-7ans",
    targetTotal: 289,
    collectedTotal: 123,
    isPremium: true,
    premiumTier: "full_pack",
    partialFundingEnabled: true,
    hasBankTransfer: true,
    hasTwintWero: true,
    hasExternalPot: true,
    externalPotUrl: null,
    externalPotLabel: "Cagnotte PayPal de Léo",
    shareShippingOnReserve: true,
    themeStyle: "sage",
    eventTime: "14h30",
    eventLocation: "Lyon 3e (Parc de la Tête d'Or)",
    rsvpEnabled: true,
    gifts: [
      {
        id: "gift-telescope-junior",
        title: "Télescope Junior Explorer",
        category: "Sciences & Espace",
        passions: ["Espace", "Sciences"],
        price: 120,
        originalPrice: 135,
        merchant: "Nature & Découvertes",
        aiScore: 99,
        isTopPick: true,
        imageUrl: EDITORIAL_IMAGES.telescope,
        whyIdeal:
          "Choisi par Camille avec l'aide de Jolylist pour observer la Lune et les planètes.",
        stockStatus: "Participation partielle en cours (45 € / 120 €)",
        fundedCents: 4500,
        fundedAmount: 45,
        status: "funding",
        bestPriceEuros: 104,
        offersUpdatedAt: "2026-11-20T06:00:00.000Z",
        comparedOffers: [
          {
            merchant: "Fnac",
            priceEuros: 104,
            url: "https://www.fnac.com/",
            inStock: true,
            isRecommended: true,
            priceVerified: true,
          },
          {
            merchant: "Nature & Découvertes",
            priceEuros: 120,
            url: "https://www.natureetdecouvertes.com/",
            inStock: true,
            priceVerified: true,
          },
          {
            merchant: "Cultura",
            priceEuros: 124.9,
            url: "https://www.cultura.com/",
            inStock: true,
            priceVerified: true,
          },
        ],
      },
      {
        id: "gift-fusee-apollo",
        title: "Kit Fusée Spatiale Apollo",
        category: "Espace & Construction",
        passions: ["Espace"],
        price: 49,
        originalPrice: 57,
        merchant: "JouéClub",
        aiScore: 98,
        isTopPick: true,
        imageUrl: EDITORIAL_IMAGES.spaceKit,
        whyIdeal: "Stimule la logique spatiale sans écran.",
        stockStatus: "Réservé par un proche • Zéro doublon",
        fundedAmount: 49,
        status: "reserved",
        bestPriceEuros: 44.9,
        comparedOffers: [
          {
            merchant: "JouéClub",
            priceEuros: 44.9,
            url: "https://www.joueclub.fr/",
            inStock: true,
            isRecommended: true,
            priceVerified: true,
          },
          {
            merchant: "Cultura",
            priceEuros: 49,
            url: "https://www.cultura.com/",
            inStock: true,
            priceVerified: true,
          },
        ],
      },
      {
        id: "gift-fouille-trex",
        title: "Coffret Fouille T-Rex",
        category: "Paléontologie",
        passions: ["Dinosaures"],
        price: 34,
        originalPrice: 41,
        merchant: "Oxybul Éveil",
        aiScore: 97,
        isTopPick: true,
        imageUrl: EDITORIAL_IMAGES.dinoKit,
        whyIdeal: "Véritable expérience tactile de paléontologie.",
        stockStatus: "En stock • Livraison 48h",
        fundedAmount: 0,
        status: "available",
        bestPriceEuros: 29.9,
        comparedOffers: [
          {
            merchant: "Oxybul Éveil",
            priceEuros: 29.9,
            url: "https://www.oxybul.com/",
            inStock: true,
            isRecommended: true,
            priceVerified: true,
          },
          {
            merchant: "Fnac",
            priceEuros: 34,
            url: "https://www.fnac.com/",
            inStock: true,
            priceVerified: true,
          },
        ],
      },
      {
        id: "gift-robot-logique",
        title: "Robot Éducatif Sans Écran Mio",
        category: "Tech & Logique",
        passions: ["Sciences", "Robotique"],
        price: 68,
        originalPrice: 79,
        merchant: "Fnac Kids",
        aiScore: 96,
        isTopPick: false,
        imageUrl: EDITORIAL_IMAGES.robotKit,
        whyIdeal: "Initie à la programmation par blocs dès 7 ans, zéro écran.",
        stockStatus: "En stock • Livraison 48h",
        fundedAmount: 0,
        status: "available",
        bestPriceEuros: 61,
        comparedOffers: [
          {
            merchant: "Amazon",
            priceEuros: 61,
            url: "https://www.amazon.fr/",
            inStock: true,
            isRecommended: true,
            priceVerified: true,
          },
          {
            merchant: "Fnac Kids",
            priceEuros: 68,
            url: "https://www.fnac.com/",
            inStock: true,
            priceVerified: true,
          },
        ],
      },
      {
        id: "gift-atelier-botanique",
        title: "Serre & Atelier Botanique Enfant",
        category: "Créativité & Nature",
        passions: ["Nature", "Sciences"],
        price: 38,
        originalPrice: 44,
        merchant: "Nature & Découvertes",
        aiScore: 95,
        isTopPick: false,
        imageUrl: EDITORIAL_IMAGES.creativeKit,
        whyIdeal: "Permet de faire pousser ses premières plantes et d'observer les racines.",
        stockStatus: "En stock • Livraison 48h",
        fundedAmount: 0,
        status: "available",
        bestPriceEuros: 35,
        comparedOffers: [
          {
            merchant: "Nature & Découvertes",
            priceEuros: 35,
            url: "https://www.natureetdecouvertes.com/",
            inStock: true,
            isRecommended: true,
            priceVerified: true,
          },
        ],
      },
      {
        id: "gift-atlas-dinos-sonore",
        title: "Grand Atlas Illustré des Dinosaures",
        category: "Lecture & Découverte",
        passions: ["Dinosaures", "Lecture"],
        price: 29,
        originalPrice: 32,
        merchant: "Cultura",
        aiScore: 94,
        isTopPick: false,
        imageUrl: EDITORIAL_IMAGES.bookKit,
        whyIdeal: "De grandes planches détaillées pour approfondir ses connaissances sur les dinosaures.",
        stockStatus: "Offert par un proche ✓",
        fundedAmount: 29,
        status: "purchased",
        agentPurchased: true,
        bestPriceEuros: 29,
        comparedOffers: [
          {
            merchant: "Cultura",
            priceEuros: 29,
            url: "https://www.cultura.com/",
            inStock: true,
            isRecommended: true,
            priceVerified: true,
          },
        ],
      },
    ],
    contributions: [],
  },
  "maya-4-ans": {
    id: "maya-4-ans",
    slug: "maya-4-ans",
    title: "Noël de Maya (4 ans)",
    childName: "Maya",
    childAge: 4,
    occasion: "Noël",
    eventDateLabel: "Liste active",
    parentName: "Camille",
    shareUrl: "jolylist.com/liste/maya-4ans",
    targetTotal: 39,
    collectedTotal: 0,
    isPremium: false,
    externalPotUrl: null,
    shareShippingOnReserve: false,
    gifts: [
      {
        id: "gift-atelier-botanique",
        title: "Coffret Atelier Créatif & Herbier en Bois",
        category: "Créativité & Nature",
        passions: ["Créativité", "Nature"],
        price: 39,
        originalPrice: 46,
        merchant: "Cultura",
        aiScore: 98,
        isTopPick: true,
        imageUrl: EDITORIAL_IMAGES.heroGiftBox,
        whyIdeal: "Encourage la créativité manuelle et l'observation de la nature.",
        stockStatus: "En stock • Bois certifié FSC",
        fundedAmount: 0,
        status: "available",
        bestPriceEuros: 34.5,
        comparedOffers: [
          {
            merchant: "Cultura",
            priceEuros: 34.5,
            url: "https://www.cultura.com/",
            inStock: true,
            isRecommended: true,
            priceVerified: true,
          },
        ],
      },
    ],
    contributions: [],
  },
};

export function getDemoListById(id: string): GiftList {
  if (id === "leo-7-ans" || id === "leo-7ans" || id === "demo") {
    return DEMO_LISTS.demo;
  }
  if (id === "maya-5-ans" || id === "maya-4-ans") {
    return DEMO_LISTS["maya-4-ans"];
  }
  return DEMO_LISTS.demo;
}
