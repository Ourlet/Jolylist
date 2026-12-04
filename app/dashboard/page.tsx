"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
import { ListSummaryCard } from "@/components/ListSummaryCard";
import { DEMO_LISTS } from "@/lib/mock-data";
import { buildDemoParentList } from "@/lib/parent-demo";
import {
  fetchCurrentParentProfile,
  fetchParentSupabaseLists,
  getClientPublishedListsSnapshot,
  getServerPublishedListsSnapshot,
  getSupabaseClient,
  isSupabaseConfigured,
  loadLocalPublishedLists,
  removeLocalPublishedList,
  savePublishedList,
  subscribePublishedLists,
  type ParentProfile,
  type PublishedListPayload,
  type SupabaseParentList,
} from "@/lib/supabase";
import { formatEuro } from "@/lib/utils";

export default function DashboardPage() {
  const router = useRouter();
  const leoList = DEMO_LISTS.demo;
  const supabaseConfigured = isSupabaseConfigured();

  const [authLoading, setAuthLoading] = useState(supabaseConfigured);
  const [syncingDraftSlug, setSyncingDraftSlug] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [parentProfile, setParentProfile] = useState<ParentProfile | null>(
    null
  );
  const [supabaseLists, setSupabaseLists] = useState<SupabaseParentList[]>([]);
  const [demoListState] = useState<SupabaseParentList>(() =>
    buildDemoParentList()
  );
  const [showDemoLists, setShowDemoLists] = useState(false);
  const autoSyncedRef = useRef(false);

  const localLists = useSyncExternalStore(
    subscribePublishedLists,
    getClientPublishedListsSnapshot,
    getServerPublishedListsSnapshot
  );

  // Rétrocompatibilité deep-links (?list=<id>&gift=...&upgrade=...) -> /dashboard/liste/[id]
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const listParam = params.get("list")?.trim();
    if (!listParam) return;
    params.delete("list");
    const forwardQuery = params.toString();
    router.replace(
      `/dashboard/liste/${encodeURIComponent(listParam)}${forwardQuery ? `?${forwardQuery}` : ""}`
    );
  }, [router]);

  useEffect(() => {
    let active = true;
    async function loadSupabaseDashboard() {
      const sbClient = getSupabaseClient();
      if (supabaseConfigured && sbClient && typeof window !== "undefined") {
        const currentParams = new URLSearchParams(window.location.search);
        const authCode = currentParams.get("code")?.trim();
        if (authCode) {
          try {
            await sbClient.auth.exchangeCodeForSession(authCode);
          } catch {
            // Laisser la vérification de session ci-dessous prendre le relais
          }
          currentParams.delete("code");
          const cleanQuery = currentParams.toString();
          window.history.replaceState(
            {},
            "",
            `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ""}${window.location.hash}`
          );
        }
      }

      let profile = await fetchCurrentParentProfile();
      if (!active) return;

      // Si l'utilisateur arrive d'un lien de confirmation contenant #access_token=,
      // laisser à Supabase quelques millisecondes pour hydrater la session avant de rediriger.
      if (
        supabaseConfigured &&
        !profile &&
        sbClient &&
        typeof window !== "undefined" &&
        window.location.hash.includes("access_token=")
      ) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            sub.subscription.unsubscribe();
            window.clearTimeout(timer);
            resolve();
          };
          const { data: sub } = sbClient.auth.onAuthStateChange(
            (event, session) => {
              if (
                session &&
                (event === "SIGNED_IN" || event === "INITIAL_SESSION")
              ) {
                finish();
              }
            }
          );
          const timer = window.setTimeout(finish, 1500);
        });
        if (!active) return;
        profile = await fetchCurrentParentProfile();
        if (!active) return;
      }

      if (supabaseConfigured && !profile) {
        const nextUrl =
          typeof window !== "undefined"
            ? `${window.location.pathname}${window.location.search}`
            : "/dashboard";
        router.replace(`/login?next=${encodeURIComponent(nextUrl)}`);
        return;
      }

      let lists = profile ? await fetchParentSupabaseLists() : [];
      if (!active) return;

      // Synchronisation automatique silencieuse d'éventuels brouillons localStorage
      // (sans jamais dupliquer une liste déjà présente en base).
      if (profile && !autoSyncedRef.current) {
        autoSyncedRef.current = true;
        const drafts = loadLocalPublishedLists();
        if (drafts.length > 0) {
          let didSync = false;
          const normalizedAccountEmail = profile.email.trim().toLowerCase();

          for (const draft of drafts) {
            const draftSlugLower = draft.slug.trim().toLowerCase();
            const draftTitleLower = draft.title.trim().toLowerCase();
            const alreadyInDb = lists.some(
              (sbList) =>
                sbList.slug.trim().toLowerCase() === draftSlugLower ||
                (sbList.title.trim().toLowerCase() === draftTitleLower &&
                  sbList.occasion === draft.occasion)
            );

            if (alreadyInDb) {
              removeLocalPublishedList(draft.slug);
              continue;
            }

            const draftEmailLower = (draft.parentEmail ?? "").trim().toLowerCase();
            if (
              normalizedAccountEmail &&
              draftEmailLower &&
              draftEmailLower === normalizedAccountEmail
            ) {
              const syncResult = await savePublishedList(draft);
              if (syncResult.mode === "supabase" && !syncResult.error) {
                removeLocalPublishedList(draft.slug);
                didSync = true;
              }
            }
          }

          if (!active) return;
          if (didSync) {
            lists = await fetchParentSupabaseLists();
            if (!active) return;
            setNotice("Ta liste en attente a été synchronisée sur ton compte ✓");
          }
        }
      }

      setParentProfile(profile);
      setSupabaseLists(lists);
      setAuthLoading(false);
    }
    void loadSupabaseDashboard();
    return () => {
      active = false;
    };
  }, [router, supabaseConfigured]);

  const handlePublishLocalDraft = async (draft: PublishedListPayload) => {
    const accountEmail = (parentProfile?.email ?? "").trim().toLowerCase();
    const draftEmail = (draft.parentEmail ?? "").trim().toLowerCase();
    if (
      supabaseConfigured &&
      (!accountEmail || !draftEmail || draftEmail !== accountEmail)
    ) {
      setNotice("Ce brouillon appartient à un autre compte.");
      return;
    }

    setSyncingDraftSlug(draft.slug);
    try {
      const result = await savePublishedList(draft);
      if (result.mode === "supabase" && !result.error) {
        removeLocalPublishedList(draft.slug);
        const lists = await fetchParentSupabaseLists();
        setSupabaseLists(lists);
        setNotice(`Liste « ${draft.title} » publiée sur ton compte ✓`);
      } else {
        setNotice(
          result.error ||
            "Impossible d'enregistrer ce brouillon pour le moment. Réessaie dans un instant."
        );
      }
    } finally {
      setSyncingDraftSlug(null);
    }
  };

  const visibleLocalLists = useMemo(() => {
    if (!supabaseConfigured) return localLists;
    const accountEmail = (parentProfile?.email ?? "").trim().toLowerCase();
    if (!accountEmail) return [];
    return localLists.filter(
      (draft) => (draft.parentEmail ?? "").trim().toLowerCase() === accountEmail
    );
  }, [localLists, parentProfile?.email, supabaseConfigured]);

  const displayName =
    parentProfile?.fullName || parentProfile?.email || leoList.parentName;
  const hasRealLists = supabaseLists.length > 0;
  const shouldDisplayDemo = supabaseConfigured
    ? showDemoLists
    : !hasRealLists || showDemoLists;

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
      if (list.isPremium || list.premiumTier !== "free") {
        premiumListsCount += 1;
      }
      for (const gift of list.gifts) {
        totalGiftsCount += 1;
        if (
          gift.status === "reserved" ||
          gift.status === "purchased" ||
          gift.status === "funded" ||
          gift.status === "funding"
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
        Chargement de ton espace...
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
            Retrouve toutes tes listes en un coup d&apos;œil et ouvre celle de
            ton choix pour la gérer.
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
            onClick={() =>
              window.dispatchEvent(new Event("cadeaubot:new-list-reset"))
            }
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
              Cadeaux réservés &amp; offerts
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-forest-soft text-forest">
              <GiftIcon className="h-4 w-4" />
            </span>
          </div>
          <div>
            <p className="font-serif text-3xl font-bold tabular-nums text-ink">
              {kpiMetrics.takenGiftsCount} / {kpiMetrics.totalGiftsCount}
              <span className="ml-2 text-sm font-semibold text-muted">
                cadeaux déjà pris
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
            <span className="text-xs font-bold uppercase tracking-wider text-forest-ink">
              Économies repérées
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-forest-soft text-forest">
              <Tag className="h-4 w-4" />
            </span>
          </div>
          <div>
            <p className="font-serif text-2xl font-bold tabular-nums text-forest sm:text-3xl">
              {formatEuro(kpiMetrics.totalSavingsEuros)} économisés
            </p>
            <p className="mt-2 text-xs text-muted">
              <strong className="font-semibold text-ink">
                {kpiMetrics.comparedGiftsCount} / {kpiMetrics.totalGiftsCount}
              </strong>{" "}
              cadeau(x) comparé(s) en ligne
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-cream-dark bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">
              TES OPTIONS ACTIVES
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
            <p className="font-serif text-2xl font-bold tabular-nums text-ink sm:text-3xl">
              {kpiMetrics.premiumListsCount} / {kpiMetrics.listsCount}
              <span className="ml-2 text-sm font-semibold text-muted">
                listes avec Pass actif
              </span>
            </p>
            <p className="mt-2 text-xs text-muted">
              {kpiMetrics.premiumListsCount > 0
                ? "Radar Prix & Pack Fête actifs selon tes listes."
                : "Formule gratuite • Participations directes à 0 % de frais"}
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

      {/* Hub Master : grille responsive 2 à 3 colonnes de cartes résumées */}
      <section className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-2xl font-bold text-ink">
            Mes listes (
            {hasRealLists
              ? supabaseLists.length
              : localLists.length + (shouldDisplayDemo ? 1 : 0)}
            )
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

        {(hasRealLists || shouldDisplayDemo) && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {supabaseLists.map((sbList) => (
              <ListSummaryCard
                key={sbList.id}
                list={sbList}
                onNotice={setNotice}
              />
            ))}
            {shouldDisplayDemo && (
              <ListSummaryCard
                list={demoListState}
                isDemo
                onNotice={setNotice}
              />
            )}
          </div>
        )}

        {/* Brouillons locaux en attente de synchronisation */}
        {!hasRealLists && visibleLocalLists.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleLocalLists.map((created) => {
              const totalTarget = created.gifts.reduce(
                (s, g) => s + g.price,
                0
              );
              const isSyncing = syncingDraftSlug === created.slug;
              return (
                <article
                  key={created.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-forest/40 bg-white p-5 shadow-2xs"
                >
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-forest-soft px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                      Brouillon local • {created.occasion}
                    </span>
                    <h3 className="mt-2 font-serif text-xl font-bold text-ink">
                      {created.title}
                    </h3>
                    <p className="mt-1 text-xs text-muted">
                      {created.gifts.length} cadeau(x) •{" "}
                      {formatEuro(totalTarget)}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void handlePublishLocalDraft(created)}
                    className="inline-flex items-center justify-center gap-2 rounded-sm bg-terracotta px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {isSyncing && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    <span>
                      {isSyncing
                        ? "Publication..."
                        : "Publier dans mon compte →"}
                    </span>
                  </button>
                </article>
              );
            })}
          </div>
        )}

        {!hasRealLists && visibleLocalLists.length === 0 && !shouldDisplayDemo && (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-cream-dark bg-white px-6 py-12 text-center shadow-2xs">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-forest-soft text-forest">
              <GiftIcon className="h-6 w-6" />
            </span>
            <div className="max-w-md space-y-1.5">
              <h3 className="font-serif text-2xl font-bold text-ink">
                Tu n&apos;as pas encore de liste active
              </h3>
              <p className="text-sm text-muted">
                Crée ta liste sur mesure en 2 minutes et partage-la gratuitement
                avec tes proches.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Link
                href="/dashboard/nouvelle-liste"
                onClick={() =>
                  window.dispatchEvent(new Event("cadeaubot:new-list-reset"))
                }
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
      </section>
    </div>
  );
}
