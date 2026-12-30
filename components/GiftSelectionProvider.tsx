"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export const DRAFT_SELECTION_STORAGE_KEY = "jolylist_draft_selection";
const MAX_DRAFT_ITEMS = 40;

export interface DraftSelectedGift {
  id: string;
  title: string;
  price?: number | null;
  category?: string | null;
  merchant?: string | null;
  externalUrl?: string | null;
  imageUrl?: string | null;
  whyIdeal?: string | null;
  ean?: string | null;
  sourceGuideSlug: string;
  occasion?: "Noël" | "Anniversaire" | "Naissance" | null;
  age?: number | null;
}

export function normalizeGiftKey(title: string): string {
  return String(title || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function sanitizeDraftItem(raw: unknown): DraftSelectedGift | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === "string" ? obj.id.trim().slice(0, 180) : "";
  const title =
    typeof obj.title === "string" ? obj.title.trim().slice(0, 160) : "";
  const sourceGuideSlug =
    typeof obj.sourceGuideSlug === "string"
      ? obj.sourceGuideSlug.trim().slice(0, 140)
      : "guide";
  if (!id || !title) return null;

  const rawPrice =
    typeof obj.price === "number"
      ? obj.price
      : typeof obj.price === "string"
        ? Number.parseFloat(obj.price.replace(",", "."))
        : Number.NaN;
  const price =
    Number.isFinite(rawPrice) && rawPrice >= 1 && rawPrice <= 5000
      ? Math.round(rawPrice * 100) / 100
      : null;

  const rawOccasion = obj.occasion;
  const occasion: DraftSelectedGift["occasion"] =
    rawOccasion === "Noël" ||
    rawOccasion === "Anniversaire" ||
    rawOccasion === "Naissance"
      ? rawOccasion
      : null;

  const rawAge = typeof obj.age === "number" ? obj.age : Number.NaN;
  const age =
    Number.isFinite(rawAge) && rawAge >= 0 && rawAge <= 18
      ? Math.round(rawAge)
      : null;

  return {
    id,
    title,
    price,
    category:
      typeof obj.category === "string"
        ? obj.category.trim().slice(0, 70) || null
        : null,
    merchant:
      typeof obj.merchant === "string"
        ? obj.merchant.trim().slice(0, 70) || null
        : null,
    externalUrl:
      typeof obj.externalUrl === "string" &&
      obj.externalUrl.trim().startsWith("https://")
        ? obj.externalUrl.trim().slice(0, 1024)
        : null,
    imageUrl:
      typeof obj.imageUrl === "string" &&
      obj.imageUrl.trim().startsWith("https://")
        ? obj.imageUrl.trim().slice(0, 1024)
        : null,
    whyIdeal:
      typeof obj.whyIdeal === "string"
        ? obj.whyIdeal.trim().slice(0, 320) || null
        : null,
    ean:
      typeof obj.ean === "string" && /^\d{8,14}$/.test(obj.ean.trim())
        ? obj.ean.trim()
        : null,
    sourceGuideSlug,
    occasion,
    age,
  };
}

export function readDraftSelectionFromStorage(): DraftSelectedGift[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(DRAFT_SELECTION_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seenIds = new Set<string>();
    const seenTitles = new Set<string>();
    const clean: DraftSelectedGift[] = [];
    for (const entry of parsed) {
      const item = sanitizeDraftItem(entry);
      if (!item) continue;
      const tKey = normalizeGiftKey(item.title);
      if (seenIds.has(item.id) || (tKey && seenTitles.has(tKey))) continue;
      seenIds.add(item.id);
      if (tKey) seenTitles.add(tKey);
      clean.push(item);
      if (clean.length >= MAX_DRAFT_ITEMS) break;
    }
    return clean;
  } catch {
    return [];
  }
}

function writeDraftSelectionToStorage(items: DraftSelectedGift[]): void {
  if (typeof window === "undefined") return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(DRAFT_SELECTION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(
        DRAFT_SELECTION_STORAGE_KEY,
        JSON.stringify(items.slice(0, MAX_DRAFT_ITEMS))
      );
    }
  } catch {
    // Mode privé ou quota dépassé : on conserve la sélection en mémoire
  }
}

export function clearDraftSelectionStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DRAFT_SELECTION_STORAGE_KEY);
  } catch {
    // Silencieux
  }
}

interface GiftSelectionContextValue {
  items: DraftSelectedGift[];
  hydrated: boolean;
  hasItem: (id: string, title?: string) => boolean;
  toggleItem: (item: DraftSelectedGift) => "add" | "remove";
  addMany: (newItems: DraftSelectedGift[]) => number;
  removeMany: (ids: string[]) => number;
  removeItem: (id: string) => void;
  clearSelection: () => void;
}

const GiftSelectionContext = createContext<GiftSelectionContextValue | null>(
  null
);

export function GiftSelectionProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<DraftSelectedGift[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setItems(readDraftSelectionFromStorage());
    setHydrated(true);

    const handleStorage = (event: StorageEvent) => {
      if (event.key === DRAFT_SELECTION_STORAGE_KEY) {
        setItems(readDraftSelectionFromStorage());
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const persist = useCallback((next: DraftSelectedGift[]) => {
    setItems(next);
    writeDraftSelectionToStorage(next);
  }, []);

  const hasItem = useCallback(
    (id: string, title?: string) => {
      const targetTitle = title ? normalizeGiftKey(title) : "";
      return items.some(
        (existing) =>
          existing.id === id ||
          (targetTitle.length > 0 &&
            normalizeGiftKey(existing.title) === targetTitle)
      );
    },
    [items]
  );

  const toggleItem = useCallback(
    (rawItem: DraftSelectedGift): "add" | "remove" => {
      const item = sanitizeDraftItem(rawItem);
      if (!item) return "remove";
      const targetTitle = normalizeGiftKey(item.title);
      const exists = items.some(
        (existing) =>
          existing.id === item.id ||
          (targetTitle.length > 0 &&
            normalizeGiftKey(existing.title) === targetTitle)
      );
      if (exists) {
        persist(
          items.filter(
            (existing) =>
              existing.id !== item.id &&
              !(
                targetTitle.length > 0 &&
                normalizeGiftKey(existing.title) === targetTitle
              )
          )
        );
        return "remove";
      }
      const next = [...items, item].slice(0, MAX_DRAFT_ITEMS);
      persist(next);
      return "add";
    },
    [items, persist]
  );

  const addMany = useCallback(
    (incoming: DraftSelectedGift[]): number => {
      const seenIds = new Set(items.map((i) => i.id));
      const seenTitles = new Set(
        items.map((i) => normalizeGiftKey(i.title)).filter(Boolean)
      );
      const additions: DraftSelectedGift[] = [];
      for (const raw of incoming) {
        const clean = sanitizeDraftItem(raw);
        if (!clean) continue;
        const tKey = normalizeGiftKey(clean.title);
        if (seenIds.has(clean.id) || (tKey && seenTitles.has(tKey))) continue;
        seenIds.add(clean.id);
        if (tKey) seenTitles.add(tKey);
        additions.push(clean);
        if (items.length + additions.length >= MAX_DRAFT_ITEMS) break;
      }
      if (additions.length > 0) {
        persist([...items, ...additions]);
      }
      return additions.length;
    },
    [items, persist]
  );

  const removeMany = useCallback(
    (ids: string[]): number => {
      const idSet = new Set(ids);
      const next = items.filter((existing) => !idSet.has(existing.id));
      const removed = items.length - next.length;
      if (removed > 0) {
        persist(next);
      }
      return removed;
    },
    [items, persist]
  );

  const removeItem = useCallback(
    (id: string) => {
      persist(items.filter((existing) => existing.id !== id));
    },
    [items, persist]
  );

  const clearSelection = useCallback(() => {
    persist([]);
  }, [persist]);

  const value = useMemo<GiftSelectionContextValue>(
    () => ({
      items,
      hydrated,
      hasItem,
      toggleItem,
      addMany,
      removeMany,
      removeItem,
      clearSelection,
    }),
    [
      items,
      hydrated,
      hasItem,
      toggleItem,
      addMany,
      removeMany,
      removeItem,
      clearSelection,
    ]
  );

  return (
    <GiftSelectionContext.Provider value={value}>
      {children}
    </GiftSelectionContext.Provider>
  );
}

export function useGiftSelection(): GiftSelectionContextValue {
  const ctx = useContext(GiftSelectionContext);
  if (!ctx) {
    throw new Error(
      "useGiftSelection doit être utilisé à l'intérieur de GiftSelectionProvider."
    );
  }
  return ctx;
}
