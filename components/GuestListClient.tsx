"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  CalendarHeart,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  Filter,
  Gift as GiftIcon,
  LayoutGrid,
  MapPin,
  QrCode,
  Rows3,
  ShieldCheck,
  Sparkles,
  Tag,
  Undo2,
  Users,
  Wallet,
} from "lucide-react";
import { ListThemeBanner } from "@/components/ListThemeBanner";
import { QrCodeSvg } from "@/components/QrCodeSvg";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import type { ComparedOffer } from "@/lib/concierge";
import { resolveThemeStyleAccent } from "@/lib/list-themes";
import type { GiftList, GiftSuggestion } from "@/lib/mock-data";
import { buildSepaEpcQrPayload, hasEventPackAccess } from "@/lib/payment-direct";
import { getSupabaseClient } from "@/lib/supabase";
import { cn, formatEuro } from "@/lib/utils";

interface GuestListClientProps {
  initialList: GiftList;
  isSupabaseList?: boolean;
}

type GuestGiftStatus =
  | "available"
  | "funding"
  | "reserved"
  | "funded"
  | "purchased";
type StatusFilter = "all" | "available" | "taken";
type PriceFilter = "all" | "under40" | "40to80" | "over80";
type ExplorerView = "carousel" | "grid";
type PartialPaymentMethod = "bank_transfer" | "twint_wero" | "external_pot";
type GuestActionTab = "full" | "partial";

interface ShippingAddressInfo {
  fullName?: string;
  street?: string;
  postalCode?: string;
  city?: string;
  country?: string;
  phone?: string;
}

interface DirectPaymentInstructions {
  bankTransfer?: {
    beneficiary: string;
    iban: string;
    ibanFormatted: string;
    bic: string | null;
    sepaQrPayload: string;
  };
  twintPhone?: string;
  weroContact?: string;
  externalPot?: {
    url: string;
    label: string;
  };
  shippingAddress?: ShippingAddressInfo | null;
}

interface ParticipationAllocation {
  participationId: string;
  giftId: string;
  giftTitle: string;
  allocatedCents: number;
  allocatedEuros: number;
  giftStatus: string;
}

interface LocalParticipationRecord {
  participationId: string;
  cancelToken: string;
  participationType: "full_reservation" | "partial_pledge";
  guestName: string;
  paymentReference: string;
  amountEuros: number;
  paymentMethod: "direct_purchase" | PartialPaymentMethod;
  selectedMerchant?: string | null;
  allocations?: ParticipationAllocation[];
  overflowCents?: number;
  directPaymentInstructions?: DirectPaymentInstructions | null;
  isLegacyReservation?: boolean;
}

function getParticipationStorageKey(giftId: string): string {
  return `cadeaubot_part_${giftId}`;
}

function getLegacyReservationStorageKey(giftId: string): string {
  return `cadeaubot_res_${giftId}`;
}

function resolveInitialGiftStatus(gift: GiftSuggestion): GuestGiftStatus {
  if (
    gift.status === "funding" ||
    gift.status === "reserved" ||
    gift.status === "funded" ||
    gift.status === "purchased"
  ) {
    return gift.status;
  }
  if ((gift.fundedCents ?? 0) > 0) {
    return (gift.fundedCents ?? 0) >= Math.round(gift.price * 100)
      ? "funded"
      : "funding";
  }
  return "available";
}

function resolveInitialFundedCents(gift: GiftSuggestion): number {
  if (typeof gift.fundedCents === "number" && gift.fundedCents >= 0) {
    return gift.fundedCents;
  }
  if (typeof gift.fundedAmount === "number" && gift.fundedAmount > 0) {
    return Math.round(gift.fundedAmount * 100);
  }
  return 0;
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

const QUICK_PLEDGE_AMOUNTS = [20, 30, 40, 50] as const;

export function GuestListClient({
  initialList,
  isSupabaseList = false,
}: GuestListClientProps) {
  const router = useRouter();
  const [selectedGiftIndex, setSelectedGiftIndex] = useState<number>(0);
  const [statusOverrides, setStatusOverrides] = useState<
    Record<string, GuestGiftStatus>
  >({});
  const [fundedCentsOverrides, setFundedCentsOverrides] = useState<
    Record<string, number>
  >({});
  const [localParticipations, setLocalParticipations] = useState<
    Record<string, LocalParticipationRecord>
  >({});
  const [newPledgeModeByGift, setNewPledgeModeByGift] = useState<
    Record<string, boolean>
  >({});

  // Choix d'onglet & formulaire Réservation / Participation directe
  const [actionTab, setActionTab] = useState<GuestActionTab>("full");
  const [guestName, setGuestName] = useState<string>("");
  const [guestEmail, setGuestEmail] = useState<string>("");
  const [guestMessage, setGuestMessage] = useState<string>("");
  const [selectedMerchant, setSelectedMerchant] = useState<string>("");
  const [pledgeAmountStr, setPledgeAmountStr] = useState<string>("30");
  const [selectedPaymentMethod, setSelectedPaymentMethod] =
    useState<PartialPaymentMethod>("bank_transfer");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [updatingParticipation, setUpdatingParticipation] =
    useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Module RSVP Invité (Pack Fête)
  const [rsvpOpen, setRsvpOpen] = useState<boolean>(false);
  const [rsvpGuestName, setRsvpGuestName] = useState<string>("");
  const [rsvpGuestEmail, setRsvpGuestEmail] = useState<string>("");
  const [rsvpAttending, setRsvpAttending] = useState<boolean>(true);
  const [rsvpAdults, setRsvpAdults] = useState<number>(1);
  const [rsvpChildren, setRsvpChildren] = useState<number>(1);
  const [rsvpAllergies, setRsvpAllergies] = useState<string>("");
  const [rsvpSubmitting, setRsvpSubmitting] = useState<boolean>(false);
  const [rsvpError, setRsvpError] = useState<string | null>(null);
  const [rsvpConfirmed, setRsvpConfirmed] = useState<{
    guestName: string;
    attending: boolean;
    adultsCount: number;
    childrenCount: number;
  } | null>(null);

  // Aperçu parent
  const [isOwnerPreview, setIsOwnerPreview] = useState<boolean>(false);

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

  // Charger les participations/réservations enregistrées localement (avec compatibilité clé V1)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const loaded: Record<string, LocalParticipationRecord> = {};
    for (const gift of initialList.gifts) {
      try {
        const rawV2 = window.localStorage.getItem(
          getParticipationStorageKey(gift.id)
        );
        if (rawV2) {
          const parsed = JSON.parse(rawV2) as Partial<LocalParticipationRecord>;
          if (parsed.participationId && parsed.cancelToken) {
            loaded[gift.id] = {
              participationId: parsed.participationId,
              cancelToken: parsed.cancelToken,
              participationType:
                parsed.participationType === "partial_pledge"
                  ? "partial_pledge"
                  : "full_reservation",
              guestName: parsed.guestName || "Vous",
              paymentReference: parsed.paymentReference || "CB-RESERVE",
              amountEuros:
                typeof parsed.amountEuros === "number"
                  ? parsed.amountEuros
                  : gift.price,
              paymentMethod: parsed.paymentMethod ?? "direct_purchase",
              selectedMerchant: parsed.selectedMerchant ?? null,
              allocations: Array.isArray(parsed.allocations)
                ? parsed.allocations
                : undefined,
              overflowCents: parsed.overflowCents ?? 0,
              directPaymentInstructions:
                parsed.directPaymentInstructions ?? null,
            };
            continue;
          }
        }

        const rawLegacy = window.localStorage.getItem(
          getLegacyReservationStorageKey(gift.id)
        );
        if (rawLegacy) {
          const parsedLegacy = JSON.parse(rawLegacy) as {
            reservationId?: string;
            cancelToken?: string;
            guestName?: string;
            selectedMerchant?: string | null;
            shippingAddress?: ShippingAddressInfo | null;
          };
          if (parsedLegacy.reservationId && parsedLegacy.cancelToken) {
            loaded[gift.id] = {
              participationId: parsedLegacy.reservationId,
              cancelToken: parsedLegacy.cancelToken,
              participationType: "full_reservation",
              guestName: parsedLegacy.guestName || "Vous",
              paymentReference: "CB-RESERVE",
              amountEuros: gift.price,
              paymentMethod: "direct_purchase",
              selectedMerchant: parsedLegacy.selectedMerchant ?? null,
              directPaymentInstructions: parsedLegacy.shippingAddress
                ? { shippingAddress: parsedLegacy.shippingAddress }
                : null,
              isLegacyReservation: true,
            };
          }
        }
      } catch {
        // Ignorer un localStorage corrompu
      }
    }

    const params = new URLSearchParams(window.location.search);
    const giftParam = params.get("gift");
    const matchedIndex = giftParam
      ? initialList.gifts.findIndex((g) => g.id === giftParam)
      : -1;

    const frameId = window.requestAnimationFrame(() => {
      setLocalParticipations(loaded);
      if (matchedIndex >= 0) {
        setSelectedGiftIndex(matchedIndex);
      }
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [initialList.gifts]);

  const availablePartialMethods = useMemo<PartialPaymentMethod[]>(() => {
    const methods: PartialPaymentMethod[] = [];
    if (initialList.hasBankTransfer) methods.push("bank_transfer");
    if (initialList.hasTwintWero) methods.push("twint_wero");
    if (initialList.hasExternalPot) methods.push("external_pot");
    return methods;
  }, [
    initialList.hasBankTransfer,
    initialList.hasTwintWero,
    initialList.hasExternalPot,
  ]);

  const canPartialFundList =
    Boolean(initialList.partialFundingEnabled) &&
    availablePartialMethods.length > 0;

  const effectivePaymentMethod: PartialPaymentMethod =
    availablePartialMethods.includes(selectedPaymentMethod)
      ? selectedPaymentMethod
      : (availablePartialMethods[0] ?? "bank_transfer");

  const safeSelectedIndex =
    gifts.length === 0 ? 0 : Math.min(selectedGiftIndex, gifts.length - 1);
  const activeGift = gifts[safeSelectedIndex];

  const getGiftStatus = useMemo(() => {
    return (gift: GiftSuggestion): GuestGiftStatus =>
      statusOverrides[gift.id] ?? resolveInitialGiftStatus(gift);
  }, [statusOverrides]);

  const getGiftFundedCents = useMemo(() => {
    return (gift: GiftSuggestion): number =>
      fundedCentsOverrides[gift.id] ?? resolveInitialFundedCents(gift);
  }, [fundedCentsOverrides]);

  const activeStatus: GuestGiftStatus = activeGift
    ? getGiftStatus(activeGift)
    : "available";
  const activeFundedCents = activeGift ? getGiftFundedCents(activeGift) : 0;
  const activeFundedEuros = Math.round(activeFundedCents) / 100;
  const activePriceCents = activeGift ? Math.round(activeGift.price * 100) : 0;
  const activeRemainingCents = Math.max(0, activePriceCents - activeFundedCents);
  const activeRemainingEuros = Math.round(activeRemainingCents) / 100;
  const activeFundedPct =
    activePriceCents > 0
      ? Math.min(100, Math.round((activeFundedCents / activePriceCents) * 100))
      : 0;

  const activeOffers = useMemo(
    () => (activeGift ? buildDisplayOffers(activeGift) : []),
    [activeGift]
  );
  const activeMyParticipation = activeGift
    ? localParticipations[activeGift.id] ?? null
    : null;
  const activeIsAddingAnother = activeGift
    ? Boolean(newPledgeModeByGift[activeGift.id])
    : false;

  const canFullReserveActive =
    activeStatus === "available" && activeFundedCents === 0;
  const activeEffectiveTab: GuestActionTab = !canPartialFundList
    ? "full"
    : !canFullReserveActive
      ? "partial"
      : actionTab;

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

  const takenGiftCount = useMemo(
    () =>
      gifts.filter((g) => {
        const st = getGiftStatus(g);
        return st === "reserved" || st === "funded" || st === "purchased";
      }).length,
    [gifts, getGiftStatus]
  );
  const openGiftCount = gifts.length - takenGiftCount;

  const nextAvailableGiftIndex = useMemo(() => {
    if (gifts.length <= 1) return -1;
    for (let offset = 1; offset < gifts.length; offset += 1) {
      const idx = (safeSelectedIndex + offset) % gifts.length;
      const candidate = gifts[idx];
      if (!candidate) continue;
      const st = getGiftStatus(candidate);
      if (st === "available" || (canPartialFundList && st === "funding")) {
        return idx;
      }
    }
    return -1;
  }, [gifts, safeSelectedIndex, getGiftStatus, canPartialFundList]);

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
      const isOpen = st === "available" || st === "funding";
      if (statusFilter === "available" && !isOpen) return false;
      if (statusFilter === "taken" && isOpen) return false;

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
    setCopiedField(null);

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
        ? `/api/out?giftId=${encodeURIComponent(gift.id)}&offerIndex=${offerIndex}&role=guest`
        : `/api/out?giftId=${encodeURIComponent(gift.id)}&role=guest`;
    }
    return offer.url && offer.url.startsWith("https://") ? offer.url : null;
  }

  async function copyValue(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(null), 2400);
    } catch {
      // Presse-papiers indisponible
    }
  }

  async function handleRsvpSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = rsvpGuestName.trim();
    if (!cleanName) {
      setRsvpError("Veuillez indiquer votre prénom/nom.");
      return;
    }
    setRsvpError(null);
    setRsvpSubmitting(true);

    try {
      if (isSupabaseList) {
        const res = await fetch("/api/rsvp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            listSlug: initialList.slug,
            guestName: cleanName,
            guestEmail: rsvpGuestEmail.trim() || undefined,
            attending: rsvpAttending,
            adultsCount: rsvpAttending ? rsvpAdults : 0,
            childrenCount: rsvpAttending ? rsvpChildren : 0,
            allergiesNotes: rsvpAllergies.trim() || undefined,
          }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          throw new Error(
            data.error || "Impossible d'enregistrer votre réponse RSVP."
          );
        }
      }

      setRsvpConfirmed({
        guestName: cleanName,
        attending: rsvpAttending,
        adultsCount: rsvpAttending ? rsvpAdults : 0,
        childrenCount: rsvpAttending ? rsvpChildren : 0,
      });
      setRsvpOpen(false);
    } catch (err) {
      setRsvpError(
        err instanceof Error
          ? err.message
          : "Erreur lors de l'envoi de votre présence."
      );
    } finally {
      setRsvpSubmitting(false);
    }
  }

  async function handleParticipationSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeGift) return;

    const cleanName = guestName.trim();
    if (!cleanName) {
      setErrorMsg("Veuillez saisir votre prénom pour éviter tout doublon.");
      return;
    }

    const parsedAmount = Number(pledgeAmountStr);
    if (
      activeEffectiveTab === "partial" &&
      (!Number.isFinite(parsedAmount) || parsedAmount < 1 || parsedAmount > 50_000)
    ) {
      setErrorMsg("Veuillez saisir un montant valide (minimum 1 €).");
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
        const res = await fetch("/api/participations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            listSlug: initialList.slug,
            giftId: activeGift.id,
            participationType:
              activeEffectiveTab === "partial"
                ? "partial_pledge"
                : "full_reservation",
            ...(activeEffectiveTab === "partial"
              ? { amountEuros: Math.round(parsedAmount * 100) / 100 }
              : {}),
            guestName: cleanName,
            guestEmail: guestEmail.trim() || undefined,
            guestMessage: guestMessage.trim() || undefined,
            paymentMethod:
              activeEffectiveTab === "partial"
                ? effectivePaymentMethod
                : "direct_purchase",
          }),
        });

        const data = (await res.json()) as {
          ok?: boolean;
          code?: string;
          error?: string;
          participationId?: string;
          paymentReference?: string;
          cancelToken?: string;
          participationType?: "full_reservation" | "partial_pledge";
          allocations?: ParticipationAllocation[];
          overflowCents?: number;
          directPaymentInstructions?: DirectPaymentInstructions;
        };

        if (
          !res.ok ||
          !data.ok ||
          !data.participationId ||
          !data.cancelToken ||
          !data.paymentReference
        ) {
          if (res.status === 409) {
            setStatusOverrides((prev) => ({
              ...prev,
              [activeGift.id]: "reserved",
            }));
            router.refresh();
          }
          throw new Error(
            data.error || "Impossible d'enregistrer votre participation."
          );
        }

        const allocations = data.allocations ?? [];
        const totalAllocatedCents =
          allocations.reduce((sum, a) => sum + a.allocatedCents, 0) ||
          (activeEffectiveTab === "partial"
            ? Math.round(parsedAmount * 100)
            : activePriceCents);

        const nextStatusMap: Record<string, GuestGiftStatus> = {};
        const nextCentsMap: Record<string, number> = {};

        for (const alloc of allocations) {
          const targetGift = gifts.find((g) => g.id === alloc.giftId);
          if (!targetGift) continue;
          const prevCents = getGiftFundedCents(targetGift);
          const updatedCents = prevCents + alloc.allocatedCents;
          nextCentsMap[alloc.giftId] = updatedCents;
          const targetPriceCents = Math.round(targetGift.price * 100);
          if (activeEffectiveTab === "full") {
            nextStatusMap[alloc.giftId] = "reserved";
          } else {
            nextStatusMap[alloc.giftId] =
              updatedCents >= targetPriceCents ? "funded" : "funding";
          }
        }

        if (Object.keys(nextCentsMap).length > 0) {
          setFundedCentsOverrides((prev) => ({ ...prev, ...nextCentsMap }));
        }
        if (Object.keys(nextStatusMap).length > 0) {
          setStatusOverrides((prev) => ({ ...prev, ...nextStatusMap }));
        }

        const record: LocalParticipationRecord = {
          participationId: data.participationId,
          cancelToken: data.cancelToken,
          participationType:
            data.participationType ??
            (activeEffectiveTab === "partial"
              ? "partial_pledge"
              : "full_reservation"),
          guestName: cleanName,
          paymentReference: data.paymentReference,
          amountEuros: Math.round(totalAllocatedCents) / 100,
          paymentMethod:
            activeEffectiveTab === "partial"
              ? effectivePaymentMethod
              : "direct_purchase",
          selectedMerchant: chosenMerchant,
          allocations,
          overflowCents: data.overflowCents ?? 0,
          directPaymentInstructions: data.directPaymentInstructions ?? null,
        };

        try {
          window.localStorage.setItem(
            getParticipationStorageKey(activeGift.id),
            JSON.stringify(record)
          );
        } catch {
          // Stockage local optionnel
        }

        setLocalParticipations((prev) => ({
          ...prev,
          [activeGift.id]: record,
        }));
        setNewPledgeModeByGift((prev) => ({
          ...prev,
          [activeGift.id]: false,
        }));
        setGuestMessage("");
        router.refresh();
        return;
      }

      // Mode démonstration interactif
      const demoRef = `CB-DEMO${String(Date.now()).slice(-2)}`;
      const amountCents =
        activeEffectiveTab === "partial"
          ? Math.round(parsedAmount * 100)
          : activePriceCents;
      const allocatedPrimaryCents =
        activeEffectiveTab === "partial"
          ? Math.min(amountCents, Math.max(0, activeRemainingCents || amountCents))
          : activePriceCents;
      const overflowCents = Math.max(0, amountCents - allocatedPrimaryCents);

      const demoAllocations: ParticipationAllocation[] = [
        {
          participationId: `demo-part-${Date.now()}`,
          giftId: activeGift.id,
          giftTitle: activeGift.title,
          allocatedCents: allocatedPrimaryCents,
          allocatedEuros: Math.round(allocatedPrimaryCents) / 100,
          giftStatus:
            activeEffectiveTab === "full"
              ? "reserved"
              : activeFundedCents + allocatedPrimaryCents >= activePriceCents
                ? "funded"
                : "funding",
        },
      ];

      const sepaQr =
        buildSepaEpcQrPayload({
          beneficiary: `${initialList.parentName} (Demo)`,
          iban: "FR7630006000011234567890189",
          bic: "AGRIFRPPXXX",
          amountEuros: Math.round(amountCents) / 100,
          reference: demoRef,
        }) ?? "";

      const demoInstructions: DirectPaymentInstructions = {
        ...(initialList.hasBankTransfer
          ? {
            bankTransfer: {
              beneficiary: `${initialList.parentName} (Démo)`,
              iban: "FR7630006000011234567890189",
              ibanFormatted: "FR76 3000 6000 0112 3456 7890 189",
              bic: "AGRIFRPPXXX",
              sepaQrPayload: sepaQr,
            },
          }
          : {}),
        ...(initialList.hasTwintWero
          ? {
            twintPhone: "+41 79 000 00 00 (Démo)",
            weroContact: "+33 6 00 00 00 00 (Démo)",
          }
          : {}),
        ...(initialList.hasExternalPot
          ? {
            externalPot: {
              url: "https://paypal.me/",
              label: initialList.externalPotLabel || "Cagnotte PayPal (Démo)",
            },
          }
          : {}),
        ...(activeEffectiveTab === "full" && initialList.shareShippingOnReserve
          ? {
            shippingAddress: {
              fullName: "Famille de Léo",
              street: "12 rue des Lilas",
              postalCode: "69003",
              city: "Lyon",
              country: "France",
            },
          }
          : {}),
      };

      const demoRecord: LocalParticipationRecord = {
        participationId: demoAllocations[0].participationId,
        cancelToken: "demo-token",
        participationType:
          activeEffectiveTab === "partial"
            ? "partial_pledge"
            : "full_reservation",
        guestName: cleanName,
        paymentReference: demoRef,
        amountEuros: Math.round(amountCents) / 100,
        paymentMethod:
          activeEffectiveTab === "partial"
            ? effectivePaymentMethod
            : "direct_purchase",
        selectedMerchant: chosenMerchant,
        allocations: demoAllocations,
        overflowCents,
        directPaymentInstructions: demoInstructions,
      };

      try {
        window.localStorage.setItem(
          getParticipationStorageKey(activeGift.id),
          JSON.stringify(demoRecord)
        );
      } catch {
        // Ignorer en mode démo
      }

      if (activeEffectiveTab === "partial") {
        const nextCents = activeFundedCents + allocatedPrimaryCents;
        setFundedCentsOverrides((prev) => ({
          ...prev,
          [activeGift.id]: nextCents,
        }));
        setStatusOverrides((prev) => ({
          ...prev,
          [activeGift.id]: nextCents >= activePriceCents ? "funded" : "funding",
        }));
      } else {
        setStatusOverrides((prev) => ({
          ...prev,
          [activeGift.id]: "reserved",
        }));
      }

      setLocalParticipations((prev) => ({
        ...prev,
        [activeGift.id]: demoRecord,
      }));
      setNewPledgeModeByGift((prev) => ({
        ...prev,
        [activeGift.id]: false,
      }));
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

  async function handleUpdateParticipation(action: "cancel" | "purchased") {
    if (!activeGift || !activeMyParticipation) return;
    setErrorMsg(null);
    setUpdatingParticipation(true);

    try {
      if (isSupabaseList) {
        const endpoint = activeMyParticipation.isLegacyReservation
          ? "/api/reservations"
          : "/api/participations";
        const payload = activeMyParticipation.isLegacyReservation
          ? {
            giftId: activeGift.id,
            action: action === "purchased" ? "mark_purchased" : "cancel",
            cancelToken: activeMyParticipation.cancelToken,
          }
          : {
            participationId: activeMyParticipation.participationId,
            status: action === "purchased" ? "purchased" : "cancelled",
            cancelToken: activeMyParticipation.cancelToken,
          };

        const res = await fetch(endpoint, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          giftStatus?: GuestGiftStatus;
          giftFundedCents?: number;
        };

        if (!res.ok || !data.ok) {
          throw new Error(
            data.error || "Impossible de mettre à jour votre participation."
          );
        }

        if (typeof data.giftFundedCents === "number") {
          setFundedCentsOverrides((prev) => ({
            ...prev,
            [activeGift.id]: data.giftFundedCents!,
          }));
        }
        if (data.giftStatus) {
          setStatusOverrides((prev) => ({
            ...prev,
            [activeGift.id]: data.giftStatus!,
          }));
        }
      } else {
        if (action === "cancel") {
          const subtractedCents =
            activeMyParticipation.allocations?.find(
              (a) => a.giftId === activeGift.id
            )?.allocatedCents ??
            Math.round(activeMyParticipation.amountEuros * 100);
          const nextCents =
            activeMyParticipation.participationType === "partial_pledge"
              ? Math.max(0, activeFundedCents - subtractedCents)
              : 0;
          setFundedCentsOverrides((prev) => ({
            ...prev,
            [activeGift.id]: nextCents,
          }));
          setStatusOverrides((prev) => ({
            ...prev,
            [activeGift.id]: nextCents > 0 ? "funding" : "available",
          }));
        } else {
          setStatusOverrides((prev) => ({
            ...prev,
            [activeGift.id]: "purchased",
          }));
        }
      }

      if (action === "cancel") {
        try {
          window.localStorage.removeItem(
            getParticipationStorageKey(activeGift.id)
          );
          window.localStorage.removeItem(
            getLegacyReservationStorageKey(activeGift.id)
          );
        } catch {
          // Ignorer
        }
        setLocalParticipations((prev) => {
          const next = { ...prev };
          delete next[activeGift.id];
          return next;
        });
        setNewPledgeModeByGift((prev) => ({
          ...prev,
          [activeGift.id]: false,
        }));
      }

      if (isSupabaseList) {
        router.refresh();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Erreur lors de la mise à jour de votre participation."
      );
    } finally {
      setUpdatingParticipation(false);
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
    await copyValue("address", lines);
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

  const hasEventPack = hasEventPackAccess(
    initialList.premiumTier,
    Boolean(initialList.isPremium)
  );
  const activeTheme = hasEventPack
    ? resolveThemeStyleAccent(initialList.themeStyle, initialList.themePreset)
    : resolveThemeStyleAccent("sage", "classic");

  const customWelcomeMessage = hasEventPack
    ? initialList.welcomeMessage?.trim() || null
    : null;
  const customCoverImageUrl = hasEventPack
    ? initialList.coverImageUrl?.trim() || null
    : null;
  const showCustomHeroBanner =
    hasEventPack &&
    (initialList.themeStyle !== "sage" ||
      activeTheme.id !== "classic" ||
      Boolean(customWelcomeMessage) ||
      Boolean(customCoverImageUrl));

  const parsedPledge = Number(pledgeAmountStr);
  const draftOverflowEuros =
    activeEffectiveTab === "partial" &&
      Number.isFinite(parsedPledge) &&
      parsedPledge > activeRemainingEuros &&
      activeRemainingEuros > 0
      ? Math.round((parsedPledge - activeRemainingEuros) * 100) / 100
      : 0;

  return (
    <div
      className={cn(
        "w-full flex-1",
        hasEventPack && activeTheme.pageSurfaceClass
      )}
    >
      <div
        id="gift-focus-top"
        className="mx-auto w-full min-w-0 max-w-6xl scroll-mt-24 px-3 py-5 sm:px-4 sm:py-10"
      >
        {showCustomHeroBanner && (
          <ListThemeBanner
            title={initialList.title}
            occasion={initialList.occasion}
            eventDateLabel={[
              initialList.eventDateLabel,
              initialList.eventTime,
              initialList.eventLocation,
            ]
              .filter(Boolean)
              .join(" • ")}
            themePreset={activeTheme.id}
            welcomeMessage={customWelcomeMessage}
            coverImageUrl={customCoverImageUrl}
          />
        )}

        {isOwnerPreview && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-forest/25 bg-forest-soft/75 px-4 py-2.5 text-xs text-forest-ink">
            <span className="inline-flex items-center gap-2 font-medium">
              <Eye className="h-4 w-4 shrink-0 text-forest" />
              Aperçu Vue Invité — Vous voyez cette liste exactement comme vos
              proches.
            </span>
            <Link
              href={`/dashboard/liste/${encodeURIComponent(initialList.id)}`}
              className="inline-flex items-center gap-1 font-bold text-forest hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Retour à la gestion de liste
            </Link>
          </div>
        )}

        {/* MODULE RSVP INVITÉ (Pack Fête activé) */}
        {initialList.rsvpEnabled && (
          <section className="mb-5 rounded-2xl border border-cream-dark bg-white p-4 shadow-editorial sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                    activeTheme.badgeClass
                  )}
                >
                  <CalendarHeart className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-ink">
                    Confirmer votre présence à la fête
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {[
                      initialList.eventDateLabel,
                      initialList.eventTime && `à ${initialList.eventTime}`,
                      initialList.eventLocation,
                    ]
                      .filter(Boolean)
                      .join(" • ") || "Indiquez aux parents si vous venez et signalez d'éventuelles allergies."}
                  </p>
                </div>
              </div>

              {!rsvpConfirmed && (
                <button
                  type="button"
                  onClick={() => setRsvpOpen((prev) => !prev)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition",
                    activeTheme.primaryButtonClass
                  )}
                >
                  <Users className="h-3.5 w-3.5" />
                  {rsvpOpen ? "Fermer le formulaire" : "Répondre à l'invitation"}
                </button>
              )}
            </div>

            {rsvpConfirmed && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-forest/25 bg-forest-soft/60 px-4 py-3 text-xs text-forest-ink">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-forest" />
                  Merci {rsvpConfirmed.guestName} !{" "}
                  {rsvpConfirmed.attending
                    ? `Présence confirmée (${rsvpConfirmed.adultsCount} adulte(s), ${rsvpConfirmed.childrenCount} enfant(s)).`
                    : "Votre absence a bien été transmise aux parents."}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRsvpConfirmed(null);
                    setRsvpOpen(true);
                  }}
                  className="font-semibold underline hover:opacity-80"
                >
                  Modifier ma réponse
                </button>
              </div>
            )}

            {rsvpOpen && !rsvpConfirmed && (
              <form
                onSubmit={handleRsvpSubmit}
                className="mt-4 grid gap-3 border-t border-cream-dark pt-4 text-xs sm:grid-cols-2"
              >
                <div>
                  <label
                    htmlFor="rsvp-name"
                    className="mb-1 block font-semibold text-ink"
                  >
                    Votre prénom / nom *
                  </label>
                  <input
                    id="rsvp-name"
                    type="text"
                    required
                    maxLength={80}
                    value={rsvpGuestName}
                    onChange={(e) => setRsvpGuestName(e.target.value)}
                    placeholder="Ex : Tata Sophie"
                    className="w-full rounded-lg border border-cream-dark px-3 py-2 text-xs outline-none focus:border-forest"
                  />
                </div>
                <div>
                  <label
                    htmlFor="rsvp-email"
                    className="mb-1 block font-semibold text-ink"
                  >
                    E-mail (optionnel)
                  </label>
                  <input
                    id="rsvp-email"
                    type="email"
                    maxLength={120}
                    value={rsvpGuestEmail}
                    onChange={(e) => setRsvpGuestEmail(e.target.value)}
                    placeholder="sophie@exemple.fr"
                    className="w-full rounded-lg border border-cream-dark px-3 py-2 text-xs outline-none focus:border-forest"
                  />
                </div>

                <div className="flex flex-wrap gap-2 sm:col-span-2">
                  <button
                    type="button"
                    onClick={() => setRsvpAttending(true)}
                    className={cn(
                      "rounded-lg border px-3 py-2 font-semibold transition",
                      rsvpAttending
                        ? "border-forest bg-forest-soft text-forest-ink"
                        : "border-cream-dark bg-white text-muted"
                    )}
                  >
                    ✓ Oui, nous serons présents
                  </button>
                  <button
                    type="button"
                    onClick={() => setRsvpAttending(false)}
                    className={cn(
                      "rounded-lg border px-3 py-2 font-semibold transition",
                      !rsvpAttending
                        ? "border-terracotta bg-terracotta-soft text-terracotta-ink"
                        : "border-cream-dark bg-white text-muted"
                    )}
                  >
                    ✗ Désolé, nous ne pourrons pas venir
                  </button>
                </div>

                {rsvpAttending && (
                  <>
                    <div>
                      <label
                        htmlFor="rsvp-adults"
                        className="mb-1 block font-semibold text-ink"
                      >
                        Nombre d&apos;adultes
                      </label>
                      <input
                        id="rsvp-adults"
                        type="number"
                        min={0}
                        max={20}
                        value={rsvpAdults}
                        onChange={(e) =>
                          setRsvpAdults(
                            Math.max(0, Math.min(20, Number(e.target.value) || 0))
                          )
                        }
                        className="w-full rounded-lg border border-cream-dark px-3 py-2 text-xs outline-none focus:border-forest"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="rsvp-children"
                        className="mb-1 block font-semibold text-ink"
                      >
                        Nombre d&apos;enfants
                      </label>
                      <input
                        id="rsvp-children"
                        type="number"
                        min={0}
                        max={20}
                        value={rsvpChildren}
                        onChange={(e) =>
                          setRsvpChildren(
                            Math.max(0, Math.min(20, Number(e.target.value) || 0))
                          )
                        }
                        className="w-full rounded-lg border border-cream-dark px-3 py-2 text-xs outline-none focus:border-forest"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="rsvp-allergies"
                        className="mb-1 block font-semibold text-ink"
                      >
                        Allergies ou régimes alimentaires (optionnel)
                      </label>
                      <input
                        id="rsvp-allergies"
                        type="text"
                        maxLength={500}
                        value={rsvpAllergies}
                        onChange={(e) => setRsvpAllergies(e.target.value)}
                        placeholder="Ex : sans arachides, intolérance lactose…"
                        className="w-full rounded-lg border border-cream-dark px-3 py-2 text-xs outline-none focus:border-forest"
                      />
                    </div>
                  </>
                )}

                {rsvpError && (
                  <p className="rounded-lg bg-terracotta-soft px-3 py-2 text-xs font-semibold text-terracotta-ink sm:col-span-2">
                    {rsvpError}
                  </p>
                )}

                <div className="flex justify-end sm:col-span-2">
                  <button
                    type="submit"
                    disabled={rsvpSubmitting || !rsvpGuestName.trim()}
                    className="rounded-lg bg-forest px-5 py-2 font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {rsvpSubmitting
                      ? "Envoi..."
                      : "Envoyer ma réponse aux parents"}
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

        {/* ZONE HAUTE : Focus cadeau + Comparateur IA (gauche) | Actions Invité (droite) */}
        <div className="grid min-w-0 gap-5 sm:gap-6 lg:grid-cols-12 lg:items-stretch">
          {/* COLONNE GAUCHE */}
          <section
            className={cn(
              "flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-white shadow-editorial lg:col-span-7",
              hasEventPack
                ? activeTheme.cardAccentBorderClass
                : "border-cream-dark"
            )}
          >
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
                ) : activeStatus === "funded" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-forest px-3 py-1 text-xs font-semibold text-white shadow-sm">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Financé à 100 % ✓
                  </span>
                ) : activeStatus === "funding" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-3 py-1 text-xs font-semibold text-white shadow-sm">
                    <Wallet className="h-3.5 w-3.5" />
                    Cagnotte en cours ({activeFundedPct} %)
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

                {/* Jauge de participation partielle si engagée */}
                {(activeFundedCents > 0 ||
                  activeStatus === "funding" ||
                  activeStatus === "funded") && (
                    <div className="mt-4 rounded-xl border border-forest/25 bg-forest-soft/45 p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-forest-ink">
                          Participations directes enregistrées :{" "}
                          {formatEuro(activeFundedEuros)} /{" "}
                          {formatEuro(activeGift.price)}
                        </span>
                        <span className="font-semibold tabular-nums text-forest">
                          {activeRemainingEuros > 0
                            ? `Reste ${formatEuro(activeRemainingEuros)}`
                            : "Objectif atteint (100 %) ✓"}
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white">
                        <div
                          className="h-full rounded-full bg-forest transition-all duration-300"
                          style={{ width: `${activeFundedPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                {/* Bloc Comparateur IA & Achat Direct chez les marchands */}
                <div className="mt-6 rounded-xl border border-cream-dark bg-cream/55 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-forest-ink">
                      <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                      {activeOffers.length > 1
                        ? `Comparateur de prix (${activeOffers.length} marchands)`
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
                              <span>Voir / Acheter chez {offer.merchant}</span>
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
                    Classement par prix total croissant (comparaison assistée par
                    IA). Liens partenaires affiliés sans surcoût pour vous : vous
                    commandez directement chez le marchand.
                  </p>
                </div>
              </div>

              {gifts.length > 1 && (
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-cream-dark pt-4 text-xs">
                  <span className="text-muted">
                    Liste de {initialList.childName} :{" "}
                    <strong className="font-semibold text-ink">
                      {takenGiftCount} / {gifts.length}
                    </strong>{" "}
                    cadeaux réservés ou financés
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

          {/* COLONNE DROITE : Réservation anti-doublon / Participation partielle / Instructions */}
          <section
            className={cn(
              "flex min-w-0 flex-col rounded-2xl border bg-white p-4 shadow-editorial sm:p-7 lg:col-span-5",
              hasEventPack
                ? activeTheme.cardAccentBorderClass
                : "border-cream-dark"
            )}
          >
            {activeMyParticipation && !activeIsAddingAnother ? (
              /* ÉCRAN CONFIRMATION & INSTRUCTIONS DE PAIEMENT DIRECT */
              <div className="flex flex-1 flex-col justify-between gap-4">
                <div className="space-y-4">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-3 py-1 text-xs font-bold text-forest-ink">
                      <CheckCircle2 className="h-3.5 w-3.5 text-forest" />
                      {activeMyParticipation.participationType ===
                        "full_reservation"
                        ? activeStatus === "purchased"
                          ? "Achat confirmé — merci !"
                          : "Réservé par vous — zéro doublon"
                        : "Participation enregistrée — 0 % frais"}
                    </span>
                    <h2 className="mt-3 font-serif text-2xl font-bold text-ink">
                      {activeMyParticipation.participationType ===
                        "full_reservation"
                        ? activeStatus === "purchased"
                          ? "Merci pour votre cadeau ✓"
                          : "Cadeau bloqué pour vous !"
                        : `Merci ${activeMyParticipation.guestName} (${formatEuro(activeMyParticipation.amountEuros)})`}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      Référence :{" "}
                      <strong className="font-mono text-ink">
                        {activeMyParticipation.paymentReference}
                      </strong>{" "}
                      • Cadeau :{" "}
                      <strong className="text-ink">{activeGift.title}</strong>.
                    </p>
                  </div>

                  {activeMyParticipation.participationType ===
                    "full_reservation" ? (
                    <>
                      {/* Adresse postale conditionnelle (si activée par les parents) */}
                      {activeMyParticipation.directPaymentInstructions
                        ?.shippingAddress && (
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
                                    activeMyParticipation
                                      .directPaymentInstructions!.shippingAddress!
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-forest/30 bg-white px-2 py-1 text-[11px] font-semibold text-forest-ink hover:bg-forest-soft"
                              >
                                {copiedField === "address" ? (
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
                              {activeMyParticipation.directPaymentInstructions
                                .shippingAddress.fullName && (
                                  <>
                                    <strong>
                                      {
                                        activeMyParticipation
                                          .directPaymentInstructions.shippingAddress
                                          .fullName
                                      }
                                    </strong>
                                    <br />
                                  </>
                                )}
                              {activeMyParticipation.directPaymentInstructions
                                .shippingAddress.street && (
                                  <>
                                    {
                                      activeMyParticipation
                                        .directPaymentInstructions.shippingAddress
                                        .street
                                    }
                                    <br />
                                  </>
                                )}
                              {[
                                activeMyParticipation.directPaymentInstructions
                                  .shippingAddress.postalCode,
                                activeMyParticipation.directPaymentInstructions
                                  .shippingAddress.city,
                              ]
                                .filter(Boolean)
                                .join(" ")}{" "}
                              {
                                activeMyParticipation.directPaymentInstructions
                                  .shippingAddress.country
                              }
                              {activeMyParticipation.directPaymentInstructions
                                .shippingAddress.phone && (
                                  <>
                                    <br />
                                    Tél :{" "}
                                    {
                                      activeMyParticipation
                                        .directPaymentInstructions.shippingAddress
                                        .phone
                                    }
                                  </>
                                )}
                            </p>
                          </div>
                        )}

                      {/* Rappel lien d'achat direct /api/out */}
                      {(() => {
                        const chosenOfferIdx = activeOffers.findIndex(
                          (o) =>
                            o.merchant.toLowerCase() ===
                            (
                              activeMyParticipation.selectedMerchant ?? ""
                            ).toLowerCase()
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
                              Voir / Acheter chez {targetOffer.merchant} (
                              {formatEuro(targetOffer.priceEuros)})
                            </span>
                            <ExternalLink className="h-4 w-4 shrink-0" />
                          </a>
                        );
                      })()}
                    </>
                  ) : (
                    /* INSTRUCTIONS PAIEMENT DIRECT POUR PARTICIPATION PARTIELLE */
                    <div className="space-y-3">
                      {/* Détail Waterfall si surplus reporté */}
                      {((activeMyParticipation.allocations?.length ?? 0) > 1 ||
                        (activeMyParticipation.overflowCents ?? 0) > 0) && (
                          <div className="rounded-xl border border-forest/25 bg-forest-soft/45 p-3 text-xs text-forest-ink">
                            <p className="font-bold">
                              Répartition automatique (report Waterfall) :
                            </p>
                            <ul className="mt-1 space-y-0.5">
                              {(activeMyParticipation.allocations ?? []).map(
                                (alloc) => (
                                  <li
                                    key={`${alloc.giftId}-${alloc.participationId}`}
                                    className="flex items-center justify-between gap-2"
                                  >
                                    <span className="truncate">
                                      • {alloc.giftTitle}
                                    </span>
                                    <strong className="tabular-nums">
                                      {formatEuro(alloc.allocatedEuros)}
                                    </strong>
                                  </li>
                                )
                              )}
                            </ul>
                          </div>
                        )}

                      {/* Scénario 1 : IBAN + QR Code SEPA EPC */}
                      {activeMyParticipation.directPaymentInstructions
                        ?.bankTransfer && (
                          <div className="space-y-3 rounded-xl border border-cream-dark bg-cream/45 p-3.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-bold text-ink">
                                <QrCode className="h-4 w-4 text-forest" />
                                Virement direct SEPA (0 % frais)
                              </span>
                              <span className="font-mono font-bold text-forest">
                                {formatEuro(activeMyParticipation.amountEuros)}
                              </span>
                            </div>

                            <div className="space-y-2 rounded-lg border border-cream-dark bg-white p-3">
                              <div>
                                <span className="text-[10px] uppercase tracking-wider text-muted">
                                  Bénéficiaire
                                </span>
                                <p className="font-semibold text-ink">
                                  {
                                    activeMyParticipation
                                      .directPaymentInstructions.bankTransfer
                                      .beneficiary
                                  }
                                </p>
                              </div>

                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] uppercase tracking-wider text-muted">
                                    IBAN
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copyValue(
                                        "iban",
                                        activeMyParticipation
                                          .directPaymentInstructions!
                                          .bankTransfer!.iban
                                      )
                                    }
                                    className="inline-flex items-center gap-1 font-semibold text-forest hover:underline"
                                  >
                                    {copiedField === "iban" ? (
                                      <>
                                        <Check className="h-3 w-3" />
                                        IBAN copié
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" />
                                        Copier l&apos;IBAN
                                      </>
                                    )}
                                  </button>
                                </div>
                                <p className="mt-0.5 break-all font-mono text-[11px] font-bold text-ink">
                                  {
                                    activeMyParticipation
                                      .directPaymentInstructions.bankTransfer
                                      .ibanFormatted
                                  }
                                </p>
                              </div>

                              {activeMyParticipation.directPaymentInstructions
                                .bankTransfer.bic && (
                                  <div>
                                    <span className="text-[10px] uppercase tracking-wider text-muted">
                                      BIC
                                    </span>
                                    <p className="font-mono text-[11px] font-semibold text-ink">
                                      {
                                        activeMyParticipation
                                          .directPaymentInstructions.bankTransfer
                                          .bic
                                      }
                                    </p>
                                  </div>
                                )}

                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] uppercase tracking-wider text-muted">
                                    Libellé / Référence à indiquer
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copyValue(
                                        "ref",
                                        activeMyParticipation.paymentReference
                                      )
                                    }
                                    className="inline-flex items-center gap-1 font-semibold text-forest hover:underline"
                                  >
                                    {copiedField === "ref" ? (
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
                                <p className="font-mono text-xs font-bold text-terracotta">
                                  {activeMyParticipation.paymentReference}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-col items-center rounded-lg border border-cream-dark bg-white p-3 text-center">
                              <QrCodeSvg
                                value={
                                  activeMyParticipation.directPaymentInstructions
                                    .bankTransfer.sepaQrPayload
                                }
                                size={156}
                                label="QR Code virement SEPA EPC"
                              />
                              <p className="mt-2 text-[11px] text-muted">
                                Scannez depuis votre appli bancaire (montant et
                                référence pré-remplis).
                              </p>
                            </div>
                          </div>
                        )}

                      {/* Scénario 1 bis : Twint / Wero */}
                      {(activeMyParticipation.directPaymentInstructions
                        ?.twintPhone ||
                        activeMyParticipation.directPaymentInstructions
                          ?.weroContact) && (
                          <div className="space-y-2 rounded-xl border border-cream-dark bg-cream/45 p-3.5 text-xs">
                            <p className="font-bold text-ink">
                              Paiement instantané Twint / Wero
                            </p>
                            {activeMyParticipation.directPaymentInstructions
                              .twintPhone && (
                                <div className="flex items-center justify-between gap-2 rounded-lg border border-cream-dark bg-white px-3 py-2">
                                  <span>
                                    Twint :{" "}
                                    <strong className="font-mono text-ink">
                                      {
                                        activeMyParticipation
                                          .directPaymentInstructions.twintPhone
                                      }
                                    </strong>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copyValue(
                                        "twint",
                                        activeMyParticipation
                                          .directPaymentInstructions!.twintPhone!
                                      )
                                    }
                                    className="font-semibold text-forest hover:underline"
                                  >
                                    {copiedField === "twint" ? "Copié ✓" : "Copier"}
                                  </button>
                                </div>
                              )}
                            {activeMyParticipation.directPaymentInstructions
                              .weroContact && (
                                <div className="flex items-center justify-between gap-2 rounded-lg border border-cream-dark bg-white px-3 py-2">
                                  <span>
                                    Wero :{" "}
                                    <strong className="font-mono text-ink">
                                      {
                                        activeMyParticipation
                                          .directPaymentInstructions.weroContact
                                      }
                                    </strong>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copyValue(
                                        "wero",
                                        activeMyParticipation
                                          .directPaymentInstructions!.weroContact!
                                      )
                                    }
                                    className="font-semibold text-forest hover:underline"
                                  >
                                    {copiedField === "wero" ? "Copié ✓" : "Copier"}
                                  </button>
                                </div>
                              )}
                            <p className="text-[11px] text-muted">
                              Ajoutez la référence{" "}
                              <strong className="font-mono text-ink">
                                {activeMyParticipation.paymentReference}
                              </strong>{" "}
                              dans le message du transfert.
                            </p>
                          </div>
                        )}

                      {/* Scénario 2 : Cagnotte externe */}
                      {activeMyParticipation.directPaymentInstructions
                        ?.externalPot && (
                          <a
                            href={
                              activeMyParticipation.directPaymentInstructions
                                .externalPot.url
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-terracotta px-4 py-3.5 text-center text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
                          >
                            <span>
                              Envoyer{" "}
                              {formatEuro(activeMyParticipation.amountEuros)} via{" "}
                              {
                                activeMyParticipation.directPaymentInstructions
                                  .externalPot.label
                              }
                            </span>
                            <ExternalLink className="h-4 w-4 shrink-0" />
                          </a>
                        )}
                    </div>
                  )}

                  {errorMsg && (
                    <div className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-3 py-2 text-xs text-terracotta-ink">
                      {errorMsg}
                    </div>
                  )}
                </div>

                <div className="space-y-2 border-t border-cream-dark pt-3">
                  {activeMyParticipation.participationType ===
                    "full_reservation" &&
                    activeStatus === "reserved" && (
                      <button
                        type="button"
                        disabled={updatingParticipation}
                        onClick={() =>
                          void handleUpdateParticipation("purchased")
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-forest/35 bg-forest-soft/75 px-4 py-2.5 text-xs font-bold text-forest-ink transition hover:bg-forest-soft disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {updatingParticipation
                          ? "Enregistrement..."
                          : "J'ai bien acheté ce cadeau"}
                      </button>
                    )}

                  {activeMyParticipation.participationType === "partial_pledge" &&
                    (activeStatus === "available" ||
                      activeStatus === "funding") && (
                      <button
                        type="button"
                        onClick={() =>
                          setNewPledgeModeByGift((prev) => ({
                            ...prev,
                            [activeGift.id]: true,
                          }))
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-forest/35 bg-forest-soft/65 px-4 py-2.5 text-xs font-bold text-forest-ink transition hover:bg-forest-soft"
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        Ajouter une nouvelle participation
                      </button>
                    )}

                  <button
                    type="button"
                    disabled={updatingParticipation}
                    onClick={() => void handleUpdateParticipation("cancel")}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-cream-dark bg-white px-4 py-2 text-xs font-semibold text-muted transition hover:border-terracotta/40 hover:text-terracotta-ink disabled:opacity-60"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    {activeMyParticipation.participationType ===
                      "full_reservation"
                      ? "Annuler ma réservation (libérer pour un autre proche)"
                      : "Annuler ma participation"}
                  </button>
                </div>
              </div>
            ) : activeStatus === "available" || activeStatus === "funding" ? (
              /* FORMULAIRE : RÉSERVATION ENTIÈRE OU PARTICIPATION PARTIELLE 0 % FRAIS */
              <>
                <div className="mb-4">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-3 py-1 text-[11px] font-bold text-forest-ink">
                    <ShieldCheck className="h-3.5 w-3.5 text-forest" />
                    100 % gratuit • 0 % frais • Sans compte
                  </span>

                  {canPartialFundList ? (
                    <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-cream-dark bg-cream/60 p-1 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setActionTab("full");
                          setErrorMsg(null);
                        }}
                        className={cn(
                          "rounded-lg px-2.5 py-2 font-semibold transition",
                          activeEffectiveTab === "full"
                            ? "bg-white text-ink shadow-xs"
                            : "text-muted hover:text-ink"
                        )}
                      >
                        Offrir ce cadeau
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActionTab("partial");
                          setErrorMsg(null);
                        }}
                        className={cn(
                          "rounded-lg px-2.5 py-2 font-semibold transition",
                          activeEffectiveTab === "partial"
                            ? "bg-white text-forest-ink shadow-xs"
                            : "text-muted hover:text-ink"
                        )}
                      >
                        Participer (0 % frais)
                      </button>
                    </div>
                  ) : (
                    <h2 className="mt-3 font-serif text-2xl font-bold text-ink">
                      Offrir ce cadeau (Réserver)
                    </h2>
                  )}

                  {activeEffectiveTab === "full" && !canFullReserveActive ? (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                      <p className="font-semibold">
                        Ce cadeau a déjà reçu{" "}
                        {formatEuro(activeFundedEuros)} de participations.
                      </p>
                      <p className="mt-1">
                        Complétez-le ou contribuez directement dans l&apos;onglet
                        « Participer (0 % frais) ».
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2.5 text-xs leading-relaxed text-muted">
                      {activeEffectiveTab === "partial"
                        ? `Votre don va directement aux parents (zéro commission). Il reste ${formatEuro(activeRemainingEuros)} sur ${formatEuro(activeGift.price)}.`
                        : `Bloquez ${activeGift.title} pour éviter tout doublon, puis achetez-le chez le marchand de votre choix.`}
                    </p>
                  )}
                </div>

                {activeEffectiveTab === "full" && !canFullReserveActive ? (
                  <button
                    type="button"
                    onClick={() => setActionTab("partial")}
                    className="mt-auto w-full rounded-xl bg-forest px-4 py-3 text-sm font-semibold text-white hover:opacity-95"
                  >
                    Participer pour {formatEuro(activeRemainingEuros)} →
                  </button>
                ) : (
                  <form
                    onSubmit={handleParticipationSubmit}
                    className="flex flex-1 flex-col justify-between gap-4"
                  >
                    <div className="space-y-3.5">
                      {activeEffectiveTab === "partial" && (
                        <div className="space-y-2 rounded-xl border border-cream-dark bg-cream/45 p-3">
                          <span className="block text-xs font-semibold text-ink">
                            Montant de votre participation *
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_PLEDGE_AMOUNTS.map((amt) => (
                              <button
                                key={amt}
                                type="button"
                                onClick={() => setPledgeAmountStr(String(amt))}
                                className={cn(
                                  "rounded-full border px-3 py-1 text-xs font-bold tabular-nums transition",
                                  Number(pledgeAmountStr) === amt
                                    ? "border-forest bg-forest text-white"
                                    : "border-cream-dark bg-white text-ink hover:border-forest"
                                )}
                              >
                                {amt} €
                              </button>
                            ))}
                            {activeRemainingEuros >= 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPledgeAmountStr(
                                    String(activeRemainingEuros)
                                  )
                                }
                                className="rounded-full border border-terracotta/45 bg-terracotta-soft px-3 py-1 text-xs font-bold text-terracotta-ink hover:bg-terracotta hover:text-white"
                              >
                                Compléter ({formatEuro(activeRemainingEuros)})
                              </button>
                            )}
                          </div>
                          <input
                            type="number"
                            min={1}
                            max={50000}
                            step="1"
                            required
                            value={pledgeAmountStr}
                            onChange={(e) => {
                              setPledgeAmountStr(e.target.value);
                              setErrorMsg(null);
                            }}
                            aria-label="Montant libre en euros"
                            className="w-full rounded-lg border border-cream-dark bg-white px-3 py-2 text-sm font-bold tabular-nums text-ink outline-none focus:border-forest"
                          />
                          {draftOverflowEuros > 0 && (
                            <p className="text-[11px] font-medium text-forest-ink">
                              Report Waterfall : le surplus de{" "}
                              {formatEuro(draftOverflowEuros)} sera attribué
                              automatiquement aux autres cadeaux ouverts de{" "}
                              {initialList.childName}.
                            </p>
                          )}
                        </div>
                      )}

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
                          maxLength={80}
                          value={guestName}
                          onChange={(e) => {
                            setGuestName(e.target.value);
                            setErrorMsg(null);
                          }}
                          placeholder="Ex : Tonton Marc"
                          className="w-full rounded-xl border border-cream-dark bg-white px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-forest"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="guest-email-input"
                          className="mb-1 block text-xs font-semibold text-ink"
                        >
                          Votre e-mail (optionnel — pour recevoir le récap)
                        </label>
                        <input
                          id="guest-email-input"
                          type="email"
                          maxLength={254}
                          value={guestEmail}
                          onChange={(e) => setGuestEmail(e.target.value)}
                          placeholder="marc@exemple.fr"
                          className="w-full rounded-xl border border-cream-dark bg-white px-3.5 py-2 text-sm text-ink outline-none transition focus:border-forest"
                        />
                      </div>

                      {activeEffectiveTab === "partial" && (
                        <div>
                          <span className="mb-1 block text-xs font-semibold text-ink">
                            Moyen de paiement direct vers les parents *
                          </span>
                          <div className="space-y-1.5 text-xs">
                            {availablePartialMethods.map((method) => {
                              const label =
                                method === "bank_transfer"
                                  ? "Virement bancaire / QR Code SEPA (0 % frais)"
                                  : method === "twint_wero"
                                    ? "Twint / Wero (paiement instantané)"
                                    : initialList.externalPotLabel ||
                                    "Cagnotte externe des parents";
                              return (
                                <label
                                  key={method}
                                  className={cn(
                                    "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 transition",
                                    effectivePaymentMethod === method
                                      ? "border-forest bg-forest-soft/60 font-semibold text-forest-ink"
                                      : "border-cream-dark bg-white text-ink hover:border-forest/40"
                                  )}
                                >
                                  <input
                                    type="radio"
                                    name="payment-method"
                                    value={method}
                                    checked={effectivePaymentMethod === method}
                                    onChange={() =>
                                      setSelectedPaymentMethod(method)
                                    }
                                    className="accent-forest"
                                  />
                                  <span>{label}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {activeEffectiveTab === "full" &&
                        activeOffers.length > 1 && (
                          <div>
                            <label
                              htmlFor="guest-merchant-select"
                              className="mb-1 block text-xs font-semibold text-ink"
                            >
                              Marchand envisagé (optionnel)
                            </label>
                            <select
                              id="guest-merchant-select"
                              value={
                                selectedMerchant ||
                                activeOffers[0]?.merchant ||
                                ""
                              }
                              onChange={(e) =>
                                setSelectedMerchant(e.target.value)
                              }
                              className="w-full rounded-xl border border-cream-dark bg-white px-3 py-2.5 text-sm text-ink outline-none transition focus:border-forest"
                            >
                              {activeOffers.map((offer, idx) => (
                                <option
                                  key={`${offer.merchant}-${idx}`}
                                  value={offer.merchant}
                                >
                                  {offer.merchant} —{" "}
                                  {formatEuro(offer.priceEuros)}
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
                          rows={2}
                          maxLength={500}
                          value={guestMessage}
                          onChange={(e) => setGuestMessage(e.target.value)}
                          placeholder={`Joyeux moment à ${initialList.childName} ! (Visible uniquement des parents)`}
                          className="w-full resize-none rounded-xl border border-cream-dark bg-white px-3.5 py-2 text-sm text-ink outline-none transition focus:border-forest"
                        />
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
                        className={cn(
                          "flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-semibold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-60",
                          hasEventPack
                            ? activeTheme.primaryButtonClass
                            : "bg-terracotta text-white hover:opacity-95"
                        )}
                      >
                        {activeEffectiveTab === "partial" ? (
                          <Wallet className="h-4 w-4" />
                        ) : (
                          <GiftIcon className="h-4 w-4" />
                        )}
                        {submitting
                          ? "Enregistrement..."
                          : activeEffectiveTab === "partial"
                            ? `Valider ma participation (${formatEuro(Number.isFinite(parsedPledge) ? parsedPledge : 0)})`
                            : "Réserver ce cadeau (gratuit)"}
                      </button>

                      {activeIsAddingAnother && activeMyParticipation && (
                        <button
                          type="button"
                          onClick={() =>
                            setNewPledgeModeByGift((prev) => ({
                              ...prev,
                              [activeGift.id]: false,
                            }))
                          }
                          className="w-full text-center text-xs font-semibold text-muted hover:text-ink"
                        >
                          ← Revenir à ma précédente participation
                        </button>
                      )}

                      <p className="text-center text-[11px] text-muted">
                        Votre prénom reste confidentiel sur la liste publique
                        (visible uniquement des parents).
                      </p>
                    </div>
                  </form>
                )}
              </>
            ) : (
              /* DÉJÀ RÉSERVÉ / FINANCÉ À 100 % / OFFERT PAR UN AUTRE INVITÉ */
              <div className="flex flex-1 flex-col justify-between gap-5">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-3 py-1 text-xs font-bold text-forest-ink">
                    <CheckCircle2 className="h-3.5 w-3.5 text-forest" />
                    {activeStatus === "purchased"
                      ? "Déjà offert par un proche"
                      : activeStatus === "funded"
                        ? "Financé à 100 % — zéro doublon"
                        : "Déjà réservé par un proche — zéro doublon"}
                  </span>
                  <h2 className="mt-3 font-serif text-2xl font-bold text-ink">
                    {activeStatus === "funded"
                      ? "Ce cadeau est déjà financé !"
                      : "Ce cadeau est déjà pris !"}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    « <strong className="text-ink">{activeGift.title}</strong> »
                    a déjà été{" "}
                    {activeStatus === "funded" ? "financé" : "réservé"} par les
                    proches afin d&apos;éviter tout doublon pour{" "}
                    <strong className="text-ink">
                      {initialList.childName}
                    </strong>
                    .
                  </p>

                  {nextAvailableGiftIndex !== -1 && (
                    <div className="mt-5 rounded-xl border border-forest/25 bg-forest-soft/45 p-4 text-xs">
                      <p className="font-bold uppercase tracking-wider text-forest-ink">
                        Prochain cadeau ouvert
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
                    Explorer les {openGiftCount} cadeau
                    {openGiftCount > 1 ? "x" : ""} ouvert
                    {openGiftCount > 1 ? "s" : ""}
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
                cadeau pour l&apos;offrir ou y participer sans frais.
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
                      label: `Ouverts (${openGiftCount})`,
                    },
                    {
                      id: "taken",
                      label: `Réservés / Financés (${takenGiftCount})`,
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
                  const gMine = Boolean(localParticipations[gift.id]);
                  const gFundedCents = getGiftFundedCents(gift);
                  const gPriceCents = Math.round(gift.price * 100);
                  const gPct =
                    gPriceCents > 0
                      ? Math.min(
                        100,
                        Math.round((gFundedCents / gPriceCents) * 100)
                      )
                      : 0;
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
                          ) : gStatus === "funded" ? (
                            <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-[10px] font-bold text-forest-ink shadow-xs">
                              Financé 100 % ✓
                            </span>
                          ) : gStatus === "funding" ? (
                            <span className="rounded-full bg-amber-600 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                              En cours ({gPct} %)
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

                        {gStatus === "funding" && (
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-cream-dark">
                            <div
                              className="h-full rounded-full bg-amber-600"
                              style={{ width: `${gPct}%` }}
                            />
                          </div>
                        )}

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
      </div>
    </div>
  );
}
