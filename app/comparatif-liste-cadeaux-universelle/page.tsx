import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { LEGAL_CONFIG } from "@/lib/legal-config";

const PAGE_SLUG = "comparatif-liste-cadeaux-universelle";
const CANONICAL_URL = `${LEGAL_CONFIG.appUrl}/${PAGE_SLUG}`;
const PUBLISHED_DATE_ISO = "2026-12-30";
const PUBLISHED_DATE_LABEL = "30 décembre 2026";
const PAGE_H1 =
  "Jolylist vs MesEnvies vs Kadolog : quelle liste de cadeaux universelle choisir ?";

export const metadata: Metadata = {
  title: "Jolylist vs MesEnvies vs Kadolog : comparatif — Jolylist",
  description:
    "Comparatif neutre FR, CH, BE : Jolylist, MesEnvies et Kadolog. Frais, virement direct (SEPA, Wero, TWINT), compte invité et choix selon ton besoin.",
  alternates: {
    canonical: CANONICAL_URL,
  },
  openGraph: {
    type: "article",
    locale: "fr_FR",
    siteName: "Jolylist",
    title: "Jolylist vs MesEnvies vs Kadolog : comparatif — Jolylist",
    description:
      "Comparatif neutre FR, CH, BE : Jolylist, MesEnvies et Kadolog. Frais, virement direct (SEPA, Wero, TWINT), compte invité et choix selon ton besoin.",
    url: CANONICAL_URL,
    publishedTime: `${PUBLISHED_DATE_ISO}T00:00:00.000Z`,
    modifiedTime: `${PUBLISHED_DATE_ISO}T00:00:00.000Z`,
  },
  twitter: {
    card: "summary_large_image",
    title: "Jolylist vs MesEnvies vs Kadolog : comparatif — Jolylist",
    description:
      "Comparatif neutre FR, CH, BE : Jolylist, MesEnvies et Kadolog. Frais, virement direct (SEPA, Wero, TWINT), compte invité et choix selon ton besoin.",
  },
};

const COMPARISON_ROWS = [
  {
    criterion: "Liste universelle multi-boutiques",
    jolylist: "Oui (liens libres, boutiques locales, seconde main)",
    mesenvies: "Oui (liens libres, photos en magasin, toutes enseignes)",
    kadolog: "Oui (neuf, seconde main, services et cadeaux immatériels)",
  },
  {
    criterion: "Compte requis pour les invités",
    jolylist: "Non — réservation en 1 clic via un simple lien",
    mesenvies: "Simple (réservation rapide, espace adapté au grand public)",
    kadolog: "Non pour consulter ; saisie simple lors de la participation",
  },
  {
    criterion: "Frais sur les participations financières",
    jolylist: "0 % de commission (virement direct sans intermédiaire)",
    mesenvies: "0 % sur virement IBAN direct ; selon partenaire si cagnotte",
    kadolog: "Formule de base gratuite ; frais/options selon paiements en ligne",
  },
  {
    criterion: "Mode de versement (gros cadeaux)",
    jolylist: "Virement direct uniquement (SEPA / QR-facture, Wero, TWINT)",
    mesenvies: "Virement IBAN direct ou cagnotte intégrée",
    kadolog: "Cagnotte en ligne centralisée ou paiement direct selon formule",
  },
  {
    criterion: "Cagnotte par carte intégrée",
    jolylist: "Non (Jolylist n'encaisse jamais l'argent des proches)",
    mesenvies: "Oui (optionnelle)",
    kadolog: "Oui (formules dédiées)",
  },
  {
    criterion: "Adaptation France / Suisse / Belgique",
    jolylist: "Pensé FR / CH / BE (€ / CHF, Wero, TWINT, SEPA)",
    mesenvies: "Très ancré France (€), utilisable à l'international",
    kadolog: "Très fort en Belgique (€) et francophonie",
  },
  {
    criterion: "Aide aux idées cadeaux & prix",
    jolylist: "1 sélection d'idées IA offerte + Pass Radar Prix IA optionnel",
    mesenvies: "Communauté et guides d'inspiration",
    kadolog: "Exemples de listes et conseils éditoriaux",
  },
  {
    criterion: "Modèle économique",
    jolylist: "Gratuit + liens affiliés + Pass ponctuels sans abonnement",
    mesenvies: "Gratuit + affiliation / services partenaires",
    kadolog: "Freemium (formules Premium/Extra ou frais selon options)",
  },
];

const FAQ_ITEMS = [
  {
    question:
      "Quelle est la différence principale entre Jolylist et une plateforme avec cagnotte intégrée ?",
    answer:
      "Jolylist n'encaisse jamais l'argent de tes proches et ne propose pas de cagnotte par carte sur la plateforme. Lorsqu'un invité participe à un gros cadeau, il indique son montant puis effectue un virement direct vers ton compte (SEPA ou QR-facture, Wero, TWINT) : 0 % de commission, 0 frais cachés et aucun argent bloqué.",
  },
  {
    question:
      "Dans quel cas vaut-il mieux choisir MesEnvies ou Kadolog plutôt que Jolylist ?",
    answer:
      "Si ta priorité absolue est de permettre à tes invités de payer par carte bancaire directement sur une cagnotte en ligne sans saisir d'IBAN, de numéro Wero ou de TWINT, une plateforme à cagnotte intégrée comme MesEnvies ou Kadolog conviendra mieux. MesEnvies est très établi en France, tandis que Kadolog brille en Belgique pour les listes mariage/naissance avec options personnalisées.",
  },
  {
    question:
      "MesEnvies, Kadolog et Jolylist permettent-ils tous d'éviter les doublons ?",
    answer:
      "Oui. Sur les trois plateformes, dès qu'un proche réserve un cadeau, l'article est marqué comme pris pour les autres invités. La différence porte surtout sur la simplicité du parcours sans compte, l'ergonomie mobile et la façon de gérer les participations financières.",
  },
  {
    question:
      "Jolylist est-il vraiment gratuit sans abonnement caché ?",
    answer:
      "Oui. La création de liste, l'ajout illimité de liens multi-boutiques, le partage sans compte invité et 1 sélection d'idées cadeaux par IA sont gratuits. Le projet se finance en toute transparence grâce à des liens d'affiliation sur certaines fiches et des Pass ponctuels facultatifs (Radar Prix IA : 4,90 €, Pack Fête : 7,90 €, Pack Complet : 9,90 €).",
  },
  {
    question:
      "Quelle plateforme choisir pour une famille répartie entre la France, la Suisse et la Belgique ?",
    answer:
      "Pour une famille transfrontalière FR / CH / BE, Jolylist simplifie les participations en acceptant les usages locaux (virement SEPA ou QR-facture, Wero en France et Belgique, TWINT en Suisse) sans conversion de devise imposée par une cagnotte intermédiaire. Tes proches choisissent simplement le moyen de paiement qu'ils utilisent déjà au quotidien.",
  },
];

const RELATED_LINKS = [
  {
    href: "/liste-cadeaux-sans-frais-cagnotte",
    title: "Participations cadeaux sans frais de cagnotte (SEPA, Wero, TWINT)",
    description:
      "Comment fonctionne le virement direct et combien tu économises face à une cagnotte commissionnée.",
  },
  {
    href: "/liste-naissance-minimaliste",
    title: "Modèle liste de naissance minimaliste : 15 essentiels",
    description:
      "Une trame prête à copier, classée par budget (€ / CHF), sans superflu ni doublon.",
  },
  {
    href: "/idees-cadeaux/guide-liste-noel-famille-sans-creer-compte",
    title: "Liste de Noël familiale sans compte invité",
    description:
      "Organiser Noël avec grands-parents, oncles et tantes sans mot de passe.",
  },
  {
    href: "/idees-cadeaux/gros-cadeaux-enfant-a-offrir-a-plusieurs",
    title: "8 gros cadeaux enfant à offrir à plusieurs",
    description:
      "Exemples concrets de cadeaux communs durables faciles à financer en famille.",
  },
];

function serializeJsonLd(payload: unknown): string {
  return JSON.stringify(payload).replace(/</g, "\\u003c");
}

export default function ComparatifListeCadeauxUniversellePage() {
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
            Comparatif listes universelles
          </span>
        </nav>

        {/* En-tête éditorial */}
        <header className="mb-10 rounded-3xl border border-cream-dark bg-white p-6 shadow-sm sm:p-10">
          <div className="mb-4 flex flex-wrap items-center gap-2.5">
            <span className="rounded-full bg-terracotta-soft px-3 py-1 text-xs font-semibold tracking-wide text-terracotta-ink uppercase">
              Comparatif neutre • FR / CH / BE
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
              Réponse rapide
            </p>
            <p className="mt-2 text-sm leading-relaxed text-ink sm:text-base">
              Les trois plateformes créent des listes multi-boutiques pour
              éviter les doublons, mais ne répondent pas au même besoin.{" "}
              <strong>Jolylist</strong> privilégie le 0 % de frais par virement
              direct (SEPA, Wero, TWINT) sans compte invité ni cagnotte bloquée.{" "}
              <strong>MesEnvies</strong> convient si tu cherches une référence
              historique française très établie, et <strong>Kadolog</strong> si
              tu veux une formule belge orientée naissance/mariage avec cagnotte
              en ligne intégrée.
            </p>
          </div>
        </header>

        {/* Tableau comparatif factuel */}
        <section aria-labelledby="tableau-heading" className="mb-12">
          <h2
            id="tableau-heading"
            className="flex items-center gap-2 font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            <Scale
              className="h-6 w-6 shrink-0 text-terracotta"
              aria-hidden="true"
            />
            Tableau comparatif factuel : Jolylist, MesEnvies et Kadolog
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Les caractéristiques ci-dessous reflètent les informations publiques
            disponibles au 30 décembre 2026. Les conditions exactes de chaque
            service concurrent peuvent évoluer : vérifie toujours les tarifs
            avant d&apos;ouvrir une cagnotte.
          </p>

          <div className="mt-5 overflow-x-auto rounded-2xl border border-cream-dark bg-white shadow-sm">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-cream-dark bg-cream/60 text-xs font-semibold tracking-wide text-ink uppercase">
                  <th scope="col" className="px-4 py-3.5 sm:px-5">
                    Critère
                  </th>
                  <th
                    scope="col"
                    className="bg-forest/5 px-4 py-3.5 text-forest sm:px-5"
                  >
                    Jolylist
                  </th>
                  <th scope="col" className="px-4 py-3.5 sm:px-5">
                    MesEnvies
                  </th>
                  <th scope="col" className="px-4 py-3.5 sm:px-5">
                    Kadolog
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-dark/70">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.criterion} className="align-top">
                    <td className="px-4 py-3.5 font-medium text-ink sm:px-5">
                      {row.criterion}
                    </td>
                    <td className="bg-forest/5 px-4 py-3.5 text-ink sm:px-5">
                      {row.jolylist}
                    </td>
                    <td className="px-4 py-3.5 text-muted sm:px-5">
                      {row.mesenvies}
                    </td>
                    <td className="px-4 py-3.5 text-muted sm:px-5">
                      {row.kadolog}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Quand choisir chacune */}
        <section aria-labelledby="choix-heading" className="mb-12">
          <h2
            id="choix-heading"
            className="font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            Quand choisir Jolylist, MesEnvies ou Kadolog ?
          </h2>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border-2 border-forest/25 bg-white p-5 shadow-sm">
              <span className="rounded-full bg-forest/10 px-2.5 py-0.5 text-xs font-semibold text-forest">
                Jolylist
              </span>
              <h3 className="mt-2.5 font-serif text-lg font-semibold text-ink">
                Zéro frais &amp; simplicité famille
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Idéal pour une liste anniversaire, Noël ou naissance si tu veux{" "}
                <strong className="text-ink">
                  0 % de commission par virement direct
                </strong>{" "}
                (SEPA, Wero, TWINT), aucune création de compte pour les
                grands-parents et une sélection d&apos;idées IA rapide pour
                démarrer.
              </p>
            </div>

            <div className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm">
              <span className="rounded-full bg-cream-dark px-2.5 py-0.5 text-xs font-semibold text-ink">
                MesEnvies
              </span>
              <h3 className="mt-2.5 font-serif text-lg font-semibold text-ink">
                Référence historique France
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Un bon choix si tu connais déjà la plateforme, que tes proches
                en France sont habitués à son fonctionnement et que tu veux
                pouvoir combiner une liste libre et une cagnotte en ligne
                intégrée. Son interface reste plus classique.
              </p>
            </div>

            <div className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm">
              <span className="rounded-full bg-cream-dark px-2.5 py-0.5 text-xs font-semibold text-ink">
                Kadolog
              </span>
              <h3 className="mt-2.5 font-serif text-lg font-semibold text-ink">
                Écosystème belge &amp; cagnotte carte
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Intéressant en Belgique si tu veux absolument que tes invités
                paient par carte bancaire sur une cagnotte en ligne centralisée
                et inclure des formules personnalisées (services, seconde main,
                faire-part), même si certaines options sont payantes.
              </p>
            </div>
          </div>
        </section>

        {/* Explication participation directe */}
        <section aria-labelledby="direct-heading" className="mb-12">
          <h2
            id="direct-heading"
            className="font-serif text-2xl font-semibold text-ink sm:text-3xl"
          >
            Comment fonctionne concrètement une participation sans cagnotte
            intégrée ?
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Sur Jolylist, l&apos;argent ne transite jamais par la plateforme.
            C&apos;est un choix assumé pour supprimer tout intermédiaire
            bancaire et garder une liste 100 % transparente :
          </p>
          <ul className="mt-5 grid gap-4 sm:grid-cols-3">
            <li className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm">
              <CheckCircle2
                className="h-5 w-5 text-forest"
                aria-hidden="true"
              />
              <h3 className="mt-2.5 text-sm font-semibold text-ink">
                1. Réservation en 1 clic
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted sm:text-sm">
                Ton proche ouvre ton lien, réserve un cadeau entier ou choisit
                son montant de participation sans créer de compte.
              </p>
            </li>
            <li className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm">
              <CheckCircle2
                className="h-5 w-5 text-forest"
                aria-hidden="true"
              />
              <h3 className="mt-2.5 text-sm font-semibold text-ink">
                2. Virement direct 0 % frais
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted sm:text-sm">
                Il t&apos;envoie directement la somme via virement SEPA /
                QR-facture, Wero (FR/BE) ou TWINT (CH).
              </p>
            </li>
            <li className="rounded-2xl border border-cream-dark bg-white p-5 shadow-sm">
              <CheckCircle2
                className="h-5 w-5 text-forest"
                aria-hidden="true"
              />
              <h3 className="mt-2.5 text-sm font-semibold text-ink">
                3. Zéro argent bloqué
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted sm:text-sm">
                Tu reçois 100 % du montant directement sur ton compte et tu
                achètes le cadeau où et quand tu le souhaites.
              </p>
            </li>
          </ul>
        </section>

        {/* Encart CTA produit */}
        <aside className="mb-12 rounded-3xl bg-forest p-6 text-white shadow-sm sm:p-9">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-xl">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-white/80 uppercase">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Tester sans engagement
              </p>
              <h2 className="mt-2 font-serif text-2xl font-semibold leading-snug sm:text-[1.7rem]">
                Essaie Jolylist gratuitement sur ton prochain événement
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-white/85">
                Crée ta liste universelle en 2 minutes avec 1 sélection
                d&apos;idées IA offerte. Ajouts de liens illimités, zéro compte
                pour tes invités et 0 % de frais sur les virements directs.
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
            Questions fréquentes sur les sites de listes de cadeaux universelles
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
                Rédigé par l&apos;Équipe Jolylist — Neutralité &amp; transparence
              </p>
              <p className="mt-1">
                Comparatif publié et mis à jour le{" "}
                <time dateTime={PUBLISHED_DATE_ISO}>
                  {PUBLISHED_DATE_LABEL}
                </time>
                . Ce guide est édité par Jolylist : nous nous efforçons de
                présenter MesEnvies et Kadolog de façon factuelle, y compris
                lorsqu&apos;une cagnotte par carte intégrée répond mieux à ton
                besoin. Jolylist est gratuit pour démarrer et se finance via des
                liens d&apos;affiliation marchands et des Pass ponctuels sans
                abonnement (Radar Prix IA, Pack Fête, Pack Complet).
              </p>
            </div>
          </div>
        </footer>
      </article>
    </main>
  );
}
