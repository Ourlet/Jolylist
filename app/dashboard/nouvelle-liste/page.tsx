"use client";

import { useEffect, useState } from "react";
import { SafeGiftImage } from "@/components/SafeGiftImage";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Crown,
  Link2,
  Loader2,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { GiftCard } from "@/components/GiftCard";
import { ListThemeBanner } from "@/components/ListThemeBanner";
import { translateAuthError } from "@/lib/auth-helpers";
import {
  EDITORIAL_COVER_PRESETS,
  LIST_THEMES,
  resolveListTheme,
  type ListThemePreset,
} from "@/lib/list-themes";
import {
  formatIban,
  isValidBic,
  isValidIban,
  PREMIUM_PASSES,
  type PaidPremiumTier,
  type PremiumTier,
} from "@/lib/payment-direct";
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
  fetchCurrentParentProfile,
  getSupabaseClient,
  isSupabaseConfigured,
  savePublishedList,
  startPremiumTierCheckout,
  type ParentProfile,
} from "@/lib/supabase";
import { cn, formatEuro, slugifyFrench } from "@/lib/utils";

const GENDERS: ChildGender[] = ["Garçon", "Fille", "Neutre"];

function defaultFutureDateIso(): string {
  const date = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return date.toISOString().slice(0, 10);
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
  const [aiReasoningSummary, setAiReasoningSummary] = useState<string | null>(null);
  const [selectedGifts, setSelectedGifts] = useState<GiftSuggestion[]>([]);

  // Ajout par URL externe enrichi (Story 2.4)
  const [showUrlPanel, setShowUrlPanel] = useState(false);
  const [externalUrlInput, setExternalUrlInput] = useState("");
  const [isExtractingUrl, setIsExtractingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [urlImageNotice, setUrlImageNotice] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState<{
    title: string;
    merchant: string;
    price: string;
    imageUrl: string;
    externalUrl: string;
  } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Modale de publication "Try-before-signup" + Compte + Adresse de livraison
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [signedInProfile, setSignedInProfile] = useState<ParentProfile | null>(
    null
  );
  const [publishAuthMode, setPublishAuthMode] = useState<"signup" | "signin">(
    "signup"
  );
  const [parentEmail, setParentEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authConfirmPassword, setAuthConfirmPassword] = useState("");
  const [publishError, setPublishError] = useState<string | null>(null);
  const [pendingEmailConfirm, setPendingEmailConfirm] = useState(false);
  const [eventDate, setEventDate] = useState("");
  const [street, setStreet] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [city, setCity] = useState("");
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);

  // Personnalisation & activation optionnelle d'un Pass Premium
  const [themePreset, setThemePreset] = useState<ListThemePreset>("classic");
  const [welcomeMessage, setWelcomeMessage] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [selectedTierAtPublish, setSelectedTierAtPublish] =
    useState<PremiumTier>("free");
  const enablePassAtPublish = selectedTierAtPublish !== "free";
  const setEnablePassAtPublish = (
    updater: boolean | ((prev: boolean) => boolean)
  ) => {
    setSelectedTierAtPublish((prev) => {
      const next =
        typeof updater === "function" ? updater(prev !== "free") : updater;
      if (!next) return "free";
      return prev === "free" ? "full_pack" : prev;
    });
  };
  const [waivedWithdrawal, setWaivedWithdrawal] = useState(false);

  // Scénarios 1 & 2 : Participation partielle directe au parent (100 % gratuit) + Adresse
  const [shareShippingOnReserve, setShareShippingOnReserve] = useState(true);
  const [partialFundingEnabled, setPartialFundingEnabled] = useState(false);
  const [paymentBeneficiary, setPaymentBeneficiary] = useState("");
  const [paymentIban, setPaymentIban] = useState("");
  const [paymentBic, setPaymentBic] = useState("");
  const [paymentTwintPhone, setPaymentTwintPhone] = useState("");
  const [paymentWeroContact, setPaymentWeroContact] = useState("");
  const [externalPotUrl, setExternalPotUrl] = useState("");
  const [externalPotLabel, setExternalPotLabel] = useState("");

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
      const excludeTitles = regenerateWithExclusions
        ? Array.from(
          new Set([
            ...suggestions.map((s) => s.title),
            ...selectedGifts.map((g) => g.title),
          ])
        )
        : [];

      const res = await fetch("/api/mock-n8n", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
      };
      if (res.status === 402 && data.code === "PASS_REQUIRED") {
        setAiError(
          data.error ||
          "Limite gratuite atteinte : publiez votre liste puis débloquez le Pass Liste Magique (6,90 €) sur votre Dashboard."
        );
        return;
      }
      if (data.ok && Array.isArray(data.suggestions)) {
        setSuggestions(data.suggestions);
        setAiEngineLabel(data.engineLabel ?? null);
        setAiReasoningSummary(data.reasoningSummary ?? null);
        setStep(3);
      } else {
        setAiError(
          data.error || "Impossible de générer des idées pour le moment."
        );
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const toggleGiftInList = (gift: GiftSuggestion) => {
    setSelectedGifts((prev) => {
      const exists = prev.some((item) => item.id === gift.id);
      return exists
        ? prev.filter((item) => item.id !== gift.id)
        : [...prev, gift];
    });
  };

  const handleAnalyzeExternalUrl = async () => {
    setUrlError(null);
    setUrlImageNotice(null);
    if (!externalUrlInput.trim()) {
      setUrlError("Collez le lien d'un article (ex : https://www.oxybul.com/...)");
      return;
    }

    setIsExtractingUrl(true);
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
        setUrlError(data.error ?? "Impossible d'analyser cette URL.");
        return;
      }

      if (data.imageBlockedByMerchant) {
        setUrlImageNotice(
          `Ce site (${data.gift.merchant}) bloque la lecture automatique des photos. Clic droit sur l'image du site marchand ➔ « Copier l'adresse de l'image » puis collez-la ci-dessous.`
        );
      }

      setUrlDraft({
        title: data.gift.title,
        merchant: data.gift.merchant,
        price: String(data.gift.price),
        imageUrl: data.gift.imageUrl,
        externalUrl: data.gift.externalUrl,
      });
    } catch {
      setUrlError("Erreur réseau lors de l'analyse du lien.");
    } finally {
      setIsExtractingUrl(false);
    }
  };

  const handleConfirmAddUrlGift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlDraft || !urlDraft.title.trim()) return;
    const basePrice = Math.max(
      1,
      Math.round((Number(urlDraft.price) || 40) * 100) / 100
    );

    const customGift: GiftSuggestion = {
      id: `url-${Date.now()}`,
      title: urlDraft.title.trim(),
      category: "Lien choisi par le parent",
      passions: [],
      price: basePrice,
      originalPrice: basePrice,
      merchant: urlDraft.merchant.trim() || "Boutique externe",
      aiScore: 100,
      isTopPick: false,
      imageUrl: urlDraft.imageUrl || EDITORIAL_IMAGES.heroGiftBox,
      whyIdeal:
        "Cadeau identifié directement par le parent. Le comparateur suivra les offres chez les marchands.",
      stockStatus: "Lien externe • Comparateur disponible",
      externalUrl: urlDraft.externalUrl,
    };

    setSelectedGifts((prev) => [...prev, customGift]);
    setUrlDraft(null);
    setExternalUrlInput("");
    setShowUrlPanel(false);
  };

  const handlePublishList = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishError(null);
    setPendingEmailConfirm(false);

    if (partialFundingEnabled) {
      const cleanIban = paymentIban.trim();
      const cleanBic = paymentBic.trim();
      const cleanPot = externalPotUrl.trim();
      if (cleanIban && !isValidIban(cleanIban)) {
        setPublishError(
          "L'IBAN saisi n'est pas valide. Vérifiez les caractères ou laissez le champ vide."
        );
        return;
      }
      if (cleanBic && !isValidBic(cleanBic)) {
        setPublishError("Le code BIC saisi doit contenir 8 ou 11 caractères.");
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
          "Veuillez renseigner au moins un moyen de réception directe (IBAN, Twint, Wero ou lien cagnotte) ou désactiver la participation partielle."
        );
        return;
      }
    }

    if (enablePassAtPublish && !waivedWithdrawal) {
      setPublishError(
        "Veuillez accepter l'activation immédiate du Pass (Art. L221-28 13°) ou choisir la Formule Gratuite."
      );
      return;
    }

    setIsPublishing(true);
    try {
      const client = getSupabaseClient();
      let isAuthed = Boolean(signedInProfile);

      if (!isAuthed && client && isSupabaseConfigured()) {
        if (publishAuthMode === "signup") {
          if (authPassword.length < 8) {
            setPublishError(
              "Le mot de passe doit contenir au moins 8 caractères."
            );
            return;
          }
          if (authPassword !== authConfirmPassword) {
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
            await savePublishedList({
              id: pendingSlug,
              slug: pendingSlug,
              title: pendingTitle,
              childName: safeChild,
              childAge: profile.age,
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
            });
            setPendingEmailConfirm(true);
            setPublishedSlug(pendingSlug);
            return;
          }
        } else {
          if (authPassword.length < 6) {
            setPublishError(
              "Veuillez saisir votre mot de passe (min. 6 caractères)."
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
        childName: profile.childName || "votre enfant",
        childAge: profile.age,
        occasion: profile.occasion,
        eventDate,
        parentEmail: parentEmail.trim(),
        shippingAddress: {
          fullName:
            signedInProfile?.fullName || `Famille de ${safeName}`,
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
          window.location.assign(checkout.checkoutUrl);
          return;
        }
        setPublishError(
          checkout.error ||
            "Votre liste est publiée, mais le paiement Stripe n'a pas pu s'ouvrir : activez votre Pass depuis le Dashboard."
        );
      }

      setPublishedSlug(result.slug);
    } finally {
      setIsPublishing(false);
    }
  };

  const totalSelected = selectedGifts.reduce((sum, item) => sum + item.price, 0);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-10 sm:px-8 sm:py-12">
      {/* Barre supérieure : Retour & Compteur Ma liste */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={signedInProfile ? "/dashboard" : "/"}
          className="inline-flex items-center gap-2 rounded-sm border border-outline-variant bg-white px-3.5 py-2 text-xs font-semibold text-ink shadow-2xs transition-colors duration-state-change hover:border-forest hover:bg-cream sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>
            {signedInProfile ? "Retour au Dashboard" : "Retour à l'accueil"}
          </span>
        </Link>

        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-sm bg-forest px-4 py-2 text-xs font-semibold tabular-nums text-white">
            Ma liste : {selectedGifts.length} cadeau(x)
            {selectedGifts.length > 0 && ` • ${formatEuro(totalSelected)}`}
          </span>

          {selectedGifts.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPublishedSlug(null);
                setPublishError(null);
                setPendingEmailConfirm(false);
                setShowPublishModal(true);
              }}
              className="rounded-sm bg-terracotta px-4 py-2 text-xs font-semibold text-white transition-opacity duration-state-change hover:opacity-90"
            >
              Publier &amp; Partager la liste →
            </button>
          )}
        </div>
      </div>

      {/* Carte principale Atelier IA */}
      <section className="flex flex-col gap-6 rounded-2xl border border-cream-dark bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-cream-dark pb-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-widest text-terracotta">
              Atelier IA • Sans création de compte requise
            </span>
            <h1 className="mt-1 font-serif text-2xl font-bold text-ink sm:text-3xl">
              Créer une liste sur-mesure
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                disabled={n === 3 && suggestions.length === 0}
                onClick={() => setStep(n as 1 | 2 | 3)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-semibold tabular-nums transition-colors duration-state-change",
                  step === n
                    ? "border-forest bg-forest-soft text-forest-ink"
                    : "border-outline-variant bg-cream/70 text-ink hover:border-forest hover:bg-cream disabled:opacity-40"
                )}
              >
                {step === n ? `Étape ${n} / 3` : `${n}`}
              </button>
            ))}
          </div>
        </div>

        {/* ÉTAPE 1 : Âge, Prénom & Profil */}
        {step === 1 && (
          <div className="animate-fade-up grid gap-6 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <label className="text-sm font-semibold text-ink">
                Âge de l&apos;enfant
              </label>
              <div className="flex items-center justify-between rounded-xl border border-cream-dark bg-cream/50 p-3">
                <button
                  type="button"
                  onClick={() =>
                    setProfile((p) => ({ ...p, age: Math.max(0, p.age - 1) }))
                  }
                  aria-label="Diminuer l'âge"
                  className="h-10 w-10 rounded-lg border border-cream-dark bg-white font-bold text-ink hover:bg-cream"
                >
                  -
                </button>
                <span className="font-serif text-2xl font-bold tabular-nums text-ink">
                  {profile.age === 0
                    ? "0 an (Naissance)"
                    : `${profile.age} ${profile.age > 1 ? "ans" : "an"}`}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setProfile((p) => ({ ...p, age: Math.min(16, p.age + 1) }))
                  }
                  aria-label="Augmenter l'âge"
                  className="h-10 w-10 rounded-lg border border-cream-dark bg-white font-bold text-ink hover:bg-cream"
                >
                  +
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-ink">Profil</span>
              <div className="grid grid-cols-3 gap-3">
                {GENDERS.map((gender) => {
                  const active = profile.gender === gender;
                  return (
                    <button
                      key={gender}
                      type="button"
                      onClick={() => setProfile((p) => ({ ...p, gender }))}
                      className={cn(
                        "rounded-xl py-3.5 text-sm transition-all duration-state-change",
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
              <label htmlFor="childNameInput" className="text-sm font-semibold text-ink">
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
              <span className="text-sm font-semibold text-ink">
                Catégorie de l&apos;événement
              </span>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {LIST_OCCASIONS.map((occasion) => {
                  const active = profile.occasion === occasion;
                  return (
                    <button
                      key={occasion}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setProfile((p) => ({ ...p, occasion }))}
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

            <div className="flex justify-end pt-2 md:col-span-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded-sm bg-forest px-7 py-3 text-sm font-semibold text-white transition-opacity duration-state-change hover:opacity-95"
              >
                Suivant : Passions →
              </button>
            </div>
          </div>
        )}

        {/* ÉTAPE 2 : Passions cliquables + précisions */}
        {step === 2 && (
          <div className="animate-fade-up flex flex-col gap-6">
            <div>
              <span className="mb-3 block text-sm font-semibold text-ink">
                Passions et centres d&apos;intérêt
              </span>
              <div className="flex flex-wrap gap-2.5">
                {PASSION_TAGS.map((tag) => {
                  const active = profile.passions.includes(tag.label);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => togglePassion(tag.label)}
                      className={cn(
                        "rounded-full px-5 py-2 text-sm transition-all duration-state-change",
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

            {/* Exemples rapides */}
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

            <div>
              <label
                htmlFor="free-desc"
                className="mb-2 block text-sm font-semibold text-ink"
              >
                Précisions pour l&apos;IA (optionnel)
              </label>
              <input
                id="free-desc"
                type="text"
                value={profile.description}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, description: e.target.value }))
                }
                placeholder="Ex : adore construire des fusées et poser des questions sur les planètes..."
                className="w-full rounded-xl border border-cream-dark bg-cream/40 px-4 py-3 text-sm text-ink outline-none focus:border-forest"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-sm border border-outline-variant bg-cream px-6 py-3 text-sm font-semibold text-ink transition-colors duration-state-change hover:border-forest hover:bg-white"
              >
                ← Retour
              </button>

              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void handleGenerate(false)}
                className="inline-flex items-center gap-2 rounded-sm bg-terracotta px-8 py-3 text-sm font-semibold text-white transition-opacity duration-state-change hover:opacity-95 disabled:opacity-60"
              >
                <Sparkles className="h-[18px] w-[18px]" />
                <span>{isGenerating ? "Curation Gemini Pro..." : "Générer"}</span>
              </button>
            </div>

            {aiError && (
              <p className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-3.5 py-2.5 text-xs font-medium text-terracotta-ink">
                {aiError}
              </p>
            )}

            {isGenerating && (
              <div className="rounded-xl border border-cream-dark bg-cream p-5">
                <p className="text-xs font-semibold text-forest">
                  Curation hybride (Catalogue vérifié + Gemini Pro) pour{" "}
                  {profile.childName || "votre enfant"}...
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
          </div>
        )}

        {/* ÉTAPE 3 : Suggestions Curatées par Gemini Pro */}
        {step === 3 && (
          <div className="animate-fade-up flex flex-col gap-6">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-forest/20 bg-forest-soft/35 p-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-forest px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    <Sparkles className="h-3 w-3" />
                    {aiEngineLabel || "Curation Hybride CadeauBot IA"}
                  </span>
                  <span className="text-xs font-semibold text-ink">
                    {profile.childName || "Votre enfant"} •{" "}
                    {profile.age === 0 ? "Naissance" : `${profile.age} ans`} •{" "}
                    {profile.occasion}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-forest-ink">
                  {aiReasoningSummary ||
                    `${suggestions.length} suggestions curatées sur-mesure pour votre liste.`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => void handleGenerate(true)}
                  className="inline-flex items-center gap-1.5 rounded-sm border border-terracotta/40 bg-white px-3.5 py-1.5 text-xs font-semibold text-terracotta-ink transition-colors duration-state-change hover:border-terracotta hover:bg-terracotta-soft disabled:opacity-60"
                >
                  {isGenerating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Régénérer d&apos;autres idées IA
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="rounded-sm border border-forest/35 bg-forest-soft/70 px-3.5 py-1.5 text-xs font-semibold text-forest-ink transition-colors duration-state-change hover:border-forest hover:bg-forest-soft"
                >
                  Modifier les critères
                </button>
              </div>
            </div>

            {aiError && (
              <p className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-3.5 py-2.5 text-xs font-medium text-terracotta-ink">
                {aiError}
              </p>
            )}

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {suggestions.map((gift) => (
                <GiftCard
                  key={gift.id}
                  gift={gift}
                  isAdded={selectedGifts.some((item) => item.id === gift.id)}
                  onToggleAdd={toggleGiftInList}
                />
              ))}
            </div>
          </div>
        )}

        {/* Bloc permanent (Étapes 2 & 3) : Ajouter un cadeau par URL externe */}
        {step >= 2 && (
          <div className="border-t border-cream-dark pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-lg font-bold text-ink">
                  Vous avez déjà repéré un cadeau sur un site ?
                </h2>
                <p className="text-xs text-muted">
                  Collez le lien produit (Fnac, Oxybul, JouéClub, Nature &amp;
                  Découvertes…) : CadeauBot récupère ses informations pour l&apos;intégrer
                  à la liste.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUrlPanel((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-sm border border-forest/40 bg-forest-soft/70 px-4 py-2 text-xs font-semibold text-forest-ink transition-colors hover:border-forest hover:bg-forest-soft"
              >
                <Link2 className="h-3.5 w-3.5" />
                {showUrlPanel ? "Fermer l'ajout par lien" : "Ajouter via une URL"}
              </button>
            </div>

            {showUrlPanel && (
              <div className="mt-4 animate-fade-up rounded-xl border border-cream-dark bg-cream p-5">
                <div className="flex flex-wrap gap-2.5">
                  <input
                    type="url"
                    value={externalUrlInput}
                    onChange={(e) => setExternalUrlInput(e.target.value)}
                    placeholder="https://www.natureetdecouvertes.com/jeux-enfants/..."
                    className="min-w-[240px] flex-1 rounded-md border border-outline-variant bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-forest"
                  />
                  <button
                    type="button"
                    disabled={isExtractingUrl}
                    onClick={handleAnalyzeExternalUrl}
                    className="inline-flex items-center gap-2 rounded-sm bg-forest px-5 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {isExtractingUrl && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{isExtractingUrl ? "Analyse..." : "Analyser le lien"}</span>
                  </button>
                </div>

                {urlError && (
                  <p className="mt-2 text-xs font-semibold text-terracotta">{urlError}</p>
                )}

                {urlImageNotice && (
                  <p className="mt-2 rounded-md bg-terracotta-soft px-3 py-2 text-xs font-semibold text-terracotta-ink">
                    {urlImageNotice}
                  </p>
                )}

                {urlDraft && (
                  <form
                    onSubmit={handleConfirmAddUrlGift}
                    className="mt-4 grid items-end gap-4 rounded-xl border border-cream-dark bg-white p-4 sm:grid-cols-12"
                  >
                    <div className="relative h-24 w-full overflow-hidden rounded-lg bg-cream sm:col-span-2">
                      <SafeGiftImage
                        src={urlDraft.imageUrl || EDITORIAL_IMAGES.heroGiftBox}
                        alt={urlDraft.title}
                        fill
                        className="object-cover"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        Titre du cadeau
                      </label>
                      <input
                        type="text"
                        required
                        value={urlDraft.title}
                        onChange={(e) =>
                          setUrlDraft((prev) =>
                            prev ? { ...prev, title: e.target.value } : null
                          )
                        }
                        className="w-full rounded-md border border-cream-dark px-3 py-2 text-xs outline-none focus:border-forest"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        Marchand
                      </label>
                      <input
                        type="text"
                        value={urlDraft.merchant}
                        onChange={(e) =>
                          setUrlDraft((prev) =>
                            prev ? { ...prev, merchant: e.target.value } : null
                          )
                        }
                        className="w-full rounded-md border border-cream-dark px-3 py-2 text-xs outline-none focus:border-forest"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        Prix (€)
                      </label>
                      <input
                        type="number"
                        min={5}
                        step="0.5"
                        value={urlDraft.price}
                        onChange={(e) =>
                          setUrlDraft((prev) =>
                            prev ? { ...prev, price: e.target.value } : null
                          )
                        }
                        className="w-full rounded-md border border-cream-dark px-3 py-2 text-xs tabular-nums outline-none focus:border-forest"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        className="flex w-full items-center justify-center gap-1 rounded-sm bg-terracotta px-3 py-2.5 text-xs font-semibold text-white hover:opacity-95"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Ajouter
                      </button>
                    </div>
                    <div className="sm:col-span-12">
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        URL de l&apos;image (modifiable — URL https://... ou chemin /images/...)
                      </label>
                      <input
                        type="text"
                        value={urlDraft.imageUrl}
                        onChange={(e) =>
                          setUrlDraft((prev) =>
                            prev ? { ...prev, imageUrl: e.target.value } : null
                          )
                        }
                        placeholder="https://... ou /images/hero-gift-box.svg"
                        className="w-full rounded-md border border-cream-dark px-3 py-2 text-xs outline-none focus:border-forest"
                      />
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        )}

        {/* Personnalisation visuelle & aperçu en direct (Option Pass Liste Magique) */}
        <section className="space-y-4 rounded-xl border border-gold/40 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-forest">
                <Crown className="h-3.5 w-3.5 text-gold" />
                Personnaliser votre liste (Option Pack Fête dès {formatEuro(PREMIUM_PASSES.event_pack.priceEuros)})
              </p>
              <p className="mt-1 text-xs text-muted">
                Testez les thèmes, le mot d&apos;accueil et la bannière en direct ci-dessous avant de publier.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEnablePassAtPublish((prev) => {
                  const next = !prev;
                  if (!next) setWaivedWithdrawal(false);
                  return next;
                });
              }}
              className={cn(
                "rounded-full border px-3 py-1 text-[11px] font-semibold transition",
                enablePassAtPublish
                  ? "border-gold bg-gold/15 text-ink"
                  : "border-cream-dark bg-cream text-forest hover:border-gold/60",
              )}
            >
              {enablePassAtPublish ? "✓ Option Pass activée à la publication" : "Activer le Pass à la publication"}
            </button>
          </div>

          {/* Aperçu en direct du rendu invité */}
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
            previewLabel={
              enablePassAtPublish
                ? "Aperçu en direct • Pass Liste Magique activé"
                : "Prévisualisation en direct • Activez le Pass (6,90 €) pour publier avec ce style"
            }
          />

          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                Thème visuel de la page invité
              </label>
              <div className="flex flex-wrap gap-1.5">
                {LIST_THEMES.map((t) => {
                  const active = themePreset === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setThemePreset(t.id);
                        if (t.id !== "classic") setEnablePassAtPublish(true);
                      }}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition",
                        active
                          ? "border-forest bg-forest text-white"
                          : "border-cream-dark bg-cream/60 text-ink hover:border-forest/50",
                      )}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-black/15"
                        style={{ backgroundColor: t.swatchPrimary }}
                      />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                Mot d&apos;accueil pour vos proches (max 400 caractères)
              </label>
              <textarea
                rows={2}
                maxLength={400}
                value={welcomeMessage}
                onChange={(e) => {
                  const val = e.target.value;
                  setWelcomeMessage(val);
                  if (val.trim().length > 0) setEnablePassAtPublish(true);
                }}
                placeholder="Ex : Merci de participer à cette jolie journée !"
                className="w-full rounded-lg border border-cream-dark bg-cream/40 px-3 py-2 text-xs text-ink outline-none focus:border-forest"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                Image de bannière (vignette éditoriale ou URL HTTPS)
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setCoverImageUrl("")}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
                    !coverImageUrl
                      ? "border-forest bg-forest text-white"
                      : "border-cream-dark bg-cream/60 text-muted hover:text-ink",
                  )}
                >
                  Aucune
                </button>
                {EDITORIAL_COVER_PRESETS.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => {
                      setCoverImageUrl(preset.url);
                      setEnablePassAtPublish(true);
                    }}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
                      coverImageUrl === preset.url
                        ? "border-forest bg-forest text-white"
                        : "border-cream-dark bg-cream/60 text-ink hover:border-forest/50",
                    )}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <input
                type="url"
                value={coverImageUrl}
                onChange={(e) => {
                  const val = e.target.value;
                  setCoverImageUrl(val);
                  if (val.trim().length > 0) setEnablePassAtPublish(true);
                }}
                placeholder="https://images.unsplash.com/..."
                className="w-full rounded-lg border border-cream-dark bg-cream/40 px-3 py-1.5 text-xs text-ink outline-none focus:border-forest"
              />
            </div>
          </div>
        </section>

        {/* Récapitulatif compact des cadeaux ajoutés (IA + URLs parent) */}
        {selectedGifts.length > 0 && (
          <div className="rounded-xl border border-cream-dark bg-cream/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-forest">
                Sélection actuelle ({selectedGifts.length}) — Total {formatEuro(totalSelected)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setPublishedSlug(null);
                  setPublishError(null);
                  setPendingEmailConfirm(false);
                  setShowPublishModal(true);
                }}
                className="rounded-sm bg-terracotta px-4 py-1.5 text-xs font-semibold text-white hover:opacity-95"
              >
                Finaliser &amp; Publier la liste →
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedGifts.map((item) => (
                <div
                  key={item.id}
                  className="inline-flex items-center gap-2 rounded-full border border-outline-variant bg-white px-3 py-1.5 text-xs"
                >
                  <span className="font-semibold text-ink">{item.title}</span>
                  <span className="font-bold tabular-nums text-forest">
                    {formatEuro(item.price)}
                  </span>
                  {item.externalUrl && (
                    <span className="rounded-full bg-terracotta-soft px-1.5 py-0.5 text-[10px] font-semibold text-terracotta-ink">
                      URL
                    </span>
                  )}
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
          </div>
        )}
      </section>

      {/* Modale "Try-before-signup" : Compte + Adresse postale facultative */}
      {showPublishModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="publish-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/40 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg animate-fade-up rounded-2xl border border-cream-dark bg-white p-6 shadow-2xl sm:p-8">
            <div className="flex items-start justify-between gap-3 border-b border-cream-dark pb-4">
              <div>
                <span className="text-xs font-semibold uppercase tracking-widest text-terracotta">
                  Publication de la liste • {profile.occasion}
                </span>
                <h2
                  id="publish-modal-title"
                  className="mt-1 font-serif text-2xl font-bold text-ink"
                >
                  Finalisez la liste de {profile.childName || "votre enfant"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                aria-label="Fermer"
                className="rounded-sm border border-cream-dark p-1.5 text-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {publishedSlug && pendingEmailConfirm ? (
              <div className="mt-5 flex flex-col gap-4">
                <div className="flex items-start gap-3 rounded-xl border border-forest/25 bg-forest-soft p-4 text-xs leading-relaxed text-forest-ink">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-forest" />
                  <div>
                    <p className="font-bold">
                      Compte créé et liste sauvegardée en brouillon !
                    </p>
                    <p className="mt-1">
                      Vérifiez votre boîte mail (et vos spams) pour confirmer
                      votre adresse <strong>{parentEmail}</strong>, puis
                      connectez-vous : votre sélection vous attendra sur votre
                      Dashboard pour être publiée en 1 clic.
                    </p>
                  </div>
                </div>
                <Link
                  href="/login"
                  className="w-full rounded-sm bg-forest py-3 text-center text-sm font-semibold text-white hover:opacity-95"
                >
                  Aller à la page de connexion →
                </Link>
              </div>
            ) : publishedSlug ? (
              <div className="mt-5 flex flex-col gap-4">
                <div className="flex items-start gap-3 rounded-xl bg-forest-soft p-4 text-xs leading-relaxed text-forest-ink">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-forest" />
                  <div>
                    <p className="font-bold">
                      Liste publiée et prête pour les proches !
                    </p>
                    <p className="mt-1">
                      Votre liste{" "}
                      <strong>
                        {profile.occasion === "Autre"
                          ? `Liste de ${profile.childName || "votre enfant"}`
                          : `${profile.occasion} de ${profile.childName || "votre enfant"}`}
                      </strong>{" "}
                      (catégorie : {profile.occasion}, {selectedGifts.length} cadeau(x),{" "}
                      {formatEuro(totalSelected)}) est enregistrée et prête à être
                      partagée.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 pt-2">
                  <Link
                    href={`/liste/${publishedSlug}`}
                    className="flex-1 rounded-sm bg-terracotta py-3 text-center text-sm font-semibold text-white hover:opacity-95"
                  >
                    Ouvrir la Vue Invité →
                  </Link>
                  <Link
                    href="/dashboard"
                    className="flex-1 rounded-sm border border-forest bg-forest-soft/50 py-3 text-center text-sm font-semibold text-forest hover:bg-forest-soft"
                  >
                    Aller au Dashboard Parent
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handlePublishList} className="mt-5 flex flex-col gap-4">
                {signedInProfile ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-forest/25 bg-forest-soft/60 px-3.5 py-2.5 text-xs text-forest-ink">
                    <span>
                      Publiée sous votre compte{" "}
                      <strong>{signedInProfile.email}</strong>
                    </span>
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-forest" />
                  </div>
                ) : isSupabaseConfigured() ? (
                  <div className="flex flex-col gap-3 rounded-xl border border-cream-dark bg-cream/40 p-3.5">
                    <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-white p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setPublishAuthMode("signup");
                          setPublishError(null);
                        }}
                        className={cn(
                          "rounded-sm py-1.5 text-xs font-semibold transition-colors",
                          publishAuthMode === "signup"
                            ? "bg-forest text-white"
                            : "text-muted hover:text-ink"
                        )}
                      >
                        Créer mon compte
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPublishAuthMode("signin");
                          setPublishError(null);
                        }}
                        className={cn(
                          "rounded-sm py-1.5 text-xs font-semibold transition-colors",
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
                      placeholder="Votre email parent (ex : prenom@email.fr)"
                      aria-label="Votre email parent"
                      className="w-full rounded-xl border border-cream-dark bg-white px-3.5 py-2 text-sm outline-none focus:border-forest"
                    />

                    <div className="grid gap-2.5 sm:grid-cols-2">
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
                        placeholder={
                          publishAuthMode === "signup"
                            ? "Mot de passe (min. 8 car.)"
                            : "Votre mot de passe"
                        }
                        aria-label="Mot de passe"
                        className={cn(
                          "w-full rounded-xl border border-cream-dark bg-white px-3.5 py-2 text-sm outline-none focus:border-forest",
                          publishAuthMode === "signin" && "sm:col-span-2"
                        )}
                      />
                      {publishAuthMode === "signup" && (
                        <input
                          type="password"
                          required
                          autoComplete="new-password"
                          value={authConfirmPassword}
                          onChange={(e) =>
                            setAuthConfirmPassword(e.target.value)
                          }
                          placeholder="Confirmer"
                          aria-label="Confirmer le mot de passe"
                          className="w-full rounded-xl border border-cream-dark bg-white px-3.5 py-2 text-sm outline-none focus:border-forest"
                        />
                      )}
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  {!isSupabaseConfigured() && !signedInProfile && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        Votre email parent
                      </label>
                      <input
                        type="email"
                        required
                        value={parentEmail}
                        onChange={(e) => setParentEmail(e.target.value)}
                        placeholder="prenom.nom@email.fr"
                        className="w-full rounded-xl border border-cream-dark px-3.5 py-2.5 text-sm outline-none focus:border-forest"
                      />
                    </div>
                  )}
                  <div
                    className={cn(
                      (signedInProfile || isSupabaseConfigured()) &&
                      "sm:col-span-2"
                    )}
                  >
                    <label className="mb-1 block text-xs font-semibold text-ink">
                      Date de l&apos;événement
                    </label>
                    <input
                      type="date"
                      required
                      value={eventDate}
                      onChange={(e) => setEventDate(e.target.value)}
                      className="w-full rounded-xl border border-cream-dark px-3.5 py-2.5 text-sm outline-none focus:border-forest"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-cream-dark bg-cream/60 p-4">
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-forest">
                    <MapPin className="h-4 w-4" />
                    Adresse postale (facultative)
                  </div>
                  <p className="mb-3 text-[11px] text-muted">
                    Utile si vous souhaitez que le proche qui réserve un cadeau entier reçoive votre adresse de livraison.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                      placeholder="Numéro et rue (optionnel)"
                      className="rounded-md border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="Code postal (optionnel)"
                      className="rounded-md border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest"
                    />
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Ville (optionnel)"
                      className="rounded-md border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest"
                    />
                  </div>
                  <label className="mt-3 flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-ink">
                    <input
                      type="checkbox"
                      checked={shareShippingOnReserve}
                      onChange={(e) => setShareShippingOnReserve(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded accent-forest"
                    />
                    <span>
                      Partager mon adresse uniquement au proche qui réserve un cadeau entier
                    </span>
                  </label>
                </div>

                {/* Scénarios 1 & 2 : Participation partielle directe au parent (100 % gratuit) */}
                <div className="space-y-3 rounded-xl border border-forest/25 bg-forest-soft/30 p-4">
                  <label className="flex cursor-pointer items-start justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-forest-ink">
                        <Wallet className="h-4 w-4 text-forest" />
                        Activer la participation partielle (100 % gratuit, argent reçu directement chez vous)
                      </span>
                      <p className="mt-0.5 text-[11px] text-muted">
                        Permet à plusieurs proches de financer un même cadeau par virement, Twint, Wero ou lien externe (0 % de commission).
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={partialFundingEnabled}
                      onChange={(e) => setPartialFundingEnabled(e.target.checked)}
                      className="mt-1 h-4 w-4 shrink-0 rounded accent-forest"
                    />
                  </label>

                  {partialFundingEnabled && (
                    <div className="space-y-3 border-t border-forest/20 pt-3 text-xs">
                      {/* Scénario 1 : Virement IBAN / Twint / Wero */}
                      <div className="space-y-2 rounded-lg border border-cream-dark bg-white p-3">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-forest-ink">
                          Scénario 1 — Virement bancaire / Paiement direct (0 % de frais)
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <input
                            type="text"
                            maxLength={120}
                            value={paymentBeneficiary}
                            onChange={(e) => setPaymentBeneficiary(e.target.value)}
                            placeholder="Nom du bénéficiaire (ex : Camille Dupont)"
                            className="rounded-md border border-cream-dark bg-cream/30 px-3 py-1.5 text-xs outline-none focus:border-forest sm:col-span-2"
                          />
                          <div className="sm:col-span-2">
                            <input
                              type="text"
                              maxLength={42}
                              value={paymentIban}
                              onChange={(e) => setPaymentIban(e.target.value)}
                              placeholder="IBAN FR / CH / UE (optionnel)"
                              className="w-full rounded-md border border-cream-dark bg-cream/30 px-3 py-1.5 font-mono text-xs outline-none focus:border-forest"
                            />
                            {paymentIban.trim().length > 0 && (
                              <p
                                className={cn(
                                  "mt-1 text-[10px] font-semibold",
                                  isValidIban(paymentIban)
                                    ? "text-forest"
                                    : "text-terracotta-ink"
                                )}
                              >
                                {isValidIban(paymentIban)
                                  ? `✓ IBAN valide (${formatIban(paymentIban)}) — QR code SEPA EPC généré automatiquement`
                                  : "IBAN incomplet ou invalide (vérifiez les caractères)"}
                              </p>
                            )}
                          </div>
                          <input
                            type="text"
                            maxLength={16}
                            value={paymentBic}
                            onChange={(e) => setPaymentBic(e.target.value)}
                            placeholder="BIC / SWIFT (optionnel)"
                            className="rounded-md border border-cream-dark bg-cream/30 px-3 py-1.5 font-mono text-xs outline-none focus:border-forest"
                          />
                          <input
                            type="text"
                            maxLength={30}
                            value={paymentTwintPhone}
                            onChange={(e) => setPaymentTwintPhone(e.target.value)}
                            placeholder="Numéro Twint Suisse (optionnel)"
                            className="rounded-md border border-cream-dark bg-cream/30 px-3 py-1.5 text-xs outline-none focus:border-forest"
                          />
                          <input
                            type="text"
                            maxLength={120}
                            value={paymentWeroContact}
                            onChange={(e) => setPaymentWeroContact(e.target.value)}
                            placeholder="Contact Wero France (tél. ou e-mail, optionnel)"
                            className="rounded-md border border-cream-dark bg-cream/30 px-3 py-1.5 text-xs outline-none focus:border-forest sm:col-span-2"
                          />
                        </div>
                        <p className="flex items-start gap-1.5 rounded-md bg-forest-soft/60 px-2.5 py-1.5 text-[10px] text-forest-ink">
                          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
                          <span>
                            Votre IBAN n&apos;est jamais public sur Google : il est uniquement révélé aux proches qui valident une participation.
                          </span>
                        </p>
                      </div>

                      {/* Scénario 2 : Lien de cagnotte externe */}
                      <div className="space-y-2 rounded-lg border border-cream-dark bg-white p-3">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-forest-ink">
                          Scénario 2 — Lien de cagnotte externe (combinable)
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <input
                            type="url"
                            maxLength={500}
                            value={externalPotUrl}
                            onChange={(e) => setExternalPotUrl(e.target.value)}
                            placeholder="https://paypal.me/monnom (ou Lydia, Revolut.me, Leetchi…)"
                            className="rounded-md border border-cream-dark bg-cream/30 px-3 py-1.5 text-xs outline-none focus:border-forest sm:col-span-2"
                          />
                          <input
                            type="text"
                            maxLength={80}
                            value={externalPotLabel}
                            onChange={(e) => setExternalPotLabel(e.target.value)}
                            placeholder="Libellé affiché (ex : Cagnotte PayPal de Léo)"
                            className="rounded-md border border-cream-dark bg-cream/30 px-3 py-1.5 text-xs outline-none focus:border-forest sm:col-span-2"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Choix de la formule à la publication : Gratuite ou l'un des 3 Pass */}
                <div className="space-y-3 rounded-xl border border-cream-dark bg-cream/40 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-forest">
                    Formule de publication
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTierAtPublish("free");
                        setWaivedWithdrawal(false);
                      }}
                      className={cn(
                        "rounded-lg border p-2.5 text-left transition",
                        selectedTierAtPublish === "free"
                          ? "border-2 border-forest bg-white shadow-sm"
                          : "border-cream-dark bg-white/60 text-muted hover:border-forest/40",
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-ink">Formule Gratuite</span>
                        <span className="text-xs font-bold text-forest">0 €</span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted">
                        Liste IA, réservation anti-doublon &amp; paiement direct inclus.
                      </p>
                    </button>

                    {(["radar_pack", "event_pack", "full_pack"] as PaidPremiumTier[]).map((tierKey) => {
                      const def = PREMIUM_PASSES[tierKey];
                      const active = selectedTierAtPublish === tierKey;
                      return (
                        <button
                          key={tierKey}
                          type="button"
                          onClick={() => setSelectedTierAtPublish(tierKey)}
                          className={cn(
                            "rounded-lg border p-2.5 text-left transition",
                            active
                              ? "border-2 border-terracotta bg-white shadow-sm"
                              : "border-cream-dark bg-white/60 text-muted hover:border-terracotta/40",
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink">
                              <Crown className="h-3.5 w-3.5 text-terracotta" />
                              {def.shortLabel}
                            </span>
                            <span className="text-xs font-bold text-ink">
                              {formatEuro(def.priceEuros)} TTC
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11px] text-muted">
                            {def.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {enablePassAtPublish && (
                    <div className="space-y-2.5 rounded-lg border border-terracotta/30 bg-white p-3">
                      <p className="text-[11px] text-ink">
                        Formule sélectionnée :{" "}
                        <span className="font-semibold">
                          {PREMIUM_PASSES[selectedTierAtPublish].name}
                        </span>{" "}
                        • Thème aperçu :{" "}
                        <span className="font-semibold">
                          {resolveListTheme(themePreset).label}
                        </span>
                      </p>
                      <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-relaxed text-ink">
                        <input
                          type="checkbox"
                          checked={waivedWithdrawal}
                          onChange={(e) => setWaivedWithdrawal(e.target.checked)}
                          className="mt-0.5 h-3.5 w-3.5 rounded border-forest text-forest focus:ring-forest"
                        />
                        <span>
                          Je souhaite l&apos;activation immédiate du Pass après paiement et je
                          renonce expressément à mon droit de rétractation de 14 jours conformément
                          à l&apos;art. L221-28 13° du Code de la consommation (
                          <Link href="/cgv" className="underline hover:text-forest">
                            voir les CGV
                          </Link>
                          ).
                        </span>
                      </label>
                    </div>
                  )}
                </div>

                {publishError && (
                  <p className="rounded-lg bg-terracotta-soft px-3.5 py-2.5 text-xs font-semibold text-terracotta-ink">
                    {publishError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isPublishing || (enablePassAtPublish && !waivedWithdrawal)}
                  className={cn(
                    "inline-flex w-full items-center justify-center gap-2 rounded-sm py-3.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60",
                    enablePassAtPublish ? "bg-terracotta" : "bg-forest",
                  )}
                >
                  {enablePassAtPublish && <Lock className="h-4 w-4" />}
                  {isPublishing
                    ? "Publication en cours..."
                    : enablePassAtPublish &&
                        isSupabaseConfigured()
                      ? !signedInProfile
                        ? publishAuthMode === "signup"
                          ? `Créer mon compte, publier & payer (${formatEuro(PREMIUM_PASSES[selectedTierAtPublish].priceEuros)})`
                          : `Me connecter, publier & payer (${formatEuro(PREMIUM_PASSES[selectedTierAtPublish].priceEuros)})`
                        : `Publier & payer (${formatEuro(PREMIUM_PASSES[selectedTierAtPublish].priceEuros)})`
                      : !signedInProfile && isSupabaseConfigured()
                        ? publishAuthMode === "signup"
                          ? "Créer mon compte & publier la liste"
                          : "Me connecter & publier la liste"
                        : "Publier et obtenir le lien invité"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
