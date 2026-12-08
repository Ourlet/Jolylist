"use client";

import { useEffect, useState } from "react";
import {
  Bot,
  Camera,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
  MessageSquare,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  Undo2,
  Wallet,
  X,
} from "lucide-react";
import { GiftAgentStepper } from "@/components/GiftAgentStepper";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import { trackEvent, type PassModalSource } from "@/lib/analytics";
import type { AgentLog } from "@/lib/mock-data";
import type { PaidPremiumTier } from "@/lib/payment-direct";
import type {
  SupabaseGiftItem,
  SupabaseParticipationItem,
} from "@/lib/supabase";
import { cn, formatEuro } from "@/lib/utils";

interface GiftDetailDrawerProps {
  gift: SupabaseGiftItem;
  listTitle: string;
  hasRadar: boolean;
  isDemo?: boolean;
  logs: AgentLog[];
  isBusy: boolean;
  onClose: () => void;
  onCompareOffers: (gift: SupabaseGiftItem) => Promise<void>;
  onUpdateParticipationStatus: (
    participation: SupabaseParticipationItem,
    status: "confirmed_by_parent" | "purchased" | "cancelled"
  ) => Promise<void>;
  onReleaseReservation: (gift: SupabaseGiftItem) => Promise<void>;
  onMarkPurchased: (gift: SupabaseGiftItem) => Promise<void>;
  onOpenUpgradePass: (
    reason?: string,
    preferredTier?: PaidPremiumTier,
    source?: PassModalSource
  ) => void;
  onSaveImage: (giftId: string, newUrl: string) => Promise<boolean>;
  onDeleteGift: (gift: SupabaseGiftItem) => Promise<void>;
}

function formatIsoDateFr(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatIsoShortFr(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function participationStatusBadge(status: SupabaseParticipationItem["status"]) {
  switch (status) {
    case "confirmed_by_parent":
      return {
        label: "Reçu sur mon compte ✓",
        cls: "bg-forest-soft text-forest-ink",
      };
    case "purchased":
      return {
        label: "Acheté ✓",
        cls: "bg-forest text-white",
      };
    case "cancelled":
      return {
        label: "Annulé",
        cls: "bg-cream-dark text-muted",
      };
    default:
      return {
        label: "Promis (en attente)",
        cls: "bg-amber-100 text-amber-900",
      };
  }
}

/**
 * Panneau latéral focalisé permettant au parent de piloter un cadeau :
 * - Jauge & participations directes (`gift_participations` : Marquer reçu / Acheté / Annuler)
 * - Bloc "Commander au meilleur prix" (affilié via `/api/out?role=parent`) + Radar Prix IA
 * - Édition photo, suppression sécurisée et Journal IA (EU AI Act).
 */
export function GiftDetailDrawer({
  gift,
  listTitle,
  hasRadar,
  isDemo = false,
  logs,
  isBusy,
  onClose,
  onCompareOffers,
  onUpdateParticipationStatus,
  onReleaseReservation,
  onMarkPurchased,
  onOpenUpgradePass,
  onSaveImage,
  onDeleteGift,
}: GiftDetailDrawerProps) {
  const [editingImage, setEditingImage] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState(gift.imageUrl);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const isReserved = gift.status === "reserved";
  const isPurchased = gift.status === "purchased";
  const isFunded = gift.status === "funded";
  const isFunding = gift.status === "funding";
  const isDeletionLocked = isPurchased || isFunded || isFunding;
  const offers = gift.comparedOffers ?? [];
  const visibleOffers = hasRadar ? offers : offers.slice(0, 1);

  const verifiedInStockOffers = offers.filter(
    (o) => o.priceVerified === true && o.inStock !== false && o.priceEuros > 0
  );
  const bestPrice = verifiedInStockOffers[0]?.priceEuros ?? null;
  const savingsEuros =
    bestPrice !== null && bestPrice < gift.price - 0.01
      ? Math.round((gift.price - bestPrice) * 100) / 100
      : 0;
  const checkedLabel = formatIsoShortFr(gift.offersUpdatedAt);
  const checkedDateLabel = formatIsoDateFr(gift.offersUpdatedAt);

  const fundingPct =
    gift.price > 0
      ? Math.min(100, Math.round((gift.fundedEuros / gift.price) * 100))
      : 0;

  const activeParticipations = gift.participations.filter(
    (p) => p.status !== "cancelled"
  );
  const hasFullReservation =
    (isReserved || isPurchased) &&
    (activeParticipations.some((p) => p.participationType === "full_reservation") ||
      (activeParticipations.length === 0 && Boolean(gift.reservation)) ||
      (!isFunding && !isFunded));

  const buildParentOutUrl = (offerIndex?: number) => {
    const params = new URLSearchParams({ giftId: gift.id, role: "parent" });
    if (typeof offerIndex === "number") {
      params.set("offerIndex", String(offerIndex));
    }
    return `/api/out?${params.toString()}`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gift-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-cream-dark px-5 py-4">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-bold uppercase tracking-wider text-terracotta">
              {listTitle}
            </p>
            <h2
              id="gift-drawer-title"
              className="mt-0.5 font-serif text-xl font-bold leading-snug text-ink"
            >
              {gift.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le panneau cadeau"
            className="shrink-0 rounded-lg border border-cream-dark p-1.5 text-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* En-tête produit + statut */}
          <div className="flex gap-4">
            <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-cream-dark bg-cream">
              <SafeGiftImage
                src={gift.imageUrl}
                alt={gift.title}
                category={gift.category}
                fill
                className="object-cover"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-cream px-2.5 py-0.5 font-semibold text-ink">
                  {gift.source === "parent_url"
                    ? "Lien parent"
                    : "Idée suggérée"}
                </span>
                {isPurchased ? (
                  <span className="rounded-full bg-forest px-2.5 py-0.5 font-semibold text-white">
                    Offert ✓
                  </span>
                ) : isFunded ? (
                  <span className="rounded-full bg-forest px-2.5 py-0.5 font-semibold text-white">
                    Offert à 100 % ✓
                  </span>
                ) : isFunding ? (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-900">
                    En cours ({fundingPct} %)
                  </span>
                ) : isReserved ? (
                  <span className="rounded-full bg-terracotta px-2.5 py-0.5 font-semibold text-white">
                    Réservé par un proche
                  </span>
                ) : (
                  <span className="rounded-full bg-forest-soft px-2.5 py-0.5 font-semibold text-forest-ink">
                    Disponible
                  </span>
                )}
              </div>

              <p className="text-muted">
                Boutique :{" "}
                <strong className="text-ink">{gift.merchant}</strong> • Prix :{" "}
                <strong className="tabular-nums text-ink">
                  {formatEuro(gift.price)}
                </strong>
              </p>

              {savingsEuros > 0 && bestPrice !== null && (
                <p className="inline-flex items-center gap-1 rounded-full bg-forest-soft px-2.5 py-0.5 text-[11px] font-bold text-forest-ink">
                  <Tag className="h-3 w-3" />
                  Meilleur prix : {formatEuro(bestPrice)} (-
                  {formatEuro(savingsEuros)})
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setImageUrlInput(gift.imageUrl);
                    setEditingImage((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-forest hover:underline"
                >
                  <Camera className="h-3 w-3" />
                  Modifier photo
                </button>

                {isDeletionLocked ? (
                  <span className="inline-flex items-center gap-1 text-muted">
                    <Lock className="h-3 w-3" />
                    Verrouillé
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void onDeleteGift(gift)}
                    className="inline-flex items-center gap-1 font-semibold text-muted hover:text-terracotta disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    Supprimer
                  </button>
                )}
              </div>
            </div>
          </div>

          {editingImage && (
            <div className="rounded-xl border border-cream-dark bg-cream/60 p-3 text-xs">
              <p className="mb-1.5 font-semibold text-ink">
                URL photo personnalisée (https://... ou /images/...)
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={imageUrlInput}
                  onChange={(e) => setImageUrlInput(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-cream-dark bg-white px-3 py-1.5 text-xs outline-none focus:border-forest"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={async () => {
                    const ok = await onSaveImage(gift.id, imageUrlInput);
                    if (ok) setEditingImage(false);
                  }}
                  className="rounded-lg bg-forest px-3 py-1.5 font-semibold text-white hover:opacity-95 disabled:opacity-50"
                >
                  Valider
                </button>
              </div>
            </div>
          )}

          {/* Jauge de financement direct (uniquement si participation partielle) */}
          {!hasFullReservation &&
            (gift.fundedEuros > 0 || isFunding || isFunded) && (
              <div className="rounded-xl border border-cream-dark bg-cream/55 p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-ink">
                    <Wallet className="h-3.5 w-3.5 text-forest" />
                    Participations de tes proches
                  </span>
                  <span className="font-bold tabular-nums text-forest">
                    {formatEuro(gift.fundedEuros)} / {formatEuro(gift.price)} (
                    {fundingPct} %)
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-cream-dark">
                  <div
                    className="h-full rounded-full bg-forest transition-all duration-progress-fill ease-progress-fill"
                    style={{ width: `${fundingPct}%` }}
                  />
                </div>
              </div>
            )}

          {/* Stepper 3 étapes */}
          <div className="overflow-hidden rounded-xl border border-cream-dark">
            <GiftAgentStepper gift={gift} logs={logs} />
          </div>

          {/* BLOC D'ACHAT AFFILIÉ PARENT + RADAR PRIX IA */}
          {hasFullReservation ? (
            (gift.externalUrl || offers.length > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cream-dark bg-cream/45 px-4 py-3 text-xs">
                <span className="text-muted">
                  Cadeau pris en charge directement par le proche.
                </span>
                <a
                  href={buildParentOutUrl(offers.length > 0 ? 0 : undefined)}
                  target="_blank"
                  rel="sponsored noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-forest hover:underline"
                >
                  <span>Voir la fiche produit</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            )
          ) : (
            <div
              className={cn(
                "rounded-xl border p-4 text-xs",
                isFunded
                  ? "border-forest bg-forest-soft/60 ring-1 ring-forest/20"
                  : "border-forest/30 bg-forest-soft/30"
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="inline-flex items-center gap-1.5 font-bold text-forest-ink">
                    <ShoppingBag className="h-4 w-4 text-forest" />
                    Commander au meilleur prix
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {isFunded
                      ? "Cadeau complet ! Tu peux maintenant le commander dans la boutique de ton choix."
                      : checkedLabel
                        ? `Dernière vérification Radar : ${checkedLabel}`
                        : "Compare les boutiques en ligne ou commande directement."}
                  </p>
                </div>

                {hasRadar ? (
                  <button
                    type="button"
                    disabled={isBusy || isPurchased}
                    onClick={() => void onCompareOffers(gift)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-forest px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Actualiser les prix
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenUpgradePass(
                        "Débloque le comparateur de boutiques et les alertes baisse de prix chaque matin avec le Radar Prix (4,90 €).",
                        "radar_pack",
                        "radar_paywall"
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-terracotta/40 bg-white px-3 py-1.5 text-[11px] font-bold text-terracotta-ink hover:bg-terracotta-soft"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Débloquer Radar Prix (4,90 €)
                  </button>
                )}
              </div>

              {visibleOffers.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {visibleOffers.map((offer, idx) => {
                    const isOfferVerified = offer.priceVerified === true;
                    const offerVerifiedDate = formatIsoDateFr(
                      offer.verifiedAt ?? gift.offersUpdatedAt
                    );
                    const isCheapestVerified =
                      isOfferVerified &&
                      offer.inStock !== false &&
                      verifiedInStockOffers.length > 1 &&
                      bestPrice !== null &&
                      Math.abs(offer.priceEuros - bestPrice) < 0.01;
                    return (
                      <div
                        key={`${offer.merchant}-${idx}`}
                        className={cn(
                          "flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2.5",
                          isCheapestVerified
                            ? "border-forest/45 ring-1 ring-forest/15"
                            : "border-cream-dark"
                        )}
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-ink">
                            {offer.merchant}
                          </span>
                          {isCheapestVerified && (
                            <span className="ml-2 rounded-full bg-forest-soft px-2 py-0.5 text-[10px] font-bold text-forest-ink">
                              Meilleur prix
                            </span>
                          )}
                          {offer.inStock === false && (
                            <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                              Stock incertain
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          {isOfferVerified ? (
                            <span className="font-bold tabular-nums text-forest">
                              {formatEuro(offer.priceEuros)}
                              {offerVerifiedDate && (
                                <span className="ml-1.5 text-[10px] font-normal text-muted">
                                  (vérifié le {offerVerifiedDate})
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-muted">
                              Voir le prix sur {offer.merchant}
                            </span>
                          )}
                          <a
                            href={buildParentOutUrl(idx)}
                            target="_blank"
                            rel="sponsored noopener noreferrer"
                            onClick={() =>
                              trackEvent("merchant_click", {
                                merchant: offer.merchant,
                                is_best_price: isCheapestVerified,
                                context: "parent",
                                is_demo: isDemo,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md bg-terracotta px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-95"
                          >
                            Commander
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                  <p className="text-[11px] text-muted">
                    {checkedDateLabel
                      ? `Prix constaté le ${checkedDateLabel} — vérifie le prix final sur la boutique.`
                      : "Vérifie le prix final sur la boutique."}
                  </p>
                  {!hasRadar && offers.length > 1 && (
                    <p className="text-[11px] text-muted">
                      +{offers.length - 1} autre(s) offre(s) comparée(s)
                      masquée(s) sans le{" "}
                      <button
                        type="button"
                        onClick={() =>
                          onOpenUpgradePass(
                            undefined,
                            "radar_pack",
                            "radar_paywall"
                          )
                        }
                        className="font-semibold text-forest underline"
                      >
                        Radar Prix (4,90 €)
                      </button>
                      .
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cream-dark bg-white px-3 py-2.5">
                  <div>
                    <span className="font-bold text-ink">{gift.merchant}</span>
                    <span className="ml-2 text-muted">
                      {formatEuro(gift.price)}
                    </span>
                  </div>
                  {gift.externalUrl ? (
                    <a
                      href={buildParentOutUrl()}
                      target="_blank"
                      rel="sponsored noopener noreferrer"
                      onClick={() =>
                        trackEvent("merchant_click", {
                          merchant: gift.merchant,
                          is_best_price: false,
                          context: "parent",
                          is_demo: isDemo,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md bg-forest px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-95"
                    >
                      Commander chez {gift.merchant}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <span className="text-[11px] text-muted">
                      Ajoute un lien produit pour commander en 1 clic
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* LISTE DES PARTICIPATIONS DIRECTES (`gift_participations`) */}
          <div className="rounded-xl border border-cream-dark p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold uppercase tracking-wider text-ink">
                Participations &amp; Réservations ({activeParticipations.length})
              </p>
              <span className="text-[11px] text-muted">
                {hasFullReservation
                  ? "Cadeau acheté directement par le proche"
                  : "Reçu directement chez toi"}
              </span>
            </div>

            {activeParticipations.length > 0 ? (
              <div className="mt-3 space-y-2.5">
                {activeParticipations.map((p) => {
                  const badge = participationStatusBadge(p.status);
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-cream-dark bg-cream/35 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-ink">
                            {p.guestName}
                          </span>
                          <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-forest-ink ring-1 ring-cream-dark">
                            {p.paymentReference}
                          </span>
                        </div>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-bold",
                            badge.cls
                          )}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <p className="mt-1 text-[11px] text-muted">
                        {p.participationType === "full_reservation"
                          ? "Réservation complète"
                          : `Promesse partielle : ${formatEuro(p.amountEuros)}`}{" "}
                        • {p.createdAtLabel}
                      </p>

                      {p.guestMessage && (
                        <p className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[11px] text-ink">
                          « {p.guestMessage} »
                        </p>
                      )}

                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {p.status === "pledged" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void onUpdateParticipationStatus(
                                p,
                                "confirmed_by_parent"
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-forest px-2.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-95 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Marquer reçu
                          </button>
                        )}
                        {p.status !== "purchased" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void onUpdateParticipationStatus(p, "purchased")
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-forest/35 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-forest-ink hover:bg-forest-soft disabled:opacity-50"
                          >
                            <ShoppingBag className="h-3 w-3" />
                            Marquer acheté
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void onUpdateParticipationStatus(p, "cancelled")
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-terracotta/35 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-terracotta-ink hover:bg-terracotta-soft disabled:opacity-50"
                        >
                          <Undo2 className="h-3 w-3" />
                          Annuler
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (isReserved || isPurchased) && gift.reservation ? (
              /* Fallback rétrocompatible sur gift_reservations */
              <div className="mt-3 rounded-xl border border-forest/25 bg-forest-soft/45 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink">
                    {gift.reservation.guestName}
                  </span>
                  <span className="text-[11px] text-muted">
                    {gift.reservation.createdAtLabel}
                  </span>
                </div>
                {gift.reservation.guestMessage && (
                  <p className="mt-1.5 text-ink">
                    « {gift.reservation.guestMessage} »
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {isReserved && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onMarkPurchased(gift)}
                      className="inline-flex items-center gap-1 rounded-lg bg-forest px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-95 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Marquer comme offert ✓
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void onReleaseReservation(gift)}
                    className="inline-flex items-center gap-1 rounded-lg border border-terracotta/40 bg-white px-3 py-1.5 text-[11px] font-semibold text-terracotta-ink hover:bg-terracotta-soft disabled:opacity-60"
                  >
                    <Undo2 className="h-3 w-3" />
                    Libérer ce cadeau
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-muted">
                Aucune participation ou réservation pour le moment.
              </p>
            )}
          </div>

          {/* Rappel mot privé (réservation legacy sans participations) */}
          {activeParticipations.length === 0 && gift.reservation && (
            <div className="rounded-xl border border-cream-dark p-4">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink">
                <MessageSquare className="h-3.5 w-3.5 text-forest" />
                Mot du proche
              </p>
              <p className="mt-2 text-xs text-muted">
                <strong className="text-ink">
                  {gift.reservation.guestName}
                </strong>{" "}
                :{" "}
                {gift.reservation.guestMessage
                  ? `« ${gift.reservation.guestMessage} »`
                  : "Aucun message privé joint."}
              </p>
            </div>
          )}

          {/* Journal IA (Transparence EU AI Act) */}
          <div className="rounded-xl border border-cream-dark p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink">
                <Bot className="h-3.5 w-3.5 text-forest" />
                Historique des prix vérifiés ({logs.length})
              </p>
              <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2 py-0.5 text-[10px] font-semibold text-muted">
                <Sparkles className="h-2.5 w-2.5 text-terracotta" />
                Suivi transparent
              </span>
            </div>

            {logs.length === 0 ? (
              <p className="mt-2 text-xs text-muted">
                Aucune vérification de prix enregistrée pour ce cadeau pour le
                moment.
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-lg border border-cream-dark bg-cream/40 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{log.title}</span>
                      <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-forest-ink">
                        {log.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">
                      {log.detail}
                    </p>
                    <p className="mt-1 text-[10px] text-muted">
                      {log.timestamp}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
