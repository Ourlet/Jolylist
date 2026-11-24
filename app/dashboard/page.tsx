"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Crown,
  Eye,
  Gift as GiftIcon,
  Loader2,
  Plus,
  Sparkles,
  Tag,
  UserCog,
} from "lucide-react";
import { ParentListCard } from "@/components/ParentListCard";
import { DEMO_AGENT_LOGS, DEMO_LISTS } from "@/lib/mock-data";
import {
  fetchCurrentParentProfile,
  fetchParentSupabaseLists,
  getClientPublishedListsSnapshot,
  getServerPublishedListsSnapshot,
  isSupabaseConfigured,
  removeLocalPublishedList,
  savePublishedList,
  subscribePublishedLists,
  type ParentProfile,
  type PublishedListPayload,
  type SupabaseParentList,
} from "@/lib/supabase";
import { formatEuro } from "@/lib/utils";

function buildDemoParentList(): SupabaseParentList {
  const demo = DEMO_LISTS.demo;
  const gifts = demo.gifts.map((gift, index) => {
    const status: "available" | "reserved" | "purchased" =
      gift.status === "reserved" || gift.status === "purchased"
        ? gift.status
        : "available";

    const reservation =
      status === "reserved"
        ? {
            id: `demo-res-${gift.id}`,
            giftId: gift.id,
            guestName: "Tonton Marc",
            guestMessage: "En avant petit astronaute !",
            selectedMerchant: gift.comparedOffers?.[0]?.merchant ?? gift.merchant,
            status: "reserved" as const,
            createdAtLabel: "Hier",
          }
        : status === "purchased"
          ? {
              id: `demo-res-${gift.id}`,
              giftId: gift.id,
              guestName: "Mamie Françoise",
              guestMessage: "Joyeux anniversaire Léo ✨",
              selectedMerchant: gift.comparedOffers?.[0]?.merchant ?? gift.merchant,
              status: "purchased" as const,
              createdAtLabel: "Il y a 2 jours",
            }
          : null;

    return {
      id: gift.id,
      position: index,
      source: "ai_curated" as const,
      title: gift.title,
      category: gift.category,
      price: gift.price,
      fundedEuros: status === "purchased" ? gift.price : 0,
      merchant: gift.merchant,
      externalUrl: gift.externalUrl ?? null,
      imageUrl: gift.imageUrl,
      whyIdeal: gift.whyIdeal,
      status,
      comparedOffers: gift.comparedOffers ?? [],
      offersUpdatedAt: gift.offersUpdatedAt ?? null,
      bestPriceEuros: gift.bestPriceEuros ?? null,
      reservation,
      participations: [],
    };
  });

  const reservations = gifts
    .map((g) => g.reservation)
    .filter((r): r is NonNullable<typeof r> => Boolean(r));

  return {
    id: demo.id,
    slug: "demo",
    title: demo.title,
    occasion: demo.occasion,
    eventDate: demo.eventDateLabel,
    status: "active",
    isPremium: Boolean(demo.isPremium),
    premiumTier: demo.isPremium ? "full_pack" : "free",
    premiumUnlockedAt: null,
    aiGenerationsUsed: 1,
    partialFundingEnabled: false,
    paymentBeneficiary: null,
    paymentIban: null,
    paymentBic: null,
    paymentTwintPhone: null,
    paymentWeroContact: null,
    externalPotUrl: demo.externalPotUrl ?? null,
    externalPotLabel: null,
    shareShippingOnReserve: Boolean(demo.shareShippingOnReserve),
    themePreset: demo.themePreset ?? "classic",
    themeStyle: "sage",
    welcomeMessage: demo.welcomeMessage ?? null,
    coverImageUrl: demo.coverImageUrl ?? null,
    eventTime: null,
    eventLocation: null,
    rsvpEnabled: false,
    invitationText: null,
    giftsCount: gifts.length,
    gifts,
    reservations,
    participations: [],
    agentLogs: DEMO_AGENT_LOGS,
  };
}

export default function DashboardPage() {
  const router = useRouter();
  const leoList = DEMO_LISTS.demo;
  const supabaseConfigured = isSupabaseConfigured();

  const [authLoading, setAuthLoading] = useState(supabaseConfigured);
  const [syncingDraftSlug, setSyncingDraftSlug] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deepLink, setDeepLink] = useState<{
    listId: string | null;
    giftId: string | null;
  } | null>(null);
  const [parentProfile, setParentProfile] = useState<ParentProfile | null>(null);
  const [supabaseLists, setSupabaseLists] = useState<SupabaseParentList[]>([]);
  const [demoListState, setDemoListState] = useState<SupabaseParentList>(() =>
    buildDemoParentList()
  );
  const [showDemoLists, setShowDemoLists] = useState(false);

  const localLists = useSyncExternalStore(
    subscribePublishedLists,
    getClientPublishedListsSnapshot,
    getServerPublishedListsSnapshot
  );

  useEffect(() => {
    let active = true;
    async function loadSupabaseDashboard() {
      const profile = await fetchCurrentParentProfile();
      if (!active) return;
      if (supabaseConfigured && !profile) {
        const nextUrl =
          typeof window !== "undefined"
            ? `${window.location.pathname}${window.location.search}`
            : "/dashboard";
        router.replace(`/login?next=${encodeURIComponent(nextUrl)}`);
        return;
      }
      const lists = profile ? await fetchParentSupabaseLists() : [];
      if (!active) return;
      setParentProfile(profile);
      setSupabaseLists(lists);
      setAuthLoading(false);
    }
    void loadSupabaseDashboard();
    return () => {
      active = false;
    };
  }, [router, supabaseConfigured]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const upgradeStatus = params.get("upgrade") ?? params.get("pass");
    const upgradeTier = params.get("tier");
    const listParam = params.get("list")?.trim() || null;
    const giftParam = params.get("gift")?.trim() || null;

    if (upgradeStatus !== "success" && upgradeStatus !== "cancelled") {
      if (!listParam && !giftParam) return;
      params.delete("list");
      params.delete("gift");
      const query = params.toString();
      const cleanUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", cleanUrl);
      const deepFrameId = window.requestAnimationFrame(() => {
        setDeepLink({ listId: listParam, giftId: giftParam });
      });
      return () => {
        window.cancelAnimationFrame(deepFrameId);
      };
    }

    params.delete("upgrade");
    params.delete("pass");
    params.delete("tier");
    params.delete("list");
    params.delete("gift");
    params.delete("session_id");
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    window.history.replaceState({}, "", nextUrl);

    const tierLabel =
      upgradeTier === "radar_pack"
        ? "Pack Radar Prix IA"
        : upgradeTier === "event_pack"
          ? "Pack Fête Clé-en-Main"
          : "Pack Complet";

    const frameId = window.requestAnimationFrame(() => {
      if (listParam || giftParam) {
        setDeepLink({ listId: listParam, giftId: giftParam });
      }
      setNotice(
        upgradeStatus === "success"
          ? `${tierLabel} activé ✓ Vos nouvelles fonctionnalités sont prêtes sur votre liste.`
          : "Paiement annulé : aucun montant n'a été débité."
      );
    });

    if (upgradeStatus !== "success") {
      return () => {
        window.cancelAnimationFrame(frameId);
      };
    }

    let cancelled = false;
    const refreshAfterWebhook = async () => {
      const lists = await fetchParentSupabaseLists();
      if (!cancelled) {
        setSupabaseLists(lists);
      }
    };
    const timer1 = window.setTimeout(() => void refreshAfterWebhook(), 2000);
    const timer2 = window.setTimeout(() => void refreshAfterWebhook(), 5500);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
    };
  }, []);

  const refreshSupabaseData = async () => {
    const lists = await fetchParentSupabaseLists();
    setSupabaseLists(lists);
  };

  const handlePublishLocalDraft = async (draft: PublishedListPayload) => {
    setSyncingDraftSlug(draft.slug);
    try {
      const result = await savePublishedList(draft);
      if (result.mode === "supabase") {
        removeLocalPublishedList(draft.slug);
        await refreshSupabaseData();
        setNotice(`Liste « ${draft.title} » publiée dans votre compte ✓`);
      } else {
        setNotice(
          "Impossible de synchroniser le brouillon avec Supabase pour le moment."
        );
      }
    } finally {
      setSyncingDraftSlug(null);
    }
  };

  const displayName =
    parentProfile?.fullName || parentProfile?.email || leoList.parentName;
  const hasRealLists = supabaseLists.length > 0;
  const shouldDisplayDemo = supabaseConfigured
    ? showDemoLists
    : !hasRealLists || showDemoLists;

  // KPIs V2 : Réservations / Offerts, Économies IA repérées, Listes & Pass actifs
  const kpiMetrics = useMemo(() => {
    const sourceLists = hasRealLists
      ? supabaseLists
      : shouldDisplayDemo
        ? [demoListState]
        : [];
    let totalGiftsCount = 0;
    let takenGiftsCount = 0;
    let purchasedGiftsCount = 0;
    let comparedGiftsCount = 0;
    let totalSavingsEuros = 0;
    let premiumListsCount = 0;

    for (const list of sourceLists) {
      if (list.isPremium || list.premiumTier !== "free") premiumListsCount += 1;
      for (const gift of list.gifts) {
        totalGiftsCount += 1;
        if (
          gift.status === "reserved" ||
          gift.status === "purchased" ||
          gift.status === "funded"
        ) {
          takenGiftsCount += 1;
        }
        if (gift.status === "purchased") {
          purchasedGiftsCount += 1;
        }
        if (gift.offersUpdatedAt || gift.comparedOffers.length > 0) {
          comparedGiftsCount += 1;
        }
        if (
          typeof gift.bestPriceEuros === "number" &&
          gift.bestPriceEuros > 0 &&
          gift.bestPriceEuros < gift.price - 0.01
        ) {
          totalSavingsEuros += gift.price - gift.bestPriceEuros;
        }
      }
    }

    const completionPct =
      totalGiftsCount > 0
        ? Math.round((takenGiftsCount / totalGiftsCount) * 100)
        : 0;

    return {
      listsCount: sourceLists.length,
      premiumListsCount,
      totalGiftsCount,
      takenGiftsCount,
      purchasedGiftsCount,
      comparedGiftsCount,
      totalSavingsEuros: Math.round(totalSavingsEuros * 100) / 100,
      completionPct,
    };
  }, [hasRealLists, shouldDisplayDemo, supabaseLists, demoListState]);

  if (authLoading) {
    return (
      <div className="mx-auto flex w-full max-w-5xl items-center justify-center px-4 py-20 text-sm text-muted">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-forest" />
        Vérification de votre espace parent...
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-10 sm:px-8 sm:py-12">
      {/* En-tête Espace Parent */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-cream-dark pb-6">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-terracotta">
            Espace Parent {parentProfile ? `• ${parentProfile.email}` : ""}
          </span>
          <h1 className="mt-1 font-serif text-3xl font-bold text-ink">
            Bonjour {displayName}
          </h1>
          <p className="mt-1 text-sm text-muted">
            Pilotez vos listes anti-doublon, suivez les réservations de vos
            proches et comparez les meilleurs prix par IA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/dashboard/compte"
            className="inline-flex items-center gap-2 rounded-sm border border-outline-variant bg-white px-4 py-3 text-sm font-semibold text-ink shadow-2xs transition-colors duration-state-change hover:border-forest hover:bg-cream"
          >
            <UserCog className="h-4 w-4 text-forest" />
            <span>Mon compte &amp; Adresse</span>
          </Link>

          <Link
            href="/dashboard/nouvelle-liste"
            className="inline-flex items-center gap-2 rounded-sm bg-forest px-6 py-3 text-sm font-semibold text-white transition-opacity duration-state-change hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            <span>Créer une nouvelle liste</span>
          </Link>
        </div>
      </div>

      {/* Bandeau KPI V2 */}
      <section
        aria-label="Indicateurs clés du tableau de bord"
        className="grid gap-4 sm:grid-cols-3"
      >
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-forest/30 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-forest-ink">
              Réservations &amp; Offerts
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-forest-soft text-forest">
              <GiftIcon className="h-4 w-4" />
            </span>
          </div>
          <div>
            <p className="font-serif text-3xl font-bold tabular-nums text-ink">
              {kpiMetrics.takenGiftsCount} / {kpiMetrics.totalGiftsCount}
              <span className="ml-2 text-sm font-semibold text-muted">
                cadeaux bloqués
              </span>
            </p>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-cream-dark">
              <div
                className="h-full rounded-full bg-forest transition-all duration-progress-fill ease-progress-fill"
                style={{ width: `${kpiMetrics.completionPct}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-muted">
              {kpiMetrics.purchasedGiftsCount} confirmé(s) offert(s) •{" "}
              {Math.max(
                0,
                kpiMetrics.totalGiftsCount - kpiMetrics.takenGiftsCount
              )}{" "}
              encore disponible(s)
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-cream-dark bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-terracotta">
              Économies IA repérées
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-terracotta-soft text-terracotta">
              <Tag className="h-4 w-4" />
            </span>
          </div>
          <div>
            <p className="font-serif text-3xl font-bold tabular-nums text-ink">
              {kpiMetrics.totalSavingsEuros > 0
                ? `-${formatEuro(kpiMetrics.totalSavingsEuros)}`
                : "0,00 €"}
            </p>
            <p className="mt-2 text-xs text-muted">
              <strong className="font-semibold text-ink">
                {kpiMetrics.comparedGiftsCount} / {kpiMetrics.totalGiftsCount}
              </strong>{" "}
              cadeau(x) comparé(s) sur les marchands français
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-cream-dark bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">
              Pass Liste Magique
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-amber-100 text-amber-800">
              {kpiMetrics.premiumListsCount > 0 ? (
                <Crown className="h-4 w-4" />
              ) : (
                <Sparkles className="h-4 w-4 text-forest" />
              )}
            </span>
          </div>
          <div>
            <p className="font-serif text-3xl font-bold tabular-nums text-ink">
              {kpiMetrics.premiumListsCount} / {kpiMetrics.listsCount}
              <span className="ml-2 text-sm font-semibold text-muted">
                liste(s) Premium
              </span>
            </p>
            <p className="mt-2 text-xs text-muted">
              {kpiMetrics.premiumListsCount > 0
                ? "Veille prix 06h & comparateur illimité actifs"
                : "Plan Gratuit actif (2 générations IA + 1 comparateur offert)"}
            </p>
          </div>
        </div>
      </section>

      {notice && (
        <div className="flex animate-fade-up items-center justify-between gap-3 rounded-xl border border-forest/30 bg-forest-soft px-4 py-3 text-sm font-semibold text-forest-ink">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs underline"
          >
            Fermer
          </button>
        </div>
      )}

      {/* Section Principale Pleine Largeur */}
      <section className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-2xl font-bold text-ink">
            Mes listes en cours ({hasRealLists ? supabaseLists.length : localLists.length})
          </h2>
          <button
            type="button"
            onClick={() => setShowDemoLists((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-sm border border-outline-variant bg-white px-3 py-1.5 text-xs font-semibold text-muted hover:border-forest hover:text-ink"
          >
            <Eye className="h-3.5 w-3.5" />
            {showDemoLists
              ? "Masquer l'exemple démo"
              : "Afficher l'exemple démo"}
          </button>
        </div>

        {supabaseLists.map((sbList) => (
          <ParentListCard
            key={sbList.id}
            list={sbList}
            onRefresh={refreshSupabaseData}
            onNotice={setNotice}
            initialFocusGiftId={
              deepLink && (!deepLink.listId || deepLink.listId === sbList.id)
                ? deepLink.giftId
                : null
            }
            onConsumedDeepLink={() => setDeepLink(null)}
          />
        ))}

        {/* Brouillons locaux en attente de publication */}
        {!hasRealLists &&
          localLists.map((created) => {
            const totalTarget = created.gifts.reduce((s, g) => s + g.price, 0);
            const isSyncing = syncingDraftSlug === created.slug;
            return (
              <article
                key={created.id}
                className="flex flex-col gap-3 rounded-2xl border border-forest/40 bg-white p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-forest-soft px-3 py-1 text-xs font-semibold text-forest">
                      Brouillon local prêt à publier • {created.occasion}
                    </span>
                    <h3 className="mt-2 font-serif text-xl font-bold text-ink">
                      {created.title}
                    </h3>
                    <p className="text-sm text-muted">
                      {created.gifts.length} cadeau(x)
                      {created.shippingAddress.city
                        ? ` • Ville : ${created.shippingAddress.city}`
                        : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="font-serif text-xl font-bold tabular-nums text-forest">
                      0 / {created.gifts.length} réservés
                    </span>
                    <p className="text-xs tabular-nums text-muted">
                      Indicatif : {formatEuro(totalTarget)}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void handlePublishLocalDraft(created)}
                    className="inline-flex items-center gap-2 rounded-sm bg-terracotta px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {isSyncing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>
                      {isSyncing
                        ? "Publication en cours..."
                        : "Publier maintenant dans mon compte →"}
                    </span>
                  </button>
                  <Link
                    href="/liste/demo"
                    className="rounded-sm border border-forest bg-forest-soft/50 px-4 py-2 text-xs font-semibold text-forest hover:bg-forest hover:text-white"
                  >
                    Voir l&apos;exemple invité →
                  </Link>
                </div>
              </article>
            );
          })}

        {!hasRealLists && localLists.length === 0 && !shouldDisplayDemo && (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-cream-dark bg-white px-6 py-12 text-center shadow-2xs">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-forest-soft text-forest">
              <GiftIcon className="h-6 w-6" />
            </span>
            <div className="max-w-md space-y-1.5">
              <h3 className="font-serif text-2xl font-bold text-ink">
                Vous n&apos;avez pas encore de liste active
              </h3>
              <p className="text-sm text-muted">
                Laissez notre Personal Shopper IA composer une sélection
                sur-mesure pour votre enfant ou ajoutez vos propres liens
                produits en 2 minutes.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Link
                href="/dashboard/nouvelle-liste"
                className="inline-flex items-center gap-2 rounded-sm bg-forest px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95"
              >
                <Plus className="h-4 w-4" />
                <span>Créer ma première liste gratuite</span>
              </Link>
              <button
                type="button"
                onClick={() => setShowDemoLists(true)}
                className="inline-flex items-center gap-1.5 rounded-sm border border-outline-variant bg-cream px-4 py-2.5 text-xs font-semibold text-ink hover:border-forest"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Afficher un exemple interactif</span>
              </button>
            </div>
          </div>
        )}

        {shouldDisplayDemo && (
          <ParentListCard
            list={demoListState}
            isDemo
            onDemoChange={setDemoListState}
            onRefresh={async () => {}}
            onNotice={setNotice}
          />
        )}
      </section>
    </div>
  );
}
