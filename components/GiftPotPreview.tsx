"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Gift,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { formatEuro } from "@/lib/utils";

export function GiftPotPreview() {
  const [reserved, setReserved] = useState(false);

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-cream-dark bg-white p-5 shadow-xl">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-terracotta">
          <Sparkles className="h-3 w-3" />
          Comparateur IA
        </span>
        <span className="rounded-full bg-forest-soft px-2 py-0.5 text-[11px] font-bold text-forest-ink">
          -16 € trouvés
        </span>
      </div>

      <p className="font-serif text-base font-bold text-ink">
        Télescope Junior Explorer
      </p>

      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between rounded-lg border border-forest/35 bg-forest-soft/45 px-2.5 py-1.5 font-semibold text-ink">
          <span>Fnac (Meilleur prix)</span>
          <span className="tabular-nums text-forest">{formatEuro(104)}</span>
        </div>
        <div className="flex items-center justify-between rounded-lg border border-cream-dark bg-cream/50 px-2.5 py-1.5 text-muted">
          <span>Nature &amp; Découvertes</span>
          <span className="tabular-nums line-through">{formatEuro(120)}</span>
        </div>
      </div>

      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-cream-dark pt-2.5">
        {!reserved ? (
          <button
            type="button"
            onClick={() => setReserved(true)}
            className="inline-flex items-center gap-1 rounded-sm bg-terracotta-soft px-2.5 py-1 text-[11px] font-semibold text-terracotta-ink transition-colors duration-state-change hover:bg-terracotta hover:text-white"
          >
            <Gift className="h-3 w-3" />
            Simuler une réservation
          </button>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-forest">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Réservé — zéro doublon ✓
            <button
              type="button"
              onClick={() => setReserved(false)}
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
          Voir la liste
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}
