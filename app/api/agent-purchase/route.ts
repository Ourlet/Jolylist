import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import { hasRadarAccess } from "@/lib/payment-direct";
import { compareGiftPricesWithCache } from "@/lib/price-comparator";
import {
  checkRateLimit,
  getClientIp,
  isSafeHttpsProductUrl,
  isUuid,
  sanitizePromptText,
} from "@/lib/security";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

export const maxDuration = 60;

interface AgentPurchaseBody {
  listId?: string;
  giftId?: string;
}

const AGENT_PURCHASE_RATE_LIMIT = 10;
const AGENT_PURCHASE_WINDOW_MS = 5 * 60_000;

/**
 * POST /api/agent-purchase
 * Radar Prix IA (Opportunité 2) :
 * - Requiert le JWT Parent propriétaire et un accès `radar_pack` ou `full_pack`
 * - Vérifie `product_price_cache` (TTL 24h) avant d'interroger n8n Agent 2
 * - Met à jour `gifts.compared_offers_json`, `gifts.offers_updated_at` et `agent_logs`.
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
        { ok: false, error: "Trop de demandes d'un coup. Réessaie dans quelques instants." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const auth = await requireAuthenticatedParent(request);
    if (!auth.ok) return auth.response;

    const body = await readJsonUtf8<AgentPurchaseBody>(request);
    const listId = body.listId?.trim() || "";
    const giftId = body.giftId?.trim() || "";

    if (!isUuid(listId) || !isUuid(giftId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiants de liste ou de cadeau invalides." },
        400
      );
    }

    interface AgentListRow {
      id: string;
      title: string;
      parent_id: string;
      is_premium?: boolean;
      premium_tier?: string | null;
    }

    const listRow: AgentListRow | null = await (async () => {
      const { data: fullListRow, error: fullListErr } = await auth.supabaseAdmin
        .from("lists")
        .select("id, title, parent_id, is_premium, premium_tier")
        .eq("id", listId)
        .maybeSingle();

      if (fullListErr && fullListErr.message.includes("premium_tier")) {
        const { data: legacyListRow } = await auth.supabaseAdmin
          .from("lists")
          .select("id, title, parent_id, is_premium")
          .eq("id", listId)
          .maybeSingle();
        return (legacyListRow as AgentListRow | null) ?? null;
      }
      return (fullListRow as AgentListRow | null) ?? null;
    })();

    if (!listRow || listRow.parent_id !== auth.userId) {
      return jsonUtf8(
        { ok: false, error: "Accès refusé à cette liste." },
        403
      );
    }

    if (!hasRadarAccess(listRow.premium_tier, Boolean(listRow.is_premium))) {
      return jsonUtf8(
        {
          ok: false,
          code: "PREMIUM_RADAR_REQUIRED",
          message:
            "Le comparateur de prix est inclus dans le Radar Prix (4,90 €) ou le Pack Complet (9,90 €).",
          error:
            "Le comparateur de prix est inclus dans le Radar Prix (4,90 €) ou le Pack Complet (9,90 €).",
        },
        402
      );
    }

    let { data: giftRow, error: giftErr } = await auth.supabaseAdmin
      .from("gifts")
      .select("id, list_id, title, merchant, price_cents, external_url, status, ean")
      .eq("id", giftId)
      .eq("list_id", listId)
      .maybeSingle();

    if (
      giftErr &&
      (giftErr.code === "42703" || /does not exist|column/i.test(giftErr.message))
    ) {
      const legacyGift = await auth.supabaseAdmin
        .from("gifts")
        .select("id, list_id, title, merchant, price_cents, external_url, status")
        .eq("id", giftId)
        .eq("list_id", listId)
        .maybeSingle();
      giftRow = legacyGift.data
        ? { ...legacyGift.data, ean: null }
        : null;
      giftErr = legacyGift.error;
    }

    if (giftErr || !giftRow) {
      return jsonUtf8({ ok: false, error: "Cadeau introuvable." }, 404);
    }

    if (giftRow.status === "purchased") {
      return jsonUtf8(
        { ok: false, error: "Ce cadeau a déjà été offert." },
        400
      );
    }

    const listTitle =
      sanitizePromptText(listRow.title, 120) || "Liste Jolylist";
    const giftTitle = sanitizePromptText(giftRow.title, 140) || "Cadeau";
    const merchant =
      sanitizePromptText(giftRow.merchant, 80) || "Boutique partenaire";
    const priceCents = Math.max(100, Number(giftRow.price_cents ?? 100));
    const externalUrl = isSafeHttpsProductUrl(giftRow.external_url) ?? null;
    const ean =
      typeof (giftRow as { ean?: unknown }).ean === "string"
        ? (giftRow as { ean: string }).ean
        : null;

    const result = await compareGiftPricesWithCache(auth.supabaseAdmin, {
      listId,
      listTitle,
      giftId,
      giftTitle,
      merchant,
      priceCents,
      externalUrl,
      ean,
    });

    return jsonUtf8({
      ok: true,
      fromCache: result.fromCache,
      source: result.source,
      offers: result.offers,
      bestPriceCents: result.bestPriceCents,
      bestPriceEuros: result.bestPriceCents / 100,
      savingsEuros: result.savingsEuros,
      updatedAt: result.updatedAt,
      proposal: result.proposal,
      verifiedMerchant: result.proposal.recommendedMerchant,
      verifiedPriceEuros: result.proposal.recommendedPriceEuros,
      stockConfirmed: result.proposal.stockConfirmed,
      badge: result.proposal.badge,
      agentLogDetail: result.proposal.agentLogDetail,
    });
  } catch {
    return jsonUtf8(
      { ok: false, error: "Impossible de comparer les offres pour ce cadeau." },
      400
    );
  }
}
