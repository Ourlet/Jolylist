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

const PAGE_SLUG = "liste-naissance-minimaliste";
const CANONICAL_URL = `${LEGAL_CONFIG.appUrl}/${PAGE_SLUG}`;
const PUBLISHED_DATE_ISO = "2026-12-30";
const PUBLISHED_DATE_LABEL = "30 décembre 2026";
const PAGE_H1 =
  "Modèle liste de naissance minimaliste : les 15 essentiels sans superflu";

export const metadata: Metadata = {
  title: "Liste de naissance minimaliste : 15 essentiels — Jolylist",
  description:
    "Modèle de liste de naissance minimaliste (FR, CH, BE) : les 15 essentiels par budget (€ / CHF), tableau comparatif et liste gratuite sans frais.",
  alternates: {
    canonical: CANONICAL_URL,
  },
  openGraph: {
    type: "article",
    locale: "fr_FR",
    siteName: "Jolylist",
    title: "Liste de naissance minimaliste : 15 essentiels — Jolylist",
    description:
      "Modèle de liste de naissance minimaliste (FR, CH, BE) : les 15 essentiels par budget (€ / CHF), tableau comparatif et liste gratuite sans frais.",
    url: CANONICAL_URL,
    publishedTime: `${PUBLISHED_DATE_ISO}T00:00:00.000Z`,
    modifiedTime: `${PUBLISHED_DATE_ISO}T00:00:00.000Z`,
  },
  twitter: {
    card: "summary_large_image",
    title: "Liste de naissance minimaliste : 15 essentiels — Jolylist",
    description:
      "Modèle de liste de naissance minimaliste (FR, CH, BE) : les 15 essentiels par budget (€ / CHF), tableau comparatif et liste gratuite sans frais.",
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
    heading: "Petits budgets (< 25 € / CHF)",
    subtitle:
      "Des indispensables utiles dès le retour de la maternité, parfaits pour les amis, collègues ou petites attentions.",
    badge: "Achat libre",
    summaryRange: "70 – 109 € / CHF",
    giftingMode: "Achat libre (amis, collègues, petites attentions)",
    items: [
      {
        number: 1,
        title: "Lot de 4 à 6 langes en gaze de coton bio",
        category: "Soin & Quotidien",
        priceRange: "15 – 22 € / CHF",
        prefillPrice: 19,
        reason:
          "Ils servent à tout : protéger l'épaule, essuyer les petits accidents, improviser un drap d'appoint ou un pare-soleil léger.",
      },
      {
        number: 2,
        title: "Thermomètre de bain + thermomètre médical frontal ou rectal",
        category: "Soin & Hygiène",
        priceRange: "15 – 24 € / CHF",
        prefillPrice: 20,
        reason:
          "Un duo simple et rassurant pour contrôler la température de l'eau à 37 °C et réagir vite en cas de fièvre.",
      },
      {
        number: 3,
        title: "Cape de bain en coton doux",
        category: "Bain",
        priceRange: "18 – 25 € / CHF",
        prefillPrice: 22,
        reason:
          "Enveloppe bébé de la tête aux pieds à la sortie du bain pour éviter qu'il ne se refroidisse; deux exemplaires suffisent largement.",
      },
      {
        number: 4,
        title: "Livre contrasté noir et blanc (tissu ou cartonné)",
        category: "Éveil",
        priceRange: "10 – 18 € / CHF",
        prefillPrice: 14,
        reason:
          "Les contrastes forts stimulent la vision des nouveau-nés dès les premières semaines, sans bruit ni pile ni sur-stimulation.",
      },
      {
        number: 5,
        title: "Anneau de dentition en caoutchouc naturel",
        category: "Éveil",
        priceRange: "12 – 20 € / CHF",
        prefillPrice: 16,
        reason:
          "Facile à attraper par de petites mains et lavable en un instant, il soulage les gencives dès l'apparition des premières poussées.",
      },
    ],
  },
  {
    id: "budgets-intermediaires",
    heading: "Budgets intermédiaires (25 – 60 € / CHF)",
    subtitle:
      "Le cœur pratique de la liste, facile à offrir en neuf comme en seconde main propre.",
    badge: "Achat libre ou seconde main",
    summaryRange: "178 – 260 € / CHF",
    giftingMode: "Achat libre en boutique ou seconde main",
    items: [
      {
        number: 6,
        title: "Gigoteuse naissance évolutive (0–6 mois, TOG adapté à la saison)",
        category: "Sommeil",
        priceRange: "35 – 55 € / CHF",
        prefillPrice: 45,
        reason:
          "Indispensable pour un sommeil sécurisé sans couverture ni couette. Choisis le TOG en fonction de la température de la chambre.",
      },
      {
        number: 7,
        title: "Tapis d'éveil épais et lavable (ou matelas de motricité libre)",
        category: "Éveil",
        priceRange: "45 – 60 € / CHF",
        prefillPrice: 55,
        reason:
          "Offre un espace ferme et confortable au sol pour bouger librement, bien plus durable et utile qu'une arche sophistiquée.",
      },
      {
        number: 8,
        title: "Baignoire bébé simple ou réducteur pliable",
        category: "Bain",
        priceRange: "28 – 45 € / CHF",
        prefillPrice: 35,
        reason:
          "Limite la consommation d'eau et se range facilement même dans une petite salle de bain. Inutile d'ajouter un transat intégré complexe.",
      },
      {
        number: 9,
        title: "Veilleuse nomade rechargeable à lumière chaude",
        category: "Sommeil",
        priceRange: "25 – 40 € / CHF",
        prefillPrice: 32,
        reason:
          "Éclaire juste ce qu'il faut pendant les tétées ou biberons nocturnes sans réveiller bébé ni les parents.",
      },
      {
        number: 10,
        title: "Sac à langer pratique (ou sac à dos familial compartimenté)",
        category: "Sorties",
        priceRange: "45 – 60 € / CHF",
        prefillPrice: 55,
        reason:
          "Un sac à dos sobre et lavable libère les deux mains et continue à servir pour les week-ends quand bébé grandit.",
      },
    ],
  },
  {
    id: "gros-equipements",
    heading: "Gros équipements (> 60 € / CHF, à offrir à plusieurs)",
    subtitle:
      "Cinq achats structurants sur lesquels tes proches peuvent se regrouper par virement direct (SEPA, Wero, TWINT), à 0 % de commission.",
    badge: "À plusieurs — 0 % frais",
    summaryRange: "895 – 1 450 € / CHF",
    giftingMode:
      "Participation à plusieurs par virement direct (SEPA, Wero, TWINT — 0 % frais)",
    items: [
      {
        number: 11,
        title: "Siège-auto coque i-Size sécurisé (homologué R129)",
        category: "Transport",
        priceRange: "180 – 280 € / CHF",
        prefillPrice: 220,
        reason:
          "L'unique équipement à privilégier neuf ou auprès d'une source 100 % sûre (sans accident). La norme R129 facilite le choix par taille.",
      },
      {
        number: 12,
        title: "Écharpe de portage ou porte-bébé physiologique évolutif",
        category: "Sorties",
        priceRange: "90 – 160 € / CHF",
        prefillPrice: 125,
        reason:
          "Rassure bébé tout contre toi et te permet de sortir dans les escaliers, transports ou chemins sans poussette.",
      },
      {
        number: 13,
        title: "Lit cododo ou lit à barreaux évolutif + matelas ferme neuf",
        category: "Sommeil",
        priceRange: "180 – 320 € / CHF",
        prefillPrice: 240,
        reason:
          "Un lit évolutif accompagne bébé plusieurs années. Seul le matelas doit impérativement être neuf et bien ferme pour la sécurité.",
      },
      {
        number: 14,
        title: "Poussette compacte évolutive (adaptée ville ou chemins)",
        category: "Sorties",
        priceRange: "280 – 450 € / CHF",
        prefillPrice: 350,
        reason:
          "Un châssis compact et maniable évite de bloquer le coffre ou l'entrée. Il se trouve aussi très facilement reconditionné.",
      },
      {
        number: 15,
        title:
          "Chaise haute évolutive avec kit nouveau-né (ou transat ergonomique)",
        category: "Repas & Quotidien",
        priceRange: "165 – 240 € / CHF",
        prefillPrice: 195,
        reason:
          "Suit l'enfant de la diversification jusqu'à la maternelle, ce qui évite d'acheter un transat séparé puis une chaise jetable.",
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
    occasion: "Naissance",
    age: 0,
  };
}

const DRAFT_ESSENTIALS: DraftSelectedGift[] =
  ALL_ESSENTIALS.map(toDraftEssential);

const SKIP_CHECKLIST = [
  {
    item: "Chauffe-biberon dédié",
    alternative:
      "Un biberon à température ambiante ou un simple bol d'eau tiède fonctionne très bien et libère le plan de travail.",
  },
  {
    item: "Poubelle à couches à recharges propriétaires",
    alternative:
      "Une poubelle classique à couvercle hermétique (et des sacs standards) coûte nettement moins cher sur 2 ans.",
  },
  {
    item: "Stérilisateur micro-ondes",
    alternative:
      "Un lavage soigneux à l'eau chaude et au liquide vaisselle suffit pour un bébé né à terme et en bonne santé.",
  },
  {
    item: "Chaussures rigides avant la marche",
    alternative:
      "Des chaussettes souples ou des chaussons en cuir fin laissent les pieds se développer naturellement.",
  },
  {
    item: "Tour de lit rembourré",
    alternative:
      "Déconseillé pour la sécurité du sommeil du nourrisson : un lit vide avec gigoteuse reste la recommandation sûre.",
  },
  {
    item: "Parc rigide encombrant",
    alternative:
      "Un grand tapis de motricité libre au sol est plus stimulant, moins cher et facile à rouler le soir.",
  },
];

const FAQ_ITEMS = [
  {
    question:
      "Combien d'articles faut-il mettre sur une liste de naissance minimaliste ?",
    answer:
      "Entre 12 et 18 articles ciblés couvrent l'ensemble des 6 premiers mois sans encombrer ton logement. Avec 15 essentiels répartis sur trois tranches de budget, chaque proche trouve une idée adaptée sans que tu te retrouves avec des doublons ou des objets jamais sortis de leur carton.",
  },
  {
    question: "Quand faut-il créer et partager sa liste de naissance ?",
    answer:
      "L'idéal est de préparer ta liste autour du 6e mois et de la partager dès le 7e mois de grossesse, uniquement avec les personnes qui te demandent des idées ou souhaitent participer. Cela laisse le temps aux proches de s'organiser pour les gros équipements sans précipitation.",
  },
  {
    question:
      "Mes proches doivent-ils créer un compte pour réserver un cadeau sur Jolylist ?",
    answer:
      "Non. Tes proches ouvrent simplement le lien de ta liste, réservent un cadeau en un clic et l'achètent dans la boutique de leur choix (ou en seconde main). Zéro mot de passe, zéro application à installer : pratique pour les grands-parents comme pour les collègues.",
  },
  {
    question:
      "Comment financer un gros équipement à plusieurs sans payer de frais de cagnotte ?",
    answer:
      "Jolylist n'est pas une cagnotte intégrée et n'encaisse jamais l'argent des invités. Sur un gros article, tes proches indiquent simplement leur montant de participation puis t'envoient la somme par virement direct (SEPA ou QR-facture, Wero en France, TWINT en Suisse) : 0 % de commission, 0 frais cachés, tout arrive directement sur ton compte.",
  },
  {
    question:
      "Peut-on inclure des articles de seconde main ou de boutiques locales ?",
    answer:
      "Oui, c'est tout l'intérêt d'une liste universelle. Tu peux coller le lien de n'importe quelle boutique en ligne ou ajouter une fiche libre (enseigne indépendante, artisan local, seconde main) sans aucune enseigne imposée.",
  },
];

const RELATED_GUIDES = [
  {
    href: "/comparatif-liste-cadeaux-universelle",
    title: "Jolylist vs MesEnvies vs Kadolog : comparatif neutre",
    description:
      "Compare frais, virement direct (SEPA, Wero, TWINT) et absence de compte invité.",
  },
  {
    href: "/liste-cadeaux-sans-frais-cagnotte",
    title: "Participations cadeaux sans frais de cagnotte (virement direct)",
    description:
      "Comment financer tes gros équipements à plusieurs en gardant 100 % du montant.",
  },
  {
    href: "/idees-cadeaux/idees-cadeaux-naissance-utiles-parents",
    title: "Idées de cadeaux de naissance utiles pour les parents",
    description:
      "Des attentions concrètes qui soulagent vraiment le quotidien des jeunes parents.",
  },
  {
    href: "/idees-cadeaux/gros-cadeaux-enfant-a-offrir-a-plusieurs",
    title: "Gros cadeaux enfant à offrir à plusieurs",
    description:
      "Comment organiser facilement une participation commune sans frais cachés.",
  },
];

function serializeJsonLd(payload: unknown): string {
  return JSON.stringify(payload).replace(/</g, "\\u003c");
}

export default function ListeNaissanceMinimalistePage() {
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
    name: "Les 15 essentiels d'une liste de naissance minimaliste",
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
            Liste de naissance minimaliste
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
              Une liste de naissance minimaliste regroupe{" "}
              <strong>15 essentiels utiles dès les 6 premiers mois</strong>{" "}
              (sommeil, sorties, repas, soin et éveil), pour un budget global
              d&apos;environ <strong>1 140 à 1 820 € / CHF</strong> selon que tu
              choisisses du neuf ou de la seconde main. L&apos;objectif : éviter
              l&apos;encombrement et les doublons, en laissant tes proches
              réserver librement ou participer à plusieurs par virement direct à
              0 % de frais.
            </p>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <GuideBulkSelectButton
              items={DRAFT_ESSENTIALS}
              sourceGuideSlug={PAGE_SLUG}
              label="15 essentiels"
            />
            <span className="text-xs text-muted">
              Sélectionne les 15 en un clic puis décoche ceux que tu as déjà.
            </span>
          </div>
        </header>

        {/* Section Tableau budgétaire */}
        <section aria-labelledby="budget-heading" className="mb-12">
          <h2
            id="budget-heading"
            className="font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            Quel budget prévoir pour une liste de naissance minimaliste (€ /
            CHF) ?
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Répartir tes 15 articles sur trois tranches permet à chacun de
            participer selon ses moyens, sans jamais pousser à la dépense. Les
            fourchettes ci-dessous reflètent des prix indicatifs constatés en
            France, en Suisse et en Belgique.
          </p>

          <div className="mt-5 overflow-x-auto rounded-2xl border border-cream-dark bg-white shadow-sm">
            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-cream-dark bg-cream/60 text-xs font-semibold tracking-wide text-ink uppercase">
                  <th scope="col" className="px-4 py-3.5 sm:px-5">
                    Tranche de budget
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-center sm:px-5">
                    Articles
                  </th>
                  <th scope="col" className="px-4 py-3.5 sm:px-5">
                    Budget estimé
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
                  <td className="px-4 py-3.5 sm:px-5">Total estimé</td>
                  <td className="px-4 py-3.5 text-center sm:px-5">15</td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-forest sm:px-5">
                    ~1 143 – 1 819 € / CHF
                  </td>
                  <td className="px-4 py-3.5 text-xs font-normal text-muted sm:px-5">
                    Modulable à la baisse avec la seconde main ou le prêt
                    familial
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 15 essentiels */}
        <section aria-labelledby="essentiels-heading" className="mb-12">
          <h2
            id="essentiels-heading"
            className="font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            Quels sont les 15 essentiels à mettre sur ta liste de naissance
            minimaliste ?
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Chaque article peut être ajouté en un clic dans ton atelier Jolylist
            pour ensuite y coller le lien exact de la boutique (ou de la seconde
            main) que tu préfères.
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
                Crée ta liste minimaliste en 2 minutes, sans enseigne imposée
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-white/85">
                Ajoute des articles de n&apos;importe quelle boutique (ou de la
                seconde main). Tes proches réservent en 1 clic sans créer de
                compte et participent aux gros équipements par virement direct
                (SEPA, Wero, TWINT) à 0 % de frais — zéro cagnotte bloquée.
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-2.5 sm:items-end">
              <Link
                href="/dashboard/nouvelle-liste?prefillOccasion=Naissance"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-terracotta px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
              >
                Créer ma liste naissance gratuite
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

        {/* Section anti-superflu */}
        <section aria-labelledby="superflu-heading" className="mb-12">
          <h2
            id="superflu-heading"
            className="font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            Que peut-on rayer sans regret d&apos;une liste de naissance ?
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Ces six achats reviennent souvent sur les listes classiques, alors
            qu&apos;ils restent au placard ou peuvent être remplacés par une
            solution plus simple et moins chère.
          </p>

          <ul className="mt-5 grid gap-3.5 sm:grid-cols-2">
            {SKIP_CHECKLIST.map((entry) => (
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

        {/* Section partage bienveillant */}
        <section aria-labelledby="partage-heading" className="mb-12">
          <h2
            id="partage-heading"
            className="font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            Comment partager ta liste sans mettre tes proches mal à l&apos;aise ?
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm">
              <CheckCircle2
                className="h-5 w-5 text-forest"
                aria-hidden="true"
              />
              <h3 className="mt-2.5 text-sm font-semibold text-ink">
                Partage autour du 7e mois
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted sm:text-sm">
                Envoie le lien d&apos;abord à ceux qui te demandent des idées.
                Personne ne se sent obligé et tu gardes le contrôle sur les
                délais.
              </p>
            </div>
            <div className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm">
              <CheckCircle2
                className="h-5 w-5 text-forest"
                aria-hidden="true"
              />
              <h3 className="mt-2.5 text-sm font-semibold text-ink">
                Varie les budgets
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted sm:text-sm">
                Associer cinq petites attentions à moins de 25 € / CHF et cinq
                gros équipements à partager rend la liste confortable pour tout
                le monde.
              </p>
            </div>
            <div className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm">
              <CheckCircle2
                className="h-5 w-5 text-forest"
                aria-hidden="true"
              />
              <h3 className="mt-2.5 text-sm font-semibold text-ink">
                Autorise la seconde main
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted sm:text-sm">
                Précise dans ton mot d&apos;accueil que l&apos;occasion en très
                bon état est bienvenue (hors matelas neuf et siège-auto sûr).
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
            Questions fréquentes sur la liste de naissance minimaliste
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
              Pour continuer à préparer l&apos;arrivée de bébé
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
            Prêt à lancer ta liste de naissance sans superflu ?
          </h2>
          <p className="mx-auto mt-2.5 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
            Gratuit pour démarrer, zéro doublon, zéro compte requis pour tes
            proches et 0 % de commission sur les participations par virement
            direct (SEPA, Wero, TWINT).
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/dashboard/nouvelle-liste?prefillOccasion=Naissance"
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
                . Jolylist est gratuit pour créer et partager ta liste (sans
                abonnement). Le projet se finance en toute transparence grâce à
                des liens d&apos;affiliation marchands sur certaines fiches et
                des Pass optionnels (Radar Prix IA, Pack Fête, Pack Complet),
                sans influencer nos recommandations ni les prix affichés.
              </p>
            </div>
          </div>
        </footer>
      </article>
    </main>
  );
}
