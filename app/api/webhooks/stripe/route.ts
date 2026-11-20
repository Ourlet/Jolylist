import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { buildStructuredProposal } from "@/lib/concierge";
import {
  notifyAdminsOrderApproved,
  notifyParentProposalReady,
} from "@/lib/notifications";
import {
  isSafeHttpsProductUrl,
  isUuid,
  sanitizePromptText,
} from "@/lib/security";
import { getStripeClient, getSupabaseAdminClient } from "@/lib/stripe";

export const maxDuration = 60;

interface AllocatedGiftRow {
  gift_id?: string;
  title?: string;
  merchant?: string;
  price_cents?: number;
  external_url?: string | null;
  allocated_cents?: number;
  new_status?: string;
}

interface RecordContributionRpcResult {
  ok?: boolean;
  duplicate?: boolean;
  contribution_id?: string;
  parent_id?: string | null;
  list_id?: string;
  list_title?: string;
  allocations?: AllocatedGiftRow[];
}

interface SettlementDetails {
  hasBalanceTransaction: boolean;
  stripePaymentIntentId: string | null;
  stripeChargeId: string | null;
  stripeBalanceTransactionId: string | null;
  stripeFeeCents: number;
  netCents: number | null;
  currency: string | null;
}

/**
 * Récupère les identifiants bancaires Stripe (`pi_`, `ch_`, `txn_`) et les frais réels
 * depuis la `BalanceTransaction` associée à une Checkout Session payée.
 * Ne simule jamais de devise ou montant net lorsque Stripe n'a pas encore attaché `txn_`.
 */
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
      stripeChargeId: null,
      stripeBalanceTransactionId: null,
      stripeFeeCents: 0,
      netCents: null,
      currency: null,
    };
  }

  const pi = await stripe.paymentIntents.retrieve(piId, {
    expand: ["latest_charge.balance_transaction"],
  });

  const latestCharge =
    pi.latest_charge && typeof pi.latest_charge !== "string"
      ? pi.latest_charge
      : null;
  const chargeId =
    typeof pi.latest_charge === "string"
      ? pi.latest_charge
      : latestCharge?.id ?? null;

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
      stripeChargeId: chargeId,
      stripeBalanceTransactionId: null,
      stripeFeeCents: 0,
      netCents: null,
      currency: null,
    };
  }

  return {
    hasBalanceTransaction: true,
    stripePaymentIntentId: piId,
    stripeChargeId: chargeId,
    stripeBalanceTransactionId: bt.id,
    stripeFeeCents: Math.max(0, bt.fee),
    netCents: bt.net,
    currency: bt.currency.toLowerCase(),
  };
}

/**
 * Attache la `BalanceTransaction` Stripe dès réception de `charge.succeeded` ou `charge.updated`.
 */
async function handleChargeSettlementEvent(
  stripe: Stripe,
  supabaseAdmin: SupabaseClient,
  charge: Stripe.Charge
): Promise<{ settled: boolean; skipped?: string }> {
  if (!charge.balance_transaction) {
    return { settled: false, skipped: "pending_balance_transaction" };
  }

  const bt =
    typeof charge.balance_transaction === "string"
      ? await stripe.balanceTransactions.retrieve(charge.balance_transaction)
      : charge.balance_transaction;

  const piId =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : charge.payment_intent?.id ?? null;

  const { error } = await supabaseAdmin.rpc("attach_stripe_settlement_details", {
    p_stripe_session_id: null,
    p_stripe_payment_intent_id: piId,
    p_stripe_charge_id: charge.id,
    p_stripe_balance_transaction_id: bt.id,
    p_stripe_fee_cents: Math.max(0, bt.fee),
    p_net_cents: bt.net,
    p_currency: bt.currency.toLowerCase(),
  });

  if (error) {
    return { settled: false, skipped: error.message };
  }

  return { settled: true };
}

/**
 * Traite un événement `charge.refunded` et enregistre chaque remboursement dans le Grand Livre.
 */
async function handleRefundEvent(
  stripe: Stripe,
  supabaseAdmin: SupabaseClient,
  charge: Stripe.Charge
): Promise<number> {
  const piId =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : charge.payment_intent?.id ?? null;

  const refundsList = await stripe.refunds.list({
    charge: charge.id,
    limit: 100,
    expand: ["data.balance_transaction"],
  });

  let refundsProcessed = 0;

  for (const refund of refundsList.data) {
    if (refund.status && refund.status !== "succeeded") {
      continue;
    }

    const bt =
      refund.balance_transaction &&
      typeof refund.balance_transaction !== "string"
        ? refund.balance_transaction
        : null;
    const btId =
      bt?.id ??
      (typeof refund.balance_transaction === "string"
        ? refund.balance_transaction
        : null);
    const feeRefundCents = bt && bt.fee < 0 ? Math.abs(bt.fee) : 0;

    const { data, error } = await supabaseAdmin.rpc("record_stripe_refund", {
      p_stripe_refund_id: refund.id,
      p_stripe_charge_id: charge.id,
      p_stripe_payment_intent_id: piId,
      p_refund_amount_cents: refund.amount,
      p_charge_amount_refunded_cents: charge.amount_refunded ?? refund.amount,
      p_charge_fully_refunded: Boolean(charge.refunded),
      p_stripe_balance_transaction_id: btId,
      p_fee_refund_cents: feeRefundCents,
      p_reason: refund.reason ?? null,
    });

    if (!error && data && !(data as { skipped?: string }).skipped) {
      refundsProcessed += 1;
    }
  }

  return refundsProcessed;
}

/**
 * Traite les événements `charge.dispute.created` et `charge.dispute.closed`.
 */
async function handleDisputeEvent(
  supabaseAdmin: SupabaseClient,
  eventType: "charge.dispute.created" | "charge.dispute.closed",
  dispute: Stripe.Dispute
): Promise<void> {
  const phase = eventType === "charge.dispute.created" ? "created" : "closed";
  const chargeId =
    typeof dispute.charge === "string"
      ? dispute.charge
      : dispute.charge?.id ?? null;
  const piId =
    typeof dispute.payment_intent === "string"
      ? dispute.payment_intent
      : dispute.payment_intent?.id ?? null;

  const balanceTxns = Array.isArray(dispute.balance_transactions)
    ? dispute.balance_transactions
    : [];

  let feeCents = 0;
  if (phase === "created") {
    const debitTxn =
      balanceTxns.find((tx) => tx.reporting_category === "dispute") ??
      balanceTxns[0];
    if (debitTxn && debitTxn.fee !== 0) {
      feeCents = Math.abs(debitTxn.fee);
    }
  } else if (phase === "closed" && dispute.status === "won") {
    const reversalTxn =
      balanceTxns.find((tx) => tx.reporting_category === "dispute_reversal") ??
      balanceTxns.find((tx) => tx.amount > 0 || tx.fee < 0);
    if (reversalTxn && reversalTxn.fee < 0) {
      feeCents = Math.abs(reversalTxn.fee);
    }
  }

  await supabaseAdmin.rpc("record_stripe_dispute", {
    p_stripe_dispute_id: dispute.id,
    p_stripe_charge_id: chargeId,
    p_stripe_payment_intent_id: piId,
    p_event_phase: phase,
    p_dispute_status: dispute.status,
    p_amount_cents: dispute.amount,
    p_fee_cents: feeCents,
    p_reason: dispute.reason ?? null,
  });
}

/**
 * Déclenche l'Agent 2 n8n pour comparer les offres et prépare la validation humaine
 * dans `concierge_orders` (`proposal_ready`) dès qu'un cadeau atteint 100 %.
 */
async function triggerFundedGiftsAgent(
  supabaseAdmin: SupabaseClient,
  listId: string,
  listTitle: string,
  parentId: string | null,
  fundedAllocations: AllocatedGiftRow[]
): Promise<number> {
  const n8nPurchaseUrl = process.env.N8N_PURCHASE_AGENT_WEBHOOK_URL?.trim();
  const hasN8nAgent = Boolean(
    n8nPurchaseUrl && !n8nPurchaseUrl.includes("votre-instance-n8n")
  );
  if (fundedAllocations.length === 0) {
    return 0;
  }

  let resolvedParentId = parentId;
  if (!resolvedParentId) {
    const { data: listRow } = await supabaseAdmin
      .from("lists")
      .select("parent_id")
      .eq("id", listId)
      .maybeSingle();
    resolvedParentId = (listRow?.parent_id as string | null) ?? null;
  }

  let fundedTriggered = 0;

  for (const alloc of fundedAllocations) {
    const allocGiftId = alloc.gift_id!;
    const giftTitle = sanitizePromptText(alloc.title, 140) || "Cadeau";
    const dbMerchant =
      sanitizePromptText(alloc.merchant, 80) || "Boutique partenaire";
    const priceCents = Number(alloc.price_cents ?? 0);
    const priceEuros = Math.round(priceCents) / 100;
    const safeExternalUrl = isSafeHttpsProductUrl(alloc.external_url) ?? null;

    if (priceEuros <= 0) continue;

    let agentJson: {
      verifiedMerchant?: unknown;
      verifiedPriceEuros?: unknown;
      verifiedUrl?: unknown;
      stockConfirmed?: unknown;
      badge?: unknown;
      agentLogDetail?: unknown;
      comparedOffers?: unknown;
    } | null = null;

    if (hasN8nAgent) {
      try {
        const upstream = await fetch(n8nPurchaseUrl!, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(process.env.N8N_WEBHOOK_SECRET
              ? { "x-cadeaubot-secret": process.env.N8N_WEBHOOK_SECRET }
              : {}),
          },
          body: JSON.stringify({
            listId,
            listTitle,
            giftId: allocGiftId,
            giftTitle,
            merchant: dbMerchant,
            priceEuros,
            externalUrl: safeExternalUrl,
          }),
          signal: AbortSignal.timeout(45000),
        });

        if (upstream.ok) {
          agentJson = (await upstream.json()) as {
            verifiedMerchant?: unknown;
            verifiedPriceEuros?: unknown;
            verifiedUrl?: unknown;
            stockConfirmed?: unknown;
            badge?: unknown;
            agentLogDetail?: unknown;
            comparedOffers?: unknown;
          };
        }
      } catch {
        // Repli propre sur l'offre de la liste ci-dessous
      }
    }

    const proposal = buildStructuredProposal({
      giftTitle,
      targetPriceEuros: priceEuros,
      defaultMerchant: dbMerchant,
      defaultUrl: safeExternalUrl,
      source: agentJson ? "n8n-purchase-agent" : "concierge-fallback",
      verifiedMerchant: agentJson?.verifiedMerchant ?? dbMerchant,
      verifiedPriceEuros: agentJson?.verifiedPriceEuros ?? priceEuros,
      verifiedUrl: agentJson?.verifiedUrl ?? safeExternalUrl,
      stockConfirmed: agentJson?.stockConfirmed ?? true,
      badge: agentJson?.badge ?? "Agent n8n • Offre à valider",
      agentLogDetail: agentJson?.agentLogDetail,
      comparedOffers: agentJson?.comparedOffers,
    });

    try {
      await supabaseAdmin
        .from("gifts")
        .update({
          status: "agent_checking",
          updated_at: new Date().toISOString(),
        })
        .eq("id", allocGiftId)
        .eq("list_id", listId);

      if (resolvedParentId) {
        await supabaseAdmin.from("concierge_orders").upsert(
          {
            gift_id: allocGiftId,
            list_id: listId,
            parent_id: resolvedParentId,
            workflow_status: "proposal_ready",
            proposal_json: proposal,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "gift_id" }
        );
      }

      await supabaseAdmin.from("agent_logs").insert({
        list_id: listId,
        gift_id: allocGiftId,
        status: "done",
        title: `Comparatif prêt à valider : ${giftTitle}`,
        detail: proposal.agentLogDetail,
        badge: "À valider",
      });

      if (resolvedParentId) {
        await notifyParentProposalReady(supabaseAdmin, {
          listId,
          listTitle,
          giftId: allocGiftId,
          giftTitle,
          parentId: resolvedParentId,
          recommendedMerchant: proposal.recommendedMerchant,
          recommendedPriceEuros: proposal.recommendedPriceEuros,
          targetPriceEuros: priceEuros,
          savingsEuros: proposal.savingsEuros,
          offersCount: proposal.offers.length,
        });
      }

      fundedTriggered += 1;
    } catch {
      // Ne jamais faire échouer l'ACK Stripe 200 après engagement atomique en base
    }
  }

  return fundedTriggered;
}

/**
 * Reçoit les webhooks signés Stripe, crédite le Grand Livre comptable de façon
 * idempotente, capture les frais réels / remboursements / litiges et déclenche l'Agent 2.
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
    const result = await handleChargeSettlementEvent(
      stripe,
      supabaseAdmin,
      event.data.object as Stripe.Charge
    );
    return Response.json({
      received: true,
      event: event.type,
      ...result,
    });
  }

  if (event.type === "charge.refunded") {
    const refundsProcessed = await handleRefundEvent(
      stripe,
      supabaseAdmin,
      event.data.object as Stripe.Charge
    );
    return Response.json({
      received: true,
      event: "charge.refunded",
      refundsProcessed,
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
  const listId = (meta.list_id ?? meta.listId ?? "").trim();
  const giftId = (meta.gift_id ?? meta.giftId ?? "").trim();
  const amountCents = Number.parseInt(
    meta.amount_cents ?? meta.amountCents ?? "0",
    10
  );
  const tipCents = Number.parseInt(
    meta.concierge_fee_cents ?? meta.tip_cents ?? meta.tipCents ?? "0",
    10
  );
  const guestName =
    sanitizePromptText(meta.guest_name ?? meta.guestName, 80) ||
    "Un proche attentionné";
  const guestMessage = sanitizePromptText(
    meta.guest_message ?? meta.guestMessage,
    300
  );
  const completionScope = (meta.completion_scope ?? "").trim();
  const isOfferSurcharge = completionScope === "offer_surcharge";
  const approvedMerchant = sanitizePromptText(meta.approved_merchant, 80);
  const approvedPriceCents = Number.parseInt(
    meta.approved_price_cents ?? "0",
    10
  );
  const approvedUrl = isSafeHttpsProductUrl(meta.approved_url) ?? null;

  if (
    !isUuid(listId) ||
    !isUuid(giftId) ||
    !Number.isInteger(amountCents) ||
    amountCents < 100 ||
    amountCents > 500000 ||
    !Number.isInteger(tipCents) ||
    tipCents < 0 ||
    tipCents > 50000 ||
    (session.amount_total != null &&
      session.amount_total !== amountCents + tipCents)
  ) {
    return Response.json(
      { ok: false, error: "Métadonnées de paiement Stripe invalides." },
      { status: 400 }
    );
  }

  // En cas de surcoût validé par le parent, ajuster le prix cible avant allocation waterfall
  if (
    isOfferSurcharge &&
    Number.isInteger(approvedPriceCents) &&
    approvedPriceCents > 0
  ) {
    const { data: existingGift } = await supabaseAdmin
      .from("gifts")
      .select("id, price_cents, merchant")
      .eq("id", giftId)
      .eq("list_id", listId)
      .maybeSingle();

    if (
      existingGift &&
      approvedPriceCents > Number(existingGift.price_cents ?? 0)
    ) {
      await supabaseAdmin
        .from("gifts")
        .update({
          price_cents: approvedPriceCents,
          merchant: approvedMerchant || String(existingGift.merchant ?? ""),
          updated_at: new Date().toISOString(),
        })
        .eq("id", giftId)
        .eq("list_id", listId);
    }
  }

  const { data: rpcRaw, error: rpcErr } = await supabaseAdmin.rpc(
    "record_stripe_contribution",
    {
      p_stripe_session_id: session.id,
      p_list_id: listId,
      p_target_gift_id: giftId,
      p_guest_name: guestName,
      p_guest_message: guestMessage,
      p_amount_cents: amountCents,
      p_tip_cents: tipCents,
    }
  );

  if (rpcErr || !rpcRaw) {
    return Response.json(
      {
        ok: false,
        error: rpcErr?.message || "Échec enregistrement contribution.",
      },
      { status: 500 }
    );
  }

  // Enrichissement comptable initial (pi_, ch_, et txn_ s'il est déjà prêt à T+0ms)
  let initialSettlement: SettlementDetails | null = null;
  try {
    initialSettlement = await extractSettlementFromSession(stripe, session);
    await supabaseAdmin.rpc("attach_stripe_settlement_details", {
      p_stripe_session_id: session.id,
      p_stripe_payment_intent_id: initialSettlement.stripePaymentIntentId,
      p_stripe_charge_id: initialSettlement.stripeChargeId,
      p_stripe_balance_transaction_id:
        initialSettlement.stripeBalanceTransactionId,
      p_stripe_fee_cents: initialSettlement.stripeFeeCents,
      p_net_cents: initialSettlement.netCents,
      p_currency: initialSettlement.currency,
    });
  } catch {
    // Ne jamais bloquer l'ACK Stripe 200 une fois la contribution engagée
  }

  const rpcData = rpcRaw as RecordContributionRpcResult;
  const fundedAllocations = rpcData.duplicate
    ? []
    : (rpcData.allocations ?? []).filter(
        (item) => item.new_status === "funded" && item.gift_id
      );
  const listTitle =
    sanitizePromptText(
      rpcData.list_title ?? meta.list_title ?? meta.listTitle,
      120
    ) || "Liste CadeauBot";

  let surchargeNotifyPayload: Parameters<typeof notifyAdminsOrderApproved>[1] | null =
    null;

  if (
    isOfferSurcharge &&
    !rpcData.duplicate &&
    approvedMerchant &&
    Number.isInteger(approvedPriceCents) &&
    approvedPriceCents > 0
  ) {
    const resolvedParentId = rpcData.parent_id ?? meta.parent_id ?? null;
    const nowIso = new Date().toISOString();
    const resolvedGiftTitle =
      sanitizePromptText(meta.gift_title, 140) || "Cadeau";
    const approvedPriceEuros = Math.round(approvedPriceCents) / 100;

    await Promise.all([
      supabaseAdmin
        .from("gifts")
        .update({ status: "agent_checking", updated_at: nowIso })
        .eq("id", giftId)
        .eq("list_id", listId),
      ...(resolvedParentId
        ? [
            supabaseAdmin.from("concierge_orders").upsert(
              {
                gift_id: giftId,
                list_id: listId,
                parent_id: resolvedParentId,
                workflow_status: "parent_approved",
                approved_merchant: approvedMerchant,
                approved_price_cents: approvedPriceCents,
                approved_url: approvedUrl,
                approved_at: nowIso,
                updated_at: nowIso,
              },
              { onConflict: "gift_id" }
            ),
          ]
        : []),
      supabaseAdmin.from("agent_logs").insert({
        list_id: listId,
        gift_id: giftId,
        status: "done",
        title: `Surcoût réglé & achat validé : ${resolvedGiftTitle}`,
        detail: `Complément Stripe de ${(amountCents / 100).toFixed(2)} € confirmé (${listTitle}). Offre validée chez ${approvedMerchant} (${approvedPriceEuros.toFixed(2)} €) et transmise à la conciergerie.`,
        badge: "Validé • En cours",
      }),
    ]);

    if (resolvedParentId) {
      surchargeNotifyPayload = {
        listId,
        listTitle,
        giftId,
        giftTitle: resolvedGiftTitle,
        parentId: String(resolvedParentId),
        approvedMerchant,
        approvedPriceEuros,
        fundedEuros: approvedPriceEuros,
        productUrl: approvedUrl,
        notes: "Surcoût marchand réglé via Stripe par le parent.",
        idempotencyKey: `admin_order_ready:${giftId}`,
      };
    }
  }

  const needsDelayedSettlement = Boolean(
    !initialSettlement?.hasBalanceTransaction &&
      (initialSettlement?.stripePaymentIntentId || session.payment_intent)
  );
  const needsAgentRun =
    !isOfferSurcharge && !rpcData.duplicate && fundedAllocations.length > 0;

  if (needsDelayedSettlement || needsAgentRun || surchargeNotifyPayload) {
    after(async () => {
      if (needsDelayedSettlement) {
        try {
          await new Promise((resolve) => setTimeout(resolve, 2500));
          const retrySettlement = await extractSettlementFromSession(
            stripe,
            session
          );
          if (retrySettlement.hasBalanceTransaction) {
            await supabaseAdmin.rpc("attach_stripe_settlement_details", {
              p_stripe_session_id: session.id,
              p_stripe_payment_intent_id:
                retrySettlement.stripePaymentIntentId,
              p_stripe_charge_id: retrySettlement.stripeChargeId,
              p_stripe_balance_transaction_id:
                retrySettlement.stripeBalanceTransactionId,
              p_stripe_fee_cents: retrySettlement.stripeFeeCents,
              p_net_cents: retrySettlement.netCents,
              p_currency: retrySettlement.currency,
            });
          }
        } catch {
          // Sera rattrapé par charge.updated / charge.succeeded
        }
      }

      if (needsAgentRun) {
        await triggerFundedGiftsAgent(
          supabaseAdmin,
          listId,
          listTitle,
          rpcData.parent_id ?? meta.parent_id ?? null,
          fundedAllocations
        );
      }

      if (surchargeNotifyPayload) {
        await notifyAdminsOrderApproved(supabaseAdmin, surchargeNotifyPayload);
      }
    });
  }

  if (rpcData.duplicate) {
    return Response.json({ received: true, duplicate: true });
  }

  return Response.json({
    received: true,
    processed: true,
    fundedQueued: fundedAllocations.length,
  });
}
