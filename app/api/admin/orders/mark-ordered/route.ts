import { after } from "next/server";
import { requireAdminFromRequest } from "@/lib/admin-auth";
import { isDigitalGiftCardOrder, type PurchaseProposal } from "@/lib/concierge";
import { notifyParentOrderPlaced } from "@/lib/notifications";
import {
  isSafeHttpsProductUrl,
  isUuid,
  sanitizePromptText,
} from "@/lib/security";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface MarkOrderedBody {
  giftId?: string;
  orderMerchant?: string;
  actualCostEuros?: number;
  orderReference?: string;
  orderTrackingUrl?: string | null;
  notes?: string | null;
}

/**
 * Enregistre une commande conciergerie passée par l'administrateur, écrit `merchant_purchase`
 * dans le Grand Livre immuable et reporte automatiquement toute économie réalisée.
 */
export async function POST(request: Request) {
  const admin = await requireAdminFromRequest(request);
  if (!admin.ok) {
    return jsonUtf8(
      { ok: false, error: admin.error, ...(admin.code ? { code: admin.code } : {}) },
      admin.status
    );
  }

  try {
    const body = await readJsonUtf8<MarkOrderedBody>(request);
    const giftId = body.giftId?.trim() ?? "";
    const orderMerchant = sanitizePromptText(body.orderMerchant, 80);
    const actualCostEuros = Number(body.actualCostEuros ?? 0);
    const orderReference = sanitizePromptText(body.orderReference, 100);
    const rawTracking = (body.orderTrackingUrl ?? "").trim();
    const notes = sanitizePromptText(body.notes, 500);

    if (!isUuid(giftId)) {
      return jsonUtf8({ ok: false, error: "Identifiant cadeau invalide." }, 400);
    }

    if (!orderMerchant) {
      return jsonUtf8({ ok: false, error: "Nom du marchand requis." }, 400);
    }

    if (
      !Number.isFinite(actualCostEuros) ||
      actualCostEuros <= 0 ||
      actualCostEuros > 10000
    ) {
      return jsonUtf8(
        { ok: false, error: "Coût réel invalide (entre 0,01 € et 10 000 €)." },
        400
      );
    }

    let safeTrackingUrl: string | null = null;
    if (rawTracking) {
      const parsedTrackingUrl = isSafeHttpsProductUrl(rawTracking);
      if (!parsedTrackingUrl) {
        return jsonUtf8(
          { ok: false, error: "URL de suivi invalide (https:// requis)." },
          400
        );
      }
      safeTrackingUrl = parsedTrackingUrl;
    }

    const actualCostCents = Math.round(actualCostEuros * 100);

    const { data, error } = await admin.supabaseAdmin.rpc(
      "record_merchant_purchase",
      {
        p_gift_id: giftId,
        p_order_merchant: orderMerchant,
        p_order_actual_cost_cents: actualCostCents,
        p_order_reference: orderReference || null,
        p_order_tracking_url: safeTrackingUrl,
        p_ordered_by_email: admin.email,
        p_notes: notes || null,
      }
    );

    if (error) {
      return jsonUtf8(
        { ok: false, error: error.message || "Échec d'enregistrement commande." },
        400
      );
    }

    const rpcResult = (data ?? {}) as {
      duplicate?: boolean;
      order_reference?: string;
      savings_transferred_cents?: number;
    };

    if (!rpcResult.duplicate) {
      const { data: orderDetails } = await admin.supabaseAdmin
        .from("v_admin_concierge_queue")
        .select(
          "gift_id, list_id, parent_id, gift_title, list_title, proposal_json, order_merchant, order_actual_cost_cents, order_reference, order_tracking_url, savings_transferred_cents, notes"
        )
        .eq("gift_id", giftId)
        .maybeSingle();

      if (orderDetails?.parent_id && orderDetails?.list_id) {
        const isCard = isDigitalGiftCardOrder(
          orderDetails.proposal_json as PurchaseProposal | null
        );
        after(async () => {
          await notifyParentOrderPlaced(admin.supabaseAdmin, {
            listId: String(orderDetails.list_id),
            listTitle: String(orderDetails.list_title || "Liste CadeauBot"),
            giftId: String(orderDetails.gift_id),
            giftTitle: String(orderDetails.gift_title || "Cadeau"),
            parentId: String(orderDetails.parent_id),
            orderMerchant: String(orderDetails.order_merchant || orderMerchant),
            actualCostEuros:
              Math.round(
                Number(orderDetails.order_actual_cost_cents ?? actualCostCents)
              ) / 100,
            orderReference: String(
              orderDetails.order_reference ||
                rpcResult.order_reference ||
                orderReference ||
                ""
            ),
            trackingUrl:
              (orderDetails.order_tracking_url as string | null) ??
              safeTrackingUrl,
            savingsTransferredEuros:
              Math.round(
                Number(
                  orderDetails.savings_transferred_cents ??
                    rpcResult.savings_transferred_cents ??
                    0
                )
              ) / 100,
            notes: (orderDetails.notes as string | null) ?? (notes || null),
            isDigitalGiftCard: isCard,
            idempotencyKey: `parent_order_placed:${giftId}`,
          });
        });
      }
    }

    return jsonUtf8({
      ok: true,
      result: data,
    });
  } catch {
    return jsonUtf8(
      { ok: false, error: "Requête d'enregistrement de commande invalide." },
      400
    );
  }
}
