import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { notifyParentPassActivated } from "@/lib/notifications";
import {
  hasRadarAccess,
  isPaidPremiumTier,
  normalizePremiumTier,
  PREMIUM_PASSES,
  resolveUpgradedTier,
  type PaidPremiumTier,
} from "@/lib/payment-direct";
import { compareAvailableListGifts } from "@/lib/price-comparator";
import { isUuid, sanitizePromptText } from "@/lib/security";

export interface SettlementDetails {
  hasBalanceTransaction: boolean;
  stripePaymentIntentId: string | null;
  stripeFeeCents: number;
  netCents: number | null;
}

export type FulfillPremiumPassResult =
  | {
      ok: true;
      duplicate: boolean;
      listId: string;
      listTitle: string;
      parentId: string;
      tier: PaidPremiumTier;
      amountCents: number;
    }
  | {
      ok: false;
      skipped:
        | "unpaid"
        | "unsupported_checkout_type"
        | "invalid_premium_pass_metadata"
        | "list_or_parent_mismatch"
        | "refunded_or_disputed";
      statusCode: 200 | 400 | 403;
    }
  | {
      ok: false;
      error: string;
      statusCode: 500;
    };

export async function extractSettlementFromSession(
  stripe: Stripe,
  session: Stripe.Checkout.Session
): Promise<SettlementDetails> {
  const piId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id ?? null;

  if (!piId) {
    return {
      hasBalanceTransaction: false,
      stripePaymentIntentId: null,
      stripeFeeCents: 0,
      netCents: null,
    };
  }

  try {
    const pi = await stripe.paymentIntents.retrieve(piId, {
      expand: ["latest_charge.balance_transaction"],
    });
    const latestCharge =
      pi.latest_charge && typeof pi.latest_charge !== "string"
        ? pi.latest_charge
        : null;

    let bt: Stripe.BalanceTransaction | null =
      latestCharge?.balance_transaction &&
      typeof latestCharge.balance_transaction !== "string"
        ? latestCharge.balance_transaction
        : null;

    if (!bt && typeof latestCharge?.balance_transaction === "string") {
      bt = await stripe.balanceTransactions.retrieve(
        latestCharge.balance_transaction
      );
    }

    if (!bt) {
      return {
        hasBalanceTransaction: false,
        stripePaymentIntentId: piId,
        stripeFeeCents: 0,
        netCents: null,
      };
    }

    return {
      hasBalanceTransaction: true,
      stripePaymentIntentId: piId,
      stripeFeeCents: Math.max(0, bt.fee),
      netCents: bt.net,
    };
  } catch {
    return {
      hasBalanceTransaction: false,
      stripePaymentIntentId: piId,
      stripeFeeCents: 0,
      netCents: null,
    };
  }
}

async function isSessionRefundedOrDisputed(
  stripe: Stripe,
  session: Stripe.Checkout.Session
): Promise<boolean> {
  const piId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id ?? null;

  if (!piId) return false;

  try {
    const pi = await stripe.paymentIntents.retrieve(piId, {
      expand: ["latest_charge"],
    });
    const latestCharge =
      pi.latest_charge && typeof pi.latest_charge !== "string"
        ? pi.latest_charge
        : null;
    if (!latestCharge) return false;
    return (
      latestCharge.refunded === true ||
      (typeof latestCharge.amount_refunded === "number" &&
        latestCharge.amount_refunded > 0) ||
      latestCharge.disputed === true
    );
  } catch {
    return false;
  }
}

/**
 * Active de manière idempotente le Pass Premium d'une liste à partir d'une session
 * Stripe Checkout payée (`list_premium_pass`), utilisable autant par le webhook
 * que par la vérification synchrone au retour sur `/dashboard/liste/[id]`.
 */
export async function fulfillPremiumPassSession(params: {
  stripe: Stripe;
  supabaseAdmin: SupabaseClient;
  session: Stripe.Checkout.Session;
}): Promise<FulfillPremiumPassResult> {
  const { stripe, supabaseAdmin, session } = params;

  if (session.payment_status !== "paid") {
    return { ok: false, skipped: "unpaid", statusCode: 200 };
  }

  const meta = session.metadata ?? {};
  const metaType = (meta.type ?? "").trim();
  if (metaType !== "list_premium_pass") {
    return { ok: false, skipped: "unsupported_checkout_type", statusCode: 200 };
  }

  const listId = (meta.list_id ?? "").trim();
  const parentId = (meta.parent_id ?? "").trim();
  const purchasedTierRaw = (meta.tier ?? "").trim();
  const waivedWithdrawal = meta.waived_withdrawal_right === "true";

  if (!isUuid(listId) || !isUuid(parentId) || !isPaidPremiumTier(purchasedTierRaw)) {
    return {
      ok: false,
      skipped: "invalid_premium_pass_metadata",
      statusCode: 200,
    };
  }
  const purchasedTier = purchasedTierRaw;

  const amountCents =
    typeof session.amount_total === "number" && session.amount_total > 0
      ? session.amount_total
      : PREMIUM_PASSES[purchasedTier].priceCents;

  const { data: listRow, error: listErr } = await supabaseAdmin
    .from("lists")
    .select(
      "id, parent_id, title, is_premium, premium_tier, premium_unlocked_at, premium_paid_at, premium_stripe_session_id"
    )
    .eq("id", listId)
    .maybeSingle();

  const { data: existingSale } = await supabaseAdmin
    .from("digital_sales")
    .select("id, status")
    .eq("stripe_session_id", session.id)
    .maybeSingle();

  if (
    existingSale &&
    (existingSale.status === "refunded" || existingSale.status === "disputed")
  ) {
    return {
      ok: false,
      skipped: "refunded_or_disputed",
      statusCode: 403,
    };
  }

  if (await isSessionRefundedOrDisputed(stripe, session)) {
    return {
      ok: false,
      skipped: "refunded_or_disputed",
      statusCode: 403,
    };
  }

  if (listErr || !listRow || listRow.parent_id !== parentId) {
    if (!existingSale) {
      const settlement = await extractSettlementFromSession(stripe, session);
      await supabaseAdmin.from("digital_sales").upsert(
        {
          sale_type: "list_pass",
          parent_id: null,
          list_id: null,
          amount_cents: amountCents,
          currency: (session.currency || "eur").toLowerCase(),
          stripe_session_id: session.id,
          stripe_payment_intent_id: settlement.stripePaymentIntentId,
          stripe_fee_cents: settlement.hasBalanceTransaction
            ? settlement.stripeFeeCents
            : null,
          net_cents: settlement.hasBalanceTransaction
            ? settlement.netCents
            : null,
          status: "paid",
          waived_withdrawal_right: waivedWithdrawal,
        },
        { onConflict: "stripe_session_id", ignoreDuplicates: true }
      );
    }

    return {
      ok: false,
      skipped: "list_or_parent_mismatch",
      statusCode: 200,
    };
  }

  const currentTier = normalizePremiumTier(
    listRow.premium_tier,
    Boolean(listRow.is_premium)
  );
  const nextTier = resolveUpgradedTier(currentTier, purchasedTier);
  const listTitle =
    sanitizePromptText(listRow.title, 120) || "Liste Jolylist";

  if (
    existingSale &&
    nextTier === currentTier &&
    listRow.is_premium === true
  ) {
    return {
      ok: true,
      duplicate: true,
      listId,
      listTitle,
      parentId,
      tier: nextTier,
      amountCents,
    };
  }

  if (!existingSale) {
    const settlement = await extractSettlementFromSession(stripe, session);
    const { error: saleInsertErr } = await supabaseAdmin
      .from("digital_sales")
      .insert({
        sale_type: "list_pass",
        parent_id: parentId,
        list_id: listId,
        amount_cents: amountCents,
        currency: (session.currency || "eur").toLowerCase(),
        stripe_session_id: session.id,
        stripe_payment_intent_id: settlement.stripePaymentIntentId,
        stripe_fee_cents: settlement.hasBalanceTransaction
          ? settlement.stripeFeeCents
          : null,
        net_cents: settlement.hasBalanceTransaction
          ? settlement.netCents
          : null,
        status: "paid",
        waived_withdrawal_right: waivedWithdrawal,
      });

    if (saleInsertErr && saleInsertErr.code !== "23505") {
      return {
        ok: false,
        error: saleInsertErr.message,
        statusCode: 500,
      };
    }
  }

  const nowIso = new Date().toISOString();
  const { error: updateListErr } = await supabaseAdmin
    .from("lists")
    .update({
      premium_tier: nextTier,
      premium_paid_at: listRow.premium_paid_at ?? nowIso,
      premium_stripe_session_id: session.id,
      is_premium: true,
      premium_unlocked_at: listRow.premium_unlocked_at ?? nowIso,
      updated_at: nowIso,
    })
    .eq("id", listId)
    .eq("parent_id", parentId);

  if (updateListErr) {
    return {
      ok: false,
      error: updateListErr.message,
      statusCode: 500,
    };
  }

  return {
    ok: true,
    duplicate: Boolean(existingSale),
    listId,
    listTitle,
    parentId,
    tier: nextTier,
    amountCents,
  };
}

/**
 * Lance les traitements post-activation en arrière-plan (notification parent
 * et comparateur de prix initial si le Pass inclut Radar Prix IA).
 */
export async function runPremiumPostActivationTasks(
  supabaseAdmin: SupabaseClient,
  params: {
    listId: string;
    listTitle: string;
    parentId: string;
    amountCents: number;
    tier: PaidPremiumTier;
    sessionId: string;
  }
): Promise<void> {
  const { listId, listTitle, parentId, amountCents, tier, sessionId } = params;

  const { count: openGiftsCount } = await supabaseAdmin
    .from("gifts")
    .select("id", { count: "exact", head: true })
    .eq("list_id", listId)
    .in("status", ["available", "funding"]);

  await notifyParentPassActivated(supabaseAdmin, {
    listId,
    listTitle,
    parentId,
    amountEuros: amountCents / 100,
    giftsCount: Number(openGiftsCount ?? 0),
    tierName: PREMIUM_PASSES[tier].name,
    idempotencyKey: `parent_pass_activated:${sessionId}`,
  });

  if (hasRadarAccess(tier)) {
    await compareAvailableListGifts(supabaseAdmin, listId, listTitle);
  }
}
