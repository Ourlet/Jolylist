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
  type ChildGender,
  type GiftList,
  type GiftSuggestion,
  type ListOccasion,
} from "@/lib/mock-data";
import {
  hasEventPackAccess,
  hasRadarAccess,
  isValidBic,
  isValidIban,
  normalizeBic,
  normalizeIban,
  normalizePremiumTier,
  type PaidPremiumTier,
  type PremiumTier,
} from "@/lib/payment-direct";
import { slugifyFrench, toSafeHttpsUrl, toSafeImageSrc } from "@/lib/utils";

export { hasEventPackAccess, hasRadarAccess };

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
  childGender?: ChildGender;
  passions?: string[];
  aiDescription?: string;
  occasion: ListOccasion;
  eventDate: string;
  parentEmail: string;
  shippingAddress: ShippingAddress;
  partialFundingEnabled?: boolean;
  paymentBeneficiary?: string | null;
  paymentIban?: string | null;
  paymentBic?: string | null;
  paymentTwintPhone?: string | null;
  paymentWeroContact?: string | null;
  externalPotUrl?: string | null;
  externalPotLabel?: string | null;
  shareShippingOnReserve?: boolean;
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

interface ParentProfileMutableFields {
  full_name: string;
  phone?: string;
  shipping_street: string;
  shipping_postal_code: string;
  shipping_city: string;
  shipping_country: string;
}

/**
 * Met à jour `public.profiles` sans jamais inclure `email` dans `UPDATE`
 * (colonne verrouillée par privilèges PostgREST), en créant la ligne si absente.
 */
async function upsertParentProfileWithoutEmailUpdate(
  client: SupabaseClient,
  userId: string,
  email: string,
  fields: ParentProfileMutableFields
): Promise<{ error: { message: string } | null }> {
  const patch = {
    ...fields,
    updated_at: new Date().toISOString(),
  };

  const { data: updated, error: updateErr } = await client
    .from("profiles")
    .update(patch)
    .eq("id", userId)
    .select("id")
    .maybeSingle();

  if (updateErr) {
    return { error: updateErr };
  }
  if (updated?.id) {
    return { error: null };
  }

  const { error: insertErr } = await client.from("profiles").insert({
    id: userId,
    email,
    ...patch,
  });

  if (insertErr) {
    if (insertErr.code === "23505") {
      const { error: retryErr } = await client
        .from("profiles")
        .update(patch)
        .eq("id", userId);
      return { error: retryErr };
    }
    return { error: insertErr };
  }

  return { error: null };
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
      await upsertParentProfileWithoutEmailUpdate(
        client,
        user.id,
        user.email || payload.parentEmail || "",
        {
          full_name: payload.shippingAddress.fullName,
          shipping_street: payload.shippingAddress.street,
          shipping_postal_code: payload.shippingAddress.postalCode,
          shipping_city: payload.shippingAddress.city,
          shipping_country: payload.shippingAddress.country,
        }
      );

      const normalizedSlug = (
        slugifyFrench(payload.slug) ||
        `${slugifyFrench(payload.childName) || "liste"}-${payload.childAge}ans`
      ).slice(0, 80);

      const cleanIban =
        payload.paymentIban && isValidIban(payload.paymentIban)
          ? normalizeIban(payload.paymentIban)
          : null;
      const cleanBic =
        payload.paymentBic && isValidBic(payload.paymentBic)
          ? normalizeBic(payload.paymentBic)
          : null;
      const cleanPotUrl = toSafeHttpsUrl(payload.externalPotUrl);

      const baseInsert = {
        slug: normalizedSlug,
        parent_id: user.id,
        title: payload.title,
        occasion: payload.occasion,
        event_date: payload.eventDate || null,
        status: "active",
        shipping_address_json: payload.shippingAddress,
      };

      const extendedInsert = {
        ...baseInsert,
        partial_funding_enabled: Boolean(payload.partialFundingEnabled),
        payment_beneficiary: payload.paymentBeneficiary?.trim() || null,
        payment_iban: cleanIban,
        payment_bic: cleanBic,
        payment_twint_phone: payload.paymentTwintPhone?.trim() || null,
        payment_wero_contact: payload.paymentWeroContact?.trim() || null,
        external_pot_url: cleanPotUrl,
        external_pot_label: payload.externalPotLabel?.trim() || null,
        share_shipping_on_reserve: Boolean(payload.shareShippingOnReserve),
      };

      const fullInsert = {
        ...extendedInsert,
        child_name: payload.childName?.trim().slice(0, 80) || null,
        child_age: Number.isFinite(payload.childAge)
          ? Math.max(0, Math.min(18, Math.round(payload.childAge)))
          : null,
        child_gender: payload.childGender ?? "Neutre",
        child_passions: Array.isArray(payload.passions)
          ? payload.passions.filter(Boolean).slice(0, 8)
          : [],
        ai_description: payload.aiDescription?.trim().slice(0, 400) || null,
      };

      let { data: insertedList, error: insertListErr } = await client
        .from("lists")
        .insert(fullInsert)
        .select("id, slug")
        .single();

      if (
        insertListErr &&
        (insertListErr.code === "42703" ||
          /does not exist|column/i.test(insertListErr.message))
      ) {
        const lot1Retry = await client
          .from("lists")
          .insert(extendedInsert)
          .select("id, slug")
          .single();
        insertedList = lot1Retry.data;
        insertListErr = lot1Retry.error;
      }

      if (
        insertListErr &&
        (insertListErr.code === "42703" ||
          /does not exist|column/i.test(insertListErr.message))
      ) {
        const fallback = await client
          .from("lists")
          .insert(baseInsert)
          .select("id, slug")
          .single();
        insertedList = fallback.data;
        insertListErr = fallback.error;
      }

      if (insertListErr || !insertedList) {
        if (insertListErr) {
          console.error("savePublishedList insert error:", insertListErr.message);
        }
        return {
          mode: "supabase",
          slug: normalizedSlug,
          error:
            "Impossible d'enregistrer ta liste pour le moment. Réessaie dans un instant.",
        };
      }

      const baseGiftRows = payload.gifts.map((g, index) => ({
        list_id: insertedList.id,
        position: index,
        source:
          g.id.startsWith("url-") ||
          g.category === "Lien choisi par le parent"
            ? "parent_url"
            : "ai_curated",
        title: g.title,
        category: g.category,
        price_cents: Math.round(g.price * 100),
        merchant: g.merchant,
        external_url: toSafeHttpsUrl(g.externalUrl),
        image_url:
          toSafeImageSrc(g.imageUrl) ?? EDITORIAL_IMAGES.heroGiftBox,
        why_ideal: g.whyIdeal,
        status: "available",
      }));

      const extendedGiftRows = payload.gifts.map((g, index) => ({
        ...baseGiftRows[index],
        ean:
          typeof g.ean === "string" && /^\d{8,14}$/.test(g.ean.trim())
            ? g.ean.trim()
            : null,
      }));

      let { error: giftsError } = await client
        .from("gifts")
        .insert(extendedGiftRows);
      if (
        giftsError &&
        (giftsError.code === "42703" ||
          /does not exist|column/i.test(giftsError.message))
      ) {
        const retry = await client.from("gifts").insert(baseGiftRows);
        giftsError = retry.error;
      }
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
  if (typeof window === "undefined") return () => { };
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

export interface SupabaseParticipationItem {
  id: string;
  listId: string;
  giftId: string;
  participationType: "full_reservation" | "partial_pledge";
  guestName: string;
  guestEmail: string | null;
  guestMessage: string;
  amountCents: number;
  amountEuros: number;
  paymentMethod:
  | "direct_purchase"
  | "bank_transfer"
  | "twint_wero"
  | "external_pot";
  paymentReference: string;
  status: "pledged" | "confirmed_by_parent" | "purchased" | "cancelled";
  thankYouSentAt: string | null;
  createdAtLabel: string;
}

export interface SupabaseRsvpItem {
  id: string;
  guest_name: string;
  guest_email: string | null;
  attending: boolean;
  adults_count: number;
  children_count: number;
  allergies_notes: string | null;
  created_at: string;
}

export interface RsvpSummary {
  totalResponses: number;
  attendingCount: number;
  declinedCount: number;
  totalAdults: number;
  totalChildren: number;
  allergies: Array<{ guestName: string; note: string }>;
}

export interface SupabaseGiftItem {
  id: string;
  position: number;
  source: "ai_curated" | "parent_url";
  title: string;
  category: string;
  price: number;
  fundedEuros: number;
  merchant: string;
  externalUrl: string | null;
  imageUrl: string;
  whyIdeal: string;
  status: "available" | "funding" | "reserved" | "funded" | "purchased";
  comparedOffers: ComparedOffer[];
  offersUpdatedAt: string | null;
  bestPriceEuros: number | null;
  reservation: SupabaseReservationItem | null;
  participations: SupabaseParticipationItem[];
}

export interface SupabaseParentList {
  id: string;
  slug: string;
  title: string;
  childName: string | null;
  childAge: number | null;
  childGender: ChildGender | null;
  childPassions: string[];
  aiDescription: string | null;
  occasion: string;
  eventDate: string | null;
  status: string;
  isPremium: boolean;
  premiumTier: PremiumTier;
  premiumUnlockedAt: string | null;
  aiGenerationsUsed: number;
  partialFundingEnabled: boolean;
  paymentBeneficiary: string | null;
  paymentIban: string | null;
  paymentBic: string | null;
  paymentTwintPhone: string | null;
  paymentWeroContact: string | null;
  externalPotUrl: string | null;
  externalPotLabel: string | null;
  shareShippingOnReserve: boolean;
  themePreset: ListThemePreset;
  themeStyle: string;
  welcomeMessage: string | null;
  coverImageUrl: string | null;
  eventTime: string | null;
  eventLocation: string | null;
  rsvpEnabled: boolean;
  invitationText: string | null;
  giftsCount: number;
  gifts: SupabaseGiftItem[];
  reservations: SupabaseReservationItem[];
  participations: SupabaseParticipationItem[];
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
    return { ok: false, error: "Service momentanément indisponible." };
  }

  const { data: userRes } = await client.auth.getUser();
  if (!userRes.user) {
    return { ok: false, error: "Connecte-toi pour enregistrer ton profil." };
  }

  const { error } = await upsertParentProfileWithoutEmailUpdate(
    client,
    userRes.user.id,
    userRes.user.email ?? "",
    {
      full_name: details.fullName.trim(),
      phone: details.phone.trim(),
      shipping_street: details.street.trim(),
      shipping_postal_code: details.postalCode.trim(),
      shipping_city: details.city.trim(),
      shipping_country: details.country.trim() || "France",
    }
  );

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function updateParentEmail(
  newEmail: string
): Promise<{ ok: boolean; error?: string; requiresConfirmation?: boolean }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: "Service momentanément indisponible." };
  }

  const trimmed = newEmail.trim();
  const { error } = await client.auth.updateUser({ email: trimmed });
  if (error) return { ok: false, error: error.message };

  return { ok: true, requiresConfirmation: true };
}

export async function updateParentPassword(
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: "Service momentanément indisponible." };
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

  const lot1ListSelect = `
      partial_funding_enabled,
      payment_beneficiary,
      payment_iban,
      payment_bic,
      payment_twint_phone,
      payment_wero_contact,
      external_pot_label,
      premium_tier,
      ai_curation_count,
      theme_style,
      theme_preset,
      welcome_message,
      cover_image_url,
      event_time,
      event_location,
      rsvp_enabled,
      invitation_text,`;

  const childProfileSelect = `
      child_name,
      child_age,
      child_gender,
      child_passions,
      ai_description,`;

  const giftBaseCols = `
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
        best_price_cents`;

  const relationsLegacySelect = `
      gifts (
        ${giftBaseCols}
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

  const relationsFullSelect = `
      gifts (
        ${giftBaseCols},
        funded_cents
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
      gift_participations (
        id,
        list_id,
        gift_id,
        participation_type,
        guest_name,
        guest_email,
        guest_message,
        amount_cents,
        payment_method,
        payment_reference,
        status,
        thank_you_sent_at,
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
      ${lot1ListSelect}
      ${childProfileSelect}
      ${relationsFullSelect}`
    )
    .eq("parent_id", userRes.user.id)
    .order("created_at", { ascending: false });

  if (
    error &&
    (error.code === "42703" ||
      /does not exist|column/i.test(error.message))
  ) {
    const lot1Retry = await client
      .from("lists")
      .select(
        `${baseSelect}
        ${lot1ListSelect}
        ${relationsFullSelect}`
      )
      .eq("parent_id", userRes.user.id)
      .order("created_at", { ascending: false });
    data = lot1Retry.data as typeof data;
    error = lot1Retry.error;
  }

  if (
    error &&
    (error.code === "42703" ||
      /does not exist|column|relationship|gift_participations/i.test(error.message))
  ) {
    const fallback = await client
      .from("lists")
      .select(`${baseSelect}\n${relationsLegacySelect}`)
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

    const rawParticipations = Array.isArray(
      (row as { gift_participations?: unknown }).gift_participations
    )
      ? ((row as { gift_participations: unknown[] }).gift_participations as {
        id: string;
        list_id: string;
        gift_id: string;
        participation_type: string;
        guest_name: string;
        guest_email: string | null;
        guest_message: string | null;
        amount_cents: number;
        payment_method: string;
        payment_reference: string;
        status: string;
        thank_you_sent_at: string | null;
        created_at: string;
      }[])
      : [];

    const participations: SupabaseParticipationItem[] = rawParticipations
      .slice()
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
      .map((p) => {
        const cents = Math.max(0, Number(p.amount_cents ?? 0));
        const method: SupabaseParticipationItem["paymentMethod"] =
          p.payment_method === "bank_transfer" ||
            p.payment_method === "twint_wero" ||
            p.payment_method === "external_pot"
            ? p.payment_method
            : "direct_purchase";
        const status: SupabaseParticipationItem["status"] =
          p.status === "confirmed_by_parent" ||
            p.status === "purchased" ||
            p.status === "cancelled"
            ? p.status
            : "pledged";
        return {
          id: p.id,
          listId: p.list_id,
          giftId: p.gift_id,
          participationType:
            p.participation_type === "partial_pledge"
              ? "partial_pledge"
              : "full_reservation",
          guestName: p.guest_name,
          guestEmail: p.guest_email ?? null,
          guestMessage: p.guest_message ?? "",
          amountCents: cents,
          amountEuros: Math.round(cents) / 100,
          paymentMethod: method,
          paymentReference: p.payment_reference,
          status,
          thankYouSentAt: p.thank_you_sent_at ?? null,
          createdAtLabel: p.created_at
            ? new Date(p.created_at).toLocaleDateString("fr-FR", {
              day: "numeric",
              month: "short",
            })
            : "Récent",
        };
      });

    const participationsByGiftId = new Map<string, SupabaseParticipationItem[]>();
    for (const p of participations) {
      const bucket = participationsByGiftId.get(p.giftId) ?? [];
      bucket.push(p);
      participationsByGiftId.set(p.giftId, bucket);
    }

    const rawGifts = Array.isArray(row.gifts)
      ? (row.gifts as {
        id: string;
        position: number;
        source: string;
        title: string;
        category: string;
        price_cents: number;
        funded_cents?: number | null;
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
        const verifiedInStockOffers = comparedOffers.filter(
          (o) => o.priceVerified === true && o.inStock !== false
        );
        const bestPriceEuros =
          verifiedInStockOffers.length > 0
            ? verifiedInStockOffers[0].priceEuros
            : null;
        const normalizedStatus: SupabaseGiftItem["status"] =
          g.status === "funding" ||
            g.status === "reserved" ||
            g.status === "funded" ||
            g.status === "purchased"
            ? g.status
            : "available";

        return {
          id: g.id,
          position: g.position ?? 0,
          source: g.source === "parent_url" ? "parent_url" : "ai_curated",
          title: g.title,
          category: g.category || "Sélection",
          price: Math.round(Number(g.price_cents ?? 0)) / 100,
          fundedEuros: Math.round(Math.max(0, Number(g.funded_cents ?? 0))) / 100,
          merchant: g.merchant || "Boutique",
          externalUrl: g.external_url ?? null,
          imageUrl: g.image_url || EDITORIAL_IMAGES.heroGiftBox,
          whyIdeal: g.why_ideal || "",
          status: normalizedStatus,
          comparedOffers,
          offersUpdatedAt: g.offers_updated_at ?? null,
          bestPriceEuros,
          reservation: reservationByGiftId.get(g.id) ?? null,
          participations: participationsByGiftId.get(g.id) ?? [],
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
        listTitle: (row.title as string) || "Liste Jolylist",
        status:
          l.status === "active" || l.status === "warning" ? l.status : "done",
        title: l.title,
        detail: l.detail,
        badge: l.badge || "Suivi prix",
      }));

    const rowAny = row as Record<string, unknown>;
    const legacyIsPremium = Boolean(rowAny.is_premium);
    const premiumTier = normalizePremiumTier(rowAny.premium_tier, legacyIsPremium);
    const aiUsed = Math.max(
      Number(rowAny.ai_curation_count ?? 0),
      Number(rowAny.ai_generations_used ?? 0)
    );

    const rawChildGender =
      typeof rowAny.child_gender === "string"
        ? rowAny.child_gender.trim()
        : "";
    const childGender: ChildGender | null =
      rawChildGender === "Fille" ||
      rawChildGender === "Garçon" ||
      rawChildGender === "Neutre"
        ? rawChildGender
        : null;
    const rawChildAge = Number(rowAny.child_age);
    const childAge =
      rowAny.child_age !== null &&
      rowAny.child_age !== undefined &&
      Number.isFinite(rawChildAge) &&
      rawChildAge >= 0 &&
      rawChildAge <= 18
        ? Math.round(rawChildAge)
        : null;
    const childPassions = Array.isArray(rowAny.child_passions)
      ? rowAny.child_passions
          .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
          .slice(0, 8)
      : [];

    return {
      id: row.id as string,
      slug: row.slug as string,
      title: row.title as string,
      childName:
        typeof rowAny.child_name === "string" && rowAny.child_name.trim()
          ? rowAny.child_name.trim()
          : null,
      childAge,
      childGender,
      childPassions,
      aiDescription:
        typeof rowAny.ai_description === "string" &&
        rowAny.ai_description.trim()
          ? rowAny.ai_description.trim()
          : null,
      occasion: row.occasion as string,
      eventDate: (row.event_date as string | null) ?? null,
      status: row.status as string,
      isPremium: premiumTier !== "free",
      premiumTier,
      premiumUnlockedAt: (rowAny.premium_unlocked_at as string | null) ?? null,
      aiGenerationsUsed: aiUsed,
      partialFundingEnabled: Boolean(rowAny.partial_funding_enabled),
      paymentBeneficiary: (rowAny.payment_beneficiary as string | null) ?? null,
      paymentIban: (rowAny.payment_iban as string | null) ?? null,
      paymentBic: (rowAny.payment_bic as string | null) ?? null,
      paymentTwintPhone: (rowAny.payment_twint_phone as string | null) ?? null,
      paymentWeroContact: (rowAny.payment_wero_contact as string | null) ?? null,
      externalPotUrl: (rowAny.external_pot_url as string | null) ?? null,
      externalPotLabel: (rowAny.external_pot_label as string | null) ?? null,
      shareShippingOnReserve: Boolean(rowAny.share_shipping_on_reserve),
      themePreset: isValidListThemePreset(rowAny.theme_preset)
        ? (rowAny.theme_preset as ListThemePreset)
        : "classic",
      themeStyle:
        typeof rowAny.theme_style === "string" && rowAny.theme_style
          ? rowAny.theme_style
          : "sage",
      welcomeMessage: (rowAny.welcome_message as string | null) ?? null,
      coverImageUrl: (rowAny.cover_image_url as string | null) ?? null,
      eventTime: (rowAny.event_time as string | null) ?? null,
      eventLocation: (rowAny.event_location as string | null) ?? null,
      rsvpEnabled: Boolean(rowAny.rsvp_enabled),
      invitationText: (rowAny.invitation_text as string | null) ?? null,
      giftsCount: gifts.length,
      gifts,
      reservations: activeReservations,
      participations,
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
      priceVerified?: unknown;
      verifiedAt?: unknown;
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
      priceVerified: obj.priceVerified === true,
      verifiedAt: typeof obj.verifiedAt === "string" ? obj.verifiedAt : null,
    });
  }
  return parsed.sort((a, b) => {
    const aVerified = a.priceVerified === true && a.inStock !== false ? 0 : 1;
    const bVerified = b.priceVerified === true && b.inStock !== false ? 0 : 1;
    if (aVerified !== bVerified) return aVerified - bVerified;
    return a.priceEuros - b.priceEuros;
  });
}

/**
 * Charge une liste publique active depuis Supabase par son slug (pour la Vue Invité V2).
 * Calcule les indicateurs booléens (`hasBankTransfer`, `hasTwintWero`, `hasExternalPot`) côté
 * serveur sans jamais exposer `payment_iban`, `payment_bic`, `payment_twint_phone`,
 * `payment_wero_contact`, `external_pot_url`, `shipping_address_json`, `guest_name` ni `guest_message`.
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

  const serverServiceKey =
    typeof window === "undefined"
      ? process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
      : undefined;
  const useServiceClient =
    Boolean(serverServiceKey) && !serverServiceKey!.includes("votre-cle");

  const client = createClient(url, useServiceClient ? serverServiceKey! : anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const v2PublicCols =
    "id, slug, title, occasion, event_date, status, is_premium, premium_tier, partial_funding_enabled, share_shipping_on_reserve, external_pot_label, theme_style, cover_image_url, event_time, event_location, rsvp_enabled";
  const v2CoreCols = useServiceClient
    ? `${v2PublicCols}, payment_iban, payment_twint_phone, payment_wero_contact, external_pot_url`
    : v2PublicCols;

  const { data: rawListRow, error: initialListErr } = await client
    .from("lists")
    .select(`${v2CoreCols}, theme_preset, welcome_message`)
    .eq("slug", resolvedSlug)
    .eq("status", "active")
    .maybeSingle();

  let listRow: Record<string, unknown> | null =
    (rawListRow as unknown as Record<string, unknown> | null) ?? null;
  let listErr = initialListErr;

  if (
    listErr &&
    (listErr.code === "42703" ||
      /does not exist|column/i.test(listErr.message))
  ) {
    const coreRetry = await client
      .from("lists")
      .select(v2CoreCols)
      .eq("slug", resolvedSlug)
      .eq("status", "active")
      .maybeSingle();
    listRow =
      (coreRetry.data as unknown as Record<string, unknown> | null) ?? null;
    listErr = coreRetry.error;

    if (
      listErr &&
      (listErr.code === "42703" ||
        /does not exist|column/i.test(listErr.message))
    ) {
      const fallback = await client
        .from("lists")
        .select(
          "id, slug, title, occasion, event_date, status, is_premium, share_shipping_on_reserve"
        )
        .eq("slug", resolvedSlug)
        .eq("status", "active")
        .maybeSingle();
      listRow =
        (fallback.data as unknown as Record<string, unknown> | null) ?? null;
      listErr = fallback.error;
    }
  }

  if (listErr || !listRow) return null;

  const listId = String(listRow.id);

  let { data: giftRows, error: giftErr } = await client
    .from("gifts")
    .select(
      "id, position, source, title, category, price_cents, funded_cents, merchant, external_url, image_url, why_ideal, status, compared_offers_json, offers_updated_at, best_price_cents"
    )
    .eq("list_id", listId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  if (
    giftErr &&
    (giftErr.code === "42703" || /does not exist|column/i.test(giftErr.message))
  ) {
    const legacyGifts = await client
      .from("gifts")
      .select(
        "id, position, source, title, category, price_cents, merchant, external_url, image_url, why_ideal, status, compared_offers_json, offers_updated_at, best_price_cents"
      )
      .eq("list_id", listId)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });
    giftRows = legacyGifts.data as typeof giftRows;
    giftErr = legacyGifts.error;
  }

  const gifts = (giftRows ?? []).map((g) => {
    const gAny = g as Record<string, unknown>;
    const price = Math.round(Number(g.price_cents ?? 0)) / 100;
    const fundedCents = Math.max(0, Number(gAny.funded_cents ?? 0));
    const rawStatus = String(g.status ?? "available");
    const status: "available" | "funding" | "reserved" | "funded" | "purchased" =
      rawStatus === "funding" ||
        rawStatus === "reserved" ||
        rawStatus === "funded" ||
        rawStatus === "purchased"
        ? rawStatus
        : fundedCents > 0
          ? fundedCents >= Number(g.price_cents ?? 0)
            ? "funded"
            : "funding"
          : "available";
    const comparedOffers = parseComparedOffersJson(g.compared_offers_json);
    const verifiedInStockOffers = comparedOffers.filter(
      (o) => o.priceVerified === true && o.inStock !== false
    );
    const bestPriceEuros =
      verifiedInStockOffers.length > 0
        ? verifiedInStockOffers[0].priceEuros
        : null;
    const fundedAmount =
      status === "reserved" || status === "purchased" || status === "funded"
        ? price
        : Math.round(fundedCents) / 100;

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
          : status === "funded"
            ? "Offert à 100 % ✓"
            : status === "reserved"
              ? "Réservé par un proche • Zéro doublon"
              : status === "funding"
                ? "Participation partielle en cours"
                : "Disponible",
      externalUrl: (g.external_url as string | undefined) ?? undefined,
      fundedCents,
      fundedAmount,
      status,
      comparedOffers,
      offersUpdatedAt: (g.offers_updated_at as string | null) ?? null,
      bestPriceEuros,
      agentPurchased: status === "purchased",
    };
  });

  const targetTotal = gifts.reduce((sum, g) => sum + g.price, 0);
  const collectedTotal = gifts.reduce((sum, g) => sum + g.fundedAmount, 0);

  // Extraire le prénom depuis le titre (ex: "Anniversaire de Léo (7 ans)")
  const nameMatch = (listRow.title as string).match(/de\s+([^(]+)/i);
  const childName = nameMatch?.[1]?.trim() || "ton enfant";
  const ageMatch = (listRow.title as string).match(/(\d+)\s*ans/i);
  const childAge = ageMatch ? Number(ageMatch[1]) : 7;

  const rowAny = listRow as Record<string, unknown>;
  const legacyIsPremium = Boolean(rowAny.is_premium);
  const premiumTier = normalizePremiumTier(rowAny.premium_tier, legacyIsPremium);

  const hasBankTransfer = useServiceClient
    ? isValidIban((rowAny.payment_iban as string | null) ?? null)
    : false;
  const hasTwintWero = useServiceClient
    ? Boolean(
      String(rowAny.payment_twint_phone ?? "").trim() ||
      String(rowAny.payment_wero_contact ?? "").trim()
    )
    : false;
  const rawPotUrl = useServiceClient
    ? String(rowAny.external_pot_url ?? "").trim()
    : "";
  const hasExternalPot = rawPotUrl.startsWith("https://");

  const rawThemeStyle =
    typeof rowAny.theme_style === "string"
      ? rowAny.theme_style.trim().toLowerCase()
      : "sage";
  const themeStyle: GiftList["themeStyle"] =
    rawThemeStyle === "terracotta" ||
      rawThemeStyle === "cosmos" ||
      rawThemeStyle === "pastel"
      ? rawThemeStyle
      : "sage";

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
    shareUrl: `jolylist.com/liste/${listRow.slug}`,
    targetTotal,
    collectedTotal,
    isPremium: premiumTier !== "free",
    premiumTier,
    partialFundingEnabled: Boolean(rowAny.partial_funding_enabled),
    hasBankTransfer,
    hasTwintWero,
    hasExternalPot,
    externalPotUrl: null,
    externalPotLabel: (rowAny.external_pot_label as string | null) ?? null,
    shareShippingOnReserve: Boolean(rowAny.share_shipping_on_reserve),
    themePreset: isValidListThemePreset(rowAny.theme_preset)
      ? (rowAny.theme_preset as ListThemePreset)
      : "classic",
    themeStyle,
    welcomeMessage: (rowAny.welcome_message as string | null) ?? null,
    coverImageUrl: (rowAny.cover_image_url as string | null) ?? null,
    eventTime: (rowAny.event_time as string | null) ?? null,
    eventLocation: (rowAny.event_location as string | null) ?? null,
    rsvpEnabled:
      Boolean(rowAny.rsvp_enabled) &&
      hasEventPackAccess(premiumTier, legacyIsPremium),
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
  if (!client) return { ok: false, error: "Service momentanément indisponible." };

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
    ean?: string | null;
    category?: string;
    whyIdeal?: string;
    position?: number;
    source?: "ai_curated" | "parent_url";
  }
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Service momentanément indisponible." };

  const trimmedUrl = toSafeHttpsUrl(gift.externalUrl);
  const safeImageUrl =
    toSafeImageSrc(gift.imageUrl) ?? EDITORIAL_IMAGES.heroGiftBox;
  const baseGiftInsert = {
    list_id: listId,
    position: gift.position ?? 0,
    source: gift.source ?? (trimmedUrl ? "parent_url" : "ai_curated"),
    title: gift.title.trim(),
    category:
      gift.category?.trim() ||
      (trimmedUrl ? "Lien choisi par le parent" : "Sélection"),
    price_cents: Math.max(100, Math.round(gift.price * 100)),
    merchant: gift.merchant.trim() || "Boutique partenaire",
    external_url: trimmedUrl,
    image_url: safeImageUrl,
    why_ideal:
      gift.whyIdeal?.trim() ||
      (trimmedUrl
        ? "Cadeau identifié directement par le parent."
        : "Cadeau ajouté depuis le tableau de bord parent."),
    status: "available",
  };
  const cleanEan =
    typeof gift.ean === "string" && /^\d{8,14}$/.test(gift.ean.trim())
      ? gift.ean.trim()
      : null;

  let { error } = await client
    .from("gifts")
    .insert({ ...baseGiftInsert, ean: cleanEan });
  if (
    error &&
    (error.code === "42703" || /does not exist|column/i.test(error.message))
  ) {
    const retry = await client.from("gifts").insert(baseGiftInsert);
    error = retry.error;
  }

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function deleteGiftFromSupabaseList(
  giftId: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Service momentanément indisponible." };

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
  if (!client) return { ok: false, error: "Service momentanément indisponible." };

  const safeImageUrl = toSafeImageSrc(imageUrl);
  if (!safeImageUrl) {
    return {
      ok: false,
      error: "L'URL de l'image doit commencer par https://",
    };
  }

  const { error } = await client
    .from("gifts")
    .update({ image_url: safeImageUrl, updated_at: new Date().toISOString() })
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
  if (!client) return { ok: false, error: "Service momentanément indisponible." };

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
    partialFundingEnabled?: boolean;
    paymentBeneficiary?: string | null;
    paymentIban?: string | null;
    paymentBic?: string | null;
    paymentTwintPhone?: string | null;
    paymentWeroContact?: string | null;
    externalPotUrl?: string | null;
    externalPotLabel?: string | null;
    themePreset?: ListThemePreset;
    themeStyle?: string;
    welcomeMessage?: string | null;
    coverImageUrl?: string | null;
    eventTime?: string | null;
    eventLocation?: string | null;
    rsvpEnabled?: boolean;
    invitationText?: string | null;
  }
): Promise<{ ok: boolean; code?: string; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Service momentanément indisponible." };

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (typeof settings.shareShippingOnReserve === "boolean") {
    patch.share_shipping_on_reserve = settings.shareShippingOnReserve;
  }
  if (typeof settings.partialFundingEnabled === "boolean") {
    patch.partial_funding_enabled = settings.partialFundingEnabled;
  }
  if (settings.paymentBeneficiary !== undefined) {
    patch.payment_beneficiary =
      settings.paymentBeneficiary?.trim().slice(0, 120) || null;
  }
  if (settings.paymentIban !== undefined) {
    const rawIban = settings.paymentIban?.trim() || "";
    if (rawIban && !isValidIban(rawIban)) {
      return { ok: false, error: "Format IBAN invalide (vérifie les chiffres)." };
    }
    patch.payment_iban = rawIban ? normalizeIban(rawIban) : null;
  }
  if (settings.paymentBic !== undefined) {
    const rawBic = settings.paymentBic?.trim() || "";
    if (rawBic && !isValidBic(rawBic)) {
      return { ok: false, error: "Format BIC / SWIFT invalide (8 ou 11 caractères)." };
    }
    patch.payment_bic = rawBic ? normalizeBic(rawBic) : null;
  }
  if (settings.paymentTwintPhone !== undefined) {
    patch.payment_twint_phone =
      settings.paymentTwintPhone?.trim().slice(0, 30) || null;
  }
  if (settings.paymentWeroContact !== undefined) {
    patch.payment_wero_contact =
      settings.paymentWeroContact?.trim().slice(0, 120) || null;
  }
  if (settings.externalPotUrl !== undefined) {
    const clean = settings.externalPotUrl?.trim() || null;
    const safeUrl = clean ? toSafeHttpsUrl(clean) : null;
    if (clean && !safeUrl) {
      return {
        ok: false,
        error: "Le lien cagnotte externe doit être une URL https:// valide.",
      };
    }
    patch.external_pot_url = safeUrl;
  }
  if (settings.externalPotLabel !== undefined) {
    patch.external_pot_label =
      settings.externalPotLabel?.trim().slice(0, 80) || null;
  }
  if (settings.themePreset !== undefined) {
    if (!isValidListThemePreset(settings.themePreset)) {
      return { ok: false, error: "Thème visuel invalide." };
    }
    patch.theme_preset = settings.themePreset;
  }
  if (settings.themeStyle !== undefined) {
    patch.theme_style = settings.themeStyle.trim().slice(0, 40) || "sage";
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
  if (settings.eventTime !== undefined) {
    patch.event_time = settings.eventTime?.trim().slice(0, 32) || null;
  }
  if (settings.eventLocation !== undefined) {
    patch.event_location = settings.eventLocation?.trim().slice(0, 240) || null;
  }
  if (typeof settings.rsvpEnabled === "boolean") {
    patch.rsvp_enabled = settings.rsvpEnabled;
  }
  if (settings.invitationText !== undefined) {
    patch.invitation_text =
      settings.invitationText?.trim().slice(0, 2000) || null;
  }

  const { error } = await client.from("lists").update(patch).eq("id", listId);
  if (error) {
    if (error.message.includes("PASS_REQUIRED")) {
      return {
        ok: false,
        code: "PASS_REQUIRED",
        error:
          "Cette option de personnalisation est réservée aux formules Pack Fête / Pack Complet.",
      };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function startPremiumTierCheckout(
  listId: string,
  tier: PaidPremiumTier
): Promise<{ ok: boolean; code?: string; checkoutUrl?: string; error?: string }> {
  const res = await postAuthenticatedParentApi<{
    ok?: boolean;
    code?: string;
    checkoutUrl?: string;
    error?: string;
  }>(
    "/api/stripe/checkout",
    {
      listId,
      tier,
      waivedWithdrawalRight: true,
    },
    "Impossible d'ouvrir le paiement Stripe."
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

export async function startListPassCheckout(
  listId: string,
  customization?: Partial<ListCustomizationDraft>
): Promise<{ ok: boolean; code?: string; checkoutUrl?: string; error?: string }> {
  void customization;
  return startPremiumTierCheckout(listId, "full_pack");
}

export async function verifyStripePremiumSession(
  listId: string,
  sessionId?: string | null
): Promise<{
  ok: boolean;
  code?: string;
  tier?: PaidPremiumTier;
  duplicate?: boolean;
  error?: string;
}> {
  const res = await postAuthenticatedParentApi<{
    ok?: boolean;
    code?: string;
    tier?: PaidPremiumTier;
    duplicate?: boolean;
    error?: string;
  }>(
    "/api/stripe/verify-session",
    {
      listId,
      ...(sessionId ? { sessionId } : {}),
    },
    "Impossible de vérifier la session Stripe."
  );

  if (!res.ok) {
    return {
      ok: false,
      code: res.data?.code,
      error: res.error,
    };
  }

  return {
    ok: true,
    tier: res.data.tier,
    duplicate: Boolean(res.data.duplicate),
  };
}

export async function updateParticipationStatusByParent(
  participationId: string,
  status: "confirmed_by_parent" | "purchased" | "cancelled"
): Promise<{ ok: boolean; giftStatus?: string; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Service momentanément indisponible." };

  try {
    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) {
      return { ok: false, error: "Session parent expirée." };
    }

    const res = await fetch("/api/participations", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ participationId, status }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      giftStatus?: string;
      error?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || "Impossible de mettre à jour la participation.",
      };
    }
    return { ok: true, giftStatus: data.giftStatus };
  } catch {
    return {
      ok: false,
      error: "Erreur réseau lors de la mise à jour de la participation.",
    };
  }
}

export async function fetchListRsvpsForParent(listId: string): Promise<{
  ok: boolean;
  rsvps: SupabaseRsvpItem[];
  summary: RsvpSummary | null;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, rsvps: [], summary: null };

  try {
    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) return { ok: false, rsvps: [], summary: null };

    const res = await fetch(`/api/rsvp?listId=${encodeURIComponent(listId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data = (await res.json()) as {
      ok?: boolean;
      rsvps?: SupabaseRsvpItem[];
      summary?: RsvpSummary;
      error?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        rsvps: [],
        summary: null,
        error: data.error,
      };
    }
    return {
      ok: true,
      rsvps: data.rsvps ?? [],
      summary: data.summary ?? null,
    };
  } catch {
    return { ok: false, rsvps: [], summary: null };
  }
}

export async function generateInvitationForList(
  listId: string,
  options?: { eventTime?: string; eventLocation?: string; tone?: string }
): Promise<{
  ok: boolean;
  code?: string;
  invitationText?: string;
  listUrl?: string;
  error?: string;
}> {
  const res = await postAuthenticatedParentApi<{
    ok?: boolean;
    code?: string;
    invitationText?: string;
    listUrl?: string;
    error?: string;
  }>(
    "/api/parent/generate-invitation",
    { listId, ...(options ?? {}) },
    "Impossible de générer l'invitation."
  );

  if (!res.ok) {
    return { ok: false, code: res.data?.code, error: res.error };
  }
  return {
    ok: true,
    invitationText: res.data.invitationText,
    listUrl: res.data.listUrl,
  };
}

export async function generateThankYouForParticipation(payload: {
  listId: string;
  participationId: string;
  sendEmail?: boolean;
  customText?: string;
}): Promise<{
  ok: boolean;
  code?: string;
  thankYouText?: string;
  emailSent?: boolean;
  emailError?: string;
  error?: string;
}> {
  const res = await postAuthenticatedParentApi<{
    ok?: boolean;
    code?: string;
    thankYouText?: string;
    emailSent?: boolean;
    emailError?: string;
    error?: string;
  }>(
    "/api/parent/generate-thank-you",
    payload,
    "Impossible de générer le message de remerciement."
  );

  if (!res.ok) {
    return {
      ok: false,
      code: res.data?.code,
      thankYouText: res.data?.thankYouText,
      error: res.error,
    };
  }
  return {
    ok: true,
    thankYouText: res.data.thankYouText,
    emailSent: res.data.emailSent,
    emailError: res.data.emailError,
  };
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
  if (!client) return { ok: false, error: "Service momentanément indisponible." };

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
  if (!client) return { ok: false, error: "Service momentanément indisponible." };

  try {
    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) {
      return {
        ok: false,
        error: "Reconnecte-toi pour continuer.",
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
    return { ok: false, error: "Service momentanément indisponible." };
  }
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    return { ok: false, error: "Indique ton adresse e-mail." };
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
    "Impossible de supprimer ton compte pour le moment."
  );
  if (!res.ok) {
    return { ok: false, error: res.error, blockers: res.data?.blockers };
  }
  return { ok: true };
}
