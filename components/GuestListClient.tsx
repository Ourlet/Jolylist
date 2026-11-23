"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  Filter,
  Gift as GiftIcon,
  Heart,
  LayoutGrid,
  MapPin,
  Rows3,
  ShieldCheck,
  Sparkles,
  Tag,
  Undo2,
  Wallet,
} from "lucide-react";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import type { ComparedOffer } from "@/lib/concierge";
import { resolveListTheme } from "@/lib/list-themes";
import type { GiftList, GiftSuggestion } from "@/lib/mock-data";
import { GUEST_TIP_PRESETS_CENTS } from "@/lib/pricing";
import { getSupabaseClient } from "@/lib/supabase";
import { cn, formatEuro } from "@/lib/utils";

interface GuestListClientProps {
  initialList: GiftList;
  isSupabaseList?: boolean;
}

type GuestGiftStatus = "available" | "reserved" | "purchased";
type StatusFilter = "all" | "available" | "taken";
type PriceFilter = "all" | "under40" | "40to80" | "over80";
type ExplorerView = "carousel" | "grid";

interface ShippingAddressInfo {
  fullName?: string;
  street?: string;
  postalCode?: string;
  city?: string;
  country?: string;
  phone?: string;
}

interface LocalReservationRecord {
  reservationId: string;
  cancelToken: string;
  guestName: string;
  selectedMerchant?: string | null;
  shippingAddress?: ShippingAddressInfo | null;
}

function getReservationStorageKey(giftId: string): string {
  return `cadeaubot_res_${giftId}`;
}

function resolveInitialGiftStatus(gift: GiftSuggestion): GuestGiftStatus {
  if (gift.status === "reserved" || gift.status === "purchased") {
    return gift.status;
  }
  if (gift.status === "available") {
    return "available";
  }
  return (gift.fundedAmount ?? 0) >= gift.price ? "purchased" : "available";
}

function buildDisplayOffers(gift: GiftSuggestion): ComparedOffer[] {
  if (Array.isArray(gift.comparedOffers) && gift.comparedOffers.length > 0) {
    return [...gift.comparedOffers].sort((a, b) => a.priceEuros - b.priceEuros);
  }
  return [
    {
      merchant: gift.merchant,
      priceEuros: gift.price,
      url: gift.externalUrl ?? null,
      inStock: true,
      isRecommended: true,
    },
  ];
}

export function GuestListClient({
  initialList,
  isSupabaseList = false,
}: GuestListClientProps) {
  const router = useRouter();
  const [selectedGiftIndex, setSelectedGiftIndex] = useState<number>(0);
  const [statusOverrides, setStatusOverrides] = useState<
    Record<string, GuestGiftStatus>
  >({});
  const [localReservations, setLocalReservations] = useState<
    Record<string, LocalReservationRecord>
  >({});

  // Formulaire de réservation anti-doublon
  const [guestName, setGuestName] = useState<string>("");
  const [guestMessage, setGuestMessage] = useState<string>("");
  const [selectedMerchant, setSelectedMerchant] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [updatingReservation, setUpdatingReservation] =
    useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedAddress, setCopiedAddress] = useState<boolean>(false);

  // Aperçu parent & retours pourboire
  const [isOwnerPreview, setIsOwnerPreview] = useState<boolean>(false);
  const [tipBanner, setTipBanner] = useState<
    "success" | "cancelled" | "demo_success" | null
  >(null);
  const [tipDismissed, setTipDismissed] = useState<boolean>(false);
  const [tipLoadingCents, setTipLoadingCents] = useState<number | null>(null);

  // Filtres & vue du catalogue en bas de page
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [priceFilter, setPriceFilter] = useState<PriceFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [explorerView, setExplorerView] = useState<ExplorerView>("carousel");

  const explorerTrackRef = useRef<HTMLDivElement | null>(null);
  const gifts = initialList.gifts;

  // Vérifier si l'utilisateur connecté est le parent propriétaire (bandeau aperçu)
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

  // Charger les réservations enregistrées localement + gérer ?tip=success|cancelled
  useEffect(() => {
    if (typeof window === "undefined") return;

    const loaded: Record<string, LocalReservationRecord> = {};
    for (const gift of initialList.gifts) {
      try {
        const raw = window.localStorage.getItem(
          getReservationStorageKey(gift.id)
        );
        if (!raw) continue;
        const parsed = JSON.parse(raw) as Partial<LocalReservationRecord>;
        if (parsed.reservationId && parsed.cancelToken) {
          loaded[gift.id] = {
            reservationId: parsed.reservationId,
            cancelToken: parsed.cancelToken,
            guestName: parsed.guestName || "Vous",
            selectedMerchant: parsed.selectedMerchant ?? null,
            shippingAddress: parsed.shippingAddress ?? null,
          };
        }
      } catch {
        // Ignorer un localStorage corrompu
      }
    }

    const params = new URLSearchParams(window.location.search);
    const tipStatus = params.get("tip");
    const giftParam = params.get("gift");
    const matchedIndex = giftParam
      ? initialList.gifts.findIndex((g) => g.id === giftParam)
      : -1;

    if (tipStatus === "success" || tipStatus === "cancelled") {
      params.delete("tip");
      params.delete("gift");
      params.delete("session_id");
      const query = params.toString();
      const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", nextUrl);
    }

    const frameId = window.requestAnimationFrame(() => {
      setLocalReservations(loaded);
      if (matchedIndex >= 0) {
        setSelectedGiftIndex(matchedIndex);
      }
      if (tipStatus === "success" || tipStatus === "cancelled") {
        setTipBanner(tipStatus);
      }
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [initialList.gifts]);

  const safeSelectedIndex =
    gifts.length === 0 ? 0 : Math.min(selectedGiftIndex, gifts.length - 1);
  const activeGift = gifts[safeSelectedIndex];

  const getGiftStatus = useMemo(() => {
    return (gift: GiftSuggestion): GuestGiftStatus =>
      statusOverrides[gift.id] ?? resolveInitialGiftStatus(gift);
  }, [statusOverrides]);

  const activeStatus: GuestGiftStatus = activeGift
    ? getGiftStatus(activeGift)
    : "available";
  const activeOffers = useMemo(
    () => (activeGift ? buildDisplayOffers(activeGift) : []),
    [activeGift]
  );
  const activeMyReservation = activeGift
    ? localReservations[activeGift.id] ?? null
    : null;

  const bestOfferPrice = useMemo(() => {
    if (!activeGift) return null;
    if (
      typeof activeGift.bestPriceEuros === "number" &&
      activeGift.bestPriceEuros > 0
    ) {
      return activeGift.bestPriceEuros;
    }
    const inStock = activeOffers.filter((o) => o.inStock !== false);
    return inStock[0]?.priceEuros ?? activeOffers[0]?.priceEuros ?? null;
  }, [activeGift, activeOffers]);

  const activeSavingsEuros =
    activeGift &&
    bestOfferPrice !== null &&
    bestOfferPrice < activeGift.price - 0.01
      ? Math.round((activeGift.price - bestOfferPrice) * 100) / 100
      : 0;

  const reservedGiftCount = useMemo(
    () => gifts.filter((g) => getGiftStatus(g) !== "available").length,
    [gifts, getGiftStatus]
  );
  const availableGiftCount = gifts.length - reservedGiftCount;

  const nextAvailableGiftIndex = useMemo(() => {
    if (gifts.length <= 1) return -1;
    for (let offset = 1; offset < gifts.length; offset += 1) {
      const idx = (safeSelectedIndex + offset) % gifts.length;
      const candidate = gifts[idx];
      if (candidate && getGiftStatus(candidate) === "available") {
        return idx;
      }
    }
    return -1;
  }, [gifts, safeSelectedIndex, getGiftStatus]);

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
      const st = getGiftStatus(gift);
      if (statusFilter === "available" && st !== "available") return false;
      if (statusFilter === "taken" && st === "available") return false;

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
  }, [gifts, statusFilter, priceFilter, categoryFilter, getGiftStatus]);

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
    setSelectedMerchant("");
    setErrorMsg(null);
    setCopiedAddress(false);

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

  function buildOfferHref(
    gift: GiftSuggestion,
    offer: ComparedOffer,
    offerIndex: number
  ): string | null {
    if (isSupabaseList) {
      const hasCompared =
        Array.isArray(gift.comparedOffers) && gift.comparedOffers.length > 0;
      if (!offer.url && !gift.externalUrl) return null;
      return hasCompared
        ? `/api/out?giftId=${encodeURIComponent(gift.id)}&offerIndex=${offerIndex}`
        : `/api/out?giftId=${encodeURIComponent(gift.id)}`;
    }
    return offer.url && offer.url.startsWith("https://") ? offer.url : null;
  }

  async function handleReserveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeGift) return;

    const cleanName = guestName.trim();
    if (!cleanName) {
      setErrorMsg("Veuillez saisir votre prénom pour éviter tout doublon.");
      return;
    }

    const chosenMerchant =
      selectedMerchant.trim() ||
      activeOffers[0]?.merchant ||
      activeGift.merchant;

    setErrorMsg(null);
    setSubmitting(true);

    try {
      if (isSupabaseList) {
        const res = await fetch("/api/reservations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            giftId: activeGift.id,
            guestName: cleanName,
            guestMessage: guestMessage.trim() || undefined,
            selectedMerchant: chosenMerchant,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          code?: string;
          error?: string;
          reservationId?: string;
          cancelToken?: string;
          shippingAddress?: ShippingAddressInfo | null;
        };

        if (!res.ok || !data.ok || !data.reservationId || !data.cancelToken) {
          if (res.status === 409) {
            setStatusOverrides((prev) => ({
              ...prev,
              [activeGift.id]: "reserved",
            }));
            router.refresh();
          }
          throw new Error(
            data.error || "Impossible de réserver ce cadeau pour le moment."
          );
        }

        const record: LocalReservationRecord = {
          reservationId: data.reservationId,
          cancelToken: data.cancelToken,
          guestName: cleanName,
          selectedMerchant: chosenMerchant,
          shippingAddress: data.shippingAddress ?? null,
        };
        try {
          window.localStorage.setItem(
            getReservationStorageKey(activeGift.id),
            JSON.stringify(record)
          );
        } catch {
          // Stockage local optionnel
        }

        setLocalReservations((prev) => ({ ...prev, [activeGift.id]: record }));
        setStatusOverrides((prev) => ({
          ...prev,
          [activeGift.id]: "reserved",
        }));
        setGuestMessage("");
        setTipDismissed(false);
        router.refresh();
        return;
      }

      // Mode démonstration interactif (sans écriture Supabase)
      const demoRecord: LocalReservationRecord = {
        reservationId: `demo-res-${Date.now()}`,
        cancelToken: "demo-token",
        guestName: cleanName,
        selectedMerchant: chosenMerchant,
        shippingAddress: initialList.shareShippingOnReserve
          ? {
              fullName: "Famille de Léo",
              street: "12 rue des Lilas",
              postalCode: "69003",
              city: "Lyon",
              country: "France",
            }
          : null,
      };
      try {
        window.localStorage.setItem(
          getReservationStorageKey(activeGift.id),
          JSON.stringify(demoRecord)
        );
      } catch {
        // Ignorer en mode démo
      }
      setLocalReservations((prev) => ({
        ...prev,
        [activeGift.id]: demoRecord,
      }));
      setStatusOverrides((prev) => ({
        ...prev,
        [activeGift.id]: "reserved",
      }));
      setGuestMessage("");
      setTipDismissed(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Impossible d'enregistrer votre réservation."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateReservation(action: "cancel" | "mark_purchased") {
    if (!activeGift || !activeMyReservation) return;
    setErrorMsg(null);
    setUpdatingReservation(true);

    try {
      if (isSupabaseList) {
        const res = await fetch("/api/reservations", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            giftId: activeGift.id,
            action,
            cancelToken: activeMyReservation.cancelToken,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          giftStatus?: GuestGiftStatus;
        };

        if (!res.ok || !data.ok) {
          throw new Error(
            data.error || "Impossible de mettre à jour la réservation."
          );
        }
      }

      if (action === "cancel") {
        try {
          window.localStorage.removeItem(
            getReservationStorageKey(activeGift.id)
          );
        } catch {
          // Ignorer
        }
        setLocalReservations((prev) => {
          const next = { ...prev };
          delete next[activeGift.id];
          return next;
        });
        setStatusOverrides((prev) => ({
          ...prev,
          [activeGift.id]: "available",
        }));
      } else {
        setStatusOverrides((prev) => ({
          ...prev,
          [activeGift.id]: "purchased",
        }));
      }

      if (isSupabaseList) {
        router.refresh();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Erreur lors de la mise à jour de votre réservation."
      );
    } finally {
      setUpdatingReservation(false);
    }
  }

  async function handleGuestTip(amountCents: number) {
    if (!activeGift) return;
    setErrorMsg(null);
    setTipLoadingCents(amountCents);

    try {
      if (!isSupabaseList) {
        setTipBanner("demo_success");
        setTipDismissed(true);
        return;
      }

      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkoutType: "guest_tip",
          listId: initialList.id,
          listSlug: initialList.slug,
          giftId: activeGift.id,
          amountCents,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        checkoutUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.checkoutUrl) {
        throw new Error(
          data.error || "Impossible d'ouvrir le paiement de soutien."
        );
      }
      window.location.assign(data.checkoutUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Impossible d'initialiser le soutien."
      );
    } finally {
      setTipLoadingCents(null);
    }
  }

  async function handleCopyAddress(addr: ShippingAddressInfo) {
    const lines = [
      addr.fullName,
      addr.street,
      [addr.postalCode, addr.city].filter(Boolean).join(" "),
      addr.country,
      addr.phone ? `Tél : ${addr.phone}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(lines);
      setCopiedAddress(true);
      window.setTimeout(() => setCopiedAddress(false), 2500);
    } catch {
      // Presse-papiers indisponible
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

  const hasValidExternalPot =
    Boolean(initialList.isPremium) &&
    typeof initialList.externalPotUrl === "string" &&
    initialList.externalPotUrl.startsWith("https://");

  const activeTheme = resolveListTheme(
    initialList.isPremium ? initialList.themePreset : "classic"
  );
  const customWelcomeMessage = initialList.isPremium
    ? initialList.welcomeMessage?.trim() || null
    : null;
  const customCoverImageUrl = initialList.isPremium
    ? initialList.coverImageUrl?.trim() || null
    : null;
  const showCustomHeroBanner =
    Boolean(initialList.isPremium) &&
    (activeTheme.id !== "classic" ||
      Boolean(customWelcomeMessage) ||
      Boolean(customCoverImageUrl));

  return (
    <div
      id="gift-focus-top"
      className="mx-auto w-full min-w-0 max-w-6xl scroll-mt-24 px-3 py-5 sm:px-4 sm:py-10"
    >
      {showCustomHeroBanner && (
        <section
          className={cn(
            "mb-6 overflow-hidden rounded-2xl border p-5 shadow-editorial sm:p-7",
            activeTheme.bannerClass
          )}
        >
          <div className="grid items-center gap-5 md:grid-cols-12">
            <div
              className={cn(
                "flex flex-col gap-3",
                customCoverImageUrl ? "md:col-span-8" : "md:col-span-12"
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider",
                    activeTheme.badgeClass
                  )}
                >
                  <Sparkles className="h-3 w-3" />
                  {initialList.occasion} • {initialList.eventDateLabel}
                </span>
              </div>

              <h1
                className={cn(
                  "font-serif text-2xl font-bold leading-tight sm:text-3xl",
                  activeTheme.titleClass
                )}
              >
                {initialList.title}
              </h1>

              {customWelcomeMessage ? (
                <blockquote
                  className={cn(
                    "rounded-xl border px-4 py-3 text-sm leading-relaxed",
                    activeTheme.quoteBgClass
                  )}
                >
                  « {customWelcomeMessage} »
                </blockquote>
              ) : (
                <p className={cn("text-sm leading-relaxed", activeTheme.textClass)}>
                  Choisissez un cadeau, réservez-le en un clic pour éviter tout
                  doublon, puis commandez directement chez le marchand au
                  meilleur prix.
                </p>
              )}
            </div>

            {customCoverImageUrl && (
              <div className="relative h-40 w-full overflow-hidden rounded-xl border border-white/25 bg-white/15 md:col-span-4 md:h-44">
                <SafeGiftImage
                  src={customCoverImageUrl}
                  alt={initialList.title}
                  fill
                  className="object-cover"
                />
              </div>
            )}
          </div>
        </section>
      )}
      {isOwnerPreview && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-forest/25 bg-forest-soft/75 px-4 py-2.5 text-xs text-forest-ink">
          <span className="inline-flex items-center gap-2 font-medium">
            <Eye className="h-4 w-4 shrink-0 text-forest" />
            Aperçu Vue Invité — Vous voyez cette liste exactement comme vos
            proches.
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

      {tipBanner === "success" && (
        <div className="mb-4 rounded-xl border border-forest/30 bg-forest-soft/80 px-4 py-3 text-xs text-forest-ink">
          <p className="font-semibold">
            Merci infiniment pour votre soutien à CadeauBot ✓
          </p>
          <p className="mt-0.5 opacity-90">
            Votre pourboire facultatif aide à maintenir la plateforme 100 %
            gratuite et sans publicité intrusive pour les familles.
          </p>
        </div>
      )}

      {tipBanner === "demo_success" && (
        <div className="mb-4 rounded-xl border border-forest/30 bg-forest-soft/80 px-4 py-3 text-xs text-forest-ink">
          <p className="font-semibold">
            Merci pour votre test de soutien (mode démonstration) ✓
          </p>
          <p className="mt-0.5 opacity-90">
            Sur une liste réelle, ce clic ouvre un paiement Stripe facultatif et
            sécurisé.
          </p>
        </div>
      )}

      {tipBanner === "cancelled" && (
        <div className="mb-4 rounded-xl border border-cream-dark bg-white px-4 py-2.5 text-xs text-muted">
          Soutien annulé : aucun montant n&apos;a été débité. Votre réservation
          reste bien enregistrée.
        </div>
      )}

      {/* ZONE HAUTE : Focus cadeau + Comparateur IA (gauche) | Réservation anti-doublon (droite) */}
      <div className="grid min-w-0 gap-5 sm:gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* COLONNE GAUCHE */}
        <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-cream-dark bg-white shadow-editorial lg:col-span-7">
          {/* Visuel + badges statut */}
          <div className="relative h-56 w-full bg-cream sm:h-72 md:h-80">
            <SafeGiftImage
              src={activeGift.imageUrl}
              alt={activeGift.title}
              fill
              className="object-cover"
            />

            <div className="absolute left-4 top-4 flex flex-wrap gap-2">
              {activeStatus === "purchased" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-forest px-3 py-1 text-xs font-semibold text-white shadow-sm">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Offert ✓
                </span>
              ) : activeStatus === "reserved" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-terracotta px-3 py-1 text-xs font-semibold text-white shadow-sm">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Déjà réservé
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-forest/25 bg-white/95 px-3 py-1 text-xs font-semibold text-forest-ink shadow-sm backdrop-blur">
                  <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                  Disponible
                </span>
              )}

              {activeSavingsEuros > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-forest px-3 py-1 text-xs font-bold text-white shadow-sm">
                  <Tag className="h-3 w-3" />
                  Économie IA : -{formatEuro(activeSavingsEuros)}
                </span>
              )}
            </div>

            {gifts.length > 1 && (
              <span className="absolute right-4 top-4 rounded-full border border-cream-dark bg-white/95 px-3 py-1 text-xs font-semibold text-ink shadow-sm backdrop-blur">
                Cadeau {safeSelectedIndex + 1} / {gifts.length}
              </span>
            )}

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

          <div className="flex flex-1 flex-col justify-between p-4 sm:p-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-widest text-terracotta">
                  {initialList.title} • {activeGift.category}
                </p>
                <div className="flex items-baseline gap-2 tabular-nums">
                  {activeSavingsEuros > 0 && bestOfferPrice !== null ? (
                    <>
                      <span className="text-xs text-muted line-through">
                        {formatEuro(activeGift.price)}
                      </span>
                      <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-xs font-bold text-forest-ink">
                        dès {formatEuro(bestOfferPrice)}
                      </span>
                    </>
                  ) : (
                    <span className="rounded-full bg-cream px-2.5 py-0.5 text-xs font-semibold text-ink">
                      {formatEuro(activeGift.price)} indicatif
                    </span>
                  )}
                </div>
              </div>

              <h1 className="mt-2 font-serif text-2xl font-bold leading-tight text-ink sm:text-3xl">
                {activeGift.title}
              </h1>

              <p className="mt-2.5 text-sm leading-relaxed text-muted">
                {activeGift.whyIdeal}
              </p>

              {/* Bloc Comparateur IA & Achat Direct chez les marchands */}
              <div className="mt-6 rounded-xl border border-cream-dark bg-cream/55 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-forest-ink">
                    <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                    {activeOffers.length > 1
                      ? `Comparateur IA (${activeOffers.length} offres triées par prix)`
                      : "Où acheter ce cadeau"}
                  </span>
                  {activeSavingsEuros > 0 && (
                    <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-[11px] font-bold text-forest-ink">
                      -{formatEuro(activeSavingsEuros)} vs prix initial
                    </span>
                  )}
                </div>

                <div className="mt-3 space-y-2">
                  {activeOffers.map((offer, idx) => {
                    const href = buildOfferHref(activeGift, offer, idx);
                    const isCheapest = idx === 0 && activeOffers.length > 1;
                    return (
                      <div
                        key={`${offer.merchant}-${idx}`}
                        className={cn(
                          "flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white px-3.5 py-2.5 text-xs",
                          isCheapest
                            ? "border-forest/40 ring-1 ring-forest/15"
                            : "border-cream-dark"
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-ink">
                              {offer.merchant}
                            </span>
                            {isCheapest && (
                              <span className="rounded-full bg-forest-soft px-2 py-0.5 text-[10px] font-bold text-forest-ink">
                                Meilleur prix
                              </span>
                            )}
                            {offer.inStock === false && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                                Stock incertain
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] font-semibold tabular-nums text-forest">
                            {formatEuro(offer.priceEuros)}
                          </p>
                        </div>

                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="sponsored noopener noreferrer"
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                              isCheapest
                                ? "bg-forest text-white hover:opacity-95"
                                : "border border-cream-dark bg-cream/60 text-ink hover:border-forest hover:bg-white"
                            )}
                          >
                            <span>Acheter chez {offer.merchant}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        ) : (
                          <span className="text-[11px] text-muted">
                            Lien marchand non renseigné
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Transparence DGCCRF (Art. L111-7 C. conso) + EU AI Act */}
                <p className="mt-3 text-[11px] leading-relaxed text-muted">
                  Classement par prix total croissant (assisté par IA). Liens
                  partenaires affiliés sans surcoût pour vous. Vous réglez
                  directement sur le site du marchand, sans aucun frais sur
                  CadeauBot.
                </p>
              </div>
            </div>

            {gifts.length > 1 && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-cream-dark pt-4 text-xs">
                <span className="text-muted">
                  Liste de {initialList.childName} :{" "}
                  <strong className="font-semibold text-ink">
                    {reservedGiftCount} / {gifts.length}
                  </strong>{" "}
                  cadeaux réservés ou offerts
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

        {/* COLONNE DROITE : Réservation anti-doublon sans compte + pourboire facultatif */}
        <section className="flex min-w-0 flex-col rounded-2xl border border-cream-dark bg-white p-4 shadow-editorial sm:p-7 lg:col-span-5">
          {activeStatus === "available" ? (
            <>
              <div className="mb-4">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-3 py-1 text-[11px] font-bold text-forest-ink">
                  <ShieldCheck className="h-3.5 w-3.5 text-forest" />
                  100 % gratuit • Sans création de compte
                </span>
                <h2 className="mt-3 font-serif text-2xl font-bold text-ink">
                  Réserver ce cadeau
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Bloquez{" "}
                  <strong className="text-ink">{activeGift.title}</strong> pour
                  éviter qu&apos;un autre proche ne l&apos;achète en double,
                  puis commandez-le directement chez le marchand de votre choix.
                </p>
              </div>

              <form
                onSubmit={handleReserveSubmit}
                className="flex flex-1 flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="guest-name-input"
                      className="mb-1 block text-xs font-semibold text-ink"
                    >
                      Votre prénom *
                    </label>
                    <input
                      id="guest-name-input"
                      type="text"
                      required
                      maxLength={60}
                      value={guestName}
                      onChange={(e) => {
                        setGuestName(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="Ex : Tonton Marc"
                      className="w-full rounded-xl border border-cream-dark bg-white px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-forest"
                    />
                  </div>

                  {activeOffers.length > 1 && (
                    <div>
                      <label
                        htmlFor="guest-merchant-select"
                        className="mb-1 block text-xs font-semibold text-ink"
                      >
                        Marchand envisagé (optionnel)
                      </label>
                      <select
                        id="guest-merchant-select"
                        value={selectedMerchant || activeOffers[0]?.merchant || ""}
                        onChange={(e) => setSelectedMerchant(e.target.value)}
                        className="w-full rounded-xl border border-cream-dark bg-white px-3 py-2.5 text-sm text-ink outline-none transition focus:border-forest"
                      >
                        {activeOffers.map((offer, idx) => (
                          <option
                            key={`${offer.merchant}-${idx}`}
                            value={offer.merchant}
                          >
                            {offer.merchant} — {formatEuro(offer.priceEuros)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="guest-message-input"
                      className="mb-1 block text-xs font-semibold text-ink"
                    >
                      Petit mot privé aux parents (optionnel)
                    </label>
                    <textarea
                      id="guest-message-input"
                      rows={3}
                      maxLength={500}
                      value={guestMessage}
                      onChange={(e) => setGuestMessage(e.target.value)}
                      placeholder={`Joyeux moment à ${initialList.childName} ! (Visible uniquement par les parents)`}
                      className="w-full resize-none rounded-xl border border-cream-dark bg-white px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-forest"
                    />
                  </div>

                  <div className="rounded-xl border border-cream-dark bg-cream/55 p-3 text-[11px] leading-relaxed text-muted">
                    <p className="font-semibold text-ink">
                      Comment ça fonctionne ?
                    </p>
                    <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                      <li>Réservez le cadeau gratuitement en 10 secondes.</li>
                      <li>
                        Achetez-le sur le site marchand au meilleur prix trouvé.
                      </li>
                      <li>
                        Revenez (ou gardez cet onglet) pour confirmer
                        l&apos;achat ou annuler si besoin.
                      </li>
                    </ol>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2">
                  {errorMsg && (
                    <div className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-3 py-2 text-xs text-terracotta-ink">
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !guestName.trim()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-terracotta px-4 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <GiftIcon className="h-4 w-4" />
                    {submitting
                      ? "Réservation en cours..."
                      : "Réserver ce cadeau (gratuit)"}
                  </button>

                  <p className="text-center text-[11px] text-muted">
                    Votre prénom reste confidentiel sur la liste publique (visible
                    uniquement des parents).
                  </p>
                </div>
              </form>
            </>
          ) : activeMyReservation ? (
            /* RÉSERVÉ PAR CET INVITÉ (cancelToken en localStorage) */
            <div className="flex flex-1 flex-col justify-between gap-4">
              <div className="space-y-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-3 py-1 text-xs font-bold text-forest-ink">
                    <CheckCircle2 className="h-3.5 w-3.5 text-forest" />
                    {activeStatus === "purchased"
                      ? "Achat confirmé — merci !"
                      : "Réservé par vous — zéro doublon"}
                  </span>
                  <h2 className="mt-3 font-serif text-2xl font-bold text-ink">
                    {activeStatus === "purchased"
                      ? "Merci pour votre cadeau ✓"
                      : "Cadeau bloqué pour vous !"}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">
                    Réservation au nom de{" "}
                    <strong className="text-ink">
                      {activeMyReservation.guestName}
                    </strong>{" "}
                    pour <strong className="text-ink">{activeGift.title}</strong>.
                    Aucun autre proche ne peut plus le réserver.
                  </p>
                </div>

                {/* Adresse de livraison conditionnelle (si activée par les parents) */}
                {activeMyReservation.shippingAddress && (
                  <div className="rounded-xl border border-forest/25 bg-forest-soft/45 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-forest-ink">
                        <MapPin className="h-3.5 w-3.5 text-forest" />
                        Adresse de livraison des parents
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyAddress(
                            activeMyReservation.shippingAddress!
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-forest/30 bg-white px-2 py-1 text-[11px] font-semibold text-forest-ink hover:bg-forest-soft"
                      >
                        {copiedAddress ? (
                          <>
                            <Check className="h-3 w-3" />
                            Copiée
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copier
                          </>
                        )}
                      </button>
                    </div>
                    <p className="mt-2 leading-relaxed text-ink">
                      {activeMyReservation.shippingAddress.fullName && (
                        <>
                          <strong>
                            {activeMyReservation.shippingAddress.fullName}
                          </strong>
                          <br />
                        </>
                      )}
                      {activeMyReservation.shippingAddress.street && (
                        <>
                          {activeMyReservation.shippingAddress.street}
                          <br />
                        </>
                      )}
                      {[
                        activeMyReservation.shippingAddress.postalCode,
                        activeMyReservation.shippingAddress.city,
                      ]
                        .filter(Boolean)
                        .join(" ")}{" "}
                      {activeMyReservation.shippingAddress.country}
                      {activeMyReservation.shippingAddress.phone && (
                        <>
                          <br />
                          Tél : {activeMyReservation.shippingAddress.phone}
                        </>
                      )}
                    </p>
                  </div>
                )}

                {/* Rappel lien d'achat direct */}
                {(() => {
                  const chosenOfferIdx = activeOffers.findIndex(
                    (o) =>
                      o.merchant.toLowerCase() ===
                      (activeMyReservation.selectedMerchant ?? "").toLowerCase()
                  );
                  const idx = chosenOfferIdx >= 0 ? chosenOfferIdx : 0;
                  const targetOffer = activeOffers[idx];
                  const href = targetOffer
                    ? buildOfferHref(activeGift, targetOffer, idx)
                    : null;
                  if (!href || !targetOffer) return null;
                  return (
                    <a
                      href={href}
                      target="_blank"
                      rel="sponsored noopener noreferrer"
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
                    >
                      <span>
                        Commander chez {targetOffer.merchant} (
                        {formatEuro(targetOffer.priceEuros)})
                      </span>
                      <ExternalLink className="h-4 w-4 shrink-0" />
                    </a>
                  );
                })()}

                {/* Encart facultatif et non bloquant : Soutenir CadeauBot */}
                {!tipDismissed && (
                  <div className="rounded-xl border border-cream-dark bg-cream/60 p-3.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-ink">
                        <Heart className="mr-1 inline h-3.5 w-3.5 text-terracotta" />
                        {activeSavingsEuros > 0
                          ? `Notre IA vous a fait économiser ${formatEuro(activeSavingsEuros)} — soutenir CadeauBot ?`
                          : "Ce service sans doublon vous est utile ?"}
                      </p>
                      <button
                        type="button"
                        onClick={() => setTipDismissed(true)}
                        className="shrink-0 text-[11px] font-medium text-muted hover:text-ink"
                      >
                        Non merci
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">
                      100 % facultatif : un petit coup de pouce via Stripe pour
                      garder le service gratuit pour les familles.
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {GUEST_TIP_PRESETS_CENTS.map((cents) => (
                        <button
                          key={cents}
                          type="button"
                          disabled={tipLoadingCents !== null}
                          onClick={() => void handleGuestTip(cents)}
                          className="rounded-lg border border-terracotta/40 bg-white px-3 py-1.5 text-xs font-bold tabular-nums text-terracotta-ink transition hover:bg-terracotta hover:text-white disabled:opacity-60"
                        >
                          {tipLoadingCents === cents
                            ? "Ouverture..."
                            : `${(cents / 100).toFixed(0)} €`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {errorMsg && (
                  <div className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-3 py-2 text-xs text-terracotta-ink">
                    {errorMsg}
                  </div>
                )}
              </div>

              <div className="space-y-2 border-t border-cream-dark pt-3">
                {activeStatus === "reserved" && (
                  <button
                    type="button"
                    disabled={updatingReservation}
                    onClick={() => void handleUpdateReservation("mark_purchased")}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-forest/35 bg-forest-soft/75 px-4 py-2.5 text-xs font-bold text-forest-ink transition hover:bg-forest-soft disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {updatingReservation
                      ? "Enregistrement..."
                      : "J'ai bien acheté ce cadeau"}
                  </button>
                )}

                <button
                  type="button"
                  disabled={updatingReservation}
                  onClick={() => void handleUpdateReservation("cancel")}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-cream-dark bg-white px-4 py-2 text-xs font-semibold text-muted transition hover:border-terracotta/40 hover:text-terracotta-ink disabled:opacity-60"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Annuler ma réservation (libérer pour un autre proche)
                </button>
              </div>
            </div>
          ) : (
            /* RÉSERVÉ / OFFERT PAR UN AUTRE INVITÉ (anonymat strict) */
            <div className="flex flex-1 flex-col justify-between gap-5">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-3 py-1 text-xs font-bold text-forest-ink">
                  <CheckCircle2 className="h-3.5 w-3.5 text-forest" />
                  {activeStatus === "purchased"
                    ? "Déjà offert par un proche"
                    : "Déjà réservé par un proche — zéro doublon"}
                </span>
                <h2 className="mt-3 font-serif text-2xl font-bold text-ink">
                  Ce cadeau est déjà pris !
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  « <strong className="text-ink">{activeGift.title}</strong> » a
                  déjà été réservé par un autre proche afin d&apos;éviter tout
                  doublon pour{" "}
                  <strong className="text-ink">{initialList.childName}</strong>.
                </p>

                {nextAvailableGiftIndex !== -1 && (
                  <div className="mt-5 rounded-xl border border-forest/25 bg-forest-soft/45 p-4 text-xs">
                    <p className="font-bold uppercase tracking-wider text-forest-ink">
                      Prochain cadeau disponible
                    </p>
                    <p className="mt-1 font-serif text-base font-bold text-ink">
                      {gifts[nextAvailableGiftIndex]?.title}
                    </p>
                    <p className="mt-0.5 text-muted">
                      {gifts[nextAvailableGiftIndex]?.merchant} •{" "}
                      <strong className="tabular-nums text-forest">
                        {formatEuro(gifts[nextAvailableGiftIndex]?.price ?? 0)}
                      </strong>
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                {nextAvailableGiftIndex !== -1 && (
                  <button
                    type="button"
                    onClick={() => selectGiftAt(nextAvailableGiftIndex)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
                  >
                    <GiftIcon className="h-4 w-4" />
                    Voir un autre cadeau disponible →
                  </button>
                )}

                <a
                  href="#catalogue-cadeaux"
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-cream-dark bg-cream/60 px-4 py-2.5 text-xs font-semibold text-ink transition hover:border-forest hover:bg-white"
                >
                  Explorer les {availableGiftCount} cadeau
                  {availableGiftCount > 1 ? "x" : ""} disponible
                  {availableGiftCount > 1 ? "s" : ""}
                  <ArrowDown className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* ZONE BASSE : Explorateur / Carrousel filtrable */}
      <section
        id="catalogue-cadeaux"
        className="mt-8 w-full min-w-0 scroll-mt-24 overflow-hidden rounded-2xl border border-cream-dark bg-white p-4 shadow-editorial sm:mt-10 sm:p-7"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-terracotta">
              Explorer toute la liste
            </p>
            <h2 className="mt-1 font-serif text-2xl font-bold text-ink">
              Choisir un cadeau de {initialList.childName} ({gifts.length})
            </h2>
            <p className="mt-1 text-xs text-muted">
              Filtrez par disponibilité, budget ou univers puis sélectionnez un
              cadeau pour le réserver gratuitement.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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

        {/* Barre de filtres */}
        <div className="mt-5 space-y-3 border-y border-cream-dark py-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1 font-semibold text-muted">
                <Filter className="h-3 w-3" />
                Statut :
              </span>
              {(
                [
                  { id: "all", label: `Tous (${gifts.length})` },
                  {
                    id: "available",
                    label: `Disponibles (${availableGiftCount})`,
                  },
                  {
                    id: "taken",
                    label: `Réservés / Offerts (${reservedGiftCount})`,
                  },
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

        {/* Liste des cadeaux filtrés */}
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
                  ? "flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3 scroll-smooth"
                  : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
              )}
            >
              {filteredGifts.map((gift) => {
                const realIdx = gifts.findIndex((g) => g.id === gift.id);
                const isSelected = realIdx === safeSelectedIndex;
                const gStatus = getGiftStatus(gift);
                const gMine = Boolean(localReservations[gift.id]);
                const gOffers = buildDisplayOffers(gift);
                const gBest =
                  typeof gift.bestPriceEuros === "number" &&
                  gift.bestPriceEuros > 0
                    ? gift.bestPriceEuros
                    : gOffers[0]?.priceEuros ?? gift.price;
                const gSaved =
                  gBest < gift.price - 0.01
                    ? Math.round((gift.price - gBest) * 100) / 100
                    : 0;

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
                        {gStatus === "purchased" ? (
                          <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-[10px] font-bold text-forest-ink shadow-xs">
                            Offert ✓
                          </span>
                        ) : gStatus === "reserved" ? (
                          <span className="rounded-full bg-terracotta-soft px-2.5 py-0.5 text-[10px] font-bold text-terracotta-ink shadow-xs">
                            {gMine ? "Réservé par vous" : "Déjà réservé"}
                          </span>
                        ) : gSaved > 0 ? (
                          <span className="rounded-full bg-forest px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                            -{formatEuro(gSaved)} IA
                          </span>
                        ) : (
                          <span className="rounded-full border border-cream-dark bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-ink shadow-xs">
                            Disponible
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

                      <div className="mt-3 flex items-baseline justify-between gap-2 text-xs">
                        <span className="truncate text-muted">
                          {gOffers[0]?.merchant ?? gift.merchant}
                        </span>
                        <span className="font-bold tabular-nums text-ink">
                          {gSaved > 0
                            ? `dès ${formatEuro(gBest)}`
                            : formatEuro(gift.price)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* BANDEAU CAGNOTTE EXTERNE (uniquement si Pass Liste Magique actif et URL valide) */}
      {hasValidExternalPot && initialList.externalPotUrl && (
        <section className="mt-6 rounded-2xl border border-cream-dark bg-white p-4 shadow-editorial sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-forest-soft text-forest">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-ink">
                  Vous préférez participer librement à la cagnotte des parents ?
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  Les parents ont lié leur propre lien externe (Twint,
                  PayPal.me, Wero ou Lydia) hors CadeauBot.
                </p>
              </div>
            </div>
            <a
              href={initialList.externalPotUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-forest bg-forest-soft/75 px-4 py-2.5 text-xs font-bold text-forest-ink transition hover:bg-forest hover:text-white"
            >
              <span>Ouvrir la cagnotte des parents</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </section>
      )}
    </div>
  );
}
