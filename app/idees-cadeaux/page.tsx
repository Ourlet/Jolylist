import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Sparkles } from "lucide-react";
import { SeoGuidesHubClient } from "@/components/SeoGuidesHubClient";
import { LEGAL_CONFIG } from "@/lib/legal-config";
import { fetchPublishedSeoGuides } from "@/lib/seo-guides";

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
