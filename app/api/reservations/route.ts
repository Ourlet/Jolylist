import { createHash } from "node:crypto";
import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import {
  checkRateLimit,
  getClientIp,
  isUuid,
} from "@/lib/security";
import { getSupabaseAdminClient } from "@/lib/stripe";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

export const maxDuration = 30;

const PATCH_RATE_LIMIT = 20;
const RATE_WINDOW_MS = 5 * 60_000;

interface UpdateReservationBody {
  giftId?: string;
  action?: string;
  cancelToken?: string;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * POST /api/reservations (V1 dépréciée)
 * Les nouvelles réservations passent exclusivement par POST /api/participations.
 */
export async function POST() {
  return jsonUtf8(
    {
      ok: false,
      code: "DEPRECATED_V1",
      error:
        "Cette route V1 est désactivée : utilise désormais /api/participations.",
    },
    410
  );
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
          error: "Impossible de mettre à jour la réservation.",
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
