import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { DraftSelectedGift } from "@/components/GiftSelectionProvider";
import { GuideBulkSelectButton } from "@/components/GuideBulkSelectButton";
import { GuideGiftSelectButton } from "@/components/GuideGiftSelectButton";
import { LEGAL_CONFIG } from "@/lib/legal-config";

const PAGE_SLUG = "modele-liste-cadeaux-noel-ado";
const CANONICAL_URL = `${LEGAL_CONFIG.appUrl}/${PAGE_SLUG}`;
const PUBLISHED_DATE_ISO = "2026-12-31";
const PUBLISHED_DATE_LABEL = "31 décembre 2026";
const PAGE_H1 = "Modèle de liste de Noël ado : les tendances 2026";

export const metadata: Metadata = {
  title: "Modèle liste de Noël ado 2026 : 15 idées — Jolylist",
  description:
    "Modèle de liste de Noël ado 2026 (FR, CH, BE) : 15 idées par budget (€ / CHF), gros cadeaux à plusieurs par virement direct (Wero/TWINT) à 0 % de frais.",
  alternates: {
    canonical: CANONICAL_URL,
  },
  openGraph: {
    type: "article",
    locale: "fr_FR",
    siteName: "Jolylist",
    title: "Modèle liste de Noël ado 2026 : 15 idées — Jolylist",
    description:
      "Modèle de liste de Noël ado 2026 (FR, CH, BE) : 15 idées par budget (€ / CHF), gros cadeaux à plusieurs par virement direct (Wero/TWINT) à 0 % de frais.",
    url: CANONICAL_URL,
    publishedTime: `${PUBLISHED_DATE_ISO}T00:00:00.000Z`,
    modifiedTime: `${PUBLISHED_DATE_ISO}T00:00:00.000Z`,
  },
  twitter: {
    card: "summary_large_image",
    title: "Modèle liste de Noël ado 2026 : 15 idées — Jolylist",
    description:
      "Modèle de liste de Noël ado 2026 (FR, CH, BE) : 15 idées par budget (€ / CHF), gros cadeaux à plusieurs par virement direct (Wero/TWINT) à 0 % de frais.",
  },
};

interface EssentialItem {
  number: number;
  title: string;
  category: string;
  priceRange: string;
  prefillPrice: number;
  reason: string;
}

interface BudgetTier {
  id: string;
  heading: string;
  subtitle: string;
  badge: string;
  summaryRange: string;
  giftingMode: string;
  items: EssentialItem[];
}

const BUDGET_TIERS: BudgetTier[] = [
  {
    id: "petits-budgets",
    heading: "Petits budgets (< 35 € / CHF)",
    subtitle:
      "Des attentions faciles à offrir pour les amis, cousins, oncles et tantes, sans jamais tomber dans le gadget inutile.",
    badge: "Achat libre",
    summaryRange: "91 – 160 € / CHF",
    giftingMode: "Achat libre (famille élargie, amis, petites attentions)",
    items: [
      {
        number: 1,
        title: "Lampe LED ou ruban lumineux d'ambiance RGB pour la chambre",
        category: "Chambre & Déco",
        priceRange: "18 – 30 € / CHF",
        prefillPrice: 25,
        reason:
          "Une valeur sûre pour personnaliser son espace (bureau, tête de lit ou coin lecture) à petit prix, réglable depuis une télécommande.",
      },
      {
        number: 2,
        title: "Housse de PC portable, sacoche urbaine ou tote bag tendance",
        category: "Mode & Quotidien",
        priceRange: "20 – 35 € / CHF",
        prefillPrice: 28,
        reason:
          "Utile tous les jours entre le collège/lycée, le sport et les sorties. Indique la taille exacte (pouces ou coloris) dans la fiche.",
      },
      {
        number: 3,
        title: "Batterie externe USB-C charge rapide (10 000 à 20 000 mAh)",
        category: "High-Tech pratique",
        priceRange: "22 – 35 € / CHF",
        prefillPrice: 29,
        reason:
          "Indispensable en sortie scolaire, voyage ou journée entre amis — et tout aussi rassurant pour toi quand tu veux pouvoir le joindre.",
      },
      {
        number: 4,
        title: "Coffret manga, roman Young Adult ou set feutres à alcool + carnet",
        category: "Culture & Créatif",
        priceRange: "15 – 32 € / CHF",
        prefillPrice: 24,
        reason:
          "Un cadeau sans écran qui dure vraiment : précise les tomes déjà lus sur la liste pour éviter les doublons entre proches.",
      },
      {
        number: 5,
        title: "Jeu de société rapide et malin à sortir entre amis",
        category: "Jeux & Soirées",
        priceRange: "16 – 28 € / CHF",
        prefillPrice: 22,
        reason:
          "Les formats compacts de 15 à 30 minutes (ambiance, bluff, stratégie légère) fonctionnent aussi bien en famille qu'en soirée ado.",
      },
    ],
  },
  {
    id: "budgets-intermediaires",
    heading: "Budgets intermédiaires (35 – 90 € / CHF)",
    subtitle:
      "Le cœur de la liste : des cadeaux qu'un parent, un parrain ou les grands-parents peuvent réserver seuls en un clic.",
    badge: "Achat libre ou seconde main",
    summaryRange: "220 – 430 € / CHF",
    giftingMode: "Achat libre en boutique ou reconditionné",
    items: [
      {
        number: 6,
        title: "Enceinte Bluetooth nomade et étanche",
        category: "Audio & Sorties",
        priceRange: "45 – 85 € / CHF",
        prefillPrice: 65,
        reason:
          "Robuste, compacte et avec une bonne autonomie : elle accompagne les révisions, le sport en extérieur et les week-ends.",
      },
      {
        number: 7,
        title: "Pièce mode ou sport précise (sweat, maillot, accessoire ou sneakers)",
        category: "Mode & Sport",
        priceRange: "45 – 90 € / CHF",
        prefillPrice: 70,
        reason:
          "Ajoute le lien direct avec la taille et le coloris exacts : tes proches offrent ce qu'il portera vraiment, sans avoir à deviner.",
      },
      {
        number: 8,
        title: "Écouteurs sans fil ou casque à réduction de bruit d'entrée de gamme",
        category: "Audio",
        priceRange: "40 – 85 € / CHF",
        prefillPrice: 60,
        reason:
          "Parfait pour les trajets en bus/tram et travailler au calme, sans exploser le budget ni craindre une perte au quotidien.",
      },
      {
        number: 9,
        title: "Place de concert, festival, parc ou abonnement culturel",
        category: "Expérience",
        priceRange: "35 – 80 € / CHF",
        prefillPrice: 55,
        reason:
          "Un souvenir mémorable qui ne prend aucune place dans la chambre : billetterie spectacle, escalade, cinéma ou musique/lecture.",
      },
      {
        number: 10,
        title: "Accessoire setup bureau (clavier mécanique, souris) ou photo instantanée",
        category: "Bureau & Photo",
        priceRange: "55 – 90 € / CHF",
        prefillPrice: 75,
        reason:
          "Idéal pour un ado passionné d'informatique, de montage ou de photo papier à afficher sur son mur.",
      },
    ],
  },
  {
    id: "gros-projets",
    heading: "Gros projets collaboratifs (> 90 € / CHF, à offrir à plusieurs)",
    subtitle:
      "Cinq idées structurantes sur lesquelles la famille peut se regrouper par virement direct (SEPA, Wero, TWINT), à 0 % de commission.",
    badge: "À plusieurs — 0 % frais",
    summaryRange: "950 – 1 870 € / CHF",
    giftingMode:
      "Participation à plusieurs par virement direct (SEPA, Wero, TWINT — 0 % frais)",
    items: [
      {
        number: 11,
        title: "Premier smartphone reconditionné (avec cadre parental clair)",
        category: "High-Tech & Autonomie",
        priceRange: "180 – 320 € / CHF",
        prefillPrice: 240,
        reason:
          "Une des grandes demandes de Noël chez les ados : opter pour du reconditionné garanti divise la facture et rassure sur l'impact environnemental.",
      },
      {
        number: 12,
        title: "Console portable ou de salon (Switch, PS5 ou Steam Deck)",
        category: "Gaming",
        priceRange: "250 – 500 € / CHF",
        prefillPrice: 350,
        reason:
          "Mieux vaut un seul gros projet cofinancé par plusieurs proches que quatre petits achats moins attendus sous le sapin.",
      },
      {
        number: 13,
        title: "Mini vidéoprojecteur portable HD pour chambre ou soirées film",
        category: "Tendance 2026",
        priceRange: "110 – 220 € / CHF",
        prefillPrice: 160,
        reason:
          "Très prisé en 2026 : transforme un mur blanc en écran de cinéma sans encombrer la pièce d'un téléviseur fixe.",
      },
      {
        number: 14,
        title: "Casque audio haut de gamme à réduction de bruit active",
        category: "Audio premium",
        priceRange: "190 – 350 € / CHF",
        prefillPrice: 260,
        reason:
          "Confortable, réparable et durable pendant plusieurs années d'études, idéal pour regrouper grands-parents et parrains.",
      },
      {
        number: 15,
        title: "Vélo urbain, trottinette de qualité ou participation stage/voyage",
        category: "Mobilité & Projet",
        priceRange: "220 – 480 € / CHF",
        prefillPrice: 320,
        reason:
          "Parfait pour l'adolescent qui préfère un projet concret (mobilité quotidienne, permis scooter, séjour linguistique) à des objets.",
      },
    ],
  },
];

const ALL_ESSENTIALS = BUDGET_TIERS.flatMap((tier) => tier.items);

function toDraftEssential(item: EssentialItem): DraftSelectedGift {
  return {
    id: `${PAGE_SLUG}::${item.number}`,
    title: item.title,
    price: item.prefillPrice,
    category: item.category,
    merchant: "Sélection Jolylist",
    externalUrl: null,
    imageUrl: null,
    whyIdeal: item.reason,
    sourceGuideSlug: PAGE_SLUG,
    occasion: "Noël",
    age: 14,
  };
}

const DRAFT_ESSENTIALS: DraftSelectedGift[] =
  ALL_ESSENTIALS.map(toDraftEssential);

const AVOID_CHECKLIST = [
  {
    item: "Choisir une taille ou un coloris au hasard",
    alternative:
      "Un ado a des goûts précis : demande-lui le lien exact ou la référence dans la liste pour éviter les retours après le 25 décembre.",
  },
  {
    item: "Offrir un smartphone neuf haut de gamme dès le premier téléphone",
    alternative:
      "Un modèle reconditionné garanti grade A/B (180 – 320 € / CHF) avec règles d'usage posées à l'avance évite la surdépense.",
  },
  {
    item: "Multiplier les petits gadgets qui finiront au tiroir",
    alternative:
      "Mieux vaut regrouper le budget de 3 ou 4 proches sur un seul projet high-tech, audio ou mobilité qui servira tous les jours.",
  },
  {
    item: "Utiliser une cagnotte en ligne avec frais de retrait",
    alternative:
      "Passe plutôt par un virement direct (SEPA / QR-facture, Wero, TWINT) coordonné sur ta liste : 0 % de commission, 100 % pour son projet.",
  },
  {
    item: "Oublier les tomes ou accessoires déjà possédés",
    alternative:
      "Note précisément les numéros de mangas, jeux ou accessoires déjà à la maison pour bloquer tout doublon entre grands-parents.",
  },
  {
    item: "Imposer une app ou un compte obligatoire à la famille",
    alternative:
      "Les grands-parents préfèrent un simple lien à ouvrir sans mot de passe ni création de compte pour réserver un cadeau en 1 clic.",
  },
];

const FAQ_ITEMS = [
  {
    question:
      "Comment équilibrer une liste de Noël pour un ado entre petits et gros cadeaux ?",
    answer:
      "La formule la plus confortable consiste à mélanger 10 à 15 idées sur trois paliers : petits budgets (< 35 € / CHF) pour les amis et la famille élargie, budgets intermédiaires (35 – 90 € / CHF) pour un achat individuel, et 1 à 2 gros projets collaboratifs (> 90 € / CHF) à financer à plusieurs.",
  },
  {
    question:
      "Faut-il privilégier le neuf ou le reconditionné pour un premier téléphone ou une console ?",
    answer:
      "Pour un premier smartphone ou un casque audio, le reconditionné avec garantie (12 à 24 mois) permet d'économiser 25 à 45 % tout en réduisant l'impact écologique. Sur Jolylist, tu peux coller librement un lien vers un marchand de neuf comme vers un reconditionneur certifié.",
  },
  {
    question:
      "Comment financer un gros cadeau ado à plusieurs sans payer de frais de cagnotte ?",
    answer:
      "Jolylist n'est pas une cagnotte intégrée et n'encaisse jamais l'argent de tes proches. Sur un gros projet (console, smartphone reconditionné, vélo, mini vidéoprojecteur), chaque proche indique sa participation sur la liste puis t'envoie la somme par virement direct (SEPA / QR-facture, Wero en France/Belgique, TWINT en Suisse) : 0 % de commission et argent immédiatement sur ton compte.",
  },
  {
    question:
      "Les grands-parents doivent-ils créer un compte pour réserver un cadeau ?",
    answer:
      "Non. Ils ouvrent simplement le lien de ta liste, réservent l'idée choisie en un clic et l'achètent dans la boutique de leur choix. Aucun mot de passe, aucune application à installer et zéro risque de doublon sous le sapin.",
  },
  {
    question:
      "Peut-on inclure des places de concert, des abonnements ou de la seconde main ?",
    answer:
      "Oui, c'est tout l'avantage d'une liste universelle. Tu peux mélanger des boutiques en ligne, des sites de billetterie, des boutiques locales indépendantes ou des articles de seconde main sans aucune enseigne imposée.",
  },
];

const RELATED_GUIDES = [
  {
    href: "/liste-cadeaux-sans-frais-cagnotte",
    title: "Participations cadeaux sans frais de cagnotte (virement direct)",
    description:
      "Comment regrouper les participations en SEPA, Wero ou TWINT en gardant 100 % du montant.",
  },
  {
    href: "/comparatif-liste-cadeaux-universelle",
    title: "Jolylist vs MesEnvies vs Kadolog : comparatif neutre",
    description:
      "Compare frais, virement direct et absence de compte invité selon ton besoin.",
  },
  {
    href: "/idees-cadeaux/idees-cadeaux-pre-ado-11-12-ans",
    title: "8 idées cadeaux de Noël pré-ado (11–12 ans)",
    description:
      "Des idées adaptées à la transition école/collège avant de passer aux budgets ado.",
  },
  {
    href: "/idees-cadeaux/guide-liste-noel-famille-sans-creer-compte",
    title: "Liste de Noël familiale sans compte invité",
    description:
      "Organiser Noël avec toute la famille sans inscription ni fichier Excel.",
  },
];

function serializeJsonLd(payload: unknown): string {
  return JSON.stringify(payload).replace(/</g, "\\u003c");
}

export default function ModeleListeCadeauxNoelAdoPage() {
  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: PAGE_H1,
    description: metadata.description,
    inLanguage: "fr",
    datePublished: PUBLISHED_DATE_ISO,
    dateModified: PUBLISHED_DATE_ISO,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": CANONICAL_URL,
    },
    author: {
      "@type": "Organization",
      name: "Équipe Jolylist",
      url: LEGAL_CONFIG.appUrl,
    },
    publisher: {
      "@type": "Organization",
      name: "Jolylist",
      url: LEGAL_CONFIG.appUrl,
    },
  };

  const itemListJsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Modèle de liste de Noël ado : les 15 idées tendances 2026",
    numberOfItems: ALL_ESSENTIALS.length,
    itemListElement: ALL_ESSENTIALS.map((item) => ({
      "@type": "ListItem",
      position: item.number,
      name: item.title,
      description: `${item.priceRange} — ${item.reason}`,
    })),
  };

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ_ITEMS.map((entry) => ({
      "@type": "Question",
      name: entry.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: entry.answer,
      },
    })),
  };

  return (
    <main className="min-h-screen bg-cream px-4 py-10 text-ink sm:px-6 sm:py-14">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(articleJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemListJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />

      <article className="mx-auto max-w-4xl">
        {/* Fil d'Ariane */}
        <nav
          aria-label="Fil d'Ariane"
          className="mb-6 flex flex-wrap items-center gap-2 text-xs text-muted sm:text-sm"
        >
          <Link href="/" className="transition hover:text-ink">
            Accueil
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/idees-cadeaux" className="transition hover:text-ink">
            Idées cadeaux
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-medium text-ink">
            Modèle liste de Noël ado 2026
          </span>
        </nav>

        {/* En-tête éditorial */}
        <header className="mb-10 rounded-3xl border border-cream-dark bg-white p-6 shadow-sm sm:p-10">
          <div className="mb-4 flex flex-wrap items-center gap-2.5">
            <span className="rounded-full bg-terracotta-soft px-3 py-1 text-xs font-semibold tracking-wide text-terracotta-ink uppercase">
              Modèle de liste • FR / CH / BE
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs text-muted">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Lecture : 6 min
            </span>
          </div>

          <h1 className="font-serif text-3xl leading-tight font-semibold tracking-tight text-ink sm:text-4xl lg:text-[2.6rem]">
            {PAGE_H1}
          </h1>

          <p className="mt-3 text-xs text-muted sm:text-sm">
            Publié le{" "}
            <time dateTime={PUBLISHED_DATE_ISO}>{PUBLISHED_DATE_LABEL}</time> •
            Mis à jour le{" "}
            <time dateTime={PUBLISHED_DATE_ISO}>{PUBLISHED_DATE_LABEL}</time> •
            Par <span className="font-medium text-ink">Équipe Jolylist</span>
          </p>

          {/* Bloc Réponse directe (Answer-First GEO) */}
          <div className="mt-6 rounded-2xl border border-forest/15 bg-cream/70 p-5 sm:p-6">
            <p className="text-xs font-semibold tracking-wide text-forest uppercase">
              En bref
            </p>
            <p className="mt-2 text-sm leading-relaxed text-ink sm:text-base">
              Une liste de Noël ado réussie en 2026 équilibre{" "}
              <strong>15 idées sur 3 tranches de budget</strong> (petites
              attentions &lt; 35 € / CHF, coups de cœur 35–90 € / CHF et gros
              projets &gt; 90 € / CHF comme un premier smartphone reconditionné,
              un mini vidéoprojecteur ou une console), pour un total indicatif
              de <strong>1 260 à 2 460 € / CHF</strong>. Tes proches réservent
              sans compte et participent à plusieurs par virement direct (SEPA,
              Wero, TWINT) à 0 % de frais.
            </p>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <GuideBulkSelectButton
              items={DRAFT_ESSENTIALS}
              sourceGuideSlug={PAGE_SLUG}
              label="15 idées ado"
            />
            <span className="text-xs text-muted">
              Sélectionne les 15 en un clic puis garde uniquement celles qui
              collent à ton ado.
            </span>
          </div>
        </header>

        {/* Section Tableau budgétaire */}
        <section aria-labelledby="budget-heading" className="mb-12">
          <h2
            id="budget-heading"
            className="font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            Quel budget prévoir pour une liste de Noël ado en 2026 (€ / CHF) ?
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Structurer la liste en trois paliers permet à toute la famille —
            cousins, amis, parrains et grands-parents — de trouver un cadeau à
            son budget, sans jamais pousser à la dépense. Les fourchettes
            ci-dessous reflètent des prix indicatifs constatés en France, en
            Suisse et en Belgique.
          </p>

          <div className="mt-5 overflow-x-auto rounded-2xl border border-cream-dark bg-white shadow-sm">
            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-cream-dark bg-cream/60 text-xs font-semibold tracking-wide text-ink uppercase">
                  <th scope="col" className="px-4 py-3.5 sm:px-5">
                    Tranche de budget
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-center sm:px-5">
                    Idées
                  </th>
                  <th scope="col" className="px-4 py-3.5 sm:px-5">
                    Fourchette indicative
                  </th>
                  <th scope="col" className="px-4 py-3.5 sm:px-5">
                    Mode recommandé
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-dark/70">
                {BUDGET_TIERS.map((tier) => (
                  <tr key={tier.id} className="align-top">
                    <td className="px-4 py-3.5 font-medium text-ink sm:px-5">
                      {tier.heading}
                    </td>
                    <td className="px-4 py-3.5 text-center text-ink sm:px-5">
                      {tier.items.length}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap font-medium text-forest sm:px-5">
                      ~{tier.summaryRange}
                    </td>
                    <td className="px-4 py-3.5 text-muted sm:px-5">
                      {tier.giftingMode}
                    </td>
                  </tr>
                ))}
                <tr className="bg-cream/50 font-semibold text-ink">
                  <td className="px-4 py-3.5 sm:px-5">Total cumulé (si tout)</td>
                  <td className="px-4 py-3.5 text-center sm:px-5">15</td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-forest sm:px-5">
                    ~1 261 – 2 460 € / CHF
                  </td>
                  <td className="px-4 py-3.5 text-xs font-normal text-muted sm:px-5">
                    Tu pioches généralement 5 à 8 idées (ou 1 gros projet
                    collaboratif + 4 attentions)
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 15 idées tendances */}
        <section aria-labelledby="idees-heading" className="mb-12">
          <h2
            id="idees-heading"
            className="font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            Quelles sont les 15 tendances de Noël ado 2026 à reprendre dans ta
            liste ?
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Coche les idées qui correspondent à ses envies : elles restent dans
            ta barre de sélection pour créer ta liste gratuitement, puis y
            coller les liens exacts (neuf ou reconditionné).
          </p>

          <div className="mt-8 space-y-10">
            {BUDGET_TIERS.map((tier) => (
              <div key={tier.id} id={tier.id}>
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-cream-dark pb-2.5">
                  <div>
                    <h3 className="font-serif text-xl font-semibold text-ink sm:text-2xl">
                      {tier.heading}
                    </h3>
                    <p className="mt-1 text-sm text-muted">{tier.subtitle}</p>
                  </div>
                  <span className="rounded-full bg-cream-dark/70 px-3 py-1 text-xs font-medium text-ink">
                    {tier.badge}
                  </span>
                </div>

                <ul className="grid gap-4 sm:grid-cols-2">
                  {tier.items.map((item) => (
                    <li
                      key={item.number}
                      className="flex flex-col justify-between rounded-2xl border border-cream-dark bg-white p-5 shadow-sm transition hover:border-forest/30"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-terracotta-ink">
                            <span>#{item.number}</span>
                            <span aria-hidden="true">•</span>
                            <span>{item.category}</span>
                          </span>
                          <span className="rounded-full bg-cream px-2.5 py-0.5 text-xs font-semibold text-forest">
                            {item.priceRange}
                          </span>
                        </div>

                        <h4 className="mt-2.5 text-base font-semibold leading-snug text-ink">
                          {item.title}
                        </h4>
                        <p className="mt-2 text-sm leading-relaxed text-muted">
                          {item.reason}
                        </p>
                      </div>

                      <div className="mt-4 pt-2">
                        <GuideGiftSelectButton
                          item={toDraftEssential(item)}
                          variant="outline"
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* Encart CTA produit milieu de page */}
        <aside className="mb-12 rounded-3xl bg-forest p-6 text-white shadow-sm sm:p-9">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-xl">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-white/80 uppercase">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Liste universelle gratuite
              </p>
              <h2 className="mt-2 font-serif text-2xl font-semibold leading-snug sm:text-[1.7rem]">
                Finance un seul gros cadeau ado à plusieurs, à 0 % de frais
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-white/85">
                Ajoute des liens de n&apos;importe quelle boutique ou du
                reconditionné. Tes proches réservent en 1 clic sans créer de
                compte et t&apos;envoient leur participation par virement direct
                (SEPA, Wero, TWINT) — zéro cagnotte intégrée ni commission
                prélevée.
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-2.5 sm:items-end">
              <Link
                href="/dashboard/nouvelle-liste?prefillOccasion=No%C3%ABl"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-terracotta px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
              >
                Créer sa liste de Noël gratuite
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/liste/demo"
                className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white/85 underline-offset-4 transition hover:text-white hover:underline"
              >
                Voir un exemple de liste
              </Link>
            </div>
          </div>
        </aside>

        {/* Section pièges à éviter */}
        <section aria-labelledby="pieges-heading" className="mb-12">
          <h2
            id="pieges-heading"
            className="font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            Quels sont les 6 pièges à éviter sur une liste de Noël ado ?
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Six erreurs fréquentes qui finissent en échanges après les fêtes ou
            en frais inutiles sur les gros cadeaux communs.
          </p>

          <ul className="mt-5 grid gap-3.5 sm:grid-cols-2">
            {AVOID_CHECKLIST.map((entry) => (
              <li
                key={entry.item}
                className="rounded-2xl border border-cream-dark bg-white p-4 shadow-sm"
              >
                <div className="flex items-start gap-2.5">
                  <XCircle
                    className="mt-0.5 h-5 w-5 shrink-0 text-terracotta"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {entry.item}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted sm:text-sm">
                      {entry.alternative}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Section co-construction */}
        <section aria-labelledby="co-construction-heading" className="mb-12">
          <h2
            id="co-construction-heading"
            className="font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            Comment co-construire la liste avec ton ado sans tension ?
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm">
              <CheckCircle2
                className="h-5 w-5 text-forest"
                aria-hidden="true"
              />
              <h3 className="mt-2.5 text-sm font-semibold text-ink">
                1 seul gros projet
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted sm:text-sm">
                Choisissez ensemble un grand objectif prioritaire (téléphone
                reconditionné, console, casque, mobilité) plutôt que d&apos;en
                empiler plusieurs.
              </p>
            </div>
            <div className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm">
              <CheckCircle2
                className="h-5 w-5 text-forest"
                aria-hidden="true"
              />
              <h3 className="mt-2.5 text-sm font-semibold text-ink">
                Des liens précis
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted sm:text-sm">
                Laisse-le coller les liens exacts (taille, coloris, tome) :
                chaque proche achète serein sans craindre de se tromper.
              </p>
            </div>
            <div className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm">
              <CheckCircle2
                className="h-5 w-5 text-forest"
                aria-hidden="true"
              />
              <h3 className="mt-2.5 text-sm font-semibold text-ink">
                Un cadre clair
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted sm:text-sm">
                Si un premier téléphone est au programme, posez les règles
                d&apos;usage (horaires, recharge hors chambre, forfait) avant de
                partager la liste.
              </p>
            </div>
          </div>
        </section>

        {/* Section FAQ (alignée mot pour mot avec le JSON-LD FAQPage) */}
        <section aria-labelledby="faq-heading" className="mb-12">
          <h2
            id="faq-heading"
            className="flex items-center gap-2 font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            <HelpCircle
              className="h-6 w-6 shrink-0 text-terracotta"
              aria-hidden="true"
            />
            Questions fréquentes sur la liste de Noël ado
          </h2>

          <div className="mt-5 space-y-3.5">
            {FAQ_ITEMS.map((entry) => (
              <div
                key={entry.question}
                className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm"
              >
                <h3 className="text-base font-semibold text-ink">
                  {entry.question}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  {entry.answer}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Maillage interne */}
        <section aria-labelledby="maillage-heading" className="mb-12">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="maillage-heading"
              className="font-serif text-2xl font-semibold text-ink"
            >
              Pour aller plus loin sur tes listes de Noël
            </h2>
            <Link
              href="/idees-cadeaux"
              className="inline-flex items-center gap-1 text-sm font-medium text-forest transition hover:underline"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Tous les guides idées cadeaux
            </Link>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {RELATED_GUIDES.map((guide) => (
              <Link
                key={guide.href}
                href={guide.href}
                className="group rounded-2xl border border-cream-dark bg-white p-5 shadow-sm transition hover:border-forest/35"
              >
                <h3 className="text-base font-semibold text-ink transition group-hover:text-forest">
                  {guide.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">
                  {guide.description}
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-terracotta-ink">
                  Lire le guide
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* CTA final */}
        <section className="mb-10 rounded-3xl border border-cream-dark bg-white p-6 text-center shadow-sm sm:p-10">
          <h2 className="font-serif text-2xl font-semibold text-ink sm:text-3xl">
            Prêt à lancer sa liste de Noël ado sans frais ni doublon ?
          </h2>
          <p className="mx-auto mt-2.5 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
            Gratuit pour démarrer, liens universels (neuf ou reconditionné),
            zéro compte requis pour tes proches et 0 % de commission sur les
            participations par virement direct (SEPA, Wero, TWINT).
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/dashboard/nouvelle-liste?prefillOccasion=No%C3%ABl"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-forest px-6 py-3 text-sm font-semibold text-white transition hover:opacity-90"
            >
              Créer ma liste gratuite
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/liste/demo"
              className="inline-flex items-center justify-center rounded-full border border-cream-dark bg-cream px-5 py-3 text-sm font-semibold text-ink transition hover:border-forest/40"
            >
              Explorer la démo
            </Link>
          </div>
        </section>

        {/* Bloc Crédibilité E-E-A-T */}
        <footer className="rounded-2xl border border-cream-dark bg-cream/60 p-5 text-xs leading-relaxed text-muted">
          <div className="flex items-start gap-2.5">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-forest"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-ink">
                Rédigé par l&apos;Équipe Jolylist — Transparence &amp;
                indépendance
              </p>
              <p className="mt-1">
                Guide publié et mis à jour le{" "}
                <time dateTime={PUBLISHED_DATE_ISO}>
                  {PUBLISHED_DATE_LABEL}
                </time>
                . Les fourchettes de prix sont indicatives (sans scraping ni
                faux prix barrés). Jolylist est gratuit pour créer et partager
                ta liste (sans abonnement). Le projet se finance en toute
                transparence grâce à des liens d&apos;affiliation marchands sur
                certaines fiches et des Pass optionnels (Radar Prix IA, Pack
                Fête, Pack Complet), sans influencer nos recommandations.
              </p>
            </div>
          </div>
        </footer>
      </article>
    </main>
  );
}
