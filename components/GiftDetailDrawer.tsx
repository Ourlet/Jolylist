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
  Sparkles,
  Tag,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { GiftAgentStepper } from "@/components/GiftAgentStepper";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import type { AgentLog } from "@/lib/mock-data";
import type { SupabaseGiftItem } from "@/lib/supabase";
import { cn, formatEuro } from "@/lib/utils";

interface GiftDetailDrawerProps {
  gift: SupabaseGiftItem;
  listTitle: string;
  isPremium: boolean;
  logs: AgentLog[];
  isBusy: boolean;
  onClose: () => void;
  onCompareOffers: (gift: SupabaseGiftItem) => Promise<void>;
  onReleaseReservation: (gift: SupabaseGiftItem) => Promise<void>;
  onMarkPurchased: (gift: SupabaseGiftItem) => Promise<void>;
  onOpenUpgradePass: (reason?: string) => void;
  onSaveImage: (giftId: string, newUrl: string) => Promise<boolean>;
  onDeleteGift: (gift: SupabaseGiftItem) => Promise<void>;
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

/**
 * Panneau latéral focalisé V2 permettant au parent de piloter un cadeau :
 * - Comparateur multi-marchands IA (avec cache 24h et détection d'économie)
 * - Suivi de la réservation proche (prénom + mot privé) et libération/confirmation
 * - Édition photo, suppression sécurisée et Journal IA (EU AI Act)
 */
export function GiftDetailDrawer({
  gift,
  listTitle,
  isPremium,
  logs,
  isBusy,
  onClose,
  onCompareOffers,
  onReleaseReservation,
  onMarkPurchased,
  onOpenUpgradePass,
  onSaveImage,
  onDeleteGift,
}: GiftDetailDrawerProps) {
  const [editingImage, setEditingImage] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState(gift.imageUrl);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const isReserved = gift.status === "reserved";
  const isPurchased = gift.status === "purchased";
  const isDeletionLocked = isPurchased;
  const offers = gift.comparedOffers ?? [];
  const bestPrice =
    typeof gift.bestPriceEuros === "number" && gift.bestPriceEuros > 0
      ? gift.bestPriceEuros
      : offers[0]?.priceEuros ?? null;
  const savingsEuros =
    bestPrice !== null && bestPrice < gift.price - 0.01
      ? Math.round((gift.price - bestPrice) * 100) / 100
      : 0;
  const checkedLabel = formatIsoShortFr(gift.offersUpdatedAt);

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
                fill
                className="object-cover"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-cream px-2.5 py-0.5 font-semibold text-ink">
                  {gift.source === "parent_url"
                    ? "Lien choisi par le parent"
                    : "Sélection IA"}
                </span>
                {isPurchased ? (
                  <span className="rounded-full bg-forest px-2.5 py-0.5 font-semibold text-white">
                    Offert ✓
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
                Marchand de référence :{" "}
                <strong className="text-ink">{gift.merchant}</strong> • Prix
                indicatif :{" "}
                <strong className="tabular-nums text-ink">
                  {formatEuro(gift.price)}
                </strong>
              </p>

              {savingsEuros > 0 && bestPrice !== null && (
                <p className="inline-flex items-center gap-1 rounded-full bg-forest-soft px-2.5 py-0.5 text-[11px] font-bold text-forest-ink">
                  <Tag className="h-3 w-3" />
                  Meilleur prix IA : {formatEuro(bestPrice)} (-
                  {formatEuro(savingsEuros)})
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {gift.externalUrl && (
                  <a
                    href={gift.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-terracotta hover:underline"
                  >
                    Voir le produit
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}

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
                    Offert (verrouillé)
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

          {/* Stepper 3 étapes */}
          <div className="overflow-hidden rounded-xl border border-cream-dark">
            <GiftAgentStepper gift={gift} logs={logs} />
          </div>

          {/* BLOC ÉTAT : Disponible -> Comparateur multi-marchands IA */}
          {gift.status === "available" && (
            <div className="rounded-xl border border-forest/30 bg-forest-soft/35 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-forest-ink">
                    Comparateur multi-marchands IA
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {checkedLabel
                      ? `Dernière vérification : ${checkedLabel}`
                      : "Lancez l'Agent IA pour trouver le meilleur prix chez les marchands français."}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onCompareOffers(gift)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-forest px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                >
                  {isBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  {offers.length > 0
                    ? "Actualiser les prix (IA)"
                    : "Comparer les prix (IA)"}
                </button>
              </div>

              {offers.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {offers.map((offer, idx) => (
                    <div
                      key={`${offer.merchant}-${idx}`}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2",
                        idx === 0
                          ? "border-forest/45 ring-1 ring-forest/15"
                          : "border-cream-dark"
                      )}
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-ink">
                          {offer.merchant}
                        </span>
                        {idx === 0 && offers.length > 1 && (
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
                        <span className="font-bold tabular-nums text-forest">
                          {formatEuro(offer.priceEuros)}
                        </span>
                        {offer.url && (
                          <a
                            href={offer.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-terracotta hover:underline"
                          >
                            Voir
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                !isPremium && (
                  <p className="mt-2.5 text-[11px] text-muted">
                    1 cadeau comparé offert en plan gratuit.{" "}
                    <button
                      type="button"
                      onClick={() => onOpenUpgradePass()}
                      className="font-semibold text-forest underline"
                    >
                      Passer au Pass Liste Magique ({formatEuro(6.9)})
                    </button>{" "}
                    pour comparer toute la liste et activer la veille 06h.
                  </p>
                )
              )}
            </div>
          )}

          {/* BLOC ÉTAT : Réservé ou Offert -> Détail réservation + Libérer / Confirmer */}
          {(isReserved || isPurchased) && (
            <div className="rounded-xl border border-forest/30 bg-forest-soft/50 p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-forest-ink">
                  <CheckCircle2 className="h-4 w-4 text-forest" />
                  {isPurchased
                    ? "Cadeau offert et confirmé ✓"
                    : "Réservé par un proche (bloqué anti-doublon)"}
                </span>
                {gift.reservation?.createdAtLabel && (
                  <span className="text-[11px] text-muted">
                    {gift.reservation.createdAtLabel}
                  </span>
                )}
              </div>

              {gift.reservation ? (
                <div className="mt-3 rounded-lg border border-cream-dark bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-ink">
                      {gift.reservation.guestName}
                    </span>
                    {gift.reservation.selectedMerchant && (
                      <span className="rounded-full bg-cream px-2 py-0.5 text-[11px] font-medium text-ink">
                        Marchand choisi : {gift.reservation.selectedMerchant}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-muted">
                    {gift.reservation.guestMessage
                      ? `« ${gift.reservation.guestMessage} »`
                      : "(Aucun mot joint)"}
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-muted">
                  Ce cadeau est marqué comme{" "}
                  {isPurchased ? "offert" : "réservé"}.
                </p>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                {isReserved && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void onMarkPurchased(gift)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-forest px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Marquer comme offert ✓
                  </button>
                )}

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onReleaseReservation(gift)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-terracotta/40 bg-white px-3.5 py-2 text-xs font-semibold text-terracotta-ink hover:bg-terracotta-soft disabled:opacity-60"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Libérer ce cadeau
                </button>
              </div>
            </div>
          )}

          {/* Message privé (rappel dédié si réservé) */}
          {gift.reservation && (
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
                Journal de l&apos;Agent IA ({logs.length})
              </p>
              <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2 py-0.5 text-[10px] font-semibold text-muted">
                <Sparkles className="h-2.5 w-2.5 text-terracotta" />
                Transparence EU AI Act
              </span>
            </div>

            {logs.length === 0 ? (
              <p className="mt-2 text-xs text-muted">
                Aucune vérification comparateur enregistrée pour ce cadeau pour
                le moment.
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
