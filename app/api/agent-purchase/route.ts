import { buildStructuredProposal } from "@/lib/concierge";
import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import { compareGiftPricesWithCache } from "@/lib/price-comparator";
import {
  checkRateLimit,
  getClientIp,
  isSafeHttpsProductUrl,
  isUuid,
  sanitizePromptText,
} from "@/lib/security";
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
const FREE_COMPARISON_PREVIEW_LIMIT = 1;

/**
 * POST /api/agent-purchase (V2)
 * Comparateur multi-marchands avec cache mutualisé 24h (`product_price_cache`)
 * et règle Freemium (1 cadeau offert en aperçu sur liste gratuite, illimité avec Pass).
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

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const isSupabaseActive = Boolean(
      supabaseUrl &&
        supabaseAnonKey &&
        !supabaseUrl.includes("votre-projet") &&
        !supabaseAnonKey.includes("votre-cle")
    );

    if (isSupabaseActive) {
      const auth = await requireAuthenticatedParent(request);
      if (!auth.ok) return auth.response;

      if (!isUuid(listId) || !isUuid(giftId)) {
        return jsonUtf8(
          { ok: false, error: "Identifiants de liste ou de cadeau invalides." },
          400
        );
      }

      const [{ data: listRow }, { data: giftRow }] = await Promise.all([
        auth.supabaseAdmin
          .from("lists")
          .select("id, title, parent_id, is_premium")
          .eq("id", listId)
          .maybeSingle(),
        auth.supabaseAdmin
          .from("gifts")
          .select(
            "id, list_id, title, merchant, price_cents, external_url, status, offers_updated_at"
          )
          .eq("id", giftId)
          .eq("list_id", listId)
          .maybeSingle(),
      ]);

      if (!listRow || listRow.parent_id !== auth.userId) {
        return jsonUtf8(
          { ok: false, error: "Accès refusé à cette liste ou à ce cadeau." },
          403
        );
      }

      if (!giftRow) {
        return jsonUtf8({ ok: false, error: "Cadeau introuvable." }, 404);
      }

      if (giftRow.status === "purchased") {
        return jsonUtf8(
          { ok: false, error: "Ce cadeau a déjà été offert." },
          400
        );
      }

      const isPremium = Boolean(listRow.is_premium);
      if (!isPremium) {
        const { count: comparedCount, error: countErr } =
          await auth.supabaseAdmin
            .from("gifts")
            .select("id", { count: "exact", head: true })
            .eq("list_id", listId)
            .not("offers_updated_at", "is", null);

        if (countErr) {
          return jsonUtf8(
            { ok: false, error: "Impossible de vérifier votre quota comparateur." },
            500
          );
        }

        const used = Number(comparedCount ?? 0);
        if (used >= FREE_COMPARISON_PREVIEW_LIMIT) {
          return jsonUtf8(
            {
              ok: false,
              code: "PASS_REQUIRED",
              error:
                "Le plan gratuit inclut 1 aperçu du comparateur IA. Débloquez le Pass Liste Magique (6,90 €) pour comparer tous vos cadeaux.",
              freeLimit: FREE_COMPARISON_PREVIEW_LIMIT,
              used,
            },
            402
          );
        }
      }

      const listTitle =
        sanitizePromptText(listRow.title, 120) || "Liste CadeauBot";
      const giftTitle = sanitizePromptText(giftRow.title, 140) || "Cadeau";
      const merchant =
        sanitizePromptText(giftRow.merchant, 80) || "Boutique partenaire";
      const priceCents = Math.max(100, Number(giftRow.price_cents ?? 100));
      const externalUrl = isSafeHttpsProductUrl(giftRow.external_url) ?? null;

      const result = await compareGiftPricesWithCache(auth.supabaseAdmin, {
        listId,
        listTitle,
        giftId,
        giftTitle,
        merchant,
        priceCents,
        externalUrl,
      });

      return jsonUtf8({
        ok: true,
        fromCache: result.fromCache,
        source: result.source,
        isPremium,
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
    }

    // Repli démo locale si Supabase n'est pas configuré
    const giftTitle = sanitizePromptText(body.giftTitle, 140) || "";
    const merchant =
      sanitizePromptText(body.merchant, 80) || "Boutique partenaire";
    const priceEuros =
      typeof body.priceEuros === "number" &&
      Number.isFinite(body.priceEuros) &&
      body.priceEuros > 0
        ? Math.round(body.priceEuros * 100) / 100
        : 0;
    const externalUrl = isSafeHttpsProductUrl(body.externalUrl) ?? null;

    if (!giftTitle || priceEuros <= 0) {
      return jsonUtf8(
        { ok: false, error: "Informations cadeau invalides pour le comparateur." },
        400
      );
    }

    const proposal = buildStructuredProposal({
      giftTitle,
      targetPriceEuros: priceEuros,
      defaultMerchant: merchant,
      defaultUrl: externalUrl,
      source: "concierge-fallback",
      verifiedMerchant: merchant,
      verifiedPriceEuros: priceEuros,
      verifiedUrl: externalUrl,
      stockConfirmed: true,
      badge: "Comparatif IA",
    });

    const bestPriceCents = Math.max(
      100,
      Math.round(
        (proposal.offers[0]?.priceEuros ?? priceEuros) * 100
      )
    );

    return jsonUtf8({
      ok: true,
      fromCache: false,
      source: "concierge-fallback",
      isPremium: false,
      offers: proposal.offers,
      bestPriceCents,
      bestPriceEuros: bestPriceCents / 100,
      savingsEuros: proposal.savingsEuros,
      updatedAt: proposal.checkedAt,
      proposal,
      verifiedMerchant: proposal.recommendedMerchant,
      verifiedPriceEuros: proposal.recommendedPriceEuros,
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
