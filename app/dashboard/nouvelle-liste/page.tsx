"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { GiftCard } from "@/components/GiftCard";
import {
  normalizeGiftKey,
  useGiftSelection,
  type DraftSelectedGift,
} from "@/components/GiftSelectionProvider";
import { ListThemeBanner } from "@/components/ListThemeBanner";
import { PasswordCriteriaChecklist } from "@/components/PasswordCriteriaChecklist";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import { trackEvent } from "@/lib/analytics";
import {
  evaluatePasswordStrength,
  translateAuthError,
} from "@/lib/auth-helpers";
import {
  EDITORIAL_COVER_PRESETS,
  LIST_THEMES,
  type ListThemePreset,
} from "@/lib/list-themes";
import {
  EDITORIAL_IMAGES,
  LIST_OCCASIONS,
  PASSION_TAGS,
  QUICK_PERSONALITY_PRESETS,
  type ChildGender,
  type ChildProfile,
  type GiftSuggestion,
} from "@/lib/mock-data";
import {
  formatIban,
  isValidBic,
  isValidIban,
  PREMIUM_PASSES,
  type PaidPremiumTier,
  type PremiumTier,
} from "@/lib/payment-direct";
import {
  fetchCurrentParentProfile,
  getSupabaseClient,
  isSupabaseConfigured,
  removeLocalPublishedList,
  savePublishedList,
  startPremiumTierCheckout,
  type ParentProfile,
  type PublishedListPayload,
} from "@/lib/supabase";
import { cn, formatEuro, slugifyFrench, toSafeHttpsUrl, toSafeImageSrc } from "@/lib/utils";

const GENDERS: ChildGender[] = ["Garçon", "Fille", "Neutre"];

function defaultFutureDateIso(): string {
  const date = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return date.toISOString().slice(0, 10);
}

function convertDraftToGiftSuggestion(
  draft: DraftSelectedGift,
  idx: number
): GiftSuggestion {
  const safePrice =
    typeof draft.price === "number" &&
    Number.isFinite(draft.price) &&
    draft.price >= 1 &&
    draft.price <= 5000
      ? Math.round(draft.price * 100) / 100
      : 25;
  const safeExternalUrl = toSafeHttpsUrl(draft.externalUrl) ?? undefined;
  const safeImageUrl =
    toSafeImageSrc(draft.imageUrl) ?? EDITORIAL_IMAGES.heroGiftBox;

  return {
    id: `guide-draft-${idx}-${draft.id.slice(0, 48)}`,
    title: draft.title.slice(0, 140),
    category: draft.category?.trim() || "Sélection guide",
    passions: [],
    price: safePrice,
    originalPrice: safePrice,
    merchant: draft.merchant?.trim() || "Sélection Jolylist",
    externalUrl: safeExternalUrl,
    ean: draft.ean ?? null,
    aiScore: 95,
    isTopPick: true,
    imageUrl: safeImageUrl,
    whyIdeal:
      draft.whyIdeal?.trim() ||
      "Idée importée depuis un guide éditorial Jolylist (prix indicatif).",
    stockStatus: safeExternalUrl
      ? "Lien marchand • Depuis le guide"
      : "Prix indicatif • Depuis le guide",
    priceVerified: false,
  };
}

export default function NouvelleListePage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [profile, setProfile] = useState<ChildProfile>({
    childName: "Léo",
    age: 7,
    gender: "Garçon",
    occasion: "Anniversaire",
    passions: ["Espace", "Dinosaures"],
    description: "",
  });

  const [isGenerating, setIsGenerating] = useState(false);
  const [suggestions, setSuggestions] = useState<GiftSuggestion[]>([]);
  const [aiEngineLabel, setAiEngineLabel] = useState<string | null>(null);
  const [aiReasoningSummary, setAiReasoningSummary] = useState<string | null>(
    null
  );
  const [aiError, setAiError] = useState<string | null>(null);
  const [selectedGifts, setSelectedGifts] = useState<GiftSuggestion[]>([]);
  const [prefillNotice, setPrefillNotice] = useState<string | null>(null);
  const [draftBannerDismissed, setDraftBannerDismissed] = useState(false);
  const {
    items: draftSelectionItems,
    hydrated: draftHydrated,
    clearSelection: clearDraftSelection,
  } = useGiftSelection();

  // Modale compacte d'ajout manuel ou par URL à l'étape 2
  const [showUrlModal, setShowUrlModal] = useState(false);
  const [externalUrlInput, setExternalUrlInput] = useState("");
  const [isExtractingUrl, setIsExtractingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [urlImageNotice, setUrlImageNotice] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState<{
    title: string;
    merchant: string;
    price: string;
    category: string;
    imageUrl: string;
    externalUrl: string;
  } | null>(null);

  // État compte Parent & publication (étape 3)
  const [signedInProfile, setSignedInProfile] = useState<ParentProfile | null>(
    null
  );
  const [publishAuthMode, setPublishAuthMode] = useState<"signup" | "signin">(
    "signup"
  );
  const [parentEmail, setParentEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authConfirmPassword, setAuthConfirmPassword] = useState("");
  const [authPasswordTouched, setAuthPasswordTouched] = useState(false);
  const [authConfirmTouched, setAuthConfirmTouched] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [pendingEmailConfirm, setPendingEmailConfirm] = useState(false);
  const [pendingSavedInSupabase, setPendingSavedInSupabase] = useState(false);
  const [eventDate, setEventDate] = useState("");
  const [street, setStreet] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [city, setCity] = useState("");
  const [shareShippingOnReserve, setShareShippingOnReserve] = useState(true);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  // Paiement direct (participation partielle 0 % de frais)
  const [partialFundingEnabled, setPartialFundingEnabled] = useState(false);
  const [paymentBeneficiary, setPaymentBeneficiary] = useState("");
  const [paymentIban, setPaymentIban] = useState("");
  const [paymentBic, setPaymentBic] = useState("");
  const [paymentTwintPhone, setPaymentTwintPhone] = useState("");
  const [paymentWeroContact, setPaymentWeroContact] = useState("");
  const [externalPotUrl, setExternalPotUrl] = useState("");
  const [externalPotLabel, setExternalPotLabel] = useState("");

  // Formule & personnalisation visuelle (Pack Fête / Pack Complet uniquement)
  const [selectedTierAtPublish, setSelectedTierAtPublish] =
    useState<PremiumTier>("free");
  const [customizationOpen, setCustomizationOpen] = useState(true);
  const [themePreset, setThemePreset] = useState<ListThemePreset>("classic");
  const [welcomeMessage, setWelcomeMessage] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [waivedWithdrawal, setWaivedWithdrawal] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchCurrentParentProfile().then((loaded) => {
      if (!active) return;
      setEventDate((prev) => prev || defaultFutureDateIso());
      if (!loaded) return;
      setSignedInProfile(loaded);
      setParentEmail((prev) => prev || loaded.email);
      setStreet((prev) => prev || loaded.street);
      setPostalCode((prev) => prev || loaded.postalCode);
      setCity((prev) => prev || loaded.city);
    });
    return () => {
      active = false;
    };
  }, []);

  const isPaidPassSelected = selectedTierAtPublish !== "free";
  const hasThemePreviewAccess =
    selectedTierAtPublish === "event_pack" ||
    selectedTierAtPublish === "full_pack";

  const scrollToPageTop = useCallback(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const resetWizard = useCallback(() => {
    setStep(1);
    setPublishedSlug(null);
    setPendingEmailConfirm(false);
    setPendingSavedInSupabase(false);
    setAuthPasswordTouched(false);
    setAuthConfirmTouched(false);
    setCopiedShareLink(false);
    setSuggestions([]);
    setSelectedGifts([]);
    seenSuggestionTitlesRef.current.clear();
    setAiEngineLabel(null);
    setAiReasoningSummary(null);
    setAiError(null);
    setPublishError(null);
    setShowUrlModal(false);
    setUrlDraft(null);
    setExternalUrlInput("");
    setUrlError(null);
    setUrlImageNotice(null);
    setSelectedTierAtPublish("free");
    setWaivedWithdrawal(false);
    setThemePreset("classic");
    setWelcomeMessage("");
    setCoverImageUrl("");
    setPartialFundingEnabled(false);
    setEventDate(defaultFutureDateIso());
    scrollToPageTop();
  }, [scrollToPageTop]);

  const hasPublishedRef = useRef(false);
  const seenSuggestionTitlesRef = useRef<Set<string>>(new Set());
  const prefillAppliedRef = useRef(false);
  const draftAutoImportedRef = useRef(false);

  const importDraftSelectionIntoWizard = useCallback(
    (drafts: DraftSelectedGift[]) => {
      if (drafts.length === 0) return;

      const firstWithOccasion = drafts.find((d) => Boolean(d.occasion));
      const firstWithAge = drafts.find((d) => typeof d.age === "number");

      setProfile((prev) => ({
        ...prev,
        ...(firstWithOccasion?.occasion
          ? { occasion: firstWithOccasion.occasion }
          : {}),
        ...(typeof firstWithAge?.age === "number"
          ? { age: firstWithAge.age }
          : {}),
      }));

      setSelectedGifts((prev) => {
        const existingTitles = new Set(
          prev.map((g) => normalizeGiftKey(g.title)).filter(Boolean)
        );
        const additions: GiftSuggestion[] = [];
        for (let i = 0; i < drafts.length; i += 1) {
          const converted = convertDraftToGiftSuggestion(drafts[i], i);
          const normTitle = normalizeGiftKey(converted.title);
          if (normTitle && existingTitles.has(normTitle)) continue;
          if (normTitle) existingTitles.add(normTitle);
          additions.push(converted);
        }
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });

      setPrefillNotice(
        `${drafts.length} ${drafts.length > 1 ? "cadeaux importés" : "cadeau importé"} depuis ta sélection des guides. Tu peux compléter ta liste ou passer directement à la publication.`
      );
      setDraftBannerDismissed(true);
    },
    []
  );

  useEffect(() => {
    if (
      !draftHydrated ||
      draftAutoImportedRef.current ||
      draftSelectionItems.length === 0 ||
      typeof window === "undefined"
    ) {
      return;
    }
    const qs = new URLSearchParams(window.location.search);
    if (qs.get("fromDraftSelection") !== "1") return;
    draftAutoImportedRef.current = true;
    queueMicrotask(() => {
      importDraftSelectionIntoWizard(draftSelectionItems);
    });
  }, [draftHydrated, draftSelectionItems, importDraftSelectionIntoWizard]);
  const [wizardQuota, setWizardQuota] = useState<{
    used: number;
    limit: number;
    remaining: number;
  } | null>(null);

  useEffect(() => {
    if (prefillAppliedRef.current || typeof window === "undefined") return;
    const qs = new URLSearchParams(window.location.search);
    const rawTitle = qs.get("prefillTitle")?.trim() ?? "";
    const rawAge = qs.get("prefillAge")?.trim() ?? "";
    const rawOccasion = qs.get("prefillOccasion")?.trim() ?? "";
    const rawPrice = qs.get("prefillPrice")?.trim() ?? "";
    const rawCategory = qs.get("prefillCategory")?.trim() ?? "";

    if (!rawTitle && !rawAge && !rawOccasion) return;
    prefillAppliedRef.current = true;

    const parsedAge = Number.parseInt(rawAge, 10);
    const safeAge =
      Number.isFinite(parsedAge) && parsedAge >= 0 && parsedAge <= 18
        ? parsedAge
        : undefined;
    const safeOccasion =
      rawOccasion === "Noël" ||
      rawOccasion === "Anniversaire" ||
      rawOccasion === "Naissance"
        ? rawOccasion
        : undefined;

    queueMicrotask(() => {
      setProfile((prev) => ({
        ...prev,
        ...(safeAge !== undefined ? { age: safeAge } : {}),
        ...(safeOccasion ? { occasion: safeOccasion } : {}),
        ...(rawTitle && !prev.description.trim()
          ? { description: rawTitle.slice(0, 200) }
          : {}),
      }));

      if (rawTitle) {
        const parsedPrice = Number.parseFloat(rawPrice.replace(",", "."));
        const safePrice =
          Number.isFinite(parsedPrice) && parsedPrice >= 1 && parsedPrice <= 5000
            ? Math.round(parsedPrice * 100) / 100
            : 25;
        const cleanTitle = rawTitle.slice(0, 140);
        const cleanCategory = rawCategory.slice(0, 60) || "Sélection guide";

        setSelectedGifts((prev) => {
          if (prev.some((g) => g.title.toLowerCase() === cleanTitle.toLowerCase())) {
            return prev;
          }
          return [
            ...prev,
            {
              id: `seo-prefill-${Date.now()}`,
              title: cleanTitle,
              category: cleanCategory,
              passions: [],
              price: safePrice,
              originalPrice: safePrice,
              merchant: "Sélection Jolylist",
              aiScore: 95,
              isTopPick: true,
              imageUrl: EDITORIAL_IMAGES.heroGiftBox,
              whyIdeal:
                "Idée ajoutée depuis le guide éditorial Jolylist (prix indicatif).",
              stockStatus: "Prix indicatif • Depuis le guide",
              priceVerified: false,
            },
          ];
        });
        setPrefillNotice(
          `« ${cleanTitle} » a été pré-ajouté à ta liste. Tu peux générer d'autres idées ou passer directement à la sélection.`
        );
      }
    });
  }, []);
  useEffect(() => {
    hasPublishedRef.current = Boolean(publishedSlug);
  }, [publishedSlug]);

  useEffect(() => {
    const handleReset = () => resetWizard();
    window.addEventListener("cadeaubot:new-list-reset", handleReset);
    return () => {
      window.removeEventListener("cadeaubot:new-list-reset", handleReset);
      if (hasPublishedRef.current) {
        resetWizard();
      }
    };
  }, [resetWizard]);

  const goToStep = (nextStep: 1 | 2 | 3) => {
    setStep(nextStep);
    setPublishError(null);
    scrollToPageTop();
  };

  const togglePassion = (label: string) => {
    setProfile((prev) => {
      const exists = prev.passions.includes(label);
      return {
        ...prev,
        passions: exists
          ? prev.passions.filter((item) => item !== label)
          : [...prev.passions, label],
      };
    });
  };

  const applyPreset = (idx: number) => {
    const preset = QUICK_PERSONALITY_PRESETS[idx];
    if (!preset) return;
    setProfile({
      childName: preset.childName,
      age: preset.age,
      gender: preset.gender,
      occasion: preset.occasion,
      passions: preset.passions,
      description: preset.description,
    });
  };

  const handleGenerate = async (regenerateWithExclusions = false) => {
    setIsGenerating(true);
    setAiError(null);
    try {
      if (!regenerateWithExclusions) {
        seenSuggestionTitlesRef.current.clear();
      }
      const excludeTitles = Array.from(
        new Set([
          ...(regenerateWithExclusions
            ? [
                ...Array.from(seenSuggestionTitlesRef.current),
                ...suggestions.map((s) => s.title),
              ]
            : []),
          ...selectedGifts.map((g) => g.title),
        ])
      ).slice(0, 30);

      const requestHeaders: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (isSupabaseConfigured()) {
        try {
          const supabase = getSupabaseClient();
          if (supabase) {
            const {
              data: { session },
            } = await supabase.auth.getSession();
            if (session?.access_token) {
              requestHeaders.Authorization = `Bearer ${session.access_token}`;
            }
          }
        } catch {
          // Mode visiteur anonyme par défaut
        }
      }

      const res = await fetch("/api/mock-n8n", {
        method: "POST",
        headers: requestHeaders,
        body: JSON.stringify({
          ...profile,
          excludeTitles,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        code?: string;
        error?: string;
        engineLabel?: string;
        reasoningSummary?: string;
        suggestions?: GiftSuggestion[];
        wizardQuota?: {
          used: number;
          limit: number;
          remaining: number;
        };
      };
      if (data.wizardQuota) {
        setWizardQuota(data.wizardQuota);
      }
      if (
        res.status === 402 &&
        (data.code === "PASS_REQUIRED" ||
          data.code === "PREMIUM_RADAR_REQUIRED")
      ) {
        setAiError(
          data.error ||
          `Tu as déjà utilisé ta sélection gratuite : publie ta liste puis active ${PREMIUM_PASSES.radar_pack.name} (${formatEuro(PREMIUM_PASSES.radar_pack.priceEuros)}) ou ${PREMIUM_PASSES.full_pack.name} (${formatEuro(PREMIUM_PASSES.full_pack.priceEuros)}).`
        );
        return;
      }
      if (data.ok && Array.isArray(data.suggestions) && data.suggestions.length > 0) {
        const sorted = [...data.suggestions].sort(
          (a, b) => (b.aiScore ?? 0) - (a.aiScore ?? 0)
        );
        const existingTitles = new Set(
          [
            ...selectedGifts.map((g) => g.title),
            ...(regenerateWithExclusions
              ? suggestions.map((s) => s.title)
              : []),
          ]
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean)
        );
        const existingIds = new Set([
          ...selectedGifts.map((g) => g.id),
          ...(regenerateWithExclusions ? suggestions.map((s) => s.id) : []),
        ]);
        const batchTs = Date.now().toString(36);
        const dedupedFresh: GiftSuggestion[] = [];
        for (let idx = 0; idx < sorted.length && dedupedFresh.length < 5; idx += 1) {
          const item = sorted[idx];
          const normTitle = item.title.trim().toLowerCase();
          if (!normTitle) continue;
          if (regenerateWithExclusions && existingTitles.has(normTitle)) {
            continue;
          }
          existingTitles.add(normTitle);
          const uniqueId = existingIds.has(item.id)
            ? `${item.id}-${batchTs}-${idx}`
            : item.id;
          existingIds.add(uniqueId);
          dedupedFresh.push(
            uniqueId === item.id ? item : { ...item, id: uniqueId }
          );
        }

        if (regenerateWithExclusions && dedupedFresh.length === 0) {
          setAiError(
            "Ces idées sont déjà affichées. Ajoute un mot-clé ou change une passion pour obtenir 5 nouvelles pistes !"
          );
          return;
        }

        for (const s of dedupedFresh) {
          if (s.title) seenSuggestionTitlesRef.current.add(s.title);
        }
        if (regenerateWithExclusions) {
          setSuggestions((prev) => [...prev, ...dedupedFresh]);
        } else {
          setSuggestions(dedupedFresh);
        }
        setAiEngineLabel(data.engineLabel ?? "Mon AI Personal Shopper");
        setAiReasoningSummary(data.reasoningSummary ?? null);
        trackEvent("ideas_generated", {
          occasion: profile.occasion,
          context: "wizard",
        });
        goToStep(2);
      } else {
        setAiError(
          data.error || "Impossible de générer des idées pour le moment."
        );
      }
    } catch {
      setAiError("Oups, la connexion a été interrompue. Réessaie ou ajoute tes cadeaux manuellement.");
    } finally {
      setIsGenerating(false);
    }
  };

  const openAddGiftModal = (prefillTitle?: string) => {
    setUrlError(null);
    setUrlImageNotice(null);
    setExternalUrlInput("");
    setUrlDraft({
      title: prefillTitle?.trim() || "",
      merchant: "",
      price: "35",
      category: "",
      imageUrl: "",
      externalUrl: "",
    });
    setShowUrlModal(true);
  };

  const goToManualSelection = (openModal = false) => {
    setAiError(null);
    goToStep(2);
    if (openModal) {
      openAddGiftModal(profile.description.trim() || undefined);
    }
  };

  useEffect(() => {
    if (!showUrlModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setShowUrlModal(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showUrlModal]);

  const toggleGiftInList = (gift: GiftSuggestion) => {
    const alreadyAdded = selectedGifts.some((item) => item.id === gift.id);
    setSelectedGifts((prev) => {
      const exists = prev.some((item) => item.id === gift.id);
      return exists
        ? prev.filter((item) => item.id !== gift.id)
        : [...prev, gift];
    });
    if (!alreadyAdded) {
      trackEvent("gift_added", { method: "suggestion" });
    }
  };

  const handleAnalyzeExternalUrl = async () => {
    setUrlError(null);
    setUrlImageNotice(null);
    const trimmedUrl = externalUrlInput.trim();
    if (!trimmedUrl) {
      setUrlError(
        "Colle le lien d'un article ou saisis directement ton cadeau ci-dessous."
      );
      return;
    }

    setIsExtractingUrl(true);
    try {
      const res = await fetch("/api/extract-gift-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmedUrl }),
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
        setUrlError(
          data.error ??
            "Lecture automatique impossible sur ce site : tu peux compléter la fiche à la main ci-dessous."
        );
        setUrlDraft((prev) => ({
          title: prev?.title ?? "",
          merchant: prev?.merchant ?? "",
          price: prev?.price ?? "35",
          category: prev?.category ?? "",
          imageUrl: prev?.imageUrl ?? "",
          externalUrl: trimmedUrl,
        }));
        return;
      }

      if (data.imageBlockedByMerchant) {
        setUrlImageNotice(
          `Ce site (${data.gift.merchant}) bloque la récupération automatique de la photo. Fais un clic droit sur l'image ➔ « Copier l'adresse de l'image » puis colle-la ci-dessous.`
        );
      }

      setUrlDraft((prev) => ({
        title: data.gift!.title,
        merchant: data.gift!.merchant,
        price: String(data.gift!.price),
        category: prev?.category ?? "",
        imageUrl: data.gift!.imageUrl,
        externalUrl: data.gift!.externalUrl,
      }));
    } catch {
      setUrlError(
        "Connexion interrompue pendant l'analyse : complète la fiche à la main ci-dessous."
      );
      setUrlDraft((prev) => ({
        title: prev?.title ?? "",
        merchant: prev?.merchant ?? "",
        price: prev?.price ?? "35",
        category: prev?.category ?? "",
        imageUrl: prev?.imageUrl ?? "",
        externalUrl: trimmedUrl,
      }));
    } finally {
      setIsExtractingUrl(false);
    }
  };

  const handleConfirmAddUrlGift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlDraft || !urlDraft.title.trim()) return;
    const basePrice = Math.max(
      1,
      Math.round((Number(urlDraft.price) || 35) * 100) / 100
    );
    const rawExternalUrl =
      urlDraft.externalUrl.trim() || externalUrlInput.trim() || undefined;
    const cleanExternalUrl = rawExternalUrl
      ? toSafeHttpsUrl(rawExternalUrl) ?? undefined
      : undefined;
    const cleanImageUrl =
      toSafeImageSrc(urlDraft.imageUrl) ?? EDITORIAL_IMAGES.heroGiftBox;
    const cleanCategory = urlDraft.category.trim() || "Ajout manuel";

    const customGift: GiftSuggestion = {
      id: `url-${Date.now()}`,
      title: urlDraft.title.trim(),
      category: cleanCategory,
      passions: [],
      price: basePrice,
      originalPrice: basePrice,
      merchant: urlDraft.merchant.trim() || "Boutique au choix",
      aiScore: 100,
      isTopPick: false,
      imageUrl: cleanImageUrl,
      whyIdeal: cleanExternalUrl
        ? "Cadeau ajouté par les parents."
        : "Cadeau ajouté manuellement par les parents.",
      stockStatus: cleanExternalUrl
        ? "Lien externe • Comparateur disponible"
        : "Ajout manuel • Prêt à réserver",
      ...(cleanExternalUrl ? { externalUrl: cleanExternalUrl } : {}),
    };

    setSelectedGifts((prev) => [...prev, customGift]);
    trackEvent("gift_added", {
      method: cleanExternalUrl ? "url" : "manual",
    });
    setUrlDraft(null);
    setExternalUrlInput("");
    setUrlError(null);
    setUrlImageNotice(null);
    setShowUrlModal(false);
  };

  const handlePublishList = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishError(null);
    setPendingEmailConfirm(false);
    setPendingSavedInSupabase(false);

    if (selectedGifts.length === 0) {
      setPublishError(
        "Ajoute au moins un cadeau avant de publier ta liste."
      );
      return;
    }

    if (partialFundingEnabled) {
      const cleanIban = paymentIban.trim();
      const cleanBic = paymentBic.trim();
      const cleanPot = externalPotUrl.trim();
      if (cleanIban && !isValidIban(cleanIban)) {
        setPublishError(
          "L'IBAN saisi n'est pas valide. Vérifie les caractères ou laisse le champ vide."
        );
        return;
      }
      if (cleanBic && !isValidBic(cleanBic)) {
        setPublishError(
          "Le code BIC saisi doit contenir 8 ou 11 caractères."
        );
        return;
      }
      if (cleanPot && !cleanPot.startsWith("https://")) {
        setPublishError(
          "Le lien de cagnotte externe doit commencer par https://"
        );
        return;
      }
      if (
        !cleanIban &&
        !paymentTwintPhone.trim() &&
        !paymentWeroContact.trim() &&
        !cleanPot
      ) {
        setPublishError(
          "Indique au moins un moyen de réception (IBAN, TWINT, Wero ou cagnotte) ou désactive les cadeaux à plusieurs."
        );
        return;
      }
    }

    if (isPaidPassSelected && !waivedWithdrawal) {
      setPublishError(
        "Accepte l'activation immédiate du Pass (Art. L221-28 13°) ou choisis la formule gratuite."
      );
      return;
    }

    setIsPublishing(true);
    try {
      const client = getSupabaseClient();
      let isAuthed = Boolean(signedInProfile);

      if (!isAuthed && client && isSupabaseConfigured()) {
        if (publishAuthMode === "signup") {
          if (!evaluatePasswordStrength(authPassword).isValid) {
            setAuthPasswordTouched(true);
            setPublishError(
              "Le mot de passe doit contenir au moins 10 caractères (avec majuscule, minuscule et chiffre)."
            );
            return;
          }
          if (authPassword !== authConfirmPassword) {
            setAuthConfirmTouched(true);
            setPublishError("Les deux mots de passe ne correspondent pas.");
            return;
          }
          const { data, error } = await client.auth.signUp({
            email: parentEmail.trim(),
            password: authPassword,
            options: {
              emailRedirectTo: `${window.location.origin}/dashboard`,
            },
          });
          if (error) {
            setPublishError(translateAuthError(error.message));
            return;
          }
          if (data.session) {
            isAuthed = true;
          } else {
            const pendingSlug = `${slugifyFrench(profile.childName || "enfant") || "liste"}-${profile.age}ans-${Date.now().toString().slice(-4)}`;
            const safeChild = profile.childName || "votre enfant";
            const pendingTitle =
              profile.occasion === "Autre"
                ? `Liste de ${safeChild} (${profile.age} ans)`
                : `${profile.occasion} de ${safeChild} (${profile.age} ans)`;
            const pendingPayload: PublishedListPayload = {
              id: pendingSlug,
              slug: pendingSlug,
              title: pendingTitle,
              childName: safeChild,
              childAge: profile.age,
              childGender: profile.gender,
              passions: profile.passions,
              aiDescription: profile.description,
              occasion: profile.occasion,
              eventDate,
              parentEmail: parentEmail.trim(),
              shippingAddress: {
                fullName: `Famille de ${safeChild}`,
                street,
                postalCode,
                city,
                country: "France",
              },
              partialFundingEnabled,
              paymentBeneficiary: paymentBeneficiary.trim() || null,
              paymentIban: paymentIban.trim() || null,
              paymentBic: paymentBic.trim() || null,
              paymentTwintPhone: paymentTwintPhone.trim() || null,
              paymentWeroContact: paymentWeroContact.trim() || null,
              externalPotUrl: externalPotUrl.trim() || null,
              externalPotLabel: externalPotLabel.trim() || null,
              shareShippingOnReserve,
              gifts: selectedGifts,
              createdAt: new Date().toISOString(),
            };

            let savedOnServerSlug: string | null = null;
            if (data.user?.id) {
              try {
                const pendingRes = await fetch("/api/parent/save-pending-list", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    userId: data.user.id,
                    email: parentEmail.trim(),
                    list: pendingPayload,
                  }),
                });
                const pendingJson = (await pendingRes.json()) as {
                  ok?: boolean;
                  slug?: string;
                };
                if (pendingRes.ok && pendingJson.ok && pendingJson.slug) {
                  savedOnServerSlug = pendingJson.slug;
                }
              } catch {
                // Repli automatique sur localStorage ci-dessous
              }
            }

            if (savedOnServerSlug) {
              removeLocalPublishedList(pendingSlug);
              const draftSavedCount = selectedGifts.filter((g) =>
                g.id.startsWith("guide-draft-")
              ).length;
              if (draftSavedCount > 0) {
                clearDraftSelection();
                trackEvent("guide_selection_saved", {
                  count: draftSavedCount,
                  mode: "new_list",
                });
              }
              trackEvent("list_published", {
                occasion: profile.occasion,
                partial_funding: partialFundingEnabled,
                tier: selectedTierAtPublish,
              });
              setPendingSavedInSupabase(true);
              setPendingEmailConfirm(true);
              setPublishedSlug(savedOnServerSlug);
              scrollToPageTop();
              return;
            }

            const pendingResult = await savePublishedList(pendingPayload);
            if (!pendingResult.error) {
              const draftSavedCount = selectedGifts.filter((g) =>
                g.id.startsWith("guide-draft-")
              ).length;
              if (draftSavedCount > 0) {
                clearDraftSelection();
                trackEvent("guide_selection_saved", {
                  count: draftSavedCount,
                  mode: "new_list",
                });
              }
              trackEvent("list_published", {
                occasion: profile.occasion,
                partial_funding: partialFundingEnabled,
                tier: selectedTierAtPublish,
              });
            }
            setPendingSavedInSupabase(false);
            setPendingEmailConfirm(true);
            setPublishedSlug(pendingSlug);
            scrollToPageTop();
            return;
          }
        } else {
          if (authPassword.length < 6) {
            setPublishError(
              "Saisis ton mot de passe (min. 6 caractères)."
            );
            return;
          }
          const { data, error } = await client.auth.signInWithPassword({
            email: parentEmail.trim(),
            password: authPassword,
          });
          if (error) {
            setPublishError(translateAuthError(error.message));
            return;
          }
          isAuthed = Boolean(data.session);
        }

        if (isAuthed) {
          const freshProfile = await fetchCurrentParentProfile();
          if (freshProfile) setSignedInProfile(freshProfile);
        }
      }

      const childSlug = slugifyFrench(profile.childName || "enfant");
      const slug = `${childSlug || "liste"}-${profile.age}ans-${Date.now().toString().slice(-4)}`;
      const safeName = profile.childName || "votre enfant";
      const listTitle =
        profile.occasion === "Autre"
          ? `Liste de ${safeName} (${profile.age} ans)`
          : `${profile.occasion} de ${safeName} (${profile.age} ans)`;

      const result = await savePublishedList({
        id: slug,
        slug,
        title: listTitle,
        childName: safeName,
        childAge: profile.age,
        childGender: profile.gender,
        passions: profile.passions,
        aiDescription: profile.description,
        occasion: profile.occasion,
        eventDate,
        parentEmail: parentEmail.trim(),
        shippingAddress: {
          fullName: signedInProfile?.fullName || `Famille de ${safeName}`,
          street,
          postalCode,
          city,
          country: "France",
        },
        partialFundingEnabled,
        paymentBeneficiary: paymentBeneficiary.trim() || null,
        paymentIban: paymentIban.trim() || null,
        paymentBic: paymentBic.trim() || null,
        paymentTwintPhone: paymentTwintPhone.trim() || null,
        paymentWeroContact: paymentWeroContact.trim() || null,
        externalPotUrl: externalPotUrl.trim() || null,
        externalPotLabel: externalPotLabel.trim() || null,
        shareShippingOnReserve,
        gifts: selectedGifts,
        createdAt: new Date().toISOString(),
      });

      if (result.error) {
        setPublishError(result.error);
      } else {
        const draftSavedCount = selectedGifts.filter((g) =>
          g.id.startsWith("guide-draft-")
        ).length;
        if (draftSavedCount > 0) {
          clearDraftSelection();
          trackEvent("guide_selection_saved", {
            count: draftSavedCount,
            mode: "new_list",
          });
        }
        trackEvent("list_published", {
          occasion: profile.occasion,
          partial_funding: partialFundingEnabled,
          tier: selectedTierAtPublish,
        });
      }

      if (
        selectedTierAtPublish !== "free" &&
        result.mode === "supabase" &&
        result.listId
      ) {
        const checkout = await startPremiumTierCheckout(
          result.listId,
          selectedTierAtPublish
        );
        if (checkout.ok && checkout.checkoutUrl) {
          trackEvent("pass_checkout_started", {
            tier: selectedTierAtPublish,
            context: "publish",
          });
          window.location.assign(checkout.checkoutUrl);
          return;
        }
        setPublishError(
          checkout.error ||
          "Ta liste est bien publiée, mais la page de paiement n'a pas pu s'ouvrir : tu peux activer ton Pass depuis « Mes listes »."
        );
      }

      setPublishedSlug(result.slug);
      scrollToPageTop();
    } finally {
      setIsPublishing(false);
    }
  };

  const totalSelected = selectedGifts.reduce((sum, item) => sum + item.price, 0);
  const customUrlGifts = selectedGifts.filter(
    (item) => !suggestions.some((s) => s.id === item.id)
  );
  const displayGridGifts = [...suggestions, ...customUrlGifts];

  const publicListUrl = publishedSlug
    ? typeof window !== "undefined"
      ? `${window.location.origin}/liste/${encodeURIComponent(publishedSlug)}`
      : `https://jolylist.com/liste/${encodeURIComponent(publishedSlug)}`
    : "";

  const handleCopyPublishedUrl = async () => {
    if (!publicListUrl) return;
    try {
      await navigator.clipboard.writeText(publicListUrl);
      trackEvent("list_shared", { channel: "copy_link" });
      setCopiedShareLink(true);
      window.setTimeout(() => setCopiedShareLink(false), 2500);
    } catch {
      // Presse-papiers indisponible
    }
  };

  const whatsappShareHref = publicListUrl
    ? `https://wa.me/?text=${encodeURIComponent(
      `Voici la liste de cadeaux pour ${profile.childName || "notre enfant"} (${profile.occasion}) : ${publicListUrl}`
    )}`
    : "#";

  const stepLabels = [
    { num: 1 as const, label: "1. Profil & Envies", unlocked: true },
    {
      num: 2 as const,
      label: "2. Sélection",
      unlocked:
        suggestions.length > 0 || selectedGifts.length > 0 || step >= 2,
    },
    {
      num: 3 as const,
      label: "3. Publication",
      unlocked: selectedGifts.length > 0,
    },
  ];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-8 sm:py-10">
      {/* Lien retour simple non-sticky */}
      <div>
        <Link
          href={signedInProfile ? "/dashboard" : "/"}
          className="inline-flex items-center gap-2 text-xs font-semibold text-muted transition-colors hover:text-forest sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>
            {signedInProfile ? "Retour à mes listes" : "Retour à l'accueil"}
          </span>
        </Link>
      </div>

      {draftHydrated &&
        !draftBannerDismissed &&
        !publishedSlug &&
        (() => {
          const existingNormTitles = new Set(
            selectedGifts.map((g) => normalizeGiftKey(g.title)).filter(Boolean)
          );
          const pendingDrafts = draftSelectionItems.filter(
            (d) => !existingNormTitles.has(normalizeGiftKey(d.title))
          );
          if (pendingDrafts.length === 0) return null;
          return (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-terracotta/30 bg-terracotta-soft/50 px-4 py-3 text-xs text-ink">
              <span className="inline-flex items-center gap-2 font-medium">
                <Sparkles className="h-4 w-4 shrink-0 text-terracotta" />
                Tu as {pendingDrafts.length}{" "}
                {pendingDrafts.length > 1
                  ? "cadeaux sélectionnés"
                  : "cadeau sélectionné"}{" "}
                dans les guides.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => importDraftSelectionIntoWizard(pendingDrafts)}
                  className="cursor-pointer rounded-full bg-forest px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-95"
                >
                  Importer ces {pendingDrafts.length}{" "}
                  {pendingDrafts.length > 1 ? "cadeaux" : "cadeau"}
                </button>
                <button
                  type="button"
                  onClick={() => setDraftBannerDismissed(true)}
                  className="cursor-pointer px-2 py-1 text-xs font-medium text-muted transition hover:text-ink"
                >
                  Ignorer
                </button>
              </div>
            </div>
          );
        })()}

      {prefillNotice && !publishedSlug && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-forest/25 bg-forest-soft/50 px-4 py-3 text-xs text-forest-ink">
          <span className="inline-flex items-center gap-2 font-medium">
            <Sparkles className="h-4 w-4 shrink-0 text-forest" />
            {prefillNotice}
          </span>
          <button
            type="button"
            onClick={() => goToStep(2)}
            className="font-bold underline hover:opacity-80"
          >
            Voir ma sélection →
          </button>
        </div>
      )}

      {/* ÉCRAN DE SUCCÈS POST-PUBLICATION */}
      {publishedSlug && pendingEmailConfirm ? (
        <section className="animate-fade-up mx-auto flex w-full max-w-2xl flex-col gap-5 rounded-2xl border border-cream-dark bg-white p-6 shadow-editorial sm:p-8">
          <div className="flex items-start gap-3 rounded-xl border border-forest/25 bg-forest-soft p-4 text-xs leading-relaxed text-forest-ink sm:text-sm">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-forest" />
            <div>
              <p className="font-bold">
                {pendingSavedInSupabase
                  ? "Compte créé et liste enregistrée !"
                  : "Compte créé et liste sauvegardée en brouillon !"}
              </p>
              <p className="mt-1">
                {pendingSavedInSupabase ? (
                  <>
                    Vérifie ta boîte mail (et tes spams) pour confirmer{" "}
                    <strong>{parentEmail}</strong> : clique sur le lien reçu
                    pour accéder directement à ta liste dans « Mes listes »,
                    prête à être partagée en 1 clic.
                  </>
                ) : (
                  <>
                    Vérifie ta boîte mail (et tes spams) pour confirmer{" "}
                    <strong>{parentEmail}</strong>, puis connecte-toi : ta
                    liste t&apos;attendra dans « Mes listes », prête à être
                    partagée en 1 clic.
                  </>
                )}
              </p>
            </div>
          </div>
          <Link
            href="/login"
            className="w-full rounded-sm bg-forest py-3 text-center text-sm font-semibold text-white hover:opacity-95"
          >
            Aller à la page de connexion →
          </Link>
        </section>
      ) : publishedSlug ? (
        <section className="animate-fade-up mx-auto flex w-full max-w-2xl flex-col gap-6 rounded-2xl border border-cream-dark bg-white p-6 shadow-editorial sm:p-8">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-forest-soft text-forest">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-terracotta">
                Liste en ligne • Prête à partager
              </span>
              <h1 className="mt-1 font-serif text-2xl font-bold text-ink sm:text-3xl">
                La liste de {profile.childName || "ton enfant"} est en ligne !
              </h1>
              <p className="mt-1 text-sm text-muted">
                {selectedGifts.length} cadeau{selectedGifts.length > 1 ? "x" : ""}{" "}
                ({formatEuro(totalSelected)}) • Catégorie : {profile.occasion}.
              </p>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-cream-dark bg-cream/60 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Lien à partager à tes proches
            </p>
            <p className="break-all rounded-lg border border-cream-dark bg-white px-3.5 py-2.5 font-mono text-xs font-semibold text-ink sm:text-sm">
              {publicListUrl}
            </p>
            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void handleCopyPublishedUrl()}
                className="inline-flex items-center justify-center gap-2 rounded-sm bg-forest px-5 py-3 text-sm font-semibold text-white transition hover:opacity-95"
              >
                {copiedShareLink ? (
                  <>
                    <Check className="h-4 w-4" />
                    Copié !
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copier le lien pour mes proches
                  </>
                )}
              </button>

              <a
                href={whatsappShareHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  trackEvent("list_shared", { channel: "whatsapp" })
                }
                className="inline-flex items-center justify-center gap-2 rounded-sm border border-forest/35 bg-forest-soft px-5 py-3 text-sm font-semibold text-forest-ink transition hover:bg-forest hover:text-white"
              >
                <MessageCircle className="h-4 w-4" />
                Partager sur WhatsApp
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6 border-t border-cream-dark pt-4 text-xs font-semibold">
            <Link
              href={`/liste/${publishedSlug}`}
              className="inline-flex items-center gap-1.5 text-terracotta hover:underline"
            >
              <span>Aperçu invité</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-forest hover:underline"
            >
              <span>Voir mes listes</span>
            </Link>
            <button
              type="button"
              onClick={resetWizard}
              className="inline-flex items-center gap-1.5 text-ink hover:text-forest hover:underline"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Créer une autre liste</span>
            </button>
          </div>
        </section>
      ) : (
        /* PARCOURS LINÉAIRE 3 ÉTAPES PLEINE PAGE */
        <section className="flex flex-col gap-6 rounded-2xl border border-cream-dark bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-cream-dark pb-4">
            <div>
              <span className="text-xs font-semibold uppercase tracking-widest text-terracotta">
                {signedInProfile
                  ? "Nouvelle liste"
                  : "Nouvelle liste • Sans créer de compte"}
              </span>
              <h1 className="mt-1 font-serif text-2xl font-bold text-ink sm:text-3xl">
                {step === 1
                  ? "Crée une liste sur mesure"
                  : step === 2
                    ? "Composer la sélection"
                    : `Finalise la liste de ${profile.childName || "ton enfant"}`}
              </h1>
            </div>

            <nav
              aria-label="Étapes de création"
              className="flex flex-wrap items-center gap-2"
            >
              {stepLabels.map((item) => (
                <button
                  key={item.num}
                  type="button"
                  disabled={!item.unlocked}
                  onClick={() => goToStep(item.num)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold transition-colors duration-state-change",
                    step === item.num
                      ? "border-forest bg-forest-soft text-forest-ink"
                      : "border-outline-variant bg-cream/70 text-ink hover:border-forest hover:bg-cream disabled:cursor-not-allowed disabled:opacity-40"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </div>

          {/* ÉTAPE 1 : PROFIL & ENVIES */}
          {step === 1 && (
            <div className="animate-fade-up flex flex-col gap-6">
              <div className="grid gap-5 md:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="childNameInput"
                    className="text-sm font-semibold text-ink"
                  >
                    Prénom de l&apos;enfant
                  </label>
                  <input
                    id="childNameInput"
                    type="text"
                    value={profile.childName}
                    onChange={(e) =>
                      setProfile((p) => ({ ...p, childName: e.target.value }))
                    }
                    placeholder="Ex : Léo, Maya, Sacha..."
                    className="w-full rounded-xl border border-cream-dark bg-cream/40 px-4 py-3 text-sm text-ink outline-none focus:border-forest"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <label className="text-sm font-semibold text-ink">
                    Âge de l&apos;enfant
                  </label>
                  <div className="flex items-center justify-between rounded-xl border border-cream-dark bg-cream/50 px-3 py-2">
                    <button
                      type="button"
                      onClick={() =>
                        setProfile((p) => ({
                          ...p,
                          age: Math.max(0, p.age - 1),
                        }))
                      }
                      aria-label="Diminuer l'âge"
                      className="h-9 w-9 rounded-lg border border-cream-dark bg-white font-bold text-ink hover:bg-cream"
                    >
                      -
                    </button>
                    <span className="font-serif text-xl font-bold tabular-nums text-ink">
                      {profile.age === 0
                        ? "0 an (Naissance)"
                        : `${profile.age} ${profile.age > 1 ? "ans" : "an"}`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setProfile((p) => ({
                          ...p,
                          age: Math.min(16, p.age + 1),
                        }))
                      }
                      aria-label="Augmenter l'âge"
                      className="h-9 w-9 rounded-lg border border-cream-dark bg-white font-bold text-ink hover:bg-cream"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-sm font-semibold text-ink">Profil</span>
                  <div className="grid grid-cols-3 gap-2.5">
                    {GENDERS.map((gender) => {
                      const active = profile.gender === gender;
                      return (
                        <button
                          key={gender}
                          type="button"
                          onClick={() => setProfile((p) => ({ ...p, gender }))}
                          className={cn(
                            "rounded-xl py-3 text-sm transition-all duration-state-change",
                            active
                              ? "border-2 border-forest bg-forest-soft font-semibold text-forest"
                              : "border border-cream-dark bg-white font-medium text-ink hover:border-forest/40"
                          )}
                        >
                          {gender}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="eventDateInput"
                    className="text-sm font-semibold text-ink"
                  >
                    Date de l&apos;événement
                  </label>
                  <input
                    id="eventDateInput"
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full rounded-xl border border-cream-dark bg-cream/40 px-4 py-3 text-sm text-ink outline-none focus:border-forest"
                  />
                </div>

                <div className="flex flex-col gap-2 md:col-span-2">
                  <span className="text-sm font-semibold text-ink">
                    Occasion
                  </span>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {LIST_OCCASIONS.map((occasion) => {
                      const active = profile.occasion === occasion;
                      return (
                        <button
                          key={occasion}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setProfile((p) => ({ ...p, occasion }))
                          }
                          className={cn(
                            "rounded-xl px-3 py-3 text-xs transition-all duration-state-change sm:text-sm",
                            active
                              ? "border-2 border-forest bg-forest-soft font-semibold text-forest"
                              : "border border-cream-dark bg-white font-medium text-ink hover:border-forest/40"
                          )}
                        >
                          {occasion}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Passions cliquables */}
              <div>
                <span className="mb-2.5 block text-sm font-semibold text-ink">
                  Passions et centres d&apos;intérêt
                </span>
                <div className="flex flex-wrap gap-2">
                  {PASSION_TAGS.map((tag) => {
                    const active = profile.passions.includes(tag.label);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => togglePassion(tag.label)}
                        className={cn(
                          "rounded-full px-4 py-2 text-sm transition-all duration-state-change",
                          active
                            ? "border-2 border-forest bg-forest-soft font-semibold text-forest"
                            : "border border-cream-dark bg-white text-ink hover:border-forest/50"
                        )}
                      >
                        {tag.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Raccourcis d'exemples rapides */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted">
                  Pré-remplir un exemple :
                </span>
                {QUICK_PERSONALITY_PRESETS.map((preset, idx) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyPreset(idx)}
                    className="rounded-full border border-terracotta/25 bg-cream px-3 py-1 text-xs font-semibold text-terracotta transition-colors hover:bg-terracotta-soft"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Champ libre */}
              <div>
                <label
                  htmlFor="free-desc"
                  className="mb-2 block text-sm font-semibold text-ink"
                >
                  Envies particulières ou thèmes (facultatif)
                </label>
                <input
                  id="free-desc"
                  type="text"
                  value={profile.description}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, description: e.target.value }))
                  }
                  placeholder="Ex : Pokémon, adore construire des fusées sans écran..."
                  className="w-full rounded-xl border border-cream-dark bg-cream/40 px-4 py-3 text-sm text-ink outline-none focus:border-forest"
                />
              </div>

              {aiError && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-terracotta/40 bg-terracotta-soft px-3.5 py-2.5 text-xs font-medium text-terracotta-ink">
                  <span>{aiError}</span>
                  <button
                    type="button"
                    onClick={() => goToManualSelection(true)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-sm bg-forest px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Ajouter mes cadeaux manuellement →</span>
                  </button>
                </div>
              )}

              {isGenerating && (
                <div className="rounded-xl border border-cream-dark bg-cream p-5">
                  <p className="text-xs font-semibold text-forest">
                    On cherche des idées sur mesure pour{" "}
                    {profile.childName || "ton enfant"}...
                  </p>
                  <div className="mt-3 grid gap-4 sm:grid-cols-3">
                    {[1, 2, 3].map((slot) => (
                      <div
                        key={slot}
                        className="relative h-28 overflow-hidden rounded-lg bg-white p-3"
                      >
                        <div className="h-14 rounded-md bg-cream-dark" />
                        <div className="mt-2 h-3 w-2/3 rounded-full bg-cream-dark" />
                        <div className="animate-shimmer absolute inset-0 bg-gradient-to-r from-transparent via-white/70 to-transparent" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => goToManualSelection(false)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm border border-outline-variant bg-white px-5 py-3 text-xs font-semibold text-ink transition-colors hover:border-forest hover:bg-cream sm:w-auto sm:text-sm"
                >
                  <Plus className="h-4 w-4 text-forest" />
                  <span>Ajouter mes idées manuellement →</span>
                </button>

                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => void handleGenerate(false)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-terracotta px-8 py-3.5 text-sm font-semibold text-white transition-opacity duration-state-change hover:opacity-95 disabled:opacity-60 sm:w-auto"
                >
                  {isGenerating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  <span>
                    {isGenerating
                      ? "Recherche d'idées en cours..."
                      : "Trouver des idées cadeaux →"}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* ÉTAPE 2 : COMPOSER LA SÉLECTION */}
          {step === 2 && (
            <div className="animate-fade-up flex flex-col gap-6">
              <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-forest/20 bg-forest-soft/35 p-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-forest px-2.5 py-0.5 text-[11px] font-semibold text-white">
                      <Sparkles className="h-3 w-3" />
                      {suggestions.length === 0
                        ? "Sélection manuelle"
                        : aiEngineLabel || "Sélection sur mesure"}
                    </span>
                    <span className="text-xs font-semibold text-ink">
                      {profile.childName || "Ton enfant"} •{" "}
                      {profile.age === 0 ? "Naissance" : `${profile.age} ans`} •{" "}
                      {profile.occasion}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-forest-ink">
                    {suggestions.length === 0
                      ? "Ajoute tes propres idées cadeaux à la main ou en collant un lien de boutique."
                      : aiReasoningSummary ||
                        `${displayGridGifts.length} idées prêtes à être ajoutées à la liste.`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openAddGiftModal()}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-forest px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-95"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Ajouter un cadeau</span>
                  </button>

                  <button
                    type="button"
                    disabled={
                      isGenerating ||
                      (wizardQuota !== null && wizardQuota.remaining <= 0)
                    }
                    onClick={() => void handleGenerate(suggestions.length > 0)}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-terracotta/40 bg-white px-3.5 py-1.5 text-xs font-semibold text-terracotta-ink transition-colors hover:border-terracotta hover:bg-terracotta-soft disabled:opacity-60"
                  >
                    {isGenerating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {wizardQuota && wizardQuota.remaining === 0
                      ? `${wizardQuota.limit}/${wizardQuota.limit} recherches IA utilisées`
                      : suggestions.length > 0
                        ? wizardQuota && wizardQuota.remaining > 0
                          ? `+ 5 nouvelles idées (${wizardQuota.remaining} restante${wizardQuota.remaining > 1 ? "s" : ""})`
                          : "+ 5 nouvelles idées"
                        : "Trouver des idées pour moi"}
                  </button>

                  <button
                    type="button"
                    onClick={() => goToStep(1)}
                    className="rounded-sm border border-outline-variant bg-white px-3.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-forest"
                  >
                    Modifier le profil
                  </button>
                </div>
              </div>

              {aiError && (
                <p className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-3.5 py-2.5 text-xs font-medium text-terracotta-ink">
                  {aiError}
                </p>
              )}

              {displayGridGifts.length === 0 ? (
                <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-cream-dark bg-cream/35 px-6 py-12 text-center">
                  <div className="max-w-md space-y-1.5">
                    <h3 className="font-serif text-xl font-bold text-ink">
                      Ajoute tes premiers cadeaux
                    </h3>
                    <p className="text-xs leading-relaxed text-muted">
                      Indique le nom, le prix et la boutique de ton choix — ou
                      colle simplement le lien du produit.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => openAddGiftModal()}
                      className="inline-flex items-center gap-1.5 rounded-sm bg-forest px-5 py-2.5 text-xs font-semibold text-white hover:opacity-95"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Ajouter un cadeau manuellement</span>
                    </button>
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() => void handleGenerate(false)}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-terracotta/40 bg-white px-4 py-2.5 text-xs font-semibold text-terracotta-ink hover:bg-terracotta-soft disabled:opacity-60"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Relancer les idées</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {displayGridGifts.map((gift) => (
                    <GiftCard
                      key={gift.id}
                      gift={gift}
                      isAdded={selectedGifts.some((item) => item.id === gift.id)}
                      onToggleAdd={toggleGiftInList}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ÉTAPE 3 : FINALISER & PUBLIER (PLEINE PAGE) */}
          {step === 3 && (
            <form
              onSubmit={handlePublishList}
              className="animate-fade-up flex flex-col gap-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => goToStep(2)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-forest hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Modifier ma sélection ({selectedGifts.length} cadeau
                  {selectedGifts.length > 1 ? "x" : ""})
                </button>
                <span className="rounded-full bg-forest-soft px-3 py-1 text-xs font-bold tabular-nums text-forest-ink">
                  Total : {formatEuro(totalSelected)}
                </span>
              </div>

              {/* Compte Parent */}
              {signedInProfile ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-forest/25 bg-forest-soft/60 px-4 py-3 text-xs text-forest-ink">
                  <span>
                    Liste enregistrée sur ton compte{" "}
                    <strong>{signedInProfile.email}</strong>
                  </span>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-forest" />
                </div>
              ) : isSupabaseConfigured() ? (
                <div className="flex flex-col gap-3 rounded-xl border border-cream-dark bg-cream/40 p-4">
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-white p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPublishAuthMode("signup");
                        setPublishError(null);
                        setAuthPasswordTouched(false);
                        setAuthConfirmTouched(false);
                      }}
                      className={cn(
                        "rounded-sm py-2 text-xs font-semibold transition-colors",
                        publishAuthMode === "signup"
                          ? "bg-forest text-white"
                          : "text-muted hover:text-ink"
                      )}
                    >
                      Créer mon compte parent
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPublishAuthMode("signin");
                        setPublishError(null);
                        setAuthPasswordTouched(false);
                        setAuthConfirmTouched(false);
                      }}
                      className={cn(
                        "rounded-sm py-2 text-xs font-semibold transition-colors",
                        publishAuthMode === "signin"
                          ? "bg-forest text-white"
                          : "text-muted hover:text-ink"
                      )}
                    >
                      J&apos;ai déjà un compte
                    </button>
                  </div>

                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={parentEmail}
                    onChange={(e) => setParentEmail(e.target.value)}
                    placeholder="Ton e-mail (ex : prenom@email.com)"
                    aria-label="Ton e-mail"
                    className="w-full rounded-xl border border-cream-dark bg-white px-3.5 py-2.5 text-sm outline-none focus:border-forest"
                  />

                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="password"
                      required
                      autoComplete={
                        publishAuthMode === "signup"
                          ? "new-password"
                          : "current-password"
                      }
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      onBlur={() => {
                        if (publishAuthMode === "signup") {
                          setAuthPasswordTouched(true);
                        }
                      }}
                      placeholder={
                        publishAuthMode === "signup"
                          ? "Mot de passe (min. 10 car.)"
                          : "Ton mot de passe"
                      }
                      aria-label="Mot de passe"
                      className={cn(
                        "w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm outline-none focus:border-forest",
                        publishAuthMode === "signup" &&
                          authPasswordTouched &&
                          !evaluatePasswordStrength(authPassword).isValid
                          ? "border-terracotta"
                          : "border-cream-dark",
                        publishAuthMode === "signin" && "sm:col-span-2"
                      )}
                    />
                    {publishAuthMode === "signup" && (
                      <>
                        <input
                          type="password"
                          required
                          autoComplete="new-password"
                          value={authConfirmPassword}
                          onChange={(e) =>
                            setAuthConfirmPassword(e.target.value)
                          }
                          onBlur={() => setAuthConfirmTouched(true)}
                          placeholder="Confirmer le mot de passe"
                          aria-label="Confirmer le mot de passe"
                          className={cn(
                            "w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm outline-none focus:border-forest",
                            authConfirmTouched &&
                              (!authConfirmPassword ||
                                authConfirmPassword !== authPassword)
                              ? "border-terracotta"
                              : "border-cream-dark"
                          )}
                        />
                        <PasswordCriteriaChecklist
                          password={authPassword}
                          touched={authPasswordTouched}
                          confirmPassword={authConfirmPassword}
                          confirmTouched={authConfirmTouched}
                          className="sm:col-span-2"
                        />
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink">
                    Ton e-mail
                  </label>
                  <input
                    type="email"
                    required
                    value={parentEmail}
                    onChange={(e) => setParentEmail(e.target.value)}
                    placeholder="prenom.nom@email.com"
                    className="w-full rounded-xl border border-cream-dark px-3.5 py-2.5 text-sm outline-none focus:border-forest"
                  />
                </div>
              )}

              {/* Section A : Récapitulatif + Date + Adresse postale */}
              <div className="space-y-4 rounded-xl border border-cream-dark bg-cream/40 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-lg font-bold text-ink">
                      1. Récapitulatif &amp; Livraison
                    </h2>
                    <p className="text-xs text-muted">
                      Vérifie tes cadeaux, la date de la fête et choisis si tu
                      veux partager ton adresse de livraison.
                    </p>
                  </div>
                  <div className="w-full sm:w-52">
                    <label
                      htmlFor="step3-event-date"
                      className="mb-1 block text-[11px] font-semibold text-ink"
                    >
                      Date de l&apos;événement
                    </label>
                    <input
                      id="step3-event-date"
                      type="date"
                      required
                      value={eventDate}
                      onChange={(e) => setEventDate(e.target.value)}
                      className="w-full rounded-lg border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {selectedGifts.map((item) => (
                    <div
                      key={item.id}
                      className="inline-flex items-center gap-2 rounded-full border border-outline-variant bg-white px-3 py-1.5 text-xs"
                    >
                      <span className="font-semibold text-ink">
                        {item.title}
                      </span>
                      <span className="font-bold tabular-nums text-forest">
                        {formatEuro(item.price)}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleGiftInList(item)}
                        aria-label={`Retirer ${item.title}`}
                        className="text-muted hover:text-terracotta"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-cream-dark bg-white p-4">
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-forest">
                    <MapPin className="h-4 w-4 shrink-0" />
                    Adresse postale (facultative)
                  </div>
                  <p className="mb-3 text-[11px] text-muted">
                    Utile uniquement si un proche réserve un cadeau entier et
                    souhaite te le faire livrer.
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      type="text"
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                      placeholder="Numéro et rue (facultatif)"
                      className="rounded-md border border-cream-dark bg-cream/30 px-3 py-2 text-xs outline-none focus:border-forest sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="Code postal (facultatif)"
                      className="rounded-md border border-cream-dark bg-cream/30 px-3 py-2 text-xs outline-none focus:border-forest"
                    />
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Ville (facultatif)"
                      className="rounded-md border border-cream-dark bg-cream/30 px-3 py-2 text-xs outline-none focus:border-forest"
                    />
                  </div>
                  <label className="mt-3 flex cursor-pointer items-start gap-2 text-xs leading-snug text-ink">
                    <input
                      type="checkbox"
                      checked={shareShippingOnReserve}
                      onChange={(e) =>
                        setShareShippingOnReserve(e.target.checked)
                      }
                      className="mt-0.5 h-4 w-4 shrink-0 rounded accent-forest"
                    />
                    <span>
                      Partager mon adresse uniquement au proche qui réserve un
                      cadeau entier
                    </span>
                  </label>
                </div>
              </div>

              {/* Section B : Participation partielle directe (0 % frais) */}
              <div className="space-y-4 rounded-xl border border-forest/25 bg-forest-soft/30 p-5">
                <label className="flex cursor-pointer items-start justify-between gap-4">
                  <div>
                    <span className="inline-flex items-start gap-2 font-serif text-lg font-bold text-forest-ink">
                      <Wallet className="mt-1 h-4 w-4 shrink-0 text-forest" />
                      <span>
                        2. Activer les cadeaux à plusieurs (0 % de frais, reçu
                        directement chez toi)
                      </span>
                    </span>
                    <p className="mt-0.5 text-xs text-muted">
                      Permet à plusieurs proches de participer ensemble via
                      TWINT, Wero, virement (QR-facture / SEPA) ou ta cagnotte
                      habituelle.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={partialFundingEnabled}
                    onChange={(e) => setPartialFundingEnabled(e.target.checked)}
                    className="mt-1.5 h-5 w-5 shrink-0 rounded accent-forest"
                  />
                </label>

                {partialFundingEnabled && (
                  <div className="grid gap-4 border-t border-forest/20 pt-4 text-xs lg:grid-cols-2">
                    {/* Carte 1 : Virement / Twint / Wero */}
                    <div className="flex flex-col justify-between gap-3 rounded-xl border border-cream-dark bg-white p-4">
                      <div className="space-y-2.5">
                        <p className="text-xs font-bold text-forest-ink">
                          Virement bancaire, TWINT ou Wero (0 % de frais)
                        </p>
                        <input
                          type="text"
                          maxLength={120}
                          value={paymentBeneficiary}
                          onChange={(e) =>
                            setPaymentBeneficiary(e.target.value)
                          }
                          placeholder="Nom du bénéficiaire (ex : Camille Dupont)"
                          className="w-full rounded-md border border-cream-dark bg-cream/30 px-3 py-2 text-xs outline-none focus:border-forest"
                        />
                        <div>
                          <input
                            type="text"
                            maxLength={42}
                            value={paymentIban}
                            onChange={(e) => setPaymentIban(e.target.value)}
                            placeholder="IBAN CH / FR / UE (facultatif)"
                            className="w-full rounded-md border border-cream-dark bg-cream/30 px-3 py-2 font-mono text-xs outline-none focus:border-forest"
                          />
                          {paymentIban.trim().length > 0 && (
                            <p
                              className={cn(
                                "mt-1 text-[11px] font-semibold",
                                isValidIban(paymentIban)
                                  ? "text-forest"
                                  : "text-terracotta-ink"
                              )}
                            >
                              {isValidIban(paymentIban)
                                ? `✓ IBAN valide (${formatIban(paymentIban)}) — QR de paiement généré automatiquement`
                                : "IBAN incomplet ou invalide (vérifie les caractères)"}
                            </p>
                          )}
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <input
                            type="text"
                            maxLength={16}
                            value={paymentBic}
                            onChange={(e) => setPaymentBic(e.target.value)}
                            placeholder="BIC / SWIFT (facultatif)"
                            className="rounded-md border border-cream-dark bg-cream/30 px-3 py-2 font-mono text-xs outline-none focus:border-forest"
                          />
                          <input
                            type="text"
                            maxLength={30}
                            value={paymentTwintPhone}
                            onChange={(e) =>
                              setPaymentTwintPhone(e.target.value)
                            }
                            placeholder="N° TWINT (Suisse, facultatif)"
                            className="rounded-md border border-cream-dark bg-cream/30 px-3 py-2 text-xs outline-none focus:border-forest"
                          />
                        </div>
                        <input
                          type="text"
                          maxLength={120}
                          value={paymentWeroContact}
                          onChange={(e) =>
                            setPaymentWeroContact(e.target.value)
                          }
                          placeholder="Contact Wero (France, facultatif)"
                          className="w-full rounded-md border border-cream-dark bg-cream/30 px-3 py-2 text-xs outline-none focus:border-forest"
                        />
                      </div>
                      <p className="flex items-start gap-1.5 rounded-md bg-forest-soft/60 px-3 py-2 text-[11px] text-forest-ink">
                        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
                        <span>
                          Ton IBAN n&apos;est jamais public : il n&apos;est
                          affiché qu&apos;aux proches qui valident une
                          participation.
                        </span>
                      </p>
                    </div>

                    {/* Carte 2 : Lien de cagnotte externe */}
                    <div className="flex flex-col justify-between gap-3 rounded-xl border border-cream-dark bg-white p-4">
                      <div className="space-y-2.5">
                        <p className="text-xs font-bold text-forest-ink">
                          Lien de cagnotte externe (PayPal, Lydia, Leetchi…)
                        </p>
                        <input
                          type="url"
                          maxLength={500}
                          value={externalPotUrl}
                          onChange={(e) => setExternalPotUrl(e.target.value)}
                          placeholder="https://paypal.me/monnom"
                          className="w-full rounded-md border border-cream-dark bg-cream/30 px-3 py-2 text-xs outline-none focus:border-forest"
                        />
                        <input
                          type="text"
                          maxLength={80}
                          value={externalPotLabel}
                          onChange={(e) => setExternalPotLabel(e.target.value)}
                          placeholder="Libellé affiché (ex : Cagnotte PayPal de Léo)"
                          className="w-full rounded-md border border-cream-dark bg-cream/30 px-3 py-2 text-xs outline-none focus:border-forest"
                        />
                      </div>
                      <p className="text-[11px] text-muted">
                        Combinable avec le virement bancaire : tes proches
                        choisissent leur moyen préféré après validation.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Section C : Choix de la formule & Personnalisation Pack Fête */}
              <div className="space-y-4 rounded-xl border border-cream-dark bg-cream/40 p-5">
                <div>
                  <h2 className="font-serif text-lg font-bold text-ink">
                    3. Choisis ta formule
                  </h2>
                  <p className="text-xs text-muted">
                    Sans abonnement : publie gratuitement ou ajoute un Pass
                    unique pour le comparateur de prix ou les outils de fête.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTierAtPublish("free");
                      setWaivedWithdrawal(false);
                    }}
                    className={cn(
                      "flex flex-col justify-between rounded-xl border p-3.5 text-left transition",
                      selectedTierAtPublish === "free"
                        ? "border-2 border-forest bg-white shadow-sm"
                        : "border-cream-dark bg-white/75 text-muted hover:border-forest/40"
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink">
                          Gratuit
                        </span>
                        <span className="text-sm font-bold text-forest">
                          0 €
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                        Idées sur mesure, zéro doublon &amp; participations à 0 %
                        de frais.
                      </p>
                    </div>
                  </button>

                  {(
                    [
                      "radar_pack",
                      "event_pack",
                      "full_pack",
                    ] as PaidPremiumTier[]
                  ).map((tierKey) => {
                    const def = PREMIUM_PASSES[tierKey];
                    const active = selectedTierAtPublish === tierKey;
                    const isBest = tierKey === "full_pack";
                    return (
                      <button
                        key={tierKey}
                        type="button"
                        onClick={() => {
                          setSelectedTierAtPublish(tierKey);
                          if (
                            tierKey === "event_pack" ||
                            tierKey === "full_pack"
                          ) {
                            setCustomizationOpen(true);
                          }
                        }}
                        className={cn(
                          "flex flex-col justify-between rounded-xl border p-3.5 text-left transition",
                          active
                            ? "border-2 border-terracotta bg-white shadow-sm"
                            : "border-cream-dark bg-white/75 text-muted hover:border-terracotta/40"
                        )}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-ink">
                              <Crown className="h-4 w-4 shrink-0 text-terracotta" />
                              {def.shortLabel}
                            </span>
                            <span className="text-sm font-bold tabular-nums text-ink">
                              {formatEuro(def.priceEuros)}
                            </span>
                          </div>
                          {isBest && (
                            <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                              Meilleure offre
                            </span>
                          )}
                          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                            {def.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Accordéon thèmes visible UNIQUEMENT pour Pack Fête ou Pack Complet */}
                {hasThemePreviewAccess && (
                  <div className="rounded-xl border border-terracotta/30 bg-white">
                    <button
                      type="button"
                      onClick={() => setCustomizationOpen((prev) => !prev)}
                      className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-bold text-ink"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Sparkles className="h-4 w-4 shrink-0 text-terracotta" />
                        Personnaliser le thème, le mot d&apos;accueil &amp; la
                        bannière ({PREMIUM_PASSES[selectedTierAtPublish].shortLabel})
                      </span>
                      {customizationOpen ? (
                        <ChevronUp className="h-4 w-4 text-muted" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-muted" />
                      )}
                    </button>

                    {customizationOpen && (
                      <div className="space-y-4 border-t border-cream-dark p-4">
                        <ListThemeBanner
                          compact
                          title={
                            profile.childName?.trim()
                              ? `Liste de ${profile.childName.trim()}`
                              : "Aperçu de votre liste"
                          }
                          occasion={profile.occasion || "Cadeaux"}
                          eventDateLabel={
                            eventDate && !Number.isNaN(Date.parse(eventDate))
                              ? new Date(eventDate).toLocaleDateString("fr-FR", {
                                day: "numeric",
                                month: "long",
                                year: "numeric",
                              })
                              : undefined
                          }
                          themePreset={themePreset}
                          welcomeMessage={welcomeMessage}
                          coverImageUrl={coverImageUrl}
                          previewLabel={`Aperçu en direct • ${PREMIUM_PASSES[selectedTierAtPublish].shortLabel} (${formatEuro(PREMIUM_PASSES[selectedTierAtPublish].priceEuros)})`}
                        />

                        <div>
                          <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                            Thème visuel de la page invité
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {LIST_THEMES.map((t) => {
                              const active = themePreset === t.id;
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => setThemePreset(t.id)}
                                  className={cn(
                                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition",
                                    active
                                      ? "border-forest bg-forest text-white"
                                      : "border-cream-dark bg-cream/60 text-ink hover:border-forest/50"
                                  )}
                                >
                                  <span
                                    className="h-2.5 w-2.5 rounded-full border border-black/15"
                                    style={{
                                      backgroundColor: t.swatchPrimary,
                                    }}
                                  />
                                  <span>{t.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                              Mot d&apos;accueil (max 400 car.)
                            </label>
                            <textarea
                              rows={2}
                              maxLength={400}
                              value={welcomeMessage}
                              onChange={(e) =>
                                setWelcomeMessage(e.target.value)
                              }
                              placeholder="Ex : Merci de participer à cette jolie journée !"
                              className="w-full rounded-lg border border-cream-dark bg-cream/30 px-3 py-2 text-xs text-ink outline-none focus:border-forest"
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                              Bannière (galerie ou URL https://)
                            </label>
                            <div className="mb-2 flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => setCoverImageUrl("")}
                                className={cn(
                                  "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition",
                                  !coverImageUrl
                                    ? "border-forest bg-forest text-white"
                                    : "border-cream-dark bg-cream/60 text-muted hover:text-ink"
                                )}
                              >
                                Aucune
                              </button>
                              {EDITORIAL_COVER_PRESETS.map((preset) => (
                                <button
                                  key={preset.url}
                                  type="button"
                                  onClick={() => setCoverImageUrl(preset.url)}
                                  className={cn(
                                    "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition",
                                    coverImageUrl === preset.url
                                      ? "border-forest bg-forest text-white"
                                      : "border-cream-dark bg-cream/60 text-ink hover:border-forest/50"
                                  )}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                            <input
                              type="url"
                              value={coverImageUrl}
                              onChange={(e) => setCoverImageUrl(e.target.value)}
                              placeholder="https://images.unsplash.com/..."
                              className="w-full rounded-lg border border-cream-dark bg-cream/30 px-3 py-1.5 text-xs text-ink outline-none focus:border-forest"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {isPaidPassSelected && (
                  <div className="space-y-2.5 rounded-xl border border-terracotta/30 bg-white p-4">
                    <p className="text-xs text-ink">
                      Formule choisie :{" "}
                      <strong>
                        {
                          PREMIUM_PASSES[
                            selectedTierAtPublish as PaidPremiumTier
                          ].name
                        }
                      </strong>{" "}
                      —{" "}
                      <strong>
                        {formatEuro(
                          PREMIUM_PASSES[
                            selectedTierAtPublish as PaidPremiumTier
                          ].priceEuros
                        )}{" "}
                        TTC
                      </strong>{" "}
                      (paiement unique par Stripe Checkout).
                    </p>
                    <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-relaxed text-ink">
                      <input
                        type="checkbox"
                        checked={waivedWithdrawal}
                        onChange={(e) => setWaivedWithdrawal(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-forest text-forest focus:ring-forest"
                      />
                      <span>
                        Je souhaite l&apos;activation immédiate du Pass après
                        paiement et je renonce expressément à mon droit de
                        rétractation de 14 jours conformément à l&apos;art.
                        L221-28 13° du Code de la consommation (
                        <Link
                          href="/cgv"
                          className="underline hover:text-forest"
                        >
                          voir les CGV
                        </Link>
                        ).
                      </span>
                    </label>
                  </div>
                )}
              </div>

              {publishError && (
                <p className="rounded-lg bg-terracotta-soft px-4 py-3 text-xs font-semibold text-terracotta-ink">
                  {publishError}
                </p>
              )}

              {/* CTA final toujours visible en bas */}
              <button
                type="submit"
                disabled={
                  isPublishing || (isPaidPassSelected && !waivedWithdrawal)
                }
                className={cn(
                  "inline-flex w-full items-center justify-center gap-2 rounded-sm py-4 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-60",
                  isPaidPassSelected ? "bg-terracotta" : "bg-forest"
                )}
              >
                {isPaidPassSelected && <Lock className="h-4 w-4" />}
                {isPublishing
                  ? "Publication en cours..."
                  : isPaidPassSelected
                    ? `Activer le Pass & publier (${formatEuro(
                      PREMIUM_PASSES[selectedTierAtPublish as PaidPremiumTier]
                        .priceEuros
                    )})`
                    : "Publier la liste gratuitement"}
              </button>
            </form>
          )}
        </section>
      )}

      {/* BARRE FIXE EN BAS À L'ÉTAPE 2 DÈS 1 CADEAU AJOUTÉ */}
      {!publishedSlug && step === 2 && selectedGifts.length > 0 && (
        <div className="sticky bottom-4 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-forest/30 bg-white/95 px-5 py-3.5 shadow-xl backdrop-blur-sm">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <span className="rounded-full bg-forest-soft px-3 py-1 text-xs font-bold tabular-nums text-forest-ink">
              {selectedGifts.length} cadeau
              {selectedGifts.length > 1 ? "x" : ""} •{" "}
              {formatEuro(totalSelected)}
            </span>
            <span className="hidden text-xs text-muted sm:inline">
              Prêt à configurer la réception et le lien invité
            </span>
          </div>

          <button
            type="button"
            onClick={() => goToStep(3)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-terracotta px-6 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-95 sm:w-auto"
          >
            Continuer vers la publication →
          </button>
        </div>
      )}

      {/* MODALE D'AJOUT DE CADEAU (MANUEL OU VIA URL) */}
      {showUrlModal && urlDraft && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="url-modal-title"
          onClick={() => setShowUrlModal(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92dvh] w-full max-w-lg animate-fade-up flex-col overflow-hidden rounded-t-2xl border border-cream-dark bg-white shadow-2xl sm:max-h-[90dvh] sm:rounded-2xl"
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-cream-dark px-5 py-4 sm:px-6">
              <div>
                <h2
                  id="url-modal-title"
                  className="font-serif text-xl font-bold text-ink"
                >
                  Ajouter un cadeau (manuel ou via URL)
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Saisis ton idée cadeau ou colle le lien de la boutique pour
                  pré-remplir la fiche.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUrlModal(false)}
                aria-label="Fermer"
                className="shrink-0 rounded-sm border border-cream-dark p-1.5 text-muted hover:text-ink"
              >
                <X className="h-4 w-4 shrink-0" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
              <div className="space-y-1.5">
                <label
                  htmlFor="manual-gift-external-url"
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted"
                >
                  <Link2 className="h-3.5 w-3.5 text-forest" />
                  Lien de la boutique (facultatif)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    id="manual-gift-external-url"
                    name="externalUrl"
                    type="url"
                    value={externalUrlInput}
                    onChange={(e) => setExternalUrlInput(e.target.value)}
                    placeholder="https://www.natureetdecouvertes.com/..."
                    className="min-w-[200px] flex-1 rounded-md border border-outline-variant bg-white px-3 py-2 text-xs text-ink outline-none focus:border-forest sm:text-sm"
                  />
                  <button
                    type="button"
                    disabled={isExtractingUrl}
                    onClick={() => void handleAnalyzeExternalUrl()}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-forest/35 bg-forest-soft px-4 py-2 text-xs font-semibold text-forest-ink hover:bg-forest hover:text-white disabled:opacity-60"
                  >
                    {isExtractingUrl && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    <span>{isExtractingUrl ? "Analyse..." : "Analyser"}</span>
                  </button>
                </div>
              </div>

              {urlError && (
                <p className="text-xs font-semibold text-terracotta">
                  {urlError}
                </p>
              )}

              {urlImageNotice && (
                <p className="rounded-md bg-terracotta-soft px-3 py-2 text-xs font-semibold text-terracotta-ink">
                  {urlImageNotice}
                </p>
              )}

              <form
                onSubmit={handleConfirmAddUrlGift}
                className="space-y-3 rounded-xl border border-cream-dark bg-cream/40 p-4"
              >
                <div className="flex items-start gap-3">
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-cream-dark bg-white">
                    <SafeGiftImage
                      src={urlDraft.imageUrl || EDITORIAL_IMAGES.heroGiftBox}
                      alt={urlDraft.title || "Nouveau cadeau"}
                      category={urlDraft.category || undefined}
                      fill
                      className="object-cover"
                    />
                  </div>
                  <div className="flex-1 space-y-2">
                    <div>
                      <label
                        htmlFor="manual-gift-title"
                        className="mb-1 block text-[11px] font-semibold text-ink"
                      >
                        Titre du cadeau *
                      </label>
                      <input
                        id="manual-gift-title"
                        name="giftTitle"
                        type="text"
                        required
                        value={urlDraft.title}
                        onChange={(e) =>
                          setUrlDraft((prev) =>
                            prev ? { ...prev, title: e.target.value } : null
                          )
                        }
                        placeholder="Ex : Coffret Dresseur Pokémon"
                        className="w-full rounded-md border border-cream-dark bg-white px-2.5 py-1.5 text-xs outline-none focus:border-forest"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label
                          htmlFor="manual-gift-price"
                          className="mb-1 block text-[11px] font-semibold text-ink"
                        >
                          Prix estimé (€) *
                        </label>
                        <input
                          id="manual-gift-price"
                          name="giftPrice"
                          type="number"
                          min={1}
                          step="0.01"
                          required
                          value={urlDraft.price}
                          onChange={(e) =>
                            setUrlDraft((prev) =>
                              prev ? { ...prev, price: e.target.value } : null
                            )
                          }
                          placeholder="35"
                          className="w-full rounded-md border border-cream-dark bg-white px-2.5 py-1.5 text-xs tabular-nums outline-none focus:border-forest"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="manual-gift-merchant"
                          className="mb-1 block text-[11px] font-semibold text-ink"
                        >
                          Boutique (facultatif)
                        </label>
                        <input
                          id="manual-gift-merchant"
                          name="giftMerchant"
                          type="text"
                          value={urlDraft.merchant}
                          onChange={(e) =>
                            setUrlDraft((prev) =>
                              prev
                                ? { ...prev, merchant: e.target.value }
                                : null
                            )
                          }
                          placeholder="Ex : Fnac, Oxybul, JouéClub…"
                          className="w-full rounded-md border border-cream-dark bg-white px-2.5 py-1.5 text-xs outline-none focus:border-forest"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="manual-gift-category"
                      className="mb-1 block text-[11px] font-semibold text-ink"
                    >
                      Catégorie (facultatif)
                    </label>
                    <select
                      id="manual-gift-category"
                      name="giftCategory"
                      value={urlDraft.category}
                      onChange={(e) =>
                        setUrlDraft((prev) =>
                          prev ? { ...prev, category: e.target.value } : null
                        )
                      }
                      className="w-full rounded-md border border-cream-dark bg-white px-2.5 py-1.5 text-xs outline-none focus:border-forest"
                    >
                      <option value="">Ajout manuel</option>
                      <option value="Lecture & Découverte">
                        Lecture &amp; Découverte
                      </option>
                      <option value="Tech & Sciences">
                        Tech &amp; Sciences
                      </option>
                      <option value="Astronomie">Astronomie</option>
                      <option value="Paléontologie">Paléontologie</option>
                      <option value="Créativité & Nature">
                        Créativité &amp; Nature
                      </option>
                      <option value="Plein air & Sport">
                        Plein air &amp; Sport
                      </option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="manual-gift-image-url"
                      className="mb-1 block text-[11px] font-semibold text-ink"
                    >
                      Lien de l&apos;image (facultatif)
                    </label>
                    <input
                      id="manual-gift-image-url"
                      name="giftImageUrl"
                      type="text"
                      value={urlDraft.imageUrl}
                      onChange={(e) =>
                        setUrlDraft((prev) =>
                          prev ? { ...prev, imageUrl: e.target.value } : null
                        )
                      }
                      placeholder="https://... ou /images/..."
                      className="w-full rounded-md border border-cream-dark bg-white px-2.5 py-1.5 text-xs outline-none focus:border-forest"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-1.5 rounded-sm bg-terracotta px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter ce cadeau à ma sélection
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
