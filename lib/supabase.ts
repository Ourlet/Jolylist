import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { translateAuthError } from "@/lib/auth-helpers";
import type { ComparedOffer } from "@/lib/concierge";
import {
  isValidCoverImageUrl,
  isValidListThemePreset,
  type ListCustomizationDraft,
  type ListThemePreset,
} from "@/lib/list-themes";
import {
  EDITORIAL_IMAGES,
  type AgentLog,
  type GiftList,
  type GiftSuggestion,
  type ListOccasion,
} from "@/lib/mock-data";
import { slugifyFrench } from "@/lib/utils";

export interface ShippingAddress {
  fullName: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  phone?: string;
}

export interface PublishedListPayload {
  id: string;
  slug: string;
  title: string;
  childName: string;
  childAge: number;
  occasion: ListOccasion;
  eventDate: string;
  parentEmail: string;
  shippingAddress: ShippingAddress;
  gifts: GiftSuggestion[];
  createdAt: string;
}

const LOCAL_PUBLISHED_LISTS_KEY = "cadeaubot_published_lists_v1";

/**
 * Indique si les variables d'environnement Supabase sont renseignées.
 */
export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
    anonKey &&
    !url.includes("votre-projet") &&
    !anonKey.includes("votre-cle")
  );
}

let cachedClient: SupabaseClient | null = null;

/**
 * Retourne le client Supabase côté navigateur (ou null en mode maquette locale).
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
  }
  return cachedClient;
}

/**
 * Sauvegarde une liste publiée (Supabase si configuré, sinon fallback localStorage).
 */
export async function savePublishedList(
  payload: PublishedListPayload
): Promise<{ mode: "supabase" | "local"; slug: string; listId?: string; error?: string }> {
  const client = getSupabaseClient();

  if (client) {
    // Lorsque Supabase Auth + RLS sont branchés dans .env.local,
    // la persistance serveur utilise la session parent authentifiée.
    const { data: sessionData } = await client.auth.getSession();
    if (sessionData.session?.user) {
      const user = sessionData.session.user;
      await client.from("profiles").upsert({
        id: user.id,
        email: user.email || payload.parentEmail || "",
        full_name: payload.shippingAddress.fullName,
        shipping_street: payload.shippingAddress.street,
        shipping_postal_code: payload.shippingAddress.postalCode,
        shipping_city: payload.shippingAddress.city,
        shipping_country: payload.shippingAddress.country,
      });

      const normalizedSlug =
        slugifyFrench(payload.slug) ||
        `${slugifyFrench(payload.childName) || "liste"}-${payload.childAge}ans`;

      const { data: insertedList } = await client
        .from("lists")
        .insert({
          slug: normalizedSlug,
          parent_id: user.id,
          title: payload.title,
          occasion: payload.occasion,
          event_date: payload.eventDate || null,
          status: "active",
          shipping_address_json: payload.shippingAddress,
        })
        .select("id, slug")
        .single();

      if (insertedList) {
        const giftRows = payload.gifts.map((gift, index) => ({
          list_id: insertedList.id,
          position: index,
          source: gift.externalUrl ? "parent_url" : "ai_curated",
          title: gift.title,
          category: gift.category,
          price_cents: Math.round(gift.price * 100),
          merchant: gift.merchant,
          external_url: gift.externalUrl ?? null,
          image_url: gift.imageUrl,
          why_ideal: gift.whyIdeal,
          status: "available",
        }));

        const { error: giftsError } = await client
          .from("gifts")
          .insert(giftRows);
        if (giftsError) {
          console.error("savePublishedList gifts insert error:", giftsError.message);
          return {
            mode: "supabase",
            slug: insertedList.slug,
            listId: insertedList.id,
            error: `La liste a été créée, mais certains cadeaux n'ont pas pu être enregistrés (${giftsError.message}).`,
          };
        }
        return { mode: "supabase", slug: insertedList.slug, listId: insertedList.id };
      }
    }
  }

  // Fallback local immédiat (mode Try-before-signup sans clés externes)
  if (typeof window !== "undefined") {
    const existing = loadLocalPublishedLists();
    const updated = [
      payload,
      ...existing.filter((item) => item.slug !== payload.slug),
    ];
    window.localStorage.setItem(LOCAL_PUBLISHED_LISTS_KEY, JSON.stringify(updated));
  }

  return { mode: "local", slug: payload.slug };
}

/**
 * Charge les listes publiées en mode local (fallback sans Supabase).
 */
export function loadLocalPublishedLists(): PublishedListPayload[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_PUBLISHED_LISTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PublishedListPayload[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const EMPTY_LISTS: PublishedListPayload[] = [];
let cachedRaw: string | null = null;
let cachedParsed: PublishedListPayload[] = EMPTY_LISTS;

export function getServerPublishedListsSnapshot(): PublishedListPayload[] {
  return EMPTY_LISTS;
}

export function getClientPublishedListsSnapshot(): PublishedListPayload[] {
  if (typeof window === "undefined") return EMPTY_LISTS;
  try {
    const raw = window.localStorage.getItem(LOCAL_PUBLISHED_LISTS_KEY);
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = EMPTY_LISTS;
      return cachedParsed;
    }
    const parsed = JSON.parse(raw) as PublishedListPayload[];
    cachedParsed = Array.isArray(parsed) ? parsed : EMPTY_LISTS;
    return cachedParsed;
  } catch {
    return EMPTY_LISTS;
  }
}

const LOCAL_LISTS_EVENT = "cadeaubot:local-lists";

function notifyLocalPublishedListsChanged() {
  cachedRaw = null;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(LOCAL_LISTS_EVENT));
  }
}

export function subscribePublishedLists(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener(LOCAL_LISTS_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(LOCAL_LISTS_EVENT, callback);
  };
}

/**
 * Supprime un brouillon local après synchronisation vers Supabase.
 */
export function removeLocalPublishedList(slug: string): void {
  if (typeof window === "undefined") return;
  try {
    const existing = loadLocalPublishedLists().filter((item) => item.slug !== slug);
    window.localStorage.setItem(LOCAL_PUBLISHED_LISTS_KEY, JSON.stringify(existing));
    notifyLocalPublishedListsChanged();
  } catch {
    // Ignore storage quota / private mode failures
  }
}

/**
 * Vide les brouillons locaux (ex. lors de la suppression du compte parent).
 */
export function clearLocalPublishedLists(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LOCAL_PUBLISHED_LISTS_KEY);
    notifyLocalPublishedListsChanged();
  } catch {
    // Ignore storage failures
  }
}

// ============================================================================
// Espace Parent connecté : Profil, Email, Mot de passe & Listes Supabase
// ============================================================================

export interface ParentProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
}

export interface SupabaseReservationItem {
  id: string;
  giftId: string;
  guestName: string;
  guestMessage: string;
  selectedMerchant: string | null;
  status: "reserved" | "purchased" | "cancelled";
  createdAtLabel: string;
}

export interface SupabaseGiftItem {
  id: string;
  position: number;
  source: "ai_curated" | "parent_url";
  title: string;
  category: string;
  price: number;
  merchant: string;
  externalUrl: string | null;
  imageUrl: string;
  whyIdeal: string;
  status: "available" | "reserved" | "purchased";
  comparedOffers: ComparedOffer[];
  offersUpdatedAt: string | null;
  bestPriceEuros: number | null;
  reservation: SupabaseReservationItem | null;
}

export interface SupabaseParentList {
  id: string;
  slug: string;
  title: string;
  occasion: string;
  eventDate: string | null;
  status: string;
  isPremium: boolean;
  premiumUnlockedAt: string | null;
  aiGenerationsUsed: number;
  externalPotUrl: string | null;
  shareShippingOnReserve: boolean;
  themePreset: ListThemePreset;
  welcomeMessage: string | null;
  coverImageUrl: string | null;
  giftsCount: number;
  gifts: SupabaseGiftItem[];
  reservations: SupabaseReservationItem[];
  agentLogs: AgentLog[];
}

export async function fetchCurrentParentProfile(): Promise<ParentProfile | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const { data: userRes, error: userErr } = await client.auth.getUser();
  if (userErr || !userRes.user) return null;

  const user = userRes.user;
  const { data: row } = await client
    .from("profiles")
    .select(
      "email, full_name, phone, shipping_street, shipping_postal_code, shipping_city, shipping_country"
    )
    .eq("id", user.id)
    .maybeSingle();

  return {
    id: user.id,
    email: user.email ?? row?.email ?? "",
    fullName: row?.full_name ?? "",
    phone: row?.phone ?? "",
    street: row?.shipping_street ?? "",
    postalCode: row?.shipping_postal_code ?? "",
    city: row?.shipping_city ?? "",
    country: row?.shipping_country ?? "France",
  };
}

export async function updateParentProfileDetails(
  details: Omit<ParentProfile, "id" | "email">
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: "Supabase n'est pas configuré." };
  }

  const { data: userRes } = await client.auth.getUser();
  if (!userRes.user) {
    return { ok: false, error: "Veuillez vous connecter pour enregistrer votre profil." };
  }

  const { error } = await client.from("profiles").upsert({
    id: userRes.user.id,
    email: userRes.user.email ?? "",
    full_name: details.fullName.trim(),
    phone: details.phone.trim(),
    shipping_street: details.street.trim(),
    shipping_postal_code: details.postalCode.trim(),
    shipping_city: details.city.trim(),
    shipping_country: details.country.trim() || "France",
    updated_at: new Date().toISOString(),
  });

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function updateParentEmail(
  newEmail: string
): Promise<{ ok: boolean; error?: string; requiresConfirmation?: boolean }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: "Supabase n'est pas configuré." };
  }

  const trimmed = newEmail.trim();
  const { data, error } = await client.auth.updateUser({ email: trimmed });
  if (error) return { ok: false, error: error.message };

  if (data.user) {
    await client
      .from("profiles")
      .update({ email: trimmed, updated_at: new Date().toISOString() })
      .eq("id", data.user.id);
  }

  return { ok: true, requiresConfirmation: true };
}

export async function updateParentPassword(
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: "Supabase n'est pas configuré." };
  }

  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function fetchParentSupabaseLists(): Promise<SupabaseParentList[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const { data: userRes } = await client.auth.getUser();
  if (!userRes.user) return [];

  const baseSelect = `
      id,
      slug,
      title,
      occasion,
      event_date,
      status,
      is_premium,
      premium_unlocked_at,
      ai_generations_used,
      external_pot_url,
      share_shipping_on_reserve,`;

  const relationsSelect = `
      gifts (
        id,
        position,
        source,
        title,
        category,
        price_cents,
        merchant,
        external_url,
        image_url,
        why_ideal,
        status,
        compared_offers_json,
        offers_updated_at,
        best_price_cents
      ),
      gift_reservations (
        id,
        gift_id,
        guest_name,
        guest_message,
        selected_merchant,
        status,
        created_at
      ),
      agent_logs (
        id,
        list_id,
        gift_id,
        status,
        title,
        detail,
        badge,
        created_at
      )`;

  let { data, error } = await client
    .from("lists")
    .select(
      `${baseSelect}
      theme_preset,
      welcome_message,
      cover_image_url,
      ${relationsSelect}`
    )
    .eq("parent_id", userRes.user.id)
    .order("created_at", { ascending: false });

  if (
    error &&
    (error.code === "42703" || /does not exist|column/i.test(error.message))
  ) {
    const fallback = await client
      .from("lists")
      .select(`${baseSelect}\n${relationsSelect}`)
      .eq("parent_id", userRes.user.id)
      .order("created_at", { ascending: false });
    data = fallback.data as typeof data;
    error = fallback.error;
  }

  if (error || !Array.isArray(data)) return [];

  return data.map((row) => {
    const rawReservations = Array.isArray(row.gift_reservations)
      ? (row.gift_reservations as {
          id: string;
          gift_id: string;
          guest_name: string;
          guest_message: string | null;
          selected_merchant: string | null;
          status: string;
          created_at: string;
        }[])
      : [];

    const activeReservations: SupabaseReservationItem[] = rawReservations
      .filter((r) => r.status === "reserved" || r.status === "purchased")
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
      .map((r) => ({
        id: r.id,
        giftId: r.gift_id,
        guestName: r.guest_name,
        guestMessage: r.guest_message ?? "",
        selectedMerchant: r.selected_merchant ?? null,
        status: r.status === "purchased" ? "purchased" : "reserved",
        createdAtLabel: r.created_at
          ? new Date(r.created_at).toLocaleDateString("fr-FR", {
              day: "numeric",
              month: "short",
            })
          : "Récent",
      }));

    const reservationByGiftId = new Map<string, SupabaseReservationItem>();
    for (const r of activeReservations) {
      if (!reservationByGiftId.has(r.giftId)) {
        reservationByGiftId.set(r.giftId, r);
      }
    }

    const rawGifts = Array.isArray(row.gifts)
      ? (row.gifts as {
          id: string;
          position: number;
          source: string;
          title: string;
          category: string;
          price_cents: number;
          merchant: string;
          external_url: string | null;
          image_url: string | null;
          why_ideal: string | null;
          status: string;
          compared_offers_json?: unknown;
          offers_updated_at?: string | null;
          best_price_cents?: number | null;
        }[])
      : [];

    const gifts: SupabaseGiftItem[] = rawGifts
      .slice()
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((g) => {
        const comparedOffers = parseComparedOffersJson(g.compared_offers_json);
        const rawBestCents = Number(g.best_price_cents ?? 0);
        const inStockOffers = comparedOffers.filter((o) => o.inStock !== false);
        const bestPriceEuros =
          Number.isFinite(rawBestCents) && rawBestCents > 0
            ? Math.round(rawBestCents) / 100
            : inStockOffers.length > 0
              ? inStockOffers[0].priceEuros
              : comparedOffers.length > 0
                ? comparedOffers[0].priceEuros
                : null;
        const normalizedStatus: "available" | "reserved" | "purchased" =
          g.status === "reserved" || g.status === "purchased"
            ? g.status
            : "available";

        return {
          id: g.id,
          position: g.position ?? 0,
          source: g.source === "parent_url" ? "parent_url" : "ai_curated",
          title: g.title,
          category: g.category || "Sélection",
          price: Math.round(Number(g.price_cents ?? 0)) / 100,
          merchant: g.merchant || "Boutique",
          externalUrl: g.external_url ?? null,
          imageUrl: g.image_url || EDITORIAL_IMAGES.heroGiftBox,
          whyIdeal: g.why_ideal || "",
          status: normalizedStatus,
          comparedOffers,
          offersUpdatedAt: g.offers_updated_at ?? null,
          bestPriceEuros,
          reservation: reservationByGiftId.get(g.id) ?? null,
        };
      });

    const rawAgentLogs = Array.isArray(row.agent_logs)
      ? (row.agent_logs as {
          id: string;
          list_id: string;
          gift_id: string | null;
          status: string;
          title: string;
          detail: string;
          badge: string | null;
          created_at: string;
        }[])
      : [];

    const agentLogs: AgentLog[] = rawAgentLogs
      .slice()
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
      .slice(0, 50)
      .map((l) => ({
        id: l.id,
        listId: row.id as string,
        giftId: l.gift_id ?? null,
        timestamp: l.created_at
          ? new Date(l.created_at).toLocaleString("fr-FR", {
              day: "2-digit",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })
          : "Récent",
        listTitle: (row.title as string) || "Liste CadeauBot",
        status:
          l.status === "active" || l.status === "warning" ? l.status : "done",
        title: l.title,
        detail: l.detail,
        badge: l.badge || "Agent IA",
      }));

    return {
      id: row.id as string,
      slug: row.slug as string,
      title: row.title as string,
      occasion: row.occasion as string,
      eventDate: (row.event_date as string | null) ?? null,
      status: row.status as string,
      isPremium: Boolean((row as { is_premium?: boolean }).is_premium),
      premiumUnlockedAt:
        ((row as { premium_unlocked_at?: string | null })
          .premium_unlocked_at) ?? null,
      aiGenerationsUsed: Number(
        (row as { ai_generations_used?: number | null }).ai_generations_used ?? 0
      ),
      externalPotUrl:
        ((row as { external_pot_url?: string | null }).external_pot_url) ??
        null,
      shareShippingOnReserve: Boolean(
        (row as { share_shipping_on_reserve?: boolean })
          .share_shipping_on_reserve
      ),
      themePreset: isValidListThemePreset(
        (row as { theme_preset?: unknown }).theme_preset
      )
        ? ((row as { theme_preset: ListThemePreset }).theme_preset)
        : "classic",
      welcomeMessage:
        ((row as { welcome_message?: string | null }).welcome_message) ?? null,
      coverImageUrl:
        ((row as { cover_image_url?: string | null }).cover_image_url) ?? null,
      giftsCount: gifts.length,
      gifts,
      reservations: activeReservations,
      agentLogs,
    };
  });
}

const LEGACY_SLUG_ALIASES: Record<string, string> = {
  "l-o-7ans-9535": "leo-7ans-9535",
  "b-atrice-9ans-5408": "beatrice-9ans-5408",
};

function parseComparedOffersJson(raw: unknown): ComparedOffer[] {
  if (!Array.isArray(raw)) return [];
  const parsed: ComparedOffer[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as {
      merchant?: unknown;
      priceEuros?: unknown;
      url?: unknown;
      inStock?: unknown;
      isRecommended?: unknown;
    };
    const merchant =
      typeof obj.merchant === "string" ? obj.merchant.trim() : "";
    const priceEuros = Number(obj.priceEuros);
    if (!merchant || !Number.isFinite(priceEuros) || priceEuros <= 0) continue;
    parsed.push({
      merchant,
      priceEuros: Math.round(priceEuros * 100) / 100,
      url: typeof obj.url === "string" && obj.url.trim() ? obj.url.trim() : null,
      inStock: obj.inStock !== false,
      ...(obj.isRecommended ? { isRecommended: true } : {}),
    });
  }
  return parsed.sort((a, b) => a.priceEuros - b.priceEuros);
}

/**
 * Charge une liste publique active depuis Supabase par son slug (pour la Vue Invité V2).
 * N'expose jamais `shipping_address_json`, `guest_name`, `guest_message` ni aucune donnée privée.
 */
export async function fetchPublicGiftListBySlug(
  slug: string
): Promise<GiftList | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey || url.includes("votre-projet") || anonKey.includes("votre-cle")) {
    return null;
  }

  const resolvedSlug = LEGACY_SLUG_ALIASES[slug] ?? slug;

  const client = createClient(url, anonKey);
  const publicBaseSelect =
    "id, slug, title, occasion, event_date, status, is_premium, external_pot_url, share_shipping_on_reserve";
  let { data: listRow, error: listErr } = await client
    .from("lists")
    .select(
      `${publicBaseSelect}, theme_preset, welcome_message, cover_image_url`
    )
    .eq("slug", resolvedSlug)
    .eq("status", "active")
    .maybeSingle();

  if (
    listErr &&
    (listErr.code === "42703" ||
      /does not exist|column/i.test(listErr.message))
  ) {
    const fallback = await client
      .from("lists")
      .select(publicBaseSelect)
      .eq("slug", resolvedSlug)
      .eq("status", "active")
      .maybeSingle();
    listRow = fallback.data as typeof listRow;
    listErr = fallback.error;
  }

  if (listErr || !listRow) return null;

  const { data: giftRows } = await client
    .from("gifts")
    .select(
      "id, position, source, title, category, price_cents, merchant, external_url, image_url, why_ideal, status, compared_offers_json, offers_updated_at, best_price_cents"
    )
    .eq("list_id", listRow.id)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  const gifts = (giftRows ?? []).map((g) => {
    const price = Math.round(Number(g.price_cents ?? 0)) / 100;
    const rawStatus = String(g.status ?? "available");
    const status: "available" | "reserved" | "purchased" =
      rawStatus === "reserved" || rawStatus === "purchased"
        ? rawStatus
        : "available";
    const comparedOffers = parseComparedOffersJson(g.compared_offers_json);
    const rawBestCents = Number(g.best_price_cents ?? 0);
    const inStockOffers = comparedOffers.filter((o) => o.inStock !== false);
    const bestPriceEuros =
      Number.isFinite(rawBestCents) && rawBestCents > 0
        ? Math.round(rawBestCents) / 100
        : inStockOffers.length > 0
          ? inStockOffers[0].priceEuros
          : comparedOffers.length > 0
            ? comparedOffers[0].priceEuros
            : null;

    return {
      id: g.id as string,
      title: g.title as string,
      category: (g.category as string) || "Sélection",
      passions: [],
      price,
      originalPrice: price,
      merchant: (g.merchant as string) || "Boutique partenaire",
      aiScore: 98,
      isTopPick: g.source === "ai_curated",
      imageUrl: (g.image_url as string) || EDITORIAL_IMAGES.heroGiftBox,
      whyIdeal:
        (g.why_ideal as string) ||
        "Cadeau sélectionné par les parents pour cette liste.",
      stockStatus:
        status === "purchased"
          ? "Offert par un proche ✓"
          : status === "reserved"
            ? "Réservé par un proche • Zéro doublon"
            : "Disponible • Comparateur IA actif",
      externalUrl: (g.external_url as string | undefined) ?? undefined,
      fundedAmount: status === "available" ? 0 : price,
      status,
      comparedOffers,
      offersUpdatedAt: (g.offers_updated_at as string | null) ?? null,
      bestPriceEuros,
      agentPurchased: status === "purchased",
    };
  });

  const targetTotal = gifts.reduce((sum, g) => sum + g.price, 0);
  const collectedTotal = gifts
    .filter((g) => g.status !== "available")
    .reduce((sum, g) => sum + g.price, 0);

  // Extraire le prénom depuis le titre (ex: "Anniversaire de Léo (7 ans)")
  const nameMatch = (listRow.title as string).match(/de\s+([^(]+)/i);
  const childName = nameMatch?.[1]?.trim() || "votre enfant";
  const ageMatch = (listRow.title as string).match(/(\d+)\s*ans/i);
  const childAge = ageMatch ? Number(ageMatch[1]) : 7;

  return {
    id: listRow.id as string,
    slug: listRow.slug as string,
    title: listRow.title as string,
    childName,
    childAge,
    occasion: (listRow.occasion as ListOccasion) || "Anniversaire",
    eventDateLabel: listRow.event_date
      ? new Date(listRow.event_date as string).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
      : "Bientôt",
    parentName: "les parents",
    shareUrl: `cadeaubot.fr/liste/${listRow.slug}`,
    targetTotal,
    collectedTotal,
    isPremium: Boolean((listRow as { is_premium?: boolean }).is_premium),
    externalPotUrl:
      ((listRow as { external_pot_url?: string | null }).external_pot_url) ??
      null,
    shareShippingOnReserve: Boolean(
      (listRow as { share_shipping_on_reserve?: boolean })
        .share_shipping_on_reserve
    ),
    themePreset: isValidListThemePreset(
      (listRow as { theme_preset?: unknown }).theme_preset
    )
      ? ((listRow as { theme_preset: ListThemePreset }).theme_preset)
      : "classic",
    welcomeMessage:
      ((listRow as { welcome_message?: string | null }).welcome_message) ??
      null,
    coverImageUrl:
      ((listRow as { cover_image_url?: string | null }).cover_image_url) ??
      null,
    gifts,
    contributions: [],
  };
}

/**
 * Opérations Parent V2 : CRUD listes/cadeaux, comparateur multi-marchands,
 * réglages de liste, Pass Liste Magique et gestion des réservations.
 */

export async function deleteParentListInSupabase(
  listId: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase non configuré." };

  const { error } = await client.from("lists").delete().eq("id", listId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function addGiftToSupabaseList(
  listId: string,
  gift: {
    title: string;
    merchant: string;
    price: number;
    imageUrl: string;
    externalUrl?: string;
    category?: string;
    whyIdeal?: string;
    position?: number;
  }
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase non configuré." };

  const trimmedUrl = gift.externalUrl?.trim() || null;
  const { error } = await client.from("gifts").insert({
    list_id: listId,
    position: gift.position ?? 0,
    source: trimmedUrl ? "parent_url" : "ai_curated",
    title: gift.title.trim(),
    category:
      gift.category?.trim() ||
      (trimmedUrl ? "Lien choisi par le parent" : "Sélection"),
    price_cents: Math.max(100, Math.round(gift.price * 100)),
    merchant: gift.merchant.trim() || "Boutique partenaire",
    external_url: trimmedUrl,
    image_url: gift.imageUrl.trim() || EDITORIAL_IMAGES.heroGiftBox,
    why_ideal:
      gift.whyIdeal?.trim() ||
      (trimmedUrl
        ? "Cadeau identifié directement par le parent."
        : "Cadeau ajouté depuis le tableau de bord parent."),
    status: "available",
  });

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function deleteGiftFromSupabaseList(
  giftId: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase non configuré." };

  const { data, error } = await client
    .from("gifts")
    .delete()
    .eq("id", giftId)
    .select("id");
  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) {
    return {
      ok: false,
      error: "Impossible de supprimer un cadeau déjà offert.",
    };
  }
  return { ok: true };
}

export async function updateGiftImageInSupabase(
  giftId: string,
  imageUrl: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase non configuré." };

  const { error } = await client
    .from("gifts")
    .update({ image_url: imageUrl.trim(), updated_at: new Date().toISOString() })
    .eq("id", giftId);

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function requestPriceComparisonForGift(
  listId: string,
  listTitle: string,
  giftId: string,
  giftTitle: string,
  merchant: string,
  price: number,
  externalUrl?: string | null
): Promise<{
  ok: boolean;
  code?: string;
  fromCache?: boolean;
  offers?: ComparedOffer[];
  bestPriceEuros?: number;
  savingsEuros?: number;
  updatedAt?: string;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase non configuré." };

  try {
    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData.session?.access_token;

    const res = await fetch("/api/agent-purchase", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({
        listId,
        listTitle,
        giftId,
        giftTitle,
        merchant,
        priceEuros: price,
        externalUrl: externalUrl ?? null,
      }),
    });

    const data = (await res.json()) as {
      ok?: boolean;
      code?: string;
      fromCache?: boolean;
      offers?: ComparedOffer[];
      bestPriceEuros?: number;
      savingsEuros?: number;
      updatedAt?: string;
      error?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        code: data.code,
        error: data.error || "Impossible de comparer les offres pour ce cadeau.",
      };
    }

    return {
      ok: true,
      fromCache: Boolean(data.fromCache),
      offers: Array.isArray(data.offers) ? data.offers : [],
      bestPriceEuros: data.bestPriceEuros,
      savingsEuros: data.savingsEuros,
      updatedAt: data.updatedAt,
    };
  } catch {
    return {
      ok: false,
      error: "Erreur réseau lors de la comparaison multi-marchands.",
    };
  }
}

export async function updateParentListSettings(
  listId: string,
  settings: {
    shareShippingOnReserve?: boolean;
    externalPotUrl?: string | null;
    themePreset?: ListThemePreset;
    welcomeMessage?: string | null;
    coverImageUrl?: string | null;
  }
): Promise<{ ok: boolean; code?: string; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase non configuré." };

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (typeof settings.shareShippingOnReserve === "boolean") {
    patch.share_shipping_on_reserve = settings.shareShippingOnReserve;
  }
  if (settings.externalPotUrl !== undefined) {
    const clean = settings.externalPotUrl?.trim() || null;
    if (clean && !clean.startsWith("https://")) {
      return {
        ok: false,
        error: "Le lien cagnotte externe doit commencer par https://",
      };
    }
    patch.external_pot_url = clean;
  }
  if (settings.themePreset !== undefined) {
    if (!isValidListThemePreset(settings.themePreset)) {
      return { ok: false, error: "Thème visuel invalide." };
    }
    patch.theme_preset = settings.themePreset;
  }
  if (settings.welcomeMessage !== undefined) {
    const cleanMsg = settings.welcomeMessage?.trim().slice(0, 400) || null;
    patch.welcome_message = cleanMsg;
  }
  if (settings.coverImageUrl !== undefined) {
    const cleanCover = settings.coverImageUrl?.trim() || null;
    if (cleanCover && !isValidCoverImageUrl(cleanCover)) {
      return {
        ok: false,
        error:
          "La bannière de couverture doit commencer par https:// ou /images/.",
      };
    }
    patch.cover_image_url = cleanCover;
  }

  const { error } = await client.from("lists").update(patch).eq("id", listId);
  if (error) {
    if (error.message.includes("PASS_REQUIRED")) {
      return {
        ok: false,
        code: "PASS_REQUIRED",
        error:
          "Cette option de personnalisation est réservée aux listes équipées du Pass Liste Magique.",
      };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function startListPassCheckout(
  listId: string,
  customization?: Partial<ListCustomizationDraft>
): Promise<{ ok: boolean; code?: string; checkoutUrl?: string; error?: string }> {
  const res = await postAuthenticatedParentApi<{
    ok?: boolean;
    code?: string;
    checkoutUrl?: string;
    error?: string;
  }>(
    "/api/stripe/checkout",
    {
      checkoutType: "list_pass",
      listId,
      waivedWithdrawalRight: true,
      ...(customization ? { customization } : {}),
    },
    "Impossible d'ouvrir le paiement Stripe du Pass Liste Magique."
  );

  if (!res.ok) {
    return {
      ok: false,
      code: res.data?.code,
      error: res.error,
    };
  }

  return { ok: true, checkoutUrl: res.data.checkoutUrl };
}

export async function updateGiftReservationByParent(
  giftId: string,
  action: "cancel" | "mark_purchased"
): Promise<{
  ok: boolean;
  giftStatus?: "available" | "reserved" | "purchased";
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase non configuré." };

  try {
    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) {
      return { ok: false, error: "Session parent expirée." };
    }

    const res = await fetch("/api/reservations", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ giftId, action }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      giftStatus?: "available" | "reserved" | "purchased";
      error?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || "Impossible de mettre à jour la réservation.",
      };
    }
    return { ok: true, giftStatus: data.giftStatus };
  } catch {
    return {
      ok: false,
      error: "Erreur réseau lors de la mise à jour de la réservation.",
    };
  }
}

async function postAuthenticatedParentApi<T extends { ok?: boolean; error?: string }>(
  endpoint: string,
  payload: Record<string, unknown>,
  fallbackError: string
): Promise<{ ok: true; data: T } | { ok: false; error: string; data?: T }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase non configuré." };

  try {
    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) {
      return {
        ok: false,
        error: "Veuillez vous reconnecter pour effectuer cette opération.",
      };
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });

    const data = (await res.json()) as T;
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || fallbackError, data };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, error: "Erreur réseau lors de l'opération." };
  }
}

/**
 * Envoie un email de réinitialisation de mot de passe vers `/auth/reset-password`.
 */
export async function requestParentPasswordReset(
  email: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: "Supabase n'est pas configuré." };
  }
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    return { ok: false, error: "Veuillez saisir votre adresse email." };
  }
  const redirectTo =
    typeof window !== "undefined"
      ? `${window.location.origin}/auth/reset-password`
      : undefined;

  const { error } = await client.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo,
  });
  if (error) {
    return { ok: false, error: translateAuthError(error.message) };
  }
  return { ok: true };
}

/**
 * Supprime définitivement le compte parent via la route serveur RGPD.
 */
export async function deleteCurrentParentAccount(
  confirmEmail: string
): Promise<{ ok: boolean; error?: string; blockers?: string[] }> {
  const res = await postAuthenticatedParentApi<{
    ok?: boolean;
    error?: string;
    blockers?: string[];
  }>(
    "/api/parent/delete-account",
    { confirmEmail },
    "Impossible de supprimer votre compte."
  );
  if (!res.ok) {
    return { ok: false, error: res.error, blockers: res.data?.blockers };
  }
  return { ok: true };
}
