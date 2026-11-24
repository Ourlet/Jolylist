import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { getStripeClient, getSupabaseAdminClient } from "@/lib/stripe";
import {
  fulfillPremiumPassSession,
  runPremiumPostActivationTasks,
} from "@/lib/stripe-premium-fulfillment";

export const maxDuration = 60;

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
  const result = await fulfillPremiumPassSession({
    stripe,
    supabaseAdmin,
    session,
  });

  if (!result.ok) {
    if ("skipped" in result) {
      return Response.json(
        { received: true, skipped: result.skipped },
        { status: result.statusCode }
      );
    }
    return Response.json(
      { ok: false, error: result.error },
      { status: result.statusCode }
    );
  }

  if (!result.duplicate) {
    after(async () => {
      await runPremiumPostActivationTasks(supabaseAdmin, {
        listId: result.listId,
        listTitle: result.listTitle,
        parentId: result.parentId,
        amountCents: result.amountCents,
        tier: result.tier,
        sessionId: session.id,
      });
    });
  }

  return Response.json({
    received: true,
    type: "list_premium_pass",
    duplicate: result.duplicate,
    listId: result.listId,
    tier: result.tier,
  });
}
