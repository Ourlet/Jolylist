import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Gift,
  HelpCircle,
  Lightbulb,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { GuideGiftSelectButton } from "@/components/GuideGiftSelectButton";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import { LEGAL_CONFIG } from "@/lib/legal-config";
import {
  enrichGuideIdeasWithMerchantOffers,
  extractPrefillAge,
  fetchPublishedSeoGuideBySlug,
  fetchRelatedSeoGuides,
  formatOccasionLabel,
  mapOccasionToListOccasion,
  type SeoGiftIdea,
} from "@/lib/seo-guides";
import { formatEuro } from "@/lib/utils";

function serializeJsonLd(payload: unknown): string {
  return JSON.stringify(payload).replace(/</g, "\\u003c");
}

function buildPrefillHref(params: {
  title?: string;
  age: number;
  occasion: string;
  price?: number;
  category?: string;
}): string {
  const qs = new URLSearchParams();
  if (params.title) qs.set("prefillTitle", params.title);
  qs.set("prefillAge", String(params.age));
  qs.set("prefillOccasion", mapOccasionToListOccasion(params.occasion));
  if (typeof params.price === "number" && params.price > 0) {
    qs.set("prefillPrice", String(Math.round(params.price * 100) / 100));
  }
  if (params.category) qs.set("prefillCategory", params.category);
  return `/dashboard/nouvelle-liste?${qs.toString()}`;
}

interface SeoGuidePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: SeoGuidePageProps): Promise<Metadata> {
  const { slug } = await params;
  await connection();
  const guide = await fetchPublishedSeoGuideBySlug(slug);

  if (!guide) {
    return {
      title: "Guide introuvable — Jolylist",
      robots: {
        index: false,
        follow: false,
        googleBot: { index: false, follow: false },
      },
    };
  }

  const canonicalUrl = `${LEGAL_CONFIG.appUrl}/idees-cadeaux/${guide.slug}`;

  return {
    title: `${guide.title} — Jolylist`,
    description: guide.metaDescription,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "article",
      locale: "fr_FR",
      siteName: "Jolylist",
      title: guide.title,
      description: guide.metaDescription,
      url: canonicalUrl,
      publishedTime: guide.createdAt,
      modifiedTime: guide.updatedAt,
    },
    twitter: {
      card: "summary_large_image",
      title: guide.title,
      description: guide.metaDescription,
    },
  };
}

async function SeoGuideDetailLoader({ params }: SeoGuidePageProps) {
  const { slug } = await params;
  await connection();

  const guide = await fetchPublishedSeoGuideBySlug(slug);
  if (!guide) {
    notFound();
  }

  const [enrichedIdeas, relatedGuides] = await Promise.all([
    enrichGuideIdeasWithMerchantOffers(guide.giftIdeas),
    fetchRelatedSeoGuides(guide, 3),
  ]);

  const prefillAge = extractPrefillAge(guide.ageRange);
  const canonicalUrl = `${LEGAL_CONFIG.appUrl}/idees-cadeaux/${guide.slug}`;

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: guide.h1,
    description: guide.metaDescription,
    inLanguage: "fr-FR",
    datePublished: guide.createdAt,
    dateModified: guide.updatedAt,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": canonicalUrl,
    },
    author: {
      "@type": "Organization",
      name: "Jolylist",
      url: LEGAL_CONFIG.appUrl,
    },
    publisher: {
      "@type": "Organization",
      name: "Jolylist",
      url: LEGAL_CONFIG.appUrl,
    },
  };

  const faqJsonLd =
    guide.faq.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: guide.faq.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: item.answer,
            },
          })),
        }
      : null;

  const listCtaHref = buildPrefillHref({
    age: prefillAge,
    occasion: guide.occasion,
  });

  const formatIdeaPrice = (idea: SeoGiftIdea) =>
    `~${idea.estimatedPriceEur} € (prix indicatif)`;

  return (
    <article className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(articleJsonLd) }}
      />
      {faqJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
        />
      )}

      {/* Fil d'Ariane */}
      <nav
        aria-label="Fil d'Ariane"
        className="mb-6 flex flex-wrap items-center gap-2 text-xs text-muted"
      >
        <Link href="/" className="hover:text-ink">
          Accueil
        </Link>
        <span>/</span>
        <Link href="/idees-cadeaux" className="hover:text-ink">
          Idées cadeaux
        </Link>
        <span>/</span>
        <span className="truncate font-medium text-ink">{guide.h1}</span>
      </nav>

      {/* En-tête éditorial */}
      <header className="rounded-3xl border border-cream-dark bg-white p-6 shadow-2xs sm:p-10">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-forest-soft px-3 py-1 text-xs font-bold text-forest-ink">
            {formatOccasionLabel(guide.occasion)}
          </span>
          <span className="rounded-full bg-terracotta-soft px-3 py-1 text-xs font-bold text-terracotta-ink">
            {guide.ageRange}
          </span>
          {guide.theme && (
            <span className="rounded-full border border-cream-dark bg-cream/60 px-3 py-1 text-xs font-medium text-muted">
              {guide.theme}
            </span>
          )}
        </div>

        <h1 className="mt-4 font-serif text-3xl font-bold leading-tight text-ink sm:text-4xl">
          {guide.h1}
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-muted sm:text-base">
          {guide.intro}
        </p>

        {guide.tips.length > 0 && (
          <div className="mt-6 rounded-2xl border border-forest/20 bg-forest-soft/35 p-5">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-forest-ink">
              <Lightbulb className="h-4 w-4 text-forest" />
              Conseils pratiques pour bien choisir
            </h2>
            <ul className="mt-3 space-y-2">
              {guide.tips.map((tip, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-xs leading-relaxed text-ink sm:text-sm"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-forest" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </header>

      {/* Liste des 8 idées cadeaux */}
      <section className="mt-10 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-2xl font-bold text-ink">
            Notre sélection d&apos;idées cadeaux ({enrichedIdeas.length})
          </h2>
          <Link
            href={listCtaHref}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-terracotta hover:underline"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Composer ma liste gratuite
          </Link>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {enrichedIdeas.map(({ idea, matchedOffer }, idx) => {
            const draftItem = {
              id: `${guide.slug}::${idx}`,
              title: matchedOffer?.title ?? idea.title,
              price: matchedOffer
                ? Math.round(matchedOffer.totalPriceCents) / 100
                : idea.estimatedPriceEur,
              category: idea.category,
              merchant:
                matchedOffer?.merchantName ?? idea.merchantName ?? idea.brand,
              externalUrl: matchedOffer?.affiliateUrl ?? idea.productUrl ?? null,
              imageUrl: matchedOffer?.imageUrl ?? idea.imageUrl ?? null,
              whyIdeal: idea.whyIdeal,
              ean: matchedOffer?.ean ?? null,
              sourceGuideSlug: guide.slug,
              occasion: mapOccasionToListOccasion(guide.occasion),
              age: prefillAge,
            };

            return (
              <div
                key={`${idea.title}-${idx}`}
                className="flex flex-col justify-between rounded-2xl border border-cream-dark bg-white p-5 shadow-2xs"
              >
                <div className="space-y-3">
                  {(matchedOffer?.imageUrl || idea.imageUrl) && (
                    <div className="relative h-44 w-full overflow-hidden rounded-xl border border-cream-dark bg-cream">
                      <SafeGiftImage
                        src={matchedOffer?.imageUrl || idea.imageUrl || ""}
                        alt={matchedOffer?.title ?? idea.title}
                        category={idea.category}
                        fill
                        className="object-contain p-2"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-terracotta">
                      {idea.brand} • {idea.category}
                    </span>
                    {matchedOffer ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-forest-soft px-2.5 py-0.5 text-xs font-bold tabular-nums text-forest-ink">
                        <ShieldCheck className="h-3.5 w-3.5 text-forest" />
                        {formatEuro(matchedOffer.totalPriceCents / 100)} •{" "}
                        {matchedOffer.merchantName}
                      </span>
                    ) : (
                      <span className="rounded-full border border-cream-dark bg-cream/60 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-ink">
                        {formatIdeaPrice(idea)}
                      </span>
                    )}
                  </div>

                  <h3 className="font-serif text-lg font-bold leading-snug text-ink">
                    {idx + 1}. {matchedOffer?.title ?? idea.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-muted sm:text-sm">
                    {idea.whyIdeal}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-cream-dark pt-4">
                  <GuideGiftSelectButton
                    item={draftItem}
                    variant="solid"
                    className="flex-1"
                  />

                  {matchedOffer ? (
                    <a
                      href={matchedOffer.affiliateUrl}
                      target="_blank"
                      rel="noopener noreferrer sponsored"
                      className="inline-flex items-center gap-1 rounded-sm border border-cream-dark bg-cream/60 px-3 py-2 text-xs font-semibold text-ink transition hover:border-forest hover:bg-white"
                    >
                      Voir chez {matchedOffer.merchantName}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    idea.productUrl && (
                      <a
                        href={idea.productUrl}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="inline-flex items-center gap-1 rounded-sm border border-cream-dark bg-cream/60 px-3 py-2 text-xs font-semibold text-ink transition hover:border-forest hover:bg-white"
                      >
                        Voir chez {idea.merchantName || "le marchand"}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* FAQ */}
      {guide.faq.length > 0 && (
        <section className="mt-12 rounded-3xl border border-cream-dark bg-white p-6 shadow-2xs sm:p-8">
          <h2 className="flex items-center gap-2 font-serif text-2xl font-bold text-ink">
            <HelpCircle className="h-5 w-5 text-terracotta" />
            Questions fréquentes
          </h2>
          <div className="mt-5 divide-y divide-cream-dark">
            {guide.faq.map((item, idx) => (
              <div key={idx} className="py-4 first:pt-0 last:pb-0">
                <h3 className="text-sm font-bold text-ink sm:text-base">
                  {item.question}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted sm:text-sm">
                  {item.answer}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* CTA Conversion Liste gratuite */}
      <section className="mt-10 rounded-3xl border border-terracotta/30 bg-terracotta-soft/45 p-6 text-center shadow-2xs sm:p-10">
        <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-white text-terracotta shadow-2xs">
          <Gift className="h-5 w-5" />
        </div>
        <h2 className="mt-3 font-serif text-2xl font-bold text-ink">
          Reprendre ces idées dans une liste gratuite
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-muted">
          Partage un seul lien à tes proches : réservation anti-doublon en 1
          clic, 0 compte invité et 0 % de frais virement/Wero.
        </p>
        <Link
          href={listCtaHref}
          className="mt-5 inline-flex items-center gap-2 rounded-sm bg-terracotta px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
        >
          <Sparkles className="h-4 w-4" />
          Reprendre ces idées dans une liste gratuite (0 compte invité, 0 % de
          frais virement/Wero)
        </Link>
      </section>

      {/* Maillage interne : 3 guides similaires */}
      {relatedGuides.length > 0 && (
        <section className="mt-12 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-bold text-ink">
              Autres guides d&apos;idées cadeaux
            </h2>
            <Link
              href="/idees-cadeaux"
              className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Tous les guides
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {relatedGuides.map((rel) => (
              <Link
                key={rel.id}
                href={`/idees-cadeaux/${rel.slug}`}
                className="group flex flex-col justify-between rounded-2xl border border-cream-dark bg-white p-4 shadow-2xs transition hover:border-forest/50"
              >
                <div>
                  <span className="text-[11px] font-bold text-terracotta">
                    {formatOccasionLabel(rel.occasion)} • {rel.ageRange}
                  </span>
                  <h3 className="mt-1 font-serif text-base font-bold leading-snug text-ink group-hover:text-forest">
                    {rel.h1}
                  </h3>
                </div>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-forest">
                  Découvrir
                  <ArrowRight className="h-3 w-3" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}

export default function IdeesCadeauxDetailPage(props: SeoGuidePageProps) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-10 sm:px-8">
          <div className="h-64 animate-pulse rounded-3xl border border-cream-dark bg-white/80" />
        </div>
      }
    >
      <SeoGuideDetailLoader params={props.params} />
    </Suspense>
  );
}
