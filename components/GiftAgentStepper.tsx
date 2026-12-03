"use client";

import { Bot, Check, ChevronRight } from "lucide-react";
import type { AgentLog } from "@/lib/mock-data";
import type { SupabaseGiftItem } from "@/lib/supabase";
import { cn, formatEuro } from "@/lib/utils";

interface GiftAgentStepperProps {
  gift: SupabaseGiftItem;
  logs: AgentLog[];
  onOpenDetails?: () => void;
}

type StepState = "done" | "current" | "upcoming";

interface StepItem {
  id: string;
  label: string;
  state: StepState;
}

/**
 * Stepper horizontal compact à 3 étapes V2 (Disponible -> Comparé IA -> Réservé / Offert)
 * ouvrant le panneau latéral détaillé (Journal IA EU AI Act).
 */
export function GiftAgentStepper({
  gift,
  logs,
  onOpenDetails,
}: GiftAgentStepperProps) {
  const hasComparisonLog = logs.some((l) =>
    /compar|prix|radar|offre/i.test(`${l.badge} ${l.title}`)
  );
  const isCompared = gift.comparedOffers.length > 0 || hasComparisonLog;
  const isTaken =
    gift.status === "reserved" ||
    gift.status === "purchased" ||
    gift.status === "funded";
  const isFunding = gift.status === "funding";

  const steps: StepItem[] = [
    {
      id: "available",
      label: isFunding ? "En cours" : "En liste",
      state: "done",
    },
    {
      id: "compared",
      label: "Prix vérifiés",
      state: isCompared ? "done" : isTaken ? "upcoming" : "current",
    },
    {
      id: "reserved",
      label:
        gift.status === "purchased"
          ? "Offert"
          : gift.status === "funded"
            ? "Offert"
            : "Réservé",
      state: isTaken ? "done" : isCompared || isFunding ? "current" : "upcoming",
    },
  ];

  const hasSavings =
    typeof gift.bestPriceEuros === "number" &&
    gift.bestPriceEuros > 0 &&
    gift.bestPriceEuros < gift.price - 0.01;

  const defaultSummary =
    gift.status === "purchased"
      ? `Offert ✓`
      : gift.status === "funded"
        ? `Offert à 100 % (${formatEuro(gift.fundedEuros)}) ✓`
        : gift.status === "funding"
          ? `${formatEuro(gift.fundedEuros)} / ${formatEuro(gift.price)} promis`
          : gift.status === "reserved"
            ? `Réservé par ${gift.reservation?.guestName || "un proche"}`
            : hasSavings
              ? `Meilleur prix : ${formatEuro(gift.bestPriceEuros!)}`
              : isCompared
                ? `${gift.comparedOffers.length} offre(s) comparée(s)`
                : "Prêt à comparer les prix";

  const summaryText = logs[0]?.title || defaultSummary;

  return (
    <div className="border-t border-cream-dark bg-cream/35 px-4 py-2.5 text-xs">
      <ol className="grid grid-cols-3 pt-0.5" aria-label="Suivi du cadeau">
        {steps.map((step, index) => (
          <li
            key={step.id}
            aria-current={step.state === "current" ? "step" : undefined}
            className="relative flex min-w-0 flex-col items-center px-0.5"
          >
            {index < steps.length - 1 && (
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute top-2.5 left-[calc(50%_+_13px)] right-[calc(-50%_+_13px)] h-0.5 -translate-y-1/2 rounded-full transition-colors",
                  step.state === "done" ? "bg-forest" : "bg-cream-dark"
                )}
              />
            )}
            <span
              className={cn(
                "relative z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold transition-colors",
                step.state === "done"
                  ? "border-forest bg-forest text-white"
                  : step.state === "current"
                    ? "border-terracotta bg-terracotta-soft text-terracotta"
                    : "border-cream-dark bg-white text-muted"
              )}
            >
              {step.state === "done" ? (
                <Check className="h-3 w-3" />
              ) : (
                index + 1
              )}
            </span>
            <span
              className={cn(
                "mt-1.5 w-full truncate text-center text-[10px] leading-tight",
                step.state === "done"
                  ? "font-semibold text-forest-ink"
                  : step.state === "current"
                    ? "font-bold text-terracotta"
                    : "text-muted"
              )}
            >
              {step.label}
            </span>
          </li>
        ))}
      </ol>

      {onOpenDetails ? (
        <button
          type="button"
          onClick={onOpenDetails}
          className="mt-2 flex w-full items-center justify-between gap-2 rounded-lg border border-cream-dark bg-white/95 px-2.5 py-1.5 text-left transition-colors hover:border-forest/45 hover:bg-white"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <Bot className="h-3.5 w-3.5 shrink-0 text-forest" />
            <span className="truncate text-[11px] font-medium text-ink">
              {summaryText}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-forest-soft px-2 py-0.5 text-[10px] font-semibold text-forest-ink">
            Détails &amp; prix ({logs.length})
            <ChevronRight className="h-3 w-3" />
          </span>
        </button>
      ) : (
        <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-cream-dark bg-white/90 px-2.5 py-1.5">
          <Bot className="h-3.5 w-3.5 shrink-0 text-forest" />
          <span className="truncate text-[11px] font-medium text-ink">
            {summaryText}
          </span>
        </div>
      )}
    </div>
  );
}
