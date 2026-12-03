import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, Crown, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { GiftPotPreview } from "@/components/GiftPotPreview";
import { TrackedLink } from "@/components/TrackedLink";
import { EDITORIAL_IMAGES, THEMATIC_COLLECTIONS } from "@/lib/mock-data";
import { PREMIUM_PASSES } from "@/lib/payment-direct";
import { formatEuro } from "@/lib/utils";

const HOW_IT_WORKS = [
  {
    code: "01 • Idées sur mesure",
    title: "Ta liste prête en 30 secondes",
    description:
      "Indique l'âge et les passions de ton enfant pour recevoir une première sélection d'idées gratuite, puis ajoute librement les liens de tes boutiques préférées.",
  },
  {
    code: "02 • Zéro doublon & 0 % de frais",
    title: "Réservation en 1 clic ou cadeau à plusieurs",
    description:
      "Tes proches réservent sans créer de compte ou se mettent à plusieurs pour un gros cadeau via TWINT, Wero, virement (QR-facture / SEPA) ou ta cagnotte habituelle. L'argent arrive directement chez toi, jamais chez nous.",
  },
  {
    code: "03 • Au juste prix",
    title: "Les meilleures offres repérées pour tes proches",
    description:
      "On compare les boutiques en ligne frais de port compris pour aider ta famille à acheter au meilleur prix — sans aucun surcoût.",
  },
];

const FREE_PLAN_FEATURES = [
  "1 sélection d'idées personnalisée + ajout illimité de liens",
  "Réservation sans doublon et sans compte pour tes proches",
  "Cadeaux à plusieurs à 0 % de frais (TWINT, virement, Wero ou cagnotte)",
  "Lien privé à partager & adresse postale révélée uniquement à la réservation",
];

const RADAR_FEATURES = [
  "Idées cadeaux sur mesure à volonté sur ta liste",
  "Comparateur complet entre les meilleures boutiques",
  "Alerte automatique chaque matin en cas de baisse de prix ou de rupture",
];

const EVENT_PACK_FEATURES = [
  "5 thèmes illustrés & bannière personnalisée",
  "Textes d'invitation prêts à envoyer sur WhatsApp",
  "Carte d'invitation PDF avec QR code + suivi des présences et allergies",
  "Petits mots de remerciement rédigés pour chaque proche",
];

const FULL_PACK_FEATURES = [
  "Tout le Radar Prix (idées à volonté, comparateur & alertes baisse de prix)",
  "Tout le Pack Fête (thèmes, carte QR PDF, présences/allergies & mercis)",
  "Un seul paiement pour toute la fête, sans abonnement",
];

export default function HomePage() {
  return (
    <div className="flex flex-col">
      {/* Split Hero 50/50 */}
      <section className="mx-auto grid w-full max-w-7xl items-center gap-12 px-4 py-10 sm:px-8 lg:grid-cols-12 lg:py-14">
        <div className="flex flex-col gap-6 lg:col-span-6">
          <span className="inline-flex items-center gap-2 self-start text-xs font-semibold uppercase tracking-widest text-terracotta">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Gratuit pour démarrer • Zéro doublon • 0 % de frais</span>
          </span>

          <h1 className="font-serif text-3xl font-bold leading-tight tracking-tight text-ink text-balance sm:text-5xl sm:leading-[54px]">
            La liste de cadeaux enfant sans doublon, sans prise de tête et au meilleur prix.
          </h1>

          <p className="max-w-lg text-base leading-relaxed text-muted text-pretty">
            Trouve des idées sur mesure en 30 secondes, ajoute tes coups de cœur
            en un lien et partage une jolie liste à tes proches. Ils réservent
            sans créer de compte — ou participent à plusieurs directement vers
            toi (TWINT, virement, Wero), sans aucune commission.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <TrackedLink
              href="/dashboard/nouvelle-liste"
              eventName="cta_create_list"
              eventData={{ location: "hero" }}
              className="rounded-sm bg-forest px-7 py-3.5 text-sm font-semibold text-white transition-opacity duration-state-change hover:opacity-95"
            >
              Créer ma liste gratuitement
            </TrackedLink>
            <Link
              href="/liste/demo"
              className="rounded-sm border border-forest bg-white px-6 py-3.5 text-sm font-semibold text-forest shadow-2xs transition-colors duration-state-change hover:bg-forest-soft"
            >
              Voir un exemple
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-2 text-xs font-medium text-forest">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Gratuit et sans compte pour tes proches</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Wallet className="h-4 w-4 shrink-0" />
              <span>0 % de commission sur les participations</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Crown className="h-4 w-4 shrink-0" />
              <span>Sans abonnement (options dès 4,90 €)</span>
            </span>
          </div>
        </div>

        {/* Visuel Hero + Carte flottante Comparateur & Cagnotte directe */}
        <div className="relative pb-10 sm:pb-6 lg:col-span-6">
          <div className="relative h-[340px] w-full overflow-hidden rounded-2xl shadow-lg sm:h-[420px]">
            <Image
              src={EDITORIAL_IMAGES.heroGiftBox}
              alt="Sélection de cadeaux enfant préparée avec Jolylist"
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              unoptimized
              preload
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

      {/* Grille d'offre transparente : Gratuit + 3 Pass uniques */}
      <section className="mx-auto w-full max-w-7xl border-t border-cream-dark px-4 py-12 sm:px-8">
        <div className="mb-8 max-w-2xl">
          <span className="text-xs font-bold uppercase tracking-widest text-terracotta">
            Sans abonnement, zéro mauvaise surprise
          </span>
          <h2 className="mt-1 font-serif text-2xl font-bold text-ink sm:text-3xl">
            Gratuit pour l&apos;essentiel, des petits coups de pouce à la carte
          </h2>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {/* Base Gratuite */}
          <div className="flex flex-col justify-between rounded-2xl border border-cream-dark bg-white p-5 shadow-2xs">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-serif text-lg font-bold text-ink">
                  Liste Gratuite
                </h3>
                <span className="font-serif text-2xl font-bold text-forest">
                  0 €
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                Tout ce qu&apos;il faut pour une belle liste sans doublon ni
                commission.
              </p>
              <ul className="mt-4 space-y-2 text-xs text-ink">
                {FREE_PLAN_FEATURES.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <TrackedLink
              href="/dashboard/nouvelle-liste"
              eventName="cta_create_list"
              eventData={{ location: "pricing" }}
              className="mt-5 inline-flex items-center justify-center rounded-xl border border-forest px-4 py-2.5 text-xs font-semibold text-forest transition hover:bg-forest-soft"
            >
              Commencer gratuitement
            </TrackedLink>
          </div>

          {/* Radar Prix IA */}
          <div className="flex flex-col justify-between rounded-2xl border border-forest/30 bg-white p-5 shadow-2xs">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <span className="rounded-full bg-forest-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-forest-ink">
                    Paiement unique
                  </span>
                  <h3 className="mt-1.5 font-serif text-lg font-bold text-ink">
                    {PREMIUM_PASSES.radar_pack.name}
                  </h3>
                </div>
                <span className="font-serif text-xl font-bold tabular-nums text-forest">
                  {formatEuro(PREMIUM_PASSES.radar_pack.priceEuros)}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                Souvent rentabilisé dès le premier cadeau acheté au meilleur prix.
              </p>
              <ul className="mt-4 space-y-2 text-xs text-ink">
                {RADAR_FEATURES.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <TrackedLink
              href="/dashboard/nouvelle-liste"
              eventName="cta_create_list"
              eventData={{ location: "pricing" }}
              className="mt-5 inline-flex items-center justify-center rounded-xl border border-forest bg-forest-soft/50 px-4 py-2.5 text-xs font-semibold text-forest-ink transition hover:bg-forest hover:text-white"
            >
              Choisir Radar Prix
            </TrackedLink>
          </div>

          {/* Pack Fête */}
          <div className="flex flex-col justify-between rounded-2xl border border-terracotta/30 bg-white p-5 shadow-2xs">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <span className="rounded-full bg-terracotta-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-terracotta-ink">
                    Paiement unique
                  </span>
                  <h3 className="mt-1.5 font-serif text-lg font-bold text-ink">
                    {PREMIUM_PASSES.event_pack.name}
                  </h3>
                </div>
                <span className="font-serif text-xl font-bold tabular-nums text-terracotta">
                  {formatEuro(PREMIUM_PASSES.event_pack.priceEuros)}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                Pour tout gérer au même endroit : invitations, présences,
                allergies et mercis.
              </p>
              <ul className="mt-4 space-y-2 text-xs text-ink">
                {EVENT_PACK_FEATURES.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-terracotta" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <TrackedLink
              href="/dashboard/nouvelle-liste"
              eventName="cta_create_list"
              eventData={{ location: "pricing" }}
              className="mt-5 inline-flex items-center justify-center rounded-xl border border-terracotta bg-terracotta-soft/45 px-4 py-2.5 text-xs font-semibold text-terracotta-ink transition hover:bg-terracotta hover:text-white"
            >
              Choisir Pack Fête
            </TrackedLink>
          </div>

          {/* Pack Complet */}
          <div className="flex flex-col justify-between rounded-2xl border-2 border-forest bg-white p-5 shadow-editorial">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-900">
                    Meilleure offre
                  </span>
                  <h3 className="mt-1.5 font-serif text-lg font-bold text-ink">
                    Pack Complet
                  </h3>
                </div>
                <span className="font-serif text-2xl font-bold tabular-nums text-forest">
                  {formatEuro(PREMIUM_PASSES.full_pack.priceEuros)}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                Tout pour organiser la fête sereinement et faire économiser tes
                proches.
              </p>
              <ul className="mt-4 space-y-2 text-xs text-ink">
                {FULL_PACK_FEATURES.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <TrackedLink
              href="/dashboard/nouvelle-liste"
              eventName="cta_create_list"
              eventData={{ location: "pricing" }}
              className="mt-5 inline-flex items-center justify-center gap-1.5 rounded-xl bg-forest px-4 py-2.5 text-xs font-semibold text-white transition hover:opacity-95"
            >
              Choisir le Pack Complet
              <ArrowRight className="h-3.5 w-3.5" />
            </TrackedLink>
          </div>
        </div>
      </section>

      {/* Sélections thématiques par IA */}
      <section className="bg-cream-dark/60 py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-serif text-2xl font-bold text-ink sm:text-3xl">
                Besoin d&apos;inspiration ? Quelques idées selon son âge
              </h2>
              <p className="mt-1 text-sm text-muted">
                Des idées concrètes, adaptées à son âge et disponibles en ligne.
              </p>
            </div>
            <TrackedLink
              href="/dashboard/nouvelle-liste"
              eventName="cta_create_list"
              eventData={{ location: "thematic" }}
              className="inline-flex items-center gap-1.5 rounded-sm border border-forest/40 bg-white px-4 py-2 text-xs font-semibold text-forest shadow-2xs transition-colors duration-state-change hover:border-forest hover:bg-forest-soft sm:text-sm"
            >
              Trouver des idées pour mon enfant
              <ArrowRight className="h-4 w-4" />
            </TrackedLink>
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
                    sizes="(max-width: 768px) 100vw, 33vw"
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
