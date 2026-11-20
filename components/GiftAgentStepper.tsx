"use client";

import { Bot, Check, ChevronRight } from "lucide-react";
import type { AgentLog } from "@/lib/mock-data";
import type { SupabaseGiftItem } from "@/lib/supabase";
import { cn } from "@/lib/utils";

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
 * Affiche un stepper horizontal compact à 4 étapes sur la carte cadeau
 * et ouvre le panneau latéral détaillé (Journal IA EU AI Act) sans déformer la grille.
 */
export function GiftAgentStepper({
  gift,
  logs,
  onOpenDetails,
}: GiftAgentStepperProps) {
  const isFunded = gift.price - gift.fundedAmount <= 0.01;
  const rawOrder = gift.conciergeOrder ?? null;
  const order =
    rawOrder && rawOrder.workflowStatus !== "cancelled" ? rawOrder : null;
  const wf = order?.workflowStatus ?? null;
  const isOrdered = gift.status === "purchased" || wf === "ordered";
  const isApproved = isOrdered || wf === "parent_approved";
  const isProposalReady = isApproved || wf === "proposal_ready";

  const steps: StepItem[] = [
    {
      id: "cagnotte",
      label: "Cagnotte",
      state: isFunded ? "done" : "current",
    },
    {
      id: "comparatif",
      label: "Comparatif",
      state: isProposalReady
        ? "done"
        : isFunded
          ? "current"
          : "upcoming",
    },
    {
      id: "validation",
      label: "Validation",
      state: isApproved
        ? "done"
        : wf === "proposal_ready"
          ? "current"
          : "upcoming",
    },
    {
      id: "commande",
      label: "Commande",
      state: isOrdered
        ? "done"
        : wf === "parent_approved"
          ? "current"
          : "upcoming",
    },
  ];

  const defaultSummary = isOrdered
    ? `Commandé chez ${order?.orderMerchant || gift.merchant}`
    : wf === "parent_approved"
      ? `Validé (${order?.approvedMerchant || gift.merchant}) • En cours`
      : wf === "proposal_ready"
        ? "Comparatif prêt • À valider"
        : isFunded
          ? "100 % financé • Prêt à comparer"
          : "Veille prix active";

  const summaryText = logs[0]?.title || defaultSummary;

  return (
    <div className="border-t border-cream-dark bg-cream/35 px-4 py-2.5 text-xs">
      {/* Rail horizontal 4 étapes */}
      <ol className="grid grid-cols-4 pt-0.5" aria-label="Suivi du cadeau">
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
              aria-label={`${step.label} : ${
                step.state === "done"
                  ? "terminé"
                  : step.state === "current"
                    ? "en cours"
                    : "à venir"
              }`}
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

      {/* Synthèse cliquable -> Ouvre le panneau latéral détaillé */}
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
            Journal IA ({logs.length})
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
