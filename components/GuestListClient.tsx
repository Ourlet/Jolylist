"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CalendarHeart,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Filter,
  Gift as GiftIcon,
  MapPin,
  QrCode,
  ShieldCheck,
  Sparkles,
  Tag,
  Undo2,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { QrCodeSvg } from "@/components/QrCodeSvg";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import { trackEvent } from "@/lib/analytics";
import type { ComparedOffer } from "@/lib/concierge";
import { resolveThemeStyleAccent } from "@/lib/list-themes";
import type { GiftList, GiftSuggestion } from "@/lib/mock-data";
import {
  type BankQrFormat,
  buildDirectTransferQr,
  getIbanCountryCode,
  hasEventPackAccess,
} from "@/lib/payment-direct";
import { getSupabaseClient } from "@/lib/supabase";
import { cn, formatEuro, toSafeHttpsUrl } from "@/lib/utils";

interface GuestListClientProps {
  initialList: GiftList;
  isSupabaseList?: boolean;
  isOwnerPreview?: boolean;
}

type GuestGiftStatus =
  | "available"
  | "funding"
  | "reserved"
  | "funded"
  | "purchased";
type PriceFilter = "all" | "under40" | "40to80" | "over80";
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
    qrFormat?: BankQrFormat;
    qrRecommended?: boolean;
    ibanCountry?: string;
    qrMissingReason?: "missing_creditor_address" | "qr_iban_unsupported" | null;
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
    return [...gift.comparedOffers].sort((a, b) => {
      const aVerified = a.priceVerified === true && a.inStock !== false ? 0 : 1;
      const bVerified = b.priceVerified === true && b.inStock !== false ? 0 : 1;
      if (aVerified !== bVerified) return aVerified - bVerified;
      return a.priceEuros - b.priceEuros;
    });
  }
  return [
    {
      merchant: gift.merchant,
      priceEuros: gift.price,
      url: gift.externalUrl ?? null,
      inStock: true,
      isRecommended: false,
      priceVerified: false,
    },
  ];
}

function getBestOfferPrice(
  _gift: GiftSuggestion,
  offers: ComparedOffer[]
): number | null {
  const verifiedInStock = offers.filter(
    (o) => o.priceVerified === true && o.inStock !== false && o.priceEuros > 0
  );
  if (verifiedInStock.length === 0) return null;
  return verifiedInStock.reduce(
    (min, o) => (o.priceEuros < min ? o.priceEuros : min),
    verifiedInStock[0].priceEuros
  );
}

function formatOfferDateFr(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

const QUICK_PLEDGE_AMOUNTS = [20, 30, 40, 50] as const;

export function GuestListClient({
  initialList,
  isSupabaseList = false,
  isOwnerPreview: initialIsOwnerPreview = false,
}: GuestListClientProps) {
  const router = useRouter();
  const [drawerGiftId, setDrawerGiftId] = useState<string | null>(null);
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

  // Choix d'onglet & formulaire Réservation / Participation directe (Temps 1)
  const [actionTab, setActionTab] = useState<GuestActionTab>("full");
  const [guestName, setGuestName] = useState<string>("");
  const [guestEmail, setGuestEmail] = useState<string>("");
  const [guestMessage, setGuestMessage] = useState<string>("");
  const [pledgeAmountStr, setPledgeAmountStr] = useState<string>("30");
  const [selectedPaymentMethod, setSelectedPaymentMethod] =
    useState<PartialPaymentMethod>("bank_transfer");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [updatingParticipation, setUpdatingParticipation] =
    useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showOptionalSepaQr, setShowOptionalSepaQr] = useState<boolean>(false);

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

  // Aperçu parent (strictement vérifié par session Supabase propriétaire)
  const [isOwnerPreview, setIsOwnerPreview] = useState<boolean>(
    Boolean(initialIsOwnerPreview) && isSupabaseList
  );
  const [manageNotice, setManageNotice] = useState<string | null>(null);

  // Filtres allégés (< 8 cadeaux => uniquement "Masquer les cadeaux déjà réservés" si >= 1 pris)
  const [hideTaken, setHideTaken] = useState<boolean>(false);
  const [priceFilter, setPriceFilter] = useState<PriceFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const gifts = initialList.gifts;

  // Vérifier si l'utilisateur connecté est le parent propriétaire (bandeau aperçu)
  useEffect(() => {
    if (!isSupabaseList) return;
    const client = getSupabaseClient();
    if (!client) return;

    let active = true;
    async function checkListOwnership() {
      try {
        const { data: sessionRes, error: sessionErr } =
          await client!.auth.getSession();
        if (
          !active ||
          sessionErr ||
          !sessionRes.session?.access_token ||
          !sessionRes.session.user?.id
        ) {
          if (active) setIsOwnerPreview(false);
          return;
        }

        const { data: userRes, error: userErr } = await client!.auth.getUser();
        if (!active || userErr || !userRes.user?.id) {
          if (active) setIsOwnerPreview(false);
          return;
        }

        const { data: owned, error: ownedErr } = await client!
          .from("lists")
          .select("id, parent_id")
          .eq("id", initialList.id)
          .eq("parent_id", userRes.user.id)
          .maybeSingle();

        if (active) {
          setIsOwnerPreview(
            !ownedErr &&
            Boolean(
              owned &&
              owned.id === initialList.id &&
              owned.parent_id === userRes.user.id
            )
          );
        }
      } catch {
        if (active) setIsOwnerPreview(false);
      }
    }
    void checkListOwnership();

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        if (active) setIsOwnerPreview(false);
        return;
      }
      void checkListOwnership();
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [initialList.id, isSupabaseList]);

  // Charger les participations/réservations enregistrées localement + deep-links (?gift=, ?participation=&cancelToken=)
  useEffect(() => {
    if (typeof window === "undefined") return;

    let cancelled = false;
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
              guestName: parsed.guestName || "Toi",
              paymentReference: parsed.paymentReference || "JL-RESERVE",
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
              guestName: parsedLegacy.guestName || "Toi",
              paymentReference: "JL-RESERVE",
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
    const hashRaw = window.location.hash.startsWith("#")
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hashRaw);

    const giftParam = params.get("gift");
    const matchedGift = giftParam
      ? initialList.gifts.find((g) => g.id === giftParam) ?? null
      : null;

    const participationParam = (
      hashParams.get("participation") ??
      hashParams.get("participationId") ??
      params.get("participation") ??
      params.get("participationId") ??
      ""
    ).trim();
    const tokenParam = (
      hashParams.get("cancelToken") ??
      hashParams.get("token") ??
      params.get("cancelToken") ??
      params.get("token") ??
      ""
    ).trim();

    let urlDirty = false;
    for (const sensitiveKey of [
      "cancelToken",
      "token",
      "participation",
      "participationId",
      "preview",
    ]) {
      if (params.has(sensitiveKey)) {
        params.delete(sensitiveKey);
        urlDirty = true;
      }
      if (hashParams.has(sensitiveKey)) {
        hashParams.delete(sensitiveKey);
        urlDirty = true;
      }
    }
    if (urlDirty) {
      const nextQuery = params.toString();
      const nextHash = hashParams.toString();
      const scrubbedUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}${nextHash ? `#${nextHash}` : ""}`;
      window.history.replaceState({}, "", scrubbedUrl);
    }

    const frameId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      setLocalParticipations(loaded);
      if (matchedGift) {
        setDrawerGiftId(matchedGift.id);
      }
    });

    if (isSupabaseList && participationParam && tokenParam.length >= 16) {
      void (async () => {
        try {
          const res = await fetch(
            `/api/participations?participationId=${encodeURIComponent(participationParam)}&listSlug=${encodeURIComponent(initialList.slug)}`,
            {
              cache: "no-store",
              headers: { "x-cancel-token": tokenParam },
            }
          );
          if (!res.ok || cancelled) {
            if (!cancelled) {
              setManageNotice(
                "Ce lien de gestion n'est plus actif ou la participation a déjà été annulée."
              );
            }
            return;
          }

          const data = (await res.json()) as {
            ok?: boolean;
            cancelled?: boolean;
            participationId?: string;
            giftId?: string;
            listSlug?: string;
            participationType?: "full_reservation" | "partial_pledge";
            paymentMethod?: "direct_purchase" | PartialPaymentMethod;
            guestName?: string;
            status?: string;
            amountEuros?: number;
            paymentReference?: string;
            allocations?: ParticipationAllocation[];
            directPaymentInstructions?: DirectPaymentInstructions | null;
          };
          if (!data.ok || cancelled) return;

          if (data.cancelled) {
            if (data.giftId) {
              try {
                window.localStorage.removeItem(
                  getParticipationStorageKey(data.giftId)
                );
              } catch {
                // Ignorer
              }
              setLocalParticipations((prev) => {
                if (!prev[data.giftId!]) return prev;
                const next = { ...prev };
                delete next[data.giftId!];
                return next;
              });
            }
            setManageNotice(
              "Ta réservation ou participation a déjà été annulée."
            );
            return;
          }

          if (data.listSlug && data.listSlug !== initialList.slug) {
            return;
          }

          const targetGift = data.giftId
            ? initialList.gifts.find((g) => g.id === data.giftId) ?? null
            : null;
          if (!targetGift) return;

          const restoredRecord: LocalParticipationRecord = {
            participationId: data.participationId || participationParam,
            cancelToken: tokenParam,
            participationType:
              data.participationType === "partial_pledge"
                ? "partial_pledge"
                : "full_reservation",
            guestName: data.guestName || "Toi",
            paymentReference: data.paymentReference || "JL-RESERVE",
            amountEuros:
              typeof data.amountEuros === "number" && data.amountEuros > 0
                ? data.amountEuros
                : targetGift.price,
            paymentMethod: data.paymentMethod ?? "direct_purchase",
            allocations: Array.isArray(data.allocations)
              ? data.allocations
              : undefined,
            directPaymentInstructions: data.directPaymentInstructions ?? null,
          };

          try {
            window.localStorage.setItem(
              getParticipationStorageKey(targetGift.id),
              JSON.stringify(restoredRecord)
            );
          } catch {
            // Ignorer
          }

          if (cancelled) return;
          setLocalParticipations((prev) => ({
            ...prev,
            [targetGift.id]: restoredRecord,
          }));
          setNewPledgeModeByGift((prev) => ({
            ...prev,
            [targetGift.id]: false,
          }));

          const resolvedGiftStatus = resolveInitialGiftStatus(targetGift);
          if (data.status === "purchased") {
            setStatusOverrides((prev) => ({
              ...prev,
              [targetGift.id]: "purchased",
            }));
          } else if (
            restoredRecord.participationType === "full_reservation" &&
            resolvedGiftStatus === "available"
          ) {
            setStatusOverrides((prev) => ({
              ...prev,
              [targetGift.id]: "reserved",
            }));
          }

          setDrawerGiftId(targetGift.id);
        } catch {
          // Ignorer en cas de coupure réseau passagère
        }
      })();
    }

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frameId);
    };
  }, [initialList.gifts, initialList.slug, isSupabaseList]);

  // Fermer le tiroir avec Escape et bloquer le scroll arrière-plan
  useEffect(() => {
    if (!drawerGiftId) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setDrawerGiftId(null);
        setShowOptionalSepaQr(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [drawerGiftId]);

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

  const getGiftStatus = useMemo(() => {
    return (gift: GiftSuggestion): GuestGiftStatus =>
      statusOverrides[gift.id] ?? resolveInitialGiftStatus(gift);
  }, [statusOverrides]);

  const getGiftFundedCents = useMemo(() => {
    return (gift: GiftSuggestion): number =>
      fundedCentsOverrides[gift.id] ?? resolveInitialFundedCents(gift);
  }, [fundedCentsOverrides]);

  const takenGiftCount = useMemo(
    () =>
      gifts.filter((g) => {
        const st = getGiftStatus(g);
        return st === "reserved" || st === "funded" || st === "purchased";
      }).length,
    [gifts, getGiftStatus]
  );
  const openGiftCount = Math.max(0, gifts.length - takenGiftCount);

  const showAdvancedFilters = gifts.length >= 8;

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
      if (hideTaken && !isOpen) return false;

      if (showAdvancedFilters) {
        if (priceFilter === "under40" && gift.price >= 40) return false;
        if (priceFilter === "40to80" && (gift.price < 40 || gift.price > 80)) {
          return false;
        }
        if (priceFilter === "over80" && gift.price <= 80) return false;

        if (categoryFilter !== "all" && gift.category !== categoryFilter) {
          return false;
        }
      }
      return true;
    });
  }, [
    gifts,
    hideTaken,
    showAdvancedFilters,
    priceFilter,
    categoryFilter,
    getGiftStatus,
  ]);

  const hasActiveFilters =
    hideTaken ||
    (showAdvancedFilters &&
      (priceFilter !== "all" || categoryFilter !== "all"));

  function resetFilters() {
    setHideTaken(false);
    setPriceFilter("all");
    setCategoryFilter("all");
  }

  function openGiftDrawer(giftId: string) {
    const target = gifts.find((g) => g.id === giftId);
    if (!target) return;
    trackEvent("gift_drawer_opened", {
      status: getGiftStatus(target),
      is_demo: !isSupabaseList,
    });
    const funded = getGiftFundedCents(target);
    const priceCents = Math.round(target.price * 100);
    const remainingEuros =
      Math.round(Math.max(0, priceCents - funded)) / 100;
    const defaultPledge =
      remainingEuros >= 1 && remainingEuros < 30
        ? String(remainingEuros)
        : "30";

    setDrawerGiftId(giftId);
    setActionTab(canPartialFundList && funded > 0 ? "partial" : "full");
    setPledgeAmountStr(defaultPledge);
    setErrorMsg(null);
    setCopiedField(null);
    setShowOptionalSepaQr(false);
  }

  function closeGiftDrawer() {
    setDrawerGiftId(null);
    setErrorMsg(null);
    setCopiedField(null);
    setShowOptionalSepaQr(false);
  }

  const drawerGift = useMemo(
    () => (drawerGiftId ? gifts.find((g) => g.id === drawerGiftId) ?? null : null),
    [drawerGiftId, gifts]
  );

  const drawerStatus: GuestGiftStatus = drawerGift
    ? getGiftStatus(drawerGift)
    : "available";
  const drawerFundedCents = drawerGift ? getGiftFundedCents(drawerGift) : 0;
  const drawerFundedEuros = Math.round(drawerFundedCents) / 100;
  const drawerPriceCents = drawerGift ? Math.round(drawerGift.price * 100) : 0;
  const drawerRemainingCents = Math.max(0, drawerPriceCents - drawerFundedCents);
  const drawerRemainingEuros = Math.round(drawerRemainingCents) / 100;
  const drawerFundedPct =
    drawerPriceCents > 0
      ? Math.min(100, Math.round((drawerFundedCents / drawerPriceCents) * 100))
      : 0;

  const drawerOffers = useMemo(
    () => (drawerGift ? buildDisplayOffers(drawerGift) : []),
    [drawerGift]
  );
  const drawerBestPrice = drawerGift
    ? getBestOfferPrice(drawerGift, drawerOffers)
    : null;
  const drawerSavingsEuros =
    drawerGift &&
      drawerBestPrice !== null &&
      drawerBestPrice < drawerGift.price - 0.01
      ? Math.round((drawerGift.price - drawerBestPrice) * 100) / 100
      : 0;

  const drawerMyParticipation = drawerGift
    ? localParticipations[drawerGift.id] ?? null
    : null;

  const myParticipationEntries = useMemo(() => {
    const entries: Array<{
      gift: (typeof gifts)[number];
      record: LocalParticipationRecord;
    }> = [];
    for (const [giftId, record] of Object.entries(localParticipations)) {
      const gift = gifts.find((g) => g.id === giftId);
      if (gift) {
        entries.push({ gift, record });
      }
    }
    return entries;
  }, [localParticipations, gifts]);
  const activeDrawerParticipationId =
    drawerMyParticipation?.participationId ?? null;
  const activeDrawerCancelToken = drawerMyParticipation?.cancelToken ?? null;
  const activeDrawerIsLegacy = Boolean(
    drawerMyParticipation?.isLegacyReservation
  );

  // Synchroniser les instructions directes (IBAN, QR-facture, adresse) depuis le serveur
  // pour refléter toute mise à jour parent sur une participation déjà mémorisée en localStorage
  useEffect(() => {
    if (
      !isSupabaseList ||
      !drawerGiftId ||
      !activeDrawerParticipationId ||
      !activeDrawerCancelToken ||
      activeDrawerIsLegacy
    ) {
      return;
    }

    let cancelled = false;
    const giftId = drawerGiftId;
    const participationId = activeDrawerParticipationId;
    const cancelToken = activeDrawerCancelToken;

    async function syncParticipationInstructions() {
      try {
        const res = await fetch(
          `/api/participations?participationId=${encodeURIComponent(participationId)}&listSlug=${encodeURIComponent(initialList.slug)}`,
          {
            cache: "no-store",
            headers: { "x-cancel-token": cancelToken },
          }
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          ok?: boolean;
          cancelled?: boolean;
          amountEuros?: number;
          paymentReference?: string;
          directPaymentInstructions?: DirectPaymentInstructions | null;
        };
        if (!data.ok || cancelled) return;

        if (data.cancelled) {
          try {
            window.localStorage.removeItem(getParticipationStorageKey(giftId));
          } catch {
            // Ignorer
          }
          setLocalParticipations((prev) => {
            if (!prev[giftId]) return prev;
            const next = { ...prev };
            delete next[giftId];
            return next;
          });
          return;
        }

        if (data.directPaymentInstructions) {
          setLocalParticipations((prev) => {
            const current = prev[giftId];
            if (!current || current.participationId !== participationId) {
              return prev;
            }
            const updated: LocalParticipationRecord = {
              ...current,
              ...(typeof data.amountEuros === "number" && data.amountEuros > 0
                ? { amountEuros: data.amountEuros }
                : {}),
              ...(data.paymentReference
                ? { paymentReference: data.paymentReference }
                : {}),
              directPaymentInstructions: data.directPaymentInstructions!,
            };
            try {
              window.localStorage.setItem(
                getParticipationStorageKey(giftId),
                JSON.stringify(updated)
              );
            } catch {
              // Ignorer
            }
            return { ...prev, [giftId]: updated };
          });
        }
      } catch {
        // Garder le cache local en cas de perte réseau passagère
      }
    }

    void syncParticipationInstructions();
    return () => {
      cancelled = true;
    };
  }, [
    isSupabaseList,
    initialList.slug,
    drawerGiftId,
    activeDrawerParticipationId,
    activeDrawerCancelToken,
    activeDrawerIsLegacy,
  ]);
  const drawerIsAddingAnother = drawerGift
    ? Boolean(newPledgeModeByGift[drawerGift.id])
    : false;

  const canFullReserveDrawer =
    drawerStatus === "available" && drawerFundedCents === 0;
  const drawerEffectiveTab: GuestActionTab = !canPartialFundList
    ? "full"
    : !canFullReserveDrawer
      ? "partial"
      : actionTab;

  const nextAvailableGift = useMemo(() => {
    if (!drawerGift) return null;
    for (const candidate of gifts) {
      if (candidate.id === drawerGift.id) continue;
      const st = getGiftStatus(candidate);
      if (st === "available" || (canPartialFundList && st === "funding")) {
        return candidate;
      }
    }
    return null;
  }, [drawerGift, gifts, getGiftStatus, canPartialFundList]);

  function buildOfferHref(
    gift: GiftSuggestion,
    offer: ComparedOffer,
    offerIndex: number
  ): string | null {
    if (isSupabaseList) {
      const hasCompared =
        Array.isArray(gift.comparedOffers) && gift.comparedOffers.length > 0;
      if (!offer.url && !gift.externalUrl) return null;
      if (!hasCompared) {
        return `/api/out?giftId=${encodeURIComponent(gift.id)}&role=guest`;
      }
      const rawIndex = gift.comparedOffers!.indexOf(offer);
      const resolvedIndex = rawIndex >= 0 ? rawIndex : offerIndex;
      return `/api/out?giftId=${encodeURIComponent(gift.id)}&offerIndex=${resolvedIndex}&role=guest`;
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
      setRsvpError("Indique ton prénom ou ton nom pour prévenir les parents.");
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
            data.error || "Impossible d'enregistrer ta réponse pour le moment."
          );
        }
      }

      trackEvent("rsvp_submitted", {
        attending: rsvpAttending,
        is_demo: !isSupabaseList,
      });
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
          : "Oups, l'envoi a échoué. Réessaie dans un instant."
      );
    } finally {
      setRsvpSubmitting(false);
    }
  }

  async function handleParticipationSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!drawerGift) return;

    const cleanName = guestName.trim();
    if (!cleanName) {
      setErrorMsg("Indique ton prénom pour bloquer ce cadeau sans doublon.");
      return;
    }

    const parsedAmount = Number(pledgeAmountStr);
    if (
      drawerEffectiveTab === "partial" &&
      (!Number.isFinite(parsedAmount) || parsedAmount < 1 || parsedAmount > 50_000)
    ) {
      setErrorMsg("Indique un montant valide (minimum 1 €).");
      return;
    }

    const chosenMerchant = drawerOffers[0]?.merchant || drawerGift.merchant;

    setErrorMsg(null);
    setSubmitting(true);

    try {
      if (isSupabaseList) {
        const res = await fetch("/api/participations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            listSlug: initialList.slug,
            giftId: drawerGift.id,
            participationType:
              drawerEffectiveTab === "partial"
                ? "partial_pledge"
                : "full_reservation",
            ...(drawerEffectiveTab === "partial"
              ? { amountEuros: Math.round(parsedAmount * 100) / 100 }
              : {}),
            guestName: cleanName,
            guestEmail: guestEmail.trim() || undefined,
            guestMessage: guestMessage.trim() || undefined,
            paymentMethod:
              drawerEffectiveTab === "partial"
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
              [drawerGift.id]: "reserved",
            }));
            router.refresh();
          }
          throw new Error(
            data.error || "Impossible d'enregistrer ta participation pour le moment."
          );
        }

        const allocations = data.allocations ?? [];
        const totalAllocatedCents =
          allocations.reduce((sum, a) => sum + a.allocatedCents, 0) ||
          (drawerEffectiveTab === "partial"
            ? Math.round(parsedAmount * 100)
            : drawerPriceCents);

        const nextStatusMap: Record<string, GuestGiftStatus> = {};
        const nextCentsMap: Record<string, number> = {};

        for (const alloc of allocations) {
          const targetGift = gifts.find((g) => g.id === alloc.giftId);
          if (!targetGift) continue;
          if (drawerEffectiveTab === "full") {
            nextStatusMap[alloc.giftId] = "reserved";
          } else {
            const prevCents = getGiftFundedCents(targetGift);
            const updatedCents = prevCents + alloc.allocatedCents;
            nextCentsMap[alloc.giftId] = updatedCents;
            const targetPriceCents = Math.round(targetGift.price * 100);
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
            (drawerEffectiveTab === "partial"
              ? "partial_pledge"
              : "full_reservation"),
          guestName: cleanName,
          paymentReference: data.paymentReference,
          amountEuros: Math.round(totalAllocatedCents) / 100,
          paymentMethod:
            drawerEffectiveTab === "partial"
              ? effectivePaymentMethod
              : "direct_purchase",
          selectedMerchant: chosenMerchant,
          allocations,
          overflowCents: data.overflowCents ?? 0,
          directPaymentInstructions: data.directPaymentInstructions ?? null,
        };

        try {
          window.localStorage.setItem(
            getParticipationStorageKey(drawerGift.id),
            JSON.stringify(record)
          );
        } catch {
          // Stockage local optionnel
        }

        setLocalParticipations((prev) => ({
          ...prev,
          [drawerGift.id]: record,
        }));
        setNewPledgeModeByGift((prev) => ({
          ...prev,
          [drawerGift.id]: false,
        }));
        setGuestMessage("");
        if (record.participationType === "full_reservation") {
          trackEvent("gift_reserved", { is_demo: false });
        } else {
          trackEvent("gift_pledged", {
            method: effectivePaymentMethod,
            is_demo: false,
          });
        }
        router.refresh();
        return;
      }

      // Mode démonstration interactif
      const demoRef = `JL-DEMO${String(Date.now()).slice(-2)}`;
      const amountCents =
        drawerEffectiveTab === "partial"
          ? Math.round(parsedAmount * 100)
          : drawerPriceCents;
      const allocatedPrimaryCents =
        drawerEffectiveTab === "partial"
          ? Math.min(amountCents, Math.max(0, drawerRemainingCents || amountCents))
          : drawerPriceCents;
      const overflowCents = Math.max(0, amountCents - allocatedPrimaryCents);

      const demoAllocations: ParticipationAllocation[] = [
        {
          participationId: `demo-part-${Date.now()}`,
          giftId: drawerGift.id,
          giftTitle: drawerGift.title,
          allocatedCents: allocatedPrimaryCents,
          allocatedEuros: Math.round(allocatedPrimaryCents) / 100,
          giftStatus:
            drawerEffectiveTab === "full"
              ? "reserved"
              : drawerFundedCents + allocatedPrimaryCents >= drawerPriceCents
                ? "funded"
                : "funding",
        },
      ];

      const demoBankQr = buildDirectTransferQr({
        beneficiary: `${initialList.parentName} (Demo)`,
        iban: "FR7630006000011234567890189",
        bic: "AGRIFRPPXXX",
        amountEuros: Math.round(amountCents) / 100,
        reference: demoRef,
      });

      const demoInstructions: DirectPaymentInstructions = {
        ...(initialList.hasBankTransfer
          ? {
            bankTransfer: {
              beneficiary: `${initialList.parentName} (Démo)`,
              iban: "FR7630006000011234567890189",
              ibanFormatted: "FR76 3000 6000 0112 3456 7890 189",
              bic: "AGRIFRPPXXX",
              sepaQrPayload: demoBankQr.payload ?? "",
              qrFormat: demoBankQr.format,
              qrRecommended: demoBankQr.recommendedByDefault,
              ibanCountry: demoBankQr.countryCode,
              qrMissingReason: demoBankQr.missingReason ?? null,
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
        ...(drawerEffectiveTab === "full" && initialList.shareShippingOnReserve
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
          drawerEffectiveTab === "partial"
            ? "partial_pledge"
            : "full_reservation",
        guestName: cleanName,
        paymentReference: demoRef,
        amountEuros: Math.round(amountCents) / 100,
        paymentMethod:
          drawerEffectiveTab === "partial"
            ? effectivePaymentMethod
            : "direct_purchase",
        selectedMerchant: chosenMerchant,
        allocations: demoAllocations,
        overflowCents,
        directPaymentInstructions: demoInstructions,
      };

      try {
        window.localStorage.setItem(
          getParticipationStorageKey(drawerGift.id),
          JSON.stringify(demoRecord)
        );
      } catch {
        // Ignorer en mode démo
      }

      if (drawerEffectiveTab === "partial") {
        const nextCents = drawerFundedCents + allocatedPrimaryCents;
        setFundedCentsOverrides((prev) => ({
          ...prev,
          [drawerGift.id]: nextCents,
        }));
        setStatusOverrides((prev) => ({
          ...prev,
          [drawerGift.id]: nextCents >= drawerPriceCents ? "funded" : "funding",
        }));
      } else {
        setStatusOverrides((prev) => ({
          ...prev,
          [drawerGift.id]: "reserved",
        }));
      }

      setLocalParticipations((prev) => ({
        ...prev,
        [drawerGift.id]: demoRecord,
      }));
      setNewPledgeModeByGift((prev) => ({
        ...prev,
        [drawerGift.id]: false,
      }));
      setGuestMessage("");
      if (demoRecord.participationType === "full_reservation") {
        trackEvent("gift_reserved", { is_demo: true });
      } else {
        trackEvent("gift_pledged", {
          method: effectivePaymentMethod,
          is_demo: true,
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Impossible d'enregistrer ta participation pour le moment."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateParticipation(action: "cancel" | "purchased") {
    if (!drawerGift || !drawerMyParticipation) return;
    setErrorMsg(null);
    setUpdatingParticipation(true);

    try {
      if (isSupabaseList) {
        const endpoint = drawerMyParticipation.isLegacyReservation
          ? "/api/reservations"
          : "/api/participations";
        const payload = drawerMyParticipation.isLegacyReservation
          ? {
            giftId: drawerGift.id,
            action: action === "purchased" ? "mark_purchased" : "cancel",
            cancelToken: drawerMyParticipation.cancelToken,
          }
          : {
            participationId: drawerMyParticipation.participationId,
            status: action === "purchased" ? "purchased" : "cancelled",
            cancelToken: drawerMyParticipation.cancelToken,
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
          updatedGifts?: Array<{
            giftId?: string;
            giftStatus?: GuestGiftStatus;
            giftFundedCents?: number;
          }>;
        };

        if (!res.ok || !data.ok) {
          throw new Error(
            data.error || "Impossible de mettre à jour ta participation pour le moment."
          );
        }

        const affectedList =
          Array.isArray(data.updatedGifts) && data.updatedGifts.length > 0
            ? data.updatedGifts
            : [
              {
                giftId: drawerGift.id,
                giftStatus: data.giftStatus,
                giftFundedCents: data.giftFundedCents,
              },
            ];

        setFundedCentsOverrides((prev) => {
          const next = { ...prev };
          for (const g of affectedList) {
            if (g.giftId && typeof g.giftFundedCents === "number") {
              next[g.giftId] = g.giftFundedCents;
            }
          }
          return next;
        });

        setStatusOverrides((prev) => {
          const next = { ...prev };
          for (const g of affectedList) {
            if (g.giftId && g.giftStatus) {
              next[g.giftId] = g.giftStatus;
            }
          }
          return next;
        });

        if (action === "cancel") {
          for (const g of affectedList) {
            if (g.giftId && g.giftId !== drawerGift.id) {
              try {
                window.localStorage.removeItem(
                  getParticipationStorageKey(g.giftId)
                );
              } catch {
                // Ignorer
              }
            }
          }
        }
      } else {
        if (action === "cancel") {
          const subtractedCents =
            drawerMyParticipation.allocations?.find(
              (a) => a.giftId === drawerGift.id
            )?.allocatedCents ?? Math.round(drawerMyParticipation.amountEuros * 100);
          const nextCents =
            drawerMyParticipation.participationType === "partial_pledge"
              ? Math.max(0, drawerFundedCents - subtractedCents)
              : 0;
          setFundedCentsOverrides((prev) => ({
            ...prev,
            [drawerGift.id]: nextCents,
          }));
          setStatusOverrides((prev) => ({
            ...prev,
            [drawerGift.id]: nextCents > 0 ? "funding" : "available",
          }));
        } else {
          setStatusOverrides((prev) => ({
            ...prev,
            [drawerGift.id]: "purchased",
          }));
        }
      }

      if (action === "cancel") {
        try {
          window.localStorage.removeItem(
            getParticipationStorageKey(drawerGift.id)
          );
          window.localStorage.removeItem(
            getLegacyReservationStorageKey(drawerGift.id)
          );
        } catch {
          // Ignorer
        }
        setLocalParticipations((prev) => {
          const next = { ...prev };
          delete next[drawerGift.id];
          return next;
        });
        setNewPledgeModeByGift((prev) => ({
          ...prev,
          [drawerGift.id]: false,
        }));
      }

      if (isSupabaseList) {
        router.refresh();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Oups, la mise à jour a échoué. Réessaie dans un instant."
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

  const parsedPledge = Number(pledgeAmountStr);
  const draftOverflowEuros =
    drawerEffectiveTab === "partial" &&
      Number.isFinite(parsedPledge) &&
      parsedPledge > drawerRemainingEuros &&
      drawerRemainingEuros > 0
      ? Math.round((parsedPledge - drawerRemainingEuros) * 100) / 100
      : 0;

  const rawEventTime = initialList.eventTime?.trim() || "";
  const formattedEventTime = rawEventTime
    ? /\b(à|a|de)\b|-/i.test(rawEventTime)
      ? rawEventTime
      : `à ${rawEventTime}`
    : "";

  const eventHeaderMeta = initialList.rsvpEnabled
    ? initialList.occasion
    : [
      initialList.occasion,
      initialList.eventDateLabel,
      formattedEventTime,
      initialList.eventLocation,
    ]
      .filter(Boolean)
      .join(" • ");

  return (
    <div
      className={cn(
        "w-full flex-1",
        hasEventPack && activeTheme.pageSurfaceClass
      )}
    >
      <div className="mx-auto w-full min-w-0 max-w-6xl px-4 py-6 sm:px-6 sm:py-9">
        {isOwnerPreview && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-forest/25 bg-forest-soft/75 px-4 py-2.5 text-xs text-forest-ink">
            <span className="inline-flex items-center gap-2 font-medium">
              <Eye className="h-4 w-4 shrink-0 text-forest" />
              Aperçu invité — Tu vois cette liste exactement comme tes proches.
            </span>
            <Link
              href={`/dashboard/liste/${encodeURIComponent(initialList.id)}`}
              className="inline-flex items-center gap-1 font-bold text-forest hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Retour à ma liste
            </Link>
          </div>
        )}

        {manageNotice && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-terracotta/30 bg-terracotta-soft px-4 py-2.5 text-xs font-medium text-terracotta-ink">
            <span>{manageNotice}</span>
            <button
              type="button"
              onClick={() => setManageNotice(null)}
              aria-label="Fermer ce message"
              className="shrink-0 font-bold hover:underline"
            >
              Fermer
            </button>
          </div>
        )}

        {myParticipationEntries.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-forest/25 bg-forest-soft/70 px-4 py-3 text-xs text-forest-ink">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-forest" />
              <div>
                <p className="font-bold">
                  {myParticipationEntries.length === 1
                    ? `Ta participation : ${myParticipationEntries[0].gift.title}`
                    : `Tes ${myParticipationEntries.length} participations actives sur cette liste`}
                </p>
                <p className="mt-0.5 text-[11px] text-forest-ink/85">
                  {myParticipationEntries.length === 1
                    ? `Référence ${myParticipationEntries[0].record.paymentReference} — tu peux confirmer ton achat ou libérer le cadeau à tout moment.`
                    : "Retrouve tes références ou modifie tes réservations en un clic."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {myParticipationEntries.map(({ gift }) => (
                <button
                  key={gift.id}
                  type="button"
                  onClick={() => {
                    setNewPledgeModeByGift((prev) => ({
                      ...prev,
                      [gift.id]: false,
                    }));
                    openGiftDrawer(gift.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-forest px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:opacity-95"
                >
                  <span>
                    {myParticipationEntries.length === 1
                      ? "Gérer ou annuler ma participation →"
                      : `Gérer « ${gift.title.length > 26 ? `${gift.title.slice(0, 26)}…` : gift.title} » →`}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* EN-TÊTE CHALEUREUX & CENTRÉ AU THÈME DE LA LISTE */}
        <header
          className={cn(
            "overflow-hidden rounded-2xl border p-5 text-center shadow-editorial transition-colors sm:p-7",
            activeTheme.bannerClass
          )}
        >
          <div className="mx-auto flex max-w-2xl flex-col items-center gap-3">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider",
                activeTheme.badgeClass
              )}
            >
              <Sparkles className="h-3 w-3" />
              {eventHeaderMeta || initialList.occasion}
            </span>

            <h1
              className={cn(
                "font-serif text-2xl font-bold leading-tight sm:text-4xl",
                activeTheme.titleClass
              )}
            >
              {initialList.title}
            </h1>

            {customWelcomeMessage ? (
              <blockquote
                className={cn(
                  "w-full rounded-xl border px-4 py-2.5 text-sm leading-relaxed",
                  activeTheme.quoteBgClass
                )}
              >
                « {customWelcomeMessage} »
              </blockquote>
            ) : (
              <p
                className={cn(
                  "max-w-xl text-sm leading-relaxed",
                  activeTheme.textClass
                )}
              >
                {canPartialFundList
                  ? "Choisis un cadeau ci-dessous pour l'offrir en entier ou participer à plusieurs, sans aucun frais."
                  : "Choisis un cadeau ci-dessous pour le réserver sans doublon."}
              </p>
            )}

            {customCoverImageUrl && (
              <div className="relative mt-1 h-28 w-full max-w-md overflow-hidden rounded-xl border border-white/25 bg-white/15 sm:h-32">
                <SafeGiftImage
                  src={customCoverImageUrl}
                  alt={initialList.title}
                  fill
                  className="object-cover"
                />
              </div>
            )}

            {/* Compteur discret */}
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cream-dark bg-white/95 px-3.5 py-1.5 text-xs font-semibold text-ink shadow-2xs">
                <GiftIcon className="h-3.5 w-3.5 text-forest" />
                {gifts.length === 0
                  ? "Aucun cadeau pour le moment"
                  : openGiftCount > 0
                    ? `${openGiftCount} cadeau${openGiftCount > 1 ? "x" : ""} disponible${openGiftCount > 1 ? "s" : ""}`
                    : "Tous les cadeaux ont été choisis ✓"}
              </span>

              {canPartialFundList && (
                <span className="inline-flex items-center gap-1 rounded-full border border-forest/25 bg-white/95 px-3 py-1.5 text-xs font-semibold text-forest-ink shadow-2xs">
                  <Wallet className="h-3.5 w-3.5 text-forest" />
                  Cadeaux à plusieurs • 0 % de frais
                </span>
              )}
            </div>
          </div>

          {/* Bandeau RSVP & Allergies très visible dès que rsvp_enabled */}
          {initialList.rsvpEnabled && (
            <div className="mx-auto mt-5 max-w-2xl rounded-2xl border-2 border-forest/25 bg-white/95 p-4 text-left text-ink shadow-sm backdrop-blur-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-forest-soft text-forest">
                    <CalendarHeart className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="font-serif text-sm font-bold text-ink">
                      {rsvpConfirmed
                        ? `Présence enregistrée (${rsvpConfirmed.guestName})`
                        : "Tu viens à la fête ?"}
                    </p>
                    <p className="text-[11px] leading-snug text-muted">
                      {rsvpConfirmed
                        ? rsvpConfirmed.attending
                          ? `${rsvpConfirmed.adultsCount} adulte(s) • ${rsvpConfirmed.childrenCount} enfant(s)`
                          : "Réponse enregistrée : absent(e)"
                        : "Confirme ta présence et indique les éventuelles allergies alimentaires aux parents."}
                    </p>
                    {(initialList.eventDateLabel ||
                      formattedEventTime ||
                      initialList.eventLocation) && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-ink">
                          {initialList.eventDateLabel && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2.5 py-0.5">
                              <CalendarHeart className="h-3 w-3 text-forest" />
                              {initialList.eventDateLabel}
                            </span>
                          )}
                          {formattedEventTime && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2.5 py-0.5">
                              <Clock className="h-3 w-3 text-forest" />
                              {formattedEventTime}
                            </span>
                          )}
                          {initialList.eventLocation && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2.5 py-0.5">
                              <MapPin className="h-3 w-3 text-forest" />
                              {initialList.eventLocation}
                            </span>
                          )}
                        </div>
                      )}
                  </div>
                </div>

                {!rsvpConfirmed ? (
                  <button
                    type="button"
                    onClick={() => setRsvpOpen((prev) => !prev)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold shadow-xs transition",
                      activeTheme.primaryButtonClass
                    )}
                  >
                    <CalendarHeart className="h-3.5 w-3.5" />
                    {rsvpOpen
                      ? "Fermer le formulaire"
                      : "Confirmer ma présence"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setRsvpConfirmed(null);
                      setRsvpOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-forest/30 bg-forest-soft px-3.5 py-1.5 text-xs font-bold text-forest-ink hover:bg-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-forest" />
                    Modifier ma réponse
                  </button>
                )}
              </div>

              {rsvpOpen && !rsvpConfirmed && (
                <form
                  onSubmit={handleRsvpSubmit}
                  className="mt-4 grid gap-3 border-t border-cream-dark pt-4 text-xs text-ink sm:grid-cols-2"
                >

                  <div>
                    <label
                      htmlFor="rsvp-name"
                      className="mb-1 block font-semibold text-ink"
                    >
                      Ton prénom / nom *
                    </label>
                    <input
                      id="rsvp-name"
                      name="rsvpGuestName"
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
                      E-mail (facultatif)
                    </label>
                    <input
                      id="rsvp-email"
                      name="rsvpGuestEmail"
                      type="email"
                      maxLength={120}
                      value={rsvpGuestEmail}
                      onChange={(e) => setRsvpGuestEmail(e.target.value)}
                      placeholder="sophie@exemple.com"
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
                      ✓ Oui, on sera là !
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
                      ✗ Dommage, on ne pourra pas venir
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
                          name="rsvpAdults"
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
                          name="rsvpChildren"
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
                          Allergies ou régimes alimentaires (facultatif)
                        </label>
                        <input
                          id="rsvp-allergies"
                          name="rsvpAllergies"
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
                      disabled={rsvpSubmitting}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-forest px-5 py-2.5 font-semibold text-white hover:opacity-95 disabled:opacity-60"
                    >
                      <Users className="h-3.5 w-3.5" />
                      {rsvpSubmitting
                        ? "Envoi..."
                        : "Envoyer ma réponse aux parents"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </header>

        {/* GRILLE IMMÉDIATE AU-DESSUS DE LA LIGNE DE FLOTTAISON */}
        <section aria-label="Liste des cadeaux" className="mt-6 space-y-4">
          {gifts.length === 0 ? (
            <div className="rounded-2xl border border-cream-dark bg-white px-6 py-12 text-center shadow-2xs">
              <p className="font-serif text-xl font-bold text-ink">
                Aucun cadeau n&apos;a encore été ajouté à cette liste.
              </p>
              <p className="mt-1 text-sm text-muted">
                Reviens d&apos;ici peu pour découvrir les envies de{" "}
                {initialList.childName}.
              </p>
            </div>
          ) : (
            <>
              {/* Filtres allégés : < 8 cadeaux => uniquement la case "Masquer les cadeaux déjà réservés" si >= 1 pris */}
              {showAdvancedFilters ? (
                <div className="space-y-2.5 rounded-2xl border border-cream-dark bg-white/95 p-4 text-xs shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 inline-flex items-center gap-1 font-semibold text-muted">
                        <Filter className="h-3.5 w-3.5" />
                        Budget :
                      </span>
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

                    {takenGiftCount > 0 && (
                      <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink">
                        <input
                          id="hide-taken-checkbox"
                          name="hideTaken"
                          type="checkbox"
                          checked={hideTaken}
                          onChange={(e) => setHideTaken(e.target.checked)}
                          className="h-4 w-4 rounded accent-forest"
                        />
                        <span>Masquer les cadeaux déjà réservés</span>
                      </label>
                    )}
                  </div>

                  {(uniqueCategories.length > 1 || hasActiveFilters) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cream-dark pt-2.5">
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
              ) : (
                takenGiftCount > 0 && (
                  <div className="flex justify-end">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-cream-dark bg-white px-3.5 py-1.5 text-xs font-medium text-ink shadow-2xs transition hover:border-forest/40">
                      <input
                        id="hide-taken-checkbox"
                        name="hideTaken"
                        type="checkbox"
                        checked={hideTaken}
                        onChange={(e) => setHideTaken(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-forest"
                      />
                      <span>
                        Masquer les cadeaux déjà réservés ({takenGiftCount})
                      </span>
                    </label>
                  </div>
                )
              )}

              {filteredGifts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-cream-dark bg-white/80 px-4 py-10 text-center">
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
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredGifts.map((gift) => {
                    const gStatus = getGiftStatus(gift);
                    const gMine = Boolean(localParticipations[gift.id]);
                    const gFundedCents = getGiftFundedCents(gift);
                    const gFundedEuros = Math.round(gFundedCents) / 100;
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
                      getBestOfferPrice(gift, gOffers) ?? gift.price;
                    const gSaved =
                      gBest < gift.price - 0.01
                        ? Math.round((gift.price - gBest) * 100) / 100
                        : 0;
                    const isOpen =
                      gStatus === "available" || gStatus === "funding";
                    const isCurrentlyFocused = drawerGiftId === gift.id;

                    return (
                      <button
                        key={gift.id}
                        type="button"
                        onClick={() => openGiftDrawer(gift.id)}
                        className={cn(
                          "group flex flex-col overflow-hidden rounded-2xl border bg-white text-left shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-editorial",
                          isCurrentlyFocused
                            ? "border-forest ring-2 ring-forest/25"
                            : hasEventPack
                              ? activeTheme.cardAccentBorderClass
                              : "border-cream-dark",
                          !isOpen && !gMine && "opacity-85"
                        )}
                      >
                        <div className="relative h-48 w-full overflow-hidden bg-cream">
                          <SafeGiftImage
                            src={gift.imageUrl}
                            alt={gift.title}
                            category={gift.category}
                            fill
                            className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />

                          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                            {gStatus === "purchased" ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-forest px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
                                <CheckCircle2 className="h-3 w-3" />
                                Offert ✓
                              </span>
                            ) : gStatus === "funded" ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-forest px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
                                <CheckCircle2 className="h-3 w-3" />
                                Offert à 100 % ✓
                              </span>
                            ) : gStatus === "funding" ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
                                <Wallet className="h-3 w-3" />
                                En cours ({gPct} %)
                              </span>
                            ) : gStatus === "reserved" ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-terracotta px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
                                <CheckCircle2 className="h-3 w-3" />
                                {gMine ? "Réservé par toi" : "Déjà réservé"}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-forest/25 bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-forest-ink shadow-xs">
                                Disponible
                              </span>
                            )}

                            {isOpen && gSaved > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-forest px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
                                <Tag className="h-2.5 w-2.5" />-
                                {formatEuro(gSaved)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-1 flex-col justify-between gap-3.5 p-4 sm:p-5">
                          <div>
                            <p className="line-clamp-1 text-[11px] font-bold uppercase tracking-wider text-terracotta">
                              {gift.category}
                            </p>
                            <h2 className="mt-1 line-clamp-2 font-serif text-lg font-bold leading-snug text-ink">
                              {gift.title}
                            </h2>
                            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">
                              {gift.whyIdeal}
                            </p>
                          </div>

                          <div className="space-y-3">
                            {(gStatus === "funding" || gStatus === "funded") &&
                              gFundedCents > 0 && (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span className="font-semibold text-forest-ink">
                                      {formatEuro(gFundedEuros)} /{" "}
                                      {formatEuro(gift.price)}
                                    </span>
                                    <span className="font-bold tabular-nums text-forest">
                                      {gPct} %
                                    </span>
                                  </div>
                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-cream-dark">
                                    <div
                                      className="h-full rounded-full bg-forest transition-all"
                                      style={{ width: `${gPct}%` }}
                                    />
                                  </div>
                                </div>
                              )}

                            <div className="flex items-center justify-between gap-2 border-t border-cream-dark pt-3">
                              <div className="flex items-baseline gap-1.5 tabular-nums">
                                <span className="text-base font-bold text-ink">
                                  {gSaved > 0
                                    ? `dès ${formatEuro(gBest)}`
                                    : formatEuro(gift.price)}
                                </span>
                                {gSaved > 0 && (
                                  <span className="text-xs text-muted line-through">
                                    {formatEuro(gift.price)}
                                  </span>
                                )}
                              </div>

                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition",
                                  gMine
                                    ? "bg-forest-soft text-forest-ink"
                                    : isOpen
                                      ? hasEventPack
                                        ? activeTheme.primaryButtonClass
                                        : "bg-forest text-white group-hover:opacity-95"
                                      : "bg-cream-dark text-muted"
                                )}
                              >
                                {gMine
                                  ? "Ma participation →"
                                  : isOpen
                                    ? canPartialFundList
                                      ? "Offrir / Participer"
                                      : "Offrir ce cadeau"
                                    : "Déjà pris"}
                                {isOpen && !gMine && (
                                  <ArrowRight className="h-3.5 w-3.5" />
                                )}
                              </span>
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* TIROIR LATÉRAL (Desktop Slide-over) / BOTTOM SHEET (Mobile) EN 2 TEMPS */}
      {drawerGift && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-ink/45 backdrop-blur-xs sm:items-stretch sm:justify-end"
          onClick={closeGiftDrawer}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="guest-gift-drawer-title"
            className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:h-full sm:max-h-none sm:max-w-lg sm:rounded-none sm:rounded-l-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Poignée visuelle mobile */}
            <div className="flex justify-center pt-2.5 sm:hidden">
              <span className="h-1 w-10 rounded-full bg-cream-dark" />
            </div>

            {/* En-tête fixe du tiroir */}
            <div className="flex items-start justify-between gap-3 border-b border-cream-dark px-5 py-3.5 sm:py-4">
              <div className="min-w-0">
                <p className="truncate text-[11px] font-bold uppercase tracking-wider text-terracotta">
                  {drawerGift.category}
                </p>
                <h2
                  id="guest-gift-drawer-title"
                  className="mt-0.5 font-serif text-lg font-bold leading-snug text-ink sm:text-xl"
                >
                  {drawerGift.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeGiftDrawer}
                aria-label="Fermer le panneau du cadeau"
                className="shrink-0 rounded-lg border border-cream-dark p-1.5 text-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Contenu scrollable du tiroir */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* Résumé cadeau (toujours visible en haut du tiroir) */}
              <div className="space-y-3 rounded-xl border border-cream-dark bg-cream/35 p-3.5">
                <div className="flex gap-3.5">
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-cream-dark bg-white">
                    <SafeGiftImage
                      src={drawerGift.imageUrl}
                      alt={drawerGift.title}
                      category={drawerGift.category}
                      fill
                      className="object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {drawerSavingsEuros > 0 && drawerBestPrice !== null ? (
                        <>
                          <span className="rounded-full bg-forest-soft px-2 py-0.5 text-xs font-bold tabular-nums text-forest-ink">
                            dès {formatEuro(drawerBestPrice)}
                          </span>
                          <span className="text-xs text-muted line-through tabular-nums">
                            {formatEuro(drawerGift.price)}
                          </span>
                          <span className="rounded-full bg-forest px-2 py-0.5 text-[10px] font-bold text-white">
                            -{formatEuro(drawerSavingsEuros)} économisés
                          </span>
                        </>
                      ) : (
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold tabular-nums text-ink border border-cream-dark">
                          {formatEuro(drawerGift.price)} (prix indicatif)
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-muted">
                      {drawerGift.whyIdeal}
                    </p>
                  </div>
                </div>

                {/* Jauge de participation partielle (jamais sur réservation complète) */}
                {(drawerStatus === "funding" || drawerStatus === "funded") &&
                  drawerFundedCents > 0 &&
                  drawerMyParticipation?.participationType !==
                  "full_reservation" && (
                    <div className="rounded-lg border border-forest/20 bg-white p-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-forest-ink">
                          Déjà réuni :{" "}
                          {formatEuro(drawerFundedEuros)} /{" "}
                          {formatEuro(drawerGift.price)}
                        </span>
                        <span className="font-bold tabular-nums text-forest">
                          {drawerRemainingEuros > 0
                            ? `Reste ${formatEuro(drawerRemainingEuros)}`
                            : "Objectif atteint ✓"}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-cream-dark">
                        <div
                          className="h-full rounded-full bg-forest transition-all duration-300"
                          style={{ width: `${drawerFundedPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                {/* Aperçu indicatif du meilleur prix IA en Temps 1 (sans lien sortant) */}
                {(!drawerMyParticipation || drawerIsAddingAnother) &&
                  (drawerStatus === "available" ||
                    drawerStatus === "funding") && (
                    <div className="flex items-start gap-2 rounded-lg border border-cream-dark bg-white px-3 py-2 text-[11px] text-muted">
                      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-terracotta" />
                      <span>
                        {drawerOffers.filter((o) => o.priceVerified === true).length > 0 &&
                          drawerBestPrice !== null ? (
                          <>
                            Meilleur prix vérifié :{" "}
                            <strong className="text-ink">
                              {formatEuro(drawerBestPrice)} chez{" "}
                              {drawerOffers[0]?.merchant}
                            </strong>
                            .{" "}
                          </>
                        ) : (
                          <>
                            Boutique conseillée :{" "}
                            <strong className="text-ink">
                              {drawerOffers[0]?.merchant ?? drawerGift.merchant}
                            </strong>
                            .{" "}
                          </>
                        )}
                        Les liens d&apos;achat s&apos;affichent juste après ta
                        réservation pour éviter tout doublon.
                      </span>
                    </div>
                  )}
              </div>

              {/* TEMPS 2 — CONFIRMATION & ACTION (juste après validation ou si déjà réservé par cet invité) */}
              {drawerMyParticipation && !drawerIsAddingAnother ? (
                <div className="space-y-4">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-3 py-1 text-xs font-bold text-forest-ink">
                      <CheckCircle2 className="h-3.5 w-3.5 text-forest" />
                      {drawerMyParticipation.participationType ===
                        "full_reservation"
                        ? drawerStatus === "purchased"
                          ? "Achat confirmé — merci !"
                          : "Réservé par toi — zéro doublon"
                        : "Participation enregistrée — 0 % frais"}
                    </span>
                    <h3 className="mt-2.5 font-serif text-xl font-bold text-ink">
                      {drawerMyParticipation.participationType ===
                        "full_reservation"
                        ? drawerStatus === "purchased"
                          ? "Merci pour ton cadeau ✓"
                          : "Cadeau bloqué pour toi !"
                        : `Merci ${drawerMyParticipation.guestName} (${formatEuro(drawerMyParticipation.amountEuros)})`}
                    </h3>
                    <p className="mt-1 text-xs text-muted">
                      Référence :{" "}
                      <strong className="font-mono text-ink">
                        {drawerMyParticipation.paymentReference}
                      </strong>
                    </p>
                  </div>

                  {drawerMyParticipation.participationType ===
                    "full_reservation" ? (
                    <>
                      {/* Bloc mis en avant en Temps 2 : Où acheter ce cadeau au meilleur prix */}
                      <div className="rounded-xl border border-forest/30 bg-forest-soft/35 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-forest-ink">
                            <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                            Où acheter ce cadeau au meilleur prix
                          </span>
                          {drawerSavingsEuros > 0 && (
                            <span className="rounded-full bg-forest px-2.5 py-0.5 text-[10px] font-bold text-white">
                              -{formatEuro(drawerSavingsEuros)} économisés
                            </span>
                          )}
                        </div>

                        <div className="mt-3 space-y-2">
                          {drawerOffers.map((offer, idx) => {
                            const href = buildOfferHref(drawerGift, offer, idx);
                            const isOfferVerified = offer.priceVerified === true;
                            const offerVerifiedDate = formatOfferDateFr(
                              offer.verifiedAt ?? drawerGift.offersUpdatedAt
                            );
                            const verifiedCount = drawerOffers.filter(
                              (o) =>
                                o.priceVerified === true && o.inStock !== false
                            ).length;
                            const isCheapest =
                              isOfferVerified &&
                              offer.inStock !== false &&
                              verifiedCount > 1 &&
                              drawerBestPrice !== null &&
                              Math.abs(offer.priceEuros - drawerBestPrice) <
                              0.01;
                            return (
                              <div
                                key={`${offer.merchant}-${idx}`}
                                className={cn(
                                  "flex flex-wrap items-center justify-between gap-2.5 rounded-lg border bg-white px-3 py-2.5 text-xs",
                                  isCheapest
                                    ? "border-forest/45 ring-1 ring-forest/15"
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
                                  {isOfferVerified ? (
                                    <p className="mt-0.5 font-semibold tabular-nums text-forest">
                                      {formatEuro(offer.priceEuros)}
                                      {offerVerifiedDate && (
                                        <span className="ml-1.5 text-[10px] font-normal text-muted">
                                          (vérifié le {offerVerifiedDate})
                                        </span>
                                      )}
                                    </p>
                                  ) : (
                                    <p className="mt-0.5 text-[11px] font-medium text-muted">
                                      Voir le prix sur {offer.merchant}
                                    </p>
                                  )}
                                </div>

                                {href ? (
                                  <a
                                    href={href}
                                    target="_blank"
                                    rel="sponsored noopener noreferrer"
                                    onClick={() =>
                                      trackEvent("merchant_click", {
                                        merchant: offer.merchant,
                                        is_best_price: isCheapest,
                                        context: "guest",
                                        is_demo: !isSupabaseList,
                                      })
                                    }
                                    className={cn(
                                      "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition",
                                      idx === 0 && isOfferVerified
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

                        <p className="mt-3 text-[11px] leading-relaxed text-muted">
                          {formatOfferDateFr(drawerGift.offersUpdatedAt)
                            ? `Prix constaté le ${formatOfferDateFr(drawerGift.offersUpdatedAt)} — vérifie le prix final sur la boutique. `
                            : "Vérifie le prix final sur la boutique. "}
                          Certains liens sont affiliés sans aucun surcoût pour
                          toi : tu commandes directement sur la boutique.
                        </p>
                      </div>

                      {/* Adresse postale conditionnelle (si activée par les parents) */}
                      {drawerMyParticipation.directPaymentInstructions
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
                                    drawerMyParticipation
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
                              {drawerMyParticipation.directPaymentInstructions
                                .shippingAddress.fullName && (
                                  <>
                                    <strong>
                                      {
                                        drawerMyParticipation
                                          .directPaymentInstructions.shippingAddress
                                          .fullName
                                      }
                                    </strong>
                                    <br />
                                  </>
                                )}
                              {drawerMyParticipation.directPaymentInstructions
                                .shippingAddress.street && (
                                  <>
                                    {
                                      drawerMyParticipation
                                        .directPaymentInstructions.shippingAddress
                                        .street
                                    }
                                    <br />
                                  </>
                                )}
                              {[
                                drawerMyParticipation.directPaymentInstructions
                                  .shippingAddress.postalCode,
                                drawerMyParticipation.directPaymentInstructions
                                  .shippingAddress.city,
                              ]
                                .filter(Boolean)
                                .join(" ")}{" "}
                              {
                                drawerMyParticipation.directPaymentInstructions
                                  .shippingAddress.country
                              }
                              {drawerMyParticipation.directPaymentInstructions
                                .shippingAddress.phone && (
                                  <>
                                    <br />
                                    Tél :{" "}
                                    {
                                      drawerMyParticipation
                                        .directPaymentInstructions.shippingAddress
                                        .phone
                                    }
                                  </>
                                )}
                            </p>
                          </div>
                        )}
                    </>
                  ) : (
                    /* INSTRUCTIONS PAIEMENT DIRECT POUR PARTICIPATION PARTIELLE */
                    <div className="space-y-3">
                      {((drawerMyParticipation.allocations?.length ?? 0) > 1 ||
                        (drawerMyParticipation.overflowCents ?? 0) > 0) && (
                          <div className="rounded-xl border border-forest/25 bg-forest-soft/45 p-3 text-xs text-forest-ink">
                            <p className="font-bold">
                              Répartition de ta participation :
                            </p>
                            <ul className="mt-1 space-y-0.5">
                              {(drawerMyParticipation.allocations ?? []).map(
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

                      {drawerMyParticipation.directPaymentInstructions
                        ?.bankTransfer &&
                        (() => {
                          const bt =
                            drawerMyParticipation.directPaymentInstructions!
                              .bankTransfer!;
                          const country =
                            bt.ibanCountry || getIbanCountryCode(bt.iban);
                          const payload = bt.sepaQrPayload?.trim() || "";
                          const resolvedQrFormat: BankQrFormat =
                            bt.qrFormat ??
                            (payload.startsWith("SPC\n")
                              ? "swiss_qr_bill"
                              : payload
                                ? "sepa_epc"
                                : "none");
                          const resolvedQrRecommended: boolean =
                            bt.qrRecommended ??
                            (resolvedQrFormat === "swiss_qr_bill" ||
                              ["DE", "AT", "BE", "NL", "FI"].includes(country));

                          return (
                            <div className="space-y-3 rounded-xl border border-cream-dark bg-cream/45 p-3.5 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 font-bold text-ink">
                                  <QrCode className="h-4 w-4 text-forest" />
                                  {resolvedQrFormat === "swiss_qr_bill"
                                    ? "Virement direct — QR-facture suisse (0 % frais)"
                                    : "Virement direct SEPA (0 % frais)"}
                                </span>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-forest">
                                    {formatEuro(
                                      drawerMyParticipation.amountEuros
                                    )}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copyValue(
                                        "amount",
                                        drawerMyParticipation.amountEuros.toFixed(
                                          2
                                        )
                                      )
                                    }
                                    className="inline-flex items-center gap-1 font-semibold text-forest hover:underline"
                                  >
                                    {copiedField === "amount" ? (
                                      <>
                                        <Check className="h-3 w-3" />
                                        Copié
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" />
                                        Copier le montant
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>

                              <div className="space-y-2 rounded-lg border border-cream-dark bg-white p-3">
                                <div>
                                  <span className="text-[10px] uppercase tracking-wider text-muted">
                                    Bénéficiaire
                                  </span>
                                  <p className="font-semibold text-ink">
                                    {bt.beneficiary}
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
                                        void copyValue("iban", bt.iban)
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
                                    {bt.ibanFormatted}
                                  </p>
                                </div>

                                {bt.bic && (
                                  <div>
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10px] uppercase tracking-wider text-muted">
                                        BIC
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void copyValue("bic", bt.bic!)
                                        }
                                        className="inline-flex items-center gap-1 font-semibold text-forest hover:underline"
                                      >
                                        {copiedField === "bic" ? (
                                          <>
                                            <Check className="h-3 w-3" />
                                            Copié
                                          </>
                                        ) : (
                                          <>
                                            <Copy className="h-3 w-3" />
                                            Copier le BIC
                                          </>
                                        )}
                                      </button>
                                    </div>
                                    <p className="font-mono text-[11px] font-semibold text-ink">
                                      {bt.bic}
                                    </p>
                                  </div>
                                )}

                                <div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] uppercase tracking-wider text-muted">
                                      Référence à indiquer
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void copyValue(
                                          "ref",
                                          drawerMyParticipation.paymentReference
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
                                    {drawerMyParticipation.paymentReference}
                                  </p>
                                </div>
                              </div>

                              {resolvedQrFormat === "swiss_qr_bill" &&
                                payload ? (
                                <div className="flex flex-col items-center rounded-lg border border-cream-dark bg-white p-3.5 text-center">
                                  <QrCodeSvg
                                    value={payload}
                                    size={176}
                                    variant="swiss"
                                    label="QR-facture suisse (norme SIX)"
                                  />
                                  <p className="mt-2.5 text-[11px] leading-relaxed text-muted">
                                    <strong className="text-ink">
                                      QR-facture suisse
                                    </strong>{" "}
                                    — scanne depuis ton appli bancaire (UBS,
                                    PostFinance, Raiffeisen, BCV, Neon, Yuh…) :
                                    le montant en EUR et la référence sont déjà
                                    pré-remplis.
                                  </p>
                                </div>
                              ) : resolvedQrFormat === "sepa_epc" &&
                                payload &&
                                resolvedQrRecommended ? (
                                <div className="flex flex-col items-center rounded-lg border border-cream-dark bg-white p-3 text-center">
                                  <QrCodeSvg
                                    value={payload}
                                    size={156}
                                    label="QR Code virement SEPA EPC"
                                  />
                                  <p className="mt-2 text-[11px] leading-relaxed text-muted">
                                    QR SEPA — scanne depuis ton appli bancaire
                                    compatible (Revolut, N26, banques
                                    BE/DE/AT/NL…).
                                  </p>
                                </div>
                              ) : resolvedQrFormat === "sepa_epc" && payload ? (
                                <div className="space-y-2 rounded-lg border border-cream-dark bg-white p-3">
                                  <p className="text-[11px] leading-relaxed text-muted">
                                    <strong className="text-ink">
                                      Tu utilises une banque française ?
                                    </strong>{" "}
                                    Copie l&apos;IBAN, le montant et la
                                    référence ci-dessus dans ton appli bancaire
                                    (la plupart des banques françaises ne lisent
                                    pas encore les QR SEPA).
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setShowOptionalSepaQr((prev) => !prev)
                                    }
                                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-forest hover:underline"
                                  >
                                    <QrCode className="h-3.5 w-3.5" />
                                    {showOptionalSepaQr
                                      ? "Masquer le QR code SEPA"
                                      : "Afficher le QR code SEPA (Revolut, N26, banques BE/DE…)"}
                                  </button>
                                  {showOptionalSepaQr && (
                                    <div className="flex flex-col items-center pt-2 text-center">
                                      <QrCodeSvg
                                        value={payload}
                                        size={148}
                                        label="QR Code virement SEPA EPC"
                                      />
                                    </div>
                                  )}
                                </div>
                              ) : resolvedQrFormat === "none" &&
                                bt.qrMissingReason ===
                                "missing_creditor_address" ? (
                                <div className="rounded-lg border border-cream-dark bg-white p-3 text-[11px] leading-relaxed text-muted">
                                  Copie simplement l&apos;IBAN, le montant et la
                                  référence ci-dessus dans ton appli bancaire
                                  suisse.
                                </div>
                              ) : resolvedQrFormat === "none" &&
                                bt.qrMissingReason === "qr_iban_unsupported" ? (
                                <div className="rounded-lg border border-cream-dark bg-white p-3 text-[11px] leading-relaxed text-muted">
                                  Copie simplement l&apos;IBAN, le montant et la
                                  référence ci-dessus dans ton appli bancaire
                                  suisse.
                                </div>
                              ) : null}
                            </div>
                          );
                        })()}

                      {(drawerMyParticipation.directPaymentInstructions
                        ?.twintPhone ||
                        drawerMyParticipation.directPaymentInstructions
                          ?.weroContact) && (
                          <div className="space-y-2 rounded-xl border border-cream-dark bg-cream/45 p-3.5 text-xs">
                            <p className="font-bold text-ink">
                              Paiement instantané TWINT / Wero
                            </p>
                            {drawerMyParticipation.directPaymentInstructions
                              .twintPhone && (
                                <div className="flex items-center justify-between gap-2 rounded-lg border border-cream-dark bg-white px-3 py-2">
                                  <span>
                                    TWINT :{" "}
                                    <strong className="font-mono text-ink">
                                      {
                                        drawerMyParticipation
                                          .directPaymentInstructions.twintPhone
                                      }
                                    </strong>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copyValue(
                                        "twint",
                                        drawerMyParticipation
                                          .directPaymentInstructions!.twintPhone!
                                      )
                                    }
                                    className="font-semibold text-forest hover:underline"
                                  >
                                    {copiedField === "twint" ? "Copié ✓" : "Copier"}
                                  </button>
                                </div>
                              )}
                            {drawerMyParticipation.directPaymentInstructions
                              .weroContact && (
                                <div className="flex items-center justify-between gap-2 rounded-lg border border-cream-dark bg-white px-3 py-2">
                                  <span>
                                    Wero :{" "}
                                    <strong className="font-mono text-ink">
                                      {
                                        drawerMyParticipation
                                          .directPaymentInstructions.weroContact
                                      }
                                    </strong>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copyValue(
                                        "wero",
                                        drawerMyParticipation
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
                              Pense à glisser la référence{" "}
                              <strong className="font-mono text-ink">
                                {drawerMyParticipation.paymentReference}
                              </strong>{" "}
                              dans le message du transfert.
                            </p>
                          </div>
                        )}

                      {(() => {
                        const pot =
                          drawerMyParticipation.directPaymentInstructions
                            ?.externalPot;
                        const safePotHref = pot
                          ? toSafeHttpsUrl(pot.url)
                          : null;
                        if (!pot || !safePotHref) return null;
                        return (
                          <a
                            href={safePotHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-terracotta px-4 py-3.5 text-center text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
                          >
                            <span>
                              Envoyer{" "}
                              {formatEuro(drawerMyParticipation.amountEuros)} via{" "}
                              {pot.label}
                            </span>
                            <ExternalLink className="h-4 w-4 shrink-0" />
                          </a>
                        );
                      })()}
                    </div>
                  )}

                  {errorMsg && (
                    <div className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-3 py-2 text-xs text-terracotta-ink">
                      {errorMsg}
                    </div>
                  )}

                  <div className="space-y-2 border-t border-cream-dark pt-3">
                    {drawerMyParticipation.participationType ===
                      "full_reservation" &&
                      drawerStatus === "reserved" && (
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

                    {drawerMyParticipation.participationType ===
                      "partial_pledge" &&
                      (drawerStatus === "available" ||
                        drawerStatus === "funding") && (
                        <button
                          type="button"
                          onClick={() =>
                            setNewPledgeModeByGift((prev) => ({
                              ...prev,
                              [drawerGift.id]: true,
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
                      {drawerMyParticipation.participationType ===
                        "full_reservation"
                        ? "Annuler ma réservation (libérer pour un autre proche)"
                        : "Annuler ma participation"}
                    </button>
                  </div>
                </div>
              ) : drawerStatus === "available" || drawerStatus === "funding" ? (
                /* TEMPS 1 — CHOISIR COMMENT OFFRIR (FORMULAIRE COMPACT & CTA VIF) */
                <div className="space-y-4">
                  <div>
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
                            drawerEffectiveTab === "full"
                              ? "bg-white text-ink shadow-xs"
                              : "text-muted hover:text-ink"
                          )}
                        >
                          Offrir en entier (Réserver)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActionTab("partial");
                            setErrorMsg(null);
                          }}
                          className={cn(
                            "rounded-lg px-2.5 py-2 font-semibold transition",
                            drawerEffectiveTab === "partial"
                              ? "bg-white text-forest-ink shadow-xs"
                              : "text-muted hover:text-ink"
                          )}
                        >
                          Participer (0 % frais)
                        </button>
                      </div>
                    ) : (
                      <h3 className="mt-3 font-serif text-xl font-bold text-ink">
                        Offrir en entier (Réserver)
                      </h3>
                    )}

                    {drawerEffectiveTab === "full" && !canFullReserveDrawer ? (
                      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                        <p className="font-semibold">
                          Ce cadeau a déjà reçu{" "}
                          {formatEuro(drawerFundedEuros)} de participations.
                        </p>
                        <p className="mt-1">
                          Tu peux le compléter dans l&apos;onglet « Participer
                          (0 % frais) ».
                        </p>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs leading-relaxed text-muted">
                        {drawerEffectiveTab === "partial"
                          ? `Ta participation va directement aux parents (0 % de frais). Il reste ${formatEuro(drawerRemainingEuros)} sur ${formatEuro(drawerGift.price)}.`
                          : "Bloque ce cadeau pour éviter tout doublon, puis accède directement aux meilleures boutiques."}
                      </p>
                    )}
                  </div>

                  {drawerEffectiveTab === "full" && !canFullReserveDrawer ? (
                    <button
                      type="button"
                      onClick={() => setActionTab("partial")}
                      className="w-full rounded-xl bg-forest px-4 py-3 text-sm font-semibold text-white hover:opacity-95"
                    >
                      Participer pour {formatEuro(drawerRemainingEuros)} →
                    </button>
                  ) : (
                    <form
                      onSubmit={handleParticipationSubmit}
                      className="space-y-3"
                    >
                      {drawerEffectiveTab === "partial" && (
                        <div className="space-y-2 rounded-xl border border-cream-dark bg-cream/45 p-3">
                          <label
                            htmlFor="guest-pledge-amount"
                            className="block text-xs font-semibold text-ink"
                          >
                            Montant de ta participation *
                          </label>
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
                            {drawerRemainingEuros >= 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPledgeAmountStr(
                                    String(drawerRemainingEuros)
                                  )
                                }
                                className="rounded-full border border-terracotta/45 bg-terracotta-soft px-3 py-1 text-xs font-bold text-terracotta-ink hover:bg-terracotta hover:text-white"
                              >
                                Compléter ({formatEuro(drawerRemainingEuros)})
                              </button>
                            )}
                          </div>
                          <input
                            id="guest-pledge-amount"
                            name="pledgeAmount"
                            type="number"
                            inputMode="decimal"
                            min={1}
                            max={50000}
                            step="0.01"
                            required
                            value={pledgeAmountStr}
                            onChange={(e) => {
                              setPledgeAmountStr(e.target.value);
                              setErrorMsg(null);
                            }}
                            className="w-full rounded-lg border border-cream-dark bg-white px-3 py-2 text-sm font-bold tabular-nums text-ink outline-none focus:border-forest"
                          />
                          {draftOverflowEuros > 0 && (
                            <p className="text-[11px] font-medium text-forest-ink">
                              Super généreux ! Les{" "}
                              {formatEuro(draftOverflowEuros)} en plus seront
                              automatiquement reportés sur les autres cadeaux de{" "}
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
                          Ton prénom *
                        </label>
                        <input
                          id="guest-name-input"
                          name="guestName"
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
                          Ton e-mail (facultatif — pour recevoir le récap)
                        </label>
                        <input
                          id="guest-email-input"
                          name="guestEmail"
                          type="email"
                          maxLength={254}
                          value={guestEmail}
                          onChange={(e) => setGuestEmail(e.target.value)}
                          placeholder="marc@exemple.com"
                          className="w-full rounded-xl border border-cream-dark bg-white px-3.5 py-2 text-sm text-ink outline-none transition focus:border-forest"
                        />
                      </div>

                      {drawerEffectiveTab === "partial" && (
                        <div>
                          <span className="mb-1 block text-xs font-semibold text-ink">
                            Comment veux-tu participer ? *
                          </span>
                          <div className="space-y-1.5 text-xs">
                            {availablePartialMethods.map((method) => {
                              const label =
                                method === "bank_transfer"
                                  ? "Virement bancaire / QR Code SEPA (0 % frais)"
                                  : method === "twint_wero"
                                    ? "TWINT / Wero (paiement instantané)"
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
                                    name="paymentMethod"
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

                      <div>
                        <label
                          htmlFor="guest-message-input"
                          className="mb-1 block text-xs font-semibold text-ink"
                        >
                          Un petit mot pour les parents ? (facultatif)
                        </label>
                        <textarea
                          id="guest-message-input"
                          name="guestMessage"
                          rows={2}
                          maxLength={500}
                          value={guestMessage}
                          onChange={(e) => setGuestMessage(e.target.value)}
                          placeholder={`Joyeux moment à ${initialList.childName} ! (Visible uniquement des parents)`}
                          className="w-full resize-none rounded-xl border border-cream-dark bg-white px-3.5 py-2 text-sm text-ink outline-none transition focus:border-forest"
                        />
                      </div>

                      {errorMsg && (
                        <div className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-3 py-2 text-xs text-terracotta-ink">
                          {errorMsg}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={submitting}
                        className={cn(
                          "flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-semibold shadow-sm transition disabled:opacity-70",
                          drawerEffectiveTab === "partial"
                            ? "bg-forest text-white hover:opacity-95"
                            : hasEventPack
                              ? activeTheme.primaryButtonClass
                              : "bg-terracotta text-white hover:opacity-95"
                        )}
                      >
                        {drawerEffectiveTab === "partial" ? (
                          <Wallet className="h-4 w-4" />
                        ) : (
                          <GiftIcon className="h-4 w-4" />
                        )}
                        {submitting
                          ? "Enregistrement..."
                          : drawerEffectiveTab === "partial"
                            ? `Valider ma participation (${formatEuro(Number.isFinite(parsedPledge) ? parsedPledge : 0)})`
                            : "Réserver ce cadeau (gratuit)"}
                      </button>

                      {drawerIsAddingAnother && drawerMyParticipation && (
                        <button
                          type="button"
                          onClick={() =>
                            setNewPledgeModeByGift((prev) => ({
                              ...prev,
                              [drawerGift.id]: false,
                            }))
                          }
                          className="w-full text-center text-xs font-semibold text-muted hover:text-ink"
                        >
                          ← Revenir à ma précédente participation
                        </button>
                      )}

                      <p className="text-center text-[11px] text-muted">
                        Ton prénom reste privé sur la liste (seuls les parents le
                        voient).
                      </p>
                    </form>
                  )}
                </div>
              ) : (
                /* DÉJÀ RÉSERVÉ / FINANCÉ À 100 % / OFFERT PAR UN AUTRE INVITÉ */
                <div className="space-y-4">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-3 py-1 text-xs font-bold text-forest-ink">
                      <CheckCircle2 className="h-3.5 w-3.5 text-forest" />
                      {drawerStatus === "purchased"
                        ? "Déjà offert par un proche"
                        : drawerStatus === "funded"
                          ? "Offert à 100 % — zéro doublon"
                          : "Déjà réservé par un proche — zéro doublon"}
                    </span>
                    <h3 className="mt-2.5 font-serif text-xl font-bold text-ink">
                      {drawerStatus === "funded"
                        ? "Ce cadeau est déjà complet !"
                        : "Ce cadeau est déjà pris !"}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">
                      « <strong className="text-ink">{drawerGift.title}</strong>{" "}
                      » a déjà été{" "}
                      {drawerStatus === "funded"
                        ? "entièrement offert par des proches"
                        : "réservé par un proche"}{" "}
                      pour éviter tout doublon pour{" "}
                      <strong className="text-ink">
                        {initialList.childName}
                      </strong>
                      .
                    </p>
                  </div>

                  {nextAvailableGift ? (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-forest/25 bg-forest-soft/45 p-3.5 text-xs">
                        <p className="font-bold uppercase tracking-wider text-forest-ink">
                          Suggestion disponible
                        </p>
                        <p className="mt-1 font-serif text-base font-bold text-ink">
                          {nextAvailableGift.title}
                        </p>
                        <p className="mt-0.5 text-muted">
                          {nextAvailableGift.merchant} •{" "}
                          <strong className="tabular-nums text-forest">
                            {formatEuro(nextAvailableGift.price)}
                          </strong>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openGiftDrawer(nextAvailableGift.id)}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
                      >
                        <GiftIcon className="h-4 w-4" />
                        Choisir ce cadeau disponible →
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={closeGiftDrawer}
                      className="w-full rounded-xl border border-cream-dark bg-cream/60 px-4 py-2.5 text-xs font-semibold text-ink hover:border-forest"
                    >
                      Retour à la grille
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
