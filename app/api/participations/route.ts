import { createHash, randomBytes } from "node:crypto";
import { after } from "next/server";
import {
  type DirectPaymentEmailInstructions,
  notifyGuestParticipationRecap,
  notifyParentParticipationReceived,
} from "@/lib/notifications";
import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import {
  buildDirectTransferQr,
  formatIban,
  getIbanCountryCode,
  isValidBic,
  isValidIban,
  normalizeBic,
  normalizeIban,
} from "@/lib/payment-direct";
import {
  checkRateLimit,
  getClientIp,
  isUuid,
  parseSafePublicUrl,
  sanitizePromptText,
} from "@/lib/security";
import { getSupabaseAdminClient } from "@/lib/stripe";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

export const maxDuration = 30;

const GET_RATE_LIMIT = 40;
const POST_RATE_LIMIT = 15;
const PATCH_RATE_LIMIT = 20;
const LIST_PAYMENT_SELECT =
  "id, slug, parent_id, title, status, partial_funding_enabled, payment_beneficiary, payment_iban, payment_bic, payment_twint_phone, payment_wero_contact, external_pot_url, external_pot_label, share_shipping_on_reserve, shipping_address_json";
const RATE_WINDOW_MS = 5 * 60_000;
const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

type ParticipationType = "full_reservation" | "partial_pledge";
type PaymentMethod =
  | "direct_purchase"
  | "bank_transfer"
  | "twint_wero"
  | "external_pot";
type TargetParticipationStatus =
  | "confirmed_by_parent"
  | "purchased"
  | "cancelled";

interface CreateParticipationBody {
  listSlug?: string;
  listId?: string;
  giftId?: string;
  participationType?: string;
  amountEuros?: number;
  guestName?: string;
  guestEmail?: string;
  guestMessage?: string;
  paymentMethod?: string;
}

interface UpdateParticipationBody {
  participationId?: string;
  status?: string;
  cancelToken?: string;
}

interface ShippingAddressPayload {
  fullName: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  phone: string;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function generateShortReference(): string {
  const bytes = randomBytes(6);
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += REF_ALPHABET[bytes[i]! % REF_ALPHABET.length];
  }
  return `JL-${code}`;
}

function normalizeShippingAddress(
  rawAddr: Record<string, unknown> | null | undefined,
  profile: Record<string, unknown> | null | undefined
): ShippingAddressPayload | null {
  const addr = rawAddr ?? {};
  const prof = profile ?? {};

  const fullName = String(addr.fullName || prof.full_name || "").trim();
  const street = String(addr.street || prof.shipping_street || "").trim();
  const postalCode = String(
    addr.postalCode || prof.shipping_postal_code || ""
  ).trim();
  const city = String(addr.city || prof.shipping_city || "").trim();
  const country = String(
    addr.country || prof.shipping_country || "France"
  ).trim();
  const phone = String(addr.phone || "").trim();

  if (!street && !postalCode && !city) {
    return null;
  }

  return { fullName, street, postalCode, city, country, phone };
}

type SupabaseAdminClient = NonNullable<
  ReturnType<typeof getSupabaseAdminClient>
>;

interface ListPaymentRow {
  id: string;
  slug: string;
  parent_id: string | null;
  title: string | null;
  status: string | null;
  partial_funding_enabled: boolean | null;
  payment_beneficiary: string | null;
  payment_iban: string | null;
  payment_bic: string | null;
  payment_twint_phone: string | null;
  payment_wero_contact: string | null;
  external_pot_url: string | null;
  external_pot_label: string | null;
  share_shipping_on_reserve: boolean | null;
  shipping_address_json: unknown;
}

function jsonNoStore(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function buildDirectPaymentInstructions(
  supabaseAdmin: SupabaseAdminClient,
  listRow: ListPaymentRow,
  options: {
    participationType: ParticipationType;
    paymentMethod: PaymentMethod;
    totalAmountEuros: number;
    paymentReference: string;
  }
) {
  const hasIbanConfigured = isValidIban(listRow.payment_iban);
  const cleanTwint =
    sanitizePromptText(listRow.payment_twint_phone, 30) || null;
  const cleanWero =
    sanitizePromptText(listRow.payment_wero_contact, 120) || null;
  const rawPotUrl =
    typeof listRow.external_pot_url === "string"
      ? listRow.external_pot_url.trim()
      : "";
  const parsedPotUrl = rawPotUrl ? parseSafePublicUrl(rawPotUrl) : null;
  const safePotUrl =
    parsedPotUrl && parsedPotUrl.protocol === "https:"
      ? parsedPotUrl.toString()
      : null;

  const includeBank =
    options.participationType === "partial_pledge" &&
    options.paymentMethod === "bank_transfer" &&
    hasIbanConfigured;
  const includeTwintWero =
    options.participationType === "partial_pledge" &&
    options.paymentMethod === "twint_wero";
  const includeExternalPot =
    options.participationType === "partial_pledge" &&
    options.paymentMethod === "external_pot" &&
    Boolean(safePotUrl);
  const includeShipping =
    options.participationType === "full_reservation" &&
    listRow.share_shipping_on_reserve === true;

  let profileRow: Record<string, unknown> | null = null;
  if (listRow.parent_id && (includeBank || includeShipping)) {
    const { data: prof } = await supabaseAdmin
      .from("profiles")
      .select(
        "full_name, shipping_street, shipping_postal_code, shipping_city, shipping_country"
      )
      .eq("id", listRow.parent_id)
      .maybeSingle();
    profileRow = (prof as Record<string, unknown> | null) ?? null;
  }

  const beneficiary =
    sanitizePromptText(listRow.payment_beneficiary, 120) ||
    sanitizePromptText(profileRow?.full_name, 120) ||
    "Parents de la liste";

  const listAddr =
    (listRow.shipping_address_json as Record<string, unknown> | null) ?? {};
  const creditorPostalCode = String(
    listAddr.postalCode || profileRow?.shipping_postal_code || ""
  ).trim();
  const creditorCity = String(
    listAddr.city || profileRow?.shipping_city || ""
  ).trim();
  const rawListCountry = String(listAddr.country || "").trim();
  const rawProfileCountry = String(profileRow?.shipping_country || "").trim();
  const ibanCountryCode = listRow.payment_iban
    ? getIbanCountryCode(String(listRow.payment_iban))
    : "";
  const resolvedCreditorCountry =
    ibanCountryCode === "CH" || ibanCountryCode === "LI"
      ? rawProfileCountry && rawProfileCountry.toLowerCase() !== "france"
        ? rawProfileCountry
        : rawListCountry && rawListCountry.toLowerCase() !== "france"
          ? rawListCountry
          : /^\d{4}$/.test(creditorPostalCode)
            ? ibanCountryCode
            : rawListCountry || rawProfileCountry || ibanCountryCode
      : rawListCountry || rawProfileCountry || "France";

  // Sur participation partielle (QR-facture / virement), ne jamais exposer la rue
  // (reserved strictement au full_reservation avec share_shipping_on_reserve=true).
  const bankQr =
    includeBank && listRow.payment_iban
      ? buildDirectTransferQr({
          beneficiary,
          iban: String(listRow.payment_iban),
          bic: listRow.payment_bic,
          amountEuros: options.totalAmountEuros,
          reference: options.paymentReference,
          creditorAddress: {
            street: null,
            postalCode: creditorPostalCode || null,
            city: creditorCity || null,
            country: resolvedCreditorCountry || null,
          },
          includeStreet: false,
        })
      : null;

  const bankTransfer =
    includeBank && listRow.payment_iban && bankQr
      ? {
          beneficiary,
          iban: normalizeIban(String(listRow.payment_iban)),
          ibanFormatted: formatIban(String(listRow.payment_iban)),
          bic: isValidBic(listRow.payment_bic)
            ? normalizeBic(String(listRow.payment_bic))
            : null,
          sepaQrPayload: bankQr.payload ?? "",
          qrFormat: bankQr.format,
          qrRecommended: bankQr.recommendedByDefault,
          ibanCountry: bankQr.countryCode,
          qrMissingReason: bankQr.missingReason ?? null,
        }
      : null;

  const scopedTwint = includeTwintWero ? cleanTwint : null;
  const scopedWero = includeTwintWero ? cleanWero : null;

  const externalPot =
    includeExternalPot && safePotUrl
      ? {
          url: safePotUrl,
          label:
            sanitizePromptText(listRow.external_pot_label, 80) ||
            "Cagnotte externe des parents",
        }
      : null;

  const shippingAddress = includeShipping
    ? normalizeShippingAddress(
        listRow.shipping_address_json as Record<string, unknown> | null,
        profileRow
      )
    : null;

  const directPaymentInstructions = {
    ...(bankTransfer ? { bankTransfer } : {}),
    ...(scopedTwint ? { twintPhone: scopedTwint } : {}),
    ...(scopedWero ? { weroContact: scopedWero } : {}),
    ...(externalPot ? { externalPot } : {}),
    ...(shippingAddress ? { shippingAddress } : {}),
  };

  return {
    directPaymentInstructions,
    bankTransfer,
    externalPot,
    shippingAddress,
    cleanTwint: scopedTwint,
    cleanWero: scopedWero,
  };
}

/**
 * GET /api/participations?participationId=...&cancelToken=...
 * Recalcule dynamiquement les instructions de paiement direct (IBAN, QR-facture, adresse)
 * à partir des paramètres actuels du parent afin que toute mise à jour soit reflétée côté invité.
 */
export async function GET(request: Request) {
  try {
    const rate = checkRateLimit(
      `participations-get:${getClientIp(request)}`,
      GET_RATE_LIMIT,
      RATE_WINDOW_MS
    );
    if (!rate.allowed) {
      return Response.json(
        {
          ok: false,
          error: "Trop de tentatives. Patiente quelques instants avant de réessayer.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const url = new URL(request.url);
    const participationId = (
      url.searchParams.get("participationId") ??
      url.searchParams.get("participation") ??
      ""
    ).trim();
    const requestedListSlug = (url.searchParams.get("listSlug") ?? "").trim();
    const cancelToken = (request.headers.get("x-cancel-token") ?? "").trim();

    if (!isUuid(participationId) || cancelToken.length < 16) {
      return jsonNoStore(
        { ok: false, error: "Paramètres de participation invalides." },
        400
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return jsonNoStore(
        { ok: false, error: "Service momentanément indisponible. Réessaie dans quelques instants." },
        503
      );
    }

    const cancelTokenHash = sha256Hex(cancelToken);
    const { data: partRow, error: partErr } = await supabaseAdmin
      .from("gift_participations")
      .select(
        "id, list_id, gift_id, participation_type, payment_method, amount_cents, payment_reference, status, guest_name"
      )
      .eq("id", participationId)
      .eq("cancel_token_hash", cancelTokenHash)
      .maybeSingle();

    if (partErr || !partRow) {
      return jsonNoStore(
        { ok: false, error: "Participation introuvable." },
        404
      );
    }

    const { data: listRow, error: listErr } = await supabaseAdmin
      .from("lists")
      .select(LIST_PAYMENT_SELECT)
      .eq("id", partRow.list_id)
      .maybeSingle();

    if (
      listErr ||
      !listRow ||
      listRow.status !== "active" ||
      (requestedListSlug && String(listRow.slug ?? "").trim() !== requestedListSlug)
    ) {
      return jsonNoStore({ ok: false, error: "Liste introuvable." }, 404);
    }

    if (partRow.status === "cancelled") {
      return jsonNoStore(
        { ok: true, cancelled: true, giftId: partRow.gift_id },
        200
      );
    }

    const { data: siblingRows } = await supabaseAdmin
      .from("gift_participations")
      .select("id, gift_id, amount_cents, status")
      .eq("list_id", partRow.list_id)
      .eq("payment_reference", partRow.payment_reference)
      .eq("cancel_token_hash", cancelTokenHash)
      .neq("status", "cancelled");

    const siblingList = siblingRows ?? [];
    const giftIds = Array.from(
      new Set(
        [partRow.gift_id, ...siblingList.map((r) => r.gift_id)].filter(
          (id): id is string => typeof id === "string" && isUuid(id)
        )
      )
    );

    const giftMetaById = new Map<string, { title: string; status: string }>();
    if (giftIds.length > 0) {
      const { data: giftRows } = await supabaseAdmin
        .from("gifts")
        .select("id, title, status")
        .in("id", giftIds);
      for (const g of giftRows ?? []) {
        giftMetaById.set(String(g.id), {
          title: String(g.title ?? "Cadeau"),
          status: String(g.status ?? "available"),
        });
      }
    }

    const allocations = siblingList.map((row) => {
      const allocatedCents = Number(row.amount_cents ?? 0);
      const giftMeta = giftMetaById.get(String(row.gift_id));
      return {
        participationId: String(row.id),
        giftId: String(row.gift_id),
        giftTitle: giftMeta?.title ?? "Cadeau",
        allocatedCents,
        allocatedEuros: Math.round(allocatedCents) / 100,
        giftStatus: giftMeta?.status ?? String(row.status ?? "available"),
      };
    });

    const summedCents = siblingList.reduce(
      (sum, row) => sum + Number(row.amount_cents ?? 0),
      0
    );
    const totalAllocatedCents =
      summedCents > 0 ? summedCents : Number(partRow.amount_cents ?? 0);
    const totalAmountEuros = Math.round(totalAllocatedCents) / 100;

    const participationType: ParticipationType =
      partRow.participation_type === "partial_pledge"
        ? "partial_pledge"
        : "full_reservation";

    const rawStoredMethod = String(partRow.payment_method ?? "").trim();
    const paymentMethod: PaymentMethod =
      rawStoredMethod === "direct_purchase" ||
      rawStoredMethod === "bank_transfer" ||
      rawStoredMethod === "twint_wero" ||
      rawStoredMethod === "external_pot"
        ? rawStoredMethod
        : participationType === "full_reservation"
          ? "direct_purchase"
          : "bank_transfer";

    const { directPaymentInstructions } = await buildDirectPaymentInstructions(
      supabaseAdmin,
      listRow as ListPaymentRow,
      {
        participationType,
        paymentMethod,
        totalAmountEuros,
        paymentReference: String(partRow.payment_reference),
      }
    );

    return jsonNoStore(
      {
        ok: true,
        cancelled: false,
        participationId: partRow.id,
        giftId: partRow.gift_id,
        listSlug: listRow.slug,
        participationType,
        paymentMethod,
        guestName:
          typeof partRow.guest_name === "string" && partRow.guest_name.trim()
            ? partRow.guest_name.trim()
            : "Toi",
        status: partRow.status,
        amountEuros: totalAmountEuros,
        paymentReference: partRow.payment_reference,
        allocations,
        directPaymentInstructions,
      },
      200
    );
  } catch {
    return jsonNoStore(
      { ok: false, error: "Impossible de rafraîchir la participation." },
      400
    );
  }
}

/**
 * POST /api/participations
 * Enregistre une réservation complète ou une promesse de participation directe au parent.
 * Retourne les instructions de paiement direct uniquement après validation atomique.
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(
      `participations-post:${getClientIp(request)}`,
      POST_RATE_LIMIT,
      RATE_WINDOW_MS
    );
    if (!rate.allowed) {
      return Response.json(
        {
          ok: false,
          error: "Trop de tentatives. Patiente quelques instants avant de réessayer.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonUtf8<CreateParticipationBody>(request);
    const listSlugInput = (body.listSlug ?? "").trim().slice(0, 120);
    const listIdInput = (body.listId ?? "").trim();
    const giftId = (body.giftId ?? "").trim();
    const rawType = (body.participationType ?? "").trim();
    const guestName = sanitizePromptText(body.guestName, 80);
    const rawGuestEmail = body.guestEmail?.trim() ?? "";
    const guestMessage = sanitizePromptText(body.guestMessage, 500) || null;
    const rawMethod = (body.paymentMethod ?? "").trim();

    if (!isUuid(giftId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiant de cadeau invalide." },
        400
      );
    }

    if (
      rawType !== "full_reservation" &&
      rawType !== "partial_pledge"
    ) {
      return jsonUtf8(
        {
          ok: false,
          error: "Type de participation invalide.",
        },
        400
      );
    }
    const participationType: ParticipationType = rawType;

    const paymentMethod: PaymentMethod =
      rawMethod === "direct_purchase" ||
      rawMethod === "bank_transfer" ||
      rawMethod === "twint_wero" ||
      rawMethod === "external_pot"
        ? rawMethod
        : participationType === "full_reservation"
          ? "direct_purchase"
          : ("" as PaymentMethod);

    if (!paymentMethod) {
      return jsonUtf8(
        { ok: false, error: "Mode de paiement invalide." },
        400
      );
    }

    if (guestName.length < 1) {
      return jsonUtf8(
        {
          ok: false,
          error: "Indique ton prénom (80 caractères maximum).",
        },
        400
      );
    }

    let guestEmail: string | null = null;
    if (rawGuestEmail) {
      if (rawGuestEmail.length > 254 || !EMAIL_RE.test(rawGuestEmail)) {
        return jsonUtf8(
          { ok: false, error: "Adresse e-mail invalide." },
          400
        );
      }
      guestEmail = rawGuestEmail.toLowerCase();
    }

    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return jsonUtf8(
        { ok: false, error: "Service momentanément indisponible. Réessaie dans quelques instants." },
        503
      );
    }

    // Charger le cadeau et sa liste parente
    const { data: giftRow, error: giftErr } = await supabaseAdmin
      .from("gifts")
      .select("id, list_id, title, price_cents, status")
      .eq("id", giftId)
      .maybeSingle();

    if (giftErr || !giftRow) {
      return jsonUtf8({ ok: false, error: "Cadeau introuvable." }, 404);
    }

    const { data: listRow, error: listErr } = await supabaseAdmin
      .from("lists")
      .select(LIST_PAYMENT_SELECT)
      .eq("id", giftRow.list_id)
      .maybeSingle();

    if (listErr || !listRow) {
      return jsonUtf8({ ok: false, error: "Liste introuvable." }, 404);
    }

    if (listIdInput && isUuid(listIdInput) && listIdInput !== listRow.id) {
      return jsonUtf8(
        { ok: false, error: "Ce cadeau n'appartient pas à cette liste." },
        400
      );
    }

    if (listSlugInput && listSlugInput !== listRow.slug) {
      return jsonUtf8(
        { ok: false, error: "Cette liste ne correspond pas au cadeau choisi." },
        400
      );
    }

    if (listRow.status !== "active") {
      return jsonUtf8(
        { ok: false, error: "Cette liste n'est pas ouverte aux participations." },
        403
      );
    }

    let amountCents = Number(giftRow.price_cents ?? 0);
    if (participationType === "partial_pledge") {
      if (listRow.partial_funding_enabled !== true) {
        return jsonUtf8(
          {
            ok: false,
            code: "PARTIAL_FUNDING_DISABLED",
            error:
              "La participation partielle n'est pas activée sur cette liste.",
          },
          403
        );
      }

      const euros = Number(body.amountEuros);
      if (!Number.isFinite(euros) || euros < 1 || euros > 50_000) {
        return jsonUtf8(
          {
            ok: false,
            error: "Montant de participation invalide (minimum 1,00 €).",
          },
          400
        );
      }
      amountCents = Math.round(euros * 100);
    }

    const hasIbanConfigured = isValidIban(listRow.payment_iban as string | null);
    const cleanTwint = sanitizePromptText(listRow.payment_twint_phone, 30) || null;
    const cleanWero = sanitizePromptText(listRow.payment_wero_contact, 120) || null;
    const rawPotUrl =
      typeof listRow.external_pot_url === "string"
        ? listRow.external_pot_url.trim()
        : "";
    const parsedPotUrl = rawPotUrl ? parseSafePublicUrl(rawPotUrl) : null;
    const safePotUrl =
      parsedPotUrl && parsedPotUrl.protocol === "https:"
        ? parsedPotUrl.toString()
        : null;

    if (paymentMethod === "bank_transfer" && !hasIbanConfigured) {
      return jsonUtf8(
        {
          ok: false,
          error:
            "Le virement IBAN n'est pas activé par les parents sur cette liste.",
        },
        400
      );
    }
    if (paymentMethod === "twint_wero" && !cleanTwint && !cleanWero) {
      return jsonUtf8(
        {
          ok: false,
          error:
            "Aucun numéro TWINT ni contact Wero n'est configuré sur cette liste.",
        },
        400
      );
    }
    if (paymentMethod === "external_pot" && !safePotUrl) {
      return jsonUtf8(
        {
          ok: false,
          error:
            "Aucune cagnotte externe valide n'est configurée sur cette liste.",
        },
        400
      );
    }

    const paymentReference = generateShortReference();
    const cancelToken = randomBytes(16).toString("hex");
    const cancelTokenHash = sha256Hex(cancelToken);

    const { data: rpcRaw, error: rpcErr } = await supabaseAdmin.rpc(
      "record_direct_participation_atomic",
      {
        p_list_id: listRow.id,
        p_gift_id: giftRow.id,
        p_participation_type: participationType,
        p_guest_name: guestName,
        p_guest_email: guestEmail,
        p_guest_message: guestMessage,
        p_amount_cents: amountCents,
        p_payment_method: paymentMethod,
        p_payment_reference: paymentReference,
        p_cancel_token_hash: cancelTokenHash,
      }
    );

    if (rpcErr || !rpcRaw || typeof rpcRaw !== "object") {
      return jsonUtf8(
        {
          ok: false,
          error: "Impossible d'enregistrer ta participation pour le moment.",
        },
        500
      );
    }

    const rpcData = rpcRaw as {
      ok?: boolean;
      code?: string;
      error?: string;
      participation_type?: ParticipationType;
      primary_participation_id?: string;
      allocations?: Array<{
        participation_id?: string;
        gift_id?: string;
        gift_title?: string;
        allocated_cents?: number;
        gift_status?: string;
      }>;
      overflow_cents?: number;
    };

    if (!rpcData.ok) {
      const code = rpcData.code ?? "PARTICIPATION_FAILED";
      const status =
        code === "GIFT_UNAVAILABLE"
          ? 409
          : code === "GIFT_NOT_FOUND" || code === "LIST_NOT_FOUND"
            ? 404
            : code === "LIST_INACTIVE" || code === "PARTIAL_FUNDING_DISABLED"
              ? 403
              : 400;
      return jsonUtf8(
        {
          ok: false,
          code,
          error: rpcData.error || "Participation impossible.",
        },
        status
      );
    }

    const participationId = String(rpcData.primary_participation_id ?? "");
    const allocations = (rpcData.allocations ?? []).map((item) => ({
      participationId: String(item.participation_id ?? participationId),
      giftId: String(item.gift_id ?? giftRow.id),
      giftTitle: sanitizePromptText(item.gift_title, 140) || String(giftRow.title),
      allocatedCents: Number(item.allocated_cents ?? amountCents),
      allocatedEuros: Math.round(Number(item.allocated_cents ?? amountCents)) / 100,
      giftStatus: String(item.gift_status ?? "pledged"),
    }));

    const totalAllocatedCents =
      allocations.reduce((acc, a) => acc + a.allocatedCents, 0) || amountCents;
    const totalAmountEuros = Math.round(totalAllocatedCents) / 100;

    const {
      directPaymentInstructions,
      bankTransfer,
      externalPot,
      shippingAddress,
      cleanTwint: scopedTwint,
      cleanWero: scopedWero,
    } = await buildDirectPaymentInstructions(
      supabaseAdmin,
      listRow as ListPaymentRow,
      {
        participationType,
        paymentMethod,
        totalAmountEuros,
        paymentReference,
      }
    );

    const listTitle =
      sanitizePromptText(listRow.title, 120) || "Liste Jolylist";
    const listSlug = String(listRow.slug);
    const parentId = (listRow.parent_id as string | null) ?? null;

    after(async () => {
      const jobs: Promise<void>[] = [];

      if (parentId && participationId) {
        jobs.push(
          notifyParentParticipationReceived(supabaseAdmin, {
            listId: String(listRow.id),
            listTitle,
            parentId,
            primaryParticipationId: participationId,
            primaryGiftId: String(giftRow.id),
            guestName,
            guestEmail,
            guestMessage,
            participationType,
            totalAmountEuros,
            paymentMethod,
            paymentReference,
            allocations: allocations.map((a) => ({
              giftId: a.giftId,
              giftTitle: a.giftTitle,
              allocatedEuros: a.allocatedEuros,
            })),
          })
        );
      }

      if (guestEmail && participationId) {
        const emailInstructions: DirectPaymentEmailInstructions = {
          bankTransfer: bankTransfer
            ? {
                beneficiary: bankTransfer.beneficiary,
                ibanFormatted: bankTransfer.ibanFormatted,
                bic: bankTransfer.bic,
              }
            : null,
          twintPhone: scopedTwint,
          weroContact: scopedWero,
          externalPot,
          shippingAddress,
        };

        jobs.push(
          notifyGuestParticipationRecap({
            toEmail: guestEmail,
            listSlug,
            listTitle,
            childName: "",
            participationId,
            cancelToken,
            paymentReference,
            participationType,
            totalAmountEuros,
            paymentMethod,
            allocations: allocations.map((a) => ({
              giftTitle: a.giftTitle,
              allocatedEuros: a.allocatedEuros,
            })),
            instructions: emailInstructions,
          })
        );
      }

      await Promise.allSettled(jobs);
    });

    return jsonNoStore(
      {
        ok: true,
        participationId,
        paymentReference,
        cancelToken,
        participationType,
        allocations,
        overflowCents: Number(rpcData.overflow_cents ?? 0),
        directPaymentInstructions,
      },
      201
    );
  } catch {
    return jsonUtf8(
      { ok: false, error: "Impossible d'enregistrer ta participation pour le moment." },
      400
    );
  }
}

/**
 * PATCH /api/participations
 * Permet d'annuler (`cancelled`), de marquer acheté (`purchased`) ou de
 * confirmer la réception du virement (`confirmed_by_parent`, réservé au Parent).
 */
export async function PATCH(request: Request) {
  try {
    const rate = checkRateLimit(
      `participations-patch:${getClientIp(request)}`,
      PATCH_RATE_LIMIT,
      RATE_WINDOW_MS
    );
    if (!rate.allowed) {
      return Response.json(
        {
          ok: false,
          error: "Trop de tentatives. Patiente quelques instants avant de réessayer.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonUtf8<UpdateParticipationBody>(request);
    const participationId = (body.participationId ?? "").trim();
    const rawStatus = (body.status ?? "").trim().toLowerCase();
    const rawCancelToken = (body.cancelToken ?? "").trim();

    if (!isUuid(participationId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiant de participation invalide." },
        400
      );
    }

    if (
      rawStatus !== "confirmed_by_parent" &&
      rawStatus !== "purchased" &&
      rawStatus !== "cancelled"
    ) {
      return jsonUtf8(
        {
          ok: false,
          error: "Statut de participation invalide.",
        },
        400
      );
    }
    const targetStatus: TargetParticipationStatus = rawStatus;

    let parentId: string | null = null;
    const authHeader = request.headers.get("authorization") ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const auth = await requireAuthenticatedParent(request);
      if (!auth.ok) return auth.response;
      parentId = auth.userId;
    }

    const cancelTokenHash = rawCancelToken ? sha256Hex(rawCancelToken) : null;
    if (!parentId && !cancelTokenHash) {
      return jsonUtf8(
        {
          ok: false,
          error:
            "Tu n'as pas l'autorisation de modifier cette participation.",
        },
        401
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return jsonUtf8(
        { ok: false, error: "Service momentanément indisponible. Réessaie dans quelques instants." },
        503
      );
    }

    const { data: rpcRaw, error: rpcErr } = await supabaseAdmin.rpc(
      "update_participation_status_atomic",
      {
        p_participation_id: participationId,
        p_new_status: targetStatus,
        p_cancel_token_hash: cancelTokenHash,
        p_parent_id: parentId,
      }
    );

    if (rpcErr || !rpcRaw || typeof rpcRaw !== "object") {
      return jsonUtf8(
        {
          ok: false,
          error:
            rpcErr?.message || "Impossible de mettre à jour la participation.",
        },
        500
      );
    }

    const rpcData = rpcRaw as {
      ok?: boolean;
      code?: string;
      error?: string;
      already?: boolean;
      actor?: string;
      participation_id?: string;
      gift_id?: string;
      list_id?: string;
      participation_status?: string;
      gift_status?: string;
      gift_funded_cents?: number;
      updated_gifts?: Array<{
        gift_id?: string;
        gift_status?: string;
        gift_funded_cents?: number;
      }>;
    };

    if (!rpcData.ok) {
      const code = rpcData.code ?? "UPDATE_FAILED";
      const status =
        code === "FORBIDDEN"
          ? 403
          : code === "PARTICIPATION_NOT_FOUND"
            ? 404
            : code === "ALREADY_CANCELLED"
              ? 409
              : 400;
      return jsonUtf8(
        {
          ok: false,
          code,
          error: rpcData.error || "Modification impossible.",
        },
        status
      );
    }

    const updatedGifts = Array.isArray(rpcData.updated_gifts)
      ? rpcData.updated_gifts.map((item) => ({
          giftId: String(item.gift_id ?? ""),
          giftStatus: String(item.gift_status ?? "available"),
          giftFundedCents: Number(item.gift_funded_cents ?? 0),
        }))
      : [
          {
            giftId: String(rpcData.gift_id ?? ""),
            giftStatus: String(rpcData.gift_status ?? "available"),
            giftFundedCents: Number(rpcData.gift_funded_cents ?? 0),
          },
        ];

    return jsonUtf8(
      {
        ok: true,
        already: Boolean(rpcData.already),
        actor: rpcData.actor,
        participationId: rpcData.participation_id,
        giftId: rpcData.gift_id,
        listId: rpcData.list_id,
        participationStatus: rpcData.participation_status,
        giftStatus: rpcData.gift_status,
        giftFundedCents: Number(rpcData.gift_funded_cents ?? 0),
        updatedGifts,
      },
      200
    );
  } catch {
    return jsonUtf8(
      { ok: false, error: "Impossible de mettre à jour la participation." },
      400
    );
  }
}
