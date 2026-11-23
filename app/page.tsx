import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, ShieldCheck, Sparkles } from "lucide-react";
import { GiftPotPreview } from "@/components/GiftPotPreview";
import { EDITORIAL_IMAGES, THEMATIC_COLLECTIONS } from "@/lib/mock-data";
import { LIST_PASS_PRICE_EUROS } from "@/lib/pricing";
import { formatEuro } from "@/lib/utils";

const HOW_IT_WORKS = [
  {
    code: "01 • Curation IA",
    title: "5 pépites en 30 secondes",
    description:
      "Renseignez l'âge et les passions (Espace, Dinosaures, Sciences) et obtenez des idées justifiées ou ajoutez n'importe quelle URL.",
  },
  {
    code: "02 • Comparateur IA",
    title: "Les meilleurs prix multi-marchands",
    description:
      "Notre IA compare les marchands en stock et détecte les économies réelles ainsi que les baisses de prix chaque matin.",
  },
  {
    code: "03 • Zéro doublon & 0 € de frais",
    title: "Réservation gratuite pour les proches",
    description:
      "Vos proches réservent en 1 clic sans créer de compte puis achètent directement chez le marchand, sans aucun frais sur CadeauBot.",
  },
];

const FREE_PLAN_FEATURES = [
  "Création & partage illimités de listes sans doublon",
  "Réservation 100 % gratuite pour les proches (sans compte)",
  "Ajout illimité de cadeaux par URL e-commerce",
  "2 générations d'idées IA / liste + 1 aperçu comparateur",
];

const PASS_PLAN_FEATURES = [
  "Générations d'idées IA étendues avec recherche sur-mesure",
  "Comparateur multi-marchands activé sur toute la liste",
  "Personnalisation : 5 thèmes visuels, mot d'accueil & bannière",
  "Veille prix quotidienne à 06h (alertes baisse ≥ 10 % & rupture)",
  "Lien cagnotte externe optionnel (Twint, PayPal.me, Wero, Lydia)",
];

export default function HomePage() {
  return (
    <div className="flex flex-col">
      {/* Split Hero 50/50 */}
      <section className="mx-auto grid w-full max-w-7xl items-center gap-12 px-4 py-10 sm:px-8 lg:grid-cols-12 lg:py-14">
        <div className="flex flex-col gap-6 lg:col-span-6">
          <span className="inline-flex items-center gap-2 self-start text-xs font-semibold uppercase tracking-widest text-terracotta">
            <Sparkles className="h-4 w-4" />
            <span>Liste de cadeaux IA &amp; Comparateur de prix</span>
          </span>

          <h1 className="font-serif text-3xl font-bold leading-tight tracking-tight text-ink text-balance sm:text-5xl sm:leading-[54px]">
            Des cadeaux choisis avec soin, sans doublons ni frais cachés.
          </h1>

          <p className="max-w-lg text-base leading-relaxed text-muted text-pretty">
            Confiez-nous l&apos;âge et les passions de votre enfant. Notre IA
            compose une liste d&apos;idées durables, trouve le meilleur prix
            chez les marchands et permet à vos proches de réserver en un clic.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Link
              href="/dashboard/nouvelle-liste"
              className="rounded-sm bg-forest px-7 py-3.5 text-sm font-semibold text-white transition-opacity duration-state-change hover:opacity-95"
            >
              Créer ma liste gratuitement
            </Link>
            <Link
              href="/liste/demo"
              className="rounded-sm border border-forest bg-white px-6 py-3.5 text-sm font-semibold text-forest shadow-2xs transition-colors duration-state-change hover:bg-forest-soft"
            >
              Voir une liste exemple
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-2 text-xs font-medium text-forest">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>100 % gratuit pour les invités</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>Pass Liste Magique {formatEuro(LIST_PASS_PRICE_EUROS)} sans abonnement</span>
            </span>
          </div>
        </div>

        {/* Visuel Hero + Carte flottante Comparateur */}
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
              <h2 className="font-serif text-xl font-bold text-ink">
                {item.title}
              </h2>
              <p className="text-sm leading-relaxed text-muted">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Grille d'offre transparente : Gratuit vs Pass Liste Magique */}
      <section className="mx-auto w-full max-w-7xl border-t border-cream-dark px-4 py-12 sm:px-8">
        <div className="mb-8 max-w-2xl">
          <span className="text-xs font-bold uppercase tracking-widest text-terracotta">
            Tarification simple &amp; sans abonnement
          </span>
          <h2 className="mt-1 font-serif text-2xl font-bold text-ink sm:text-3xl">
            Gratuit pour l&apos;essentiel, Pass unique pour l&apos;IA illimitée
          </h2>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div className="flex flex-col justify-between rounded-2xl border border-cream-dark bg-white p-6 shadow-2xs">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-serif text-xl font-bold text-ink">
                  Liste Gratuite
                </h3>
                <span className="font-serif text-2xl font-bold text-forest">
                  0 €
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                Idéal pour démarrer immédiatement, sans carte bancaire.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-ink">
                {FREE_PLAN_FEATURES.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-forest" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <Link
              href="/dashboard/nouvelle-liste"
              className="mt-6 inline-flex items-center justify-center rounded-xl border border-forest px-5 py-3 text-sm font-semibold text-forest transition hover:bg-forest-soft"
            >
              Commencer gratuitement
            </Link>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border-2 border-forest bg-white p-6 shadow-editorial">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <span className="rounded-full bg-terracotta-soft px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-terracotta-ink">
                    Paiement unique • Par liste
                  </span>
                  <h3 className="mt-1.5 font-serif text-xl font-bold text-ink">
                    Pass Liste Magique
                  </h3>
                </div>
                <span className="font-serif text-2xl font-bold tabular-nums text-forest">
                  {formatEuro(LIST_PASS_PRICE_EUROS)} TTC
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                Rentabilisé dès la première économie détectée par notre comparateur
                IA.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-ink">
                {PASS_PLAN_FEATURES.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-terracotta" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <Link
              href="/dashboard/nouvelle-liste"
              className="mt-6 inline-flex items-center justify-center gap-1.5 rounded-xl bg-forest px-5 py-3 text-sm font-semibold text-white transition hover:opacity-95"
            >
              Composer ma liste et débloquer si besoin
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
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
                Recommandations validées selon l&apos;âge et la disponibilité
                réelle.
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
