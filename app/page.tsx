import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ShieldCheck, Sparkles } from "lucide-react";
import { GiftPotPreview } from "@/components/GiftPotPreview";
import { EDITORIAL_IMAGES, THEMATIC_COLLECTIONS } from "@/lib/mock-data";
import { formatEuro } from "@/lib/utils";

const HOW_IT_WORKS = [
  {
    code: "01 • Curation IA",
    title: "5 pépites en 30 secondes",
    description:
      "Renseignez l'âge et les passions cliquables (Espace, Dinosaures, Sciences) et obtenez des idées justifiées.",
  },
  {
    code: "02 • Cagnotte sans friction",
    title: "Un lien partagé aux proches",
    description:
      "Vos proches contribuent depuis leur mobile via Stripe, Apple Pay ou Google Pay sans créer de compte.",
  },
  {
    code: "03 • Achat Agentique",
    title: "Exécution autonome sécurisée",
    description:
      "Dès que le montant est atteint, l'agent IA trouve le meilleur prix et règle avec un jeton Stripe plafonné.",
  },
];

export default function HomePage() {
  return (
    <div className="flex flex-col">
      {/* Split Hero 50/50 */}
      <section className="mx-auto grid w-full max-w-7xl items-center gap-12 px-4 py-10 sm:px-8 lg:grid-cols-12 lg:py-14">
        <div className="flex flex-col gap-6 lg:col-span-6">
          <span className="inline-flex items-center gap-2 self-start text-xs font-semibold uppercase tracking-widest text-terracotta">
            <Sparkles className="h-4 w-4" />
            <span>Personal Shopper IA</span>
          </span>

          <h1 className="font-serif text-3xl font-bold leading-tight tracking-tight text-ink text-balance sm:text-5xl sm:leading-[54px]">
            Des cadeaux choisis avec soin, financés ensemble.
          </h1>

          <p className="max-w-lg text-base leading-relaxed text-muted text-pretty">
            Confiez-nous l&apos;âge et les passions de votre enfant. Notre IA imagine une
            sélection digne d&apos;une boutique curatée, puis orchestre la cagnotte et
            l&apos;achat au meilleur prix.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Link
              href="/dashboard/nouvelle-liste"
              className="rounded-sm bg-forest px-7 py-3.5 text-sm font-semibold text-white transition-opacity duration-state-change hover:opacity-95"
            >
              Créer ma liste par IA
            </Link>
            <Link
              href="/liste/demo"
              className="rounded-sm border border-forest bg-white px-6 py-3.5 text-sm font-semibold text-forest shadow-2xs transition-colors duration-state-change hover:bg-forest-soft"
            >
              Voir une cagnotte live
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-2 text-xs font-medium text-forest">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Paiements 100% sécurisés Stripe</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>Recommandations validées par IA</span>
            </span>
          </div>
        </div>

        {/* Visuel Hero + Carte flottante Cagnotte */}
        <div className="relative pb-10 sm:pb-6 lg:col-span-6">
          <div className="relative h-[340px] w-full overflow-hidden rounded-2xl shadow-lg sm:h-[420px]">
            <Image
              src={EDITORIAL_IMAGES.heroGiftBox}
              alt="Coffret cadeaux curaté"
              fill
              unoptimized
              priority
              className="object-cover"
            />
          </div>

          <div className="mt-4 sm:absolute sm:-bottom-6 sm:-left-6 sm:mt-0 sm:w-80">
            <GiftPotPreview />
          </div>
        </div>
      </section>

      {/* Comment ça marche (3 piliers) */}
      <section className="mx-auto w-full max-w-7xl border-t border-cream-dark px-4 py-12 sm:px-8">
        <div className="grid gap-8 md:grid-cols-3">
          {HOW_IT_WORKS.map((item) => (
            <div key={item.code} className="flex flex-col gap-2">
              <span className="text-xs font-bold uppercase tracking-widest text-terracotta">
                {item.code}
              </span>
              <h2 className="font-serif text-xl font-bold text-ink">{item.title}</h2>
              <p className="text-sm leading-relaxed text-muted">{item.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Sélections thématiques par IA */}
      <section className="bg-cream-dark/60 py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-serif text-2xl font-bold text-ink sm:text-3xl">
                Sélections thématiques par IA
              </h2>
              <p className="mt-1 text-sm text-muted">
                Recommandations validées selon l&apos;âge et la disponibilité réelle.
              </p>
            </div>
            <Link
              href="/dashboard/nouvelle-liste"
              className="inline-flex items-center gap-1.5 rounded-sm border border-forest/40 bg-white px-4 py-2 text-xs font-semibold text-forest shadow-2xs transition-colors duration-state-change hover:border-forest hover:bg-forest-soft sm:text-sm"
            >
              Personnaliser pour mon enfant
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid gap-8 md:grid-cols-3">
            {THEMATIC_COLLECTIONS.map((col) => (
              <article
                key={col.id}
                className="flex flex-col overflow-hidden rounded-xl border border-cream-dark bg-white transition-transform duration-state-change hover:-translate-y-0.5"
              >
                <div className="relative h-52 w-full">
                  <Image
                    src={col.imageUrl}
                    alt={col.title}
                    fill
                    unoptimized
                    className="object-cover"
                  />
                </div>
                <div className="flex flex-col gap-2 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif text-lg font-bold text-ink">
                      {col.title}
                    </h3>
                    <span className="text-sm font-semibold tabular-nums text-forest">
                      {formatEuro(col.price)}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted">
                    {col.description}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
