"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Gift,
  RotateCcw,
  Sparkles,
  Wallet,
} from "lucide-react";
import { formatEuro } from "@/lib/utils";

const GIFT_TARGET_EUROS = 89;
const INITIAL_FUNDED_EUROS = 45;

export function GiftPotPreview() {
  const [fundedEuros, setFundedEuros] = useState(INITIAL_FUNDED_EUROS);
  const [reservedFull, setReservedFull] = useState(false);

  const pct = reservedFull
    ? 100
    : Math.min(100, Math.round((fundedEuros / GIFT_TARGET_EUROS) * 100));
  const isComplete = reservedFull || fundedEuros >= GIFT_TARGET_EUROS;

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-cream-dark bg-white p-5 shadow-xl">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-terracotta">
          <Sparkles className="h-3 w-3" />
          Meilleur prix repéré
        </span>
        <span className="rounded-full bg-forest-soft px-2 py-0.5 text-[11px] font-bold text-forest-ink">
          -10 € économisés
        </span>
      </div>

      <p className="font-serif text-base font-bold text-ink">
        Télescope Junior Explorer
      </p>

      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between rounded-lg border border-forest/35 bg-forest-soft/45 px-2.5 py-1.5 font-semibold text-ink">
          <span>Fnac (Meilleur prix)</span>
          <span className="tabular-nums text-forest">{formatEuro(79)}</span>
        </div>
        <div className="flex items-center justify-between rounded-lg border border-cream-dark bg-cream/50 px-2.5 py-1.5 text-muted">
          <span>Nature &amp; Découvertes</span>
          <span className="tabular-nums line-through">
            {formatEuro(GIFT_TARGET_EUROS)}
          </span>
        </div>
      </div>

      {/* Aperçu participation partielle directe 0 % de frais */}
      <div className="rounded-lg border border-cream-dark bg-cream/45 p-2.5 text-[11px]">
        <div className="flex items-center justify-between font-semibold text-ink">
          <span className="inline-flex items-center gap-1 text-forest-ink">
            <Wallet className="h-3 w-3 text-forest" />
            Participation directe aux parents (0 % de frais)
          </span>
          <span className="tabular-nums text-forest">
            {reservedFull
              ? `${formatEuro(GIFT_TARGET_EUROS)} / ${formatEuro(GIFT_TARGET_EUROS)}`
              : `${formatEuro(fundedEuros)} / ${formatEuro(GIFT_TARGET_EUROS)}`}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-cream-dark">
          <div
            className="h-full rounded-full bg-forest transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2 border-t border-cream-dark pt-2.5">
        {!isComplete ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setFundedEuros((prev) => Math.min(GIFT_TARGET_EUROS, prev + 20))
              }
              className="inline-flex items-center gap-1 rounded-sm bg-forest px-2.5 py-1 text-[11px] font-semibold text-white transition-opacity hover:opacity-95"
            >
              Participer (+20 €)
            </button>
            <button
              type="button"
              onClick={() => setReservedFull(true)}
              className="inline-flex items-center gap-1 rounded-sm bg-terracotta-soft px-2 py-1 text-[11px] font-semibold text-terracotta-ink transition-colors hover:bg-terracotta hover:text-white"
            >
              <Gift className="h-3 w-3" />
              Réserver ce cadeau
            </button>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-forest">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {reservedFull ? "Réservé — zéro doublon ✓" : "Offert à 100 % ✓"}
            <button
              type="button"
              onClick={() => {
                setFundedEuros(INITIAL_FUNDED_EUROS);
                setReservedFull(false);
              }}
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
          Explorer une vraie liste
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}
