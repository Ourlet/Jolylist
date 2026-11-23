import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { translateAuthError } from "@/lib/auth-helpers";
import type {
  ComparedOffer,
  ConciergeOrderSummary,
  ConciergeWorkflowStatus,
  PurchaseProposal,
} from "@/lib/concierge";
import {
  EDITORIAL_IMAGES,
  type AgentLog,
  type Contribution,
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
): Promise<{ mode: "supabase" | "local"; slug: string }> {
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
          funded_cents: 0,
          shipping_included_cents: Math.max(
            0,
            Math.round((gift.shippingIncluded ?? 0) * 100)
          ),
          merchant: gift.merchant,
          external_url: gift.externalUrl ?? null,
          image_url: gift.imageUrl,
          why_ideal: gift.whyIdeal,
          status: "available",
        }));

        await client.from("gifts").insert(giftRows);
        return { mode: "supabase", slug: insertedList.slug };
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

export interface SupabaseGiftItem {
  id: string;
  position: number;
  source: "ai_curated" | "parent_url";
  title: string;
  category: string;
  price: number;
  fundedAmount: number;
  shippingIncluded?: number;
  merchant: string;
  externalUrl: string | null;
  imageUrl: string;
  whyIdeal: string;
  status: "funding" | "funded" | "agent_checking" | "purchased";
  conciergeOrder?: ConciergeOrderSummary | null;
}

export interface SupabaseContributionItem {
  id: string;
  giftId: string | null;
  guestName: string;
  message: string;
  amount: number;
  createdAtLabel: string;
}

export interface SupabaseParentList {
  id: string;
  slug: string;
  title: string;
  occasion: string;
  eventDate: string | null;
  status: string;
  giftsCount: number;
  targetTotal: number;
  collectedTotal: number;
  bonusSavings: number;
  gifts: SupabaseGiftItem[];
  contributions: SupabaseContributionItem[];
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

  const { data, error } = await client
    .from("lists")
    .select(
      `
      id,
      slug,
      title,
      occasion,
      event_date,
      status,
      bonus_savings_cents,
      gifts (
        id,
        position,
        source,
        title,
        category,
        price_cents,
        funded_cents,
        shipping_included_cents,
        merchant,
        external_url,
        image_url,
        why_ideal,
        status
      ),
      concierge_orders (
        id,
        gift_id,
        workflow_status,
        proposal_json,
        approved_merchant,
        approved_price_cents,
        approved_url,
        approved_at,
        order_merchant,
        order_actual_cost_cents,
        order_reference,
        order_tracking_url,
        ordered_at,
        savings_transferred_cents
      ),
      contributions (
        id,
        gift_id,
        guest_name,
        guest_message,
        amount_cents,
        payment_status,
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
      )
      `
    )
    .eq("parent_id", userRes.user.id)
    .order("created_at", { ascending: false });

  if (error || !Array.isArray(data)) return [];

  return data.map((row) => {
    const rawOrders = Array.isArray(row.concierge_orders)
      ? (row.concierge_orders as {
        id: string;
        gift_id: string;
        workflow_status: string;
        proposal_json: PurchaseProposal | null;
        approved_merchant: string | null;
        approved_price_cents: number | null;
        approved_url: string | null;
        approved_at: string | null;
        order_merchant: string | null;
        order_actual_cost_cents: number | null;
        order_reference: string | null;
        order_tracking_url: string | null;
        ordered_at: string | null;
        savings_transferred_cents: number | null;
      }[])
      : [];

    const orderByGiftId = new Map<string, ConciergeOrderSummary>();
    for (const o of rawOrders) {
      const wf: ConciergeWorkflowStatus =
        o.workflow_status === "parent_approved" ||
          o.workflow_status === "ordered" ||
          o.workflow_status === "cancelled"
          ? o.workflow_status
          : "proposal_ready";
      orderByGiftId.set(o.gift_id, {
        id: o.id,
        giftId: o.gift_id,
        workflowStatus: wf,
        proposal: o.proposal_json ?? null,
        approvedMerchant: o.approved_merchant ?? null,
        approvedPriceEuros:
          o.approved_price_cents != null
            ? Math.round(o.approved_price_cents) / 100
            : null,
        approvedUrl: o.approved_url ?? null,
        approvedAt: o.approved_at ?? null,
        orderMerchant: o.order_merchant ?? null,
        orderActualCostEuros:
          o.order_actual_cost_cents != null
            ? Math.round(o.order_actual_cost_cents) / 100
            : null,
        orderReference: o.order_reference ?? null,
        orderTrackingUrl: o.order_tracking_url ?? null,
        orderedAt: o.ordered_at ?? null,
        savingsTransferredEuros:
          Math.round(Number(o.savings_transferred_cents ?? 0)) / 100,
      });
    }

    const rawGifts = Array.isArray(row.gifts)
      ? (row.gifts as {
        id: string;
        position: number;
        source: string;
        title: string;
        category: string;
        price_cents: number;
        funded_cents: number;
        shipping_included_cents?: number;
        merchant: string;
        external_url: string | null;
        image_url: string | null;
        why_ideal: string | null;
        status: string;
      }[])
      : [];

    const gifts: SupabaseGiftItem[] = rawGifts
      .slice()
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((g) => ({
        id: g.id,
        position: g.position ?? 0,
        source: g.source === "parent_url" ? "parent_url" : "ai_curated",
        title: g.title,
        category: g.category || "Sélection",
        price: Math.round(Number(g.price_cents ?? 0)) / 100,
        fundedAmount: Math.round(Number(g.funded_cents ?? 0)) / 100,
        shippingIncluded:
          Math.round(Number(g.shipping_included_cents ?? 0)) / 100,
        merchant: g.merchant || "Boutique",
        externalUrl: g.external_url ?? null,
        imageUrl: g.image_url || EDITORIAL_IMAGES.heroGiftBox,
        whyIdeal: g.why_ideal || "",
        status:
          g.status === "purchased" ||
            g.status === "agent_checking" ||
            g.status === "funded"
            ? g.status
            : "funding",
        conciergeOrder: orderByGiftId.get(g.id) ?? null,
      }));

    const rawContribs = Array.isArray(row.contributions)
      ? (row.contributions as {
        id: string;
        gift_id: string | null;
        guest_name: string;
        guest_message: string | null;
        amount_cents: number;
        payment_status: string;
        created_at: string;
      }[])
      : [];

    const contributions: SupabaseContributionItem[] = rawContribs
      .filter((c) => c.payment_status === "paid")
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
      .map((c) => ({
        id: c.id,
        giftId: c.gift_id,
        guestName: c.guest_name,
        message: c.guest_message ?? "",
        amount: Math.round(Number(c.amount_cents ?? 0)) / 100,
        createdAtLabel: c.created_at
          ? new Date(c.created_at).toLocaleDateString("fr-FR", {
            day: "numeric",
            month: "short",
          })
          : "Récent",
      }));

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

    const targetCents = rawGifts.reduce((s, g) => s + (g.price_cents ?? 0), 0);
    const fundedCents = rawGifts.reduce((s, g) => s + (g.funded_cents ?? 0), 0);

    return {
      id: row.id as string,
      slug: row.slug as string,
      title: row.title as string,
      occasion: row.occasion as string,
      eventDate: (row.event_date as string | null) ?? null,
      status: row.status as string,
      giftsCount: gifts.length,
      targetTotal: Math.round(targetCents) / 100,
      collectedTotal: Math.round(fundedCents) / 100,
      bonusSavings:
        Math.round(
          Number(
            (row as { bonus_savings_cents?: number | null })
              .bonus_savings_cents ?? 0
          )
        ) / 100,
      gifts,
      contributions,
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
  const { data: listRow, error: listErr } = await client
    .from("lists")
    .select(
      "id, slug, title, occasion, event_date, status, is_premium, external_pot_url, share_shipping_on_reserve"
    )
    .eq("slug", resolvedSlug)
    .eq("status", "active")
    .maybeSingle();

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
    gifts,
    contributions: [],
  };
}

/**
 * Lance une session Stripe Checkout authentifiée pour compléter un cadeau ou toute la liste du parent
 * avec application serveur des frais de conciergerie Lot 1 (5 % + 0,50 €, plafonnés à 9,00 €).
 */
export async function startParentCompletionCheckout(params: {
  scope: "gift" | "list" | "offer_surcharge";
  listId: string;
  giftId?: string;
  merchant?: string;
  priceEuros?: number;
  productUrl?: string | null;
}): Promise<{ ok: boolean; checkoutUrl?: string; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase non configuré." };

  try {
    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) {
      return {
        ok: false,
        error: "Veuillez vous reconnecter pour accéder au paiement Stripe.",
      };
    }

    const res = await fetch("/api/parent/checkout-completion", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        scope: params.scope,
        listId: params.listId,
        giftId: params.giftId ?? null,
        merchant: params.merchant,
        priceEuros: params.priceEuros,
        productUrl: params.productUrl ?? null,
      }),
    });

    const data = (await res.json()) as {
      ok?: boolean;
      checkoutUrl?: string;
      error?: string;
    };

    if (!res.ok || !data.ok || !data.checkoutUrl) {
      return {
        ok: false,
        error:
          data.error ||
          "Impossible d'ouvrir la session de paiement Stripe parent.",
      };
    }

    return { ok: true, checkoutUrl: data.checkoutUrl };
  } catch {
    return {
      ok: false,
      error: "Erreur réseau lors de l'initialisation du paiement Stripe.",
    };
  }
}

/**
 * Supprime une liste appartenant au parent connecté.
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

/**
 * Ajoute un cadeau (URL ou saisie manuelle) à une liste existante du parent.
 */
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
    shippingIncluded?: number;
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
    category: gift.category?.trim() || (trimmedUrl ? "Lien choisi par le parent" : "Sélection"),
    price_cents: Math.max(100, Math.round(gift.price * 100)),
    funded_cents: 0,
    shipping_included_cents: Math.max(
      0,
      Math.round((gift.shippingIncluded ?? 0) * 100)
    ),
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

/**
 * Supprime un cadeau d'une liste du parent.
 */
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
      error: "Impossible de supprimer un cadeau déjà validé ou commandé.",
    };
  }
  return { ok: true };
}

/**
 * Met à jour l'URL de la photo d'un cadeau dans Supabase.
 */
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

/**
 * Étape 1/2 : Lance l'Agent 2 comparateur et prépare l'offre dans `concierge_orders` (`proposal_ready`)
 * sans jamais marquer le cadeau comme acheté avant la validation humaine.
 */
export async function requestPriceComparisonForGift(
  listId: string,
  listTitle: string,
  giftId: string,
  giftTitle: string,
  merchant: string,
  price: number,
  externalUrl?: string | null
): Promise<{ ok: boolean; proposal?: PurchaseProposal; error?: string }> {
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
      proposal?: PurchaseProposal;
      error?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || "Impossible de comparer les offres pour ce cadeau.",
      };
    }

    return { ok: true, proposal: data.proposal };
  } catch {
    return {
      ok: false,
      error: "Erreur réseau lors de la comparaison multi-marchands.",
    };
  }
}

/**
 * Étape 2/2 : Valide l'offre marchande choisie par le parent et l'envoie vers `/admin`.
 */
export async function approveGiftPurchaseByParent(params: {
  listId: string;
  giftId: string;
  merchant: string;
  priceEuros: number;
  productUrl?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase non configuré." };

  try {
    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData.session?.access_token;

    const res = await fetch("/api/parent/approve-purchase", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({
        listId: params.listId,
        giftId: params.giftId,
        merchant: params.merchant,
        priceEuros: params.priceEuros,
        productUrl: params.productUrl ?? null,
      }),
    });

    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || "Impossible de valider cette offre.",
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Erreur réseau lors de la validation de l'achat.",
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
 * Réaffecte atomiquement la cagnotte d'un cadeau partiel vers un autre cadeau de la liste.
 */
export async function reallocateGiftFundsInSupabase(
  listId: string,
  sourceGiftId: string,
  targetGiftId: string
): Promise<{ ok: boolean; transferredEuros?: number; error?: string }> {
  const res = await postAuthenticatedParentApi<{
    ok?: boolean;
    error?: string;
    transferredEuros?: number;
  }>(
    "/api/parent/reallocate-funds",
    { listId, sourceGiftId, targetGiftId },
    "Impossible de réaffecter les fonds de ce cadeau."
  );
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, transferredEuros: res.data.transferredEuros };
}

/**
 * Convertit le solde collecté sur un cadeau en carte-cadeau digitale émise en conciergerie.
 */
export async function convertGiftToDigitalGiftCardInSupabase(
  listId: string,
  giftId: string,
  brand: string
): Promise<{
  ok: boolean;
  brand?: string;
  amountEuros?: number;
  error?: string;
}> {
  const res = await postAuthenticatedParentApi<{
    ok?: boolean;
    error?: string;
    brand?: string;
    amountEuros?: number;
  }>(
    "/api/parent/convert-gift-card",
    { listId, giftId, brand },
    "Impossible de convertir ce solde en carte-cadeau digitale."
  );
  if (!res.ok) return { ok: false, error: res.error };
  return {
    ok: true,
    brand: res.data.brand,
    amountEuros: res.data.amountEuros,
  };
}

/**
 * Utilise le bonus d'économies de la liste sur un cadeau ouvert ou en carte-cadeau digitale.
 */
export async function applyListBonusSavingsInSupabase(params: {
  listId: string;
  mode: "allocate_gift" | "digital_gift_card";
  targetGiftId?: string;
  brand?: string;
}): Promise<{
  ok: boolean;
  appliedEuros?: number;
  amountEuros?: number;
  brand?: string;
  error?: string;
}> {
  const res = await postAuthenticatedParentApi<{
    ok?: boolean;
    error?: string;
    appliedEuros?: number;
    amountEuros?: number;
    brand?: string;
  }>(
    "/api/parent/use-bonus-savings",
    params,
    "Impossible d'utiliser le bonus d'économies de cette liste."
  );
  if (!res.ok) return { ok: false, error: res.error };
  return {
    ok: true,
    appliedEuros: res.data.appliedEuros,
    amountEuros: res.data.amountEuros,
    brand: res.data.brand,
  };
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
