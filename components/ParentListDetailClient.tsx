"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CalendarHeart,
  Check,
  CheckCircle2,
  Crown,
  ExternalLink,
  Gift as GiftIcon,
  Link2,
  Loader2,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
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
import { GiftDetailDrawer } from "@/components/GiftDetailDrawer";
import { ListThemeBanner } from "@/components/ListThemeBanner";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import { UpgradePassModal } from "@/components/UpgradePassModal";
import { trackEvent, type PassModalSource } from "@/lib/analytics";
import {
  EDITORIAL_COVER_PRESETS,
  LIST_THEMES,
  resolveListTheme,
  type ListThemePreset,
} from "@/lib/list-themes";
import {
  EDITORIAL_IMAGES,
  PASSION_TAGS,
  type AgentLog,
  type ChildGender,
  type GiftSuggestion,
  type ListOccasion,
} from "@/lib/mock-data";
import { buildDemoParentList } from "@/lib/parent-demo";
import {
  hasEventPackAccess,
  hasRadarAccess,
  isSwissQrIban,
  isValidBic,
  isValidIban,
  type PaidPremiumTier,
} from "@/lib/payment-direct";
import {
  addGiftToSupabaseList,
  deleteGiftFromSupabaseList,
  deleteParentListInSupabase,
  fetchCurrentParentProfile,
  fetchParentSupabaseLists,
  getSupabaseClient,
  isSupabaseConfigured,
  requestPriceComparisonForGift,
  updateGiftImageInSupabase,
  updateGiftReservationByParent,
  updateParentListSettings,
  updateParticipationStatusByParent,
  verifyStripePremiumSession,
  type ParentProfile,
  type SupabaseGiftItem,
  type SupabaseParentList,
  type SupabaseParticipationItem,
  type SupabaseReservationItem,
} from "@/lib/supabase";
import { cn, formatEuro, formatEventDateFr, toSafeHttpsUrl } from "@/lib/utils";

type DetailTab = "gifts" | "settings" | "activity";
type GiftStatusFilter = "all" | "available" | "taken";
type AddGiftTab = "ai" | "url";

interface ParentListDetailClientProps {
  listId: string;
}

const QUICK_IMAGE_PRESETS = [
  { label: "Coffret", url: EDITORIAL_IMAGES.heroGiftBox },
  { label: "Espace", url: EDITORIAL_IMAGES.spaceKit },
  { label: "Dinos", url: EDITORIAL_IMAGES.dinoKit },
  { label: "Télescope", url: EDITORIAL_IMAGES.telescope },
];

const TIER_BADGES: Record<
  SupabaseParentList["premiumTier"],
  { label: string; className: string }
> = {
  free: { label: "Gratuit", className: "bg-cream-dark text-ink" },
  radar_pack: {
    label: "Radar Prix",
    className: "bg-forest-soft text-forest-ink",
  },
  event_pack: {
    label: "Pack Fête",
    className: "bg-terracotta-soft text-terracotta-ink",
  },
  full_pack: {
    label: "Pack Complet",
    className: "bg-amber-100 text-amber-900",
  },
};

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

const stripeVerifyPromiseCache = new Map<
  string,
  Promise<Awaited<ReturnType<typeof verifyStripePremiumSession>>>
>();

function verifyStripePremiumSessionOnce(
  listId: string,
  sessionId: string | null
) {
  const key = `${listId}:${sessionId ?? "latest"}`;
  const existing = stripeVerifyPromiseCache.get(key);
  if (existing) return existing;
  const promise = verifyStripePremiumSession(listId, sessionId);
  stripeVerifyPromiseCache.set(key, promise);
  void promise.finally(() => {
    window.setTimeout(() => {
      if (stripeVerifyPromiseCache.get(key) === promise) {
        stripeVerifyPromiseCache.delete(key);
      }
    }, 30_000);
  });
  return promise;
}

export function ParentListDetailClient({
  listId,
}: ParentListDetailClientProps) {
  const router = useRouter();
  const isDemo = listId === "demo";
  const supabaseConfigured = isSupabaseConfigured();

  const [loading, setLoading] = useState(!isDemo);
  const [loadingMessage, setLoadingMessage] = useState(
    "Chargement de ta liste..."
  );
  const capturedUrlParamsRef = useRef<{
    listId: string;
    upgradeStatus: string | null;
    upgradeTier: string | null;
    sessionIdParam: string | null;
    giftParam: string | null;
  } | null>(null);
  const [parentProfile, setParentProfile] = useState<ParentProfile | null>(
    null
  );
  const [list, setList] = useState<SupabaseParentList | null>(() =>
    isDemo ? buildDemoParentList() : null
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [activeTab, setActiveTab] = useState<DetailTab>("gifts");
  const [statusFilter, setStatusFilter] = useState<GiftStatusFilter>("all");
  const [activeDrawerGiftId, setActiveDrawerGiftId] = useState<string | null>(
    null
  );
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});

  // Modale des 3 Pass
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradePreferredTier, setUpgradePreferredTier] =
    useState<PaidPremiumTier>("full_pack");

  // Panneau ajout cadeau (IA ou URL)
  const [showAddGift, setShowAddGift] = useState(false);
  const [addTab, setAddTab] = useState<AddGiftTab>("ai");
  const [aiChildName, setAiChildName] = useState(() =>
    isDemo ? buildDemoParentList().childName || "Léo" : ""
  );
  const [aiAge, setAiAge] = useState(7);
  const [aiGender, setAiGender] = useState<ChildGender>("Neutre");
  const [aiPassions, setAiPassions] = useState<string[]>([]);
  const [aiDescription, setAiDescription] = useState("");
  const profileInitializedForListRef = useRef<string | null>(null);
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

  // Ajout URL / Manuel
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

  // Onglet 2 : Paiement direct & Apparence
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

  const [draftThemePreset, setDraftThemePreset] =
    useState<ListThemePreset | null>(null);
  const [draftWelcomeMessage, setDraftWelcomeMessage] = useState<string | null>(
    null
  );
  const [draftCoverImageUrl, setDraftCoverImageUrl] = useState<string | null>(
    null
  );
  const [savingAppearance, setSavingAppearance] = useState(false);

  const setKeyBusy = (key: string, active: boolean) => {
    setBusyIds((prev) => {
      if (active) return { ...prev, [key]: true };
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };
  const isKeyBusy = (key: string) => Boolean(busyIds[key]);

  const trackedActivatedTierRef = useRef<string | null>(null);
  const trackPassActivatedOnce = useCallback(
    (tier: PaidPremiumTier) => {
      if (isDemo) return;
      const key = `${listId}:${tier}`;
      if (trackedActivatedTierRef.current === key) return;
      trackedActivatedTierRef.current = key;
      trackEvent("pass_activated", { tier });
    },
    [isDemo, listId]
  );

  const refreshList = useCallback(async () => {
    if (isDemo) return;
    const lists = await fetchParentSupabaseLists();
    const matched =
      lists.find((l) => l.id === listId || l.slug === listId) ?? null;
    setList(matched);
    if (matched && profileInitializedForListRef.current !== matched.id) {
      profileInitializedForListRef.current = matched.id;
      seenAiTitlesRef.current.clear();
      const inf = inferChildDetails(matched);
      setAiChildName(inf.name);
      setAiAge(inf.age);
      setAiGender(inf.gender);
      setAiPassions(inf.passions);
      setAiDescription(inf.description);
    }
  }, [isDemo, listId]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (capturedUrlParamsRef.current?.listId !== listId) {
      const params = new URLSearchParams(window.location.search);
      capturedUrlParamsRef.current = {
        listId,
        upgradeStatus: params.get("upgrade") ?? params.get("pass"),
        upgradeTier: params.get("tier"),
        sessionIdParam: params.get("session_id")?.trim() || null,
        giftParam: params.get("gift")?.trim() || null,
      };
    }

    const { upgradeStatus, upgradeTier, sessionIdParam, giftParam } =
      capturedUrlParamsRef.current;

    const hasReturnParams =
      upgradeStatus === "success" ||
      upgradeStatus === "cancelled" ||
      Boolean(giftParam);

    const tierLabel =
      upgradeTier === "radar_pack"
        ? "Radar Prix"
        : upgradeTier === "event_pack"
          ? "Pack Fête"
          : "Pack Complet";

    const cleanQueryParams = () => {
      if (typeof window === "undefined" || !hasReturnParams) return;
      const clean = new URLSearchParams(window.location.search);
      clean.delete("upgrade");
      clean.delete("pass");
      clean.delete("tier");
      clean.delete("gift");
      clean.delete("session_id");
      const query = clean.toString();
      const cleanUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", cleanUrl);
    };

    if (isDemo) {
      const demo = buildDemoParentList();
      const inf = inferChildDetails(demo);
      const frameId = window.requestAnimationFrame(() => {
        if (profileInitializedForListRef.current !== demo.id) {
          profileInitializedForListRef.current = demo.id;
          seenAiTitlesRef.current.clear();
          setAiChildName(inf.name);
          setAiAge(inf.age);
          setAiGender(inf.gender);
          setAiPassions(inf.passions);
          setAiDescription(inf.description);
        }
        if (giftParam) {
          setActiveDrawerGiftId(giftParam);
        }
        if (upgradeStatus === "cancelled") {
          setNotice("Paiement annulé : aucun montant n'a été débité.");
        } else if (upgradeStatus === "success") {
          setNotice(
            `${tierLabel} activé ✓ Tes nouvelles options sont prêtes.`
          );
        }
        cleanQueryParams();
      });
      return () => window.cancelAnimationFrame(frameId);
    }

    let active = true;
    let retryTimer: number | null = null;

    async function load() {
      const profile = await fetchCurrentParentProfile();
      if (!active) return;
      if (supabaseConfigured && !profile) {
        const nextUrl =
          typeof window !== "undefined"
            ? `${window.location.pathname}${window.location.search}`
            : `/dashboard/liste/${listId}`;
        router.replace(`/login?next=${encodeURIComponent(nextUrl)}`);
        return;
      }

      let verifyRes: Awaited<
        ReturnType<typeof verifyStripePremiumSession>
      > | null = null;

      if (profile && upgradeStatus === "success") {
        setLoadingMessage("Activation de ton Pass...");
        verifyRes = await verifyStripePremiumSessionOnce(
          listId,
          sessionIdParam
        );
        if (!active) return;
      }

      const lists = profile ? await fetchParentSupabaseLists() : [];
      if (!active) return;
      setParentProfile(profile);
      const matched =
        lists.find((l) => l.id === listId || l.slug === listId) ?? null;
      setList(matched);
      setList(matched);
      if (matched && profileInitializedForListRef.current !== matched.id) {
        profileInitializedForListRef.current = matched.id;
        seenAiTitlesRef.current.clear();
        const inf = inferChildDetails(matched);
        setAiChildName(inf.name);
        setAiAge(inf.age);
        setAiGender(inf.gender);
        setAiPassions(inf.passions);
        setAiDescription(inf.description);
      }

      if (giftParam) {
        setActiveDrawerGiftId(giftParam);
      }

      if (upgradeStatus === "cancelled") {
        setNotice("Paiement annulé : aucun montant n'a été débité.");
      } else if (upgradeStatus === "success" && verifyRes) {
        if (verifyRes.ok) {
          const confirmedTier: PaidPremiumTier =
            verifyRes.tier ??
            (upgradeTier === "radar_pack" ||
              upgradeTier === "event_pack" ||
              upgradeTier === "full_pack"
              ? upgradeTier
              : "full_pack");
          trackPassActivatedOnce(confirmedTier);
          setNotice(
            `${tierLabel} activé ✓ Tes nouvelles options sont prêtes.`
          );
        } else {
          setNotice(
            verifyRes.error ||
            "Paiement enregistré, vérification de l'activation en cours..."
          );
          retryTimer = window.setTimeout(() => {
            if (active) void refreshList();
          }, 3000);
        }
      }

      cleanQueryParams();
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [
    isDemo,
    listId,
    refreshList,
    router,
    supabaseConfigured,
    trackPassActivatedOnce,
  ]);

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

  const activeParticipations = useMemo(
    () => (list?.participations ?? []).filter((p) => p.status !== "cancelled"),
    [list]
  );

  const filteredGifts = useMemo(() => {
    if (!list) return [];
    return list.gifts.filter((gift) => {
      if (statusFilter === "available") return gift.status === "available";
      if (statusFilter === "taken") return gift.status !== "available";
      return true;
    });
  }, [list, statusFilter]);

  const activeDrawerGift = useMemo(
    () => list?.gifts.find((g) => g.id === activeDrawerGiftId) ?? null,
    [list, activeDrawerGiftId]
  );

  if (loading) {
    return (
      <div className="mx-auto flex w-full max-w-5xl items-center justify-center px-4 py-20 text-sm text-muted">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-forest" />
        {loadingMessage}
      </div>
    );
  }

  if (!list) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 px-4 py-20 text-center">
        <h1 className="font-serif text-2xl font-bold text-ink">
          Liste introuvable
        </h1>
        <p className="text-sm text-muted">
          Cette liste n&apos;existe pas ou n&apos;est pas accessible avec ce
          compte.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-sm bg-forest px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95"
        >
          <ArrowLeft className="h-4 w-4" />
          Retour à mes listes
        </Link>
      </div>
    );
  }

  const inferred = inferChildDetails(list);
  const hasRadar = hasRadarAccess(list.premiumTier, list.isPremium);
  const hasEventPack = hasEventPackAccess(list.premiumTier, list.isPremium);
  const tierMeta = TIER_BADGES[list.premiumTier] ?? TIER_BADGES.free;

  const shareShipping = draftShareShipping ?? list.shareShippingOnReserve;
  const partialFundingEnabled =
    draftPartialEnabled ?? list.partialFundingEnabled;
  const paymentBeneficiary =
    draftBeneficiary ?? (list.paymentBeneficiary ?? "");
  const paymentIban = draftIban ?? (list.paymentIban ?? "");
  const paymentBic = draftBic ?? (list.paymentBic ?? "");
  const paymentTwintPhone = draftTwint ?? (list.paymentTwintPhone ?? "");
  const paymentWeroContact = draftWero ?? (list.paymentWeroContact ?? "");
  const externalPotInput =
    draftExternalPotInput ?? (list.externalPotUrl ?? "");
  const externalPotLabel =
    draftExternalPotLabel ?? (list.externalPotLabel ?? "");

  const selectedThemePreset = draftThemePreset ?? list.themePreset;
  const welcomeMessageInput =
    draftWelcomeMessage ?? (list.welcomeMessage ?? "");
  const coverImageInput = draftCoverImageUrl ?? (list.coverImageUrl ?? "");

  const cleanDraftIban = paymentIban.replace(/\s+/g, "").toUpperCase();
  const ibanPreviewValid = cleanDraftIban ? isValidIban(cleanDraftIban) : null;

  const totalPromisedEuros =
    Math.round(
      activeParticipations.reduce((s, p) => s + p.amountEuros, 0) * 100
    ) / 100;
  const totalConfirmedBankEuros =
    Math.round(
      activeParticipations
        .filter(
          (p) => p.status === "confirmed_by_parent" || p.status === "purchased"
        )
        .reduce((s, p) => s + p.amountEuros, 0) * 100
    ) / 100;

  const availableCount = list.gifts.filter(
    (g) => g.status === "available"
  ).length;
  const takenCount = list.gifts.length - availableCount;
  const existingGiftTitles = new Set(
    list.gifts.map((g) => g.title.trim().toLowerCase())
  );

  const handleCopyShareUrl = async () => {
    const encodedSlug = encodeURIComponent(list.slug);
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/liste/${encodedSlug}`
        : `https://jolylist.com/liste/${encodedSlug}`;
    try {
      await navigator.clipboard.writeText(url);
      trackEvent("list_shared", { channel: "copy_link" });
      setCopiedLink(true);
      setNotice("Lien invité copié dans le presse-papiers ✓");
      window.setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      setNotice("Impossible de copier le lien depuis ce navigateur.");
    }
  };

  const handleDeleteList = async () => {
    if (isDemo) {
      setNotice("La liste de démonstration ne peut pas être supprimée.");
      return;
    }
    if (
      !window.confirm(
        `Supprimer définitivement la liste « ${list.title} » et tous ses cadeaux ?`
      )
    ) {
      return;
    }
    setKeyBusy(list.id, true);
    const res = await deleteParentListInSupabase(list.id);
    setKeyBusy(list.id, false);
    if (!res.ok) {
      setNotice(res.error || "Impossible de supprimer cette liste.");
      return;
    }
    router.replace("/dashboard");
  };

  const fetchAiSuggestions = async () => {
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
          passions: aiPassions,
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
          data.error ||
          "Impossible de trouver des idées pour le moment."
        );
        return;
      }

      const sortedIncoming = [...data.suggestions].sort(
        (a, b) => (b.aiScore ?? 0) - (a.aiScore ?? 0)
      );
      const existingTitles = new Set(
        aiSuggestions.map((s) => s.title.trim().toLowerCase()).filter(Boolean)
      );
      const existingIds = new Set(aiSuggestions.map((s) => s.id));
      const batchTs = Date.now().toString(36);
      const dedupedFresh: GiftSuggestion[] = [];
      for (
        let idx = 0;
        idx < sortedIncoming.length && dedupedFresh.length < 5;
        idx += 1
      ) {
        const item = sortedIncoming[idx];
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
      setAiEngineLabel(data.engineLabel ?? "Mon AI Personal Shopper");
      setAiReasoningSummary(data.reasoningSummary ?? null);
      trackEvent("ideas_generated", {
        occasion: list.occasion,
        context: "dashboard",
      });
      if (!isDemo) {
        await refreshList();
      }
    } catch {
      setAiError("Oups, la connexion a été interrompue. Réessaie dans un instant.");
    } finally {
      setIsLoadingAi(false);
    }
  };

  const openAddPanel = (tab: AddGiftTab) => {
    if (showAddGift && addTab === tab) {
      setShowAddGift(false);
      return;
    }
    setAddTab(tab);
    setShowAddGift(true);
  };

  const handleExtractUrl = async () => {
    if (!externalUrlInput.trim()) return;
    setIsExtracting(true);
    setExtractWarning(null);
    try {
      const res = await fetch("/api/extract-gift-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: externalUrlInput.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        warning?: string;
        gift?: {
          title: string;
          merchant: string;
          price: number;
          imageUrl: string;
        };
      };
      if (!res.ok || !data.ok || !data.gift) {
        setExtractWarning(data.error || "Impossible d'analyser ce lien.");
        return;
      }
      setNewTitle(data.gift.title);
      setNewMerchant(data.gift.merchant);
      setNewPrice(String(data.gift.price));
      setNewImageUrl(data.gift.imageUrl || EDITORIAL_IMAGES.heroGiftBox);
      if (data.warning) setExtractWarning(data.warning);
    } catch {
      setExtractWarning("Erreur réseau lors de l'analyse du lien.");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleAddGiftFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const price = Math.max(
      1,
      Math.round((Number(newPrice) || 40) * 100) / 100
    );

    const hasUrl = Boolean(externalUrlInput.trim());

    if (isDemo) {
      const newGift: SupabaseGiftItem = {
        id: `demo-url-${Date.now()}`,
        position: list.gifts.length,
        source: hasUrl ? "parent_url" : "ai_curated",
        title: newTitle.trim(),
        category: "Lien choisi par le parent",
        price,
        fundedEuros: 0,
        merchant: newMerchant.trim() || "Boutique partenaire",
        externalUrl: externalUrlInput.trim() || null,
        imageUrl: newImageUrl.trim() || EDITORIAL_IMAGES.heroGiftBox,
        whyIdeal: "Ajouté par le parent.",
        status: "available",
        comparedOffers: [],
        offersUpdatedAt: null,
        bestPriceEuros: null,
        reservation: null,
        participations: [],
      };
      setList({
        ...list,
        giftsCount: list.gifts.length + 1,
        gifts: [...list.gifts, newGift],
      });
      trackEvent("gift_added", { method: hasUrl ? "url" : "manual" });
      setNotice(`« ${newTitle.trim()} » ajouté à la liste démo ✓`);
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
      source: "parent_url",
    });
    setIsAddingGift(false);

    if (!res.ok) {
      setNotice(res.error || "Impossible d'ajouter ce cadeau.");
      return;
    }

    trackEvent("gift_added", { method: hasUrl ? "url" : "manual" });
    setNotice(`« ${newTitle.trim()} » ajouté ✓`);
    setExternalUrlInput("");
    setNewTitle("");
    setNewMerchant("");
    setNewPrice("45");
    setNewImageUrl(EDITORIAL_IMAGES.heroGiftBox);
    setShowAddGift(false);
    await refreshList();
  };

  const handleAddAiSuggestion = async (suggestion: GiftSuggestion) => {
    setAddingSuggestionId(suggestion.id);
    try {
      if (isDemo) {
        const newGift: SupabaseGiftItem = {
          id: `demo-ai-${Date.now()}`,
          position: list.gifts.length,
          source: "ai_curated",
          title: suggestion.title,
          category: suggestion.category,
          price: suggestion.price,
          fundedEuros: 0,
          merchant: suggestion.merchant,
          externalUrl: suggestion.externalUrl ?? null,
          imageUrl: suggestion.imageUrl || EDITORIAL_IMAGES.heroGiftBox,
          whyIdeal: suggestion.whyIdeal,
          status: "available",
          comparedOffers: [],
          offersUpdatedAt: null,
          bestPriceEuros: null,
          reservation: null,
          participations: [],
        };
        setList({
          ...list,
          giftsCount: list.gifts.length + 1,
          gifts: [...list.gifts, newGift],
        });
        trackEvent("gift_added", { method: "suggestion" });
        setNotice(`« ${suggestion.title} » ajouté à la liste démo ✓`);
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
        source: "ai_curated",
      });

      if (!res.ok) {
        setNotice(res.error || "Impossible d'ajouter cette suggestion.");
        return;
      }

      trackEvent("gift_added", { method: "suggestion" });
      setNotice(`« ${suggestion.title} » ajouté à « ${list.title} » ✓`);
      await refreshList();
    } finally {
      setAddingSuggestionId(null);
    }
  };

  const handleComparePrices = async (gift: SupabaseGiftItem) => {
    setKeyBusy(gift.id, true);
    try {
      if (isDemo) {
        const discounted = Math.max(
          10,
          Math.round(gift.price * 0.88 * 100) / 100
        );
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
          id: `demo-log-${Date.now()}`,
          listId: list.id,
          giftId: gift.id,
          timestamp: "À l'instant",
          listTitle: list.title,
          status: "done",
          title: `Meilleur prix vérifié : ${gift.title}`,
          detail: `Meilleur prix trouvé chez Fnac à ${formatEuro(discounted)} (${formatEuro(gift.price - discounted)} économisés).`,
          badge: "Prix vérifiés",
        };
        setList({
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
          agentLogs: [demoLog, ...list.agentLogs],
        });
        setNotice(`Prix actualisés pour « ${gift.title} » ✓`);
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
        setNotice(res.error || "Impossible de comparer les prix pour le moment.");
        return;
      }

      const savingsMsg =
        typeof res.savingsEuros === "number" && res.savingsEuros > 0.01
          ? ` (${formatEuro(res.savingsEuros)} économisés !)`
          : "";
      setNotice(
        res.fromCache
          ? `Meilleurs prix chargés pour « ${gift.title} »${savingsMsg} ✓`
          : `Prix actualisés pour « ${gift.title} »${savingsMsg} ✓`
      );
      await refreshList();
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

    if (isDemo) {
      setList({
        ...list,
        gifts: list.gifts.map((g) =>
          g.id === gift.id ? { ...g, status: "available", reservation: null } : g
        ),
        reservations: list.reservations.filter((r) => r.giftId !== gift.id),
      });
      setNotice(`« ${gift.title} » est à nouveau disponible ✓`);
      return;
    }

    setKeyBusy(gift.id, true);
    const res = await updateGiftReservationByParent(gift.id, "cancel");
    setKeyBusy(gift.id, false);
    if (!res.ok) {
      setNotice(res.error || "Impossible de libérer ce cadeau.");
      return;
    }
    setNotice(`« ${gift.title} » est à nouveau disponible ✓`);
    await refreshList();
  };

  const handleMarkPurchased = async (gift: SupabaseGiftItem) => {
    if (isDemo) {
      setList({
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
      setNotice(`« ${gift.title} » marqué comme offert ✓`);
      return;
    }

    setKeyBusy(gift.id, true);
    const res = await updateGiftReservationByParent(gift.id, "mark_purchased");
    setKeyBusy(gift.id, false);
    if (!res.ok) {
      setNotice(res.error || "Impossible de confirmer cet achat.");
      return;
    }
    setNotice(`« ${gift.title} » marqué comme offert ✓`);
    await refreshList();
  };

  const handleSaveGiftImage = async (
    giftId: string,
    nextUrl: string
  ): Promise<boolean> => {
    const cleanUrl = nextUrl.trim();
    if (!cleanUrl) return false;

    if (isDemo) {
      setList({
        ...list,
        gifts: list.gifts.map((g) =>
          g.id === giftId ? { ...g, imageUrl: cleanUrl } : g
        ),
      });
      setNotice("Photo mise à jour (aperçu démo) ✓");
      return true;
    }

    setKeyBusy(giftId, true);
    const res = await updateGiftImageInSupabase(giftId, cleanUrl);
    setKeyBusy(giftId, false);
    if (!res.ok) {
      setNotice(res.error || "Impossible de modifier la photo.");
      return false;
    }
    setNotice("Photo du cadeau mise à jour ✓");
    await refreshList();
    return true;
  };

  const handleDeleteGift = async (gift: SupabaseGiftItem) => {
    if (gift.status === "purchased") {
      setNotice("Impossible de supprimer un cadeau déjà confirmé offert.");
      return;
    }
    if (!window.confirm(`Retirer « ${gift.title} » de cette liste ?`)) return;

    if (isDemo) {
      const nextGifts = list.gifts.filter((g) => g.id !== gift.id);
      setList({
        ...list,
        giftsCount: nextGifts.length,
        gifts: nextGifts,
      });
      if (activeDrawerGiftId === gift.id) setActiveDrawerGiftId(null);
      setNotice(`« ${gift.title} » retiré de la liste démo.`);
      return;
    }

    setKeyBusy(gift.id, true);
    const res = await deleteGiftFromSupabaseList(gift.id);
    setKeyBusy(gift.id, false);
    if (!res.ok) {
      setNotice(res.error || "Impossible de retirer ce cadeau.");
      return;
    }
    if (activeDrawerGiftId === gift.id) setActiveDrawerGiftId(null);
    setNotice(`« ${gift.title} » retiré de la liste.`);
    await refreshList();
  };

  const handleUpdateParticipationStatus = async (
    participation: SupabaseParticipationItem,
    status: "confirmed_by_parent" | "purchased" | "cancelled"
  ) => {
    if (isDemo) {
      const nextParticipations = list.participations.map((p) =>
        p.id === participation.id ? { ...p, status } : p
      );
      const nextGifts = list.gifts.map((g) => {
        if (g.id !== participation.giftId) return g;
        const giftParts = nextParticipations.filter((p) => p.giftId === g.id);
        const active = giftParts.filter((p) => p.status !== "cancelled");
        const funded =
          Math.round(active.reduce((s, p) => s + p.amountEuros, 0) * 100) / 100;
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
      setList({
        ...list,
        gifts: nextGifts,
        participations: nextParticipations,
      });
      setNotice(
        status === "confirmed_by_parent"
          ? `Virement de ${participation.guestName} confirmé reçu ✓`
          : status === "purchased"
            ? "Cadeau marqué acheté ✓"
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
      setNotice(res.error || "Impossible de mettre à jour la participation.");
      return;
    }
    setNotice(
      status === "confirmed_by_parent"
        ? `Paiement de ${participation.guestName} confirmé reçu ✓`
        : status === "purchased"
          ? "Cadeau marqué acheté ✓"
          : `Participation de ${participation.guestName} annulée.`
    );
    await refreshList();
  };

  const handleToggleShareShipping = async (nextChecked: boolean) => {
    setDraftShareShipping(nextChecked);
    if (isDemo) {
      setList({ ...list, shareShippingOnReserve: nextChecked });
      setDraftShareShipping(null);
      setNotice(
        nextChecked
          ? "Adresse postale partagée après réservation (démo) ✓"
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
      setNotice(res.error || "Impossible d'enregistrer ce paramètre.");
      return;
    }
    setNotice(
      nextChecked
        ? "Ton adresse sera partagée uniquement au proche qui réserve un cadeau entier ✓"
        : "Ton adresse reste masquée après réservation."
    );
    await refreshList();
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
      setNotice("L'IBAN saisi n'est pas valide (vérifie les caractères).");
      return;
    }
    const bicClean = paymentBic.replace(/\s+/g, "").toUpperCase();
    if (bicClean && !isValidBic(bicClean)) {
      setNotice(
        "Le code BIC/SWIFT saisi est invalide (8 ou 11 caractères alphanumériques)."
      );
      return;
    }
    const potClean = externalPotInput.trim();
    if (potClean && !potClean.startsWith("https://")) {
      setNotice("Le lien cagnotte externe doit commencer par https://");
      return;
    }

    const payload = {
      partialFundingEnabled,
      paymentBeneficiary: paymentBeneficiary.trim() || null,
      paymentIban: ibanClean || null,
      paymentBic: bicClean || null,
      paymentTwintPhone: paymentTwintPhone.trim() || null,
      paymentWeroContact: paymentWeroContact.trim() || null,
      externalPotUrl: potClean || null,
      externalPotLabel: externalPotLabel.trim() || null,
    };

    if (isDemo) {
      setList({
        ...list,
        ...payload,
      });
      resetDirectPaymentDrafts();
      setNotice("Paramètres de paiement direct enregistrés (démo) ✓");
      return;
    }

    setSavingSettings(true);
    const res = await updateParentListSettings(list.id, payload);
    setSavingSettings(false);
    if (!res.ok) {
      setNotice(res.error || "Impossible d'enregistrer ces coordonnées.");
      return;
    }
    resetDirectPaymentDrafts();
    setNotice("Paramètres de paiement direct enregistrés ✓");
    await refreshList();
  };

  const handleSaveAppearance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasEventPack) {
      openUpgradeModal(
        "Les 5 thèmes visuels, la bannière de couverture et le mot d'accueil sont inclus dans le Pack Fête (7,90 €).",
        "event_pack",
        "event_paywall"
      );
      return;
    }

    const cleanWelcome = welcomeMessageInput.trim() || null;
    const cleanCover = coverImageInput.trim() || null;
    const mappedThemeStyle =
      selectedThemePreset === "starry"
        ? "cosmos"
        : selectedThemePreset === "pastel"
          ? "pastel"
          : selectedThemePreset === "festive"
            ? "terracotta"
            : "sage";

    if (isDemo) {
      setList({
        ...list,
        themePreset: selectedThemePreset,
        themeStyle: mappedThemeStyle,
        welcomeMessage: cleanWelcome,
        coverImageUrl: cleanCover,
      });
      setDraftThemePreset(null);
      setDraftWelcomeMessage(null);
      setDraftCoverImageUrl(null);
      setNotice("Apparence de la liste enregistrée (démo) ✓");
      return;
    }

    setSavingAppearance(true);
    const res = await updateParentListSettings(list.id, {
      themePreset: selectedThemePreset,
      themeStyle: mappedThemeStyle,
      welcomeMessage: cleanWelcome,
      coverImageUrl: cleanCover,
    });
    setSavingAppearance(false);
    if (!res.ok) {
      if (res.code === "PASS_REQUIRED") {
        openUpgradeModal(res.error, "event_pack", "event_paywall");
      } else {
        setNotice(res.error || "Impossible d'enregistrer l'apparence.");
      }
      return;
    }

    setDraftThemePreset(null);
    setDraftWelcomeMessage(null);
    setDraftCoverImageUrl(null);
    setNotice("Apparence de la liste enregistrée ✓");
    await refreshList();
  };

  const activityTotalCount =
    activeParticipations.length + list.reservations.length;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-8 sm:py-10">
      {/* En-tête de la liste dédiée */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-cream-dark pb-5">
        <div className="space-y-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-forest sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Retour à mes listes</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            {isDemo && (
              <span className="rounded-full bg-cream-dark px-2.5 py-0.5 text-[11px] font-bold text-ink">
                Exemple interactif
              </span>
            )}
            <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-[11px] font-semibold text-forest-ink">
              {list.occasion}
              {list.eventDate ? ` • ${formatEventDateFr(list.eventDate)}` : ""}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                tierMeta.className
              )}
            >
              {list.premiumTier !== "free" && <Crown className="h-3 w-3" />}
              {tierMeta.label}
            </span>
          </div>

          <h1 className="font-serif text-2xl font-bold text-ink sm:text-3xl">
            {list.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyShareUrl()}
            className="inline-flex items-center gap-1.5 rounded-sm border border-outline-variant bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:border-forest hover:bg-cream"
          >
            {copiedLink ? (
              <Check className="h-3.5 w-3.5 text-forest" />
            ) : (
              <Share2 className="h-3.5 w-3.5 text-forest" />
            )}
            <span>{copiedLink ? "Lien copié ✓" : "Copier le lien"}</span>
          </button>

          <Link
            href={`/liste/${list.slug}`}
            className="inline-flex items-center gap-1.5 rounded-sm border border-forest/35 bg-forest-soft/60 px-3.5 py-2 text-xs font-semibold text-forest-ink hover:bg-forest hover:text-white"
          >
            <span>Aperçu Invité</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>

          {list.premiumTier !== "full_pack" && (
            <button
              type="button"
              onClick={() => openUpgradeModal(undefined, "full_pack", "header")}
              className="inline-flex items-center gap-1.5 rounded-sm border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              <Crown className="h-3.5 w-3.5" />
              <span>Options &amp; Pass</span>
            </button>
          )}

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

      {notice && (
        <div className="flex animate-fade-up items-center justify-between gap-3 rounded-xl border border-forest/30 bg-forest-soft px-4 py-3 text-xs font-semibold text-forest-ink sm:text-sm">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Fermer la notification"
            className="text-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 3 Onglets propres */}
      <div className="flex flex-wrap gap-2 border-b border-cream-dark pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("gifts")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold transition sm:text-sm",
            activeTab === "gifts"
              ? "border-forest bg-forest text-white"
              : "border-cream-dark bg-white text-ink hover:border-forest/40"
          )}
        >
          <GiftIcon className="h-4 w-4" />
          <span>Cadeaux ({list.gifts.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("settings")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold transition sm:text-sm",
            activeTab === "settings"
              ? "border-forest bg-forest text-white"
              : "border-cream-dark bg-white text-ink hover:border-forest/40"
          )}
        >
          <Wallet className="h-4 w-4" />
          <span>Paiement direct &amp; Apparence</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("activity")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold transition sm:text-sm",
            activeTab === "activity"
              ? "border-forest bg-forest text-white"
              : "border-cream-dark bg-white text-ink hover:border-forest/40"
          )}
        >
          <CalendarHeart className="h-4 w-4" />
          <span>Participations, RSVP &amp; Fête ({activityTotalCount})</span>
        </button>
      </div>

      {/* ONGLET 1 : CADEAUX */}
      {activeTab === "gifts" && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  { id: "all", label: `Tous (${list.gifts.length})` },
                  {
                    id: "available",
                    label: `Disponibles (${availableCount})`,
                  },
                  {
                    id: "taken",
                    label: `En cours / Réservés (${takenCount})`,
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStatusFilter(item.id)}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 font-medium transition",
                    statusFilter === item.id
                      ? "border-forest bg-forest text-white"
                      : "border-cream-dark bg-white text-ink hover:border-forest/40"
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
                  "inline-flex items-center gap-1.5 rounded-sm border px-3.5 py-2 text-xs font-semibold transition",
                  showAddGift && addTab === "ai"
                    ? "border-terracotta bg-terracotta text-white"
                    : "border-terracotta/40 bg-terracotta-soft text-terracotta-ink hover:bg-terracotta hover:text-white"
                )}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Idées cadeaux</span>
              </button>

              <button
                type="button"
                onClick={() => openAddPanel("url")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-sm border px-3.5 py-2 text-xs font-semibold transition",
                  showAddGift && addTab === "url"
                    ? "border-forest bg-forest text-white"
                    : "border-outline-variant bg-white text-ink hover:border-forest"
                )}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ajouter via URL</span>
              </button>
            </div>
          </div>

          {/* Panneau dépliable d'ajout (IA ou URL) */}
          {showAddGift && (
            <div className="rounded-2xl border border-cream-dark bg-white p-5 shadow-2xs">
              {addTab === "ai" ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 sm:flex sm:items-start sm:justify-between">
                    <div className="min-w-0 sm:flex-1">
                      <h2 className="font-serif text-base font-bold text-ink">
                        Idées sur mesure
                      </h2>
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
                      className="rounded-lg border border-cream-dark bg-cream/30 px-3 py-2 text-xs outline-none focus:border-forest"
                    />
                    <input
                      type="number"
                      min={0}
                      max={18}
                      value={aiAge}
                      onChange={(e) => setAiAge(Number(e.target.value) || 0)}
                      placeholder="Âge"
                      className="rounded-lg border border-cream-dark bg-cream/30 px-3 py-2 text-xs outline-none focus:border-forest"
                    />
                    <input
                      type="text"
                      value={aiDescription}
                      onChange={(e) => setAiDescription(e.target.value)}
                      placeholder="Précision (ex : Pokémon, vélo…)"
                      className="rounded-lg border border-cream-dark bg-cream/30 px-3 py-2 text-xs outline-none focus:border-forest"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {PASSION_TAGS.map((tag) => {
                      const active = aiPassions.includes(tag.label);
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={() =>
                            setAiPassions((prev) =>
                              prev.includes(tag.label)
                                ? prev.filter((p) => p !== tag.label)
                                : [...prev, tag.label]
                            )
                          }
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
                            className="flex flex-col justify-between rounded-xl border border-cream-dark bg-cream/35 p-3 text-xs"
                          >
                            <div className="flex gap-2.5">
                              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-white">
                                <SafeGiftImage
                                  src={s.imageUrl}
                                  alt={s.title}
                                  category={s.category}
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
                <form
                  onSubmit={handleAddGiftFromUrl}
                  className="space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-serif text-base font-bold text-ink">
                      Ajouter un cadeau par lien ou à la main
                    </h2>
                    <button
                      type="button"
                      onClick={() => setShowAddGift(false)}
                      aria-label="Fermer l'ajout de cadeau"
                      className="inline-flex items-center gap-1 rounded-lg border border-cream-dark bg-white px-2.5 py-1.5 text-xs font-semibold text-muted hover:text-ink"
                    >
                      <X className="h-3.5 w-3.5" />
                      Fermer
                    </button>
                  </div>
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

          {/* Grille de cartes cadeaux simplifiées */}
          {filteredGifts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-cream-dark bg-white px-6 py-12 text-center text-sm text-muted">
              Aucun cadeau dans cette catégorie pour le moment.
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredGifts.map((gift) => {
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
                const fundedEuros = Math.max(0, gift.fundedEuros ?? 0);
                const fundedPct =
                  gift.price > 0
                    ? Math.min(100, Math.round((fundedEuros / gift.price) * 100))
                    : 0;
                const giverName =
                  gift.participations.find(
                    (p) =>
                      p.status !== "cancelled" &&
                      p.participationType === "full_reservation"
                  )?.guestName ||
                  gift.reservation?.guestName ||
                  null;
                const showGiverName =
                  Boolean(giverName) &&
                  (gift.status === "reserved" || gift.status === "purchased");
                const showFundingProgress =
                  (gift.status === "funding" || gift.status === "funded") &&
                  fundedEuros > 0;

                return (
                  <article
                    key={gift.id}
                    id={`gift-${gift.id}`}
                    className="flex flex-col overflow-hidden rounded-2xl border border-cream-dark bg-white shadow-2xs transition-shadow hover:shadow-editorial"
                  >
                    <div className="relative h-44 w-full bg-cream">
                      <SafeGiftImage
                        src={gift.imageUrl}
                        alt={gift.title}
                        category={gift.category}
                        fill
                        className="object-cover"
                      />
                      <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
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
                            Réservé
                          </span>
                        ) : (
                          <span className="rounded-full border border-cream-dark bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-ink shadow-xs">
                            Disponible
                          </span>
                        )}

                        {hasSavings && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-forest-soft px-2.5 py-0.5 text-[10px] font-bold text-forest-ink shadow-xs">
                            <Tag className="h-2.5 w-2.5" />
                            {formatEuro(savedEuros)} économisés
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                      <div>
                        <h3 className="line-clamp-2 font-serif text-lg font-bold leading-snug text-ink">
                          {gift.title}
                        </h3>
                        <div className="mt-1.5 flex items-baseline justify-between gap-2 text-xs text-muted">
                          <span className="truncate">{gift.merchant}</span>
                          <span className="font-bold tabular-nums text-ink">
                            {hasSavings
                              ? `${formatEuro(gift.bestPriceEuros!)} (vs ${formatEuro(gift.price)})`
                              : formatEuro(gift.price)}
                          </span>
                        </div>

                        {showGiverName && (
                          <p className="mt-1.5 text-[11px] font-medium text-forest-ink">
                            Par <strong className="font-semibold">{giverName}</strong>
                          </p>
                        )}

                        {showFundingProgress && (
                          <div className="mt-3 space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-forest-ink">
                                {formatEuro(fundedEuros)} /{" "}
                                {formatEuro(gift.price)}
                              </span>
                              <span className="tabular-nums text-muted">
                                {fundedPct} %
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

                      <button
                        type="button"
                        onClick={() => setActiveDrawerGiftId(gift.id)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-forest/35 bg-forest-soft/75 px-3 py-2.5 text-xs font-bold text-forest-ink transition hover:bg-forest hover:text-white"
                      >
                        <span>Gérer / Comparer</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ONGLET 2 : PAIEMENT DIRECT & APPARENCE */}
      {activeTab === "settings" && (
        <section className="space-y-6">
          {/* Livraison */}
          <div className="rounded-2xl border border-cream-dark bg-white p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-lg font-bold text-ink">
                Adresse de livraison postale
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-forest-soft px-2.5 py-0.5 text-[11px] font-semibold text-forest-ink">
                <Check className="h-3 w-3" />
                Sauvegarde automatique
              </span>
            </div>
            <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-xl border border-cream-dark bg-cream/40 p-3.5 text-xs">
              <input
                id={`share-shipping-${list.id}`}
                name="shareShippingOnReserve"
                type="checkbox"
                checked={shareShipping}
                disabled={savingSettings}
                onChange={(e) =>
                  void handleToggleShareShipping(e.target.checked)
                }
                className="mt-0.5 h-4 w-4 shrink-0 rounded accent-forest"
              />
              <div>
                <span className="font-semibold text-ink">
                  Partager mon adresse postale uniquement au proche qui réserve
                  un cadeau entier
                </span>
                <p className="mt-0.5 text-[11px] text-muted">
                  Masquée sur la vue publique, révélée uniquement après
                  validation d&apos;une réservation.
                </p>
              </div>
            </label>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cream-dark bg-white px-3.5 py-3 text-xs">
              <div className="flex items-start gap-2 text-muted">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
                <div>
                  <span className="block font-semibold text-ink">
                    Adresse actuelle du profil :
                  </span>
                  {isDemo ? (
                    <span>12 rue des Lilas, 69003 Lyon, France</span>
                  ) : parentProfile &&
                    (parentProfile.street ||
                      parentProfile.postalCode ||
                      parentProfile.city) ? (
                    <span>
                      {[
                        parentProfile.street,
                        [parentProfile.postalCode, parentProfile.city]
                          .filter(Boolean)
                          .join(" "),
                        parentProfile.country,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  ) : (
                    <span>
                      Aucune adresse postale renseignée dans ton compte.
                    </span>
                  )}
                </div>
              </div>
              <Link
                href="/dashboard/compte"
                className="font-semibold text-forest hover:underline"
              >
                Modifier dans Mon compte →
              </Link>
            </div>
          </div>

          {/* Participation partielle (0 % de frais) */}
          <form
            onSubmit={handleSaveDirectPaymentSettings}
            className="space-y-4 rounded-2xl border border-cream-dark bg-white p-5 shadow-2xs text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-lg font-bold text-ink">
                  Cadeaux à plusieurs (0 % de frais)
                </h2>
                <p className="text-xs text-muted">
                  Tes proches versent leur participation directement chez toi ou
                  sur ta cagnotte habituelle.
                </p>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 rounded-sm bg-forest px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {savingSettings ? "Enregistrement..." : "Enregistrer"}
              </button>
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-forest/25 bg-forest-soft/35 p-3.5">
              <input
                id={`partial-funding-${list.id}`}
                name="partialFundingEnabled"
                type="checkbox"
                checked={partialFundingEnabled}
                disabled={savingSettings}
                onChange={(e) => setDraftPartialEnabled(e.target.checked)}
                className="h-4 w-4 shrink-0 rounded accent-forest"
              />
              <span className="font-semibold text-forest-ink">
                Activer les cadeaux à plusieurs (100 % gratuit, reçu directement
                chez toi)
              </span>
            </label>

            {partialFundingEnabled && (
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2.5 rounded-xl border border-cream-dark bg-cream/35 p-4">
                  <p className="font-bold text-ink">
                    Virement bancaire, TWINT ou Wero (0 % de frais)
                  </p>
                  <div>
                    <label
                      htmlFor={`payment-beneficiary-${list.id}`}
                      className="mb-1 block text-[11px] font-medium text-muted"
                    >
                      Nom du bénéficiaire
                    </label>
                    <input
                      id={`payment-beneficiary-${list.id}`}
                      name="paymentBeneficiary"
                      type="text"
                      value={paymentBeneficiary}
                      disabled={savingSettings}
                      onChange={(e) => setDraftBeneficiary(e.target.value)}
                      placeholder="Ex : Camille Martin"
                      className="w-full rounded-md border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label
                        htmlFor={`payment-iban-${list.id}`}
                        className="text-[11px] font-medium text-muted"
                      >
                        IBAN (CH / FR / UE)
                      </label>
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
                      id={`payment-iban-${list.id}`}
                      name="paymentIban"
                      type="text"
                      value={paymentIban}
                      disabled={savingSettings}
                      onChange={(e) => setDraftIban(e.target.value)}
                      placeholder="FR76 3000 6000 0112 3456 7890 189"
                      className="w-full rounded-md border border-cream-dark bg-white px-3 py-2 font-mono text-xs uppercase placeholder:normal-case outline-none focus:border-forest"
                    />
                    {ibanPreviewValid && (
                      <div className="mt-1.5 text-[11px] leading-relaxed">
                        {isSwissQrIban(cleanDraftIban) ? (
                          <p className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-2.5 py-2 font-medium text-terracotta-ink">
                            QR-IBAN détecté : tes proches pourront copier ton
                            IBAN en 1 clic. Pour générer une QR-facture scannable
                            automatiquement, utilise plutôt ton IBAN suisse
                            classique (CH/LI).
                          </p>
                        ) : cleanDraftIban.startsWith("CH") ||
                          cleanDraftIban.startsWith("LI") ? (
                          isDemo ||
                            (Boolean(parentProfile?.postalCode?.trim()) &&
                              Boolean(parentProfile?.city?.trim())) ? (
                            <p className="text-forest">
                              ✓ IBAN suisse détecté : une QR-facture suisse sera
                              générée automatiquement pour tes proches.
                            </p>
                          ) : (
                            <p className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-2.5 py-2 font-medium text-terracotta-ink">
                              IBAN suisse détecté : ajoute ton code postal et ta
                              ville dans{" "}
                              <Link
                                href="/dashboard/compte"
                                className="font-bold underline"
                              >
                                Mon compte
                              </Link>{" "}
                              pour activer la QR-facture automatique.
                            </p>
                          )
                        ) : cleanDraftIban.startsWith("FR") ? (
                          <p className="text-muted">
                            ✓ IBAN français détecté : tes proches pourront copier
                            l&apos;IBAN, le montant et la référence en 1 clic
                            (avec QR SEPA en option pour Revolut, N26…).
                          </p>
                        ) : cleanDraftIban.startsWith("DE") ||
                          cleanDraftIban.startsWith("AT") ||
                          cleanDraftIban.startsWith("BE") ||
                          cleanDraftIban.startsWith("NL") ||
                          cleanDraftIban.startsWith("FI") ? (
                          <p className="text-forest">
                            ✓ IBAN européen détecté : un QR de virement sera
                            généré automatiquement pour tes proches.
                          </p>
                        ) : null}
                      </div>
                    )}
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      id={`payment-bic-${list.id}`}
                      name="paymentBic"
                      type="text"
                      value={paymentBic}
                      disabled={savingSettings}
                      onChange={(e) => setDraftBic(e.target.value)}
                      placeholder="BIC / SWIFT (facultatif)"
                      className="rounded-md border border-cream-dark bg-white px-3 py-2 font-mono text-xs uppercase placeholder:normal-case outline-none focus:border-forest"
                    />
                    <input
                      id={`payment-twint-${list.id}`}
                      name="paymentTwintPhone"
                      type="text"
                      value={paymentTwintPhone}
                      disabled={savingSettings}
                      onChange={(e) => setDraftTwint(e.target.value)}
                      placeholder="N° TWINT (Suisse, facultatif)"
                      className="rounded-md border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest"
                    />
                  </div>
                  <input
                    id={`payment-wero-${list.id}`}
                    name="paymentWeroContact"
                    type="text"
                    value={paymentWeroContact}
                    disabled={savingSettings}
                    onChange={(e) => setDraftWero(e.target.value)}
                    placeholder="Contact Wero (France, facultatif)"
                    className="w-full rounded-md border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest"
                  />
                  <p className="inline-flex items-start gap-1.5 text-[11px] text-muted">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
                    <span>
                      Ton IBAN n&apos;est jamais public : il n&apos;est affiché
                      qu&apos;aux proches qui valident une participation.
                    </span>
                  </p>
                </div>

                <div className="space-y-2.5 rounded-xl border border-cream-dark bg-cream/35 p-4">
                  <p className="font-bold text-ink">
                    Lien de cagnotte externe (PayPal, Lydia, Leetchi…)
                  </p>
                  <input
                    id={`external-pot-url-${list.id}`}
                    name="externalPotUrl"
                    type="url"
                    value={externalPotInput}
                    disabled={savingSettings}
                    onChange={(e) => setDraftExternalPotInput(e.target.value)}
                    placeholder="https://paypal.me/monnom"
                    className="w-full rounded-md border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest"
                  />
                  <input
                    id={`external-pot-label-${list.id}`}
                    name="externalPotLabel"
                    type="text"
                    value={externalPotLabel}
                    disabled={savingSettings}
                    onChange={(e) => setDraftExternalPotLabel(e.target.value)}
                    placeholder="Libellé affiché (ex : Cagnotte PayPal de Léo)"
                    className="w-full rounded-md border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest"
                  />
                  <p className="text-[11px] text-muted">
                    Combinable avec le virement bancaire : les proches
                    choisissent leur moyen préféré après validation.
                  </p>
                </div>
              </div>
            )}
          </form>

          {/* Personnalisation visuelle (5 thèmes, mot d'accueil, bannière) */}
          <form
            onSubmit={handleSaveAppearance}
            className="space-y-4 rounded-2xl border border-cream-dark bg-white p-5 shadow-2xs text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-serif text-lg font-bold text-ink">
                  Apparence &amp; Thème de la liste invité
                </h2>
                <p className="text-xs text-muted">
                  Thème actuel :{" "}
                  <strong className="text-ink">
                    {resolveListTheme(selectedThemePreset).label}
                  </strong>
                  {!hasEventPack &&
                    " • Inclus dans le Pack Fête (7,90 €) ou Pack Complet (9,90 €)."}
                </p>
              </div>

              {hasEventPack ? (
                <button
                  type="submit"
                  disabled={savingAppearance}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-forest px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingAppearance
                    ? "Enregistrement..."
                    : "Enregistrer l'apparence"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    openUpgradeModal(
                      "Publiez votre thème, bannière et mot d'accueil personnalisés avec le Pack Fête (7,90 €).",
                      "event_pack",
                      "event_paywall"
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-sm bg-terracotta px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
                >
                  <Crown className="h-3.5 w-3.5" />
                  Débloquer Pack Fête (7,90 €)
                </button>
              )}
            </div>

            <ListThemeBanner
              compact
              title={list.title}
              occasion={list.occasion}
              eventDateLabel={formatEventDateFr(list.eventDate) || undefined}
              themePreset={selectedThemePreset}
              welcomeMessage={welcomeMessageInput}
              coverImageUrl={coverImageInput}
              previewLabel={
                hasEventPack
                  ? "Aperçu en direct • Vue Invité"
                  : "Prévisualisation (Pack Fête requis pour publier)"
              }
            />

            <div className="grid gap-2 sm:grid-cols-5">
              {LIST_THEMES.map((theme) => {
                const active = selectedThemePreset === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    disabled={savingAppearance}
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

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label
                    htmlFor={`welcome-msg-${list.id}`}
                    className="text-[11px] font-semibold uppercase tracking-wider text-muted"
                  >
                    Mot d&apos;accueil aux proches
                  </label>
                  <span className="text-[10px] text-muted">
                    {welcomeMessageInput.length}/400
                  </span>
                </div>
                <textarea
                  id={`welcome-msg-${list.id}`}
                  rows={3}
                  maxLength={400}
                  disabled={savingAppearance}
                  value={welcomeMessageInput}
                  onChange={(e) => setDraftWelcomeMessage(e.target.value)}
                  placeholder="Ex : Merci à tous de célébrer cet anniversaire avec nous !"
                  className="w-full rounded-md border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest"
                />
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Bannière de couverture (galerie ou URL https://)
                </span>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={savingAppearance}
                    onClick={() => setDraftCoverImageUrl("")}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-[11px] font-semibold",
                      coverImageInput.trim() === ""
                        ? "border-forest bg-forest-soft text-forest-ink"
                        : "border-cream-dark bg-white text-muted hover:text-ink"
                    )}
                  >
                    Aucune
                  </button>
                  {EDITORIAL_COVER_PRESETS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      disabled={savingAppearance}
                      onClick={() => setDraftCoverImageUrl(preset.url)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-[11px] font-semibold",
                        coverImageInput.trim() === preset.url
                          ? "border-forest bg-forest-soft text-forest-ink"
                          : "border-cream-dark bg-white text-muted hover:text-ink"
                      )}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  disabled={savingAppearance}
                  value={coverImageInput}
                  onChange={(e) => setDraftCoverImageUrl(e.target.value)}
                  placeholder="https://... ou /images/telescope.svg"
                  aria-label="URL de la bannière de couverture"
                  className="w-full rounded-md border border-cream-dark bg-white px-3 py-1.5 text-xs outline-none focus:border-forest"
                />
              </div>
            </div>
          </form>
        </section>
      )}

      {/* ONGLET 3 : PARTICIPATIONS, RSVP & FÊTE */}
      {activeTab === "activity" && (
        <section className="min-w-0 max-w-full space-y-6">
          {/* Participations directes & actions rapides */}
          <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-cream-dark bg-white p-5 text-xs shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-dark pb-3">
              <div>
                <h2 className="font-serif text-lg font-bold text-ink">
                  Participations &amp; messages privés (
                  {activeParticipations.length})
                </h2>
                <p className="text-[11px] text-muted">
                  Confirme la réception sur ton compte ou libère un cadeau si
                  besoin.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-cream-dark bg-cream/60 px-2.5 py-1 font-semibold text-ink">
                  Promis :{" "}
                  <strong className="tabular-nums">
                    {formatEuro(totalPromisedEuros)}
                  </strong>
                </span>
                <span className="rounded-full bg-forest-soft px-2.5 py-1 font-bold text-forest-ink">
                  Reçu (banque) :{" "}
                  <strong className="tabular-nums">
                    {formatEuro(totalConfirmedBankEuros)}
                  </strong>
                </span>
              </div>
            </div>

            {activeParticipations.length === 0 ? (
              <p className="pt-4 text-muted">
                Aucune participation directe enregistrée pour le moment.
              </p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {activeParticipations.map((part) => {
                  const targetGift = list.gifts.find(
                    (g) => g.id === part.giftId
                  );
                  const isConfirmed =
                    part.status === "confirmed_by_parent" ||
                    part.status === "purchased";
                  const busy = isKeyBusy(part.giftId);

                  return (
                    <div
                      key={part.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-cream-dark bg-cream/35 p-3.5"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-ink">
                            {part.guestName}
                          </span>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-bold",
                              isConfirmed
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
                        <p className="text-[11px] text-muted">
                          {targetGift?.title || "Cadeau"} • Réf.{" "}
                          <span className="font-mono font-semibold text-ink">
                            {part.paymentReference}
                          </span>{" "}
                          • {part.createdAtLabel}
                        </p>
                        {part.guestMessage && (
                          <p className="rounded-lg bg-white px-2.5 py-1.5 text-ink">
                            « {part.guestMessage} »
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!isConfirmed && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleUpdateParticipationStatus(
                                part,
                                "confirmed_by_parent"
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-md bg-forest px-2.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-95 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Marquer reçu
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleUpdateParticipationStatus(
                              part,
                              "cancelled"
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-cream-dark bg-white px-2.5 py-1.5 text-[11px] font-semibold text-muted hover:border-terracotta/40 hover:text-terracotta disabled:opacity-50"
                        >
                          Annuler
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {list.reservations.length > 0 && (
              <div className="mt-5 border-t border-cream-dark pt-4">
                <p className="mb-2.5 inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-ink">
                  <MessageSquare className="h-3.5 w-3.5 text-forest" />
                  Réservations anti-doublon ({list.reservations.length})
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {list.reservations.map((res: SupabaseReservationItem) => {
                    const targetGift = list.gifts.find(
                      (g) => g.id === res.giftId
                    );
                    return (
                      <div
                        key={res.id}
                        className="rounded-lg border border-cream-dark bg-cream/35 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-ink">
                            {res.guestName}
                          </span>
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
                          {targetGift?.title || "Cadeau"} • {res.createdAtLabel}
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
              </div>
            )}
          </div>

          {/* Studio Pack Fête (Invitation QR, RSVP, Remerciements IA) */}
          <EventPackStudio
            list={list}
            isDemo={isDemo}
            onDemoChange={setList}
            onRefresh={refreshList}
            onNotice={setNotice}
            onOpenUpgradePass={openUpgradeModal}
          />
        </section>
      )}

      {/* Tiroir détail cadeau */}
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

      {/* Modale comparaison des 3 Pass */}
      <UpgradePassModal
        open={upgradeModalOpen}
        listId={list.id}
        listTitle={list.title}
        currentTier={list.premiumTier}
        initialTier={upgradePreferredTier}
        reasonMessage={upgradeReason}
        isDemo={isDemo}
        onClose={() => setUpgradeModalOpen(false)}
        onSyncSuccess={async (tier) => {
          trackPassActivatedOnce(tier);
          const tierLabel =
            tier === "radar_pack"
              ? "Radar Prix"
              : tier === "event_pack"
                ? "Pack Fête"
                : "Pack Complet";
          await refreshList();
          setNotice(
            `${tierLabel} activé ✓ Tes nouvelles options sont prêtes.`
          );
        }}
        onDemoUnlock={(tier) => {
          if (isDemo) {
            setList({
              ...list,
              premiumTier: tier,
              isPremium: true,
              premiumUnlockedAt: new Date().toISOString(),
            });
            setNotice(`Pass ${tier} débloqué (mode démonstration) ✓`);
          }
        }}
      />
    </div>
  );
}
