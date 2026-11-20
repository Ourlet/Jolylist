import { after } from "next/server";
import { resolveGiftCardBrand } from "@/lib/concierge";
import { notifyAdminsOrderApproved } from "@/lib/notifications";
import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import { checkRateLimit, getClientIp, isUuid } from "@/lib/security";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface ConvertGiftCardBody {
  listId?: string;
  giftId?: string;
  brand?: string;
}

const GIFT_CARD_RATE_LIMIT = 20;
const GIFT_CARD_WINDOW_MS = 5 * 60_000;

/**
 * Convertit le solde collecté d'un cadeau partiel en carte-cadeau digitale
 * commandée en conciergerie (`/admin`) et alerte l'administrateur par e-mail.
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(
      `parent-convert-card:${getClientIp(request)}`,
      GIFT_CARD_RATE_LIMIT,
      GIFT_CARD_WINDOW_MS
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

    const body = await readJsonUtf8<ConvertGiftCardBody>(request);
    const listId = body.listId?.trim() ?? "";
    const giftId = body.giftId?.trim() ?? "";
    const canonicalBrand = resolveGiftCardBrand(body.brand);

    if (!isUuid(listId) || !isUuid(giftId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiants de liste ou de cadeau invalides." },
        400
      );
    }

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
      "convert_gift_to_digital_gift_card",
      {
        p_parent_id: auth.userId,
        p_list_id: listId,
        p_gift_id: giftId,
        p_brand: canonicalBrand,
      }
    );

    if (error || !data) {
      return jsonUtf8(
        {
          ok: false,
          error:
            error?.message || "Impossible de convertir ce cadeau en carte-cadeau.",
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
      original_gift_title?: string;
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
        notes: payload.original_gift_title
          ? `Cadeau d'origine : ${payload.original_gift_title}`
          : null,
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
      { ok: false, error: "Requête de conversion carte-cadeau invalide." },
      400
    );
  }
}
