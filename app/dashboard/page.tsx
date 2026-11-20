"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bot,
  Eye,
  Gift as GiftIcon,
  Loader2,
  Plus,
  Sparkles,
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
    const fundedAmount = gift.fundedAmount ?? 0;
    const isFunded = gift.price - fundedAmount <= 0.01;
    const status = gift.agentPurchased
      ? ("purchased" as const)
      : isFunded
        ? ("funded" as const)
        : ("funding" as const);

    return {
      id: gift.id,
      position: index,
      source: "ai_curated" as const,
      title: gift.title,
      category: gift.category,
      price: gift.price,
      fundedAmount,
      merchant: gift.merchant,
      externalUrl: gift.externalUrl ?? null,
      imageUrl: gift.imageUrl,
      whyIdeal: gift.whyIdeal,
      status,
    };
  });

  const targetTotal = gifts.reduce((sum, g) => sum + g.price, 0);
  const collectedTotal = gifts.reduce((sum, g) => sum + g.fundedAmount, 0);

  return {
    id: demo.id,
    slug: "demo",
    title: demo.title,
    occasion: demo.occasion,
    eventDate: demo.eventDateLabel,
    status: "active",
    giftsCount: gifts.length,
    targetTotal,
    collectedTotal,
    bonusSavings: 0,
    gifts,
    contributions: demo.contributions.map((c) => ({
      id: c.id,
      giftId: c.giftId,
      guestName: c.guestName,
      message: c.message,
      amount: c.amount,
      createdAtLabel: c.createdAtLabel,
    })),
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
    const checkoutStatus = params.get("checkout");
    const listParam = params.get("list")?.trim() || null;
    const giftParam = params.get("gift")?.trim() || null;

    if (checkoutStatus !== "success" && checkoutStatus !== "cancelled") {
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

    params.delete("checkout");
    params.delete("scope");
    params.delete("list");
    params.delete("gift");
    params.delete("session_id");
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    window.history.replaceState({}, "", nextUrl);

    const frameId = window.requestAnimationFrame(() => {
      if (giftParam) {
        setDeepLink({ listId: listParam, giftId: giftParam });
      }
      setNotice(
        checkoutStatus === "success"
          ? "Paiement Stripe confirmé ✓ Mise à jour de la cagnotte et lancement du comparatif IA en cours..."
          : "Paiement Stripe annulé : aucun montant n'a été débité."
      );
    });

    if (checkoutStatus !== "success") {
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
        setNotice("Impossible de synchroniser le brouillon avec Supabase pour le moment.");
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

  // Agrégation des KPIs sur les listes actives (réelles ou démo)
  const kpiMetrics = useMemo(() => {
    const sourceLists = hasRealLists
      ? supabaseLists
      : shouldDisplayDemo
        ? [demoListState]
        : [];
    let totalGiftsCount = 0;
    let fundedGiftsCount = 0;
    let purchasedGiftsCount = 0;
    let readyForBotCount = 0;
    let totalCollected = 0;
    let totalTarget = 0;
    let totalContributions = 0;

    for (const list of sourceLists) {
      totalCollected += list.collectedTotal;
      totalTarget += list.targetTotal;
      totalContributions += list.contributions.length;
      for (const gift of list.gifts) {
        totalGiftsCount += 1;
        const isFunded = gift.price - gift.fundedAmount <= 0.01;
        const isPurchased = gift.status === "purchased";
        if (isFunded) fundedGiftsCount += 1;
        if (isPurchased) purchasedGiftsCount += 1;
        if (isFunded && !isPurchased) readyForBotCount += 1;
      }
    }

    const giftsCompletionPct =
      totalGiftsCount > 0
        ? Math.round((fundedGiftsCount / totalGiftsCount) * 100)
        : 0;
    const moneyCompletionPct =
      totalTarget > 0
        ? Math.min(100, Math.round((totalCollected / totalTarget) * 100))
        : 0;

    return {
      totalGiftsCount,
      fundedGiftsCount,
      purchasedGiftsCount,
      readyForBotCount,
      totalCollected,
      totalTarget,
      totalContributions,
      giftsCompletionPct,
      moneyCompletionPct,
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
            Pilotez vos listes, suivez le nombre de cadeaux financés et déclenchez
            les achats de votre Bot.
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

      {/* Bandeau KPI (Cadeaux financés en premier, Cagnotte globale, Activité Bot) */}
      <section
        aria-label="Indicateurs clés du tableau de bord"
        className="grid gap-4 sm:grid-cols-3"
      >
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-forest/30 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-forest-ink">
              Cadeaux financés
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-forest-soft text-forest">
              <GiftIcon className="h-4 w-4" />
            </span>
          </div>
          <div>
            <p className="font-serif text-3xl font-bold tabular-nums text-ink">
              {kpiMetrics.fundedGiftsCount} / {kpiMetrics.totalGiftsCount}
              <span className="ml-2 text-sm font-semibold text-muted">
                cadeaux financés
              </span>
            </p>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-cream-dark">
              <div
                className="h-full rounded-full bg-forest transition-all duration-progress-fill ease-progress-fill"
                style={{ width: `${kpiMetrics.giftsCompletionPct}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-muted">
              {kpiMetrics.readyForBotCount > 0
                ? `${kpiMetrics.readyForBotCount} cadeau(x) prêt(s) pour l'achat Bot`
                : `${kpiMetrics.totalGiftsCount - kpiMetrics.fundedGiftsCount} cadeau(x) encore à financer`}
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-cream-dark bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-terracotta">
              Progression globale
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-terracotta-soft text-terracotta">
              <Sparkles className="h-4 w-4" />
            </span>
          </div>
          <div>
            <p className="font-serif text-3xl font-bold tabular-nums text-ink">
              {formatEuro(kpiMetrics.totalCollected)}
              <span className="ml-1.5 text-base font-medium text-muted">
                / {formatEuro(kpiMetrics.totalTarget)}
              </span>
            </p>
            <p className="mt-2 text-xs text-muted">
              <strong className="font-semibold text-ink">
                {kpiMetrics.moneyCompletionPct} %
              </strong>{" "}
              du montant total • {kpiMetrics.totalContributions} participation
              {kpiMetrics.totalContributions > 1 ? "s" : ""} reçue
              {kpiMetrics.totalContributions > 1 ? "s" : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-cream-dark bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">
              Bot d&apos;achat IA
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-cream text-forest">
              <Bot className="h-4 w-4" />
            </span>
          </div>
          <div>
            <p className="font-serif text-3xl font-bold tabular-nums text-ink">
              {kpiMetrics.purchasedGiftsCount}
              <span className="ml-2 text-sm font-semibold text-muted">
                achat{kpiMetrics.purchasedGiftsCount > 1 ? "s" : ""} exécuté
                {kpiMetrics.purchasedGiftsCount > 1 ? "s" : ""}
              </span>
            </p>
            <p className="mt-2 text-xs text-muted">
              {Math.max(
                0,
                kpiMetrics.totalGiftsCount - kpiMetrics.purchasedGiftsCount
              )}{" "}
              cadeau(x) sous surveillance de prix &amp; disponibilité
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

      {/* Section Principale Pleine Largeur : Mes listes en cours */}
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

        {/* Listes réelles Supabase avec Grille/Carrousel, KPI & Suggestions IA */}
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
                      {created.gifts.length} cadeau(x) • Livraison :{" "}
                      {created.shippingAddress.city}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="font-serif text-xl font-bold tabular-nums text-forest">
                      0 / {created.gifts.length} cadeaux financés
                    </span>
                    <p className="text-xs tabular-nums text-muted">
                      Objectif : {formatEuro(totalTarget)}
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

        {/* État vide lorsque le parent connecté n'a pas encore de liste */}
        {!hasRealLists && localLists.length === 0 && !shouldDisplayDemo && (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-cream-dark bg-white px-6 py-12 text-center shadow-2xs">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-forest-soft text-forest">
              <GiftIcon className="h-6 w-6" />
            </span>
            <div className="max-w-md space-y-1.5">
              <h3 className="font-serif text-2xl font-bold text-ink">
                Vous n&apos;avez pas encore de cagnotte active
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
                <span>Créer ma première liste par IA</span>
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

        {/* Liste de démonstration exploitant le composant Grille/Carrousel et le rappel IA */}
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
