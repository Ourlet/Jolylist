"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Bot,
  CalendarHeart,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  ExternalLink,
  Filter,
  LayoutGrid,
  Link2,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Rows3,
  Save,
  Share2,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { EventPackStudio } from "@/components/EventPackStudio";
import { GiftAgentStepper } from "@/components/GiftAgentStepper";
import { GiftDetailDrawer } from "@/components/GiftDetailDrawer";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import { UpgradePassModal } from "@/components/UpgradePassModal";
import { trackEvent, type PassModalSource } from "@/lib/analytics";
import {
  EDITORIAL_IMAGES,
  PASSION_TAGS,
  type AgentLog,
  type ChildGender,
  type GiftSuggestion,
  type ListOccasion,
} from "@/lib/mock-data";
import {
  formatIban,
  hasEventPackAccess,
  hasRadarAccess,
  isValidBic,
  isValidIban,
  type PaidPremiumTier,
} from "@/lib/payment-direct";
import {
  addGiftToSupabaseList,
  deleteGiftFromSupabaseList,
  deleteParentListInSupabase,
  getSupabaseClient,
  requestPriceComparisonForGift,
  updateGiftImageInSupabase,
  updateGiftReservationByParent,
  updateParentListSettings,
  updateParticipationStatusByParent,
  type SupabaseGiftItem,
  type SupabaseParentList,
  type SupabaseParticipationItem,
  type SupabaseReservationItem,
} from "@/lib/supabase";
import { cn, formatEuro, toSafeHttpsUrl } from "@/lib/utils";

export type { SupabaseGiftItem, SupabaseParentList };

type GiftStatusFilter = "all" | "available" | "funding" | "reserved" | "purchased";
type GiftViewMode = "grid" | "carousel";
type AddGiftTab = "ai" | "url";

interface ParentListCardProps {
  list: SupabaseParentList;
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
  isDemo?: boolean;
  onDemoChange?: (updated: SupabaseParentList) => void;
  initialFocusGiftId?: string | null;
  onConsumedDeepLink?: () => void;
}

const QUICK_IMAGE_PRESETS = [
  { label: "Coffret", url: EDITORIAL_IMAGES.heroGiftBox },
  { label: "Espace", url: EDITORIAL_IMAGES.spaceKit },
  { label: "Dinos", url: EDITORIAL_IMAGES.dinoKit },
  { label: "Télescope", url: EDITORIAL_IMAGES.telescope },
];

function inferChildDetails(list: SupabaseParentList): {
  name: string;
  age: number;
  gender: ChildGender;
  passions: string[];
  description: string;
  occasion: ListOccasion;
} {
  const ageMatch = list.title.match(/\((\d+)\s*ans?\)/i);
  const nameMatch = list.title.match(/\bde\s+([^(\n]+?)(?:\s*\(|$)/i);
  const occasionRaw = list.occasion.toLowerCase();
  let occasion: ListOccasion = "Anniversaire";
  if (occasionRaw.includes("noël") || occasionRaw.includes("noel")) {
    occasion = "Noël";
  } else if (occasionRaw.includes("naissance")) {
    occasion = "Naissance";
  } else if (occasionRaw.includes("autre")) {
    occasion = "Autre";
  }
  return {
    name: list.childName?.trim() || nameMatch?.[1]?.trim() || "mon enfant",
    age:
      typeof list.childAge === "number" && Number.isFinite(list.childAge)
        ? list.childAge
        : ageMatch
          ? Math.max(0, Math.min(18, Number(ageMatch[1]) || 7))
          : 7,
    gender: list.childGender ?? "Neutre",
    passions: Array.isArray(list.childPassions) ? list.childPassions : [],
    description: list.aiDescription?.trim() || "",
    occasion,
  };
}

function nextTempGiftId(prefix: string): string {
  return `${prefix}-${Date.now()}`;
}

export function ParentListCard({
  list,
  onRefresh,
  onNotice,
  isDemo = false,
  onDemoChange,
  initialFocusGiftId = null,
  onConsumedDeepLink,
}: ParentListCardProps) {
  const inferred = useMemo(() => inferChildDetails(list), [list]);

  const [copied, setCopied] = useState(false);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const setKeyBusy = (key: string, active: boolean) => {
    setBusyIds((prev) => {
      if (active) return { ...prev, [key]: true };
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };
  const isKeyBusy = (key: string) => Boolean(busyIds[key]);

  // Vue Grille / Carrousel + Filtres V2
  const [statusFilter, setStatusFilter] = useState<GiftStatusFilter>("all");
  const [viewMode, setViewMode] = useState<GiftViewMode>("grid");
  const trackRef = useRef<HTMLDivElement | null>(null);

  // Panneau latéral, onglet principal & Modale 3 Pass Premium
  const [activeTab, setActiveTab] = useState<"gifts" | "party">("gifts");
  const [activeDrawerGiftId, setActiveDrawerGiftId] = useState<string | null>(
    null
  );
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradePreferredTier, setUpgradePreferredTier] =
    useState<PaidPremiumTier>("full_pack");

  const hasRadar = hasRadarAccess(list.premiumTier, list.isPremium);
  const hasEventPack = hasEventPackAccess(list.premiumTier, list.isPremium);

  const openUpgradeModal = (
    reason?: string,
    preferredTier: PaidPremiumTier = "full_pack",
    source?: PassModalSource
  ) => {
    const resolvedSource: PassModalSource =
      source ??
      (preferredTier === "radar_pack"
        ? "radar_paywall"
        : preferredTier === "event_pack"
          ? "event_paywall"
          : "header");
    trackEvent("pass_modal_opened", { source: resolvedSource });
    setUpgradeReason(reason ?? null);
    setUpgradePreferredTier(preferredTier);
    setUpgradeModalOpen(true);
  };

  // Paramètres paiement direct (Scénarios 1 & 2) + adresse après réservation
  const [draftShareShipping, setDraftShareShipping] = useState<boolean | null>(
    null
  );
  const [draftPartialEnabled, setDraftPartialEnabled] = useState<
    boolean | null
  >(null);
  const [draftBeneficiary, setDraftBeneficiary] = useState<string | null>(null);
  const [draftIban, setDraftIban] = useState<string | null>(null);
  const [draftBic, setDraftBic] = useState<string | null>(null);
  const [draftTwint, setDraftTwint] = useState<string | null>(null);
  const [draftWero, setDraftWero] = useState<string | null>(null);
  const [draftExternalPotInput, setDraftExternalPotInput] = useState<
    string | null
  >(null);
  const [draftExternalPotLabel, setDraftExternalPotLabel] = useState<
    string | null
  >(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const shareShipping = draftShareShipping ?? list.shareShippingOnReserve;
  const partialFundingEnabled =
    draftPartialEnabled ?? list.partialFundingEnabled;
  const paymentBeneficiary =
    draftBeneficiary ?? (list.paymentBeneficiary ?? "");
  const paymentIban = draftIban ?? (list.paymentIban ?? "");
  const paymentBic = draftBic ?? (list.paymentBic ?? "");
  const paymentTwintPhone =
    draftTwint ?? (list.paymentTwintPhone ?? "");
  const paymentWeroContact =
    draftWero ?? (list.paymentWeroContact ?? "");
  const externalPotInput =
    draftExternalPotInput ?? (list.externalPotUrl ?? "");
  const externalPotLabel =
    draftExternalPotLabel ?? (list.externalPotLabel ?? "");

  useEffect(() => {
    if (!initialFocusGiftId) return;
    const exists = list.gifts.some((g) => g.id === initialFocusGiftId);
    if (!exists) return;

    const frameId = window.requestAnimationFrame(() => {
      setActiveDrawerGiftId(initialFocusGiftId);
      const giftEl = document.getElementById(`gift-${initialFocusGiftId}`);
      giftEl?.scrollIntoView({ behavior: "smooth", block: "center" });
      onConsumedDeepLink?.();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [initialFocusGiftId, list.gifts, onConsumedDeepLink]);

  // Panneau d'ajout de cadeau : IA OU URL / Manuel
  const [showAddGift, setShowAddGift] = useState(false);
  const [addTab, setAddTab] = useState<AddGiftTab>("ai");

  const [aiChildName, setAiChildName] = useState(inferred.name);
  const [aiAge, setAiAge] = useState(inferred.age);
  const [aiGender] = useState<ChildGender>(inferred.gender);
  const [aiPassions, setAiPassions] = useState<string[]>(inferred.passions);
  const [aiDescription, setAiDescription] = useState(inferred.description);
  const seenAiTitlesRef = useRef<Set<string>>(new Set());
  const [isLoadingAi, setIsLoadingAi] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<GiftSuggestion[]>([]);
  const [aiEngineLabel, setAiEngineLabel] = useState<string | null>(null);
  const [aiReasoningSummary, setAiReasoningSummary] = useState<string | null>(
    null
  );
  const [aiError, setAiError] = useState<string | null>(null);
  const [addingSuggestionId, setAddingSuggestionId] = useState<string | null>(
    null
  );

  // Onglet URL / Manuel
  const [externalUrlInput, setExternalUrlInput] = useState("");
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractWarning, setExtractWarning] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newMerchant, setNewMerchant] = useState("");
  const [newPrice, setNewPrice] = useState("45");
  const [newImageUrl, setNewImageUrl] = useState<string>(
    EDITORIAL_IMAGES.heroGiftBox
  );
  const [isAddingGift, setIsAddingGift] = useState(false);

  // KPIs V2 de la liste
  const totalGiftsCount = list.gifts.length;
  const reservedGiftsCount = useMemo(
    () => list.gifts.filter((g) => g.status === "reserved").length,
    [list.gifts]
  );
  const purchasedGiftsCount = useMemo(
    () => list.gifts.filter((g) => g.status === "purchased").length,
    [list.gifts]
  );
  const fundingOrFundedGiftsCount = useMemo(
    () =>
      list.gifts.filter(
        (g) => g.status === "funding" || g.status === "funded"
      ).length,
    [list.gifts]
  );
  const financedOrReservedCount = useMemo(
    () =>
      list.gifts.filter(
        (g) =>
          g.status === "reserved" ||
          g.status === "purchased" ||
          g.status === "funded" ||
          g.status === "funding"
      ).length,
    [list.gifts]
  );
  const availableGiftsCount = totalGiftsCount - financedOrReservedCount;
  const giftCompletionPct =
    totalGiftsCount > 0
      ? Math.round((financedOrReservedCount / totalGiftsCount) * 100)
      : 0;

  const activeParticipations = useMemo(
    () =>
      (list.participations ?? []).filter((p) => p.status !== "cancelled"),
    [list.participations]
  );
  const totalPromisedEuros = useMemo(
    () =>
      Math.round(
        activeParticipations.reduce((sum, p) => sum + p.amountEuros, 0) * 100
      ) / 100,
    [activeParticipations]
  );
  const totalConfirmedBankEuros = useMemo(
    () =>
      Math.round(
        activeParticipations
          .filter(
            (p) =>
              p.status === "confirmed_by_parent" || p.status === "purchased"
          )
          .reduce((sum, p) => sum + p.amountEuros, 0) * 100
      ) / 100,
    [activeParticipations]
  );

  const totalSavingsEuros = useMemo(() => {
    const sum = list.gifts.reduce((acc, g) => {
      const hasVerifiedOffer = g.comparedOffers.some(
        (o) =>
          o.priceVerified === true &&
          o.inStock !== false &&
          o.priceEuros > 0
      );
      if (
        hasVerifiedOffer &&
        typeof g.bestPriceEuros === "number" &&
        g.bestPriceEuros > 0 &&
        g.bestPriceEuros < g.price - 0.01
      ) {
        return acc + (g.price - g.bestPriceEuros);
      }
      return acc;
    }, 0);
    return Math.round(sum * 100) / 100;
  }, [list.gifts]);

  const existingGiftTitles = useMemo(
    () => new Set(list.gifts.map((g) => g.title.trim().toLowerCase())),
    [list.gifts]
  );

  const filteredGifts = useMemo(() => {
    return list.gifts.filter((gift) => {
      if (statusFilter === "available") return gift.status === "available";
      if (statusFilter === "funding")
        return gift.status === "funding" || gift.status === "funded";
      if (statusFilter === "reserved") return gift.status === "reserved";
      if (statusFilter === "purchased") return gift.status === "purchased";
      return true;
    });
  }, [list.gifts, statusFilter]);

  const activeDrawerGift = useMemo(
    () => list.gifts.find((g) => g.id === activeDrawerGiftId) ?? null,
    [list.gifts, activeDrawerGiftId]
  );

  function scrollCarousel(direction: "left" | "right") {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === "left" ? -320 : 320,
      behavior: "smooth",
    });
  }

  async function fetchAiSuggestions(customPassions?: string[]) {
    setAiError(null);
    setIsLoadingAi(true);
    try {
      const excludeTitles = Array.from(
        new Set([
          ...list.gifts.map((g) => g.title),
          ...Array.from(seenAiTitlesRef.current),
          ...aiSuggestions.map((s) => s.title),
        ])
      ).slice(0, 60);

      let accessToken: string | undefined;
      if (!isDemo) {
        const client = getSupabaseClient();
        if (client) {
          const { data: sessionData } = await client.auth.getSession();
          accessToken = sessionData.session?.access_token;
        }
      }

      const res = await fetch("/api/mock-n8n", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          ...(isDemo ? {} : { listId: list.id }),
          childName: aiChildName.trim() || inferred.name,
          age: aiAge,
          gender: aiGender,
          occasion: inferred.occasion,
          passions: customPassions ?? aiPassions,
          description: aiDescription.trim(),
          excludeTitles,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        code?: string;
        error?: string;
        engineLabel?: string;
        reasoningSummary?: string;
        suggestions?: GiftSuggestion[];
      };

      if (
        res.status === 402 &&
        (data.code === "PASS_REQUIRED" ||
          data.code === "PREMIUM_RADAR_REQUIRED")
      ) {
        const msg =
          data.error ||
          "Tu as déjà utilisé ta sélection gratuite sur cette liste. Active le Radar Prix pour des idées à volonté.";
        setAiError(msg);
        openUpgradeModal(msg, "radar_pack", "radar_paywall");
        return;
      }

      if (!res.ok || !data.ok || !Array.isArray(data.suggestions)) {
        setAiError(
          data.error || "Impossible de trouver des idées pour le moment."
        );
        return;
      }
      const existingTitles = new Set(
        aiSuggestions.map((s) => s.title.trim().toLowerCase()).filter(Boolean)
      );
      const existingIds = new Set(aiSuggestions.map((s) => s.id));
      const batchTs = Date.now().toString(36);
      const dedupedFresh: GiftSuggestion[] = [];
      for (
        let idx = 0;
        idx < data.suggestions.length && dedupedFresh.length < 5;
        idx += 1
      ) {
        const item = data.suggestions[idx];
        const normTitle = item.title.trim().toLowerCase();
        if (!normTitle || existingTitles.has(normTitle)) continue;
        existingTitles.add(normTitle);
        const uniqueId = existingIds.has(item.id)
          ? `${item.id}-${batchTs}-${idx}`
          : item.id;
        existingIds.add(uniqueId);
        dedupedFresh.push(
          uniqueId === item.id ? item : { ...item, id: uniqueId }
        );
      }
      for (const s of dedupedFresh) {
        if (s.title) seenAiTitlesRef.current.add(s.title);
      }
      if (dedupedFresh.length > 0) {
        setAiSuggestions((prev) => [...prev, ...dedupedFresh].slice(-30));
      }
      setAiEngineLabel(data.engineLabel ?? null);
      setAiReasoningSummary(data.reasoningSummary ?? null);
      trackEvent("ideas_generated", {
        occasion: list.occasion,
        context: "dashboard",
      });
      if (!isDemo) {
        void onRefresh();
      }
    } catch {
      setAiError("Oups, la connexion a été interrompue. Réessaie dans un instant.");
    } finally {
      setIsLoadingAi(false);
    }
  }

  function openAddPanel(tab: AddGiftTab) {
    if (showAddGift && addTab === tab) {
      setShowAddGift(false);
      return;
    }
    setAddTab(tab);
    setShowAddGift(true);
  }

  function toggleAiPassion(label: string) {
    setAiPassions((prev) =>
      prev.includes(label) ? prev.filter((p) => p !== label) : [...prev, label]
    );
  }

  const handleCopyShareUrl = async () => {
    const encodedSlug = encodeURIComponent(list.slug);
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/liste/${encodedSlug}`
        : `https://jolylist.com/liste/${encodedSlug}`;
    try {
      await navigator.clipboard.writeText(url);
      trackEvent("list_shared", { channel: "copy_link" });
    } catch {
      // Fallback silencieux
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2600);
  };

  const handleToggleShareShipping = async (nextChecked: boolean) => {
    setDraftShareShipping(nextChecked);
    if (isDemo && onDemoChange) {
      onDemoChange({ ...list, shareShippingOnReserve: nextChecked });
      setDraftShareShipping(null);
      onNotice(
        nextChecked
          ? "Adresse de livraison partagée après réservation (démo) ✓"
          : "Partage d'adresse désactivé (démo)."
      );
      return;
    }
    setSavingSettings(true);
    const res = await updateParentListSettings(list.id, {
      shareShippingOnReserve: nextChecked,
    });
    setSavingSettings(false);
    setDraftShareShipping(null);
    if (!res.ok) {
      onNotice(res.error || "Impossible d'enregistrer ce paramètre.");
      return;
    }
    onNotice(
      nextChecked
        ? "Ton adresse sera partagée uniquement au proche qui réserve un cadeau entier ✓"
        : "Ton adresse reste masquée après réservation."
    );
    await onRefresh();
  };

  const resetDirectPaymentDrafts = () => {
    setDraftPartialEnabled(null);
    setDraftBeneficiary(null);
    setDraftIban(null);
    setDraftBic(null);
    setDraftTwint(null);
    setDraftWero(null);
    setDraftExternalPotInput(null);
    setDraftExternalPotLabel(null);
  };

  const handleSaveDirectPaymentSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const ibanClean = paymentIban.replace(/\s+/g, "").toUpperCase();
    if (ibanClean && !isValidIban(ibanClean)) {
      onNotice(
        "L'IBAN saisi n'est pas valide (vérifie le code pays et les chiffres)."
      );
      return;
    }
    const bicClean = paymentBic.replace(/\s+/g, "").toUpperCase();
    if (bicClean && !isValidBic(bicClean)) {
      onNotice(
        "Le code BIC/SWIFT saisi est invalide (8 ou 11 caractères alphanumériques)."
      );
      return;
    }
    const potClean = externalPotInput.trim();
    if (potClean && !potClean.startsWith("https://")) {
      onNotice("Le lien cagnotte externe doit commencer par https://");
      return;
    }

    const payload = {
      partialFundingEnabled,
      paymentBeneficiary: paymentBeneficiary.trim() || null,
      paymentIban: ibanClean ? formatIban(ibanClean) : null,
      paymentBic: bicClean || null,
      paymentTwintPhone: paymentTwintPhone.trim() || null,
      paymentWeroContact: paymentWeroContact.trim() || null,
      externalPotUrl: potClean || null,
      externalPotLabel: externalPotLabel.trim() || null,
    };

    if (isDemo && onDemoChange) {
      onDemoChange({
        ...list,
        partialFundingEnabled: payload.partialFundingEnabled,
        paymentBeneficiary: payload.paymentBeneficiary,
        paymentIban: ibanClean || null,
        paymentBic: payload.paymentBic,
        paymentTwintPhone: payload.paymentTwintPhone,
        paymentWeroContact: payload.paymentWeroContact,
        externalPotUrl: payload.externalPotUrl,
        externalPotLabel: payload.externalPotLabel,
      });
      resetDirectPaymentDrafts();
      onNotice("Paramètres de paiement direct enregistrés (démo) ✓");
      return;
    }

    setSavingSettings(true);
    const res = await updateParentListSettings(list.id, {
      ...payload,
      paymentIban: ibanClean || null,
    });
    setSavingSettings(false);
    if (!res.ok) {
      onNotice(res.error || "Impossible d'enregistrer ces coordonnées.");
      return;
    }
    resetDirectPaymentDrafts();
    onNotice("Paramètres de paiement direct enregistrés ✓");
    await onRefresh();
  };

  const handleUpdateParticipationStatus = async (
    participation: SupabaseParticipationItem,
    status: "confirmed_by_parent" | "purchased" | "cancelled"
  ) => {
    if (isDemo && onDemoChange) {
      const nextParticipations = (list.participations ?? []).map((p) =>
        p.id === participation.id ? { ...p, status } : p
      );
      const nextGifts = list.gifts.map((g) => {
        if (g.id !== participation.giftId) return g;
        const giftParts = nextParticipations.filter((p) => p.giftId === g.id);
        const active = giftParts.filter((p) => p.status !== "cancelled");
        const funded =
          Math.round(active.reduce((s, p) => s + p.amountEuros, 0) * 100) /
          100;
        const hasFullPurchased = active.some(
          (p) =>
            p.participationType === "full_reservation" &&
            p.status === "purchased"
        );
        const hasFull = active.some(
          (p) => p.participationType === "full_reservation"
        );
        let nextStatus = g.status;
        if (hasFullPurchased) nextStatus = "purchased";
        else if (hasFull) nextStatus = "reserved";
        else if (funded >= g.price - 0.01 && funded > 0) nextStatus = "funded";
        else if (funded > 0) nextStatus = "funding";
        else nextStatus = "available";
        return {
          ...g,
          status: nextStatus,
          fundedEuros: funded,
          participations: giftParts,
        };
      });
      onDemoChange({
        ...list,
        gifts: nextGifts,
        participations: nextParticipations,
      });
      onNotice(
        status === "confirmed_by_parent"
          ? `Virement de ${participation.guestName} confirmé reçu ✓`
          : status === "purchased"
            ? `Cadeau marqué acheté ✓`
            : `Participation de ${participation.guestName} annulée.`
      );
      return;
    }

    setKeyBusy(participation.giftId, true);
    const res = await updateParticipationStatusByParent(
      participation.id,
      status
    );
    setKeyBusy(participation.giftId, false);
    if (!res.ok) {
      onNotice(res.error || "Impossible de mettre à jour la participation.");
      return;
    }
    onNotice(
      status === "confirmed_by_parent"
        ? `Paiement de ${participation.guestName} confirmé reçu ✓`
        : status === "purchased"
          ? `Cadeau marqué acheté ✓`
          : `Participation de ${participation.guestName} annulée.`
    );
    await onRefresh();
  };

  const handleDeleteList = async () => {
    if (
      !window.confirm(
        `Supprimer définitivement la liste « ${list.title} » et tous ses cadeaux ?`
      )
    ) {
      return;
    }
    if (isDemo) {
      onNotice("La liste de démonstration ne peut pas être supprimée.");
      return;
    }
    setKeyBusy(list.id, true);
    const res = await deleteParentListInSupabase(list.id);
    setKeyBusy(list.id, false);
    if (!res.ok) {
      onNotice(res.error || "Impossible de supprimer cette liste.");
      return;
    }
    onNotice(`Liste « ${list.title} » supprimée.`);
    await onRefresh();
  };

  const handleDeleteGift = async (gift: SupabaseGiftItem) => {
    if (gift.status === "purchased") {
      onNotice("Impossible de supprimer un cadeau déjà confirmé offert.");
      return;
    }
    if (!window.confirm(`Retirer « ${gift.title} » de cette liste ?`)) return;

    if (isDemo && onDemoChange) {
      const nextGifts = list.gifts.filter((g) => g.id !== gift.id);
      onDemoChange({
        ...list,
        giftsCount: nextGifts.length,
        gifts: nextGifts,
      });
      if (activeDrawerGiftId === gift.id) setActiveDrawerGiftId(null);
      onNotice(`« ${gift.title} » retiré de la liste démo.`);
      return;
    }

    setKeyBusy(gift.id, true);
    const res = await deleteGiftFromSupabaseList(gift.id);
    setKeyBusy(gift.id, false);
    if (!res.ok) {
      onNotice(res.error || "Impossible de retirer ce cadeau.");
      return;
    }
    if (activeDrawerGiftId === gift.id) setActiveDrawerGiftId(null);
    onNotice(`« ${gift.title} » retiré de la liste.`);
    await onRefresh();
  };

  const handleComparePrices = async (gift: SupabaseGiftItem) => {
    setKeyBusy(gift.id, true);
    try {
      if (isDemo && onDemoChange) {
        const discounted = Math.max(10, Math.round(gift.price * 0.88 * 100) / 100);
        const offers = [
          {
            merchant: "Fnac",
            priceEuros: discounted,
            url: gift.externalUrl || "https://www.fnac.com/",
            inStock: true,
            isRecommended: true,
          },
          {
            merchant: gift.merchant,
            priceEuros: gift.price,
            url: gift.externalUrl,
            inStock: true,
          },
        ];
        const demoLog: AgentLog = {
          id: nextTempGiftId("demo-log"),
          listId: list.id,
          giftId: gift.id,
          timestamp: "À l'instant",
          listTitle: list.title,
          status: "done",
          title: `Meilleur prix vérifié : ${gift.title}`,
          detail: `Meilleur prix trouvé chez Fnac à ${formatEuro(discounted)} (-${formatEuro(gift.price - discounted)}).`,
          badge: "Prix vérifiés",
        };
        onDemoChange({
          ...list,
          gifts: list.gifts.map((g) =>
            g.id === gift.id
              ? {
                ...g,
                comparedOffers: offers,
                bestPriceEuros: discounted,
                offersUpdatedAt: new Date().toISOString(),
              }
              : g
          ),
          agentLogs: [demoLog, ...(list.agentLogs ?? [])],
        });
        onNotice(`Prix actualisés pour « ${gift.title} » ✓`);
        return;
      }

      const res = await requestPriceComparisonForGift(
        list.id,
        list.title,
        gift.id,
        gift.title,
        gift.merchant,
        gift.price,
        gift.externalUrl
      );

      if (!res.ok) {
        if (
          res.code === "PASS_REQUIRED" ||
          res.code === "PREMIUM_RADAR_REQUIRED"
        ) {
          openUpgradeModal(
            res.error ||
            "Le comparateur de prix est inclus avec le Radar Prix (4,90 €) ou le Pack Complet.",
            "radar_pack",
            "radar_paywall"
          );
          return;
        }
        onNotice(res.error || "Impossible de comparer les prix pour le moment.");
        return;
      }

      const savingsMsg =
        typeof res.savingsEuros === "number" && res.savingsEuros > 0.01
          ? ` (-${formatEuro(res.savingsEuros)} détectés !)`
          : "";
      onNotice(
        res.fromCache
          ? `Meilleurs prix chargés pour « ${gift.title} »${savingsMsg} ✓`
          : `Prix actualisés pour « ${gift.title} »${savingsMsg} ✓`
      );
      await onRefresh();
    } finally {
      setKeyBusy(gift.id, false);
    }
  };

  const handleReleaseReservation = async (gift: SupabaseGiftItem) => {
    if (
      !window.confirm(
        `Libérer « ${gift.title} » pour qu'un autre proche puisse le réserver ?`
      )
    ) {
      return;
    }

    if (isDemo && onDemoChange) {
      onDemoChange({
        ...list,
        gifts: list.gifts.map((g) =>
          g.id === gift.id
            ? { ...g, status: "available", reservation: null }
            : g
        ),
        reservations: list.reservations.filter((r) => r.giftId !== gift.id),
      });
      onNotice(`« ${gift.title} » est à nouveau disponible ✓`);
      return;
    }

    setKeyBusy(gift.id, true);
    const res = await updateGiftReservationByParent(gift.id, "cancel");
    setKeyBusy(gift.id, false);
    if (!res.ok) {
      onNotice(res.error || "Impossible de libérer ce cadeau.");
      return;
    }
    onNotice(`« ${gift.title} » est à nouveau disponible pour tes proches ✓`);
    await onRefresh();
  };

  const handleMarkPurchased = async (gift: SupabaseGiftItem) => {
    if (isDemo && onDemoChange) {
      onDemoChange({
        ...list,
        gifts: list.gifts.map((g) =>
          g.id === gift.id
            ? {
              ...g,
              status: "purchased",
              reservation: g.reservation
                ? { ...g.reservation, status: "purchased" }
                : null,
            }
            : g
        ),
        reservations: list.reservations.map((r) =>
          r.giftId === gift.id ? { ...r, status: "purchased" } : r
        ),
      });
      onNotice(`« ${gift.title} » marqué comme offert ✓`);
      return;
    }

    setKeyBusy(gift.id, true);
    const res = await updateGiftReservationByParent(gift.id, "mark_purchased");
    setKeyBusy(gift.id, false);
    if (!res.ok) {
      onNotice(res.error || "Impossible de confirmer cet achat.");
      return;
    }
    onNotice(`« ${gift.title} » marqué comme offert ✓`);
    await onRefresh();
  };

  const handleSaveGiftImage = async (
    giftId: string,
    nextUrl: string
  ): Promise<boolean> => {
    const cleanUrl = nextUrl.trim();
    if (!cleanUrl) return false;

    if (isDemo && onDemoChange) {
      onDemoChange({
        ...list,
        gifts: list.gifts.map((g) =>
          g.id === giftId ? { ...g, imageUrl: cleanUrl } : g
        ),
      });
      onNotice("Photo mise à jour (aperçu démo) ✓");
      return true;
    }

    setKeyBusy(giftId, true);
    const res = await updateGiftImageInSupabase(giftId, cleanUrl);
    setKeyBusy(giftId, false);
    if (!res.ok) {
      onNotice(res.error || "Impossible de modifier la photo.");
      return false;
    }
    onNotice("Photo du cadeau mise à jour ✓");
    await onRefresh();
    return true;
  };

  const handleExtractUrl = async () => {
    if (!externalUrlInput.trim()) return;
    setExtractWarning(null);
    setIsExtracting(true);
    try {
      const res = await fetch("/api/extract-gift-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: externalUrlInput.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        warning?: string | null;
        error?: string;
        gift?: {
          title: string;
          merchant: string;
          price: number;
          imageUrl: string;
          externalUrl: string;
        };
      };
      if (!res.ok || !data.gift) {
        setExtractWarning(data.error || "Impossible d'analyser cette URL.");
        return;
      }
      setNewTitle(data.gift.title);
      setNewMerchant(data.gift.merchant);
      setNewPrice(String(data.gift.price));
      setNewImageUrl(data.gift.imageUrl || EDITORIAL_IMAGES.heroGiftBox);
      if (data.warning) {
        setExtractWarning(data.warning);
      }
    } catch {
      setExtractWarning("Erreur réseau lors de l'analyse du lien.");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleAddGiftFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const price = Math.max(1, Math.round((Number(newPrice) || 40) * 100) / 100);

    const hasUrl = Boolean(externalUrlInput.trim());

    if (isDemo && onDemoChange) {
      const newGift: SupabaseGiftItem = {
        id: nextTempGiftId("demo-url"),
        position: list.gifts.length,
        source: hasUrl ? "parent_url" : "ai_curated",
        title: newTitle.trim(),
        category: "Lien choisi par le parent",
        price,
        merchant: newMerchant.trim() || "Boutique partenaire",
        externalUrl: externalUrlInput.trim() || null,
        imageUrl: newImageUrl.trim() || EDITORIAL_IMAGES.heroGiftBox,
        whyIdeal: "Ajouté par le parent.",
        status: "available",
        fundedEuros: 0,
        comparedOffers: [],
        offersUpdatedAt: null,
        bestPriceEuros: null,
        reservation: null,
        participations: [],
      };
      onDemoChange({
        ...list,
        giftsCount: list.gifts.length + 1,
        gifts: [...list.gifts, newGift],
      });
      trackEvent("gift_added", { method: hasUrl ? "url" : "manual" });
      onNotice(`« ${newTitle.trim()} » ajouté à la liste démo ✓`);
      setExternalUrlInput("");
      setNewTitle("");
      setNewMerchant("");
      setNewPrice("45");
      setNewImageUrl(EDITORIAL_IMAGES.heroGiftBox);
      setShowAddGift(false);
      return;
    }

    setIsAddingGift(true);
    const res = await addGiftToSupabaseList(list.id, {
      title: newTitle,
      merchant: newMerchant || "Boutique partenaire",
      price,
      imageUrl: newImageUrl || EDITORIAL_IMAGES.heroGiftBox,
      externalUrl: externalUrlInput.trim() || undefined,
      position: list.gifts.length,
    });
    setIsAddingGift(false);

    if (!res.ok) {
      onNotice(res.error || "Impossible d'ajouter ce cadeau.");
      return;
    }

    trackEvent("gift_added", { method: hasUrl ? "url" : "manual" });
    onNotice(`« ${newTitle.trim()} » ajouté à « ${list.title} » ✓`);
    setExternalUrlInput("");
    setNewTitle("");
    setNewMerchant("");
    setNewPrice("45");
    setNewImageUrl(EDITORIAL_IMAGES.heroGiftBox);
    setShowAddGift(false);
    await onRefresh();
  };

  const handleAddAiSuggestion = async (suggestion: GiftSuggestion) => {
    setAddingSuggestionId(suggestion.id);
    try {
      if (isDemo && onDemoChange) {
        const newGift: SupabaseGiftItem = {
          id: nextTempGiftId("demo-ai"),
          position: list.gifts.length,
          source: "ai_curated",
          title: suggestion.title,
          category: suggestion.category,
          price: suggestion.price,
          merchant: suggestion.merchant,
          externalUrl: suggestion.externalUrl ?? null,
          imageUrl: suggestion.imageUrl || EDITORIAL_IMAGES.heroGiftBox,
          whyIdeal: suggestion.whyIdeal,
          status: "available",
          fundedEuros: 0,
          comparedOffers: [],
          offersUpdatedAt: null,
          bestPriceEuros: null,
          reservation: null,
          participations: [],
        };
        onDemoChange({
          ...list,
          giftsCount: list.gifts.length + 1,
          gifts: [...list.gifts, newGift],
        });
        trackEvent("gift_added", { method: "suggestion" });
        onNotice(`« ${suggestion.title} » ajouté à la liste démo ✓`);
        return;
      }

      const res = await addGiftToSupabaseList(list.id, {
        title: suggestion.title,
        merchant: suggestion.merchant,
        price: suggestion.price,
        imageUrl: suggestion.imageUrl,
        externalUrl: suggestion.externalUrl,
        ean: suggestion.ean ?? null,
        category: suggestion.category,
        whyIdeal: suggestion.whyIdeal,
        position: list.gifts.length,
      });

      if (!res.ok) {
        onNotice(res.error || "Impossible d'ajouter cette suggestion.");
        return;
      }

      trackEvent("gift_added", { method: "suggestion" });
      onNotice(`« ${suggestion.title} » ajouté à « ${list.title} » ✓`);
      await onRefresh();
    } finally {
      setAddingSuggestionId(null);
    }
  };

  const tierBadge =
    list.premiumTier === "full_pack"
      ? {
        label: "Pack Complet",
        className: "bg-amber-100 text-amber-900",
      }
      : list.premiumTier === "event_pack"
        ? {
          label: "Pack Fête",
          className: "bg-terracotta-soft text-terracotta-ink",
        }
        : list.premiumTier === "radar_pack"
          ? {
            label: "Radar Prix",
            className: "bg-forest-soft text-forest-ink",
          }
          : {
            label: "Gratuit",
            className: "bg-cream-dark text-ink",
          };

  const cleanDraftIban = paymentIban.replace(/\s+/g, "").toUpperCase();
  const ibanPreviewValid = cleanDraftIban ? isValidIban(cleanDraftIban) : null;

  return (
    <article
      id={`list-${list.id}`}
      className="flex scroll-mt-24 flex-col gap-5 rounded-2xl border border-cream-dark bg-white p-5 shadow-editorial sm:p-7"
    >
      {/* En-tête de la liste */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-cream-dark pb-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {isDemo && (
              <span className="rounded-full bg-cream-dark px-2.5 py-0.5 text-[11px] font-bold text-ink">
                Exemple interactif
              </span>
            )}
            <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-[11px] font-semibold text-forest-ink">
              {list.occasion}
              {list.eventDate ? ` • ${list.eventDate}` : ""}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                tierBadge.className
              )}
            >
              {list.premiumTier !== "free" ? (
                <Crown className="h-3 w-3" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              {tierBadge.label}
            </span>
            {list.partialFundingEnabled && (
              <span className="inline-flex items-center gap-1 rounded-full border border-forest/30 bg-forest-soft/60 px-2.5 py-0.5 text-[11px] font-semibold text-forest-ink">
                <Wallet className="h-3 w-3" />
                Paiement direct actif (0 % frais)
              </span>
            )}
          </div>

          <h3 className="font-serif text-2xl font-bold text-ink">
            {list.title}
          </h3>
          <p className="text-xs text-muted">
            Lien invité :{" "}
            <span className="font-medium text-ink">
              jolylist.com/liste/{list.slug}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {list.premiumTier !== "full_pack" && (
            <button
              type="button"
              onClick={() => openUpgradeModal(undefined, "full_pack", "header")}
              className="inline-flex items-center gap-1.5 rounded-sm bg-forest px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-95"
            >
              <Crown className="h-3.5 w-3.5" />
              <span>Pass Premium dès 4,90 €</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleCopyShareUrl()}
            className="inline-flex items-center gap-1.5 rounded-sm border border-outline-variant bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:border-forest hover:bg-cream"
          >
            <Share2 className="h-3.5 w-3.5 text-forest" />
            <span>{copied ? "Lien copié ✓" : "Partager aux proches"}</span>
          </button>

          <Link
            href={`/liste/${list.slug}`}
            className="inline-flex items-center gap-1.5 rounded-sm border border-forest/35 bg-forest-soft/60 px-3.5 py-2 text-xs font-semibold text-forest-ink hover:bg-forest hover:text-white"
          >
            <span>Aperçu invité</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>

          {!isDemo && (
            <button
              type="button"
              disabled={isKeyBusy(list.id)}
              onClick={() => void handleDeleteList()}
              aria-label={`Supprimer la liste ${list.title}`}
              className="inline-flex items-center justify-center rounded-sm border border-cream-dark p-2 text-muted hover:border-terracotta/40 hover:text-terracotta disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* KPI Barre : Cadeaux financés/réservés + Promis vs Confirmé reçu en banque */}
      <div className="rounded-xl border border-cream-dark bg-cream/45 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-serif text-lg font-bold tabular-nums text-ink">
              {financedOrReservedCount} / {totalGiftsCount} cadeaux réservés ou
              offerts
            </span>
            <span className="font-semibold tabular-nums text-forest">
              ({giftCompletionPct} %)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-cream-dark bg-white px-2.5 py-0.5 text-[11px] font-semibold text-ink">
              Promis :{" "}
              <strong className="tabular-nums">
                {formatEuro(totalPromisedEuros)}
              </strong>
            </span>
            <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-[11px] font-bold text-forest-ink">
              Confirmé reçu (banque) :{" "}
              <strong className="tabular-nums">
                {formatEuro(totalConfirmedBankEuros)}
              </strong>
            </span>
            {totalSavingsEuros > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-terracotta-soft px-2.5 py-0.5 text-[11px] font-bold text-terracotta-ink">
                <Tag className="h-3 w-3" />-{formatEuro(totalSavingsEuros)}{" "}
                économisés
              </span>
            )}
          </div>
        </div>
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-cream-dark">
          <div
            className="h-full rounded-full bg-forest transition-all duration-progress-fill ease-progress-fill"
            style={{ width: `${giftCompletionPct}%` }}
          />
        </div>
      </div>

      {/* Bandeau d'upgrade clair des 3 Pass uniques (si non full_pack) */}
      {list.premiumTier !== "full_pack" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/75 p-4 text-xs">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 font-bold text-ink">
              <Crown className="h-4 w-4 text-amber-700" />
              Besoin d&apos;un coup de pouce en plus ? (paiement unique, sans
              abonnement)
            </p>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
              {!hasRadar && (
                <button
                  type="button"
                  onClick={() =>
                    openUpgradeModal(undefined, "radar_pack", "banner")
                  }
                  className="rounded-full border border-forest/30 bg-white px-2.5 py-0.5 font-semibold text-forest-ink hover:bg-forest-soft"
                >
                  Radar Prix — 4,90 €
                </button>
              )}
              {!hasEventPack && (
                <button
                  type="button"
                  onClick={() =>
                    openUpgradeModal(undefined, "event_pack", "banner")
                  }
                  className="rounded-full border border-terracotta/30 bg-white px-2.5 py-0.5 font-semibold text-terracotta-ink hover:bg-terracotta-soft"
                >
                  Pack Fête — 7,90 €
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  openUpgradeModal(undefined, "full_pack", "banner")
                }
                className="rounded-full border border-amber-400 bg-amber-100 px-2.5 py-0.5 font-bold text-amber-900 hover:bg-amber-200"
              >
                Pack Complet — 9,90 € • Meilleure offre
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openUpgradeModal(undefined, "full_pack", "banner")}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-forest px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-95"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Comparer les 3 Pass
          </button>
        </div>
      )}

      {/* Onglets : Cadeaux & Paiement direct vs Pack Fête */}
      <div className="flex flex-wrap gap-2 border-b border-cream-dark pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("gifts")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition",
            activeTab === "gifts"
              ? "border-forest bg-forest text-white"
              : "border-cream-dark bg-cream/45 text-ink hover:border-forest/40"
          )}
        >
          <Wallet className="h-3.5 w-3.5" />
          Cadeaux &amp; Paiement direct ({totalGiftsCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("party")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition",
            activeTab === "party"
              ? "border-terracotta bg-terracotta text-white"
              : "border-cream-dark bg-cream/45 text-ink hover:border-terracotta/40"
          )}
        >
          <CalendarHeart className="h-3.5 w-3.5" />
          Pack Fête (Invitation QR • RSVP • Mercis)
          {!hasEventPack && (
            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
              7,90 €
            </span>
          )}
        </button>
      </div>

      {activeTab === "party" ? (
        <div className="min-w-0 max-w-full overflow-hidden">
          <EventPackStudio
            list={list}
            isDemo={isDemo}
            onDemoChange={onDemoChange}
            onRefresh={onRefresh}
            onNotice={onNotice}
            onOpenUpgradePass={openUpgradeModal}
          />
        </div>
      ) : (
        <>
          {/* Paramètres gratuits : Adresse après réservation + Paiement direct (Scénarios 1 & 2) */}
          <div className="space-y-3 rounded-xl border border-cream-dark bg-cream/35 p-4 text-xs">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-cream-dark bg-white p-3">
              <input
                type="checkbox"
                checked={shareShipping}
                disabled={savingSettings}
                onChange={(e) => void handleToggleShareShipping(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded accent-forest"
              />
              <div>
                <span className="font-semibold text-ink">
                  Partager mon adresse postale uniquement au proche qui réserve
                  un cadeau entier
                </span>
                <p className="mt-0.5 text-[11px] text-muted">
                  Masquée sur la page publique, dévoilée seulement après
                  validation de la réservation.
                </p>
              </div>
            </label>

            <form
              onSubmit={handleSaveDirectPaymentSettings}
              className="space-y-3 rounded-lg border border-cream-dark bg-white p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={partialFundingEnabled}
                    disabled={savingSettings}
                    onChange={(e) => setDraftPartialEnabled(e.target.checked)}
                    className="h-4 w-4 shrink-0 rounded accent-forest"
                  />
                  <div>
                    <span className="font-semibold text-ink">
                      Activer les cadeaux à plusieurs (100 % gratuit, reçu
                      directement chez toi)
                    </span>
                    <p className="text-[11px] text-muted">
                      0 % de commission : tes proches participent par TWINT,
                      Wero, virement ou via ta cagnotte.
                    </p>
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-forest px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingSettings ? "Enregistrement..." : "Enregistrer"}
                </button>
              </div>

              {partialFundingEnabled && (
                <div className="grid gap-3 border-t border-cream-dark pt-3 lg:grid-cols-2">
                  {/* Scénario 1 : Virement / Paiement direct */}
                  <div className="space-y-2.5 rounded-lg border border-cream-dark bg-cream/35 p-3">
                    <p className="font-bold text-ink">
                      Option 1 — Virement bancaire, TWINT ou Wero (0 % de frais)
                    </p>
                    <input
                      type="text"
                      value={paymentBeneficiary}
                      disabled={savingSettings}
                      onChange={(e) => setDraftBeneficiary(e.target.value)}
                      placeholder="Nom du bénéficiaire (ex : Camille Martin)"
                      aria-label="Nom du bénéficiaire"
                      className="w-full rounded-md border border-cream-dark bg-white px-2.5 py-1.5 text-xs outline-none focus:border-forest"
                    />
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-[11px] font-medium text-muted">
                          IBAN (CH / FR / UE)
                        </span>
                        {ibanPreviewValid !== null && (
                          <span
                            className={cn(
                              "text-[10px] font-bold",
                              ibanPreviewValid
                                ? "text-forest"
                                : "text-terracotta"
                            )}
                          >
                            {ibanPreviewValid
                              ? "IBAN valide ✓"
                              : "IBAN incomplet ou invalide"}
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        value={paymentIban}
                        disabled={savingSettings}
                        onChange={(e) => setDraftIban(e.target.value)}
                        placeholder="FR76 3000 6000 0112 3456 7890 189"
                        aria-label="IBAN"
                        className="w-full rounded-md border border-cream-dark bg-white px-2.5 py-1.5 font-mono text-xs uppercase outline-none focus:border-forest"
                      />
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <input
                        type="text"
                        value={paymentBic}
                        disabled={savingSettings}
                        onChange={(e) => setDraftBic(e.target.value)}
                        placeholder="BIC (facultatif)"
                        aria-label="BIC"
                        className="rounded-md border border-cream-dark bg-white px-2.5 py-1.5 font-mono text-xs uppercase outline-none focus:border-forest"
                      />
                      <input
                        type="text"
                        value={paymentTwintPhone}
                        disabled={savingSettings}
                        onChange={(e) => setDraftTwint(e.target.value)}
                        placeholder="TWINT (+41...)"
                        aria-label="Numéro TWINT"
                        className="rounded-md border border-cream-dark bg-white px-2.5 py-1.5 text-xs outline-none focus:border-forest"
                      />
                      <input
                        type="text"
                        value={paymentWeroContact}
                        disabled={savingSettings}
                        onChange={(e) => setDraftWero(e.target.value)}
                        placeholder="Wero (+33...)"
                        aria-label="Contact Wero"
                        className="rounded-md border border-cream-dark bg-white px-2.5 py-1.5 text-xs outline-none focus:border-forest"
                      />
                    </div>
                    <p className="inline-flex items-start gap-1.5 text-[11px] text-muted">
                      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
                      <span>
                        Ton IBAN n&apos;est jamais public : il n&apos;est
                        affiché qu&apos;aux proches qui valident une
                        participation.
                      </span>
                    </p>
                  </div>

                  {/* Scénario 2 : Cagnotte externe */}
                  <div className="space-y-2.5 rounded-lg border border-cream-dark bg-cream/35 p-3">
                    <p className="font-bold text-ink">
                      Option 2 — Lien de cagnotte externe
                    </p>
                    <input
                      type="url"
                      value={externalPotInput}
                      disabled={savingSettings}
                      onChange={(e) => setDraftExternalPotInput(e.target.value)}
                      placeholder="https://paypal.me/monnom ou Lydia / Revolut.me"
                      aria-label="URL cagnotte externe"
                      className="w-full rounded-md border border-cream-dark bg-white px-2.5 py-1.5 text-xs outline-none focus:border-forest"
                    />
                    <input
                      type="text"
                      value={externalPotLabel}
                      disabled={savingSettings}
                      onChange={(e) => setDraftExternalPotLabel(e.target.value)}
                      placeholder="Libellé bouton (ex : Cagnotte PayPal de Léo)"
                      aria-label="Libellé cagnotte externe"
                      className="w-full rounded-md border border-cream-dark bg-white px-2.5 py-1.5 text-xs outline-none focus:border-forest"
                    />
                    <p className="text-[11px] text-muted">
                      Combinable avec le virement direct : tes proches
                      choisissent leur moyen préféré.
                    </p>
                  </div>
                </div>
              )}
            </form>
          </div>

          {/* Barre outils catalogue : Filtres + Ajout IA / URL + Switch Grille/Carrousel */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="mr-1 inline-flex items-center gap-1 font-semibold text-muted">
                <Filter className="h-3.5 w-3.5" />
                Filtrer :
              </span>
              {(
                [
                  { id: "all", label: `Tous (${totalGiftsCount})` },
                  { id: "available", label: `Disponibles (${availableGiftsCount})` },
                  {
                    id: "funding",
                    label: `Cagnottes (${fundingOrFundedGiftsCount})`,
                  },
                  { id: "reserved", label: `Réservés (${reservedGiftsCount})` },
                  { id: "purchased", label: `Offerts (${purchasedGiftsCount})` },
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

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openAddPanel("ai")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-semibold transition",
                  showAddGift && addTab === "ai"
                    ? "border-terracotta bg-terracotta text-white"
                    : "border-terracotta/40 bg-terracotta-soft text-terracotta-ink hover:bg-terracotta hover:text-white"
                )}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Idées cadeaux
              </button>

              <button
                type="button"
                onClick={() => openAddPanel("url")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-semibold transition",
                  showAddGift && addTab === "url"
                    ? "border-forest bg-forest text-white"
                    : "border-outline-variant bg-white text-ink hover:border-forest"
                )}
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter un cadeau / URL
              </button>

              <div className="inline-flex rounded-lg border border-cream-dark bg-cream/60 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition",
                    viewMode === "grid"
                      ? "bg-white text-ink shadow-xs"
                      : "text-muted hover:text-ink"
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Grille
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("carousel")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition",
                    viewMode === "carousel"
                      ? "bg-white text-ink shadow-xs"
                      : "text-muted hover:text-ink"
                  )}
                >
                  <Rows3 className="h-3.5 w-3.5" />
                  Carrousel
                </button>
              </div>

              {viewMode === "carousel" && filteredGifts.length > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => scrollCarousel("left")}
                    aria-label="Défiler vers la gauche"
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-cream-dark bg-white text-ink hover:border-forest"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollCarousel("right")}
                    aria-label="Défiler vers la droite"
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-cream-dark bg-white text-ink hover:border-forest"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Panneau dépliable : Ajout cadeau IA ou URL */}
          {showAddGift && (
            <div className="rounded-xl border border-cream-dark bg-cream/55 p-4">
              {addTab === "ai" ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 sm:flex sm:items-start sm:justify-between">
                    <div className="min-w-0 sm:flex-1">
                      <h4 className="font-serif text-base font-bold text-ink">
                        Idées sur mesure
                      </h4>
                      <p className="text-xs text-muted">
                        {hasRadar
                          ? "Radar Prix actif : idées cadeaux à volonté."
                          : `Formule gratuite : ${Math.min(1, list.aiGenerationsUsed)} / 1 sélection d'idées utilisée sur cette liste.`}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isLoadingAi}
                      onClick={() => void fetchAiSuggestions()}
                      className="col-span-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-forest px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60 sm:order-2 sm:w-auto"
                    >
                      {isLoadingAi ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      {aiSuggestions.length > 0
                        ? "+ 5 nouvelles idées"
                        : "Trouver des idées"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddGift(false)}
                      aria-label="Fermer les idées cadeaux"
                      className="col-start-2 row-start-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-outline-variant bg-white text-ink shadow-2xs transition hover:border-forest hover:bg-cream sm:order-3"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={aiChildName}
                      onChange={(e) => setAiChildName(e.target.value)}
                      placeholder="Prénom"
                      className="rounded-lg border border-cream-dark bg-white px-3 py-1.5 text-xs outline-none focus:border-forest"
                    />
                    <input
                      type="number"
                      min={0}
                      max={18}
                      value={aiAge}
                      onChange={(e) => setAiAge(Number(e.target.value) || 0)}
                      placeholder="Âge"
                      className="rounded-lg border border-cream-dark bg-white px-3 py-1.5 text-xs outline-none focus:border-forest"
                    />
                    <input
                      type="text"
                      value={aiDescription}
                      onChange={(e) => setAiDescription(e.target.value)}
                      placeholder="Précision (ex : vélo, sans écran…)"
                      className="rounded-lg border border-cream-dark bg-white px-3 py-1.5 text-xs outline-none focus:border-forest"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {PASSION_TAGS.map((tag) => {
                      const active = aiPassions.includes(tag.label);
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={() => toggleAiPassion(tag.label)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
                            active
                              ? "border-forest bg-forest text-white"
                              : "border-cream-dark bg-white text-ink"
                          )}
                        >
                          {tag.label}
                        </button>
                      );
                    })}
                  </div>

                  {aiError && (
                    <div className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-3 py-2 text-xs text-terracotta-ink">
                      {aiError}
                    </div>
                  )}

                  {aiReasoningSummary && (
                    <p className="text-[11px] text-muted">
                      <strong className="text-ink">
                        {aiEngineLabel || "Sélection"} :
                      </strong>{" "}
                      {aiReasoningSummary}
                    </p>
                  )}

                  {aiSuggestions.length > 0 && (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {aiSuggestions.map((s) => {
                        const alreadyInList = existingGiftTitles.has(
                          s.title.trim().toLowerCase()
                        );
                        const safeUrl = toSafeHttpsUrl(s.externalUrl);
                        return (
                          <div
                            key={s.id}
                            className="flex flex-col justify-between rounded-xl border border-cream-dark bg-white p-3 text-xs"
                          >
                            <div className="flex gap-2.5">
                              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-cream">
                                <SafeGiftImage
                                  src={s.imageUrl}
                                  alt={s.title}
                                  fill
                                  className="object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="line-clamp-2 font-bold text-ink">
                                  {s.title}
                                </p>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted">
                                  <span>
                                    {s.merchant} •{" "}
                                    {s.priceVerified === true &&
                                      s.originalPrice > s.price + 0.01 && (
                                        <span className="mr-1 text-[10px] tabular-nums text-muted line-through">
                                          {formatEuro(s.originalPrice)}
                                        </span>
                                      )}
                                    <strong className="tabular-nums text-forest">
                                      {formatEuro(s.price)}
                                    </strong>
                                  </span>
                                  {s.priceVerified === true &&
                                    s.originalPrice > s.price + 0.01 && (
                                      <span className="rounded-full bg-terracotta-soft px-1.5 py-0.5 text-[10px] font-semibold text-terracotta-ink">
                                        {Math.round(
                                          ((s.originalPrice - s.price) /
                                            s.originalPrice) *
                                          100
                                        ) >= 5
                                          ? `-${Math.round(((s.originalPrice - s.price) / s.originalPrice) * 100)} %`
                                          : "Promo"}
                                      </span>
                                    )}
                                  {s.priceVerified === true && (
                                    <span className="rounded-full bg-forest-soft px-1.5 py-0.5 text-[10px] font-semibold text-forest">
                                      Prix vérifié
                                    </span>
                                  )}
                                  {s.priceVerified === false && (
                                    <span className="text-[10px] font-medium text-muted">
                                      Prix indicatif
                                    </span>
                                  )}
                                  {safeUrl && (
                                    <a
                                      href={safeUrl}
                                      target="_blank"
                                      rel="noopener"
                                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-terracotta hover:underline"
                                    >
                                      Voir
                                      <ExternalLink className="h-2.5 w-2.5" />
                                    </a>
                                  )}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={
                                alreadyInList || addingSuggestionId === s.id
                              }
                              onClick={() => void handleAddAiSuggestion(s)}
                              className="mt-2.5 w-full rounded-lg bg-forest py-1.5 text-[11px] font-semibold text-white hover:opacity-95 disabled:bg-cream-dark disabled:text-muted"
                            >
                              {alreadyInList
                                ? "Déjà dans la liste ✓"
                                : addingSuggestionId === s.id
                                  ? "Ajout..."
                                  : "+ Ajouter à la liste"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleAddGiftFromUrl} className="space-y-3 text-xs">
                  <h4 className="font-serif text-base font-bold text-ink">
                    Ajouter un cadeau par lien ou à la main
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="url"
                      value={externalUrlInput}
                      onChange={(e) => setExternalUrlInput(e.target.value)}
                      placeholder="https://www.oxybul.com/..."
                      className="min-w-0 flex-1 rounded-lg border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest"
                    />
                    <button
                      type="button"
                      disabled={isExtracting || !externalUrlInput.trim()}
                      onClick={() => void handleExtractUrl()}
                      className="inline-flex items-center gap-1 rounded-lg border border-forest bg-forest-soft px-3 py-2 font-semibold text-forest-ink hover:bg-forest hover:text-white disabled:opacity-50"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {isExtracting ? "Analyse..." : "Extraire fiche"}
                    </button>
                  </div>

                  {extractWarning && (
                    <p className="text-[11px] font-medium text-terracotta-ink">
                      {extractWarning}
                    </p>
                  )}

                  <div className="grid gap-3 sm:grid-cols-4">
                    <input
                      type="text"
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Titre du cadeau *"
                      className="rounded-lg border border-cream-dark bg-white px-3 py-2 sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={newMerchant}
                      onChange={(e) => setNewMerchant(e.target.value)}
                      placeholder="Boutique (ex : Fnac)"
                      className="rounded-lg border border-cream-dark bg-white px-3 py-2"
                    />
                    <input
                      type="number"
                      min={1}
                      step="0.01"
                      value={newPrice}
                      onChange={(e) => setNewPrice(e.target.value)}
                      placeholder="Prix €"
                      className="rounded-lg border border-cream-dark bg-white px-3 py-2 tabular-nums"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-muted">Visuel :</span>
                    {QUICK_IMAGE_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setNewImageUrl(preset.url)}
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                          newImageUrl === preset.url
                            ? "border-forest bg-forest-soft text-forest-ink"
                            : "border-cream-dark bg-white text-muted"
                        )}
                      >
                        {preset.label}
                      </button>
                    ))}
                    <input
                      type="text"
                      value={newImageUrl}
                      onChange={(e) => setNewImageUrl(e.target.value)}
                      placeholder="https://..."
                      className="min-w-[180px] flex-1 rounded-lg border border-cream-dark bg-white px-2.5 py-1 text-[11px]"
                    />
                    <button
                      type="submit"
                      disabled={isAddingGift || !newTitle.trim()}
                      className="rounded-lg bg-terracotta px-4 py-2 font-semibold text-white hover:opacity-95 disabled:opacity-60"
                    >
                      {isAddingGift ? "Ajout..." : "Ajouter à la liste"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Catalogue Grille ou Carrousel */}
          {filteredGifts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-cream-dark bg-cream/40 px-4 py-10 text-center text-xs text-muted">
              Aucun cadeau ne correspond à ce filtre.
            </div>
          ) : (
            <div
              ref={viewMode === "carousel" ? trackRef : undefined}
              className={cn(
                viewMode === "carousel"
                  ? "flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 scroll-smooth"
                  : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
              )}
            >
              {filteredGifts.map((gift) => {
                const giftLogs = list.agentLogs.filter((l) => l.giftId === gift.id);
                const busy = isKeyBusy(gift.id);
                const hasVerifiedComparison = gift.comparedOffers.some(
                  (o) =>
                    o.priceVerified === true &&
                    o.inStock !== false &&
                    o.priceEuros > 0
                );
                const hasSavings =
                  hasVerifiedComparison &&
                  typeof gift.bestPriceEuros === "number" &&
                  gift.bestPriceEuros > 0 &&
                  gift.bestPriceEuros < gift.price - 0.01;
                const savedEuros = hasSavings
                  ? Math.round((gift.price - gift.bestPriceEuros!) * 100) / 100
                  : 0;
                const activeGiftParticipations = (gift.participations ?? []).filter(
                  (p) => p.status !== "cancelled"
                );
                const fundedEuros = Math.max(0, gift.fundedEuros ?? 0);
                const fundedPct =
                  gift.price > 0
                    ? Math.min(100, Math.round((fundedEuros / gift.price) * 100))
                    : 0;

                return (
                  <div
                    key={gift.id}
                    id={`gift-${gift.id}`}
                    className={cn(
                      "flex flex-col overflow-hidden rounded-xl border border-cream-dark bg-white transition-shadow hover:shadow-sm",
                      viewMode === "carousel" && "w-[275px] shrink-0 snap-start"
                    )}
                  >
                    <div className="relative h-40 w-full bg-cream">
                      <SafeGiftImage
                        src={gift.imageUrl}
                        alt={gift.title}
                        fill
                        className="object-cover"
                      />
                      <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                        {gift.status === "purchased" ? (
                          <span className="rounded-full bg-forest px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                            Offert ✓
                          </span>
                        ) : gift.status === "funded" ? (
                          <span className="rounded-full bg-forest px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                            Offert à 100 % ✓
                          </span>
                        ) : gift.status === "funding" ? (
                          <span className="rounded-full bg-amber-600 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                            En cours ({fundedPct} %)
                          </span>
                        ) : gift.status === "reserved" ? (
                          <span className="rounded-full bg-terracotta px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                            Réservé • {gift.reservation?.guestName || "Proche"}
                          </span>
                        ) : (
                          <span className="rounded-full border border-cream-dark bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-ink shadow-xs">
                            Disponible
                          </span>
                        )}

                        {hasSavings && (
                          <span className="rounded-full bg-forest-soft px-2 py-0.5 text-[10px] font-bold text-forest-ink shadow-xs">
                            -{formatEuro(savedEuros)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-4 text-xs">
                      <div>
                        <p className="line-clamp-1 text-[10px] font-bold uppercase tracking-wider text-terracotta">
                          {gift.category}
                        </p>
                        <h4 className="mt-0.5 line-clamp-2 font-serif text-base font-bold leading-snug text-ink">
                          {gift.title}
                        </h4>
                        <div className="mt-1.5 flex items-baseline justify-between gap-2 text-muted">
                          <span className="truncate">{gift.merchant}</span>
                          <span className="font-bold tabular-nums text-ink">
                            {hasSavings
                              ? `${formatEuro(gift.bestPriceEuros!)} (vs ${formatEuro(gift.price)})`
                              : formatEuro(gift.price)}
                          </span>
                        </div>

                        {(gift.status === "funding" ||
                          gift.status === "funded" ||
                          fundedEuros > 0) && (
                            <div className="mt-2.5 space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-forest-ink">
                                  {formatEuro(fundedEuros)} / {formatEuro(gift.price)}
                                </span>
                                <span className="text-muted">
                                  {activeGiftParticipations.length} participation
                                  {activeGiftParticipations.length > 1 ? "s" : ""}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-cream-dark">
                                <div
                                  className="h-full rounded-full bg-forest transition-all"
                                  style={{ width: `${fundedPct}%` }}
                                />
                              </div>
                            </div>
                          )}
                      </div>

                      <div className="mt-3 flex items-center gap-2">
                        {gift.status === "available" || gift.status === "funding" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleComparePrices(gift)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-forest/35 bg-forest-soft/75 px-3 py-2 text-[11px] font-bold text-forest-ink transition hover:bg-forest hover:text-white disabled:opacity-60"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Bot className="h-3.5 w-3.5" />
                            )}
                            {gift.comparedOffers.length > 0
                              ? "Actualiser prix"
                              : "Comparer les prix"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setActiveDrawerGiftId(gift.id)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-cream-dark bg-cream/60 px-3 py-2 text-[11px] font-semibold text-ink hover:border-forest"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-forest" />
                            Gérer participations
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setActiveDrawerGiftId(gift.id)}
                          className="rounded-lg border border-cream-dark px-2.5 py-2 text-[11px] font-semibold text-muted hover:border-forest hover:text-ink"
                        >
                          Détails
                        </button>
                      </div>
                    </div>

                    <GiftAgentStepper
                      gift={gift}
                      logs={giftLogs}
                      onOpenDetails={() => setActiveDrawerGiftId(gift.id)}
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Mots privés & participations des proches */}
          <div className="rounded-xl border border-cream-dark bg-cream/35 p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-ink">
                <MessageSquare className="h-3.5 w-3.5 text-forest" />
                Participations &amp; mots privés ({activeParticipations.length + list.reservations.length})
              </span>
              <span className="text-[11px] text-muted">
                Masqués sur la vue invité
              </span>
            </div>

            {activeParticipations.length === 0 && list.reservations.length === 0 ? (
              <p className="mt-2 text-muted">
                Aucune participation ou réservation enregistrée pour le moment.
              </p>
            ) : (
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {activeParticipations.map((part) => {
                  const targetGift = list.gifts.find((g) => g.id === part.giftId);
                  return (
                    <div
                      key={part.id}
                      className="rounded-lg border border-cream-dark bg-white p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-ink">{part.guestName}</span>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                            part.status === "confirmed_by_parent" ||
                              part.status === "purchased"
                              ? "bg-forest-soft text-forest-ink"
                              : "bg-amber-100 text-amber-900"
                          )}
                        >
                          {part.status === "purchased"
                            ? "Acheté ✓"
                            : part.status === "confirmed_by_parent"
                              ? "Reçu ✓"
                              : "Promis"}{" "}
                          • {formatEuro(part.amountEuros)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {targetGift?.title || "Cadeau"} • Réf.{" "}
                        <span className="font-mono font-semibold text-ink">
                          {part.paymentReference}
                        </span>
                      </p>
                      <p className="mt-1.5 text-ink">
                        {part.guestMessage
                          ? `« ${part.guestMessage} »`
                          : "(Aucun mot joint)"}
                      </p>
                    </div>
                  );
                })}
                {list.reservations.map((res: SupabaseReservationItem) => {
                  const targetGift = list.gifts.find((g) => g.id === res.giftId);
                  return (
                    <div
                      key={res.id}
                      className="rounded-lg border border-cream-dark bg-white p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-ink">{res.guestName}</span>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                            res.status === "purchased"
                              ? "bg-forest-soft text-forest-ink"
                              : "bg-terracotta-soft text-terracotta-ink"
                          )}
                        >
                          {res.status === "purchased" ? "Offert ✓" : "Réservé"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted">
                        Pour : {targetGift?.title || "Cadeau"} • {res.createdAtLabel}
                      </p>
                      <p className="mt-1.5 text-ink">
                        {res.guestMessage
                          ? `« ${res.guestMessage} »`
                          : "(Aucun mot joint)"}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Panneau latéral cadeau */}
      {activeDrawerGift && (
        <GiftDetailDrawer
          gift={activeDrawerGift}
          listTitle={list.title}
          hasRadar={hasRadar}
          isDemo={isDemo}
          logs={list.agentLogs.filter((l) => l.giftId === activeDrawerGift.id)}
          isBusy={isKeyBusy(activeDrawerGift.id)}
          onClose={() => setActiveDrawerGiftId(null)}
          onCompareOffers={handleComparePrices}
          onUpdateParticipationStatus={handleUpdateParticipationStatus}
          onReleaseReservation={handleReleaseReservation}
          onMarkPurchased={handleMarkPurchased}
          onOpenUpgradePass={openUpgradeModal}
          onSaveImage={handleSaveGiftImage}
          onDeleteGift={handleDeleteGift}
        />
      )}

      {/* Modale 3 Pass Premium */}
      <UpgradePassModal
        open={upgradeModalOpen}
        listId={list.id}
        listTitle={list.title}
        currentTier={list.premiumTier}
        initialTier={upgradePreferredTier}
        reasonMessage={upgradeReason}
        isDemo={isDemo}
        onClose={() => setUpgradeModalOpen(false)}
        onDemoUnlock={(tier) => {
          if (isDemo && onDemoChange) {
            onDemoChange({
              ...list,
              premiumTier: tier,
              isPremium: true,
              premiumUnlockedAt: new Date().toISOString(),
            });
            onNotice(`Pass ${tier} débloqué (mode démonstration) ✓`);
          }
        }}
      />
    </article>
  );
}
