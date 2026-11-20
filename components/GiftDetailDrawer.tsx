"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Bot,
  Camera,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { GiftAgentStepper } from "@/components/GiftAgentStepper";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import {
  CUSTOM_GIFT_CARD_BRAND_OPTION,
  DIGITAL_GIFT_CARD_BRANDS,
  isDigitalGiftCardOrder,
  isGiftDeletionLocked,
  type ComparedOffer,
} from "@/lib/concierge";
import type { AgentLog } from "@/lib/mock-data";
import { calculateConciergeFeeEuros } from "@/lib/pricing";
import type {
  SupabaseContributionItem,
  SupabaseGiftItem,
} from "@/lib/supabase";
import { cn, formatEuro } from "@/lib/utils";

interface GiftDetailDrawerProps {
  gift: SupabaseGiftItem;
  listTitle: string;
  logs: AgentLog[];
  contributions: SupabaseContributionItem[];
  reallocateTargets: SupabaseGiftItem[];
  isBusy: boolean;
  onClose: () => void;
  onCompareOffers: (gift: SupabaseGiftItem) => Promise<void>;
  onApproveOffer: (
    gift: SupabaseGiftItem,
    offer: ComparedOffer
  ) => Promise<void>;
  onStartOfferSurchargeCheckout: (
    gift: SupabaseGiftItem,
    offer: ComparedOffer
  ) => Promise<void>;
  onStartGiftCompletionCheckout: (gift: SupabaseGiftItem) => Promise<void>;
  onReallocateFunds: (
    sourceGift: SupabaseGiftItem,
    targetGiftId: string
  ) => Promise<void>;
  onConvertToGiftCard: (
    gift: SupabaseGiftItem,
    brand: string
  ) => Promise<void>;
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
 * Panneau latéral focalisé permettant au parent de piloter un cadeau
 * (complément Stripe Lot 1, choix marchand & surcoût, réaffectation, carte-cadeau, photo,
 * messages privés et Journal IA détaillé) sans déformer la grille.
 */
export function GiftDetailDrawer({
  gift,
  listTitle,
  logs,
  contributions,
  reallocateTargets,
  isBusy,
  onClose,
  onCompareOffers,
  onApproveOffer,
  onStartOfferSurchargeCheckout,
  onStartGiftCompletionCheckout,
  onReallocateFunds,
  onConvertToGiftCard,
  onSaveImage,
  onDeleteGift,
}: GiftDetailDrawerProps) {
  const [editingImage, setEditingImage] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState(gift.imageUrl);
  const [showReallocate, setShowReallocate] = useState(false);
  const [reallocateTargetId, setReallocateTargetId] = useState(
    reallocateTargets[0]?.id ?? ""
  );
  const [showGiftCard, setShowGiftCard] = useState(false);
  const [giftCardBrand, setGiftCardBrand] = useState<string>(
    DIGITAL_GIFT_CARD_BRANDS[0]
  );
  const [customGiftCardBrand, setCustomGiftCardBrand] = useState("");
  const [selectedOfferKey, setSelectedOfferKey] = useState("");

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const gRemaining = Math.max(
    0,
    Math.round((gift.price - gift.fundedAmount) * 100) / 100
  );
  const gPct =
    gift.price > 0
      ? Math.min(100, Math.round((gift.fundedAmount / gift.price) * 100))
      : 0;
  const isFunded = gRemaining <= 0.01;
  const isPurchased = gift.status === "purchased";
  const isDeletionLocked = isGiftDeletionLocked(gift);

  const rawOrder = gift.conciergeOrder ?? null;
  const order =
    rawOrder && rawOrder.workflowStatus !== "cancelled" ? rawOrder : null;
  const wf = order?.workflowStatus ?? null;
  const isDigitalCard = isDigitalGiftCardOrder(order?.proposal);
  const offers = order?.proposal?.offers ?? [];
  const activeOffer: ComparedOffer | null =
    offers.find((o) => o.merchant.toLowerCase() === selectedOfferKey) ??
    offers.find((o) => o.isRecommended) ??
    offers[0] ??
    null;

  const resolvedGiftCardBrand =
    giftCardBrand === CUSTOM_GIFT_CARD_BRAND_OPTION
      ? customGiftCardBrand.trim()
      : giftCardBrand;
  const isGiftCardBrandValid =
    giftCardBrand !== CUSTOM_GIFT_CARD_BRAND_OPTION ||
    customGiftCardBrand.trim().length >= 2;

  const selectedTarget =
    reallocateTargets.find((t) => t.id === reallocateTargetId) ??
    reallocateTargets[0];
  const previewTransfer = selectedTarget
    ? Math.round(
        Math.min(
          gift.fundedAmount,
          Math.max(0, selectedTarget.price - selectedTarget.fundedAmount)
        ) * 100
      ) / 100
    : 0;

  const checkedAtLabel = formatIsoShortFr(order?.proposal?.checkedAt);
  const approvedAtLabel = formatIsoShortFr(order?.approvedAt);
  const orderedAtLabel = formatIsoShortFr(order?.orderedAt);

  function renderGiftCardPanel(introText: string, compactSpacing = false) {
    return (
      <div
        className={cn(
          "space-y-2.5 rounded-lg border border-forest/30 bg-cream p-3 text-xs",
          compactSpacing && "mt-2"
        )}
      >
        <p className="text-[11px] leading-relaxed text-muted">{introText}</p>
        <p className="text-[11px] leading-relaxed text-ink/85">
          <strong>Traitement manuel par la conciergerie :</strong> si
          l&apos;enseigne n&apos;émet que des paliers fixes (ex. 20 €, 50 €), la{" "}
          <em>carte multi-enseignes</em> permet le montant exact ; sinon le
          reliquat éventuel est automatiquement conservé en bonus sur votre
          liste.
        </p>
        <div>
          <label
            htmlFor={`drawer-giftcard-${gift.id}`}
            className="mb-1 block text-[11px] font-semibold text-ink"
          >
            Choisir l&apos;enseigne ou formule :
          </label>
          <select
            id={`drawer-giftcard-${gift.id}`}
            value={giftCardBrand}
            onChange={(e) => setGiftCardBrand(e.target.value)}
            className="w-full rounded-sm border border-cream-dark bg-white px-2.5 py-1.5 text-xs text-ink outline-none focus:border-forest"
          >
            {DIGITAL_GIFT_CARD_BRANDS.map((brand) => (
              <option key={brand} value={brand}>
                {brand}
              </option>
            ))}
          </select>
        </div>
        {giftCardBrand === CUSTOM_GIFT_CARD_BRAND_OPTION && (
          <div>
            <label
              htmlFor={`drawer-giftcard-custom-${gift.id}`}
              className="mb-1 block text-[11px] font-semibold text-ink"
            >
              Nom de l&apos;enseigne souhaitée :
            </label>
            <input
              id={`drawer-giftcard-custom-${gift.id}`}
              type="text"
              maxLength={75}
              value={customGiftCardBrand}
              onChange={(e) => setCustomGiftCardBrand(e.target.value)}
              placeholder="Ex : Oxybul, King Jouet, Boulanger..."
              className="w-full rounded-sm border border-cream-dark bg-white px-2.5 py-1.5 text-xs text-ink outline-none focus:border-forest"
            />
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setShowGiftCard(false)}
            className="rounded-sm border border-cream-dark bg-white px-2.5 py-1 text-[11px] text-muted"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={
              isBusy || gift.fundedAmount < 1 || !isGiftCardBrandValid
            }
            onClick={async () => {
              if (!isGiftCardBrandValid) return;
              await onConvertToGiftCard(gift, resolvedGiftCardBrand);
              setShowGiftCard(false);
            }}
            className="rounded-sm bg-forest px-3 py-1 text-[11px] font-semibold text-white hover:opacity-95 disabled:opacity-60"
          >
            Confirmer la carte-cadeau ({formatEuro(gift.fundedAmount)})
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Détails du cadeau ${gift.title}`}
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-cream-dark bg-cream shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Barre supérieure sticky */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-cream-dark bg-white px-5 py-4">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-bold uppercase tracking-wider text-terracotta">
              {listTitle}
            </p>
            <h3 className="truncate font-serif text-lg font-bold text-ink">
              {gift.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le panneau"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cream-dark bg-cream text-ink transition-colors hover:border-forest hover:bg-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* En-tête produit & actions rapides */}
          <div className="overflow-hidden rounded-2xl border border-cream-dark bg-white">
            <div className="flex flex-col gap-4 p-4 sm:flex-row">
              <div className="relative h-28 w-full shrink-0 overflow-hidden rounded-xl bg-cream sm:w-28">
                <SafeGiftImage
                  src={gift.imageUrl}
                  alt={gift.title}
                  fill
                  className="object-cover"
                />
              </div>

              <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-terracotta">
                      {gift.category || gift.merchant}
                    </span>
                    {isPurchased || wf === "ordered" ? (
                      <span className="rounded-full bg-forest px-2 py-0.5 text-[10px] font-bold text-white">
                        Commandé ✓
                      </span>
                    ) : wf === "parent_approved" ? (
                      <span className="rounded-full bg-forest-soft px-2 py-0.5 text-[10px] font-bold text-forest-ink">
                        Validé • Commande en cours
                      </span>
                    ) : isFunded ? (
                      <span className="rounded-full bg-forest-soft px-2 py-0.5 text-[10px] font-bold text-forest-ink">
                        100 % financé
                      </span>
                    ) : (
                      <span className="rounded-full border border-cream-dark bg-cream px-2 py-0.5 text-[10px] font-semibold text-ink">
                        Reste {formatEuro(gRemaining)}
                      </span>
                    )}
                  </div>

                  <p className="mt-1 text-sm text-muted">
                    Marchand :{" "}
                    <strong className="text-ink">{gift.merchant}</strong> •
                    Objectif :{" "}
                    <strong className="tabular-nums text-forest">
                      {formatEuro(gift.price)}
                    </strong>
                    {gift.shippingIncluded && gift.shippingIncluded > 0 ? (
                      <span className="ml-1 text-[11px]">
                        (port inclus +{formatEuro(gift.shippingIncluded)})
                      </span>
                    ) : null}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {gift.externalUrl && (
                    <a
                      href={gift.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-sm border border-cream-dark bg-cream px-2.5 py-1 text-[11px] font-semibold text-terracotta hover:underline"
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
                    className="inline-flex items-center gap-1 rounded-sm border border-cream-dark bg-white px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-forest"
                  >
                    <Camera className="h-3 w-3" />
                    Modifier photo
                  </button>
                  {!isDeletionLocked && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onDeleteGift(gift)}
                      className="inline-flex items-center gap-1 rounded-sm border border-cream-dark bg-white px-2.5 py-1 text-[11px] font-semibold text-muted hover:border-terracotta hover:text-terracotta disabled:opacity-60"
                    >
                      <Trash2 className="h-3 w-3" />
                      Supprimer
                    </button>
                  )}
                </div>
              </div>
            </div>

            {editingImage && (
              <div className="border-t border-cream-dark bg-cream/60 p-3">
                <label className="mb-1 block text-[11px] font-semibold text-ink">
                  URL de l&apos;image (https://... ou chemin /images/...)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={imageUrlInput}
                    onChange={(e) => setImageUrlInput(e.target.value)}
                    placeholder="https://... ou /images/hero-gift-box.svg"
                    className="min-w-[180px] flex-1 rounded-sm border border-cream-dark bg-white px-2.5 py-1.5 text-xs outline-none focus:border-forest"
                  />
                  <button
                    type="button"
                    onClick={() => setEditingImage(false)}
                    className="rounded-sm border border-cream-dark bg-white px-2.5 py-1 text-xs text-muted"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      const saved = await onSaveImage(gift.id, imageUrlInput);
                      if (saved) setEditingImage(false);
                    }}
                    className="rounded-sm bg-forest px-3 py-1 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    Enregistrer
                  </button>
                </div>
              </div>
            )}

            {/* Barre de progression */}
            <div className="border-t border-cream-dark px-4 py-3">
              <div className="mb-1 flex items-baseline justify-between text-xs">
                <span className="font-semibold tabular-nums text-ink">
                  {formatEuro(gift.fundedAmount)} / {formatEuro(gift.price)} (
                  {gPct} %)
                </span>
                <span className="font-medium text-muted">
                  {isFunded
                    ? "Financé à 100 %"
                    : `Reste ${formatEuro(gRemaining)}`}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-cream-dark">
                <div
                  className="h-full rounded-full bg-forest transition-all duration-progress-fill ease-progress-fill"
                  style={{ width: `${gPct}%` }}
                />
              </div>
            </div>

            <GiftAgentStepper gift={gift} logs={logs} />
          </div>

          {/* Zone d'action principale */}
          <div className="rounded-2xl border border-cream-dark bg-white p-4 space-y-4">
            {/* CAS 1 : NON FINANCÉ -> COMPLÉTER VIA STRIPE + RÉAFFECTER / VIRER */}
            {!isPurchased && !isFunded && (
              <>
                {(() => {
                  const chargeEuros = Math.max(1, gRemaining);
                  const feeEuros = calculateConciergeFeeEuros(chargeEuros);
                  const totalEuros =
                    Math.round((chargeEuros + feeEuros) * 100) / 100;
                  return (
                    <div className="space-y-2.5 rounded-xl border border-forest/30 bg-cream/70 p-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2 font-semibold text-ink">
                        <span className="inline-flex items-center gap-1.5 text-sm">
                          <ShieldCheck className="h-4 w-4 text-forest" />
                          Compléter ce cadeau par carte bancaire (Stripe)
                        </span>
                        <span className="tabular-nums text-forest-ink">
                          5 % + 0,50 € (max 9 €)
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-muted">
                        Ces frais permettent de faire gagner du temps aux
                        parents tout en assurant un cadeau de qualité,
                        personnalisé et au prix juste (paiement sécurisé, veille
                        prix et livraison gérée).
                      </p>
                      {gRemaining < 1 && (
                        <p className="text-[11px] font-medium text-terracotta-ink">
                          Minimum Stripe de 1,00 € appliqué : le reliquat de{" "}
                          {formatEuro(1 - gRemaining)} est conservé en bonus sur
                          votre liste.
                        </p>
                      )}
                      <div className="space-y-1 border-t border-cream-dark pt-2 text-[11px] tabular-nums">
                        <div className="flex justify-between text-muted">
                          <span>Complément cadeau</span>
                          <span className="font-medium text-ink">
                            {formatEuro(chargeEuros)}
                          </span>
                        </div>
                        <div className="flex justify-between text-muted">
                          <span>Frais de conciergerie CadeauBot</span>
                          <span className="font-medium text-ink">
                            {formatEuro(feeEuros)}
                          </span>
                        </div>
                        <div className="flex justify-between border-t border-cream-dark pt-1 text-xs font-bold text-ink">
                          <span>Total réglé via Stripe</span>
                          <span>{formatEuro(totalEuros)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onStartGiftCompletionCheckout(gift)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm bg-terracotta px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Lock className="h-3.5 w-3.5" />
                        )}
                        Payer {formatEuro(totalEuros)} via Stripe
                      </button>
                    </div>
                  );
                })()}

                {gift.fundedAmount > 0 && (
                  <div className="space-y-2 border-t border-cream-dark pt-3">
                    <p className="text-xs font-semibold text-ink">
                      Autres options pour la somme déjà collectée (
                      {formatEuro(gift.fundedAmount)}) :
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {reallocateTargets.length > 0 && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            if (!showReallocate) {
                              setReallocateTargetId(
                                reallocateTargets[0]?.id ?? ""
                              );
                            }
                            setShowGiftCard(false);
                            setShowReallocate((prev) => !prev);
                          }}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60",
                            showReallocate
                              ? "border-terracotta bg-terracotta text-white"
                              : "border-terracotta/35 bg-terracotta-soft/70 text-terracotta-ink hover:bg-terracotta hover:text-white"
                          )}
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                          Réaffecter vers un autre cadeau
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy || gift.fundedAmount < 1}
                        onClick={() => {
                          setShowReallocate(false);
                          setShowGiftCard((prev) => !prev);
                        }}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60",
                          showGiftCard
                            ? "border-forest bg-forest text-white"
                            : "border-outline-variant bg-cream text-ink hover:border-forest hover:text-forest"
                        )}
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        Convertir en carte-cadeau digitale
                      </button>
                    </div>

                    {showReallocate && reallocateTargets.length > 0 && (
                      <div className="space-y-2 rounded-lg border border-terracotta/30 bg-cream p-3 text-xs">
                        <label
                          htmlFor={`drawer-reallocate-${gift.id}`}
                          className="block text-[11px] font-semibold text-ink"
                        >
                          Transférer {formatEuro(gift.fundedAmount)} vers :
                        </label>
                        <select
                          id={`drawer-reallocate-${gift.id}`}
                          value={selectedTarget?.id ?? ""}
                          onChange={(e) =>
                            setReallocateTargetId(e.target.value)
                          }
                          className="w-full rounded-sm border border-cream-dark bg-white px-2.5 py-1.5 text-xs text-ink outline-none focus:border-forest"
                        >
                          {reallocateTargets.map((target) => {
                            const needed = Math.max(
                              0,
                              target.price - target.fundedAmount
                            );
                            const transferAmt = Math.min(
                              gift.fundedAmount,
                              needed
                            );
                            const resultingPct = Math.min(
                              100,
                              Math.round(
                                ((target.fundedAmount + transferAmt) /
                                  Math.max(1, target.price)) *
                                  100
                              )
                            );
                            return (
                              <option key={target.id} value={target.id}>
                                {target.title} (manque {formatEuro(needed)} →{" "}
                                {resultingPct} %)
                              </option>
                            );
                          })}
                        </select>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowReallocate(false)}
                            className="rounded-sm border border-cream-dark bg-white px-2.5 py-1 text-[11px] text-muted"
                          >
                            Annuler
                          </button>
                          <button
                            type="button"
                            disabled={
                              isBusy || previewTransfer <= 0 || !selectedTarget
                            }
                            onClick={async () => {
                              if (!selectedTarget) return;
                              await onReallocateFunds(gift, selectedTarget.id);
                              setShowReallocate(false);
                            }}
                            className="rounded-sm bg-terracotta px-3 py-1 text-[11px] font-semibold text-white hover:opacity-95 disabled:opacity-60"
                          >
                            Transférer {formatEuro(previewTransfer)}
                          </button>
                        </div>
                      </div>
                    )}

                    {showGiftCard &&
                      renderGiftCardPanel(
                        `Convertissez le solde collecté (${formatEuro(
                          gift.fundedAmount
                        )}) en carte-cadeau digitale envoyée par e-mail par notre conciergerie, sans frais bancaires ni virement.`
                      )}
                  </div>
                )}
              </>
            )}

            {/* CAS 2 : COMMANDÉ */}
            {(isPurchased || wf === "ordered") && (
              <div className="space-y-2 rounded-xl border border-forest/30 bg-forest-soft/35 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-forest-ink">
                    <CheckCircle2 className="h-4 w-4 text-forest" />
                    {isDigitalCard
                      ? `E-carte émise (${order?.orderMerchant || gift.merchant}) ✓`
                      : `Commandé chez ${order?.orderMerchant || gift.merchant} ✓`}
                  </span>
                  {order?.orderActualCostEuros != null && (
                    <span className="font-bold tabular-nums text-ink">
                      {formatEuro(order.orderActualCostEuros)}{" "}
                      {isDigitalCard ? "émis" : "livrés"}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                  <span>
                    {order?.orderReference
                      ? `Réf. ${order.orderReference}`
                      : "Commande enregistrée"}
                  </span>
                  <div className="flex items-center gap-2">
                    {(order?.savingsTransferredEuros ?? 0) > 0 && (
                      <span className="rounded-full bg-white px-2 py-0.5 font-semibold text-forest-ink">
                        +{formatEuro(order!.savingsTransferredEuros)} économisé
                        reporté
                      </span>
                    )}
                    {order?.orderTrackingUrl && (
                      <a
                        href={order.orderTrackingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-forest hover:underline"
                      >
                        {isDigitalCard ? "Télécharger la e-carte" : "Suivre le colis"}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* CAS 3 : VALIDÉ PARENT (EN COURS D'ACHAT CONCIERGERIE) */}
            {!isPurchased && wf === "parent_approved" && (
              <div className="rounded-xl border border-forest/30 bg-forest-soft/45 p-4 text-xs">
                <p className="inline-flex items-center gap-2 font-bold text-forest-ink">
                  {isDigitalCard ? (
                    <CreditCard className="h-4 w-4 text-forest" />
                  ) : (
                    <Truck className="h-4 w-4 text-forest" />
                  )}
                  {isDigitalCard ? "Carte-cadeau validée" : "Offre validée"} (
                  {order?.approvedMerchant} •{" "}
                  {order?.approvedPriceEuros != null
                    ? formatEuro(order.approvedPriceEuros)
                    : formatEuro(gift.price)}
                  ) — {isDigitalCard ? "émission en cours ✓" : "commande conciergerie en cours ✓"}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  {isDigitalCard
                    ? "L'opérateur CadeauBot émet votre carte-cadeau digitale et vous l'enverra par e-mail avec sa référence."
                    : "L'opérateur CadeauBot passe votre commande et saisira ici la référence et le lien de suivi dès expédition."}
                </p>
              </div>
            )}

            {/* CAS 4 : COMPARATIF PRÊT (CHOIX MARCHAND + GESTION SURCOÛT POINT 5) */}
            {!isPurchased &&
              isFunded &&
              wf === "proposal_ready" &&
              activeOffer &&
              (() => {
                const rawDiff =
                  Math.round(
                    (activeOffer.priceEuros - gift.fundedAmount) * 100
                  ) / 100;
                const needsSurcharge = rawDiff > 0.005;
                const projectedSavings =
                  rawDiff < -0.005 ? Math.abs(rawDiff) : 0;
                const surchargeChargeEuros = needsSurcharge
                  ? Math.max(1, rawDiff)
                  : 0;
                const surchargeFeeEuros = needsSurcharge
                  ? calculateConciergeFeeEuros(surchargeChargeEuros)
                  : 0;
                const surchargeTotalEuros = needsSurcharge
                  ? Math.round((surchargeChargeEuros + surchargeFeeEuros) * 100) /
                    100
                  : 0;

                return (
                  <div className="space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ink">
                        <Bot className="h-4 w-4 text-forest" />
                        Comparatif prêt — choisissez le marchand :
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onCompareOffers(gift)}
                        className="inline-flex items-center gap-1 rounded-sm border border-cream-dark bg-cream px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-forest disabled:opacity-60"
                      >
                        <RefreshCw
                          className={cn("h-3 w-3", isBusy && "animate-spin")}
                        />
                        Actualiser
                      </button>
                    </div>

                    <div className="space-y-2">
                      {offers.map((offer) => {
                        const isChecked =
                          offer.merchant.toLowerCase() ===
                          activeOffer.merchant.toLowerCase();
                        const delta =
                          Math.round(
                            (offer.priceEuros - gift.fundedAmount) * 100
                          ) / 100;
                        return (
                          <label
                            key={offer.merchant}
                            className={cn(
                              "flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition",
                              isChecked
                                ? "border-forest bg-forest-soft/60 text-ink"
                                : "border-cream-dark bg-white text-ink hover:border-forest/40"
                            )}
                          >
                            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <input
                                type="radio"
                                name={`drawer-offer-${gift.id}`}
                                checked={isChecked}
                                onChange={() =>
                                  setSelectedOfferKey(
                                    offer.merchant.toLowerCase()
                                  )
                                }
                                className="h-3.5 w-3.5 accent-forest"
                              />
                              <span className="font-semibold">
                                {offer.merchant}
                              </span>
                              {offer.isRecommended && (
                                <span className="rounded-full bg-forest px-2 py-0.5 text-[10px] font-bold text-white">
                                  Recommandé
                                </span>
                              )}
                              <span className="text-[10px] text-muted">
                                {offer.inStock ? "En stock" : "À vérifier"}
                              </span>
                              {delta < -0.005 ? (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                                  −{formatEuro(Math.abs(delta))} économisé
                                </span>
                              ) : delta > 0.005 ? (
                                <span className="rounded-full bg-terracotta-soft px-2 py-0.5 text-[10px] font-semibold text-terracotta-ink">
                                  +{formatEuro(delta)} vs cagnotte
                                </span>
                              ) : (
                                <span className="rounded-full bg-cream px-2 py-0.5 text-[10px] font-medium text-muted">
                                  Prix cagnotte
                                </span>
                              )}
                            </span>

                            <span className="flex shrink-0 items-center gap-2">
                              {offer.url && (
                                <a
                                  href={offer.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  aria-label={`Voir sur ${offer.merchant}`}
                                  className="text-terracotta hover:underline"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              )}
                              <strong className="text-sm tabular-nums">
                                {formatEuro(offer.priceEuros)}
                              </strong>
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    {needsSurcharge ? (
                      <div className="space-y-2.5 rounded-xl border border-terracotta/40 bg-terracotta-soft/35 p-3.5">
                        <p className="font-bold text-terracotta-ink">
                          Complément requis pour commander chez{" "}
                          {activeOffer.merchant}
                        </p>
                        <p className="text-[11px] leading-relaxed text-ink/85">
                          Cette offre ({formatEuro(activeOffer.priceEuros)})
                          dépasse la cagnotte disponible (
                          {formatEuro(gift.fundedAmount)}). Réglez la différence
                          via Stripe pour valider cet achat immédiatement.
                        </p>
                        {rawDiff < 1 && (
                          <p className="text-[11px] font-medium text-terracotta-ink">
                            Minimum Stripe de 1,00 € appliqué : l&apos;excédent
                            de {formatEuro(1 - rawDiff)} reste crédité sur votre
                            liste.
                          </p>
                        )}
                        <div className="space-y-1 border-t border-terracotta/20 pt-2 text-[11px] tabular-nums">
                          <div className="flex justify-between text-ink/80">
                            <span>Surcoût marchand</span>
                            <span className="font-semibold">
                              +{formatEuro(surchargeChargeEuros)}
                            </span>
                          </div>
                          <div className="flex justify-between text-ink/80">
                            <span>
                              Frais de conciergerie CadeauBot (5 % + 0,50 €)
                            </span>
                            <span className="font-semibold">
                              {formatEuro(surchargeFeeEuros)}
                            </span>
                          </div>
                          <div className="flex justify-between border-t border-terracotta/20 pt-1 text-xs font-bold text-ink">
                            <span>Total réglé via Stripe</span>
                            <span>{formatEuro(surchargeTotalEuros)}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void onStartOfferSurchargeCheckout(
                              gift,
                              activeOffer
                            )
                          }
                          className="flex w-full items-center justify-center gap-1.5 rounded-sm bg-terracotta px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Lock className="h-3.5 w-3.5" />
                          )}
                          Régler +{formatEuro(surchargeTotalEuros)} via Stripe &amp;
                          valider {activeOffer.merchant}
                        </button>
                      </div>
                    ) : (
                      <>
                        {projectedSavings > 0 && (
                          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-800">
                            Économie estimée de {formatEuro(projectedSavings)}{" "}
                            reportée automatiquement sur votre liste ✓
                          </p>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void onApproveOffer(gift, activeOffer)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-sm bg-forest px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Valider l&apos;achat chez {activeOffer.merchant} (
                          {formatEuro(activeOffer.priceEuros)})
                        </button>
                      </>
                    )}
                    <div className="border-t border-sage-soft/60 pt-2.5">
                      <button
                        type="button"
                        onClick={() => setShowGiftCard((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-forest-ink underline-offset-2 hover:underline"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        {showGiftCard
                          ? "Masquer l’option carte-cadeau / bon d’achat"
                          : "Les marchands ne conviennent pas ? Convertir en bon d’achat"}
                      </button>
                      {showGiftCard &&
                        renderGiftCardPanel(
                          "Vous préférez ne commander chez aucun de ces marchands ? La conciergerie CadeauBot convertit manuellement la cagnotte en carte-cadeau ou bon d’achat :",
                          true
                        )}
                    </div>
                  </div>
                );
              })()}

            {/* CAS 5 : FINANCÉ À 100 %, PAS ENCORE DE COMPARATIF */}
            {!isPurchased && isFunded && !wf && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs">
                    <p className="font-bold text-forest-ink">
                      Cadeau financé à 100 % ✓
                    </p>
                    <p className="mt-0.5 text-muted">
                      Lancez la comparaison multi-marchands avant de valider
                      l&apos;achat.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void onCompareOffers(gift)}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-forest px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Comparer les offres IA
                  </button>
                </div>

                <div className="border-t border-sage-soft/60 pt-2.5">
                  <button
                    type="button"
                    onClick={() => setShowGiftCard((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-forest-ink underline-offset-2 hover:underline"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    {showGiftCard
                      ? "Masquer l’option carte-cadeau / bon d’achat"
                      : "Plutôt recevoir une carte-cadeau / bon d’achat ?"}
                  </button>
                  {showGiftCard &&
                    renderGiftCardPanel(
                      "Vous pouvez convertir directement cette cagnotte à 100 % en carte-cadeau ou bon d’achat géré manuellement par la conciergerie CadeauBot :",
                      true
                    )}
                </div>
              </div>
            )}
          </div>

          {/* Participations & mots privés */}
          <div className="rounded-2xl border border-cream-dark bg-white p-4">
            <h4 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-forest-ink">
              <MessageSquare className="h-3.5 w-3.5 text-forest" />
              Participations reçues ({contributions.length})
            </h4>
            {contributions.length === 0 ? (
              <p className="mt-2 text-xs text-muted">
                Aucune participation directe enregistrée pour ce cadeau.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-2">
                {contributions.map((c) => (
                  <li
                    key={c.id}
                    className="rounded-lg border border-cream-dark bg-cream/55 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        {c.guestName}
                      </span>
                      <span className="font-bold tabular-nums text-forest">
                        {formatEuro(c.amount)} • {c.createdAtLabel}
                      </span>
                    </div>
                    {c.message && (
                      <p className="mt-1 italic text-ink/90">« {c.message} »</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Journal de l'Agent IA pour ce cadeau (Transparence EU AI Act) */}
          <div className="rounded-2xl border border-cream-dark bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink">
                <Bot className="h-4 w-4 text-forest" />
                Journal de l&apos;Agent IA ({logs.length})
              </h4>
              <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-[10px] font-semibold text-forest-ink">
                Transparence EU AI Act
              </span>
            </div>

            {(checkedAtLabel || approvedAtLabel || orderedAtLabel) && (
              <div className="mt-2.5 flex flex-wrap gap-1.5 border-b border-cream-dark pb-2.5 text-[10px] text-muted">
                {checkedAtLabel && (
                  <span className="rounded-full bg-cream px-2 py-0.5">
                    Comparatif : {checkedAtLabel}
                  </span>
                )}
                {approvedAtLabel && (
                  <span className="rounded-full bg-forest-soft/60 px-2 py-0.5 text-forest-ink">
                    Validé parent : {approvedAtLabel}
                  </span>
                )}
                {orderedAtLabel && (
                  <span className="rounded-full bg-forest-soft px-2 py-0.5 font-semibold text-forest-ink">
                    Commandé : {orderedAtLabel}
                  </span>
                )}
              </div>
            )}

            {logs.length > 0 ? (
              <ul className="mt-3 space-y-3 border-l-2 border-forest/25 pl-3">
                {logs.map((log) => (
                  <li key={log.id} className="space-y-0.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {log.status === "done" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-forest" />
                      ) : log.status === "warning" ? (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-terracotta" />
                      ) : (
                        <Clock className="h-3.5 w-3.5 shrink-0 text-terracotta" />
                      )}
                      <span className="font-semibold text-ink">
                        {log.title}
                      </span>
                      <span className="rounded-full bg-forest-soft px-2 py-0.5 text-[10px] font-semibold text-forest-ink">
                        {log.badge}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-muted">
                      {log.detail}
                    </p>
                    <p className="text-[10px] text-muted/85">{log.timestamp}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2.5 text-xs leading-relaxed text-muted">
                {isFunded
                  ? "Cadeau financé à 100 %. Lancez la comparaison multi-marchands ci-dessus pour enregistrer les vérifications de l'Agent IA."
                  : "Veille prix active. Les traces IA propres à ce cadeau s'afficheront ici dès qu'il atteindra 100 % ou qu'un événement Stripe surviendra."}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
