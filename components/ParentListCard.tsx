"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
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
  Save,
  Share2,
  Sparkles,
  Tag,
  Trash2,
  Wallet,
} from "lucide-react";
import { GiftAgentStepper } from "@/components/GiftAgentStepper";
import { GiftDetailDrawer } from "@/components/GiftDetailDrawer";
import { ListThemeBanner } from "@/components/ListThemeBanner";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import { UpgradePassModal } from "@/components/UpgradePassModal";
import {
  EDITORIAL_COVER_PRESETS,
  hasCustomListAppearance,
  LIST_THEMES,
  resolveListTheme,
  type ListThemePreset,
} from "@/lib/list-themes";
import {
  EDITORIAL_IMAGES,
  PASSION_TAGS,
  type AgentLog,
  type GiftSuggestion,
  type ListOccasion,
} from "@/lib/mock-data";
import { LIST_PASS_PRICE_EUROS } from "@/lib/pricing";
import {
  addGiftToSupabaseList,
  deleteGiftFromSupabaseList,
  deleteParentListInSupabase,
  getSupabaseClient,
  requestPriceComparisonForGift,
  updateGiftImageInSupabase,
  updateGiftReservationByParent,
  updateParentListSettings,
  type SupabaseGiftItem,
  type SupabaseParentList,
  type SupabaseReservationItem,
} from "@/lib/supabase";
import { cn, formatEuro } from "@/lib/utils";

export type { SupabaseGiftItem, SupabaseParentList };

type GiftStatusFilter = "all" | "available" | "reserved" | "purchased";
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

  // Panneau latéral & Modale Pass Liste Magique
  const [activeDrawerGiftId, setActiveDrawerGiftId] = useState<string | null>(
    null
  );
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);

  const openUpgradeModal = (reason?: string) => {
    setUpgradeReason(reason ?? null);
    setUpgradeModalOpen(true);
  };

  // Paramètres rapides de la liste (adresse après réservation + cagnotte externe)
  const [draftShareShipping, setDraftShareShipping] = useState<boolean | null>(
    null
  );
  const [draftExternalPotInput, setDraftExternalPotInput] = useState<
    string | null
  >(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const shareShipping = draftShareShipping ?? list.shareShippingOnReserve;
  const externalPotInput =
    draftExternalPotInput ?? (list.externalPotUrl ?? "");

  // Personnalisation visuelle & éditoriale (Pass Liste Magique)
  const [draftThemePreset, setDraftThemePreset] =
    useState<ListThemePreset | null>(null);
  const [draftWelcomeMessage, setDraftWelcomeMessage] = useState<string | null>(
    null
  );
  const [draftCoverImageUrl, setDraftCoverImageUrl] = useState<string | null>(
    null
  );
  const [savingCustomization, setSavingCustomization] = useState(false);

  const selectedThemePreset: ListThemePreset =
    draftThemePreset ?? list.themePreset ?? "classic";
  const welcomeMessageInput =
    draftWelcomeMessage ?? (list.welcomeMessage ?? "");
  const coverImageInput = draftCoverImageUrl ?? (list.coverImageUrl ?? "");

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
  const takenGiftsCount = reservedGiftsCount + purchasedGiftsCount;
  const availableGiftsCount = totalGiftsCount - takenGiftsCount;
  const giftCompletionPct =
    totalGiftsCount > 0
      ? Math.round((takenGiftsCount / totalGiftsCount) * 100)
      : 0;

  const totalSavingsEuros = useMemo(() => {
    const sum = list.gifts.reduce((acc, g) => {
      if (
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
          gender: "Neutre",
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

      if (res.status === 402 && data.code === "PASS_REQUIRED") {
        setAiError(
          data.error ||
          "Limite de 2 générations gratuites atteinte pour cette liste."
        );
        openUpgradeModal(
          data.error ||
          "Limite de 2 générations gratuites atteinte : passez au Pass Liste Magique pour des idées IA illimitées."
        );
        return;
      }

      if (!res.ok || !data.ok || !Array.isArray(data.suggestions)) {
        setAiError(
          data.error || "Impossible de charger les suggestions IA pour le moment."
        );
        return;
      }
      setAiSuggestions(data.suggestions);
      setAiEngineLabel(data.engineLabel ?? null);
      setAiReasoningSummary(data.reasoningSummary ?? null);
      if (!isDemo) {
        void onRefresh();
      }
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
        ? "Votre adresse postale sera transmise aux proches après leur réservation ✓"
        : "Votre adresse postale reste masquée après réservation."
    );
    await onRefresh();
  };

  const handleSaveExternalPotUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!list.isPremium) {
      openUpgradeModal(
        "Le lien vers une cagnotte externe (Twint, PayPal.me, Wero, Lydia) est inclus avec le Pass Liste Magique."
      );
      return;
    }
    const clean = externalPotInput.trim() || null;
    if (clean && !clean.startsWith("https://")) {
      onNotice("Le lien cagnotte externe doit commencer par https://");
      return;
    }

    if (isDemo && onDemoChange) {
      onDemoChange({ ...list, externalPotUrl: clean });
      setDraftExternalPotInput(null);
      onNotice(
        clean
          ? "Lien cagnotte externe enregistré (démo) ✓"
          : "Lien cagnotte externe retiré (démo)."
      );
      return;
    }

    setSavingSettings(true);
    const res = await updateParentListSettings(list.id, {
      externalPotUrl: clean,
    });
    setSavingSettings(false);
    if (!res.ok) {
      if (res.code === "PASS_REQUIRED") {
        openUpgradeModal(res.error);
      } else {
        onNotice(res.error || "Impossible d'enregistrer le lien cagnotte.");
      }
      return;
    }
    setDraftExternalPotInput(null);
    onNotice(
      clean
        ? "Lien cagnotte externe affiché sur votre liste invité ✓"
        : "Lien cagnotte externe retiré."
    );
    await onRefresh();
  };

  const handleSaveCustomization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!list.isPremium) {
      openUpgradeModal(
        "Les thèmes visuels, le mot d'accueil personnalisé et la bannière de couverture sont inclus avec le Pass Liste Magique."
      );
      return;
    }

    const cleanWelcome = welcomeMessageInput.trim() || null;
    const cleanCover = coverImageInput.trim() || null;

    if (isDemo && onDemoChange) {
      onDemoChange({
        ...list,
        themePreset: selectedThemePreset,
        welcomeMessage: cleanWelcome,
        coverImageUrl: cleanCover,
      });
      setDraftThemePreset(null);
      setDraftWelcomeMessage(null);
      setDraftCoverImageUrl(null);
      onNotice("Personnalisation enregistrée (démo) ✓");
      return;
    }

    setSavingCustomization(true);
    const res = await updateParentListSettings(list.id, {
      themePreset: selectedThemePreset,
      welcomeMessage: cleanWelcome,
      coverImageUrl: cleanCover,
    });
    setSavingCustomization(false);
    if (!res.ok) {
      if (res.code === "PASS_REQUIRED") {
        openUpgradeModal(res.error);
      } else {
        onNotice(res.error || "Impossible d'enregistrer la personnalisation.");
      }
      return;
    }

    setDraftThemePreset(null);
    setDraftWelcomeMessage(null);
    setDraftCoverImageUrl(null);
    onNotice("Personnalisation de la liste enregistrée ✓");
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
          title: `Comparatif IA prêt : ${gift.title}`,
          detail: `Meilleur prix trouvé chez Fnac à ${formatEuro(discounted)} (-${formatEuro(gift.price - discounted)}).`,
          badge: "Comparatif IA",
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
        onNotice(`Comparatif IA mis à jour pour « ${gift.title} » ✓`);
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
        if (res.code === "PASS_REQUIRED") {
          openUpgradeModal(res.error);
          return;
        }
        onNotice(res.error || "Erreur lors du comparatif multi-marchands.");
        return;
      }

      const savingsMsg =
        typeof res.savingsEuros === "number" && res.savingsEuros > 0.01
          ? ` (-${formatEuro(res.savingsEuros)} détectés !)`
          : "";
      onNotice(
        res.fromCache
          ? `Offres instantanées (cache 24h) chargées pour « ${gift.title} »${savingsMsg} ✓`
          : `Comparatif multi-marchands actualisé pour « ${gift.title} »${savingsMsg} ✓`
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
    onNotice(`« ${gift.title} » est à nouveau disponible pour vos proches ✓`);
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

    if (isDemo && onDemoChange) {
      const newGift: SupabaseGiftItem = {
        id: nextTempGiftId("demo-url"),
        position: list.gifts.length,
        source: externalUrlInput.trim() ? "parent_url" : "ai_curated",
        title: newTitle.trim(),
        category: "Lien choisi par le parent",
        price,
        merchant: newMerchant.trim() || "Boutique partenaire",
        externalUrl: externalUrlInput.trim() || null,
        imageUrl: newImageUrl.trim() || EDITORIAL_IMAGES.heroGiftBox,
        whyIdeal: "Ajouté par le parent.",
        status: "available",
        comparedOffers: [],
        offersUpdatedAt: null,
        bestPriceEuros: null,
        reservation: null,
      };
      onDemoChange({
        ...list,
        giftsCount: list.gifts.length + 1,
        gifts: [...list.gifts, newGift],
      });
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
          comparedOffers: [],
          offersUpdatedAt: null,
          bestPriceEuros: null,
          reservation: null,
        };
        onDemoChange({
          ...list,
          giftsCount: list.gifts.length + 1,
          gifts: [...list.gifts, newGift],
        });
        onNotice(`« ${suggestion.title} » ajouté à la liste démo ✓`);
        return;
      }

      const res = await addGiftToSupabaseList(list.id, {
        title: suggestion.title,
        merchant: suggestion.merchant,
        price: suggestion.price,
        imageUrl: suggestion.imageUrl,
        externalUrl: suggestion.externalUrl,
        category: suggestion.category,
        whyIdeal: suggestion.whyIdeal,
        position: list.gifts.length,
      });

      if (!res.ok) {
        onNotice(res.error || "Impossible d'ajouter cette suggestion.");
        return;
      }

      onNotice(`« ${suggestion.title} » ajouté à « ${list.title} » ✓`);
      await onRefresh();
    } finally {
      setAddingSuggestionId(null);
    }
  };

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
            {list.isPremium ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                <Crown className="h-3 w-3" />
                Pass Liste Magique actif
              </span>
            ) : (
              <button
                type="button"
                onClick={() => openUpgradeModal()}
                className="inline-flex items-center gap-1 rounded-full border border-terracotta/40 bg-terracotta-soft px-2.5 py-0.5 text-[11px] font-bold text-terracotta-ink transition hover:bg-terracotta hover:text-white"
              >
                <Sparkles className="h-3 w-3" />
                Plan Gratuit • Passer au Pass ({formatEuro(LIST_PASS_PRICE_EUROS)})
              </button>
            )}
          </div>

          <h3 className="font-serif text-2xl font-bold text-ink">
            {list.title}
          </h3>
          <p className="text-xs text-muted">
            Lien invité :{" "}
            <span className="font-medium text-ink">
              cadeaubot.fr/liste/{list.slug}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!list.isPremium && (
            <button
              type="button"
              onClick={() => openUpgradeModal()}
              className="inline-flex items-center gap-1.5 rounded-sm bg-forest px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-95"
            >
              <Crown className="h-3.5 w-3.5" />
              <span>Pass Liste Magique ({formatEuro(LIST_PASS_PRICE_EUROS)})</span>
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
            <span>Aperçu Vue Invité</span>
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

      {/* KPI Barre : Réservations & Économies IA */}
      <div className="rounded-xl border border-cream-dark bg-cream/45 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-serif text-lg font-bold tabular-nums text-ink">
              {takenGiftsCount} / {totalGiftsCount} cadeaux réservés ou offerts
            </span>
            <span className="font-semibold tabular-nums text-forest">
              ({giftCompletionPct} %)
            </span>
          </div>
          {totalSavingsEuros > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-forest-soft px-2.5 py-0.5 text-[11px] font-bold text-forest-ink">
              <Tag className="h-3 w-3" />
              -{formatEuro(totalSavingsEuros)} économisés par le comparateur IA
            </span>
          )}
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-cream-dark">
          <div
            className="h-full rounded-full bg-forest transition-all duration-progress-fill ease-progress-fill"
            style={{ width: `${giftCompletionPct}%` }}
          />
        </div>
      </div>

      {/* Paramètres rapides de la liste (Adresse postale + Cagnotte externe) */}
      <div className="grid gap-3 rounded-xl border border-cream-dark bg-white p-4 text-xs md:grid-cols-2">
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-cream-dark bg-cream/40 p-3">
          <input
            type="checkbox"
            checked={shareShipping}
            disabled={savingSettings}
            onChange={(e) => void handleToggleShareShipping(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded accent-forest"
          />
          <div>
            <span className="font-semibold text-ink">
              Partager mon adresse postale après réservation
            </span>
            <p className="mt-0.5 text-[11px] text-muted">
              Dévoilée uniquement à l&apos;invité qui vient de réserver un
              cadeau pour faciliter la livraison directe.
            </p>
          </div>
        </label>

        <form
          onSubmit={handleSaveExternalPotUrl}
          className="flex flex-col justify-between gap-2 rounded-lg border border-cream-dark bg-cream/40 p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <Wallet className="h-3.5 w-3.5 text-forest" />
              Lien cagnotte externe (Twint, PayPal.me, Wero…)
            </span>
            {!list.isPremium && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                <Lock className="h-2.5 w-2.5" />
                Pass requis
              </span>
            )}
          </div>

          <div className="flex gap-2">
            <input
              type="url"
              value={externalPotInput}
              disabled={!list.isPremium || savingSettings}
              onChange={(e) => setDraftExternalPotInput(e.target.value)}
              placeholder={
                list.isPremium
                  ? "https://paypal.me/monnom"
                  : "Débloquez le Pass pour ajouter votre lien externe"
              }
              className="min-w-0 flex-1 rounded-md border border-cream-dark bg-white px-2.5 py-1.5 text-xs outline-none focus:border-forest disabled:cursor-not-allowed disabled:bg-cream"
            />
            {list.isPremium ? (
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-forest px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
              >
                <Save className="h-3 w-3" />
                Enregistrer
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  openUpgradeModal(
                    "Ajoutez votre propre lien Twint, PayPal.me, Wero ou Lydia en activant le Pass Liste Magique."
                  )
                }
                className="shrink-0 rounded-md border border-forest bg-white px-3 py-1.5 text-xs font-semibold text-forest hover:bg-forest-soft"
              >
                Débloquer
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Personnalisation visuelle & éditoriale (aperçu gratuit en direct, activation avec le Pass) */}
      <div className="rounded-xl border border-cream-dark bg-white p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <Sparkles className="h-3.5 w-3.5 text-terracotta" />
              Personnalisation de la liste (thème, mot d&apos;accueil &amp;
              bannière)
            </span>
            <p className="mt-0.5 text-[11px] text-muted">
              {list.isPremium ? (
                <>
                  Thème actif :{" "}
                  <strong className="text-ink">
                    {resolveListTheme(selectedThemePreset).label}
                  </strong>{" "}
                  •{" "}
                  <Link
                    href={`/liste/${list.slug}`}
                    className="font-semibold text-forest underline"
                  >
                    Voir sur la liste invité →
                  </Link>
                </>
              ) : (
                <>
                  Testez les thèmes, le mot d&apos;accueil et la bannière
                  ci-dessous : l&apos;aperçu s&apos;actualise en direct.
                </>
              )}
            </p>
          </div>

          {!list.isPremium && (
            <button
              type="button"
              onClick={() =>
                openUpgradeModal(
                  "Activez cette personnalisation sur votre Vue Invité ainsi que tous les avantages du Pass Liste Magique."
                )
              }
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-200"
            >
              <Lock className="h-3 w-3" />
              Pass Liste Magique (6,90 €)
            </button>
          )}
        </div>

        {/* Aperçu en direct du rendu sur la Vue Invité */}
        <div className="mt-3">
          <ListThemeBanner
            title={list.title}
            occasion={list.occasion}
            eventDateLabel={
              list.eventDate
                ? new Date(list.eventDate).toLocaleDateString("fr-FR", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })
                : undefined
            }
            themePreset={selectedThemePreset}
            welcomeMessage={welcomeMessageInput}
            coverImageUrl={coverImageInput}
            previewLabel={
              list.isPremium
                ? "Aperçu en direct • Vue Invité"
                : "Prévisualisation (Pass requis pour publier)"
            }
            compact
          />
        </div>

        <form
          onSubmit={handleSaveCustomization}
          className="mt-3 flex flex-col gap-4 border-t border-cream-dark pt-3"
        >
          {/* 1. Thèmes visuels */}
          <div>
            <span className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-muted">
              1. Thème visuel
            </span>
            <div className="grid gap-2 sm:grid-cols-5">
              {LIST_THEMES.map((theme) => {
                const active = selectedThemePreset === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    disabled={savingCustomization}
                    onClick={() => setDraftThemePreset(theme.id)}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border p-2 text-left transition disabled:opacity-60",
                      active
                        ? "border-2 border-forest bg-forest-soft/60"
                        : "border-cream-dark bg-cream/40 hover:border-forest/40"
                    )}
                  >
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white shadow-2xs"
                      style={{ backgroundColor: theme.swatchPrimary }}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: theme.swatchAccent }}
                      />
                    </span>
                    <span className="min-w-0 truncate font-semibold text-ink">
                      {theme.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Mot d'accueil des parents */}
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor={`welcome-msg-${list.id}`}
                  className="text-[11px] font-semibold uppercase tracking-wider text-muted"
                >
                  2. Mot d&apos;accueil aux proches
                </label>
                <span className="text-[10px] text-muted">
                  {welcomeMessageInput.length}/400
                </span>
              </div>
              <textarea
                id={`welcome-msg-${list.id}`}
                rows={3}
                maxLength={400}
                disabled={savingCustomization}
                value={welcomeMessageInput}
                onChange={(e) => setDraftWelcomeMessage(e.target.value)}
                placeholder="Ex : Merci à tous de célébrer les 8 ans d'Emma avec nous ! Pensez à réserver votre cadeau avant de commander."
                className="w-full rounded-md border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest disabled:opacity-60"
              />
            </div>

            {/* 3. Bannière / Photo de couverture */}
            <div>
              <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                3. Bannière de couverture (galerie ou URL https://)
              </span>
              <div className="mb-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={savingCustomization}
                  onClick={() => setDraftCoverImageUrl("")}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-60",
                    coverImageInput.trim() === ""
                      ? "border-forest bg-forest-soft text-forest-ink"
                      : "border-cream-dark bg-white text-muted hover:text-ink"
                  )}
                >
                  Aucune
                </button>
                {EDITORIAL_COVER_PRESETS.map((preset) => {
                  const active = coverImageInput.trim() === preset.url;
                  return (
                    <button
                      key={preset.url}
                      type="button"
                      disabled={savingCustomization}
                      onClick={() => setDraftCoverImageUrl(preset.url)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-60",
                        active
                          ? "border-forest bg-forest-soft text-forest-ink"
                          : "border-cream-dark bg-white text-muted hover:text-ink"
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                disabled={savingCustomization}
                value={coverImageInput}
                onChange={(e) => setDraftCoverImageUrl(e.target.value)}
                placeholder="https://... ou /images/telescope.svg"
                aria-label="URL de la bannière de couverture"
                className="w-full rounded-md border border-cream-dark bg-white px-3 py-1.5 text-xs outline-none focus:border-forest disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {list.isPremium ? (
              <button
                type="submit"
                disabled={savingCustomization}
                className="inline-flex items-center gap-1.5 rounded-md bg-forest px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {savingCustomization
                  ? "Enregistrement..."
                  : "Enregistrer la personnalisation"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  openUpgradeModal(
                    hasCustomListAppearance({
                      themePreset: selectedThemePreset,
                      welcomeMessage: welcomeMessageInput,
                      coverImageUrl: coverImageInput,
                    })
                      ? `Activez votre thème « ${resolveListTheme(selectedThemePreset).label} » et toute votre personnalisation dès le paiement du Pass Liste Magique.`
                      : "Débloquez la personnalisation complète de votre liste en activant le Pass Liste Magique."
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-terracotta px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
              >
                <Crown className="h-3.5 w-3.5" />
                Activer cette personnalisation avec le Pass (6,90 €)
              </button>
            )}
          </div>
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
            Suggestions IA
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-serif text-base font-bold text-ink">
                    Suggestions personnalisées par IA
                  </h4>
                  <p className="text-xs text-muted">
                    {list.isPremium
                      ? "Pass actif : générations étendues et recherche web sur-mesure."
                      : `Plan gratuit : ${list.aiGenerationsUsed} / 2 générations utilisées sur cette liste.`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isLoadingAi}
                  onClick={() => void fetchAiSuggestions(undefined, true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-forest px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                >
                  {isLoadingAi ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Nouvelles idées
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
                    {aiEngineLabel || "IA"} :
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
                            <p className="mt-0.5 text-[11px] text-muted">
                              {s.merchant} •{" "}
                              <strong className="tabular-nums text-forest">
                                {formatEuro(s.price)}
                              </strong>
                            </p>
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
                Ajouter un cadeau par lien URL ou saisie directe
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
                  placeholder="Marchand (ex : Fnac)"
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
            const hasSavings =
              typeof gift.bestPriceEuros === "number" &&
              gift.bestPriceEuros > 0 &&
              gift.bestPriceEuros < gift.price - 0.01;
            const savedEuros = hasSavings
              ? Math.round((gift.price - gift.bestPriceEuros!) * 100) / 100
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
                        -{formatEuro(savedEuros)} IA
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
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    {gift.status === "available" ? (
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
                        Gérer la réservation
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

      {/* Mots privés des proches (issus de gift_reservations) */}
      <div className="rounded-xl border border-cream-dark bg-cream/35 p-4 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-ink">
            <MessageSquare className="h-3.5 w-3.5 text-forest" />
            Mots privés des proches ({list.reservations.length})
          </span>
          <span className="text-[11px] text-muted">
            Masqués sur la vue invité
          </span>
        </div>

        {list.reservations.length === 0 ? (
          <p className="mt-2 text-muted">
            Aucune réservation enregistrée pour le moment.
          </p>
        ) : (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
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

      {/* Panneau latéral cadeau */}
      {activeDrawerGift && (
        <GiftDetailDrawer
          gift={activeDrawerGift}
          listTitle={list.title}
          isPremium={list.isPremium}
          logs={list.agentLogs.filter((l) => l.giftId === activeDrawerGift.id)}
          isBusy={isKeyBusy(activeDrawerGift.id)}
          onClose={() => setActiveDrawerGiftId(null)}
          onCompareOffers={handleComparePrices}
          onReleaseReservation={handleReleaseReservation}
          onMarkPurchased={handleMarkPurchased}
          onOpenUpgradePass={openUpgradeModal}
          onSaveImage={handleSaveGiftImage}
          onDeleteGift={handleDeleteGift}
        />
      )}

      {/* Modale Pass Liste Magique */}
      <UpgradePassModal
        open={upgradeModalOpen}
        listId={list.id}
        listTitle={list.title}
        reasonMessage={upgradeReason}
        isDemo={isDemo}
        pendingCustomization={{
          themePreset: selectedThemePreset,
          welcomeMessage: welcomeMessageInput.trim() || null,
          coverImageUrl: coverImageInput.trim() || null,
        }}
        onClose={() => setUpgradeModalOpen(false)}
        onDemoUnlock={(custom) => {
          if (isDemo && onDemoChange) {
            onDemoChange({
              ...list,
              isPremium: true,
              premiumUnlockedAt: new Date().toISOString(),
              ...(custom?.themePreset ? { themePreset: custom.themePreset } : {}),
              ...(custom?.welcomeMessage !== undefined
                ? { welcomeMessage: custom.welcomeMessage }
                : {}),
              ...(custom?.coverImageUrl !== undefined
                ? { coverImageUrl: custom.coverImageUrl }
                : {}),
            });
            setDraftThemePreset(null);
            setDraftWelcomeMessage(null);
            setDraftCoverImageUrl(null);
            onNotice("Pass Liste Magique débloqué (mode démonstration) ✓");
          }
        }}
      />
    </article>
  );
}
