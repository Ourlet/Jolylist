"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coins,
  ExternalLink,
  Eye,
  Filter,
  Gift as GiftIcon,
  LayoutGrid,
  Lock,
  Rows3,
  ShieldCheck,
  Sparkles,
  Truck,
} from "lucide-react";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import { type GiftList, type GiftSuggestion } from "@/lib/mock-data";
import { calculateConciergeFeeEuros } from "@/lib/pricing";
import { getSupabaseClient } from "@/lib/supabase";
import { cn, formatEuro } from "@/lib/utils";

interface GuestListClientProps {
  initialList: GiftList;
  isSupabaseList?: boolean;
}

type StatusFilter = "all" | "open" | "funded";
type PriceFilter = "all" | "under40" | "40to80" | "over80";
type ExplorerView = "carousel" | "grid";

const QUICK_PRESET_AMOUNTS = [20, 30, 40, 50] as const;

export function GuestListClient({
  initialList,
  isSupabaseList = false,
}: GuestListClientProps) {
  const router = useRouter();
  const [demoGifts, setDemoGifts] = useState<GiftSuggestion[]>(initialList.gifts);
  const gifts = isSupabaseList ? initialList.gifts : demoGifts;
  const [selectedGiftIndex, setSelectedGiftIndex] = useState<number>(0);

  // Montant libre (synchronisé en chaîne pour permettre la saisie fluide)
  const [amountInput, setAmountInput] = useState<string>("30");
  const [guestName, setGuestName] = useState<string>("");
  const [guestMessage, setGuestMessage] = useState<string>("");

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [allowOverflowOnFunded, setAllowOverflowOnFunded] =
    useState<boolean>(false);
  const [isOwnerPreview, setIsOwnerPreview] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseList) return;
    const client = getSupabaseClient();
    if (!client) return;

    let active = true;
    async function checkListOwnership() {
      const { data: userRes } = await client!.auth.getUser();
      if (!active || !userRes.user) {
        if (active) setIsOwnerPreview(false);
        return;
      }
      const { data: owned } = await client!
        .from("lists")
        .select("id")
        .eq("id", initialList.id)
        .eq("parent_id", userRes.user.id)
        .maybeSingle();
      if (active) {
        setIsOwnerPreview(Boolean(owned));
      }
    }
    void checkListOwnership();

    const { data: sub } = client.auth.onAuthStateChange(() => {
      void checkListOwnership();
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [initialList.id, isSupabaseList]);
  const [checkoutBanner, setCheckoutBanner] = useState<
    "success" | "cancelled" | null
  >(null);
  const [gaugeCelebration, setGaugeCelebration] = useState<{
    giftId: string;
    addedEuros: number;
    phase: "start" | "filling";
  } | null>(null);
  const [lastContribution, setLastContribution] = useState<{
    guestName: string;
    amount: number;
    giftTitle: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const status = params.get("checkout");
    if (status !== "success" && status !== "cancelled") return;

    const giftParam = params.get("gift");
    const amountCentsParam = Number.parseInt(params.get("amount") ?? "0", 10);
    const matchedIndex = giftParam
      ? initialList.gifts.findIndex((g) => g.id === giftParam)
      : -1;

    params.delete("checkout");
    params.delete("gift");
    params.delete("amount");
    params.delete("session_id");
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    window.history.replaceState({}, "", nextUrl);

    const addedEuros =
      Number.isFinite(amountCentsParam) && amountCentsParam > 0
        ? Math.round(amountCentsParam) / 100
        : 0;

    const frameId = window.requestAnimationFrame(() => {
      if (matchedIndex >= 0) {
        setSelectedGiftIndex(matchedIndex);
      }
      setCheckoutBanner(status);
      if (
        status === "success" &&
        giftParam &&
        matchedIndex >= 0 &&
        addedEuros > 0
      ) {
        setGaugeCelebration({
          giftId: giftParam,
          addedEuros,
          phase: "start",
        });
      }
    });

    if (status !== "success") {
      return () => window.cancelAnimationFrame(frameId);
    }

    const fillTimer = window.setTimeout(() => {
      setGaugeCelebration((curr) =>
        curr ? { ...curr, phase: "filling" } : null
      );
    }, 180);
    const clearTimer = window.setTimeout(() => {
      setGaugeCelebration(null);
    }, 5000);
    const refreshTimer1 = isSupabaseList
      ? window.setTimeout(() => router.refresh(), 1400)
      : null;
    const refreshTimer2 = isSupabaseList
      ? window.setTimeout(() => router.refresh(), 3800)
      : null;

    return () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(fillTimer);
      window.clearTimeout(clearTimer);
      if (refreshTimer1) window.clearTimeout(refreshTimer1);
      if (refreshTimer2) window.clearTimeout(refreshTimer2);
    };
  }, [initialList.gifts, isSupabaseList, router]);

  // Compteur local anonyme des participations ajoutées pendant la session
  const [sessionContribCounts, setSessionContribCounts] = useState<
    Record<string, number>
  >({});

  // Filtres & mode d'affichage du catalogue en bas de page
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [priceFilter, setPriceFilter] = useState<PriceFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [explorerView, setExplorerView] = useState<ExplorerView>("carousel");

  const explorerTrackRef = useRef<HTMLDivElement | null>(null);

  const safeSelectedIndex =
    gifts.length === 0 ? 0 : Math.min(selectedGiftIndex, gifts.length - 1);
  const activeGift = gifts[safeSelectedIndex];

  const numericAmount = useMemo(() => {
    const parsed = Number.parseFloat(amountInput.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return Math.round(parsed * 100) / 100;
  }, [amountInput]);

  const isValidAmount = numericAmount >= 1 && numericAmount <= 5000;
  const conciergeFeeEuros = isValidAmount
    ? calculateConciergeFeeEuros(numericAmount)
    : 0;
  const totalToPay = isValidAmount
    ? Math.round((numericAmount + conciergeFeeEuros) * 100) / 100
    : 0;

  const activeFunded = activeGift ? (activeGift.fundedAmount ?? 0) : 0;
  const activeRemaining = activeGift
    ? Math.max(0, Math.round((activeGift.price - activeFunded) * 100) / 100)
    : 0;
  const activePct = activeGift
    ? Math.min(
      100,
      Math.round((activeFunded / Math.max(1, activeGift.price)) * 100)
    )
    : 0;
  const isGiftFunded = activeRemaining <= 0;

  // Montant cible pour "Offrir en totalité" (reste à financer, ou prix total si 0 € financé)
  const fullGiftOfferAmount = activeRemaining > 0 ? activeRemaining : 0;
  const isFullGiftSelected =
    fullGiftOfferAmount > 0 && Math.abs(numericAmount - fullGiftOfferAmount) < 0.01;

  // Nombre de participations pour ce cadeau (strictement anonyme : aucun nom ni montant exposé)
  const anonymousContribCount = useMemo(() => {
    if (!activeGift) return 0;
    const baseCount = initialList.contributions.filter(
      (c) => c.giftId === activeGift.id
    ).length;
    const sessionAdded = sessionContribCounts[activeGift.id] ?? 0;
    return baseCount + sessionAdded;
  }, [activeGift, initialList.contributions, sessionContribCounts]);

  // Avancement global de la liste
  const fundedGiftCount = useMemo(
    () => gifts.filter((g) => (g.fundedAmount ?? 0) >= g.price).length,
    [gifts]
  );
  const openGiftCount = gifts.length - fundedGiftCount;

  const nextOpenGiftIndex = useMemo(() => {
    if (gifts.length <= 1) return -1;
    for (let offset = 1; offset < gifts.length; offset += 1) {
      const idx = (safeSelectedIndex + offset) % gifts.length;
      const candidate = gifts[idx];
      if (candidate && candidate.price - (candidate.fundedAmount ?? 0) > 0) {
        return idx;
      }
    }
    return -1;
  }, [gifts, safeSelectedIndex]);

  const uniqueCategories = useMemo(() => {
    const seen = new Set<string>();
    for (const gift of gifts) {
      if (gift.category && gift.category.trim().length > 0) {
        seen.add(gift.category.trim());
      }
    }
    return Array.from(seen);
  }, [gifts]);

  const filteredGifts = useMemo(() => {
    return gifts.filter((gift) => {
      const isFunded = (gift.fundedAmount ?? 0) >= gift.price;
      if (statusFilter === "open" && isFunded) return false;
      if (statusFilter === "funded" && !isFunded) return false;

      if (priceFilter === "under40" && gift.price >= 40) return false;
      if (priceFilter === "40to80" && (gift.price < 40 || gift.price > 80)) {
        return false;
      }
      if (priceFilter === "over80" && gift.price <= 80) return false;

      if (categoryFilter !== "all" && gift.category !== categoryFilter) {
        return false;
      }
      return true;
    });
  }, [gifts, statusFilter, priceFilter, categoryFilter]);

  const hasActiveFilters =
    statusFilter !== "all" || priceFilter !== "all" || categoryFilter !== "all";

  function resetFilters() {
    setStatusFilter("all");
    setPriceFilter("all");
    setCategoryFilter("all");
  }

  function selectGiftAt(index: number, scrollToTop = false) {
    if (gifts.length === 0) return;
    const wrapped = ((index % gifts.length) + gifts.length) % gifts.length;
    setSelectedGiftIndex(wrapped);
    setAllowOverflowOnFunded(false);
    setErrorMsg(null);
    setLastContribution(null);

    if (scrollToTop && typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function scrollExplorerBy(direction: "left" | "right") {
    const el = explorerTrackRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === "left" ? -320 : 320,
      behavior: "smooth",
    });
  }

  function handleSelectAmount(value: number) {
    setAmountInput(String(value));
    setErrorMsg(null);
    setLastContribution(null);
  }

  async function handleContribute(e: React.FormEvent) {
    e.preventDefault();
    if (!activeGift) return;

    if (!isValidAmount) {
      setErrorMsg("Veuillez saisir un montant valide entre 1 € et 5 000 €.");
      return;
    }

    setErrorMsg(null);
    setCheckoutBanner(null);
    setSubmitting(true);

    const displayGuestName = guestName.trim() || "Un proche attentionné";

    try {
      if (isSupabaseList) {
        const res = await fetch("/api/stripe/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            listSlug: initialList.slug,
            giftId: activeGift.id,
            guestName: displayGuestName,
            guestMessage: guestMessage.trim(),
            amountEuros: numericAmount,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          checkoutUrl?: string;
          error?: string;
        };
        if (!res.ok || !data.checkoutUrl) {
          throw new Error(
            data.error || "Impossible d'ouvrir le paiement Stripe."
          );
        }
        window.location.assign(data.checkoutUrl);
        return;
      }

      // Report automatique (waterfall) sur les cadeaux de la liste (démo)
      setDemoGifts((prevGifts) => {
        const nextGifts = prevGifts.map((g) => ({ ...g }));
        let budget = numericAmount;

        for (let offset = 0; offset < nextGifts.length && budget > 0; offset += 1) {
          const idx = (safeSelectedIndex + offset) % nextGifts.length;
          const gift = nextGifts[idx];
          if (!gift) continue;
          const currentFunded = gift.fundedAmount ?? 0;
          const needed = Math.max(0, gift.price - currentFunded);
          if (needed > 0) {
            const alloc = Math.min(needed, budget);
            gift.fundedAmount =
              Math.round((currentFunded + alloc) * 100) / 100;
            budget = Math.round((budget - alloc) * 100) / 100;
          }
        }
        return nextGifts;
      });

      setGaugeCelebration({
        giftId: activeGift.id,
        addedEuros: numericAmount,
        phase: "start",
      });
      window.setTimeout(() => {
        setGaugeCelebration((curr) =>
          curr ? { ...curr, phase: "filling" } : null
        );
      }, 120);
      window.setTimeout(() => {
        setGaugeCelebration(null);
      }, 4200);

      setSessionContribCounts((prev) => ({
        ...prev,
        [activeGift.id]: (prev[activeGift.id] ?? 0) + 1,
      }));

      setLastContribution({
        guestName: displayGuestName,
        amount: numericAmount,
        giftTitle: activeGift.title,
      });
      setGuestMessage("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Impossible d'enregistrer votre participation."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (!activeGift) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center">
        <div className="rounded-2xl border border-cream-dark bg-white p-8 shadow-editorial">
          <h1 className="font-serif text-2xl font-bold text-ink">
            {initialList.title}
          </h1>
          <p className="mt-2 text-sm text-muted">
            Aucun cadeau n&apos;a encore été ajouté à cette liste.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      id="gift-focus-top"
      className="mx-auto w-full min-w-0 max-w-6xl scroll-mt-24 px-3 py-5 sm:px-4 sm:py-10"
    >
      {isOwnerPreview && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-forest/25 bg-forest-soft/75 px-4 py-2.5 text-xs text-forest-ink">
          <span className="inline-flex items-center gap-2 font-medium">
            <Eye className="h-4 w-4 shrink-0 text-forest" />
            Aperçu Vue Invité — Vous voyez cette cagnotte exactement comme vos proches.
          </span>
          <Link
            href={`/dashboard#list-${initialList.id}`}
            className="inline-flex items-center gap-1 font-bold text-forest hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Retour au Dashboard Parent
          </Link>
        </div>
      )}
      {/* Zone haute équilibrée : Focus cadeau (gauche) + Participation (droite) */}
      <div className="grid min-w-0 gap-5 sm:gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* COLONNE GAUCHE : Focus sur le cadeau sélectionné */}
        <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-cream-dark bg-white shadow-editorial lg:col-span-7">
          {/* Visuel principal + flèches navigation */}
          <div className="relative h-56 w-full bg-cream sm:h-72 md:h-80">
            <SafeGiftImage
              src={activeGift.imageUrl}
              alt={activeGift.title}
              fill
              className="object-cover"
            />

            {/* Badge statut haut gauche */}
            <div className="absolute left-4 top-4 flex flex-wrap gap-2">
              {isGiftFunded ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-forest px-3 py-1 text-xs font-semibold text-white shadow-sm">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Financé à 100 %
                </span>
              ) : activeGift.isTopPick ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-cream-dark bg-white/95 px-3 py-1 text-xs font-semibold text-ink shadow-sm backdrop-blur">
                  <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                  Coup de cœur {initialList.parentName}
                </span>
              ) : null}
            </div>

            {/* Compteur haut droite */}
            {gifts.length > 1 && (
              <span className="absolute right-4 top-4 rounded-full border border-cream-dark bg-white/95 px-3 py-1 text-xs font-semibold text-ink shadow-sm backdrop-blur">
                Cadeau {safeSelectedIndex + 1} / {gifts.length}
              </span>
            )}

            {/* Flèches gauche / droite */}
            {gifts.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => selectGiftAt(safeSelectedIndex - 1)}
                  aria-label="Cadeau précédent"
                  className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-cream-dark bg-white/90 text-ink shadow-sm transition hover:bg-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => selectGiftAt(safeSelectedIndex + 1)}
                  aria-label="Cadeau suivant"
                  className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-cream-dark bg-white/90 text-ink shadow-sm transition hover:bg-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            )}
          </div>

          {/* Contenu éditorial du cadeau */}
          <div className="flex flex-1 flex-col justify-between p-4 sm:p-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-widest text-terracotta">
                  {initialList.title} • {activeGift.category}
                </p>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums",
                    isGiftFunded
                      ? "bg-forest-soft text-forest-ink"
                      : "bg-cream text-muted"
                  )}
                >
                  {activePct} %
                </span>
              </div>

              <h1 className="mt-2 font-serif text-2xl font-bold leading-tight text-ink sm:text-3xl">
                {activeGift.title}
              </h1>

              <p className="mt-2.5 text-sm leading-relaxed text-muted">
                {activeGift.whyIdeal}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted">
                <span className="rounded-md bg-cream px-2.5 py-1 font-medium text-ink">
                  Marchand : {activeGift.merchant}
                </span>
                {(activeGift.shippingIncluded ?? 0) > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-forest-soft/75 px-2.5 py-1 font-medium text-forest-ink">
                    <Truck className="h-3.5 w-3.5 text-forest" />
                    Livraison incluse (+{formatEuro(activeGift.shippingIncluded!)})
                  </span>
                )}
                {isGiftFunded && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-forest-soft px-2.5 py-1 font-medium text-forest-ink">
                    <Bot className="h-3.5 w-3.5 text-forest" />
                    Achat autonome activé à 100 %
                  </span>
                )}
                {activeGift.externalUrl && (
                  <a
                    href={activeGift.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-terracotta hover:underline"
                  >
                    Voir le produit
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              {/* Bloc avancement confidentiel + animation retour Stripe (aucun prénom exposé) */}
              {(() => {
                const isCelebratingGift = Boolean(
                  gaugeCelebration && gaugeCelebration.giftId === activeGift.id
                );
                const deltaPct = Math.round(
                  ((gaugeCelebration?.addedEuros ?? 0) /
                    Math.max(1, activeGift.price)) *
                    100
                );
                const displayedGaugePct = isCelebratingGift
                  ? gaugeCelebration!.phase === "start"
                    ? Math.max(0, activePct - deltaPct)
                    : activePct
                  : activePct;

                return (
                  <div
                    className={cn(
                      "relative mt-6 rounded-xl border bg-cream/65 p-4 transition-colors",
                      isCelebratingGift
                        ? "border-forest/50 bg-forest-soft/35"
                        : "border-cream-dark"
                    )}
                  >
                    {isCelebratingGift && gaugeCelebration && (
                      <div
                        aria-live="polite"
                        className="animate-badge-pop pointer-events-none absolute -top-3 right-3 inline-flex items-center gap-1 rounded-full bg-forest px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm"
                      >
                        <Coins className="h-3 w-3 text-amber-300" />
                        +{formatEuro(gaugeCelebration.addedEuros)} ajoutés !
                      </div>
                    )}

                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-serif text-2xl font-bold tabular-nums text-ink">
                          {formatEuro(activeFunded)}
                        </span>
                        <span className="text-sm tabular-nums text-muted">
                          / {formatEuro(activeGift.price)}
                        </span>
                      </div>
                      <span className="text-xs font-semibold tabular-nums text-forest-ink">
                        {isGiftFunded
                          ? "Financé à 100 % ✓"
                          : `Reste ${formatEuro(activeRemaining)}`}
                      </span>
                    </div>

                    <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-cream-dark">
                      <div
                        className={cn(
                          "h-full rounded-full bg-forest transition-all",
                          isCelebratingGift
                            ? "duration-1000 ease-out"
                            : "duration-progress-fill ease-progress-fill"
                        )}
                        style={{ width: `${displayedGaugePct}%` }}
                      />
                    </div>

                    <p className="mt-3 text-xs text-muted">
                      {anonymousContribCount > 0
                        ? `${anonymousContribCount} participation${anonymousContribCount > 1 ? "s" : ""} enregistrée${anonymousContribCount > 1 ? "s" : ""}`
                        : activeFunded > 0
                          ? "Cagnotte déjà entamée"
                          : "Soyez le premier proche à lancer ce cadeau"}
                    </p>
                  </div>
                );
              })()}
            </div>

            {/* Raccourci vers le catalogue en bas de page */}
            {gifts.length > 1 && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-cream-dark pt-4 text-xs">
                <span className="text-muted">
                  Liste de {initialList.childName} :{" "}
                  <strong className="font-semibold text-ink">
                    {fundedGiftCount} / {gifts.length}
                  </strong>{" "}
                  cadeaux financés
                </span>
                <a
                  href="#catalogue-cadeaux"
                  className="inline-flex items-center gap-1.5 font-semibold text-forest transition hover:underline"
                >
                  Explorer les {gifts.length} cadeaux
                  <ArrowDown className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </div>
        </section>

        {/* COLONNE DROITE : Formulaire de participation ou redirection si déjà financé */}
        <section className="flex min-w-0 flex-col rounded-2xl border border-cream-dark bg-white p-4 shadow-editorial sm:p-7 lg:col-span-5">
          {isGiftFunded && nextOpenGiftIndex !== -1 && !allowOverflowOnFunded ? (
            (() => {
              const nextOpenGift = gifts[nextOpenGiftIndex];
              const nextRemaining = nextOpenGift
                ? Math.max(
                    0,
                    Math.round(
                      (nextOpenGift.price - (nextOpenGift.fundedAmount ?? 0)) *
                        100
                    ) / 100
                  )
                : 0;
              return (
                <div className="flex flex-1 flex-col justify-between gap-5">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-3 py-1 text-xs font-bold text-forest-ink">
                      <CheckCircle2 className="h-3.5 w-3.5 text-forest" />
                      Objectif atteint (100 %)
                    </span>
                    <h2 className="mt-3 font-serif text-2xl font-bold text-ink">
                      Ce cadeau est déjà financé !
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-muted">
                      «{" "}
                      <strong className="text-ink">{activeGift.title}</strong>{" "}
                      » a déjà réuni ses{" "}
                      <strong className="tabular-nums text-ink">
                        {formatEuro(activeGift.price)}
                      </strong>
                      . Pour gâter{" "}
                      <strong className="text-ink">
                        {initialList.childName}
                      </strong>
                      , nous vous invitons à choisir un autre cadeau encore
                      ouvert.
                    </p>

                    {nextOpenGift && (
                      <div className="mt-5 rounded-xl border border-forest/25 bg-forest-soft/45 p-4 text-xs">
                        <p className="font-bold uppercase tracking-wider text-forest-ink">
                          Prochain cadeau à financer
                        </p>
                        <p className="mt-1 font-serif text-base font-bold text-ink">
                          {nextOpenGift.title}
                        </p>
                        <p className="mt-0.5 text-muted">
                          {nextOpenGift.merchant} • Reste{" "}
                          <strong className="tabular-nums text-forest">
                            {formatEuro(nextRemaining)}
                          </strong>{" "}
                          sur {formatEuro(nextOpenGift.price)}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => selectGiftAt(nextOpenGiftIndex)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
                    >
                      <GiftIcon className="h-4 w-4" />
                      Choisir un autre cadeau à financer →
                    </button>

                    <a
                      href="#catalogue-cadeaux"
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-cream-dark bg-cream/60 px-4 py-2.5 text-xs font-semibold text-ink transition hover:border-forest hover:bg-white"
                    >
                      Explorer les {openGiftCount} cadeaux ouverts
                      <ArrowDown className="h-3.5 w-3.5" />
                    </a>

                    <button
                      type="button"
                      onClick={() => setAllowOverflowOnFunded(true)}
                      className="w-full pt-1 text-center text-[11px] font-medium text-muted underline-offset-2 hover:text-ink hover:underline"
                    >
                      Contribuer quand même (montant reporté automatiquement sur{" "}
                      {nextOpenGift
                        ? `« ${nextOpenGift.title} »`
                        : "un autre cadeau"}
                      )
                    </button>
                  </div>
                </div>
              );
            })()
          ) : (
            <>
              <div className="mb-4">
                <h2 className="font-serif text-2xl font-bold text-ink">
                  Participer à la cagnotte
                </h2>
                <p className="mt-1 text-xs text-muted">
                  Pour :{" "}
                  <span className="font-semibold text-ink">
                    {activeGift.title}
                  </span>
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  {isGiftFunded && nextOpenGiftIndex !== -1
                    ? `« ${activeGift.title} » étant déjà à 100 %, votre apport sera reporté directement sur « ${gifts[nextOpenGiftIndex]?.title} ».`
                    : isGiftFunded
                      ? `Tous les cadeaux de ${initialList.childName} sont financés : votre participation alimentera la cagnotte bonus de la liste.`
                      : `Aucun compte requis. Si votre participation dépasse le reste à financer, l'excédent glisse automatiquement vers un autre cadeau de ${initialList.childName}.`}
                </p>
              </div>

              <form
                onSubmit={handleContribute}
                className="flex flex-1 flex-col justify-between gap-4"
              >
                <div className="space-y-4">
                  {/* Prénom + Message privé (parents uniquement) au-dessus du montant */}
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Votre prénom (ex : Tonton Marc)"
                      aria-label="Votre prénom"
                      className="w-full rounded-xl border border-cream-dark bg-white px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-forest"
                    />

                    <textarea
                      rows={2}
                      value={guestMessage}
                      onChange={(e) => setGuestMessage(e.target.value)}
                      placeholder={`Un petit mot pour ${initialList.childName} et ses parents (optionnel)`}
                      aria-label="Un petit mot pour l'enfant et ses parents"
                      className="w-full resize-none rounded-xl border border-cream-dark bg-white px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-forest"
                    />
                  </div>

                  {isGiftFunded && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50/75 p-3 text-xs text-amber-950">
                      <p className="font-semibold">
                        {nextOpenGiftIndex !== -1
                          ? `Report automatique vers « ${gifts[nextOpenGiftIndex]?.title} »`
                          : `Liste complète à 100 % — crédit en cagnotte bonus 🎉`}
                      </p>
                      <p className="mt-0.5 text-[11px]">
                        {nextOpenGiftIndex !== -1
                          ? "Ce cadeau est déjà financé : 100 % de votre contribution financera le prochain cadeau ouvert."
                          : "Les parents pourront utiliser ce bonus sur un prochain cadeau ou en carte-cadeau."}
                      </p>
                      {nextOpenGiftIndex !== -1 && (
                        <button
                          type="button"
                          onClick={() => selectGiftAt(nextOpenGiftIndex)}
                          className="mt-2 inline-flex items-center gap-1 font-bold text-forest hover:underline"
                        >
                          Basculer plutôt sur ce cadeau →
                        </button>
                      )}
                    </div>
                  )}

                  {/* Choix du montant libre + suggestions rapides + option "Je l'offre" */}
                  <div>
                    <label
                      htmlFor="guest-amount-input"
                      className="mb-1.5 block text-xs font-semibold text-ink"
                    >
                      Votre montant libre
                    </label>
                    <div className="relative">
                      <input
                        id="guest-amount-input"
                        type="number"
                        min={1}
                        max={5000}
                        step="1"
                        inputMode="decimal"
                        value={amountInput}
                        onChange={(e) => {
                          setAmountInput(e.target.value);
                          setErrorMsg(null);
                          setLastContribution(null);
                        }}
                        placeholder="Ex : 35"
                        className="w-full rounded-xl border border-cream-dark bg-cream/35 py-3 pl-4 pr-11 text-lg font-bold tabular-nums text-ink outline-none transition focus:border-forest focus:bg-white"
                      />
                      <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-base font-bold text-muted">
                        €
                      </span>
                    </div>

                    {/* Montants rapides + puce "Je l'offre" distincte */}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {QUICK_PRESET_AMOUNTS.map((preset) => {
                        const isSelected = Math.abs(numericAmount - preset) < 0.01;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => handleSelectAmount(preset)}
                            className={cn(
                              "rounded-lg border px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors",
                              isSelected
                                ? "border-forest bg-forest-soft text-forest-ink"
                                : "border-cream-dark bg-white text-ink hover:border-forest/40 hover:bg-cream/50"
                            )}
                          >
                            {preset} €
                          </button>
                        );
                      })}

                      {fullGiftOfferAmount > 0 && (
                        <button
                          type="button"
                          onClick={() => handleSelectAmount(fullGiftOfferAmount)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors",
                            isFullGiftSelected
                              ? "border-terracotta bg-terracotta text-white shadow-2xs ring-2 ring-terracotta/25"
                              : "border-terracotta/45 bg-terracotta-soft text-terracotta-ink hover:border-terracotta hover:bg-terracotta hover:text-white"
                          )}
                        >
                          <GiftIcon className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Je l&apos;offre • {formatEuro(fullGiftOfferAmount)}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Frais de conciergerie CadeauBot (transparents) */}
                  <div className="rounded-xl border border-cream-dark bg-cream/55 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2 font-semibold text-ink">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-forest" />
                        Frais de conciergerie CadeauBot
                      </span>
                      <span className="tabular-nums text-forest-ink">
                        5 % + 0,50 € (max 9 €)
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                      Ces frais permettent de faire gagner du temps aux parents
                      tout en assurant un cadeau de qualité, personnalisé et au
                      prix juste (paiement sécurisé, veille prix et livraison
                      gérée).
                    </p>
                    <div className="mt-2.5 space-y-1 border-t border-cream-dark pt-2 tabular-nums">
                      <div className="flex items-center justify-between text-muted">
                        <span>Participation au cadeau</span>
                        <span className="font-medium text-ink">
                          {isValidAmount ? formatEuro(numericAmount) : "—"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-muted">
                        <span>Frais de conciergerie &amp; paiement sécurisé</span>
                        <span className="font-medium text-ink">
                          {isValidAmount ? formatEuro(conciergeFeeEuros) : "—"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-cream-dark pt-1 text-sm font-bold text-ink">
                        <span>Total réglé</span>
                        <span>{isValidAmount ? formatEuro(totalToPay) : "—"}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Zone d'envoi et retours */}
                <div className="space-y-2.5 pt-1">
                  {checkoutBanner === "success" && (
                    <div className="rounded-xl border border-forest/30 bg-forest-soft/75 px-3.5 py-2.5 text-xs text-forest-ink">
                      <p className="font-semibold">
                        Merci ! Votre paiement Stripe a bien été confirmé ✓
                      </p>
                      <p className="mt-0.5 text-[11px] opacity-90">
                        La cagnotte est créditée automatiquement et l&apos;Agent
                        IA vérifie le meilleur prix dès 100 %.
                      </p>
                    </div>
                  )}

                  {checkoutBanner === "cancelled" && (
                    <div className="rounded-lg border border-cream-dark bg-cream px-3 py-2 text-xs text-ink">
                      Paiement Stripe annulé : aucun montant n&apos;a été débité.
                    </div>
                  )}

                  {errorMsg && (
                    <div className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-3 py-2 text-xs text-terracotta-ink">
                      {errorMsg}
                    </div>
                  )}

                  {lastContribution && (
                    <div className="rounded-xl border border-forest/30 bg-forest-soft/75 px-3.5 py-2.5 text-xs text-forest-ink">
                      <p className="font-semibold">
                        Merci {lastContribution.guestName} ! Participation de{" "}
                        {formatEuro(lastContribution.amount)} enregistrée ✓
                      </p>
                      <p className="mt-0.5 text-[11px] opacity-90">
                        Pour : {lastContribution.giftTitle} • Mot transmis en
                        privé aux parents.
                      </p>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !isValidAmount}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-terracotta px-4 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Lock className="h-4 w-4" />
                    {submitting
                      ? isSupabaseList
                        ? "Redirection vers Stripe..."
                        : "Enregistrement en cours..."
                      : !isValidAmount
                        ? "Saisissez un montant (min. 1 €)"
                        : isGiftFunded && nextOpenGiftIndex !== -1
                          ? `Contribuer ${formatEuro(totalToPay)} (reporté sur un autre cadeau)`
                          : isGiftFunded
                            ? `Ajouter ${formatEuro(totalToPay)} en cagnotte bonus via Stripe`
                            : `Contribuer ${formatEuro(totalToPay)} via Stripe`}
                  </button>

                  <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted">
                    <ShieldCheck className="h-3.5 w-3.5 text-forest" />
                    Paiement 100 % sécurisé • Apple Pay, Google Pay, CB
                  </p>
                  <p className="text-center text-[11px] leading-relaxed text-muted">
                    En contribuant, vous acceptez les{" "}
                    <Link
                      href="/cgv"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline hover:text-ink"
                    >
                      CGV &amp; Mandat
                    </Link>{" "}
                    et la{" "}
                    <Link
                      href="/confidentialite"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline hover:text-ink"
                    >
                      Politique de confidentialité
                    </Link>
                    .
                  </p>
                </div>
              </form>
            </>
          )}
        </section>
      </div>

      {/* ZONE BASSE : Explorateur / Carrousel filtrable pour petites et grandes listes (10+ cadeaux) */}
      <section
        id="catalogue-cadeaux"
        className="mt-8 w-full min-w-0 scroll-mt-24 overflow-hidden rounded-2xl border border-cream-dark bg-white p-4 shadow-editorial sm:mt-10 sm:p-7"
      >
        {/* En-tête + Contrôles de vue */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-terracotta">
              Explorer toute la liste
            </p>
            <h2 className="mt-1 font-serif text-2xl font-bold text-ink">
              Choisir un cadeau de {initialList.childName} ({gifts.length})
            </h2>
            <p className="mt-1 text-xs text-muted">
              Filtrez par avancement, budget ou univers puis cliquez sur un cadeau
              pour participer.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Switch Carrousel / Grille */}
            <div className="inline-flex rounded-lg border border-cream-dark bg-cream/60 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setExplorerView("carousel")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition",
                  explorerView === "carousel"
                    ? "bg-white text-ink shadow-xs"
                    : "text-muted hover:text-ink"
                )}
              >
                <Rows3 className="h-3.5 w-3.5" />
                Carrousel
              </button>
              <button
                type="button"
                onClick={() => setExplorerView("grid")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition",
                  explorerView === "grid"
                    ? "bg-white text-ink shadow-xs"
                    : "text-muted hover:text-ink"
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Grille
              </button>
            </div>

            {explorerView === "carousel" && filteredGifts.length > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollExplorerBy("left")}
                  aria-label="Défiler les cadeaux vers la gauche"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-cream-dark bg-white text-ink transition hover:border-forest"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollExplorerBy("right")}
                  aria-label="Défiler les cadeaux vers la droite"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-cream-dark bg-white text-ink transition hover:border-forest"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Barre de filtres rapides (Statut, Budget, Catégorie) */}
        <div className="mt-5 space-y-3 border-y border-cream-dark py-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 text-xs">
            {/* Statut */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1 font-semibold text-muted">
                <Filter className="h-3 w-3" />
                Statut :
              </span>
              {(
                [
                  { id: "all", label: `Tous (${gifts.length})` },
                  { id: "open", label: `À financer (${openGiftCount})` },
                  { id: "funded", label: `Financés (${fundedGiftCount})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStatusFilter(item.id)}
                  className={cn(
                    "rounded-full border px-3 py-1 font-medium transition",
                    statusFilter === item.id
                      ? "border-forest bg-forest text-white"
                      : "border-cream-dark bg-cream/50 text-ink hover:border-forest/40"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Prix */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 font-semibold text-muted">Budget :</span>
              {(
                [
                  { id: "all", label: "Tous les prix" },
                  { id: "under40", label: "< 40 €" },
                  { id: "40to80", label: "40 € – 80 €" },
                  { id: "over80", label: "> 80 €" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPriceFilter(item.id)}
                  className={cn(
                    "rounded-full border px-3 py-1 font-medium transition",
                    priceFilter === item.id
                      ? "border-terracotta bg-terracotta text-white"
                      : "border-cream-dark bg-cream/50 text-ink hover:border-terracotta/40"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Catégories (si multiples catégories présentes) */}
          {(uniqueCategories.length > 1 || hasActiveFilters) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              {uniqueCategories.length > 1 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 font-semibold text-muted">
                    Catégorie :
                  </span>
                  <button
                    type="button"
                    onClick={() => setCategoryFilter("all")}
                    className={cn(
                      "rounded-full border px-3 py-1 font-medium transition",
                      categoryFilter === "all"
                        ? "border-ink bg-ink text-white"
                        : "border-cream-dark bg-white text-muted hover:text-ink"
                    )}
                  >
                    Toutes
                  </button>
                  {uniqueCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={cn(
                        "rounded-full border px-3 py-1 font-medium transition",
                        categoryFilter === cat
                          ? "border-ink bg-ink text-white"
                          : "border-cream-dark bg-white text-muted hover:text-ink"
                      )}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              ) : (
                <div />
              )}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="font-semibold text-terracotta hover:underline"
                >
                  Réinitialiser ({filteredGifts.length}/{gifts.length})
                </button>
              )}
            </div>
          )}
        </div>

        {/* Liste des cadeaux filtrés (Carrousel horizontal ou Grille multi-colonnes) */}
        <div className="mt-5">
          {filteredGifts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-cream-dark bg-cream/40 px-4 py-10 text-center">
              <p className="text-sm font-medium text-ink">
                Aucun cadeau ne correspond à ces critères.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-3 rounded-lg bg-forest px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
              >
                Afficher tous les cadeaux ({gifts.length})
              </button>
            </div>
          ) : (
            <div
              ref={explorerView === "carousel" ? explorerTrackRef : undefined}
              className={cn(
                explorerView === "carousel"
                  ? "flex gap-4 overflow-x-auto pb-3 snap-x snap-mandatory scroll-smooth"
                  : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
              )}
            >
              {filteredGifts.map((gift) => {
                const realIdx = gifts.findIndex((g) => g.id === gift.id);
                const isSelected = realIdx === safeSelectedIndex;
                const gFundedAmount = gift.fundedAmount ?? 0;
                const gPct = Math.min(
                  100,
                  Math.round(
                    (gFundedAmount / Math.max(1, gift.price)) * 100
                  )
                );
                const gRemaining = Math.max(0, gift.price - gFundedAmount);
                const gFunded = gRemaining <= 0;

                return (
                  <button
                    key={gift.id}
                    type="button"
                    onClick={() => selectGiftAt(realIdx, true)}
                    className={cn(
                      "group flex flex-col rounded-xl border p-3.5 text-left transition-all",
                      explorerView === "carousel"
                        ? "w-[240px] shrink-0 snap-start sm:w-[285px]"
                        : "w-full",
                      isSelected
                        ? "border-forest bg-forest-soft/35 ring-2 ring-forest/25"
                        : "border-cream-dark bg-white hover:border-forest/45 hover:shadow-sm"
                    )}
                  >
                    <div className="relative h-36 w-full overflow-hidden rounded-lg bg-cream">
                      <SafeGiftImage
                        src={gift.imageUrl}
                        alt={gift.title}
                        fill
                        className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                      <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                        {isSelected && (
                          <span className="rounded-full bg-forest px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                            Sélectionné
                          </span>
                        )}
                        {gFunded ? (
                          <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-[10px] font-bold text-forest-ink shadow-xs">
                            100 % financé ✓
                          </span>
                        ) : (
                          <span className="rounded-full border border-cream-dark bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink shadow-xs">
                            Reste {formatEuro(gRemaining)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-1 flex-col justify-between">
                      <div>
                        <p className="line-clamp-1 text-[10px] font-bold uppercase tracking-wider text-terracotta">
                          {gift.category}
                        </p>
                        <h3 className="mt-0.5 line-clamp-2 font-serif text-base font-bold leading-snug text-ink">
                          {gift.title}
                        </h3>
                      </div>

                      <div className="mt-3">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="truncate text-muted">
                            {gift.merchant}
                          </span>
                          <span className="font-bold tabular-nums text-ink">
                            {formatEuro(gift.price)}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-cream-dark">
                          <div
                            className="h-full rounded-full bg-forest transition-all"
                            style={{ width: `${gPct}%` }}
                          />
                        </div>
                        <p className="mt-1 text-[11px] font-medium tabular-nums text-muted">
                          {gPct} % financés
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
