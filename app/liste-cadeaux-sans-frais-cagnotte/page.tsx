import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  HelpCircle,
  Landmark,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { LEGAL_CONFIG } from "@/lib/legal-config";

const PAGE_SLUG = "liste-cadeaux-sans-frais-cagnotte";
const CANONICAL_URL = `${LEGAL_CONFIG.appUrl}/${PAGE_SLUG}`;
const PUBLISHED_DATE_ISO = "2026-12-30";
const PUBLISHED_DATE_LABEL = "30 décembre 2026";
const PAGE_H1 =
  "Recevoir des participations cadeaux sans frais de cagnotte grâce au virement direct";

export const metadata: Metadata = {
  title: "Liste de cadeaux sans frais de cagnotte : guide — Jolylist",
  description:
    "Reçois des participations cadeaux sans frais de cagnotte en France, Suisse et Belgique : virement SEPA, Wero et TWINT à 0 % de commission avec Jolylist.",
  alternates: {
    canonical: CANONICAL_URL,
  },
  openGraph: {
    type: "article",
    locale: "fr_FR",
    siteName: "Jolylist",
    title: "Liste de cadeaux sans frais de cagnotte : guide — Jolylist",
    description:
      "Reçois des participations cadeaux sans frais de cagnotte en France, Suisse et Belgique : virement SEPA, Wero et TWINT à 0 % de commission avec Jolylist.",
    url: CANONICAL_URL,
    publishedTime: `${PUBLISHED_DATE_ISO}T00:00:00.000Z`,
    modifiedTime: `${PUBLISHED_DATE_ISO}T00:00:00.000Z`,
  },
  twitter: {
    card: "summary_large_image",
    title: "Liste de cadeaux sans frais de cagnotte : guide — Jolylist",
    description:
      "Reçois des participations cadeaux sans frais de cagnotte en France, Suisse et Belgique : virement SEPA, Wero et TWINT à 0 % de commission avec Jolylist.",
  },
};

const SAVINGS_ROWS = [
  {
    collected: "300 € / CHF",
    directNet: "300 € / CHF",
    directFee: "0 € / CHF (0 %)",
    potFee: "9 à 12 € / CHF",
    potNet: "288 à 291 € / CHF",
  },
  {
    collected: "600 € / CHF",
    directNet: "600 € / CHF",
    directFee: "0 € / CHF (0 %)",
    potFee: "18 à 24 € / CHF",
    potNet: "576 à 582 € / CHF",
  },
  {
    collected: "1 200 € / CHF",
    directNet: "1 200 € / CHF",
    directFee: "0 € / CHF (0 %)",
    potFee: "36 à 48 € / CHF",
    potNet: "1 152 à 1 164 € / CHF",
  },
];

const PAYMENT_REGIONS = [
  {
    country: "France",
    currency: "EUR (€)",
    methods: "Wero instantané ou virement bancaire SEPA",
    detail:
      "Wero remplace Paylib entre particuliers : tes proches t'envoient leur participation instantanément depuis leur application bancaire, avec ton numéro de mobile ou un simple virement SEPA.",
  },
  {
    country: "Suisse",
    currency: "CHF",
    methods: "TWINT ou QR-facture / IBAN suisse",
    detail:
      "TWINT est le réflexe de la plupart des familles en Suisse pour les transferts gratuits entre particuliers. Pour les grands-parents moins mobiles, l'IBAN CH reste toujours disponible.",
  },
  {
    country: "Belgique",
    currency: "EUR (€)",
    methods: "Virement SEPA instantané, Wero ou Payconiq",
    detail:
      "Les virements SEPA instantanés en euros sont simples et sans frais entre banques européennes. Tes proches indiquent simplement le libellé du cadeau choisi.",
  },
];

const HOWTO_STEPS = [
  {
    name: "Créer ta liste universelle et ajouter tes gros cadeaux",
    text: "Ajoute les articles qui te font plaisir (poussette, vélo, meuble, week-end) depuis n'importe quelle boutique en ligne ou physique, et active l'option de participation à plusieurs sur les montants élevés.",
  },
  {
    name: "Renseigner tes coordonnées de virement direct",
    text: "Indique les moyens de transfert que tu utilises au quotidien (IBAN SEPA / QR-facture, numéro Wero ou TWINT) afin que tes proches te versent l'argent directement, sans intermédiaire.",
  },
  {
    name: "Partager le lien unique sans création de compte",
    text: "Envoie le lien Jolylist par SMS, WhatsApp ou faire-part. Tes proches cliquent sur l'article, indiquent leur participation pour éviter les doublons et font leur virement direct en 30 secondes.",
  },
  {
    name: "Recevoir 100 % des fonds et acheter librement",
    text: "Chaque participation arrive directement sur ton compte bancaire (0 % de commission, aucun argent bloqué). Tu achètes ensuite le cadeau dans la boutique de ton choix — neuf ou seconde main.",
  },
];

const FAQ_ITEMS = [
  {
    question:
      "Jolylist propose-t-il une cagnotte en ligne avec paiement par carte bancaire ?",
    answer:
      "Non. Jolylist n'est pas une cagnotte intégrée et n'encaisse jamais l'argent de tes invités. Les participations passent uniquement par virement direct (SEPA / QR-facture, Wero, TWINT) entre tes proches et ton compte personnel, ce qui garantit 0 % de commission et aucun délai de déblocage.",
  },
  {
    question:
      "Est-ce vraiment sûr de partager ses coordonnées bancaires sur une liste privée ?",
    answer:
      "Oui, à condition de diffuser le lien de ta liste uniquement auprès de ton cercle de proches (famille, amis, collègues). Les pages de listes privées Jolylist ne sont pas indexées sur Google (`robots.txt` bloque `/liste/`), et tu peux choisir les informations que tu partages.",
  },
  {
    question:
      "Comment savoir qui a participé et remercier tout le monde facilement ?",
    answer:
      "Dès qu'un proche déclare sa participation sur Jolylist, son prénom, son petit mot et le montant annoncé s'affichent dans ton tableau de bord parent. La barre de progression du cadeau se met à jour automatiquement pour éviter de dépasser l'objectif.",
  },
  {
    question:
      "Que se passe-t-il si ma famille habite dans plusieurs pays (France, Suisse, Belgique) ?",
    answer:
      "Tu peux proposer plusieurs options simples en parallèle : Wero ou virement SEPA pour la France et la Belgique en euros, et TWINT ou IBAN CHF pour la Suisse. Tes proches choisissent simplement le canal gratuit qu'ils utilisent déjà.",
  },
  {
    question:
      "Une cagnotte payante classique garde-t-elle un avantage ?",
    answer:
      "Oui : si tu organises un événement avec des dizaines de participants qui ne se connaissent pas et que tu veux impérativement le paiement par carte bancaire en un clic, une cagnotte en ligne classique reste pratique malgré les frais éventuels (ou l'obligation de dépenser en carte-cadeau).",
  },
];

const RELATED_LINKS = [
  {
    href: "/comparatif-liste-cadeaux-universelle",
    title: "Jolylist vs MesEnvies vs Kadolog : comparatif neutre",
    description:
      "Compare en un coup d'œil les frais, les modes de versement et l'absence de compte invité.",
  },
  {
    href: "/liste-naissance-minimaliste",
    title: "Modèle liste de naissance minimaliste : 15 essentiels",
    description:
      "Cinq gros équipements idéaux à financer à plusieurs par virement direct.",
  },
  {
    href: "/idees-cadeaux/gros-cadeaux-enfant-a-offrir-a-plusieurs",
    title: "8 gros cadeaux enfant à offrir à plusieurs",
    description:
      "Vélo, cuisine en bois, maison de poupées ou grand coffret LEGO : nos idées durables.",
  },
  {
    href: "/idees-cadeaux/guide-organiser-liste-anniversaire-zero-doublon",
    title: "Liste d'anniversaire enfant : éviter les doublons",
    description:
      "La méthode simple pour centraliser envies et participations sans fil WhatsApp interminable.",
  },
];

function serializeJsonLd(payload: unknown): string {
  return JSON.stringify(payload).replace(/</g, "\\u003c");
}

export default function ListeCadeauxSansFraisCagnottePage() {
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

  const howToJsonLd = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: "Comment organiser une participation cadeau à plusieurs sans frais de cagnotte",
    description:
      "Étapes pour recevoir des participations cadeaux par virement direct (SEPA, Wero, TWINT) à 0 % de commission avec Jolylist.",
    step: HOWTO_STEPS.map((step, idx) => ({
      "@type": "HowToStep",
      position: idx + 1,
      name: step.name,
      text: step.text,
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
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(howToJsonLd) }}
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
            Participations sans frais de cagnotte
          </span>
        </nav>

        {/* En-tête éditorial */}
        <header className="mb-10 rounded-3xl border border-cream-dark bg-white p-6 shadow-sm sm:p-10">
          <div className="mb-4 flex flex-wrap items-center gap-2.5">
            <span className="rounded-full bg-terracotta-soft px-3 py-1 text-xs font-semibold tracking-wide text-terracotta-ink uppercase">
              Guide pratique • FR / CH / BE
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs text-muted">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Lecture : 5 min
            </span>
          </div>

          <h1 className="font-serif text-3xl leading-tight font-semibold tracking-tight text-ink sm:text-4xl lg:text-[2.5rem]">
            {PAGE_H1}
          </h1>

          <p className="mt-3 text-xs text-muted sm:text-sm">
            Publié le{" "}
            <time dateTime={PUBLISHED_DATE_ISO}>{PUBLISHED_DATE_LABEL}</time> •
            Mis à jour le{" "}
            <time dateTime={PUBLISHED_DATE_ISO}>{PUBLISHED_DATE_LABEL}</time> •
            Par <span className="font-medium text-ink">Équipe Jolylist</span>
          </p>

          {/* Réponse directe Answer-First */}
          <div className="mt-6 rounded-2xl border border-forest/15 bg-cream/70 p-5 sm:p-6">
            <p className="text-xs font-semibold tracking-wide text-forest uppercase">
              En bref
            </p>
            <p className="mt-2 text-sm leading-relaxed text-ink sm:text-base">
              Pour éviter les <strong>3 % à 4 % de frais</strong> prélevés par
              la plupart des cagnottes en ligne classiques lors d&apos;un
              virement bancaire, le plus simple est de passer par une liste de
              cadeaux à <strong>participation directe</strong>. Jolylist
              n&apos;encaisse pas l&apos;argent : tes proches annoncent leur
              montant en 1 clic sans compte et t&apos;envoient la somme par
              virement SEPA / QR-facture, Wero ou TWINT à{" "}
              <strong>0 % de commission</strong>.
            </p>
          </div>
        </header>

        {/* Tableau d'économies */}
        <section aria-labelledby="economies-heading" className="mb-12">
          <h2
            id="economies-heading"
            className="flex items-center gap-2 font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            <Wallet
              className="h-6 w-6 shrink-0 text-terracotta"
              aria-hidden="true"
            />
            Combien économises-tu avec le virement direct face à une cagnotte
            commissionnée ?
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Les commissions varient d&apos;une plateforme à l&apos;autre (et
            disparaissent parfois si tu acceptes une carte-cadeau partenaire).
            Le tableau ci-dessous illustre l&apos;écart constaté avec une
            cagnotte facturant 3 % à 4 % sur un retrait vers un compte bancaire.
          </p>

          <div className="mt-5 overflow-x-auto rounded-2xl border border-cream-dark bg-white shadow-sm">
            <table className="w-full min-w-[580px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-cream-dark bg-cream/60 text-xs font-semibold tracking-wide text-ink uppercase">
                  <th scope="col" className="px-4 py-3.5 sm:px-5">
                    Montant offert
                  </th>
                  <th
                    scope="col"
                    className="bg-forest/5 px-4 py-3.5 text-forest sm:px-5"
                  >
                    Reçu (virement direct)
                  </th>
                  <th scope="col" className="px-4 py-3.5 sm:px-5">
                    Frais (cagnotte 3–4 %)
                  </th>
                  <th scope="col" className="px-4 py-3.5 sm:px-5">
                    Net perçu (cagnotte)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-dark/70">
                {SAVINGS_ROWS.map((row) => (
                  <tr key={row.collected}>
                    <td className="px-4 py-3.5 font-medium text-ink sm:px-5">
                      {row.collected}
                    </td>
                    <td className="bg-forest/5 px-4 py-3.5 font-semibold text-forest sm:px-5">
                      {row.directNet}{" "}
                      <span className="block text-xs font-normal text-forest/80">
                        {row.directFee}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-terracotta-ink sm:px-5">
                      {row.potFee}
                    </td>
                    <td className="px-4 py-3.5 text-muted sm:px-5">
                      {row.potNet}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2.5 text-xs text-muted">
            Précision honnête : l&apos;avantage d&apos;une cagnotte classique
            reste le paiement direct par carte bancaire en un clic pour un grand
            groupe de participants qui ne se connaissent pas.
          </p>
        </section>

        {/* Moyens de paiement FR / CH / BE */}
        <section aria-labelledby="paiements-heading" className="mb-12">
          <h2
            id="paiements-heading"
            className="flex items-center gap-2 font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            <Landmark
              className="h-6 w-6 shrink-0 text-terracotta"
              aria-hidden="true"
            />
            Quels moyens de paiement direct utiliser en France, en Suisse et en
            Belgique ?
          </h2>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {PAYMENT_REGIONS.map((region) => (
              <div
                key={region.country}
                className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-serif text-lg font-semibold text-ink">
                    {region.country}
                  </h3>
                  <span className="rounded-full bg-cream px-2.5 py-0.5 text-xs font-semibold text-forest">
                    {region.currency}
                  </span>
                </div>
                <p className="mt-2 text-xs font-semibold text-terracotta-ink uppercase">
                  {region.methods}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  {region.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 4 étapes HowTo */}
        <section aria-labelledby="etapes-heading" className="mb-12">
          <h2
            id="etapes-heading"
            className="font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            Comment organiser une participation à plusieurs en 4 étapes ?
          </h2>
          <ol className="mt-5 grid gap-4 sm:grid-cols-2">
            {HOWTO_STEPS.map((step, idx) => (
              <li
                key={step.name}
                className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm"
              >
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-forest text-xs font-bold text-white">
                  {idx + 1}
                </span>
                <h3 className="mt-3 text-base font-semibold text-ink">
                  {step.name}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">
                  {step.text}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* Encart CTA produit */}
        <aside className="mb-12 rounded-3xl bg-forest p-6 text-white shadow-sm sm:p-9">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-xl">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-white/80 uppercase">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                0 % de commission • Zéro compte invité
              </p>
              <h2 className="mt-2 font-serif text-2xl font-semibold leading-snug sm:text-[1.7rem]">
                Lance ta liste de cadeaux à participation directe
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-white/85">
                Crée ta liste universelle en 2 minutes, laisse tes proches
                réserver ou participer via SEPA, Wero ou TWINT, et garde 100 %
                de la somme pour le cadeau de ton enfant.
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-2.5 sm:items-end">
              <Link
                href="/dashboard/nouvelle-liste"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-terracotta px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
              >
                Créer ma liste gratuite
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

        {/* FAQ (strictement alignée avec le JSON-LD FAQPage) */}
        <section aria-labelledby="faq-heading" className="mb-12">
          <h2
            id="faq-heading"
            className="flex items-center gap-2 font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            <HelpCircle
              className="h-6 w-6 shrink-0 text-terracotta"
              aria-hidden="true"
            />
            Questions fréquentes sur les participations sans frais de cagnotte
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
              Guides et modèles complémentaires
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
            {RELATED_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group rounded-2xl border border-cream-dark bg-white p-5 shadow-sm transition hover:border-forest/35"
              >
                <h3 className="text-base font-semibold text-ink transition group-hover:text-forest">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">
                  {item.description}
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-terracotta-ink">
                  Consulter
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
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
                Rédigé par l&apos;Équipe Jolylist — Transparence &amp; modèle
                gratuit
              </p>
              <p className="mt-1">
                Guide publié et mis à jour le{" "}
                <time dateTime={PUBLISHED_DATE_ISO}>
                  {PUBLISHED_DATE_LABEL}
                </time>
                . Jolylist ne détient ni n&apos;encaisse aucun fonds des
                utilisateurs : les virements s&apos;effectuent directement entre
                particuliers. Le service est gratuit pour démarrer et se finance
                via des liens d&apos;affiliation marchands et des Pass ponctuels
                optionnels (Radar Prix IA, Pack Fête, Pack Complet).
              </p>
            </div>
          </div>
        </footer>
      </article>
    </main>
  );
}
