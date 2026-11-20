import { after } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { notifyAdminsOrderApproved } from "@/lib/notifications";
import {
  checkRateLimit,
  getClientIp,
  isSafeHttpsProductUrl,
  isUuid,
  sanitizePromptText,
} from "@/lib/security";
import { getSupabaseAdminClient } from "@/lib/stripe";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface ApprovePurchaseBody {
  listId?: string;
  giftId?: string;
  merchant?: string;
  priceEuros?: number;
  productUrl?: string | null;
}

const APPROVE_RATE_LIMIT = 20;
const APPROVE_WINDOW_MS = 5 * 60_000;

/**
 * Permet au parent propriétaire de valider l'offre choisie (étape 2/3 : validation humaine)
 * pour envoyer la commande dans la file `/admin` de la conciergerie CadeauBot.
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(
      `parent-approve:${getClientIp(request)}`,
      APPROVE_RATE_LIMIT,
      APPROVE_WINDOW_MS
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

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    const supabaseAdmin = getSupabaseAdminClient();

    if (!supabaseUrl || !supabaseAnonKey || !supabaseAdmin) {
      return jsonUtf8(
        { ok: false, error: "Configuration Supabase requise." },
        503
      );
    }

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

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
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

    const body = await readJsonUtf8<ApprovePurchaseBody>(request);
    const listId = body.listId?.trim() ?? "";
    const giftId = body.giftId?.trim() ?? "";
    const merchant = sanitizePromptText(body.merchant, 80);
    const priceEuros = Number(body.priceEuros ?? 0);
    const safeUrl = isSafeHttpsProductUrl(body.productUrl) ?? null;

    if (!isUuid(listId) || !isUuid(giftId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiants de liste ou de cadeau invalides." },
        400
      );
    }

    if (!merchant || !Number.isFinite(priceEuros) || priceEuros <= 0 || priceEuros > 10000) {
      return jsonUtf8(
        { ok: false, error: "Offre marchande ou prix invalide." },
        400
      );
    }

    const [{ data: listRow }, { data: giftRow }] = await Promise.all([
      supabaseAdmin
        .from("lists")
        .select("id, parent_id, title, slug, event_date")
        .eq("id", listId)
        .maybeSingle(),
      supabaseAdmin
        .from("gifts")
        .select("id, list_id, title, price_cents, funded_cents, status")
        .eq("id", giftId)
        .eq("list_id", listId)
        .maybeSingle(),
    ]);

    if (!listRow || listRow.parent_id !== userRes.user.id || !giftRow) {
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

    if (Number(giftRow.funded_cents ?? 0) < Number(giftRow.price_cents ?? 0)) {
      return jsonUtf8(
        { ok: false, error: "Ce cadeau n'a pas encore atteint 100 % de sa cagnotte." },
        400
      );
    }

    const { data: existingOrder } = await supabaseAdmin
      .from("concierge_orders")
      .select("id, workflow_status")
      .eq("gift_id", giftId)
      .maybeSingle();

    if (existingOrder?.workflow_status === "ordered") {
      return jsonUtf8(
        { ok: false, error: "Ce cadeau a déjà été commandé." },
        400
      );
    }

    const approvedPriceCents = Math.round(priceEuros * 100);
    const fundedCents = Number(giftRow.funded_cents ?? 0);
    if (approvedPriceCents > fundedCents) {
      return jsonUtf8(
        {
          ok: false,
          code: "SURCHARGE_REQUIRED",
          missingCents: approvedPriceCents - fundedCents,
          error:
            "Cette offre dépasse la cagnotte collectée. Réglez le complément via Stripe pour valider cet achat.",
        },
        400
      );
    }

    const nowIso = new Date().toISOString();
    const giftTitle = sanitizePromptText(giftRow.title, 140) || "Cadeau";

    const { error: upsertErr } = await supabaseAdmin
      .from("concierge_orders")
      .upsert(
        {
          gift_id: giftId,
          list_id: listId,
          parent_id: userRes.user.id,
          workflow_status: "parent_approved",
          approved_merchant: merchant,
          approved_price_cents: approvedPriceCents,
          approved_url: safeUrl,
          approved_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: "gift_id" }
      );

    if (upsertErr) {
      return jsonUtf8(
        { ok: false, error: upsertErr.message || "Erreur validation commande." },
        500
      );
    }

    await Promise.all([
      supabaseAdmin
        .from("gifts")
        .update({ status: "agent_checking", updated_at: nowIso })
        .eq("id", giftId)
        .eq("list_id", listId),
      supabaseAdmin.from("agent_logs").insert({
        list_id: listId,
        gift_id: giftId,
        status: "done",
        title: `Achat validé par le parent : ${giftTitle}`,
        detail: `Offre validée chez ${merchant} (${(approvedPriceCents / 100).toFixed(2)} €). Transmis à la conciergerie CadeauBot pour commande.`,
        badge: "Validé • En cours",
      }),
    ]);

    const listTitle = sanitizePromptText(listRow.title, 120) || "Liste CadeauBot";
    const approvedPriceEuros = Math.round(approvedPriceCents) / 100;
    const fundedEuros = Math.round(fundedCents) / 100;

    after(async () => {
      await notifyAdminsOrderApproved(supabaseAdmin, {
        listId,
        listTitle,
        listSlug: (listRow.slug as string | null) ?? null,
        eventDate: (listRow.event_date as string | null) ?? null,
        giftId,
        giftTitle,
        parentId: userRes.user.id,
        approvedMerchant: merchant,
        approvedPriceEuros,
        fundedEuros,
        productUrl: safeUrl,
        idempotencyKey: `admin_order_ready:${giftId}`,
      });
    });

    return jsonUtf8({
      ok: true,
      workflowStatus: "parent_approved",
    });
  } catch {
    return jsonUtf8(
      { ok: false, error: "Impossible d'enregistrer votre validation." },
      400
    );
  }
}
