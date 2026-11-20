"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Filter,
  LayoutGrid,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Rows3,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
} from "lucide-react";
import { GiftAgentStepper } from "@/components/GiftAgentStepper";
import { GiftDetailDrawer } from "@/components/GiftDetailDrawer";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import {
  buildStructuredProposal,
  CUSTOM_GIFT_CARD_BRAND_OPTION,
  DIGITAL_GIFT_CARD_BRANDS,
  isGiftDeletionLocked,
  type ComparedOffer,
} from "@/lib/concierge";
import {
  EDITORIAL_IMAGES,
  PASSION_TAGS,
  type AgentLog,
  type GiftSuggestion,
  type ListOccasion,
} from "@/lib/mock-data";
import {
  calculateConciergeFeeEuros,
  computeAllInTargetPrice,
} from "@/lib/pricing";
import { cn, formatEuro } from "@/lib/utils";
import {
  addGiftToSupabaseList,
  approveGiftPurchaseByParent,
  convertGiftToDigitalGiftCardInSupabase,
  deleteGiftFromSupabaseList,
  deleteParentListInSupabase,
  reallocateGiftFundsInSupabase,
  requestPriceComparisonForGift,
  startParentCompletionCheckout,
  updateGiftImageInSupabase,
  applyListBonusSavingsInSupabase,
  type SupabaseGiftItem,
  type SupabaseParentList,
} from "@/lib/supabase";

export type { SupabaseGiftItem, SupabaseParentList };

type GiftStatusFilter = "all" | "open" | "funded" | "purchased";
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
    name: nameMatch?.[1]?.trim() || "Léo",
    age: ageMatch ? Math.max(1, Math.min(16, Number(ageMatch[1]) || 7)) : 7,
    occasion,
  };
}

function recomputeDemoTotals(list: SupabaseParentList): SupabaseParentList {
  const targetTotal = list.gifts.reduce((sum, g) => sum + g.price, 0);
  const collectedTotal = list.gifts.reduce((sum, g) => sum + g.fundedAmount, 0);
  return {
    ...list,
    giftsCount: list.gifts.length,
    targetTotal,
    collectedTotal,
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

  // Vue Grille / Carrousel + Filtres par statut (réexploités de la vue Invité)
  const [statusFilter, setStatusFilter] = useState<GiftStatusFilter>("all");
  const [viewMode, setViewMode] = useState<GiftViewMode>("grid");
  const trackRef = useRef<HTMLDivElement | null>(null);

  // Panneau latéral focalisé par cadeau (Lot 1 & Lot 2) + confirmation liste Stripe + bonus
  const [activeDrawerGiftId, setActiveDrawerGiftId] = useState<string | null>(null);
  const [confirmingCompleteList, setConfirmingCompleteList] = useState(false);
  const [bonusMode, setBonusMode] = useState<"gift" | "card" | null>(null);
  const [bonusTargetGiftId, setBonusTargetGiftId] = useState("");
  const [bonusBrand, setBonusBrand] = useState<string>(
    DIGITAL_GIFT_CARD_BRANDS[0]
  );
  const [customBonusBrand, setCustomBonusBrand] = useState("");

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

  // Panneau d'ajout de cadeau : IA de suggestion OU URL / Manuel
  const [showAddGift, setShowAddGift] = useState(false);
  const [addTab, setAddTab] = useState<AddGiftTab>("ai");

  // Onglet Suggestions IA
  const [aiChildName, setAiChildName] = useState(inferred.name);
  const [aiAge, setAiAge] = useState(inferred.age);
  const [aiPassions, setAiPassions] = useState<string[]>([
    "Espace",
    "Dinosaures",
  ]);
  const [aiDescription, setAiDescription] = useState("");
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
  const [includeShippingOnAdd, setIncludeShippingOnAdd] = useState(true);
  const [isAddingGift, setIsAddingGift] = useState(false);

  // KPI Cadeaux financés & montants
  const totalGiftsCount = list.gifts.length;
  const fundedGiftsCount = useMemo(
    () => list.gifts.filter((g) => g.price - g.fundedAmount <= 0.01).length,
    [list.gifts]
  );
  const purchasedGiftsCount = useMemo(
    () => list.gifts.filter((g) => g.status === "purchased").length,
    [list.gifts]
  );
  const fundedPendingCount = useMemo(
    () =>
      list.gifts.filter(
        (g) => g.price - g.fundedAmount <= 0.01 && g.status !== "purchased"
      ).length,
    [list.gifts]
  );
  const openGiftsCount = useMemo(
    () =>
      list.gifts.filter(
        (g) => g.price - g.fundedAmount > 0.01 && g.status !== "purchased"
      ).length,
    [list.gifts]
  );

  const giftCompletionPct =
    totalGiftsCount > 0
      ? Math.round((fundedGiftsCount / totalGiftsCount) * 100)
      : 0;
  const remainingTotal = Math.max(0, list.targetTotal - list.collectedTotal);
  const globalPct =
    list.targetTotal > 0
      ? Math.min(100, Math.round((list.collectedTotal / list.targetTotal) * 100))
      : 0;

  const existingGiftTitles = useMemo(
    () => new Set(list.gifts.map((g) => g.title.trim().toLowerCase())),
    [list.gifts]
  );

  const filteredGifts = useMemo(() => {
    return list.gifts.filter((gift) => {
      const isFunded = gift.price - gift.fundedAmount <= 0.01;
      const isPurchased = gift.status === "purchased";
      if (statusFilter === "open") return !isFunded && !isPurchased;
      if (statusFilter === "funded") return isFunded && !isPurchased;
      if (statusFilter === "purchased") return isPurchased;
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

  async function fetchAiSuggestions(
    customPassions?: string[],
    excludePreviousSuggestions = false
  ) {
    setAiError(null);
    setIsLoadingAi(true);
    try {
      const excludeTitles = Array.from(
        new Set([
          ...list.gifts.map((g) => g.title),
          ...(excludePreviousSuggestions
            ? aiSuggestions.map((s) => s.title)
            : []),
        ])
      );

      const res = await fetch("/api/mock-n8n", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          childName: aiChildName.trim() || inferred.name,
          age: aiAge,
          gender: "Neutre",
          occasion: inferred.occasion,
          passions: customPassions ?? aiPassions,
          description: aiDescription.trim(),
          excludeTitles,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        engineLabel?: string;
        reasoningSummary?: string;
        suggestions?: GiftSuggestion[];
      };
      if (!res.ok || !data.ok || !Array.isArray(data.suggestions)) {
        setAiError("Impossible de charger les suggestions IA pour le moment.");
        return;
      }
      setAiSuggestions(data.suggestions);
      setAiEngineLabel(data.engineLabel ?? null);
      setAiReasoningSummary(data.reasoningSummary ?? null);
    } catch {
      setAiError("Erreur réseau lors de l'appel à l'IA de suggestion.");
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
    if (tab === "ai" && aiSuggestions.length === 0 && !isLoadingAi) {
      void fetchAiSuggestions();
    }
  }

  function toggleAiPassion(label: string) {
    setAiPassions((prev) =>
      prev.includes(label) ? prev.filter((p) => p !== label) : [...prev, label]
    );
  }

  const handleCopyShareUrl = async () => {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/liste/${list.slug}`
        : `https://cadeaubot.fr/liste/${list.slug}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Fallback silencieux si le presse-papier est restreint
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2600);
  };

  const handleStartListCompletionCheckout = async () => {
    const chargeEuros = Math.max(1, Math.round(remainingTotal * 100) / 100);
    const feeEuros = calculateConciergeFeeEuros(chargeEuros);
    const totalEuros = Math.round((chargeEuros + feeEuros) * 100) / 100;

    if (isDemo && onDemoChange) {
      const demoLog: AgentLog = {
        id: nextTempGiftId("demo-log-list"),
        listId: list.id,
        giftId: null,
        timestamp: "À l'instant",
        listTitle: list.title,
        status: "done",
        title: `Complément parent Stripe (démo) — ${list.title}`,
        detail: `Complément ${formatEuro(chargeEuros)} + frais de conciergerie ${formatEuro(feeEuros)} (total ${formatEuro(totalEuros)}). Tous les cadeaux sont prêts pour le comparatif.`,
        badge: "Stripe OK (démo)",
      };
      const updated = recomputeDemoTotals({
        ...list,
        gifts: list.gifts.map((g) => ({
          ...g,
          fundedAmount: g.price,
          status: g.status === "purchased" ? "purchased" : "funded",
        })),
        agentLogs: [demoLog, ...(list.agentLogs ?? [])],
      });
      onDemoChange(updated);
      setConfirmingCompleteList(false);
      onNotice(
        `Liste démo « ${list.title} » complétée (${formatEuro(totalEuros)} dont ${formatEuro(feeEuros)} de conciergerie).`
      );
      return;
    }

    setKeyBusy(list.id, true);
    const res = await startParentCompletionCheckout({
      scope: "list",
      listId: list.id,
    });
    setKeyBusy(list.id, false);
    if (res.ok && res.checkoutUrl) {
      window.location.assign(res.checkoutUrl);
      return;
    }
    if (res.error) {
      onNotice(res.error);
    }
  };

  const handleDeleteList = async () => {
    if (isDemo) {
      onNotice("La liste d'exemple reste active en mode démo.");
      return;
    }
    setKeyBusy(list.id, true);
    const res = await deleteParentListInSupabase(list.id);
    setKeyBusy(list.id, false);
    if (res.ok) {
      onNotice(`Liste « ${list.title} » supprimée.`);
      await onRefresh();
    } else if (res.error) {
      onNotice(res.error);
    }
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
      onNotice("Photo du cadeau mise à jour (aperçu démo).");
      return true;
    }

    setKeyBusy(giftId, true);
    const res = await updateGiftImageInSupabase(giftId, cleanUrl);
    setKeyBusy(giftId, false);
    if (res.ok) {
      onNotice("Photo du cadeau mise à jour.");
      await onRefresh();
      return true;
    }
    if (res.error) {
      onNotice(res.error);
    }
    return false;
  };

  const handleDeleteGift = async (gift: SupabaseGiftItem) => {
    if (isGiftDeletionLocked(gift)) {
      onNotice("Impossible de supprimer un cadeau déjà validé ou commandé.");
      return;
    }
    if (isDemo && onDemoChange) {
      onDemoChange(
        recomputeDemoTotals({
          ...list,
          gifts: list.gifts.filter((g) => g.id !== gift.id),
        })
      );
      if (activeDrawerGiftId === gift.id) {
        setActiveDrawerGiftId(null);
      }
      onNotice(`« ${gift.title} » retiré de la liste (démo).`);
      return;
    }

    setKeyBusy(gift.id, true);
    const res = await deleteGiftFromSupabaseList(gift.id);
    setKeyBusy(gift.id, false);
    if (res.ok) {
      if (activeDrawerGiftId === gift.id) {
        setActiveDrawerGiftId(null);
      }
      onNotice(`« ${gift.title} » retiré de la liste.`);
      await onRefresh();
    } else if (res.error) {
      onNotice(res.error);
    }
  };

  const handleCompareGiftOffers = async (
    gift: SupabaseGiftItem,
    options?: { openDrawerIfNone?: boolean }
  ) => {
    if (isDemo && onDemoChange) {
      const demoProposal = buildStructuredProposal({
        giftTitle: gift.title,
        targetPriceEuros: gift.price,
        defaultMerchant: gift.merchant,
        defaultUrl: gift.externalUrl,
        source: "demo-concierge",
        verifiedMerchant: gift.merchant,
        verifiedPriceEuros: Math.max(1, Math.round((gift.price - 2) * 100) / 100),
        verifiedUrl: gift.externalUrl,
        stockConfirmed: true,
        badge: "Comparatif démo • Offre à valider",
        agentLogDetail: `Comparaison démo : ${gift.merchant} (${Math.max(1, gift.price - 2).toFixed(2)} € en stock), Fnac (${(gift.price + 2).toFixed(2)} €).`,
      });
      const demoLog: AgentLog = {
        id: nextTempGiftId("demo-log-cmp"),
        listId: list.id,
        giftId: gift.id,
        timestamp: "À l'instant",
        listTitle: list.title,
        status: "done",
        title: `Comparatif prêt à valider : ${gift.title}`,
        detail: demoProposal.agentLogDetail,
        badge: "À valider",
      };
      onDemoChange({
        ...list,
        gifts: list.gifts.map((g) =>
          g.id === gift.id
            ? {
              ...g,
              status: "agent_checking",
              conciergeOrder: {
                id: `demo-order-${gift.id}`,
                giftId: gift.id,
                workflowStatus: "proposal_ready",
                proposal: demoProposal,
                approvedMerchant: null,
                approvedPriceEuros: null,
                approvedUrl: null,
                approvedAt: null,
                orderMerchant: null,
                orderActualCostEuros: null,
                orderReference: null,
                orderTrackingUrl: null,
                orderedAt: null,
                savingsTransferredEuros: 0,
              },
            }
            : g
        ),
        agentLogs: [demoLog, ...(list.agentLogs ?? [])],
      });
      if (options?.openDrawerIfNone) {
        setActiveDrawerGiftId((curr) => curr ?? gift.id);
      }
      onNotice(
        `Comparatif prêt pour « ${gift.title} » (démo) — sélectionnez et validez votre offre ✓`
      );
      return;
    }

    setKeyBusy(gift.id, true);
    let res: Awaited<ReturnType<typeof requestPriceComparisonForGift>>;
    try {
      res = await requestPriceComparisonForGift(
        list.id,
        list.title,
        gift.id,
        gift.title,
        gift.merchant,
        gift.price,
        gift.externalUrl
      );
    } finally {
      setKeyBusy(gift.id, false);
    }
    if (res.ok) {
      if (options?.openDrawerIfNone) {
        setActiveDrawerGiftId((curr) => curr ?? gift.id);
      }
      onNotice(
        `Comparatif multi-marchands prêt pour « ${gift.title} » — validez le marchand pour lancer la commande.`
      );
      await onRefresh();
    } else if (res.error) {
      onNotice(res.error);
    }
  };

  const handleApproveOffer = async (
    gift: SupabaseGiftItem,
    offer: ComparedOffer
  ) => {
    if (isDemo && onDemoChange) {
      const demoLog: AgentLog = {
        id: nextTempGiftId("demo-log-app"),
        listId: list.id,
        giftId: gift.id,
        timestamp: "À l'instant",
        listTitle: list.title,
        status: "done",
        title: `Achat validé par le parent : ${gift.title}`,
        detail: `Offre validée chez ${offer.merchant} (${formatEuro(offer.priceEuros)}). Transmis à la conciergerie CadeauBot pour commande.`,
        badge: "Validé • En cours",
      };
      onDemoChange({
        ...list,
        gifts: list.gifts.map((g) =>
          g.id === gift.id
            ? {
              ...g,
              status: "agent_checking",
              conciergeOrder: {
                ...(g.conciergeOrder ?? {
                  id: `demo-order-${gift.id}`,
                  giftId: gift.id,
                  proposal: null,
                  orderMerchant: null,
                  orderActualCostEuros: null,
                  orderReference: null,
                  orderTrackingUrl: null,
                  orderedAt: null,
                  savingsTransferredEuros: 0,
                }),
                workflowStatus: "parent_approved",
                approvedMerchant: offer.merchant,
                approvedPriceEuros: offer.priceEuros,
                approvedUrl: offer.url ?? gift.externalUrl,
                approvedAt: new Date().toISOString(),
              },
            }
            : g
        ),
        agentLogs: [demoLog, ...(list.agentLogs ?? [])],
      });
      onNotice(
        `Offre validée chez ${offer.merchant} (${formatEuro(offer.priceEuros)}) ✓`
      );
      return;
    }

    setKeyBusy(gift.id, true);
    const res = await approveGiftPurchaseByParent({
      listId: list.id,
      giftId: gift.id,
      merchant: offer.merchant,
      priceEuros: offer.priceEuros,
      productUrl: offer.url ?? gift.externalUrl,
    });
    setKeyBusy(gift.id, false);
    if (res.ok) {
      onNotice(
        `Achat validé chez ${offer.merchant} (${formatEuro(offer.priceEuros)}) — transmis à la conciergerie CadeauBot ✓`
      );
      await onRefresh();
    } else if (res.error) {
      onNotice(res.error);
    }
  };

  const handleStartOfferSurchargeCheckout = async (
    gift: SupabaseGiftItem,
    offer: ComparedOffer
  ) => {
    const rawDiff =
      Math.round((offer.priceEuros - gift.fundedAmount) * 100) / 100;
    if (rawDiff <= 0) {
      await handleApproveOffer(gift, offer);
      return;
    }

    const chargeEuros = Math.max(1, rawDiff);
    const feeEuros = calculateConciergeFeeEuros(chargeEuros);
    const totalEuros = Math.round((chargeEuros + feeEuros) * 100) / 100;

    if (isDemo && onDemoChange) {
      const demoLog: AgentLog = {
        id: nextTempGiftId("demo-log-surcharge"),
        listId: list.id,
        giftId: gift.id,
        timestamp: "À l'instant",
        listTitle: list.title,
        status: "done",
        title: `Surcoût réglé & achat validé : ${gift.title}`,
        detail: `Complément ${formatEuro(chargeEuros)} + conciergerie ${formatEuro(feeEuros)}. Offre validée chez ${offer.merchant} (${formatEuro(offer.priceEuros)}).`,
        badge: "Validé • En cours",
      };
      onDemoChange(
        recomputeDemoTotals({
          ...list,
          gifts: list.gifts.map((g) =>
            g.id === gift.id
              ? {
                ...g,
                price: Math.max(g.price, offer.priceEuros),
                fundedAmount: Math.max(g.fundedAmount, offer.priceEuros),
                merchant: offer.merchant,
                status: "agent_checking",
                conciergeOrder: {
                  ...(g.conciergeOrder ?? {
                    id: `demo-order-${gift.id}`,
                    giftId: gift.id,
                    proposal: null,
                    orderMerchant: null,
                    orderActualCostEuros: null,
                    orderReference: null,
                    orderTrackingUrl: null,
                    orderedAt: null,
                    savingsTransferredEuros: 0,
                  }),
                  workflowStatus: "parent_approved",
                  approvedMerchant: offer.merchant,
                  approvedPriceEuros: offer.priceEuros,
                  approvedUrl: offer.url ?? gift.externalUrl,
                  approvedAt: new Date().toISOString(),
                },
              }
              : g
          ),
          agentLogs: [demoLog, ...(list.agentLogs ?? [])],
        })
      );
      onNotice(
        `Surcoût (${formatEuro(totalEuros)}) réglé et achat validé chez ${offer.merchant} (démo) ✓`
      );
      return;
    }

    setKeyBusy(gift.id, true);
    const res = await startParentCompletionCheckout({
      scope: "offer_surcharge",
      listId: list.id,
      giftId: gift.id,
      merchant: offer.merchant,
      priceEuros: offer.priceEuros,
      productUrl: offer.url ?? gift.externalUrl,
    });
    setKeyBusy(gift.id, false);
    if (res.ok && res.checkoutUrl) {
      window.location.assign(res.checkoutUrl);
      return;
    }
    if (res.error) {
      onNotice(res.error);
    }
  };

  const handleStartGiftCompletionCheckout = async (gift: SupabaseGiftItem) => {
    const remaining = Math.max(
      0,
      Math.round((gift.price - gift.fundedAmount) * 100) / 100
    );
    if (remaining <= 0) return;

    const chargeEuros = Math.max(1, remaining);
    const feeEuros = calculateConciergeFeeEuros(chargeEuros);
    const totalEuros = Math.round((chargeEuros + feeEuros) * 100) / 100;

    if (isDemo && onDemoChange) {
      const demoLog: AgentLog = {
        id: nextTempGiftId("demo-log-gift"),
        listId: list.id,
        giftId: gift.id,
        timestamp: "À l'instant",
        listTitle: list.title,
        status: "done",
        title: `Complément parent Stripe (démo) : ${gift.title}`,
        detail: `Complément ${formatEuro(chargeEuros)} + frais de conciergerie ${formatEuro(feeEuros)} (total ${formatEuro(totalEuros)}). Prêt pour le comparatif IA.`,
        badge: "Palier 100 %",
      };
      onDemoChange(
        recomputeDemoTotals({
          ...list,
          gifts: list.gifts.map((g) =>
            g.id === gift.id
              ? { ...g, fundedAmount: g.price, status: "funded" }
              : g
          ),
          agentLogs: [demoLog, ...(list.agentLogs ?? [])],
        })
      );
      onNotice(
        `Complément de ${formatEuro(totalEuros)} (dont ${formatEuro(feeEuros)} de conciergerie) validé pour « ${gift.title} » (démo) ✓`
      );
      return;
    }

    setKeyBusy(gift.id, true);
    const res = await startParentCompletionCheckout({
      scope: "gift",
      listId: list.id,
      giftId: gift.id,
    });
    setKeyBusy(gift.id, false);
    if (res.ok && res.checkoutUrl) {
      window.location.assign(res.checkoutUrl);
      return;
    }
    if (res.error) {
      onNotice(res.error);
    }
  };

  const handleConfirmReallocate = async (
    sourceGift: SupabaseGiftItem,
    targetGiftId: string
  ) => {
    const targetGift = list.gifts.find((g) => g.id === targetGiftId);
    if (!targetGift) return;

    const targetNeeded = Math.max(0, targetGift.price - targetGift.fundedAmount);
    const transferEuros =
      Math.round(Math.min(sourceGift.fundedAmount, targetNeeded) * 100) / 100;
    if (transferEuros <= 0) return;

    if (isDemo && onDemoChange) {
      onDemoChange(
        recomputeDemoTotals({
          ...list,
          gifts: list.gifts.map((g) => {
            if (g.id === sourceGift.id) {
              const nextFunded =
                Math.round(Math.max(0, g.fundedAmount - transferEuros) * 100) /
                100;
              return { ...g, fundedAmount: nextFunded, status: "funding" };
            }
            if (g.id === targetGift.id) {
              const nextFunded =
                Math.round((g.fundedAmount + transferEuros) * 100) / 100;
              return {
                ...g,
                fundedAmount: nextFunded,
                status: nextFunded >= g.price - 0.01 ? "funded" : g.status,
              };
            }
            return g;
          }),
        })
      );
      onNotice(
        `${formatEuro(transferEuros)} réaffectés de « ${sourceGift.title} » vers « ${targetGift.title} » (démo) ✓`
      );
      return;
    }

    setKeyBusy(sourceGift.id, true);
    const res = await reallocateGiftFundsInSupabase(
      list.id,
      sourceGift.id,
      targetGift.id
    );
    setKeyBusy(sourceGift.id, false);
    if (res.ok) {
      onNotice(
        `${formatEuro(res.transferredEuros ?? transferEuros)} transférés vers « ${targetGift.title} » ✓`
      );
      await onRefresh();
    } else if (res.error) {
      onNotice(res.error);
    }
  };

  const handleConvertToGiftCard = async (
    gift: SupabaseGiftItem,
    brand: string
  ) => {
    const amount = Math.round(gift.fundedAmount * 100) / 100;
    if (amount < 1) {
      onNotice("Un minimum de 1,00 € collecté est requis pour émettre une carte-cadeau digitale.");
      return;
    }

    if (isDemo && onDemoChange) {
      const cardTitle = `Carte-cadeau digitale ${brand} (${formatEuro(amount)})`;
      const merchantName = `Carte-cadeau ${brand}`;
      const demoLog: AgentLog = {
        id: nextTempGiftId("demo-log-card"),
        listId: list.id,
        giftId: gift.id,
        timestamp: "À l'instant",
        listTitle: list.title,
        status: "done",
        title: `Conversion en carte-cadeau ${brand} (${formatEuro(amount)})`,
        detail: `Solde de « ${gift.title} » converti en e-carte ${brand} (démo).`,
        badge: "Carte-cadeau • En cours",
      };
      onDemoChange(
        recomputeDemoTotals({
          ...list,
          gifts: list.gifts.map((g) =>
            g.id === gift.id
              ? {
                ...g,
                title: cardTitle,
                category: "Carte-cadeau digitale",
                merchant: merchantName,
                price: amount,
                status: "agent_checking",
                conciergeOrder: {
                  id: `demo-card-${gift.id}`,
                  giftId: gift.id,
                  workflowStatus: "parent_approved",
                  proposal: {
                    checkedAt: new Date().toISOString(),
                    source: "demo-gift-card",
                    recommendedMerchant: merchantName,
                    recommendedPriceEuros: amount,
                    recommendedUrl: null,
                    savingsEuros: 0,
                    stockConfirmed: true,
                    badge: "Carte-cadeau digitale",
                    agentLogDetail: `E-carte ${brand} (${formatEuro(amount)}) demandée (démo).`,
                    offers: [],
                    orderKind: "digital_gift_card",
                    brand,
                    originalGiftTitle: gift.title,
                  },
                  approvedMerchant: merchantName,
                  approvedPriceEuros: amount,
                  approvedUrl: null,
                  approvedAt: new Date().toISOString(),
                  orderMerchant: null,
                  orderActualCostEuros: null,
                  orderReference: null,
                  orderTrackingUrl: null,
                  orderedAt: null,
                  savingsTransferredEuros: 0,
                },
              }
              : g
          ),
          agentLogs: [demoLog, ...(list.agentLogs ?? [])],
        })
      );
      onNotice(
        `Carte-cadeau digitale ${brand} (${formatEuro(amount)}) validée pour « ${gift.title} » (démo) ✓`
      );
      return;
    }

    setKeyBusy(gift.id, true);
    const res = await convertGiftToDigitalGiftCardInSupabase(
      list.id,
      gift.id,
      brand
    );
    setKeyBusy(gift.id, false);
    if (res.ok) {
      onNotice(
        `Carte-cadeau digitale ${brand} (${formatEuro(res.amountEuros ?? amount)}) transmise à la conciergerie CadeauBot ✓`
      );
      await onRefresh();
    } else if (res.error) {
      onNotice(res.error);
    }
  };

  const handleUseBonusSavings = async (
    mode: "allocate_gift" | "digital_gift_card"
  ) => {
    const bonus = Math.round(list.bonusSavings * 100) / 100;
    if (bonus <= 0) return;

    const openTargets = list.gifts.filter(
      (g) => g.price - g.fundedAmount > 0.01 && g.status !== "purchased"
    );
    const resolvedTargetId = bonusTargetGiftId || openTargets[0]?.id || "";
    const resolvedBrand =
      bonusBrand === CUSTOM_GIFT_CARD_BRAND_OPTION
        ? customBonusBrand.trim()
        : bonusBrand;

    if (mode === "allocate_gift" && !resolvedTargetId) {
      onNotice("Aucun cadeau ouvert disponible pour recevoir ce bonus.");
      return;
    }
    if (mode === "digital_gift_card" && bonus < 1) {
      onNotice("Un minimum de 1,00 € de bonus est requis pour une carte-cadeau digitale.");
      return;
    }
    if (mode === "digital_gift_card" && resolvedBrand.length < 2) {
      onNotice("Veuillez saisir l'enseigne souhaitée (au moins 2 caractères).");
      return;
    }

    if (isDemo && onDemoChange) {
      if (mode === "allocate_gift") {
        const target = list.gifts.find((g) => g.id === resolvedTargetId);
        if (!target) return;
        const applyAmt = Math.min(bonus, Math.max(0, target.price - target.fundedAmount));
        onDemoChange(
          recomputeDemoTotals({
            ...list,
            bonusSavings: Math.max(0, Math.round((bonus - applyAmt) * 100) / 100),
            gifts: list.gifts.map((g) =>
              g.id === target.id
                ? {
                  ...g,
                  fundedAmount: Math.round((g.fundedAmount + applyAmt) * 100) / 100,
                  status:
                    g.fundedAmount + applyAmt >= g.price - 0.01
                      ? "funded"
                      : g.status,
                }
                : g
            ),
          })
        );
        setBonusMode(null);
        onNotice(`+${formatEuro(applyAmt)} de bonus appliqués sur « ${target.title} » (démo) ✓`);
      } else {
        setBonusMode(null);
        setCustomBonusBrand("");
        onNotice(`Bonus de ${formatEuro(bonus)} converti en carte-cadeau / bon d'achat ${resolvedBrand} (démo) ✓`);
      }
      return;
    }

    setKeyBusy(`bonus-${list.id}`, true);
    const res = await applyListBonusSavingsInSupabase({
      listId: list.id,
      mode,
      ...(mode === "allocate_gift"
        ? { targetGiftId: resolvedTargetId }
        : { brand: resolvedBrand }),
    });
    setKeyBusy(`bonus-${list.id}`, false);
    if (res.ok) {
      setBonusMode(null);
      if (mode === "allocate_gift") {
        onNotice(`+${formatEuro(res.appliedEuros ?? 0)} du bonus appliqués sur le cadeau ✓`);
      } else {
        setCustomBonusBrand("");
        onNotice(
          `Bonus de ${formatEuro(res.amountEuros ?? bonus)} transmis en carte-cadeau / bon d'achat ${res.brand ?? resolvedBrand} (conciergerie manuelle) ✓`
        );
      }
      await onRefresh();
    } else if (res.error) {
      onNotice(res.error);
    }
  };

  const handleAddSuggestedGift = async (suggestion: GiftSuggestion) => {
    if (isDemo && onDemoChange) {
      const nextGift: SupabaseGiftItem = {
        id: nextTempGiftId("demo-ai"),
        position: list.gifts.length,
        source: "ai_curated",
        title: suggestion.title,
        category: suggestion.category,
        price: suggestion.price,
        fundedAmount: 0,
        merchant: suggestion.merchant,
        externalUrl: suggestion.externalUrl ?? null,
        imageUrl: suggestion.imageUrl || EDITORIAL_IMAGES.heroGiftBox,
        whyIdeal: suggestion.whyIdeal,
        status: "funding",
      };
      onDemoChange(
        recomputeDemoTotals({
          ...list,
          gifts: [...list.gifts, nextGift],
        })
      );
      onNotice(`« ${suggestion.title} » ajouté via les suggestions IA (démo).`);
      return;
    }

    const allIn = computeAllInTargetPrice(suggestion.price, true);

    setAddingSuggestionId(suggestion.id);
    const res = await addGiftToSupabaseList(list.id, {
      title: suggestion.title,
      merchant: suggestion.merchant,
      price: allIn.targetPriceEuros,
      shippingIncluded: allIn.shippingCents / 100,
      imageUrl: suggestion.imageUrl || EDITORIAL_IMAGES.heroGiftBox,
      category: suggestion.category,
      whyIdeal: suggestion.whyIdeal,
      position: list.gifts.length,
    });
    setAddingSuggestionId(null);
    if (res.ok) {
      onNotice(`« ${suggestion.title} » ajouté à la liste via l'IA.`);
      await onRefresh();
    } else if (res.error) {
      onNotice(res.error);
    }
  };

  const handleAnalyzeUrl = async () => {
    setExtractWarning(null);
    if (!externalUrlInput.trim()) {
      setExtractWarning("Collez d'abord le lien d'un article (https://...).");
      return;
    }
    setIsExtracting(true);
    try {
      const res = await fetch("/api/extract-gift-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: externalUrlInput.trim() }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        error?: string;
        imageBlockedByMerchant?: boolean;
        gift?: {
          title: string;
          merchant: string;
          price: number;
          imageUrl: string;
          externalUrl: string;
        };
      };
      if (!res.ok || !data.ok || !data.gift) {
        setExtractWarning(data.error ?? "Impossible d'analyser cette URL.");
        return;
      }
      setNewTitle(data.gift.title);
      setNewMerchant(data.gift.merchant);
      setNewPrice(String(data.gift.price));
      setNewImageUrl(data.gift.imageUrl);
      if (data.imageBlockedByMerchant) {
        setExtractWarning(
          `Ce site (${data.gift.merchant}) bloque la lecture automatique des photos. Clic droit sur l'image du site marchand ➔ « Copier l'adresse de l'image » puis collez-la ci-dessous.`
        );
      }
    } catch {
      setExtractWarning("Erreur réseau lors de l'analyse du lien.");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleCreateGift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const basePrice = Math.max(1, Number(newPrice) || 40);
    const { targetPriceEuros, shippingCents } = computeAllInTargetPrice(
      basePrice,
      includeShippingOnAdd
    );

    if (isDemo && onDemoChange) {
      const nextGift: SupabaseGiftItem = {
        id: nextTempGiftId("demo-url"),
        position: list.gifts.length,
        source: externalUrlInput.trim() ? "parent_url" : "ai_curated",
        title: newTitle.trim(),
        category: "Ajouté par le parent",
        price: targetPriceEuros,
        fundedAmount: 0,
        shippingIncluded: shippingCents / 100,
        merchant: newMerchant.trim() || "Boutique partenaire",
        externalUrl: externalUrlInput.trim() || null,
        imageUrl: newImageUrl.trim() || EDITORIAL_IMAGES.heroGiftBox,
        whyIdeal: "Ajouté depuis le tableau de bord parent.",
        status: "funding",
      };
      onDemoChange(
        recomputeDemoTotals({
          ...list,
          gifts: [...list.gifts, nextGift],
        })
      );
      setNewTitle("");
      setNewMerchant("");
      setNewPrice("45");
      setIncludeShippingOnAdd(true);
      setExternalUrlInput("");
      setNewImageUrl(EDITORIAL_IMAGES.heroGiftBox);
      setExtractWarning(null);
      setShowAddGift(false);
      onNotice(`« ${nextGift.title} » ajouté à la liste (démo).`);
      return;
    }

    setIsAddingGift(true);
    const res = await addGiftToSupabaseList(list.id, {
      title: newTitle,
      merchant: newMerchant || "Boutique partenaire",
      price: targetPriceEuros,
      shippingIncluded: shippingCents / 100,
      imageUrl: newImageUrl,
      externalUrl: externalUrlInput.trim() || undefined,
      position: list.gifts.length,
    });
    setIsAddingGift(false);
    if (res.ok) {
      setNewTitle("");
      setNewMerchant("");
      setNewPrice("45");
      setIncludeShippingOnAdd(true);
      setExternalUrlInput("");
      setNewImageUrl(EDITORIAL_IMAGES.heroGiftBox);
      setExtractWarning(null);
      setShowAddGift(false);
      onNotice("Nouveau cadeau ajouté à la liste.");
      await onRefresh();
    } else if (res.error) {
      onNotice(res.error);
    }
  };

  return (
    <article
      id={`list-${list.id}`}
      className={cn(
        "flex flex-col gap-5 rounded-2xl border bg-white p-5 shadow-2xs sm:p-6",
        isDemo ? "border-cream-dark" : "border-forest/35"
      )}
    >
      {/* En-tête de la liste avec KPI Cadeaux financés */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-cream-dark pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold",
                isDemo
                  ? "bg-cream-dark text-muted"
                  : "bg-forest-soft text-forest-ink"
              )}
            >
              {isDemo
                ? "Liste exemple (démo interactive)"
                : fundedGiftsCount === totalGiftsCount && totalGiftsCount > 0
                  ? "Tous les cadeaux financés ✓"
                  : `Active • ${list.occasion}`}
            </span>
            {purchasedGiftsCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-forest px-2.5 py-0.5 text-[11px] font-semibold text-white">
                <Bot className="h-3 w-3" />
                {purchasedGiftsCount} acheté{purchasedGiftsCount > 1 ? "s" : ""} Bot
              </span>
            )}
          </div>
          <h3 className="mt-2 font-serif text-2xl font-bold text-ink">
            {list.title}
          </h3>
          <p className="mt-0.5 text-sm text-muted">
            {list.occasion}
            {list.eventDate ? ` • Échéance : ${list.eventDate}` : ""}
          </p>
        </div>

        {/* KPI Principal : Nombre de cadeaux financés par rapport à la liste */}
        <div className="text-left sm:text-right">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Cadeaux financés
          </p>
          <p className="font-serif text-2xl font-bold tabular-nums text-forest">
            {fundedGiftsCount} / {totalGiftsCount}{" "}
            <span className="text-base font-semibold text-ink">
              cadeau{totalGiftsCount > 1 ? "x" : ""}
            </span>
          </p>
          <p className="text-xs font-medium tabular-nums text-muted">
            Cagnotte : {formatEuro(list.collectedTotal)} /{" "}
            {formatEuro(list.targetTotal)} ({globalPct} %)
          </p>
        </div>
      </div>

      {/* Double barre de progression : avancement cadeaux financés */}
      <div>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-ink">
            {fundedGiftsCount} sur {totalGiftsCount} cadeaux financés à 100 % (
            {giftCompletionPct} %)
          </span>
          <span className="text-muted">
            {remainingTotal > 0
              ? `Reste ${formatEuro(remainingTotal)} à collecter`
              : "Cagnotte complète ✓"}
          </span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-cream-dark">
          <div
            className="h-full rounded-full bg-forest transition-all duration-progress-fill ease-progress-fill"
            style={{ width: `${giftCompletionPct}%` }}
          />
        </div>
      </div>

      {/* Encart Lot 4B : Valorisation du bonus d'économies / report de liste */}
      {list.bonusSavings > 0 &&
        (() => {
          const openBonusTargets = list.gifts.filter(
            (g) => g.price - g.fundedAmount > 0.01 && g.status !== "purchased"
          );
          const effectiveBonusTargetId =
            bonusTargetGiftId || openBonusTargets[0]?.id || "";
          const bonusBusy = isKeyBusy(`bonus-${list.id}`);

          return (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-emerald-950">
                    Bonus d&apos;économies disponible :{" "}
                    <span className="tabular-nums">
                      {formatEuro(list.bonusSavings)}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-emerald-900/80">
                    Issu de vos achats négociés sous le budget ou d&apos;excédents de cagnotte.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {openBonusTargets.length > 0 && (
                    <button
                      type="button"
                      disabled={bonusBusy}
                      onClick={() => {
                        if (bonusMode !== "gift" && !bonusTargetGiftId) {
                          setBonusTargetGiftId(openBonusTargets[0]?.id ?? "");
                        }
                        setBonusMode((prev) => (prev === "gift" ? null : "gift"));
                      }}
                      className={cn(
                        "rounded-sm border px-3 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-60",
                        bonusMode === "gift"
                          ? "border-forest bg-forest text-white"
                          : "border-emerald-300 bg-white text-emerald-900 hover:border-forest"
                      )}
                    >
                      Appliquer sur un cadeau
                    </button>
                  )}
                  {list.bonusSavings >= 1 && (
                    <button
                      type="button"
                      disabled={bonusBusy}
                      onClick={() =>
                        setBonusMode((prev) => (prev === "card" ? null : "card"))
                      }
                      className={cn(
                        "rounded-sm border px-3 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-60",
                        bonusMode === "card"
                          ? "border-terracotta bg-terracotta text-white"
                          : "border-emerald-300 bg-white text-emerald-900 hover:border-terracotta"
                      )}
                    >
                      Convertir en carte-cadeau digitale
                    </button>
                  )}
                </div>
              </div>

              {bonusMode === "gift" && openBonusTargets.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-emerald-200 pt-3">
                  <select
                    aria-label="Cadeau cible pour le bonus"
                    value={effectiveBonusTargetId}
                    onChange={(e) => setBonusTargetGiftId(e.target.value)}
                    className="min-w-[200px] flex-1 rounded-sm border border-emerald-200 bg-white px-2.5 py-1.5 text-xs text-ink outline-none focus:border-forest"
                  >
                    {openBonusTargets.map((target) => {
                      const missing = Math.max(0, target.price - target.fundedAmount);
                      return (
                        <option key={target.id} value={target.id}>
                          {target.title} (manque {formatEuro(missing)})
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="button"
                    disabled={bonusBusy || !effectiveBonusTargetId}
                    onClick={() => void handleUseBonusSavings("allocate_gift")}
                    className="rounded-sm bg-forest px-3.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {bonusBusy ? "Application..." : "Appliquer le bonus"}
                  </button>
                </div>
              )}

              {bonusMode === "card" && list.bonusSavings >= 1 && (
                <div className="mt-3 space-y-2 border-t border-emerald-200 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Enseigne carte-cadeau pour le bonus"
                      value={bonusBrand}
                      onChange={(e) => setBonusBrand(e.target.value)}
                      className="min-w-[200px] flex-1 rounded-sm border border-emerald-200 bg-white px-2.5 py-1.5 text-xs text-ink outline-none focus:border-forest"
                    >
                      {DIGITAL_GIFT_CARD_BRANDS.map((brand) => (
                        <option key={brand} value={brand}>
                          {brand}
                        </option>
                      ))}
                      {!(DIGITAL_GIFT_CARD_BRANDS as readonly string[]).includes(
                        CUSTOM_GIFT_CARD_BRAND_OPTION
                      ) && (
                        <option value={CUSTOM_GIFT_CARD_BRAND_OPTION}>
                          Autre enseigne / bon d&apos;achat (à préciser)
                        </option>
                      )}
                    </select>
                    {bonusBrand === CUSTOM_GIFT_CARD_BRAND_OPTION && (
                      <input
                        type="text"
                        value={customBonusBrand}
                        onChange={(e) => setCustomBonusBrand(e.target.value)}
                        placeholder="Nom de l'enseigne (ex: Oxybul, Cultura...)"
                        className="min-w-[190px] flex-1 rounded-sm border border-emerald-200 bg-white px-2.5 py-1.5 text-xs text-ink outline-none focus:border-forest"
                      />
                    )}
                    <button
                      type="button"
                      disabled={
                        bonusBusy ||
                        (bonusBrand === CUSTOM_GIFT_CARD_BRAND_OPTION &&
                          customBonusBrand.trim().length < 2)
                      }
                      onClick={() =>
                        void handleUseBonusSavings("digital_gift_card")
                      }
                      className="rounded-sm bg-terracotta px-3.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-95 disabled:opacity-60"
                    >
                      {bonusBusy
                        ? "Création..."
                        : `Demander bon (${formatEuro(list.bonusSavings)})`}
                    </button>
                  </div>
                  <p className="text-[11px] text-emerald-900/75">
                    Traitement manuel par la conciergerie CadeauBot (ou carte multi-enseignes si un montant exact n&apos;existe pas chez ce commerçant).
                  </p>
                </div>
              )}
            </div>
          );
        })()}

      {/* Section Cadeaux de la liste */}
      <div className="flex flex-col gap-4">
        {/* Barre d'outils : Ajout & Suggestions IA */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold uppercase tracking-wider text-ink">
            Cadeaux de la liste &amp; Suivi Bot ({list.gifts.length})
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openAddPanel("ai")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-sm border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                showAddGift && addTab === "ai"
                  ? "border-terracotta bg-terracotta text-white"
                  : "border-terracotta/40 bg-terracotta-soft text-terracotta-ink hover:border-terracotta hover:bg-terracotta hover:text-white"
              )}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {showAddGift && addTab === "ai"
                ? "Masquer l'IA"
                : "Suggestions IA"}
            </button>

            <button
              type="button"
              onClick={() => openAddPanel("url")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-sm border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                showAddGift && addTab === "url"
                  ? "border-forest bg-forest text-white"
                  : "border-forest bg-forest-soft text-forest-ink hover:bg-forest hover:text-white"
              )}
            >
              <Plus className="h-3.5 w-3.5" />
              {showAddGift && addTab === "url"
                ? "Fermer l'ajout"
                : "Ajouter un cadeau"}
            </button>
          </div>
        </div>

        {/* Panneau d'ajout : Onglet Suggestions IA OU Lien URL / Manuel */}
        {showAddGift && (
          <div className="animate-fade-up rounded-xl border border-forest/30 bg-cream p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-cream-dark pb-3">
              <div className="inline-flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => openAddPanel("ai")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition",
                    addTab === "ai"
                      ? "border-terracotta bg-terracotta text-white"
                      : "border-cream-dark bg-white text-ink hover:border-terracotta/50"
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Rappel IA de suggestion
                </button>
                <button
                  type="button"
                  onClick={() => setAddTab("url")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition",
                    addTab === "url"
                      ? "border-forest bg-forest text-white"
                      : "border-cream-dark bg-white text-ink hover:border-forest/50"
                  )}
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Par lien URL ou manuel
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowAddGift(false)}
                className="text-xs font-semibold text-muted hover:text-ink"
              >
                Fermer
              </button>
            </div>

            {addTab === "ai" ? (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-xs font-semibold text-ink">
                      Prénom
                    </label>
                    <input
                      type="text"
                      value={aiChildName}
                      onChange={(e) => setAiChildName(e.target.value)}
                      className="w-full rounded-md border border-outline-variant bg-white px-3 py-2 text-xs text-ink outline-none focus:border-forest"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-ink">
                      Âge (ans)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={16}
                      value={aiAge}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setAiAge(
                          Number.isFinite(val)
                            ? Math.max(0, Math.min(16, Math.round(val)))
                            : 0
                        );
                      }}
                      className="w-full rounded-md border border-outline-variant bg-white px-3 py-2 text-xs tabular-nums text-ink outline-none focus:border-forest"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-xs font-semibold text-ink">
                      Précision pour l&apos;IA (optionnel)
                    </label>
                    <input
                      type="text"
                      value={aiDescription}
                      onChange={(e) => setAiDescription(e.target.value)}
                      placeholder="Ex : sans écran, fusée, puzzle..."
                      className="w-full rounded-md border border-outline-variant bg-white px-3 py-2 text-xs text-ink outline-none focus:border-forest"
                    />
                  </div>
                  <div className="flex items-end sm:col-span-3">
                    <button
                      type="button"
                      disabled={isLoadingAi}
                      onClick={() =>
                        void fetchAiSuggestions(
                          undefined,
                          aiSuggestions.length > 0
                        )
                      }
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm bg-forest px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                    >
                      {isLoadingAi ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      Relancer l&apos;IA
                    </button>
                  </div>
                </div>

                {/* Tags de passions */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-semibold text-muted">
                    Passions :
                  </span>
                  {PASSION_TAGS.map((tag) => {
                    const active = aiPassions.includes(tag.label);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => toggleAiPassion(tag.label)}
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition",
                          active
                            ? "border-forest bg-forest-soft text-forest-ink"
                            : "border-outline-variant bg-white text-muted hover:text-ink"
                        )}
                      >
                        {tag.label}
                      </button>
                    );
                  })}
                </div>

                {(aiEngineLabel || aiReasoningSummary) && !isLoadingAi && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-forest/20 bg-white px-3 py-2 text-xs">
                    {aiEngineLabel && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-forest-soft px-2.5 py-0.5 text-[10px] font-bold text-forest-ink">
                        <Sparkles className="h-3 w-3 text-forest" />
                        {aiEngineLabel}
                      </span>
                    )}
                    {aiReasoningSummary && (
                      <span className="text-[11px] text-muted">
                        {aiReasoningSummary}
                      </span>
                    )}
                  </div>
                )}

                {aiError && (
                  <p className="rounded-md bg-terracotta-soft px-3 py-2 text-xs font-semibold text-terracotta-ink">
                    {aiError}
                  </p>
                )}

                {isLoadingAi ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-xs font-medium text-muted">
                    <Loader2 className="h-4 w-4 animate-spin text-forest" />
                    Recherche de suggestions personnalisées par CadeauBot IA...
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {aiSuggestions.map((s) => {
                      const alreadyInList = existingGiftTitles.has(
                        s.title.trim().toLowerCase()
                      );
                      const isAddingThis = addingSuggestionId === s.id;
                      return (
                        <div
                          key={s.id}
                          className="flex flex-col justify-between gap-2.5 rounded-xl border border-cream-dark bg-white p-3"
                        >
                          <div>
                            <div className="relative h-28 w-full overflow-hidden rounded-lg bg-cream">
                              <SafeGiftImage
                                src={s.imageUrl}
                                alt={s.title}
                                fill
                                className="object-cover"
                              />
                              <span className="absolute right-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-bold text-forest-ink shadow-xs">
                                {s.aiScore} % affinité
                              </span>
                            </div>
                            <p className="mt-2 text-[10px] font-bold uppercase tracking-wider text-terracotta">
                              {s.category}
                            </p>
                            <h5 className="mt-0.5 line-clamp-1 font-serif text-sm font-bold text-ink">
                              {s.title}
                            </h5>
                            <div className="mt-0.5 flex items-center justify-between text-xs">
                              <span className="text-muted">{s.merchant}</span>
                              <span className="font-bold tabular-nums text-forest">
                                {formatEuro(s.price)}
                              </span>
                            </div>
                            <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-muted">
                              {s.whyIdeal}
                            </p>
                          </div>

                          {alreadyInList ? (
                            <span className="inline-flex items-center justify-center gap-1 rounded-sm bg-forest-soft px-3 py-1.5 text-[11px] font-semibold text-forest-ink">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Déjà dans la liste
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={isAddingThis}
                              onClick={() => void handleAddSuggestedGift(s)}
                              className="inline-flex items-center justify-center gap-1 rounded-sm bg-terracotta px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                            >
                              {isAddingThis ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Plus className="h-3.5 w-3.5" />
                              )}
                              Ajouter à la liste
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div>
                <p className="text-sm font-bold text-ink">
                  Ajouter un objet par lien ou manuellement à « {list.title} »
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <input
                    type="url"
                    value={externalUrlInput}
                    onChange={(e) => setExternalUrlInput(e.target.value)}
                    placeholder="Coller un lien produit (ex : https://www.fr.fnac.ch/...)"
                    className="min-w-[220px] flex-1 rounded-md border border-outline-variant bg-white px-3.5 py-2 text-sm text-ink outline-none focus:border-forest"
                  />
                  <button
                    type="button"
                    disabled={isExtracting}
                    onClick={handleAnalyzeUrl}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-forest px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {isExtracting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    Analyser le lien
                  </button>
                </div>

                {extractWarning && (
                  <p className="mt-2.5 rounded-md bg-terracotta-soft px-3 py-2 text-xs font-semibold text-terracotta-ink">
                    {extractWarning}
                  </p>
                )}

                <form
                  onSubmit={handleCreateGift}
                  className="mt-4 grid gap-3 sm:grid-cols-12"
                >
                  <div className="relative h-24 w-full overflow-hidden rounded-lg border border-cream-dark bg-white sm:col-span-3">
                    <SafeGiftImage
                      src={newImageUrl || EDITORIAL_IMAGES.heroGiftBox}
                      alt={newTitle || "Aperçu cadeau"}
                      fill
                      className="object-cover"
                    />
                  </div>

                  <div className="grid gap-3 sm:col-span-9 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        Titre du cadeau
                      </label>
                      <input
                        type="text"
                        required
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder="Ex : Kidi DJ Mix Pro"
                        className="w-full rounded-md border border-outline-variant bg-white px-3 py-2 text-sm text-ink outline-none focus:border-forest"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        Marchand
                      </label>
                      <input
                        type="text"
                        value={newMerchant}
                        onChange={(e) => setNewMerchant(e.target.value)}
                        placeholder="Fnac, Oxybul..."
                        className="w-full rounded-md border border-outline-variant bg-white px-3 py-2 text-sm text-ink outline-none focus:border-forest"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        Prix (€)
                      </label>
                      <input
                        type="number"
                        min={1}
                        step="0.5"
                        required
                        value={newPrice}
                        onChange={(e) => setNewPrice(e.target.value)}
                        className="w-full rounded-md border border-outline-variant bg-white px-3 py-2 text-sm tabular-nums text-ink outline-none focus:border-forest"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-cream-dark bg-white px-3 py-2 text-xs text-ink">
                        <input
                          type="checkbox"
                          checked={includeShippingOnAdd}
                          onChange={(e) =>
                            setIncludeShippingOnAdd(e.target.checked)
                          }
                          className="h-3.5 w-3.5 rounded accent-forest"
                        />
                        <span>
                          Inclure livraison estimée (+4,90 € sous 60 €) → cible
                          :{" "}
                          <strong className="tabular-nums text-forest-ink">
                            {formatEuro(
                              computeAllInTargetPrice(
                                Math.max(1, Number(newPrice) || 40),
                                includeShippingOnAdd
                              ).targetPriceEuros
                            )}
                          </strong>
                        </span>
                      </label>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        URL de l&apos;image (https://... ou chemin /images/...)
                      </label>
                      <input
                        type="text"
                        value={newImageUrl}
                        onChange={(e) => setNewImageUrl(e.target.value)}
                        placeholder="https://... ou /images/hero-gift-box.svg"
                        className="w-full rounded-md border border-outline-variant bg-white px-3 py-2 text-xs text-ink outline-none focus:border-forest"
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {QUICK_IMAGE_PRESETS.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setNewImageUrl(preset.url)}
                            className="rounded-full border border-outline-variant bg-white px-2.5 py-0.5 text-[11px] font-semibold text-muted hover:border-forest hover:text-ink"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex justify-end sm:col-span-2">
                      <button
                        type="submit"
                        disabled={isAddingGift}
                        className="inline-flex items-center gap-1.5 rounded-sm bg-terracotta px-5 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                      >
                        {isAddingGift && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        Enregistrer dans la liste
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* Barre de filtres statut + bascule Grille / Carrousel (réexploitée de la vue Invité) */}
        {list.gifts.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cream-dark bg-cream/45 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="mr-1 inline-flex items-center gap-1 font-semibold text-muted">
                <Filter className="h-3 w-3" />
                Filtrer :
              </span>
              {(
                [
                  { id: "all", label: `Tous (${totalGiftsCount})` },
                  { id: "open", label: `À financer (${openGiftsCount})` },
                  { id: "funded", label: `Financés (${fundedPendingCount})` },
                  {
                    id: "purchased",
                    label: `Achetés Bot (${purchasedGiftsCount})`,
                  },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={cn(
                    "rounded-full border px-3 py-1 font-medium transition",
                    statusFilter === pill.id
                      ? "border-forest bg-forest text-white"
                      : "border-cream-dark bg-white text-ink hover:border-forest/40"
                  )}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-cream-dark bg-white p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold transition",
                    viewMode === "grid"
                      ? "bg-forest-soft text-forest-ink"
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
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold transition",
                    viewMode === "carousel"
                      ? "bg-forest-soft text-forest-ink"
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
                    aria-label="Défiler les cadeaux vers la gauche"
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-cream-dark bg-white text-ink hover:border-forest"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollCarousel("right")}
                    aria-label="Défiler les cadeaux vers la droite"
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-cream-dark bg-white text-ink hover:border-forest"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Affichage des cartes cadeaux en Grille (3 colonnes sur desktop) ou Carrousel */}
        {list.gifts.length === 0 ? (
          <p className="rounded-xl border border-dashed border-outline-variant bg-cream/60 p-5 text-center text-sm text-muted">
            Cette liste ne contient encore aucun cadeau. Cliquez sur «
            Suggestions IA » ou « Ajouter un cadeau » ci-dessus.
          </p>
        ) : filteredGifts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-cream-dark bg-cream/40 px-4 py-8 text-center">
            <p className="text-sm font-medium text-ink">
              Aucun cadeau dans ce filtre.
            </p>
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className="mt-2 rounded-sm bg-forest px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              Afficher tous les cadeaux
            </button>
          </div>
        ) : (
          <div
            ref={viewMode === "carousel" ? trackRef : undefined}
            className={cn(
              viewMode === "carousel"
                ? "flex items-start gap-4 overflow-x-auto pb-3 snap-x snap-mandatory scroll-smooth"
                : "grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3"
            )}
          >
            {filteredGifts.map((gift) => {
              const gPct =
                gift.price > 0
                  ? Math.min(100, Math.round((gift.fundedAmount / gift.price) * 100))
                  : 0;
              const gRemaining = Math.max(0, gift.price - gift.fundedAmount);
              const isFunded = gRemaining <= 0.01;
              const isPurchased = gift.status === "purchased";
              const giftContribs = list.contributions.filter(
                (c) => c.giftId === gift.id
              );
              const giftLogs = (list.agentLogs ?? []).filter(
                (log) => log.giftId === gift.id
              );
              const rawOrder = gift.conciergeOrder ?? null;
              const activeOrder =
                rawOrder && rawOrder.workflowStatus !== "cancelled"
                  ? rawOrder
                  : null;
              const wf = activeOrder?.workflowStatus ?? null;

              return (
                <div
                  id={`gift-${gift.id}`}
                  key={gift.id}
                  className={cn(
                    "flex flex-col justify-between overflow-hidden rounded-xl border transition-all",
                    viewMode === "carousel" &&
                    "w-[280px] shrink-0 snap-start sm:w-[300px]",
                    isPurchased || wf === "ordered"
                      ? "border-forest bg-forest-soft/25"
                      : isFunded
                        ? "border-forest/50 bg-cream/60"
                        : "border-cream-dark bg-white"
                  )}
                >
                  <div>
                    {/* Bandeau Photo éditorial + actions rapides */}
                    <div className="relative h-40 w-full bg-cream">
                      <SafeGiftImage
                        src={gift.imageUrl}
                        alt={gift.title}
                        fill
                        className="object-cover"
                      />

                      <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                        {isPurchased || wf === "ordered" ? (
                          <span className="rounded-full bg-forest px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                            Achat Bot ✓
                          </span>
                        ) : wf === "parent_approved" ? (
                          <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-[10px] font-bold text-forest-ink shadow-xs">
                            Validé • Commande en cours
                          </span>
                        ) : wf === "proposal_ready" && isFunded ? (
                          <span className="rounded-full bg-terracotta px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                            Offre IA à valider
                          </span>
                        ) : isFunded ? (
                          <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-[10px] font-bold text-forest-ink shadow-xs">
                            100 % financé
                          </span>
                        ) : (
                          <span className="rounded-full border border-cream-dark bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink shadow-xs">
                            Reste {formatEuro(gRemaining)}
                          </span>
                        )}
                      </div>

                      {!isGiftDeletionLocked(gift) && (
                        <div className="absolute right-2.5 top-2.5 flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isKeyBusy(gift.id)}
                            onClick={() => handleDeleteGift(gift)}
                            title="Supprimer ce cadeau"
                            aria-label={`Supprimer ${gift.title}`}
                            className="rounded-sm border border-cream-dark bg-white/95 p-1 text-muted shadow-xs transition-colors hover:border-terracotta hover:text-terracotta"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Corps de carte épuré */}
                    <div className="space-y-3 p-4">
                      <div>
                        <p className="line-clamp-1 text-[10px] font-bold uppercase tracking-wider text-terracotta">
                          {gift.category || gift.merchant}
                        </p>
                        <h5 className="mt-0.5 line-clamp-2 font-serif text-base font-bold leading-snug text-ink">
                          {gift.title}
                        </h5>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                          <span className="font-medium text-ink">
                            {gift.merchant}
                          </span>
                          <span>•</span>
                          <span className="font-bold tabular-nums text-forest">
                            {formatEuro(gift.price)}
                          </span>
                          {gift.externalUrl && (
                            <a
                              href={gift.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-terracotta hover:underline"
                            >
                              Lien
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </div>

                      {/* Barre de progression concise */}
                      <div>
                        <div className="mb-1 flex items-baseline justify-between text-xs">
                          <span className="font-semibold tabular-nums text-ink">
                            {formatEuro(gift.fundedAmount)} /{" "}
                            {formatEuro(gift.price)} ({gPct} %)
                          </span>
                          <span className="text-[11px] font-medium text-muted">
                            {giftContribs.length > 0
                              ? `${giftContribs.length} participation${giftContribs.length > 1 ? "s" : ""}`
                              : isFunded
                                ? "Financé à 100 %"
                                : `Reste ${formatEuro(gRemaining)}`}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-cream-dark">
                          <div
                            className="h-full rounded-full bg-forest transition-all duration-progress-fill ease-progress-fill"
                            style={{ width: `${gPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Stepper IA 4 étapes (ouvre le panneau latéral détaillé au clic) */}
                  <GiftAgentStepper
                    gift={gift}
                    logs={giftLogs}
                    onOpenDetails={() => setActiveDrawerGiftId(gift.id)}
                  />

                  {/* Pied de carte minimaliste à 1 action principale */}
                  {isPurchased || wf === "ordered" ? (
                    <div className="flex items-center justify-between gap-2 border-t border-cream-dark bg-forest-soft/35 px-4 py-2.5 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-forest-ink">
                        <CheckCircle2 className="h-4 w-4 text-forest" />
                        Commandé chez {activeOrder?.orderMerchant || gift.merchant} ✓
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveDrawerGiftId(gift.id)}
                        className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-forest hover:underline"
                      >
                        Suivi
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : wf === "parent_approved" ? (
                    <div className="flex items-center justify-between gap-2 border-t border-cream-dark bg-forest-soft/45 px-4 py-2.5 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-forest-ink">
                        <Truck className="h-4 w-4 text-forest" />
                        Validé ({activeOrder?.approvedMerchant || gift.merchant})
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveDrawerGiftId(gift.id)}
                        className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-forest hover:underline"
                      >
                        Détails
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : isFunded && wf === "proposal_ready" ? (
                    <div className="border-t border-forest/25 bg-cream/65 px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => setActiveDrawerGiftId(gift.id)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-sm bg-forest px-3 py-2 text-xs font-semibold text-white hover:opacity-95"
                      >
                        <Bot className="h-3.5 w-3.5" />
                        Choisir le marchand &amp; valider
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : isFunded ? (
                    <div className="border-t border-cream-dark bg-cream/45 px-4 py-2.5">
                      <button
                        type="button"
                        disabled={isKeyBusy(gift.id)}
                        onClick={() =>
                          void handleCompareGiftOffers(gift, {
                            openDrawerIfNone: true,
                          })
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-sm bg-forest px-3 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                      >
                        {isKeyBusy(gift.id) ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Bot className="h-3.5 w-3.5" />
                        )}
                        {isKeyBusy(gift.id)
                          ? "Comparaison en cours..."
                          : "Comparer les offres IA"}
                      </button>
                    </div>
                  ) : (
                    <div className="border-t border-cream-dark bg-cream/45 px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => setActiveDrawerGiftId(gift.id)}
                        className="flex w-full items-center justify-between gap-2 rounded-sm border border-forest/40 bg-forest-soft px-3 py-1.5 text-xs font-semibold text-forest-ink transition-colors hover:bg-forest hover:text-white"
                      >
                        <span>
                          Compléter ({formatEuro(gRemaining)}) / Gérer
                        </span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Messages privés des proches (réservés aux parents) */}
      {list.contributions.length > 0 && (
        <div className="rounded-xl border border-forest/20 bg-forest-soft/35 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h4 className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-forest-ink">
              <MessageSquare className="h-3.5 w-3.5 text-forest" />
              Messages privés des proches ({list.contributions.length})
            </h4>
            <span className="inline-flex items-center gap-1 rounded-full border border-forest/25 bg-white px-2.5 py-0.5 text-[11px] font-medium text-forest-ink">
              <Lock className="h-3 w-3" />
              Masqués sur la vue invité
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {list.contributions.map((contrib) => {
              const targetGift = list.gifts.find((g) => g.id === contrib.giftId);
              return (
                <div
                  key={contrib.id}
                  className="rounded-lg border border-cream-dark bg-white px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-ink">
                      {contrib.guestName}
                    </span>
                    <span className="font-bold tabular-nums text-forest">
                      {formatEuro(contrib.amount)}
                    </span>
                  </div>
                  {targetGift && (
                    <p className="mt-0.5 text-[11px] text-muted">
                      Pour : {targetGift.title} • {contrib.createdAtLabel}
                    </p>
                  )}
                  {contrib.message ? (
                    <p className="mt-1.5 italic text-ink/90">
                      « {contrib.message} »
                    </p>
                  ) : (
                    <p className="mt-1.5 text-[11px] text-muted">
                      (Aucun mot joint)
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Panneau transparent Lot 1 : Compléter toute la liste via Stripe Checkout */}
      {confirmingCompleteList &&
        remainingTotal > 0 &&
        (() => {
          const chargeEuros = Math.max(
            1,
            Math.round(remainingTotal * 100) / 100
          );
          const feeEuros = calculateConciergeFeeEuros(chargeEuros);
          const totalEuros = Math.round((chargeEuros + feeEuros) * 100) / 100;
          return (
            <div className="rounded-xl border border-forest/35 bg-cream/70 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-ink">
                <span className="inline-flex items-center gap-1.5 text-sm">
                  <ShieldCheck className="h-4 w-4 text-forest" />
                  Compléter toute la liste par carte bancaire (Stripe)
                </span>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] tabular-nums text-forest-ink ring-1 ring-cream-dark">
                  Frais conciergerie : 5 % + 0,50 € (max 9 €)
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                Ces frais permettent de faire gagner du temps aux parents tout
                en assurant un cadeau de qualité, personnalisé et au prix juste
                (paiement sécurisé, veille prix et livraison gérée).
              </p>
              {remainingTotal < 1 && (
                <p className="mt-1 text-[11px] font-medium text-terracotta-ink">
                  Minimum Stripe de 1,00 € appliqué : le surplus de{" "}
                  {formatEuro(1 - remainingTotal)} est conservé en bonus sur
                  votre liste.
                </p>
              )}
              <div className="mt-3 grid gap-3 sm:grid-cols-12 sm:items-end">
                <div className="space-y-1 text-xs tabular-nums sm:col-span-7">
                  <div className="flex justify-between text-muted">
                    <span>
                      Solde restant ({openGiftsCount} cadeau
                      {openGiftsCount > 1 ? "x" : ""})
                    </span>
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
                  <div className="flex justify-between border-t border-cream-dark pt-1 text-sm font-bold text-ink">
                    <span>Total réglé via Stripe</span>
                    <span>{formatEuro(totalEuros)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2 sm:col-span-5">
                  <button
                    type="button"
                    onClick={() => setConfirmingCompleteList(false)}
                    className="rounded-sm border border-cream-dark bg-white px-3.5 py-2 text-xs font-semibold text-muted hover:text-ink"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={isKeyBusy(list.id)}
                    onClick={() => void handleStartListCompletionCheckout()}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-terracotta px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {isKeyBusy(list.id) ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Lock className="h-3.5 w-3.5" />
                    )}
                    Payer {formatEuro(totalEuros)} via Stripe
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* Actions globales de la liste */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-cream-dark pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyShareUrl}
            className="inline-flex items-center gap-1.5 rounded-sm border border-terracotta/35 bg-terracotta-soft px-3.5 py-2 text-xs font-semibold text-terracotta-ink transition-colors hover:border-terracotta hover:bg-terracotta hover:text-white"
          >
            <Share2 className="h-3.5 w-3.5" />
            {copied
              ? `Lien copié : /liste/${list.slug} ✓`
              : "Copier le lien invité"}
          </button>

          {remainingTotal > 0 && (
            <button
              type="button"
              disabled={isKeyBusy(list.id)}
              onClick={() => setConfirmingCompleteList((prev) => !prev)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-60",
                confirmingCompleteList
                  ? "border border-terracotta bg-white text-terracotta-ink"
                  : "bg-terracotta text-white hover:opacity-95"
              )}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {confirmingCompleteList
                ? "Masquer le récapitulatif Stripe"
                : `Compléter ${formatEuro(remainingTotal)} via Stripe`}
            </button>
          )}

          {!isDemo && (
            <button
              type="button"
              disabled={isKeyBusy(list.id)}
              onClick={handleDeleteList}
              aria-label={`Supprimer ${list.title}`}
              className="inline-flex items-center gap-1 rounded-sm border border-outline-variant bg-cream px-3 py-2 text-xs font-semibold text-muted hover:border-terracotta hover:text-terracotta disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Supprimer la liste
            </button>
          )}
        </div>

        <Link
          href={`/liste/${list.slug}`}
          className="rounded-sm border border-forest bg-forest-soft/50 px-4 py-2 text-xs font-semibold text-forest transition-colors hover:bg-forest hover:text-white"
        >
          Ouvrir la vue Invité →
        </Link>
      </div>

      {/* Panneau latéral focalisé du cadeau sélectionné */}
      {activeDrawerGift && (
        <GiftDetailDrawer
          key={activeDrawerGift.id}
          gift={activeDrawerGift}
          listTitle={list.title}
          logs={(list.agentLogs ?? []).filter(
            (log) => log.giftId === activeDrawerGift.id
          )}
          contributions={list.contributions.filter(
            (c) => c.giftId === activeDrawerGift.id
          )}
          reallocateTargets={list.gifts.filter(
            (target) =>
              target.id !== activeDrawerGift.id &&
              target.price - target.fundedAmount > 0.01
          )}
          isBusy={isKeyBusy(activeDrawerGift.id)}
          onClose={() => setActiveDrawerGiftId(null)}
          onCompareOffers={(g) => handleCompareGiftOffers(g)}
          onApproveOffer={handleApproveOffer}
          onStartOfferSurchargeCheckout={handleStartOfferSurchargeCheckout}
          onStartGiftCompletionCheckout={handleStartGiftCompletionCheckout}
          onReallocateFunds={handleConfirmReallocate}
          onConvertToGiftCard={handleConvertToGiftCard}
          onSaveImage={handleSaveGiftImage}
          onDeleteGift={handleDeleteGift}
        />
      )}
    </article>
  );
}
