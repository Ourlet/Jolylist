"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Gift, Sparkles } from "lucide-react";
import { formatOccasionLabel, type SeoGiftGuide } from "@/lib/seo-guides-shared";
import { cn } from "@/lib/utils";

interface SeoGuidesHubClientProps {
  guides: SeoGiftGuide[];
}

const AGE_BUCKETS = [
  { id: "0-2", label: "0–2 ans (Bébé)", min: 0, max: 2 },
  { id: "3-5", label: "3–5 ans (Maternelle)", min: 3, max: 5 },
  { id: "6-8", label: "6–8 ans (Primaire)", min: 6, max: 8 },
  { id: "9-12", label: "9–12 ans (Pré-ado)", min: 9, max: 12 },
] as const;

function parseAgeInterval(
  ageRange: string
): { min: number; max: number } | null {
  const nums = Array.from(ageRange.matchAll(/\d{1,2}/g))
    .map((m) => Number.parseInt(m[0], 10))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 18);
  if (nums.length === 0) return null;
  if (nums.length === 1) return { min: nums[0], max: nums[0] };
  return { min: Math.min(...nums), max: Math.max(...nums) };
}

function matchesAgeBucket(ageRange: string, bucketId: string): boolean {
  const bucket = AGE_BUCKETS.find((b) => b.id === bucketId);
  if (!bucket) return true;
  const interval = parseAgeInterval(ageRange);
  if (!interval) return false;
  return interval.min <= bucket.max && interval.max >= bucket.min;
}

export function SeoGuidesHubClient({ guides }: SeoGuidesHubClientProps) {
  const [occasionFilter, setOccasionFilter] = useState<string>("all");
  const [ageFilter, setAgeFilter] = useState<string>("all");

  const occasionOptions = useMemo(() => {
    const uniq = Array.from(new Set(guides.map((g) => g.occasion)));
    return uniq;
  }, [guides]);

  const availableAgeBuckets = useMemo(() => {
    return AGE_BUCKETS.filter((bucket) =>
      guides.some((g) => matchesAgeBucket(g.ageRange, bucket.id))
    );
  }, [guides]);

  const filtered = useMemo(() => {
    return guides.filter((g) => {
      if (occasionFilter !== "all" && g.occasion !== occasionFilter) {
        return false;
      }
      if (ageFilter !== "all" && !matchesAgeBucket(g.ageRange, ageFilter)) {
        return false;
      }
      return true;
    });
  }, [guides, occasionFilter, ageFilter]);

  if (guides.length === 0) {
    return (
      <div className="rounded-3xl border border-cream-dark bg-white p-8 text-center shadow-2xs sm:p-12">
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-forest-soft text-forest">
          <BookOpen className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-serif text-2xl font-bold text-ink">
          Nos guides éditoriaux arrivent très vite
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-muted">
          En attendant, crée ta liste personnalisée en 2 minutes avec notre
          assistant pour trouver des idées adaptées à l&apos;âge et aux
          passions de ton enfant.
        </p>
        <Link
          href="/dashboard/nouvelle-liste"
          className="mt-6 inline-flex items-center gap-2 rounded-sm bg-terracotta px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
        >
          <Sparkles className="h-4 w-4" />
          Créer ma liste gratuitement
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Filtres rapides Occasion / Âge */}
      <div className="space-y-3 rounded-2xl border border-cream-dark bg-white p-4 shadow-2xs sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-bold uppercase tracking-wider text-muted">
            Occasion :
          </span>
          <button
            type="button"
            onClick={() => setOccasionFilter("all")}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-semibold transition",
              occasionFilter === "all"
                ? "border-forest bg-forest text-white"
                : "border-cream-dark bg-cream/60 text-ink hover:border-forest"
            )}
          >
            Toutes ({guides.length})
          </button>
          {occasionOptions.map((occ) => (
            <button
              key={occ}
              type="button"
              onClick={() => setOccasionFilter(occ)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-semibold transition",
                occasionFilter === occ
                  ? "border-forest bg-forest text-white"
                  : "border-cream-dark bg-cream/60 text-ink hover:border-forest"
              )}
            >
              {formatOccasionLabel(occ)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-cream-dark pt-3">
          <span className="mr-1 text-xs font-bold uppercase tracking-wider text-muted">
            Âge :
          </span>
          <button
            type="button"
            onClick={() => setAgeFilter("all")}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-semibold transition",
              ageFilter === "all"
                ? "border-terracotta bg-terracotta text-white"
                : "border-cream-dark bg-cream/60 text-ink hover:border-terracotta"
            )}
          >
            Tous les âges
          </button>
          {availableAgeBuckets.map((bucket) => (
            <button
              key={bucket.id}
              type="button"
              onClick={() => setAgeFilter(bucket.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-semibold transition",
                ageFilter === bucket.id
                  ? "border-terracotta bg-terracotta text-white"
                  : "border-cream-dark bg-cream/60 text-ink hover:border-terracotta"
              )}
            >
              {bucket.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grille des guides */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-cream-dark bg-white p-8 text-center">
          <p className="text-sm text-muted">
            Aucun guide ne correspond à ces filtres pour le moment.
          </p>
          <button
            type="button"
            onClick={() => {
              setOccasionFilter("all");
              setAgeFilter("all");
            }}
            className="mt-3 text-xs font-bold text-forest underline"
          >
            Réinitialiser les filtres
          </button>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((guide) => (
            <Link
              key={guide.id}
              href={`/idees-cadeaux/${guide.slug}`}
              className="group flex flex-col justify-between rounded-2xl border border-cream-dark bg-white p-6 shadow-2xs transition-all hover:-translate-y-0.5 hover:border-forest/50 hover:shadow-editorial"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-[11px] font-bold text-forest-ink">
                    {formatOccasionLabel(guide.occasion)}
                  </span>
                  <span className="rounded-full bg-terracotta-soft px-2.5 py-0.5 text-[11px] font-bold text-terracotta-ink">
                    {guide.ageRange}
                  </span>
                  {guide.theme && (
                    <span className="rounded-full border border-cream-dark bg-cream/60 px-2.5 py-0.5 text-[11px] font-medium text-muted">
                      {guide.theme}
                    </span>
                  )}
                </div>

                <h2 className="font-serif text-xl font-bold leading-snug text-ink group-hover:text-forest">
                  {guide.h1}
                </h2>
                <p className="line-clamp-3 text-xs leading-relaxed text-muted">
                  {guide.intro}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-cream-dark pt-3.5 text-xs font-semibold text-forest">
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <Gift className="h-3.5 w-3.5 text-terracotta" />
                  {guide.giftIdeas.length} idées sélectionnées
                </span>
                <span className="inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                  Lire le guide
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
