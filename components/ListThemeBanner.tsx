"use client";

import { Eye, Sparkles } from "lucide-react";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import { resolveListTheme, type ListThemePreset } from "@/lib/list-themes";
import { cn } from "@/lib/utils";

interface ListThemeBannerProps {
  title: string;
  occasion: string;
  eventDateLabel?: string;
  themePreset?: ListThemePreset | string | null;
  welcomeMessage?: string | null;
  coverImageUrl?: string | null;
  previewLabel?: string;
  compact?: boolean;
}

/**
 * Bannière éditoriale personnalisée (thème visuel, mot d'accueil, photo/bannière)
 * partagée entre la Vue Invité et l'aperçu en direct côté Parent.
 */
export function ListThemeBanner({
  title,
  occasion,
  eventDateLabel,
  themePreset,
  welcomeMessage,
  coverImageUrl,
  previewLabel,
  compact = false,
}: ListThemeBannerProps) {
  const theme = resolveListTheme(themePreset);
  const cleanMessage = welcomeMessage?.trim() || null;
  const cleanCover = coverImageUrl?.trim() || null;

  return (
    <section
      className={cn(
        "overflow-hidden rounded-2xl border shadow-editorial transition-colors",
        compact ? "p-4 sm:p-5" : "mb-6 p-5 sm:p-7",
        theme.bannerClass
      )}
    >
      <div className="grid items-center gap-4 md:grid-cols-12 md:gap-5">
        <div
          className={cn(
            "flex flex-col gap-2.5",
            cleanCover ? "md:col-span-8" : "md:col-span-12"
          )}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider",
                theme.badgeClass
              )}
            >
              <Sparkles className="h-3 w-3" />
              {occasion}
              {eventDateLabel ? ` • ${eventDateLabel}` : ""}
            </span>

            {previewLabel && (
              <span className="inline-flex items-center gap-1 rounded-full border border-current/20 bg-white/85 px-2.5 py-0.5 text-[10px] font-bold text-ink">
                <Eye className="h-3 w-3 text-forest" />
                {previewLabel}
              </span>
            )}
          </div>

          <h2
            className={cn(
              "font-serif font-bold leading-tight",
              compact ? "text-lg sm:text-xl" : "text-2xl sm:text-3xl",
              theme.titleClass
            )}
          >
            {title}
          </h2>

          {cleanMessage ? (
            <blockquote
              className={cn(
                "rounded-xl border px-3.5 py-2.5 leading-relaxed",
                compact ? "text-xs" : "text-sm",
                theme.quoteBgClass
              )}
            >
              « {cleanMessage} »
            </blockquote>
          ) : (
            <p
              className={cn(
                "leading-relaxed",
                compact ? "text-xs" : "text-sm",
                theme.textClass
              )}
            >
              Choisissez un cadeau, réservez-le en un clic pour éviter tout
              doublon, puis commandez directement chez le marchand au meilleur
              prix.
            </p>
          )}

          {previewLabel && (
            <div className="mt-1 flex flex-wrap items-center gap-2 pt-1">
              <span
                className={cn(
                  "inline-flex items-center rounded-sm px-3 py-1 text-[11px] font-semibold shadow-2xs",
                  theme.primaryButtonClass
                )}
              >
                Bouton principal : Réserver ce cadeau
              </span>
              <span className={cn("text-[11px] opacity-85", theme.textClass)}>
                Thème : <strong>{theme.label}</strong>
              </span>
            </div>
          )}
        </div>

        {cleanCover && (
          <div
            className={cn(
              "relative w-full overflow-hidden rounded-xl border border-white/25 bg-white/15 md:col-span-4",
              compact ? "h-28 sm:h-32" : "h-40 md:h-44"
            )}
          >
            <SafeGiftImage
              src={cleanCover}
              alt={title}
              fill
              className="object-cover"
            />
          </div>
        )}
      </div>
    </section>
  );
}
