import { createHash, randomBytes } from "node:crypto";
import { after } from "next/server";
import { notifyParentGiftReserved } from "@/lib/notifications";
import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import {
  checkRateLimit,
  getClientIp,
  isUuid,
  sanitizePromptText,
} from "@/lib/security";
import { getSupabaseAdminClient } from "@/lib/stripe";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

export const maxDuration = 30;

const POST_RATE_LIMIT = 15;
const PATCH_RATE_LIMIT = 20;
const RATE_WINDOW_MS = 5 * 60_000;

interface CreateReservationBody {
  giftId?: string;
  guestName?: string;
  guestMessage?: string;
  selectedMerchant?: string;
}

interface UpdateReservationBody {
  giftId?: string;
  action?: string;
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
  const phone = String(addr.phone || prof.phone || "").trim();

  if (!street && !postalCode && !city) {
    return null;
  }

  return { fullName, street, postalCode, city, country, phone };
}

/**
 * POST /api/reservations
 * Réserve un cadeau sans doublon (invité sans compte) et renvoie un jeton d'annulation
 * ainsi que l'adresse de livraison uniquement si le parent l'a explicitement activé.
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(
      `reservations-post:${getClientIp(request)}`,
      POST_RATE_LIMIT,
      RATE_WINDOW_MS
    );
    if (!rate.allowed) {
      return Response.json(
        { ok: false, error: "Trop de tentatives. Patiente quelques instants avant de réessayer." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonUtf8<CreateReservationBody>(request);
    const giftId = body.giftId?.trim() ?? "";
    const guestName = sanitizePromptText(body.guestName, 60);
    const guestMessage = sanitizePromptText(body.guestMessage, 500) || null;
    const selectedMerchant =
      sanitizePromptText(body.selectedMerchant, 120) || null;

    if (!isUuid(giftId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiant de cadeau invalide." },
        400
      );
    }
    if (guestName.length < 1) {
      return jsonUtf8(
        { ok: false, error: "Indique ton prénom (60 caractères maximum)." },
        400
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return jsonUtf8(
        { ok: false, error: "Service momentanément indisponible. Réessaie dans quelques instants." },
        503
      );
    }

    const cancelToken = randomBytes(16).toString("hex");
    const cancelTokenHash = sha256Hex(cancelToken);

    const { data: rpcRaw, error: rpcErr } = await supabaseAdmin.rpc(
      "reserve_gift_atomic",
      {
        p_gift_id: giftId,
        p_guest_name: guestName,
        p_guest_message: guestMessage,
        p_selected_merchant: selectedMerchant,
        p_cancel_token_hash: cancelTokenHash,
      }
    );

    if (rpcErr || !rpcRaw || typeof rpcRaw !== "object") {
      return jsonUtf8(
        {
          ok: false,
          error: rpcErr?.message || "Impossible d'enregistrer la réservation.",
        },
        500
      );
    }

    const rpcData = rpcRaw as {
      ok?: boolean;
      code?: string;
      error?: string;
      reservation_id?: string;
      gift_id?: string;
      list_id?: string;
    };

    if (!rpcData.ok) {
      const code = rpcData.code ?? "RESERVATION_FAILED";
      const status =
        code === "GIFT_UNAVAILABLE"
          ? 409
          : code === "GIFT_NOT_FOUND"
            ? 404
            : code === "LIST_INACTIVE"
              ? 403
              : 400;
      return jsonUtf8(
        {
          ok: false,
          code,
          error: rpcData.error || "Ce cadeau ne peut pas être réservé.",
        },
        status
      );
    }

    const reservationId = String(rpcData.reservation_id ?? "");
    const resolvedListId = String(rpcData.list_id ?? "");

    const [{ data: listRow }, { data: giftRow }] = await Promise.all([
      supabaseAdmin
        .from("lists")
        .select(
          "id, title, parent_id, share_shipping_on_reserve, shipping_address_json"
        )
        .eq("id", resolvedListId)
        .maybeSingle(),
      supabaseAdmin
        .from("gifts")
        .select("id, title, merchant")
        .eq("id", giftId)
        .maybeSingle(),
    ]);

    let shippingAddress: ShippingAddressPayload | null = null;
    if (listRow?.share_shipping_on_reserve === true) {
      let profileRow: Record<string, unknown> | null = null;
      if (listRow.parent_id) {
        const { data: prof } = await supabaseAdmin
          .from("profiles")
          .select(
            "full_name, phone, shipping_street, shipping_postal_code, shipping_city, shipping_country"
          )
          .eq("id", listRow.parent_id)
          .maybeSingle();
        profileRow = (prof as Record<string, unknown> | null) ?? null;
      }
      shippingAddress = normalizeShippingAddress(
        listRow.shipping_address_json as Record<string, unknown> | null,
        profileRow
      );
    }

    const parentId = (listRow?.parent_id as string | null) ?? null;
    const listTitle =
      sanitizePromptText(listRow?.title, 120) || "Liste Jolylist";
    const giftTitle = sanitizePromptText(giftRow?.title, 140) || "Cadeau";

    if (parentId && reservationId && resolvedListId) {
      after(async () => {
        await notifyParentGiftReserved(supabaseAdmin, {
          listId: resolvedListId,
          listTitle,
          giftId,
          giftTitle,
          parentId,
          reservationId,
          guestName,
          guestMessage,
          selectedMerchant,
        });
      });
    }

    return jsonUtf8(
      {
        ok: true,
        reservationId,
        giftId,
        listId: resolvedListId,
        cancelToken,
        shippingAddress,
      },
      201
    );
  } catch {
    return jsonUtf8(
      { ok: false, error: "Impossible de réserver ce cadeau." },
      400
    );
  }
}

/**
 * PATCH /api/reservations
 * Annule une réservation (`cancel`) ou confirme l'achat (`mark_purchased`),
 * soit par le `cancelToken` invité, soit par le Parent propriétaire authentifié (JWT).
 */
export async function PATCH(request: Request) {
  try {
    const rate = checkRateLimit(
      `reservations-patch:${getClientIp(request)}`,
      PATCH_RATE_LIMIT,
      RATE_WINDOW_MS
    );
    if (!rate.allowed) {
      return Response.json(
        { ok: false, error: "Trop de tentatives. Patiente quelques instants avant de réessayer." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonUtf8<UpdateReservationBody>(request);
    const giftId = body.giftId?.trim() ?? "";
    const action = (body.action ?? "").trim().toLowerCase();
    const rawCancelToken = body.cancelToken?.trim() ?? "";

    if (!isUuid(giftId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiant de cadeau invalide." },
        400
      );
    }
    if (action !== "cancel" && action !== "mark_purchased") {
      return jsonUtf8(
        { ok: false, error: "Action invalide." },
        400
      );
    }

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
            "Tu n'as pas l'autorisation de modifier cette réservation.",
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
      "update_gift_reservation_atomic",
      {
        p_gift_id: giftId,
        p_action: action,
        p_cancel_token_hash: cancelTokenHash,
        p_parent_id: parentId,
      }
    );

    if (rpcErr || !rpcRaw || typeof rpcRaw !== "object") {
      return jsonUtf8(
        {
          ok: false,
          error: rpcErr?.message || "Impossible de mettre à jour la réservation.",
        },
        500
      );
    }

    const rpcData = rpcRaw as {
      ok?: boolean;
      code?: string;
      error?: string;
      action?: string;
      actor?: string;
      reservation_id?: string;
      gift_id?: string;
      list_id?: string;
      gift_status?: string;
      reservation_status?: string;
      already?: boolean;
    };

    if (!rpcData.ok) {
      const code = rpcData.code ?? "UPDATE_FAILED";
      const status =
        code === "FORBIDDEN"
          ? 403
          : code === "GIFT_NOT_FOUND" || code === "RESERVATION_NOT_FOUND"
            ? 404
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

    return jsonUtf8(
      {
        ok: true,
        action: rpcData.action,
        actor: rpcData.actor,
        reservationId: rpcData.reservation_id,
        giftId: rpcData.gift_id,
        listId: rpcData.list_id,
        giftStatus: rpcData.gift_status,
        reservationStatus: rpcData.reservation_status,
        already: Boolean(rpcData.already),
      },
      200
    );
  } catch {
    return jsonUtf8(
      { ok: false, error: "Impossible de mettre à jour la réservation." },
      400
    );
  }
}
