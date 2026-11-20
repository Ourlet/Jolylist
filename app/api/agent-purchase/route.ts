import { after } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { buildStructuredProposal } from "@/lib/concierge";
import { notifyParentProposalReady } from "@/lib/notifications";
import {
  checkRateLimit,
  getClientIp,
  isSafeHttpsProductUrl,
  isUuid,
  sanitizePromptText,
} from "@/lib/security";
import { getSupabaseAdminClient } from "@/lib/stripe";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface AgentPurchaseBody {
  listId?: string;
  listTitle?: string;
  giftId?: string;
  giftTitle?: string;
  merchant?: string;
  priceEuros?: number;
  externalUrl?: string | null;
}

const AGENT_PURCHASE_RATE_LIMIT = 10;
const AGENT_PURCHASE_WINDOW_MS = 5 * 60_000;

/**
 * Déclenche l'Agent 2 n8n (comparateur multi-marchands) et enregistre une proposition
 * dans `concierge_orders` (`proposal_ready`) sans jamais finaliser l'achat sans accord humain.
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(
      `agent-purchase:${getClientIp(request)}`,
      AGENT_PURCHASE_RATE_LIMIT,
      AGENT_PURCHASE_WINDOW_MS
    );
    if (!rate.allowed) {
      return Response.json(
        { ok: false, error: "Trop de requêtes. Réessayez dans quelques minutes." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonUtf8<AgentPurchaseBody>(request);
    const listId = body.listId?.trim() || "";
    const giftId = body.giftId?.trim() || "";

    let listTitle = sanitizePromptText(body.listTitle, 120) || "Liste CadeauBot";
    let giftTitle = sanitizePromptText(body.giftTitle, 140) || "";
    let merchant = sanitizePromptText(body.merchant, 80) || "Boutique partenaire";
    let priceEuros =
      typeof body.priceEuros === "number" &&
      Number.isFinite(body.priceEuros) &&
      body.priceEuros > 0
        ? Math.round(body.priceEuros * 100) / 100
        : 0;
    let externalUrl = isSafeHttpsProductUrl(body.externalUrl) ?? null;
    let verifiedParentId: string | null = null;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const isSupabaseActive = Boolean(
      supabaseUrl &&
        supabaseAnonKey &&
        !supabaseUrl.includes("votre-projet") &&
        !supabaseAnonKey.includes("votre-cle")
    );

    if (isSupabaseActive) {
      const authHeader = request.headers.get("authorization") ?? "";
      const token = authHeader.startsWith("Bearer ")
        ? authHeader.slice("Bearer ".length).trim()
        : "";

      if (!token) {
        return jsonUtf8(
          { ok: false, error: "Authentification parent requise." },
          401
        );
      }

      const userClient = createClient(supabaseUrl!, supabaseAnonKey!, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data: userRes, error: authErr } = await userClient.auth.getUser();
      if (authErr || !userRes.user) {
        return jsonUtf8(
          { ok: false, error: "Session parent invalide ou expirée." },
          401
        );
      }

      if (!isUuid(listId) || !isUuid(giftId)) {
        return jsonUtf8(
          { ok: false, error: "Identifiants de liste ou de cadeau invalides." },
          400
        );
      }

      const [{ data: listRow }, { data: giftRow }] = await Promise.all([
        userClient
          .from("lists")
          .select("id, title, parent_id")
          .eq("id", listId)
          .eq("parent_id", userRes.user.id)
          .maybeSingle(),
        userClient
          .from("gifts")
          .select(
            "id, list_id, title, merchant, price_cents, funded_cents, external_url, status"
          )
          .eq("id", giftId)
          .eq("list_id", listId)
          .maybeSingle(),
      ]);

      if (!listRow || !giftRow) {
        return jsonUtf8(
          { ok: false, error: "Accès refusé à cette liste ou à ce cadeau." },
          403
        );
      }

      if (giftRow.status === "purchased") {
        return jsonUtf8(
          { ok: false, error: "Ce cadeau a déjà été commandé." },
          400
        );
      }

      const dbPriceCents = Number(giftRow.price_cents ?? 0);
      const dbFundedCents = Number(giftRow.funded_cents ?? 0);
      if (
        !Number.isFinite(dbPriceCents) ||
        dbPriceCents <= 0 ||
        dbFundedCents < dbPriceCents
      ) {
        return jsonUtf8(
          { ok: false, error: "Ce cadeau n'a pas encore atteint 100 % de sa cagnotte." },
          400
        );
      }

      verifiedParentId = String(listRow.parent_id);
      listTitle = sanitizePromptText(listRow.title, 120) || "Liste CadeauBot";
      giftTitle = sanitizePromptText(giftRow.title, 140) || "Cadeau";
      merchant = sanitizePromptText(giftRow.merchant, 80) || "Boutique partenaire";
      priceEuros = Math.round(dbPriceCents) / 100;
      externalUrl = isSafeHttpsProductUrl(giftRow.external_url) ?? null;
    } else if (!giftTitle || priceEuros <= 0) {
      return jsonUtf8(
        { ok: false, error: "Informations cadeau invalides pour l'agent d'achat." },
        400
      );
    }

    let source = "concierge-fallback";
    let n8nData: {
      verifiedMerchant?: unknown;
      verifiedPriceEuros?: unknown;
      verifiedUrl?: unknown;
      stockConfirmed?: unknown;
      badge?: unknown;
      agentLogDetail?: unknown;
      comparedOffers?: unknown;
    } | null = null;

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
            listId,
            listTitle,
            giftId,
            giftTitle,
            merchant,
            priceEuros,
            externalUrl,
          }),
          signal: AbortSignal.timeout(60000),
        });

        if (upstream.ok) {
          n8nData = (await upstream.json()) as {
            verifiedMerchant?: unknown;
            verifiedPriceEuros?: unknown;
            verifiedUrl?: unknown;
            stockConfirmed?: unknown;
            badge?: unknown;
            agentLogDetail?: unknown;
            comparedOffers?: unknown;
          };
          source = "n8n-purchase-agent";
        }
      } catch {
        // Repli propre si le serveur n8n est arrêté ou injoignable
      }
    }

    const proposal = buildStructuredProposal({
      giftTitle,
      targetPriceEuros: priceEuros,
      defaultMerchant: merchant,
      defaultUrl: externalUrl,
      source,
      verifiedMerchant: n8nData?.verifiedMerchant ?? merchant,
      verifiedPriceEuros: n8nData?.verifiedPriceEuros ?? priceEuros,
      verifiedUrl: n8nData?.verifiedUrl ?? externalUrl,
      stockConfirmed: n8nData?.stockConfirmed ?? true,
      badge: n8nData?.badge ?? "Agent n8n • Offre à valider",
      agentLogDetail: n8nData?.agentLogDetail,
      comparedOffers: n8nData?.comparedOffers,
    });

    let persisted = false;
    const supabaseAdmin = getSupabaseAdminClient();
    if (
      isSupabaseActive &&
      supabaseAdmin &&
      isUuid(listId) &&
      isUuid(giftId) &&
      verifiedParentId
    ) {
      const nowIso = new Date().toISOString();
      await Promise.all([
        supabaseAdmin
          .from("gifts")
          .update({
            status: "agent_checking",
            updated_at: nowIso,
          })
          .eq("id", giftId)
          .eq("list_id", listId),
        supabaseAdmin.from("concierge_orders").upsert(
          {
            gift_id: giftId,
            list_id: listId,
            parent_id: verifiedParentId,
            workflow_status: "proposal_ready",
            proposal_json: proposal,
            updated_at: nowIso,
          },
          { onConflict: "gift_id" }
        ),
        supabaseAdmin.from("agent_logs").insert({
          list_id: listId,
          gift_id: giftId,
          status: "done",
          title: `Comparatif prêt à valider : ${giftTitle}`,
          detail: proposal.agentLogDetail,
          badge: "À valider",
        }),
      ]);
      persisted = true;
    }

    if (persisted && supabaseAdmin && verifiedParentId) {
      after(async () => {
        await notifyParentProposalReady(supabaseAdmin, {
          listId,
          listTitle,
          giftId,
          giftTitle,
          parentId: verifiedParentId,
          recommendedMerchant: proposal.recommendedMerchant,
          recommendedPriceEuros: proposal.recommendedPriceEuros,
          targetPriceEuros: priceEuros,
          savingsEuros: proposal.savingsEuros,
          offersCount: proposal.offers.length,
          idempotencyKey: `parent_proposal_ready:${giftId}`,
        });
      });
    }

    return jsonUtf8({
      ok: true,
      source,
      loggedByN8n: persisted,
      workflowStatus: "proposal_ready",
      proposal,
      verifiedMerchant: proposal.recommendedMerchant,
      verifiedPriceEuros: proposal.recommendedPriceEuros,
      savingsEuros: proposal.savingsEuros,
      stockConfirmed: proposal.stockConfirmed,
      badge: proposal.badge,
      agentLogDetail: proposal.agentLogDetail,
    });
  } catch {
    return jsonUtf8(
      { ok: false, error: "Impossible de comparer les offres pour ce cadeau." },
      400
    );
  }
}
