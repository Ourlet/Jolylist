import { createHash } from "node:crypto";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { buildStructuredProposal, type ComparedOffer } from "@/lib/concierge";
import { notifyParentPassActivated } from "@/lib/notifications";
import {
  isSafeHttpsProductUrl,
  isUuid,
  sanitizePromptText,
} from "@/lib/security";
import { getStripeClient, getSupabaseAdminClient } from "@/lib/stripe";

export const maxDuration = 60;

const PRICE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface SettlementDetails {
  hasBalanceTransaction: boolean;
  stripePaymentIntentId: string | null;
  stripeFeeCents: number;
  netCents: number | null;
}

interface N8nPurchaseAgentResponse {
  verifiedMerchant?: unknown;
  verifiedPriceEuros?: unknown;
  verifiedUrl?: unknown;
  stockConfirmed?: unknown;
  badge?: unknown;
  agentLogDetail?: unknown;
  comparedOffers?: unknown;
}

function normalizePriceCacheKey(title: string): {
  cacheKey: string;
  normalizedTitle: string;
} {
  const normalizedTitle = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const cacheKey = createHash("sha256")
    .update(normalizedTitle || title.trim().toLowerCase(), "utf8")
    .digest("hex");
  return { cacheKey, normalizedTitle: normalizedTitle || title.trim() };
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

async function handleRefundEvent(
  supabaseAdmin: SupabaseClient,
  charge: Stripe.Charge
): Promise<boolean> {
  const piId =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : charge.payment_intent?.id ?? null;

  if (!piId) return false;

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
      .update({ is_premium: false, updated_at: nowIso })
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

  const nowIso = new Date().toISOString();

  if (eventType === "charge.dispute.created") {
    await supabaseAdmin
      .from("digital_sales")
      .update({ status: "disputed" })
      .eq("stripe_payment_intent_id", piId);
    return;
  }

  const won = dispute.status === "won";
  if (won) {
    await supabaseAdmin
      .from("digital_sales")
      .update({ status: "paid" })
      .eq("stripe_payment_intent_id", piId);
    return;
  }

  const { data: salesRows } = await supabaseAdmin
    .from("digital_sales")
    .select("sale_type, list_id")
    .eq("stripe_payment_intent_id", piId);

  await supabaseAdmin
    .from("digital_sales")
    .update({ status: "refunded", refunded_at: nowIso })
    .eq("stripe_payment_intent_id", piId);

  const listIdsToRevoke = (salesRows ?? [])
    .filter((row) => row.sale_type === "list_pass" && row.list_id)
    .map((row) => String(row.list_id));

  if (listIdsToRevoke.length > 0) {
    await supabaseAdmin
      .from("lists")
      .update({ is_premium: false, updated_at: nowIso })
      .in("id", listIdsToRevoke);
  }
}

async function compareAvailableGiftAndPersist(
  supabaseAdmin: SupabaseClient,
  params: {
    listId: string;
    listTitle: string;
    giftId: string;
    giftTitle: string;
    merchant: string;
    priceCents: number;
    externalUrl: string | null;
  }
): Promise<void> {
  const priceEuros = Math.max(1, Math.round(params.priceCents)) / 100;
  const { cacheKey, normalizedTitle } = normalizePriceCacheKey(
    params.giftTitle
  );
  const cutoffIso = new Date(Date.now() - PRICE_CACHE_TTL_MS).toISOString();

  try {
    const { data: cached } = await supabaseAdmin
      .from("product_price_cache")
      .select("offers_json, best_price_cents, updated_at")
      .eq("cache_key", cacheKey)
      .gte("updated_at", cutoffIso)
      .maybeSingle();

    if (cached && Array.isArray(cached.offers_json) && cached.offers_json.length > 0) {
      const nowIso = new Date().toISOString();
      await Promise.all([
        supabaseAdmin
          .from("gifts")
          .update({
            compared_offers_json: cached.offers_json,
            best_price_cents: cached.best_price_cents ?? params.priceCents,
            offers_updated_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", params.giftId)
          .eq("list_id", params.listId),
        supabaseAdmin.from("agent_logs").insert({
          list_id: params.listId,
          gift_id: params.giftId,
          status: "done",
          title: `Comparatif prêt (cache 24h) : ${params.giftTitle}`,
          detail: `Vérification instantanée depuis le cache mutualisé (${cached.offers_json.length} offre(s) comparées).`,
          badge: "Comparatif IA",
        }),
      ]);
      return;
    }

    let source = "concierge-fallback";
    let n8nData: N8nPurchaseAgentResponse | null = null;

    const webhookUrl = process.env.N8N_PURCHASE_AGENT_WEBHOOK_URL?.trim();
    if (webhookUrl && !webhookUrl.includes("votre-instance-n8n")) {
      try {
        const upstream = await fetch(webhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(process.env.N8N_WEBHOOK_SECRET
              ? { "x-cadeaubot-secret": process.env.N8N_WEBHOOK_SECRET }
              : {}),
          },
          body: JSON.stringify({
            listId: params.listId,
            listTitle: params.listTitle,
            giftId: params.giftId,
            giftTitle: params.giftTitle,
            merchant: params.merchant,
            priceEuros,
            externalUrl: params.externalUrl,
          }),
          signal: AbortSignal.timeout(45000),
        });

        if (upstream.ok) {
          n8nData = (await upstream.json()) as N8nPurchaseAgentResponse;
          source = "n8n-purchase-agent";
        }
      } catch {
        // Fallback propre sur l'offre de base si n8n est indisponible
      }
    }

    const proposal = buildStructuredProposal({
      giftTitle: params.giftTitle,
      targetPriceEuros: priceEuros,
      defaultMerchant: params.merchant,
      defaultUrl: params.externalUrl,
      source,
      verifiedMerchant: n8nData?.verifiedMerchant ?? params.merchant,
      verifiedPriceEuros: n8nData?.verifiedPriceEuros ?? priceEuros,
      verifiedUrl: n8nData?.verifiedUrl ?? params.externalUrl,
      stockConfirmed: n8nData?.stockConfirmed ?? true,
      badge: n8nData?.badge ?? "Comparatif IA",
      agentLogDetail: n8nData?.agentLogDetail,
      comparedOffers: n8nData?.comparedOffers,
    });

    const inStockOffers = proposal.offers.filter(
      (o: ComparedOffer) => o.inStock !== false && o.priceEuros > 0
    );
    const lowestPriceEuros =
      inStockOffers[0]?.priceEuros ?? proposal.offers[0]?.priceEuros ?? priceEuros;
    const bestPriceCents = Math.max(100, Math.round(lowestPriceEuros * 100));
    const nowIso = new Date().toISOString();

    await Promise.all([
      supabaseAdmin.from("product_price_cache").upsert(
        {
          cache_key: cacheKey,
          normalized_title: normalizedTitle,
          offers_json: proposal.offers,
          best_price_cents: bestPriceCents,
          updated_at: nowIso,
        },
        { onConflict: "cache_key" }
      ),
      supabaseAdmin
        .from("gifts")
        .update({
          compared_offers_json: proposal.offers,
          best_price_cents: bestPriceCents,
          offers_updated_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", params.giftId)
        .eq("list_id", params.listId),
      supabaseAdmin.from("agent_logs").insert({
        list_id: params.listId,
        gift_id: params.giftId,
        status: "done",
        title: `Comparatif multi-marchands : ${params.giftTitle}`,
        detail: proposal.agentLogDetail,
        badge: "Comparatif IA",
      }),
    ]);
  } catch {
    // Isoler chaque cadeau pour ne pas bloquer le lot après paiement
  }
}

/**
 * POST /api/webhooks/stripe (V2)
 * Gère exclusivement les ventes numériques CadeauBot (`list_pass` et `guest_tip`),
 * leurs frais Stripe, remboursements et litiges.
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
    const processed = await handleRefundEvent(
      supabaseAdmin,
      event.data.object as Stripe.Charge
    );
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
  const checkoutType = (meta.checkoutType ?? meta.checkout_type ?? "").trim();

  if (checkoutType !== "list_pass" && checkoutType !== "guest_tip") {
    return Response.json({
      received: true,
      ignored: "unsupported_checkout_type",
    });
  }

  const settlement = await extractSettlementFromSession(stripe, session);
  const amountCents =
    typeof session.amount_total === "number" && session.amount_total > 0
      ? session.amount_total
      : Number.parseInt(meta.amountCents ?? meta.amount_cents ?? "0", 10);

  // --------------------------------------------------------------------------
  // Cas 1 : Pass Liste Magique (6,90 € TTC)
  // --------------------------------------------------------------------------
  if (checkoutType === "list_pass") {
    const listId = (meta.listId ?? meta.list_id ?? "").trim();
    const parentId = (meta.parentId ?? meta.parent_id ?? "").trim();
    const waivedWithdrawal =
      (meta.waivedWithdrawalRight ?? meta.waived_withdrawal_right) === "true";

    if (!isUuid(listId) || !isUuid(parentId) || amountCents <= 0) {
      return Response.json({
        received: true,
        skipped: "invalid_list_pass_metadata",
      });
    }

    const { data: rpcRaw, error: rpcErr } = await supabaseAdmin.rpc(
      "activate_list_pass_atomic",
      {
        p_list_id: listId,
        p_parent_id: parentId,
        p_stripe_session_id: session.id,
        p_payment_intent_id: settlement.stripePaymentIntentId,
        p_amount_cents: amountCents,
        p_waived_withdrawal: waivedWithdrawal,
      }
    );

    if (rpcErr) {
      return Response.json(
        { ok: false, error: rpcErr.message },
        { status: 500 }
      );
    }

    if (settlement.hasBalanceTransaction) {
      await supabaseAdmin
        .from("digital_sales")
        .update({
          stripe_fee_cents: settlement.stripeFeeCents,
          net_cents: settlement.netCents,
        })
        .eq("stripe_session_id", session.id);
    }

    const rpcData = (rpcRaw as { ok?: boolean; duplicate?: boolean } | null) ?? {};

    if (rpcData.ok && !rpcData.duplicate) {
      after(async () => {
        const [{ data: listRow }, { data: availableGifts }] = await Promise.all([
          supabaseAdmin
            .from("lists")
            .select("id, title, parent_id")
            .eq("id", listId)
            .maybeSingle(),
          supabaseAdmin
            .from("gifts")
            .select("id, title, merchant, price_cents, external_url")
            .eq("list_id", listId)
            .eq("status", "available")
            .order("position", { ascending: true }),
        ]);

        const listTitle =
          sanitizePromptText(listRow?.title, 120) || "Liste CadeauBot";
        const gifts = availableGifts ?? [];

        await notifyParentPassActivated(supabaseAdmin, {
          listId,
          listTitle,
          parentId,
          amountEuros: amountCents / 100,
          giftsCount: gifts.length,
        });

        await Promise.all(
          gifts.map((g) =>
            compareAvailableGiftAndPersist(supabaseAdmin, {
              listId,
              listTitle,
              giftId: String(g.id),
              giftTitle: sanitizePromptText(g.title, 140) || "Cadeau",
              merchant:
                sanitizePromptText(g.merchant, 80) || "Boutique partenaire",
              priceCents: Number(g.price_cents ?? 100),
              externalUrl: isSafeHttpsProductUrl(g.external_url) ?? null,
            })
          )
        );
      });
    }

    return Response.json({
      received: true,
      checkoutType: "list_pass",
      result: rpcData,
    });
  }

  // --------------------------------------------------------------------------
  // Cas 2 : Pourboire facultatif Invité (guest_tip)
  // --------------------------------------------------------------------------
  const listId = isUuid(meta.listId ?? meta.list_id ?? "")
    ? (meta.listId ?? meta.list_id ?? "").trim()
    : null;
  const giftId = isUuid(meta.giftId ?? meta.gift_id ?? "")
    ? (meta.giftId ?? meta.gift_id ?? "").trim()
    : null;

  if (amountCents <= 0) {
    return Response.json({ received: true, skipped: "invalid_tip_amount" });
  }

  const { error: insertErr } = await supabaseAdmin.from("digital_sales").upsert(
    {
      sale_type: "guest_tip",
      parent_id: null,
      list_id: listId,
      gift_id: giftId,
      amount_cents: amountCents,
      currency: (session.currency || "eur").toLowerCase(),
      stripe_session_id: session.id,
      stripe_payment_intent_id: settlement.stripePaymentIntentId,
      stripe_fee_cents: settlement.hasBalanceTransaction
        ? settlement.stripeFeeCents
        : null,
      net_cents: settlement.hasBalanceTransaction ? settlement.netCents : null,
      status: "paid",
      waived_withdrawal_right: false,
    },
    { onConflict: "stripe_session_id", ignoreDuplicates: true }
  );

  if (insertErr) {
    return Response.json(
      { ok: false, error: insertErr.message },
      { status: 500 }
    );
  }

  return Response.json({
    received: true,
    checkoutType: "guest_tip",
    listId,
    giftId,
  });
}
