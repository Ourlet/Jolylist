"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Lock, Sparkles, X } from "lucide-react";
import {
  hasCustomListAppearance,
  resolveListTheme,
  type ListCustomizationDraft,
} from "@/lib/list-themes";
import { LIST_PASS_PRICE_EUROS } from "@/lib/pricing";
import { startListPassCheckout } from "@/lib/supabase";
import { formatEuro } from "@/lib/utils";

interface UpgradePassModalProps {
  open: boolean;
  listId: string;
  listTitle: string;
  reasonMessage?: string | null;
  isDemo?: boolean;
  pendingCustomization?: Partial<ListCustomizationDraft> | null;
  onClose: () => void;
  onDemoUnlock?: (customization?: Partial<ListCustomizationDraft> | null) => void;
}

const PASS_FEATURES = [
  "Générations d'idées IA étendues avec recherche sur-mesure (jusqu'à 20/jour)",
  "Comparateur multi-marchands IA débloqué sur tous les cadeaux de la liste",
  "Personnalisation de la liste : 5 thèmes visuels, mot d'accueil & bannière",
  "Veille prix quotidienne à 06h00 (e-mail si baisse ≥ 10 % ou rupture de stock)",
  "Lien cagnotte externe optionnel (Twint, PayPal.me, Wero, Lydia)",
];

/**
 * Modale d'achat du Pass Liste Magique (6,90 € TTC paiement unique par liste),
 * avec case obligatoire de renoncement au droit de rétractation numérique (Art. L221-28 13°).
 */
export function UpgradePassModal({
  open,
  listId,
  listTitle,
  reasonMessage,
  isDemo = false,
  pendingCustomization = null,
  onClose,
  onDemoUnlock,
}: UpgradePassModalProps) {
  const [waivedWithdrawal, setWaivedWithdrawal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const hasPendingCustomization = hasCustomListAppearance(pendingCustomization);

  async function handleCheckout() {
    if (!waivedWithdrawal) {
      setErrorMsg(
        "Veuillez accepter l'activation immédiate du Pass Liste Magique avant de continuer."
      );
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);

    try {
      if (isDemo) {
        onDemoUnlock?.(pendingCustomization);
        onClose();
        return;
      }

      const res = await startListPassCheckout(
        listId,
        pendingCustomization ?? undefined
      );
      if (!res.ok || !res.checkoutUrl) {
        setErrorMsg(
          res.error ||
            "Impossible d'ouvrir la page de paiement Stripe pour le moment."
        );
        return;
      }

      window.location.assign(res.checkoutUrl);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-pass-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/45 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg animate-fade-up rounded-2xl border border-cream-dark bg-white p-6 shadow-2xl sm:p-7">
        <div className="flex items-start justify-between gap-3 border-b border-cream-dark pb-4">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-terracotta-soft px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-terracotta-ink">
              <Sparkles className="h-3 w-3" />
              Paiement unique • Sans abonnement
            </span>
            <h2
              id="upgrade-pass-modal-title"
              className="mt-2 font-serif text-2xl font-bold text-ink"
            >
              Pass Liste Magique — {formatEuro(LIST_PASS_PRICE_EUROS)} TTC
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Liste concernée : <strong className="text-ink">{listTitle}</strong>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-lg border border-cream-dark p-1.5 text-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {reasonMessage && (
          <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50/80 px-3.5 py-2.5 text-xs font-medium text-amber-950">
            {reasonMessage}
          </div>
        )}

        {hasPendingCustomization && pendingCustomization && (
          <div className="mt-3 rounded-xl border border-forest/25 bg-forest-soft/60 px-3.5 py-2.5 text-xs text-forest-ink">
            <strong>Personnalisation prête à être activée :</strong> thème «{" "}
            {resolveListTheme(pendingCustomization.themePreset).label} »
            {pendingCustomization.welcomeMessage ? " + mot d'accueil" : ""}
            {pendingCustomization.coverImageUrl ? " + bannière" : ""}. Elle
            sera appliquée automatiquement dès la confirmation du paiement.
          </div>
        )}

        <ul className="mt-5 space-y-2.5 text-sm text-ink">
          {PASS_FEATURES.map((feat) => (
            <li key={feat} className="flex items-start gap-2.5">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-forest" />
              <span>{feat}</span>
            </li>
          ))}
        </ul>

        <label className="mt-5 flex cursor-pointer items-start gap-2.5 rounded-xl border border-cream-dark bg-cream/60 p-3.5 text-xs leading-relaxed text-ink">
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
            <strong>Pass Liste Magique</strong> et reconnais renoncer
            expressément à mon droit de rétractation de 14 jours une fois les
            fonctionnalités IA débloquées (Art. L221-28 13° du Code de la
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

        <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-cream-dark px-4 py-2.5 text-xs font-semibold text-muted hover:text-ink"
          >
            Plus tard
          </button>
          <button
            type="button"
            disabled={submitting || !waivedWithdrawal}
            onClick={() => void handleCheckout()}
            className="inline-flex items-center gap-2 rounded-xl bg-forest px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-55"
          >
            <Lock className="h-4 w-4" />
            {submitting
              ? "Ouverture Stripe..."
              : isDemo
                ? `Simuler l'activation (${formatEuro(LIST_PASS_PRICE_EUROS)})`
                : `Débloquer maintenant — ${formatEuro(LIST_PASS_PRICE_EUROS)} TTC`}
          </button>
        </div>
      </div>
    </div>
  );
}
