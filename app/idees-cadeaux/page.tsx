import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, Sparkles } from "lucide-react";
import { SeoGuidesHubClient } from "@/components/SeoGuidesHubClient";
import { LEGAL_CONFIG } from "@/lib/legal-config";
import { fetchPublishedSeoGuides } from "@/lib/seo-guides";

const PILLAR_GUIDES = [
  {
    href: "/comparatif-liste-cadeaux-universelle",
    badge: "Comparatif neutre",
    title: "Jolylist vs MesEnvies vs Kadolog",
    description:
      "Compare frais, virement direct (SEPA, Wero, TWINT) et absence de compte invité selon ton besoin.",
  },
  {
    href: "/liste-cadeaux-sans-frais-cagnotte",
    badge: "Guide pratique",
    title: "Participations sans frais de cagnotte",
    description:
      "Comment recevoir des participations par virement direct à 0 % de commission en France, Suisse et Belgique.",
  },
  {
    href: "/liste-naissance-minimaliste",
    badge: "Modèle prêt à copier",
    title: "Liste de naissance minimaliste : 15 essentiels",
    description:
      "Sélection classée par budget (€ / CHF) et checklist des achats superflus à rayer sans regret.",
  },
  {
    href: "/modele-liste-cadeaux-noel-ado",
    badge: "Modèle prêt à copier",
    title: "Liste de Noël ado 2026 : 15 idées",
    description:
      "Tendances 2026 par budget (€ / CHF) et gros projets collaboratifs à 0 % de frais (Wero / TWINT).",
  },
];

export const metadata: Metadata = {
  title: "Idées cadeaux enfant par âge et occasion — Guides Jolylist",
  description:
    "Découvrez nos guides d'idées cadeaux durables et adaptées à chaque âge (bébé, enfant, pré-ado) pour Noël et les anniversaires en France.",
  alternates: {
    canonical: `${LEGAL_CONFIG.appUrl}/idees-cadeaux`,
  },
  openGraph: {
    type: "website",
    locale: "fr_FR",
    siteName: "Jolylist",
    title: "Idées cadeaux enfant par âge et occasion — Jolylist",
    description:
      "Sélections concrètes d'idées cadeaux pour Noël et les anniversaires, prêtes à ajouter dans une liste gratuite sans doublon.",
    url: `${LEGAL_CONFIG.appUrl}/idees-cadeaux`,
  },
};

async function SeoHubLoader() {
  await connection();
  const guides = await fetchPublishedSeoGuides();
  return <SeoGuidesHubClient guides={guides} />;
}

export default function IdeesCadeauxHubPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-8 sm:py-14">
      <header className="mb-10 flex flex-col justify-between gap-6 rounded-3xl border border-cream-dark bg-white p-6 shadow-2xs sm:p-10 lg:flex-row lg:items-center">
        <div className="max-w-2xl space-y-3">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-terracotta-soft px-3 py-1 text-xs font-bold text-terracotta-ink">
            <Sparkles className="h-3.5 w-3.5" />
            Guides éditoriaux Jolylist
          </p>
          <h1 className="font-serif text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Idées cadeaux enfant pour Noël et les anniversaires
          </h1>
          <p className="text-sm leading-relaxed text-muted sm:text-base">
            Des sélections concrètes, durables et adaptées à chaque âge, avec
            fourchettes de prix en euros et conseils de parents — à reprendre
            en un clic dans ta liste sans doublon.
          </p>
        </div>

        <div className="shrink-0">
          <Link
            href="/dashboard/nouvelle-liste"
            className="inline-flex items-center gap-2 rounded-sm bg-terracotta px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
          >
            <Sparkles className="h-4 w-4" />
            Créer ma liste gratuite
          </Link>
        </div>
      </header>

      <section
        aria-labelledby="piliers-heading"
        className="mb-10"
      >
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="piliers-heading"
            className="font-serif text-xl font-bold text-ink sm:text-2xl"
          >
            Guides piliers &amp; comparatifs (FR / CH / BE)
          </h2>
          <span className="text-xs font-medium text-muted">
            0 % de commission • Zéro compte invité
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PILLAR_GUIDES.map((guide) => (
            <Link
              key={guide.href}
              href={guide.href}
              className="group flex flex-col justify-between rounded-2xl border border-cream-dark bg-white p-5 shadow-2xs transition hover:border-forest/40"
            >
              <div>
                <span className="text-[11px] font-bold tracking-wide text-terracotta-ink uppercase">
                  {guide.badge}
                </span>
                <h3 className="mt-1.5 font-serif text-lg font-bold leading-snug text-ink transition group-hover:text-forest">
                  {guide.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-muted sm:text-sm">
                  {guide.description}
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-forest">
                Lire le guide
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <Suspense
        fallback={
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-60 animate-pulse rounded-2xl border border-cream-dark bg-white/80 p-6"
              />
            ))}
          </div>
        }
      >
        <SeoHubLoader />
      </Suspense>
    </main>
  );
}
