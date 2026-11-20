import { after } from "next/server";
import { resolveGiftCardBrand } from "@/lib/concierge";
import { notifyAdminsOrderApproved } from "@/lib/notifications";
import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import { checkRateLimit, getClientIp, isUuid } from "@/lib/security";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface UseBonusBody {
  listId?: string;
  mode?: "allocate_gift" | "digital_gift_card";
  targetGiftId?: string;
  brand?: string;
}

const BONUS_RATE_LIMIT = 20;
const BONUS_WINDOW_MS = 5 * 60_000;

/**
 * Permet au parent d'utiliser `lists.bonus_savings_cents` pour compléter un cadeau
 * ouvert ou émettre une carte-cadeau digitale sans virement ni KYC.
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(
      `parent-use-bonus:${getClientIp(request)}`,
      BONUS_RATE_LIMIT,
      BONUS_WINDOW_MS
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

    const body = await readJsonUtf8<UseBonusBody>(request);
    const listId = body.listId?.trim() ?? "";
    const mode = body.mode;

    if (!isUuid(listId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiant de liste invalide." },
        400
      );
    }

    if (mode !== "allocate_gift" && mode !== "digital_gift_card") {
      return jsonUtf8(
        { ok: false, error: "Mode d'utilisation du bonus invalide." },
        400
      );
    }

    if (mode === "allocate_gift") {
      const targetGiftId = body.targetGiftId?.trim() ?? "";
      if (!isUuid(targetGiftId)) {
        return jsonUtf8(
          { ok: false, error: "Identifiant du cadeau cible invalide." },
          400
        );
      }

      const { data, error } = await auth.supabaseAdmin.rpc(
        "allocate_list_bonus_to_gift",
        {
          p_parent_id: auth.userId,
          p_list_id: listId,
          p_target_gift_id: targetGiftId,
        }
      );

      if (error || !data) {
        return jsonUtf8(
          {
            ok: false,
            error: error?.message || "Impossible d'appliquer le bonus.",
          },
          400
        );
      }

      const payload = data as {
        applied_cents?: number;
        remaining_bonus_cents?: number;
        target_reached_100?: boolean;
      };

      return jsonUtf8({
        ok: true,
        appliedEuros: Math.round(Number(payload.applied_cents ?? 0)) / 100,
        remainingBonusEuros:
          Math.round(Number(payload.remaining_bonus_cents ?? 0)) / 100,
        targetReached100: Boolean(payload.target_reached_100),
      });
    }

    const canonicalBrand = resolveGiftCardBrand(body.brand);
    if (!canonicalBrand) {
      return jsonUtf8(
        {
          ok: false,
          error:
            "Précisez ou sélectionnez une enseigne de carte-cadeau valide.",
        },
        400
      );
    }

    const { data, error } = await auth.supabaseAdmin.rpc(
      "convert_list_bonus_to_gift_card",
      {
        p_parent_id: auth.userId,
        p_list_id: listId,
        p_brand: canonicalBrand,
      }
    );

    if (error || !data) {
      return jsonUtf8(
        {
          ok: false,
          error:
            error?.message || "Impossible de convertir le bonus en carte-cadeau.",
        },
        400
      );
    }

    const payload = data as {
      gift_id: string;
      list_id: string;
      list_title: string;
      list_slug?: string | null;
      event_date?: string | null;
      brand: string;
      merchant: string;
      amount_cents: number;
      gift_title: string;
    };

    const amountEuros = Math.round(Number(payload.amount_cents ?? 0)) / 100;

    after(async () => {
      await notifyAdminsOrderApproved(auth.supabaseAdmin, {
        listId: payload.list_id,
        listTitle: payload.list_title,
        listSlug: payload.list_slug ?? null,
        eventDate: payload.event_date ?? null,
        giftId: payload.gift_id,
        giftTitle: payload.gift_title,
        parentId: auth.userId,
        approvedMerchant: payload.merchant,
        approvedPriceEuros: amountEuros,
        fundedEuros: amountEuros,
        isDigitalGiftCard: true,
        notes: "Issue du bonus d'économies de la liste",
        idempotencyKey: `admin_order_ready:card:${payload.gift_id}`,
      });
    });

    return jsonUtf8({
      ok: true,
      brand: payload.brand,
      amountEuros,
    });
  } catch {
    return jsonUtf8(
      { ok: false, error: "Requête d'utilisation du bonus invalide." },
      400
    );
  }
}
