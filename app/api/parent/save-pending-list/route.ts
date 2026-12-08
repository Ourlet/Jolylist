import { randomBytes } from "node:crypto";
import {
  EDITORIAL_IMAGES,
  type ChildGender,
  type ListOccasion,
} from "@/lib/mock-data";
import {
  isValidBic,
  isValidIban,
  normalizeBic,
  normalizeIban,
} from "@/lib/payment-direct";
import {
  checkRateLimit,
  getClientIp,
  isUuid,
  normalizeIpForRateLimit,
  sanitizePromptText,
} from "@/lib/security";
import { getSupabaseAdminClient } from "@/lib/stripe";
import {
  jsonNoStore,
  readJsonUtf8,
  slugifyFrench,
  toSafeHttpsUrl,
  toSafeImageSrc,
} from "@/lib/utils";

export const maxDuration = 30;

const IP_RATE_LIMIT = 5;
const USER_RATE_LIMIT = 3;
const RATE_WINDOW_MS = 10 * 60_000;
const MAX_ACCOUNT_AGE_MS = 10 * 60_000;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_GENDERS = new Set<ChildGender>(["Fille", "Garçon", "Neutre"]);
const ALLOWED_OCCASIONS = new Set<ListOccasion>([
  "Anniversaire",
  "Noël",
  "Naissance",
  "Naissance / Baptême",
  "Autre",
]);

interface PendingGiftInput {
  id?: string;
  title?: string;
  category?: string;
  price?: number;
  merchant?: string;
  externalUrl?: string | null;
  ean?: string | null;
  imageUrl?: string | null;
  whyIdeal?: string | null;
}

interface PendingListInput {
  slug?: string;
  title?: string;
  childName?: string;
  childAge?: number;
  childGender?: string;
  passions?: string[];
  aiDescription?: string;
  occasion?: string;
  eventDate?: string;
  shippingAddress?: {
    fullName?: string;
    street?: string;
    postalCode?: string;
    city?: string;
    country?: string;
    phone?: string;
  };
  partialFundingEnabled?: boolean;
  paymentBeneficiary?: string | null;
  paymentIban?: string | null;
  paymentBic?: string | null;
  paymentTwintPhone?: string | null;
  paymentWeroContact?: string | null;
  externalPotUrl?: string | null;
  externalPotLabel?: string | null;
  shareShippingOnReserve?: boolean;
  gifts?: PendingGiftInput[];
}

interface SavePendingListBody {
  userId?: string;
  email?: string;
  list?: PendingListInput;
}

/**
 * POST /api/parent/save-pending-list
 * Enregistre la 1re liste d'un parent fraîchement inscrit lorsque la confirmation e-mail est active
 * (`signUp` renvoie `user.id` sans `session`), afin qu'elle soit déjà prête sur `/dashboard`.
 */
export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const rateIp = normalizeIpForRateLimit(clientIp);
    const ipRate = checkRateLimit(
      `save-pending-list-ip:${rateIp}`,
      IP_RATE_LIMIT,
      RATE_WINDOW_MS
    );
    if (!ipRate.allowed) {
      return Response.json(
        {
          ok: false,
          error:
            "Trop de tentatives. Patiente quelques instants avant de réessayer.",
        },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(ipRate.retryAfterSeconds),
          },
        }
      );
    }

    let body: SavePendingListBody;
    try {
      body = await readJsonUtf8<SavePendingListBody>(request);
    } catch {
      return jsonNoStore({ ok: false, error: "Requête JSON invalide." }, 400);
    }

    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    const rawEmail = typeof body.email === "string" ? body.email.trim() : "";
    const normalizedEmail = rawEmail.toLowerCase();

    if (!isUuid(userId) || !EMAIL_RE.test(normalizedEmail)) {
      return jsonNoStore(
        { ok: false, error: "Identifiants de compte invalides." },
        400
      );
    }

    const userRate = checkRateLimit(
      `save-pending-list-user:${userId}`,
      USER_RATE_LIMIT,
      RATE_WINDOW_MS
    );
    if (!userRate.allowed) {
      return Response.json(
        {
          ok: false,
          error:
            "Trop de tentatives pour ce compte. Patiente quelques instants.",
        },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(userRate.retryAfterSeconds),
          },
        }
      );
    }

    const rawList = body.list;
    if (!rawList || typeof rawList !== "object") {
      return jsonNoStore({ ok: false, error: "Données de liste manquantes." }, 400);
    }

    const title = sanitizePromptText(rawList.title, 160);
    const childName = sanitizePromptText(rawList.childName, 80) || "ton enfant";
    const childAge =
      typeof rawList.childAge === "number" &&
      Number.isFinite(rawList.childAge) &&
      rawList.childAge >= 0 &&
      rawList.childAge <= 18
        ? Math.round(rawList.childAge)
        : 7;

    const childGender: ChildGender =
      typeof rawList.childGender === "string" &&
      ALLOWED_GENDERS.has(rawList.childGender.trim() as ChildGender)
        ? (rawList.childGender.trim() as ChildGender)
        : "Neutre";

    const childPassions = Array.isArray(rawList.passions)
      ? rawList.passions
          .map((p) => sanitizePromptText(p, 30))
          .filter(Boolean)
          .slice(0, 8)
      : [];

    const aiDescription = sanitizePromptText(rawList.aiDescription, 300) || null;

    const occasion: ListOccasion =
      typeof rawList.occasion === "string" &&
      ALLOWED_OCCASIONS.has(rawList.occasion.trim() as ListOccasion)
        ? (rawList.occasion.trim() as ListOccasion)
        : "Anniversaire";

    const rawEventDate =
      typeof rawList.eventDate === "string" ? rawList.eventDate.trim() : "";
    const eventDate = ISO_DATE_RE.test(rawEventDate) ? rawEventDate : null;

    if (!title || title.length > 160) {
      return jsonNoStore({ ok: false, error: "Titre de liste invalide." }, 400);
    }

    if (
      !Array.isArray(rawList.gifts) ||
      rawList.gifts.length === 0 ||
      rawList.gifts.length > 50
    ) {
      return jsonNoStore(
        { ok: false, error: "La liste doit contenir entre 1 et 50 cadeaux." },
        400
      );
    }

    const sanitizedGifts: Array<{
      position: number;
      source: "ai_curated" | "parent_url";
      title: string;
      category: string;
      price_cents: number;
      merchant: string;
      external_url: string | null;
      ean?: string | null;
      image_url: string;
      why_ideal: string;
      status: "available";
    }> = [];

    for (let i = 0; i < rawList.gifts.length; i += 1) {
      const gift = rawList.gifts[i];
      if (!gift || typeof gift !== "object") continue;
      const giftTitle = sanitizePromptText(gift.title, 140);
      const price = Number(gift.price);
      if (
        !giftTitle ||
        !Number.isFinite(price) ||
        price <= 0 ||
        price > 50_000
      ) {
        return jsonNoStore(
          { ok: false, error: "Un des cadeaux contient un titre ou prix invalide." },
          400
        );
      }

      const category = sanitizePromptText(gift.category, 80) || "Sélection";
      const giftId = typeof gift.id === "string" ? gift.id.trim() : "";
      const source: "ai_curated" | "parent_url" =
        giftId.startsWith("url-") || category === "Lien choisi par le parent"
          ? "parent_url"
          : "ai_curated";

      sanitizedGifts.push({
        position: sanitizedGifts.length,
        source,
        title: giftTitle,
        category,
        price_cents: Math.max(1, Math.round(price * 100)),
        merchant:
          sanitizePromptText(gift.merchant, 80) || "Boutique partenaire",
        external_url: toSafeHttpsUrl(gift.externalUrl),
        ean:
          typeof gift.ean === "string" && /^\d{8,14}$/.test(gift.ean.trim())
            ? gift.ean.trim()
            : null,
        image_url:
          toSafeImageSrc(gift.imageUrl) ?? EDITORIAL_IMAGES.heroGiftBox,
        why_ideal:
          sanitizePromptText(gift.whyIdeal, 400) ||
          "Cadeau sélectionné par les parents.",
        status: "available",
      });
    }

    if (sanitizedGifts.length === 0) {
      return jsonNoStore(
        { ok: false, error: "Aucun cadeau valide dans la liste." },
        400
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return jsonNoStore(
        { ok: false, error: "Service momentanément indisponible." },
        503
      );
    }

    // 1. Vérifier côté serveur l'existence et l'état non confirmé du compte fraîchement créé
    const { data: userLookup, error: userErr } =
      await supabaseAdmin.auth.admin.getUserById(userId);
    const authUser = userLookup?.user ?? null;

    const authEmail = (authUser?.email ?? "").trim().toLowerCase();
    const createdAtMs = Date.parse(authUser?.created_at ?? "");
    const ageMs = Date.now() - createdAtMs;

    if (
      userErr ||
      !authUser ||
      !authEmail ||
      authEmail !== normalizedEmail ||
      Boolean(authUser.email_confirmed_at) ||
      !Number.isFinite(createdAtMs) ||
      ageMs < -60_000 ||
      ageMs > MAX_ACCOUNT_AGE_MS
    ) {
      return jsonNoStore(
        { ok: false, error: "Enregistrement impossible pour ce compte." },
        403
      );
    }

    let normalizedSlug = (
      slugifyFrench(typeof rawList.slug === "string" ? rawList.slug : "") ||
      `${slugifyFrench(childName) || "liste"}-${childAge}ans-${randomBytes(2).toString("hex")}`
    ).slice(0, 80);

    const rawAddr = rawList.shippingAddress ?? {};
    const shippingAddress = {
      fullName:
        sanitizePromptText(rawAddr.fullName, 120) || `Famille de ${childName}`,
      street: sanitizePromptText(rawAddr.street, 180),
      postalCode: sanitizePromptText(rawAddr.postalCode, 20),
      city: sanitizePromptText(rawAddr.city, 100),
      country: sanitizePromptText(rawAddr.country, 80) || "France",
      ...(rawAddr.phone
        ? { phone: sanitizePromptText(rawAddr.phone, 30) }
        : {}),
    };

    const cleanIban =
      typeof rawList.paymentIban === "string" && isValidIban(rawList.paymentIban)
        ? normalizeIban(rawList.paymentIban)
        : null;
    const cleanBic =
      typeof rawList.paymentBic === "string" && isValidBic(rawList.paymentBic)
        ? normalizeBic(rawList.paymentBic)
        : null;
    const cleanPotUrl = toSafeHttpsUrl(rawList.externalPotUrl);

    const paymentBeneficiary =
      sanitizePromptText(rawList.paymentBeneficiary, 120) || null;
    const paymentTwintPhone =
      sanitizePromptText(rawList.paymentTwintPhone, 30) || null;
    const paymentWeroContact =
      sanitizePromptText(rawList.paymentWeroContact, 120) || null;
    const externalPotLabel =
      sanitizePromptText(rawList.externalPotLabel, 80) || null;

    // 2. Enregistrement transactionnel atomique (profil + liste + cadeaux sous verrou)
    const { data: atomicRes, error: atomicErr } = await supabaseAdmin.rpc(
      "save_pending_list_atomic",
      {
        p_user_id: userId,
        p_email: normalizedEmail,
        p_profile: {
          full_name: shippingAddress.fullName,
          shipping_street: shippingAddress.street || null,
          shipping_postal_code: shippingAddress.postalCode || null,
          shipping_city: shippingAddress.city || null,
          shipping_country: shippingAddress.country,
        },
        p_list: {
          slug: normalizedSlug,
          title,
          occasion,
          event_date: eventDate,
          shipping_address_json: shippingAddress,
          partial_funding_enabled: Boolean(rawList.partialFundingEnabled),
          payment_beneficiary: paymentBeneficiary,
          payment_iban: cleanIban,
          payment_bic: cleanBic,
          payment_twint_phone: paymentTwintPhone,
          payment_wero_contact: paymentWeroContact,
          external_pot_url: cleanPotUrl,
          external_pot_label: externalPotLabel,
          share_shipping_on_reserve: Boolean(rawList.shareShippingOnReserve),
          child_name: childName,
          child_age: childAge,
          child_gender: childGender,
          child_passions: childPassions,
          ai_description: aiDescription,
        },
        p_gifts: sanitizedGifts,
      }
    );

    const isMissingAtomicRpc =
      Boolean(atomicErr) &&
      (atomicErr!.code === "42883" ||
        /could not find|does not exist/i.test(atomicErr!.message));

    if (!atomicErr && atomicRes && typeof atomicRes === "object") {
      const resObj = atomicRes as {
        ok?: unknown;
        already_exists?: unknown;
        reason?: unknown;
        slug?: unknown;
        list_id?: unknown;
      };
      if (resObj.ok === true) {
        return jsonNoStore(
          {
            ok: true,
            ...(resObj.already_exists ? { alreadyExists: true } : {}),
            slug: String(resObj.slug),
            listId: String(resObj.list_id),
          },
          200
        );
      }
      if (resObj.reason === "conflict") {
        return jsonNoStore(
          { ok: false, error: "Une liste existe déjà pour ce compte." },
          409
        );
      }
      return jsonNoStore(
        { ok: false, error: "Impossible d'enregistrer la liste pour le moment." },
        500
      );
    }

    if (!isMissingAtomicRpc) {
      return jsonNoStore(
        { ok: false, error: "Impossible d'enregistrer la liste pour le moment." },
        500
      );
    }

    // Filet de rétrocompatibilité avant exécution du SQL P3
    const { data: existingLists, error: existingErr } = await supabaseAdmin
      .from("lists")
      .select("id, slug, title")
      .eq("parent_id", userId);

    if (existingErr) {
      return jsonNoStore(
        { ok: false, error: "Impossible de vérifier les listes existantes." },
        500
      );
    }

    if (Array.isArray(existingLists) && existingLists.length > 0) {
      const normalizedTitleLower = title.toLowerCase();
      const matchingExisting = existingLists.find((row) => {
        const rowSlug = String(row.slug ?? "").trim().toLowerCase();
        const rowTitle = String(row.title ?? "").trim().toLowerCase();
        return (
          rowSlug === normalizedSlug.toLowerCase() ||
          rowTitle === normalizedTitleLower
        );
      });

      if (matchingExisting) {
        return jsonNoStore(
          {
            ok: true,
            alreadyExists: true,
            slug: String(matchingExisting.slug),
            listId: String(matchingExisting.id),
          },
          200
        );
      }

      return jsonNoStore(
        { ok: false, error: "Une liste existe déjà pour ce compte." },
        409
      );
    }

    const { error: profileErr } = await supabaseAdmin.from("profiles").upsert({
      id: userId,
      email: normalizedEmail,
      full_name: shippingAddress.fullName,
      shipping_street: shippingAddress.street || null,
      shipping_postal_code: shippingAddress.postalCode || null,
      shipping_city: shippingAddress.city || null,
      shipping_country: shippingAddress.country,
    });

    if (profileErr) {
      return jsonNoStore(
        { ok: false, error: "Impossible d'initialiser le profil parent." },
        500
      );
    }

    const { data: slugCollision } = await supabaseAdmin
      .from("lists")
      .select("id")
      .eq("slug", normalizedSlug)
      .maybeSingle();

    if (slugCollision) {
      normalizedSlug = `${normalizedSlug.slice(0, 75)}-${randomBytes(2).toString("hex")}`;
    }

    const baseInsert = {
      slug: normalizedSlug,
      parent_id: userId,
      title,
      occasion,
      event_date: eventDate,
      status: "active",
      shipping_address_json: shippingAddress,
      bonus_savings_cents: 0,
      is_premium: false,
      ai_generations_used: 0,
    };

    const extendedInsert = {
      ...baseInsert,
      premium_tier: "free",
      ai_curation_count: 0,
      theme_style: "sage",
      theme_preset: "classic",
      welcome_message: null,
      cover_image_url: null,
      rsvp_enabled: false,
      invitation_text: null,
      partial_funding_enabled: Boolean(rawList.partialFundingEnabled),
      payment_beneficiary: paymentBeneficiary,
      payment_iban: cleanIban,
      payment_bic: cleanBic,
      payment_twint_phone: paymentTwintPhone,
      payment_wero_contact: paymentWeroContact,
      external_pot_url: cleanPotUrl,
      external_pot_label: externalPotLabel,
      share_shipping_on_reserve: Boolean(rawList.shareShippingOnReserve),
    };

    const fullInsert = {
      ...extendedInsert,
      child_name: childName,
      child_age: childAge,
      child_gender: childGender,
      child_passions: childPassions,
      ai_description: aiDescription,
    };

    let { data: insertedList, error: insertListErr } = await supabaseAdmin
      .from("lists")
      .insert(fullInsert)
      .select("id, slug")
      .single();

    if (
      insertListErr &&
      (insertListErr.code === "42703" ||
        /does not exist|column/i.test(insertListErr.message))
    ) {
      const lot1Retry = await supabaseAdmin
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
      const fallback = await supabaseAdmin
        .from("lists")
        .insert(baseInsert)
        .select("id, slug")
        .single();
      insertedList = fallback.data;
      insertListErr = fallback.error;
    }

    if (insertListErr || !insertedList) {
      return jsonNoStore(
        { ok: false, error: "Impossible d'enregistrer la liste pour le moment." },
        500
      );
    }

    const giftRows = sanitizedGifts.map((g) => ({
      list_id: insertedList.id,
      ...g,
    }));

    let { error: giftsErr } = await supabaseAdmin
      .from("gifts")
      .insert(giftRows);

    if (
      giftsErr &&
      (giftsErr.code === "42703" ||
        /does not exist|column/i.test(giftsErr.message))
    ) {
      const legacyGiftRows = giftRows.map(({ ean: _ignoredEan, ...rest }) => {
        void _ignoredEan;
        return rest;
      });
      const retry = await supabaseAdmin.from("gifts").insert(legacyGiftRows);
      giftsErr = retry.error;
    }

    if (giftsErr) {
      await supabaseAdmin.from("lists").delete().eq("id", insertedList.id);
      return jsonNoStore(
        {
          ok: false,
          error: "Les cadeaux n'ont pas pu être enregistrés.",
        },
        500
      );
    }

    return jsonNoStore(
      {
        ok: true,
        slug: String(insertedList.slug),
        listId: String(insertedList.id),
      },
      200
    );
  } catch {
    return jsonNoStore(
      { ok: false, error: "Erreur lors de l'enregistrement de la liste." },
      500
    );
  }
}
