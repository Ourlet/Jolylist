"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import {
  normalizeGiftKey,
  useGiftSelection,
} from "@/components/GiftSelectionProvider";
import { trackEvent } from "@/lib/analytics";
import { isRealGuestListPathname } from "@/lib/auth-helpers";
import { EDITORIAL_IMAGES } from "@/lib/mock-data";
import {
  addGiftToSupabaseList,
  fetchParentSupabaseLists,
  getSupabaseClient,
  type SupabaseParentList,
} from "@/lib/supabase";
import { formatEuro } from "@/lib/utils";

const NEW_LIST_OPTION = "__new_list__";

function resolveSafePrice(value: number | null | undefined): number {
  if (typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 5000) {
    return Math.round(value * 100) / 100;
  }
  return 25;
}

export function GiftSelectionBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { items, hydrated, removeItem, clearSelection } = useGiftSelection();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [signedInUserId, setSignedInUserId] = useState<string | null>(null);
  const [parentLists, setParentLists] = useState<SupabaseParentList[]>([]);
  const [listsLoaded, setListsLoaded] = useState(false);
  const [selectedListId, setSelectedListId] = useState<string>("");
  const [isAdding, setIsAdding] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<{
    message: string;
    listId: string;
  } | null>(null);

  const isHiddenRoute =
    pathname === "/dashboard/nouvelle-liste" ||
    pathname.startsWith("/admin") ||
    isRealGuestListPathname(pathname);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    let active = true;
    void client.auth.getSession().then(({ data }) => {
      if (active) {
        setSignedInUserId(data.session?.user?.id ?? null);
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const nextId = session?.user?.id ?? null;
      setSignedInUserId(nextId);
      if (!nextId) {
        setParentLists([]);
        setListsLoaded(false);
        setSelectedListId("");
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!signedInUserId || items.length === 0 || listsLoaded || isHiddenRoute) {
      return;
    }
    let active = true;
    void fetchParentSupabaseLists()
      .then((lists) => {
        if (!active) return;
        setParentLists(lists);
        setListsLoaded(true);
        setSelectedListId((prev) => prev || lists[0]?.id || NEW_LIST_OPTION);
      })
      .catch(() => {
        if (!active) return;
        setListsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [signedInUserId, items.length, listsLoaded, isHiddenRoute]);

  useEffect(() => {
    if (!successToast) return;
    const timer = window.setTimeout(() => setSuccessToast(null), 8000);
    return () => window.clearTimeout(timer);
  }, [successToast]);

  if (!hydrated || isHiddenRoute) return null;
  if (items.length === 0 && !successToast) return null;

  const hasExistingLists = Boolean(signedInUserId) && parentLists.length > 0;
  const effectiveTargetId =
    hasExistingLists && selectedListId !== NEW_LIST_OPTION
      ? selectedListId || parentLists[0]?.id || ""
      : "";
  const isAddingToExisting = Boolean(effectiveTargetId);
  const count = items.length;
  const noun = count > 1 ? "idées sélectionnées" : "idée sélectionnée";
  const giftNoun = count > 1 ? "cadeaux" : "cadeau";

  const handleCreateNewList = () => {
    setActionError(null);
    trackEvent("guide_selection_cta_clicked", {
      count,
      mode: "new_list",
    });
    setDrawerOpen(false);
    router.push("/dashboard/nouvelle-liste?fromDraftSelection=1");
  };

  const handleAddToExistingList = async () => {
    if (!effectiveTargetId) {
      handleCreateNewList();
      return;
    }
    const targetList = parentLists.find((l) => l.id === effectiveTargetId);
    if (!targetList) {
      handleCreateNewList();
      return;
    }

    setIsAdding(true);
    setActionError(null);
    trackEvent("guide_selection_cta_clicked", {
      count,
      mode: "existing_list",
    });

    const existingTitles = new Set(
      targetList.gifts.map((g) => normalizeGiftKey(g.title))
    );
    const startPos = targetList.gifts.length;
    let addedCount = 0;
    let skippedCount = 0;
    let lastError: string | null = null;

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const normTitle = normalizeGiftKey(item.title);
      if (normTitle && existingTitles.has(normTitle)) {
        skippedCount += 1;
        continue;
      }

      const res = await addGiftToSupabaseList(targetList.id, {
        title: item.title,
        merchant: item.merchant?.trim() || "Sélection Jolylist",
        price: resolveSafePrice(item.price),
        imageUrl: item.imageUrl || EDITORIAL_IMAGES.heroGiftBox,
        externalUrl: item.externalUrl || undefined,
        ean: item.ean ?? null,
        category: item.category?.trim() || "Sélection guide",
        whyIdeal:
          item.whyIdeal?.trim() || "Idée ajoutée depuis un guide Jolylist.",
        position: startPos + addedCount,
        source: item.externalUrl ? "parent_url" : "ai_curated",
      });

      if (res.ok) {
        addedCount += 1;
        if (normTitle) existingTitles.add(normTitle);
      } else {
        lastError = res.error || "Erreur lors de l'ajout.";
      }
    }

    setIsAdding(false);

    if (lastError) {
      setActionError(
        addedCount > 0
          ? `${addedCount} cadeau(x) ajouté(s), mais une erreur est survenue : ${lastError}`
          : `Impossible d'ajouter la sélection : ${lastError}`
      );
      return;
    }

    clearSelection();
    setListsLoaded(false);
    setDrawerOpen(false);
    trackEvent("guide_selection_saved", {
      count: addedCount,
      mode: "existing_list",
    });

    const msg =
      addedCount > 0
        ? skippedCount > 0
          ? `${addedCount} ${addedCount > 1 ? "cadeaux ajoutés" : "cadeau ajouté"} à « ${targetList.title} » (${skippedCount} déjà présent${skippedCount > 1 ? "s" : ""}).`
          : `${addedCount} ${addedCount > 1 ? "cadeaux ajoutés" : "cadeau ajouté"} à « ${targetList.title} ».`
        : `Tous ces cadeaux étaient déjà présents dans « ${targetList.title} ».`;

    setSuccessToast({
      message: msg,
      listId: targetList.id,
    });
  };

  return (
    <>
      {/* Espace réservé pour ne jamais masquer le footer ni le dernier CTA des guides */}
      <div aria-hidden="true" className="h-24 sm:h-20" />

      {successToast && items.length === 0 ? (
        <div
          role="status"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-forest/20 bg-white/95 px-4 py-3 shadow-lg backdrop-blur sm:px-6"
        >
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-xs font-medium text-ink sm:text-sm">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-forest"
                aria-hidden="true"
              />
              <span>{successToast.message}</span>
            </p>
            <div className="flex items-center gap-3">
              <Link
                href={`/dashboard/liste/${successToast.listId}`}
                className="inline-flex items-center gap-1 rounded-full bg-forest px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-95"
              >
                Voir ma liste
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => setSuccessToast(null)}
                aria-label="Fermer la notification"
                className="cursor-pointer rounded-full p-1 text-muted transition hover:bg-cream hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-cream-dark bg-white/95 shadow-lg backdrop-blur">
          {/* Tiroir pliable vers le haut */}
          {drawerOpen && (
            <div className="border-b border-cream-dark bg-cream/60 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="mx-auto flex max-h-[70dvh] max-w-5xl flex-col gap-3 overflow-hidden">
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-ink">
                    Ta sélection ({count})
                  </p>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        clearSelection();
                        setDrawerOpen(false);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-muted transition hover:text-terracotta-ink"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Tout vider
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerOpen(false)}
                      aria-label="Fermer la sélection"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-cream-dark bg-white px-2 py-0.5 text-xs font-medium text-muted transition hover:text-ink"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Fermer
                    </button>
                  </div>
                </div>

                {hasExistingLists && (
                  <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                    <label
                      htmlFor="draft-target-list"
                      className="text-xs font-medium text-ink"
                    >
                      Ajouter vers :
                    </label>
                    <select
                      id="draft-target-list"
                      value={selectedListId || parentLists[0]?.id || NEW_LIST_OPTION}
                      onChange={(e) => setSelectedListId(e.target.value)}
                      className="rounded-lg border border-cream-dark bg-white px-3 py-1.5 text-xs font-medium text-ink focus:border-forest focus:outline-none"
                    >
                      {parentLists.map((list) => (
                        <option key={list.id} value={list.id}>
                          {list.title} ({list.giftsCount} article
                          {list.giftsCount > 1 ? "s" : ""})
                        </option>
                      ))}
                      <option value={NEW_LIST_OPTION}>
                        + Créer une nouvelle liste
                      </option>
                    </select>
                  </div>
                )}

                <ul className="min-h-0 max-h-[45dvh] flex-1 divide-y divide-cream-dark/70 overflow-y-auto overscroll-contain rounded-xl border border-cream-dark bg-white">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs sm:text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-ink">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-muted">
                          {item.merchant || item.category || "Idée sélectionnée"}
                          {typeof item.price === "number"
                            ? ` • ~${formatEuro(item.price)}`
                            : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        aria-label={`Retirer ${item.title}`}
                        className="cursor-pointer rounded-full p-1.5 text-muted transition hover:bg-cream hover:text-terracotta-ink"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>

                {actionError && (
                  <p className="shrink-0 rounded-lg bg-terracotta-soft px-3 py-2 text-xs font-medium text-terracotta-ink">
                    {actionError}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Barre compacte 1 ligne sur mobile */}
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-3">
            <button
              type="button"
              onClick={() => setDrawerOpen((prev) => !prev)}
              aria-expanded={drawerOpen}
              className="flex min-w-0 cursor-pointer items-center gap-2 rounded-full border border-cream-dark bg-cream/70 px-3 py-1.5 text-left text-xs font-semibold text-ink transition hover:border-forest/40 sm:px-3.5 sm:text-sm"
            >
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest text-[11px] font-bold text-white">
                {count}
              </span>
              <span className="truncate">
                <span className="sm:hidden">
                  {count} {count > 1 ? "idées" : "idée"}
                </span>
                <span className="hidden sm:inline">
                  {count} {noun}
                </span>
              </span>
              {drawerOpen ? (
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-muted"
                  aria-hidden="true"
                />
              ) : (
                <ChevronUp
                  className="h-4 w-4 shrink-0 text-muted"
                  aria-hidden="true"
                />
              )}
            </button>

            <div className="flex shrink-0 items-center gap-2">
              {hasExistingLists && (
                <select
                  aria-label="Liste cible"
                  value={selectedListId || parentLists[0]?.id || NEW_LIST_OPTION}
                  onChange={(e) => setSelectedListId(e.target.value)}
                  className="hidden max-w-[200px] rounded-full border border-cream-dark bg-white px-3 py-2 text-xs font-medium text-ink focus:border-forest focus:outline-none md:block"
                >
                  {parentLists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.title}
                    </option>
                  ))}
                  <option value={NEW_LIST_OPTION}>+ Nouvelle liste</option>
                </select>
              )}

              <button
                type="button"
                disabled={isAdding}
                onClick={
                  isAddingToExisting
                    ? () => void handleAddToExistingList()
                    : handleCreateNewList
                }
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-terracotta px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-95 disabled:opacity-60 sm:px-5 sm:py-2.5 sm:text-sm"
              >
                {isAdding ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Ajout…</span>
                  </>
                ) : isAddingToExisting ? (
                  <>
                    <ShoppingBag
                      className="hidden h-4 w-4 sm:inline"
                      aria-hidden="true"
                    />
                    <span className="sm:hidden">Ajouter ({count})</span>
                    <span className="hidden sm:inline">
                      Ajouter ces {count} {giftNoun}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    <span className="sm:hidden">
                      Créer ma liste ({count})
                    </span>
                    <span className="hidden sm:inline">
                      Créer ma liste avec ces {count} {giftNoun}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
