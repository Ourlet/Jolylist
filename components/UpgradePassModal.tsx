"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Crown, Lock, Sparkles, X } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import {
  hasEventPackAccess,
  hasRadarAccess,
  normalizePremiumTier,
  PREMIUM_PASSES,
  type PaidPremiumTier,
  type PremiumTier,
} from "@/lib/payment-direct";
import {
  startPremiumTierCheckout,
  verifyStripePremiumSession,
} from "@/lib/supabase";
import { cn, formatEuro } from "@/lib/utils";

interface UpgradePassModalProps {
  open: boolean;
  listId: string;
  listTitle: string;
  currentTier?: PremiumTier;
  initialTier?: PaidPremiumTier;
  reasonMessage?: string | null;
  isDemo?: boolean;
  onClose: () => void;
  onDemoUnlock?: (tier: PaidPremiumTier) => void;
  onSyncSuccess?: (tier: PaidPremiumTier) => Promise<void> | void;
}

const PASS_CARDS: Array<{
  tier: PaidPremiumTier;
  badge?: string;
  bullets: string[];
}> = [
  {
    tier: "radar_pack",
    bullets: [
      "Idées cadeaux à volonté",
      "Comparateur complet entre boutiques",
      "Alertes baisse de prix & stock chaque matin",
    ],
  },
  {
    tier: "event_pack",
    bullets: [
      "5 thèmes illustrés & bannière personnalisée",
      "Textes d'invitation + carte PDF avec QR code",
      "Suivi des présences, allergies & petits mots de merci",
    ],
  },
  {
    tier: "full_pack",
    badge: "Meilleure offre",
    bullets: [
      "Tout le Radar Prix inclus",
      "Tout le Pack Fête inclus",
      "Économise 2,90 € en un seul paiement",
    ],
  },
];

/**
 * Modale comparant les 3 Pass Premium en paiement unique par liste
 * (Radar Prix IA 4,90 €, Pack Fête 7,90 €, Pack Complet 9,90 €).
 */
export function UpgradePassModal({
  open,
  listId,
  listTitle,
  currentTier = "free",
  initialTier = "full_pack",
  reasonMessage,
  isDemo = false,
  onClose,
  onDemoUnlock,
  onSyncSuccess,
}: UpgradePassModalProps) {
  const sessionKey = `${listId}:${initialTier}:${open}`;
  const [pickedForSession, setPickedForSession] = useState<{
    key: string;
    tier: PaidPremiumTier;
  } | null>(null);
  const [waivedWithdrawal, setWaivedWithdrawal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open) return null;

  const normalizedCurrent = normalizePremiumTier(currentTier, false);
  const alreadyRadar = hasRadarAccess(normalizedCurrent);
  const alreadyEvent = hasEventPackAccess(normalizedCurrent);

  const isTierAlreadyIncluded = (tier: PaidPremiumTier): boolean => {
    if (normalizedCurrent === "full_pack") return true;
    if (tier === "radar_pack") return alreadyRadar;
    if (tier === "event_pack") return alreadyEvent;
    return false;
  };

  // Si Pack Fête est déjà actif, ne proposer que le Pack Complet (combinaison des deux)
  const visibleCards =
    alreadyEvent && !alreadyRadar
      ? PASS_CARDS.filter((card) => card.tier !== "radar_pack")
      : PASS_CARDS;

  const selectedTier =
    pickedForSession?.key === sessionKey ? pickedForSession.tier : initialTier;

  const activeSelection: PaidPremiumTier =
    alreadyEvent && !alreadyRadar
      ? "full_pack"
      : isTierAlreadyIncluded(selectedTier)
        ? alreadyRadar && !alreadyEvent
          ? "full_pack"
          : "full_pack"
        : selectedTier;

  const selectedPass = PREMIUM_PASSES[activeSelection];

  async function handleCheckout() {
    if (!waivedWithdrawal) {
      setErrorMsg(
        "Coche la case d'activation immédiate avant de continuer."
      );
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);

    try {
      if (isDemo) {
        onDemoUnlock?.(activeSelection);
        onClose();
        return;
      }

      const res = await startPremiumTierCheckout(listId, activeSelection);
      if (!res.ok || !res.checkoutUrl) {
        setErrorMsg(
          res.error ||
            "Impossible d'ouvrir la page de paiement Stripe pour le moment."
        );
        return;
      }

      trackEvent("pass_checkout_started", {
        tier: activeSelection,
        context: "modal",
      });
      window.location.assign(res.checkoutUrl);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSyncExistingPayment() {
    setErrorMsg(null);
    setSyncing(true);
    try {
      const res = await verifyStripePremiumSession(listId);
      if (!res.ok || !res.tier) {
        setErrorMsg(
          res.error ||
            "Aucun paiement Stripe confirmé n'a été trouvé pour cette liste."
        );
        return;
      }
      await onSyncSuccess?.(res.tier);
      onClose();
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-pass-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-2xl animate-fade-up flex-col overflow-hidden rounded-t-2xl border border-cream-dark bg-white shadow-2xl sm:max-h-[90dvh] sm:rounded-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-cream-dark px-5 py-4 sm:px-7 sm:py-5">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-terracotta-soft px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-terracotta-ink">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              Paiement unique • Sans abonnement
            </span>
            <h2
              id="upgrade-pass-modal-title"
              className="mt-2 font-serif text-xl font-bold text-ink sm:text-2xl"
            >
              Des petits coups de pouce pour ta fête
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Liste concernée : <strong className="text-ink">{listTitle}</strong>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="shrink-0 rounded-lg border border-cream-dark p-1.5 text-muted hover:text-ink"
          >
            <X className="h-4 w-4 shrink-0" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-7 sm:py-5">
          {reasonMessage && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50/80 px-3.5 py-2.5 text-xs font-medium text-amber-950">
              {reasonMessage}
            </div>
          )}

          {/* Comparatif des Pass */}
          <div
            className={cn(
              "grid gap-3",
              visibleCards.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"
            )}
          >
            {visibleCards.map((card) => {
              const def = PREMIUM_PASSES[card.tier];
              const disabled = isTierAlreadyIncluded(card.tier);
              const active = activeSelection === card.tier && !disabled;
              return (
                <button
                  key={card.tier}
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    setPickedForSession({ key: sessionKey, tier: card.tier })
                  }
                  className={cn(
                    "relative flex flex-col justify-between rounded-xl border p-3.5 text-left transition sm:p-4",
                    disabled
                      ? "cursor-not-allowed border-cream-dark bg-cream/40 opacity-60"
                      : active
                        ? "border-2 border-forest bg-forest-soft/35 shadow-sm"
                        : "border-cream-dark bg-white hover:border-forest/50"
                  )}
                >
                  {card.badge && (
                    <span className="mb-2 inline-flex w-fit items-center gap-1 rounded-full bg-terracotta px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                      <Crown className="h-3 w-3 shrink-0" />
                      {card.badge}
                    </span>
                  )}
                  <div>
                    <p className="font-serif text-base font-bold text-ink">
                      {def.name}
                    </p>
                    <p className="mt-1 font-serif text-2xl font-bold tabular-nums text-forest">
                      {formatEuro(def.priceEuros)}
                      <span className="ml-1 font-sans text-[11px] font-normal text-muted">
                        TTC
                      </span>
                    </p>
                    <ul className="mt-2.5 space-y-1.5 text-[11px] leading-snug text-ink sm:mt-3">
                      {card.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-1.5">
                          <Check className="mt-0.5 h-3 w-3 shrink-0 text-forest" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-3 border-t border-cream-dark pt-2 text-[11px] font-bold">
                    {disabled ? (
                      <span className="text-forest">Déjà actif ✓</span>
                    ) : active ? (
                      <span className="text-forest">Sélectionné ✓</span>
                    ) : (
                      <span className="text-muted">Choisir cette formule</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-cream-dark bg-cream/60 p-3.5 text-xs leading-relaxed text-ink sm:mt-5">
            <input
              type="checkbox"
              checked={waivedWithdrawal}
              onChange={(e) => {
                setWaivedWithdrawal(e.target.checked);
                if (e.target.checked) setErrorMsg(null);
              }}
              className="mt-0.5 h-4 w-4 shrink-0 rounded accent-forest"
            />
            <span>
              Je demande l&apos;activation immédiate du{" "}
              <strong>{selectedPass.name}</strong> et reconnais renoncer
              expressément à mon droit de rétractation de 14 jours une fois le
              service numérique activé (Art. L221-28 13° du Code de la
              consommation).{" "}
              <Link
                href="/cgv"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-forest underline"
              >
                Lire les CGV
              </Link>
              .
            </span>
          </label>

          {errorMsg && (
            <p className="mt-3 rounded-lg bg-terracotta-soft px-3 py-2 text-xs font-semibold text-terracotta-ink">
              {errorMsg}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-col-reverse gap-2.5 border-t border-cream-dark bg-cream/35 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-7 sm:py-4">
          <div className="text-center sm:text-left">
            {!isDemo && normalizedCurrent !== "full_pack" && (
              <button
                type="button"
                disabled={submitting || syncing}
                onClick={() => void handleSyncExistingPayment()}
                className="text-xs font-semibold text-forest underline-offset-2 hover:underline disabled:opacity-50"
              >
                {syncing
                  ? "Vérification Stripe..."
                  : "Déjà payé ? Synchroniser mon Pass"}
              </button>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:gap-3">
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-cream-dark bg-white px-4 py-2.5 text-xs font-semibold text-muted hover:text-ink sm:w-auto"
            >
              Plus tard
            </button>
            <button
              type="button"
              disabled={submitting || syncing || !waivedWithdrawal || normalizedCurrent === "full_pack"}
              onClick={() => void handleCheckout()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-55 sm:w-auto"
            >
              <Lock className="h-4 w-4 shrink-0" />
              {submitting
                ? "Ouverture Stripe..."
                : isDemo
                  ? `Simuler ${selectedPass.shortLabel} (${formatEuro(selectedPass.priceEuros)})`
                  : `Débloquer ${selectedPass.shortLabel} — ${formatEuro(selectedPass.priceEuros)} TTC`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
