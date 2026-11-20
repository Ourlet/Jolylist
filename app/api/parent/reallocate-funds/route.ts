import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import { checkRateLimit, getClientIp, isUuid } from "@/lib/security";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface ReallocateBody {
  listId?: string;
  sourceGiftId?: string;
  targetGiftId?: string;
}

const REALLOCATE_RATE_LIMIT = 30;
const REALLOCATE_WINDOW_MS = 5 * 60_000;

/**
 * Transfère atomiquement la cagnotte d'un cadeau partiel vers un autre cadeau de la même liste.
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(
      `parent-reallocate:${getClientIp(request)}`,
      REALLOCATE_RATE_LIMIT,
      REALLOCATE_WINDOW_MS
    );
    if (!rate.allowed) {
      return Response.json(
        { ok: false, error: "Trop de requêtes. Patientez quelques instants." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const auth = await requireAuthenticatedParent(request);
    if (!auth.ok) return auth.response;

    const body = await readJsonUtf8<ReallocateBody>(request);
    const listId = body.listId?.trim() ?? "";
    const sourceGiftId = body.sourceGiftId?.trim() ?? "";
    const targetGiftId = body.targetGiftId?.trim() ?? "";

    if (!isUuid(listId) || !isUuid(sourceGiftId) || !isUuid(targetGiftId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiants de liste ou de cadeaux invalides." },
        400
      );
    }

    if (sourceGiftId === targetGiftId) {
      return jsonUtf8(
        { ok: false, error: "Choisissez un autre cadeau cible." },
        400
      );
    }

    const { data, error } = await auth.supabaseAdmin.rpc(
      "reallocate_gift_funds_atomic",
      {
        p_parent_id: auth.userId,
        p_list_id: listId,
        p_source_gift_id: sourceGiftId,
        p_target_gift_id: targetGiftId,
      }
    );

    if (error || !data) {
      return jsonUtf8(
        {
          ok: false,
          error: error?.message || "Impossible de réaffecter les fonds.",
        },
        400
      );
    }

    const payload = data as {
      transferred_cents?: number;
      target_reached_100?: boolean;
    };
    const transferredCents = Number(payload.transferred_cents ?? 0);

    return jsonUtf8({
      ok: true,
      transferredEuros: Math.round(transferredCents) / 100,
      targetReached100: Boolean(payload.target_reached_100),
    });
  } catch {
    return jsonUtf8(
      { ok: false, error: "Requête de réaffectation invalide." },
      400
    );
  }
}
