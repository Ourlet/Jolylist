import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { notifyParentPassActivated } from "@/lib/notifications";
import {
  hasRadarAccess,
  isPaidPremiumTier,
  PREMIUM_PASSES,
  resolveUpgradedTier,
} from "@/lib/payment-direct";
import { compareAvailableListGifts } from "@/lib/price-comparator";
import { isUuid, sanitizePromptText } from "@/lib/security";
import { getStripeClient, getSupabaseAdminClient } from "@/lib/stripe";

export const maxDuration = 60;

interface SettlementDetails {
  hasBalanceTransaction: boolean;
  stripePaymentIntentId: string | null;
  stripeFeeCents: number;
  netCents: number | null;
}

async function extractSettlementFromSession(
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

async function handleChargeSettlement(
  stripe: Stripe,
  supabaseAdmin: SupabaseClient,
  charge: Stripe.Charge
): Promise<{ updated: boolean; reason?: string }> {
  const piId =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : charge.payment_intent?.id ?? null;

  if (!piId) {
    return { updated: false, reason: "missing_payment_intent" };
  }
  if (!charge.balance_transaction) {
    return { updated: false, reason: "pending_balance_transaction" };
  }

  const bt =
    typeof charge.balance_transaction === "string"
      ? await stripe.balanceTransactions.retrieve(charge.balance_transaction)
      : charge.balance_transaction;

  const { error } = await supabaseAdmin
    .from("digital_sales")
    .update({
      stripe_fee_cents: Math.max(0, bt.fee),
      net_cents: bt.net,
    })
    .eq("stripe_payment_intent_id", piId);

  return { updated: !error };
}

async function revokePremiumForPaymentIntent(
  supabaseAdmin: SupabaseClient,
  piId: string
): Promise<boolean> {
  const { data: salesRows } = await supabaseAdmin
    .from("digital_sales")
    .select("id, sale_type, list_id")
    .eq("stripe_payment_intent_id", piId);

  if (!Array.isArray(salesRows) || salesRows.length === 0) {
    return false;
  }

  const nowIso = new Date().toISOString();
  await supabaseAdmin
    .from("digital_sales")
    .update({ status: "refunded", refunded_at: nowIso })
    .eq("stripe_payment_intent_id", piId);

  const listIdsToRevoke = salesRows
    .filter((row) => row.sale_type === "list_pass" && row.list_id)
    .map((row) => String(row.list_id));

  if (listIdsToRevoke.length > 0) {
    await supabaseAdmin
      .from("lists")
      .update({
        premium_tier: "free",
        is_premium: false,
        updated_at: nowIso,
      })
      .in("id", listIdsToRevoke);
  }

  return true;
}

async function handleDisputeEvent(
  supabaseAdmin: SupabaseClient,
  eventType: "charge.dispute.created" | "charge.dispute.closed",
  dispute: Stripe.Dispute
): Promise<void> {
  const piId =
    typeof dispute.payment_intent === "string"
      ? dispute.payment_intent
      : dispute.payment_intent?.id ?? null;

  if (!piId) return;

  if (eventType === "charge.dispute.created") {
    await supabaseAdmin
      .from("digital_sales")
      .update({ status: "disputed" })
      .eq("stripe_payment_intent_id", piId);
    return;
  }

  if (dispute.status === "won") {
    await supabaseAdmin
      .from("digital_sales")
      .update({ status: "paid" })
      .eq("stripe_payment_intent_id", piId);
    return;
  }

  await revokePremiumForPaymentIntent(supabaseAdmin, piId);
}

/**
 * POST /api/webhooks/stripe
 * Gère exclusivement l'activation des Pass Premium Parent (`list_premium_pass`),
 * la traçabilité de leurs frais Stripe, remboursements et litiges.
 */
export async function POST(request: Request) {
  const stripe = getStripeClient();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const supabaseAdmin = getSupabaseAdminClient();

  if (
    !stripe ||
    !webhookSecret ||
    webhookSecret.includes("whsec_votre_secret_webhook") ||
    !supabaseAdmin
  ) {
    return Response.json(
      {
        ok: false,
        error:
          "Webhook Stripe non configuré (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET et SUPABASE_SERVICE_ROLE_KEY requis).",
      },
      { status: 503 }
    );
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return Response.json(
      { ok: false, error: "En-tête stripe-signature manquant." },
      { status: 400 }
    );
  }

  let event: Stripe.Event;
  try {
    const rawBody = await request.text();
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch {
    return Response.json(
      { ok: false, error: "Signature Stripe invalide." },
      { status: 400 }
    );
  }

  if (
    event.type === "charge.succeeded" ||
    event.type === "charge.updated"
  ) {
    const res = await handleChargeSettlement(
      stripe,
      supabaseAdmin,
      event.data.object as Stripe.Charge
    );
    return Response.json({ received: true, event: event.type, ...res });
  }

  if (event.type === "charge.refunded") {
    const charge = event.data.object as Stripe.Charge;
    const piId =
      typeof charge.payment_intent === "string"
        ? charge.payment_intent
        : charge.payment_intent?.id ?? null;
    const processed = piId
      ? await revokePremiumForPaymentIntent(supabaseAdmin, piId)
      : false;
    return Response.json({
      received: true,
      event: "charge.refunded",
      processed,
    });
  }

  if (
    event.type === "charge.dispute.created" ||
    event.type === "charge.dispute.closed"
  ) {
    await handleDisputeEvent(
      supabaseAdmin,
      event.type,
      event.data.object as Stripe.Dispute
    );
    return Response.json({ received: true, event: event.type });
  }

  if (
    event.type !== "checkout.session.completed" &&
    event.type !== "checkout.session.async_payment_succeeded"
  ) {
    return Response.json({ received: true, ignored: event.type });
  }

  const session = event.data.object as Stripe.Checkout.Session;
  if (session.payment_status !== "paid") {
    return Response.json({ received: true, skipped: "unpaid" });
  }

  const meta = session.metadata ?? {};
  const metaType = (meta.type ?? "").trim();

  if (metaType !== "list_premium_pass") {
    return Response.json({
      received: true,
      ignored: "unsupported_checkout_type",
    });
  }

  const listId = (meta.list_id ?? "").trim();
  const parentId = (meta.parent_id ?? "").trim();
  const purchasedTierRaw = (meta.tier ?? "").trim();
  const waivedWithdrawal = meta.waived_withdrawal_right === "true";

  if (!isUuid(listId) || !isUuid(parentId) || !isPaidPremiumTier(purchasedTierRaw)) {
    return Response.json({
      received: true,
      skipped: "invalid_premium_pass_metadata",
    });
  }
  const purchasedTier = purchasedTierRaw;

  const amountCents =
    typeof session.amount_total === "number" && session.amount_total > 0
      ? session.amount_total
      : PREMIUM_PASSES[purchasedTier].priceCents;

  const settlement = await extractSettlementFromSession(stripe, session);

  // Vérifier l'idempotence via digital_sales (`stripe_session_id`)
  const { data: existingSale } = await supabaseAdmin
    .from("digital_sales")
    .select("id")
    .eq("stripe_session_id", session.id)
    .maybeSingle();

  if (existingSale) {
    return Response.json({
      received: true,
      type: "list_premium_pass",
      duplicate: true,
    });
  }

  const { data: listRow, error: listErr } = await supabaseAdmin
    .from("lists")
    .select(
      "id, parent_id, title, is_premium, premium_tier, premium_unlocked_at, premium_paid_at, premium_stripe_session_id"
    )
    .eq("id", listId)
    .maybeSingle();

  if (listErr || !listRow || listRow.parent_id !== parentId) {
    // Paiement encaissé mais liste introuvable/incohérente : on trace quand même en comptabilité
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
        net_cents: settlement.hasBalanceTransaction ? settlement.netCents : null,
        status: "paid",
        waived_withdrawal_right: waivedWithdrawal,
      },
      { onConflict: "stripe_session_id", ignoreDuplicates: true }
    );

    return Response.json({
      received: true,
      type: "list_premium_pass",
      skipped: "list_or_parent_mismatch",
    });
  }

  const nextTier = resolveUpgradedTier(listRow.premium_tier, purchasedTier);
  const nowIso = new Date().toISOString();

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
      net_cents: settlement.hasBalanceTransaction ? settlement.netCents : null,
      status: "paid",
      waived_withdrawal_right: waivedWithdrawal,
    });

  if (saleInsertErr) {
    if (saleInsertErr.code === "23505") {
      return Response.json({
        received: true,
        type: "list_premium_pass",
        duplicate: true,
      });
    }
    return Response.json(
      { ok: false, error: saleInsertErr.message },
      { status: 500 }
    );
  }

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
    return Response.json(
      { ok: false, error: updateListErr.message },
      { status: 500 }
    );
  }

  const listTitle =
    sanitizePromptText(listRow.title, 120) || "Liste CadeauBot";

  after(async () => {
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
      tierName: PREMIUM_PASSES[nextTier].name,
      idempotencyKey: `parent_pass_activated:${session.id}`,
    });

    if (hasRadarAccess(nextTier)) {
      await compareAvailableListGifts(supabaseAdmin, listId, listTitle);
    }
  });

  return Response.json({
    received: true,
    type: "list_premium_pass",
    listId,
    tier: nextTier,
  });
}
