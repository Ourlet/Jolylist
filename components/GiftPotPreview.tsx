"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, HeartHandshake, RotateCcw } from "lucide-react";
import { formatEuro } from "@/lib/utils";

export function GiftPotPreview() {
  const goal = 120;
  const baseAmount = 90;
  const [added, setAdded] = useState(0);

  const amount = Math.min(goal, baseAmount + added);
  const pct = Math.min(100, Math.round((amount / goal) * 100));
  const isCompleted = amount >= goal;

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-cream-dark bg-white p-5 shadow-xl">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-terracotta">
          Cagnotte en cours
        </span>
        <span className="text-xs font-bold tabular-nums text-forest">{pct} %</span>
      </div>

      <p className="font-serif text-base font-bold text-ink">
        Télescope Junior Explorer
      </p>

      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-cream-dark"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full bg-forest transition-all duration-progress-fill ease-progress-fill"
          style={{ width: `${pct}%` }}
        />
      </div>

      <p className="text-xs tabular-nums text-muted">
        {formatEuro(amount)} collectés sur {formatEuro(goal)} •{" "}
        {isCompleted ? "Palier atteint !" : `Reste ${formatEuro(goal - amount)}`}
      </p>

      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-cream-dark pt-2.5">
        {!isCompleted ? (
          <button
            type="button"
            onClick={() => setAdded(30)}
            className="inline-flex items-center gap-1 rounded-sm bg-terracotta-soft px-2.5 py-1 text-[11px] font-semibold text-terracotta-ink transition-colors duration-state-change hover:bg-terracotta hover:text-white"
          >
            <HeartHandshake className="h-3 w-3" />
            Simuler +30 €
          </button>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-forest">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Jeton Stripe Agentic prêt !
            <button
              type="button"
              onClick={() => setAdded(0)}
              aria-label="Réinitialiser la simulation"
              className="ml-1 text-muted hover:text-ink"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </span>
        )}

        <Link
          href="/liste/demo"
          className="inline-flex items-center gap-1 rounded-sm border border-forest/30 bg-forest-soft/70 px-2.5 py-1 text-[11px] font-semibold text-forest-ink transition-colors duration-state-change hover:border-forest hover:bg-forest-soft"
        >
          Contribuer
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}
