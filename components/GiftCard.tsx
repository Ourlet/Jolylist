"use client";

import { Check, ExternalLink, Plus, ShieldCheck } from "lucide-react";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import type { GiftSuggestion } from "@/lib/mock-data";
import { cn, formatEuro, toSafeHttpsUrl } from "@/lib/utils";

interface GiftCardProps {
  gift: GiftSuggestion;
  isAdded: boolean;
  onToggleAdd: (gift: GiftSuggestion) => void;
}

export function GiftCard({ gift, isAdded, onToggleAdd }: GiftCardProps) {
  const safeExternalUrl = toSafeHttpsUrl(gift.externalUrl);

  return (
    <article
      className={cn(
        "flex flex-col justify-between overflow-hidden rounded-xl border bg-white p-4 transition-all duration-state-change",
        isAdded ? "border-terracotta ring-1 ring-terracotta/30" : "border-cream-dark"
      )}
    >
      <div className="flex flex-col gap-3">
        {/* Photo produit */}
        <div className="relative h-40 w-full overflow-hidden rounded-lg bg-cream">
          <SafeGiftImage
            src={gift.imageUrl}
            alt={gift.title}
            category={gift.category}
            fill
            className="object-cover"
          />
          {gift.isTopPick && (
            <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-forest shadow-xs">
              <ShieldCheck className="h-3 w-3 text-forest" />
              Coup de cœur
            </span>
          )}
        </div>

        {/* Titre & badge de prix */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {gift.merchant}
              </p>
              {safeExternalUrl && (
                <a
                  href={safeExternalUrl}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-terracotta hover:underline"
                >
                  Voir la fiche
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <h3 className="font-serif text-base font-bold leading-snug text-ink">
              {gift.title}
            </h3>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <div className="flex items-center gap-1.5">
              {gift.priceVerified === true &&
                gift.originalPrice > gift.price + 0.01 && (
                  <span className="text-[11px] tabular-nums text-muted line-through">
                    {formatEuro(gift.originalPrice)}
                  </span>
                )}
              <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-xs font-bold tabular-nums text-forest">
                {formatEuro(gift.price)}
              </span>
            </div>
            <div className="flex items-center gap-1">
              {gift.priceVerified === true &&
                gift.originalPrice > gift.price + 0.01 && (
                  <span className="rounded-full bg-terracotta-soft px-1.5 py-0.5 text-[10px] font-semibold text-terracotta-ink">
                    {Math.round(
                      ((gift.originalPrice - gift.price) / gift.originalPrice) *
                        100
                    ) >= 5
                      ? `-${Math.round(((gift.originalPrice - gift.price) / gift.originalPrice) * 100)} %`
                      : "Promo"}
                  </span>
                )}
              {gift.priceVerified === true && (
                <span className="text-[10px] font-semibold text-forest">
                  Prix vérifié
                </span>
              )}
              {gift.priceVerified === false && (
                <span className="text-[10px] font-medium text-muted">
                  Prix indicatif
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Encadré argumentaire nuancé selon la pertinence */}
        <p className="rounded-lg bg-cream p-2.5 text-xs leading-relaxed text-muted">
          <strong className="text-ink">
            {gift.aiScore >= 90 ? "Pourquoi ce choix :" : "Idée originale :"}
          </strong>{" "}
          {gift.whyIdeal}
        </p>
      </div>

      {/* Bouton d'ajout éditorial */}
      <button
        type="button"
        onClick={() => onToggleAdd(gift)}
        className={cn(
          "mt-4 flex w-full items-center justify-center gap-1.5 rounded-sm py-2.5 text-xs font-semibold transition-all duration-state-change",
          isAdded
            ? "bg-terracotta text-white hover:opacity-95"
            : "bg-forest text-white hover:opacity-95"
        )}
      >
        {isAdded ? (
          <>
            <Check className="h-3.5 w-3.5" />
            Ajouté à la liste ✓
          </>
        ) : (
          <>
            <Plus className="h-3.5 w-3.5" />
            Ajouter à la liste
          </>
        )}
      </button>
    </article>
  );
}
