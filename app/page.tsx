import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, Crown, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { GiftPotPreview } from "@/components/GiftPotPreview";
import { EDITORIAL_IMAGES, THEMATIC_COLLECTIONS } from "@/lib/mock-data";
import { PREMIUM_PASSES } from "@/lib/payment-direct";
import { formatEuro } from "@/lib/utils";

const HOW_IT_WORKS = [
  {
    code: "01 • Liste IA gratuite",
    title: "Des idées sur-mesure en 30 secondes",
    description:
      "Indiquez l'âge et les passions de votre enfant pour obtenir une première sélection IA gratuite, et ajoutez autant d'URL marchandes que vous voulez.",
  },
  {
    code: "02 • Participation 0 % frais & anti-doublon",
    title: "Réservation ou don direct vers votre compte",
    description:
      "Vos proches réservent en 1 clic sans compte ou participent à plusieurs par virement direct (IBAN + QR SEPA), Twint/Wero ou votre cagnotte externe — sans jamais transiter par Jolylist.",
  },
  {
    code: "03 • Comparateur de prix affilié",
    title: "Les meilleurs prix multi-marchands",
    description:
      "Les offres marchandes sont classées par prix total pour vous aider à acheter au plus juste, sans aucun surcoût pour vos proches.",
  },
];

const FREE_PLAN_FEATURES = [
  "1 génération d'idées IA + ajout d'URL illimité",
  "Réservation anti-doublon sans compte invité",
  "Participation partielle 0 % de frais (IBAN + QR SEPA, Twint/Wero ou cagnotte externe)",
  "Partage privé par lien & adresse postale sur réservation",
];

const RADAR_FEATURES = [
  "Générations d'idées IA illimitées sur la liste",
  "Comparateur multi-marchands complet",
  "Veille prix quotidienne à 06h00 (baisses & stocks)",
];

const EVENT_PACK_FEATURES = [
  "5 thèmes visuels & bannière de couverture",
  "Invitations IA prêtes à copier sur WhatsApp",
  "Carte imprimable PDF avec QR code & suivi RSVP / allergies",
  "Remerciements IA personnalisés par proche",
];

const FULL_PACK_FEATURES = [
  "Tout le Radar Prix IA (idées illimitées & veille 06h)",
  "Tout le Pack Fête (thèmes, QR PDF, RSVP & mercis IA)",
  "Un seul paiement unique pour toute l'occasion",
];

export default function HomePage() {
  return (
    <div className="flex flex-col">
      {/* Split Hero 50/50 */}
      <section className="mx-auto grid w-full max-w-7xl items-center gap-12 px-4 py-10 sm:px-8 lg:grid-cols-12 lg:py-14">
        <div className="flex flex-col gap-6 lg:col-span-6">
          <span className="inline-flex items-center gap-2 self-start text-xs font-semibold uppercase tracking-widest text-terracotta">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Liste de cadeaux IA • Participation directe 0 % frais</span>
          </span>

          <h1 className="font-serif text-3xl font-bold leading-tight tracking-tight text-ink text-balance sm:text-5xl sm:leading-[54px]">
            Des cadeaux choisis avec soin, financés directement chez vous sans frais.
          </h1>

          <p className="max-w-lg text-base leading-relaxed text-muted text-pretty">
            Composez votre liste avec l&apos;IA gratuitement, activez si besoin la
            participation à plusieurs par virement direct (QR SEPA, Twint, Wero
            ou lien externe) et laissez vos proches réserver sans doublon ni compte.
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
              <Wallet className="h-4 w-4 shrink-0" />
              <span>Zéro commission sur les participations</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Crown className="h-4 w-4 shrink-0" />
              <span>Pass optionnels dès 4,90 € sans abonnement</span>
            </span>
          </div>
        </div>

        {/* Visuel Hero + Carte flottante Comparateur & Cagnotte directe */}
        <div className="relative pb-10 sm:pb-6 lg:col-span-6">
          <div className="relative h-[340px] w-full overflow-hidden rounded-2xl shadow-lg sm:h-[420px]">
            <Image
              src={EDITORIAL_IMAGES.heroGiftBox}
              alt="Coffret cadeaux curaté"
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
            Tarification transparente &amp; sans abonnement
          </span>
          <h2 className="mt-1 font-serif text-2xl font-bold text-ink sm:text-3xl">
            Gratuit pour l&apos;essentiel, des Pass uniques selon vos besoins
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
                Tout pour organiser vos cadeaux et recevoir les participations sans
                frais.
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

            <Link
              href="/dashboard/nouvelle-liste"
              className="mt-5 inline-flex items-center justify-center rounded-xl border border-forest px-4 py-2.5 text-xs font-semibold text-forest transition hover:bg-forest-soft"
            >
              Commencer gratuitement
            </Link>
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
                Rentabilisé dès la première économie repérée chez les marchands.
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

            <Link
              href="/dashboard/nouvelle-liste"
              className="mt-5 inline-flex items-center justify-center rounded-xl border border-forest bg-forest-soft/50 px-4 py-2.5 text-xs font-semibold text-forest-ink transition hover:bg-forest hover:text-white"
            >
              Choisir Radar Prix IA
            </Link>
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
                Pour inviter, suivre les présences / allergies et remercier facilement.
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

            <Link
              href="/dashboard/nouvelle-liste"
              className="mt-5 inline-flex items-center justify-center rounded-xl border border-terracotta bg-terracotta-soft/45 px-4 py-2.5 text-xs font-semibold text-terracotta-ink transition hover:bg-terracotta hover:text-white"
            >
              Choisir Pack Fête
            </Link>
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
                Radar Prix IA + Pack Fête réunis en paiement unique par liste.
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

            <Link
              href="/dashboard/nouvelle-liste"
              className="mt-5 inline-flex items-center justify-center gap-1.5 rounded-xl bg-forest px-4 py-2.5 text-xs font-semibold text-white transition hover:opacity-95"
            >
              Créer ma liste &amp; activer
              <ArrowRight className="h-3.5 w-3.5" />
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
