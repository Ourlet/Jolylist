import { after } from "next/server";
import { buildAffiliateUrl } from "@/lib/affiliate";
import {
  checkRateLimit,
  getClientIp,
  isUuid,
  parseSafePublicUrl,
  sanitizePromptText,
} from "@/lib/security";
import { getSupabaseAdminClient } from "@/lib/stripe";
import { jsonUtf8 } from "@/lib/utils";

const OUT_RATE_LIMIT = 60;
const OUT_WINDOW_MS = 5 * 60_000;

interface StoredOffer {
  merchant?: unknown;
  url?: unknown;
}

function outJsonError(
  error: string,
  status: number,
  extraHeaders?: Record<string, string>
): Response {
  const res = jsonUtf8({ ok: false, error }, status);
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      res.headers.set(key, value);
    }
  }
  return res;
}

/**
 * Redirecteur affilié sécurisé (anti-Open-Redirect).
 * L'URL cible est résolue exclusivement depuis Supabase par `giftId` et `offerIndex`.
 */
export async function GET(request: Request) {
  const rate = checkRateLimit(
    `out-redirect:${getClientIp(request)}`,
    OUT_RATE_LIMIT,
    OUT_WINDOW_MS
  );
  if (!rate.allowed) {
    return outJsonError("Trop de tentatives. Patiente quelques instants avant de réessayer.", 429, {
      "Retry-After": String(rate.retryAfterSeconds),
    });
  }

  const { searchParams } = new URL(request.url);
  const giftId = searchParams.get("giftId")?.trim() ?? "";
  const rawOfferIndex = searchParams.get("offerIndex");
  const rawRole = searchParams.get("role")?.trim().toLowerCase();
  const actorRole: "guest" | "parent" = rawRole === "parent" ? "parent" : "guest";

  if (!isUuid(giftId)) {
    return outJsonError("Identifiant de cadeau invalide.", 400);
  }

  let offerIndex: number | null = null;
  if (rawOfferIndex !== null && rawOfferIndex.trim() !== "") {
    const parsedIdx = Number.parseInt(rawOfferIndex.trim(), 10);
    if (
      !Number.isInteger(parsedIdx) ||
      parsedIdx < 0 ||
      String(parsedIdx) !== rawOfferIndex.trim()
    ) {
      return outJsonError("Index d'offre invalide.", 400);
    }
    offerIndex = parsedIdx;
  }

  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin) {
    return outJsonError("Service temporairement indisponible.", 503);
  }

  const { data: giftRow, error: giftErr } = await supabaseAdmin
    .from("gifts")
    .select("id, list_id, merchant, external_url, compared_offers_json")
    .eq("id", giftId)
    .maybeSingle();

  if (giftErr || !giftRow) {
    return outJsonError("Cadeau introuvable.", 404);
  }

  const { data: listRow, error: listErr } = await supabaseAdmin
    .from("lists")
    .select("id, status")
    .eq("id", giftRow.list_id)
    .maybeSingle();

  if (listErr || !listRow || listRow.status !== "active") {
    return outJsonError("Cette liste n'est plus active.", 404);
  }

  let resolvedUrl: string | null = null;
  let resolvedMerchant =
    sanitizePromptText(giftRow.merchant, 120) || "Marchand partenaire";

  if (
    offerIndex !== null &&
    Array.isArray(giftRow.compared_offers_json) &&
    offerIndex < giftRow.compared_offers_json.length
  ) {
    const offer = giftRow.compared_offers_json[offerIndex] as StoredOffer | null;
    if (offer && typeof offer === "object" && typeof offer.url === "string") {
      const parsedOfferUrl = parseSafePublicUrl(offer.url);
      if (parsedOfferUrl) {
        resolvedUrl = parsedOfferUrl.toString();
        const offerMerchant = sanitizePromptText(offer.merchant, 120);
        if (offerMerchant) {
          resolvedMerchant = offerMerchant;
        }
      }
    }
  }

  if (!resolvedUrl && typeof giftRow.external_url === "string") {
    const parsedDefault = parseSafePublicUrl(giftRow.external_url);
    if (parsedDefault) {
      resolvedUrl = parsedDefault.toString();
    }
  }

  if (!resolvedUrl) {
    return outJsonError("Lien marchand indisponible.", 404);
  }

  const affiliate = buildAffiliateUrl(resolvedUrl, resolvedMerchant);
  if (!affiliate) {
    return outJsonError("Lien marchand indisponible.", 404);
  }

  after(async () => {
    try {
      const { error: insertErr } = await supabaseAdmin
        .from("outbound_clicks")
        .insert({
          list_id: giftRow.list_id,
          gift_id: giftRow.id,
          actor_role: actorRole,
          merchant: resolvedMerchant,
          target_url: affiliate.url,
          affiliate_network: affiliate.network,
        });

      if (insertErr && insertErr.message.includes("actor_role")) {
        await supabaseAdmin.from("outbound_clicks").insert({
          list_id: giftRow.list_id,
          gift_id: giftRow.id,
          merchant: resolvedMerchant,
          target_url: affiliate.url,
          affiliate_network: affiliate.network,
        });
      }
    } catch {
      // Journalisation best-effort : ne jamais bloquer la redirection
    }
  });

  return new Response(null, {
    status: 302,
    headers: {
      Location: affiliate.url,
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    },
  });
}
