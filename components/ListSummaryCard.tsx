"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Crown, ExternalLink, Share2 } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import type { SupabaseParentList } from "@/lib/supabase";
import { cn, formatEventDateFr } from "@/lib/utils";

interface ListSummaryCardProps {
  list: SupabaseParentList;
  isDemo?: boolean;
  onNotice: (message: string) => void;
}

const TIER_BADGES: Record<
  SupabaseParentList["premiumTier"],
  { label: string; className: string }
> = {
  free: {
    label: "Gratuit",
    className: "bg-cream-dark text-ink",
  },
  radar_pack: {
    label: "Radar Prix",
    className: "bg-forest-soft text-forest-ink",
  },
  event_pack: {
    label: "Pack Fête",
    className: "bg-terracotta-soft text-terracotta-ink",
  },
  full_pack: {
    label: "Pack Complet",
    className: "bg-amber-100 text-amber-900",
  },
};

/**
 * Carte résumée compacte affichée sur le Hub Master `/dashboard`.
 */
export function ListSummaryCard({
  list,
  isDemo = false,
  onNotice,
}: ListSummaryCardProps) {
  const [copied, setCopied] = useState(false);

  const totalCount = list.gifts.length;
  const takenCount = list.gifts.filter(
    (g) =>
      g.status === "reserved" ||
      g.status === "purchased" ||
      g.status === "funded" ||
      g.status === "funding"
  ).length;
  const pct =
    totalCount > 0 ? Math.min(100, Math.round((takenCount / totalCount) * 100)) : 0;

  const tierMeta = TIER_BADGES[list.premiumTier] ?? TIER_BADGES.free;

  const handleShare = async () => {
    const encodedSlug = encodeURIComponent(list.slug);
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/liste/${encodedSlug}`
        : `https://jolylist.com/liste/${encodedSlug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      trackEvent("list_shared", { channel: "copy_link" });
      setCopied(true);
      onNotice(`Lien copié pour « ${list.title} » ✓`);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      onNotice("Impossible de copier le lien depuis ce navigateur.");
    }
  };

  return (
    <article
      id={`list-${list.id}`}
      className="flex flex-col justify-between gap-4 rounded-2xl border border-cream-dark bg-white p-5 shadow-2xs transition-shadow hover:shadow-editorial"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {isDemo && (
            <span className="rounded-full bg-cream-dark px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ink">
              Démo
            </span>
          )}
          <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-[11px] font-semibold text-forest-ink">
            {list.occasion}
            {list.eventDate ? ` • ${formatEventDateFr(list.eventDate)}` : ""}
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
              tierMeta.className
            )}
          >
            {list.premiumTier !== "free" && <Crown className="h-3 w-3" />}
            {tierMeta.label}
          </span>
        </div>

        <h3 className="line-clamp-2 font-serif text-xl font-bold leading-snug text-ink">
          {list.title}
        </h3>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-muted">
              <strong className="tabular-nums text-ink">
                {takenCount} / {totalCount}
              </strong>{" "}
              cadeaux réservés ou offerts
            </span>
            <span className="font-bold tabular-nums text-forest">{pct} %</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-cream-dark">
            <div
              className="h-full rounded-full bg-forest transition-all duration-progress-fill ease-progress-fill"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-cream-dark pt-3.5">
        <Link
          href={`/dashboard/liste/${encodeURIComponent(list.id)}`}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-sm bg-forest px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-95"
        >
          <span>Gérer la liste</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>

        <button
          type="button"
          onClick={() => void handleShare()}
          className="inline-flex items-center gap-1.5 rounded-sm border border-outline-variant bg-white px-3 py-2 text-xs font-semibold text-ink transition hover:border-forest hover:bg-cream"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-forest" />
              <span>Copié</span>
            </>
          ) : (
            <>
              <Share2 className="h-3.5 w-3.5 text-forest" />
              <span>Partager</span>
            </>
          )}
        </button>

        <Link
          href={`/liste/${list.slug}`}
          title="Aperçu invité"
          aria-label={`Aperçu invité de ${list.title}`}
          className="inline-flex items-center justify-center rounded-sm border border-cream-dark bg-cream/60 p-2 text-forest-ink transition hover:border-forest hover:bg-forest-soft"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>
    </article>
  );
}
