import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import {
  isPaidPremiumTier,
  normalizePremiumTier,
  PREMIUM_PASS_PRICES_CENTS,
  PREMIUM_PASSES,
  resolveUpgradedTier,
} from "@/lib/payment-direct";
import {
  checkRateLimit,
  getClientIp,
  isUuid,
  sanitizePromptText,
} from "@/lib/security";
import { getStripeClient, resolvePublicOrigin } from "@/lib/stripe";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface PremiumCheckoutBody {
  listId?: string;
  tier?: string;
  waivedWithdrawalRight?: boolean;
}

const CHECKOUT_RATE_LIMIT = 15;
const CHECKOUT_WINDOW_MS = 5 * 60_000;

/**
 * POST /api/stripe/checkout
 * Exclusivement réservé à l'achat par le Parent d'un Pass Premium pour sa liste :
 * - `radar_pack` (4,90 € TTC)
 * - `event_pack` (7,90 € TTC)
 * - `full_pack`  (9,90 € TTC)
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(
      `stripe-checkout:${getClientIp(request)}`,
      CHECKOUT_RATE_LIMIT,
      CHECKOUT_WINDOW_MS
    );
    if (!rate.allowed) {
      return Response.json(
        {
          ok: false,
          error: "Trop de requêtes. Veuillez patienter quelques instants.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const auth = await requireAuthenticatedParent(request);
    if (!auth.ok) return auth.response;

    const body = await readJsonUtf8<PremiumCheckoutBody>(request);
    const listId = (body.listId ?? "").trim();
    const rawTier = (body.tier ?? "").trim();

    if (!isUuid(listId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiant de liste invalide." },
        400
      );
    }

    if (!isPaidPremiumTier(rawTier)) {
      return jsonUtf8(
        {
          ok: false,
          error:
            "Formule Pass invalide (radar_pack, event_pack ou full_pack attendu).",
        },
        400
      );
    }
    const tier = rawTier;

    if (body.waivedWithdrawalRight === false) {
      return jsonUtf8(
        {
          ok: false,
          code: "WITHDRAWAL_WAIVER_REQUIRED",
          error:
            "Vous devez accepter l'activation immédiate et le renoncement au droit de rétractation (Art. L221-28 13°) avant de régler le Pass.",
        },
        400
      );
    }

    const stripe = getStripeClient();
    if (!stripe) {
      return jsonUtf8(
        {
          ok: false,
          code: "STRIPE_NOT_CONFIGURED",
          error:
            "Stripe Checkout n'est pas encore configuré (ajoutez STRIPE_SECRET_KEY dans .env.local).",
        },
        503
      );
    }

    const { data: listRow, error: listErr } = await auth.supabaseAdmin
      .from("lists")
      .select("id, parent_id, title, is_premium, premium_tier")
      .eq("id", listId)
      .eq("parent_id", auth.userId)
      .maybeSingle();

    if (listErr || !listRow) {
      return jsonUtf8(
        { ok: false, error: "Liste introuvable ou accès refusé." },
        404
      );
    }

    const currentTier = normalizePremiumTier(
      listRow.premium_tier,
      Boolean(listRow.is_premium)
    );
    const targetAfterUpgrade = resolveUpgradedTier(currentTier, tier);

    if (currentTier === "full_pack" || currentTier === tier || targetAfterUpgrade === currentTier) {
      return jsonUtf8(
        {
          ok: false,
          code: "ALREADY_PREMIUM",
          error: "Cette formule est déjà active sur votre liste.",
        },
        409
      );
    }

    const passDef = PREMIUM_PASSES[tier];
    const unitAmount = PREMIUM_PASS_PRICES_CENTS[tier];
    const listTitle =
      sanitizePromptText(listRow.title, 120) || "Liste CadeauBot";
    const origin = resolvePublicOrigin(request);

    const metadata: Record<string, string> = {
      type: "list_premium_pass",
      list_id: String(listRow.id),
      parent_id: auth.userId,
      tier,
      waived_withdrawal_right: "true",
    };

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      client_reference_id: String(listRow.id),
      ...(auth.userEmail ? { customer_email: auth.userEmail } : {}),
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "eur",
            unit_amount: unitAmount,
            product_data: {
              name: `${passDef.name} — CadeauBot`,
              description: `Liste « ${listTitle} » : ${passDef.description}`.slice(
                0,
                220
              ),
            },
          },
        },
      ],
      metadata,
      payment_intent_data: {
        description: `CadeauBot ${passDef.name} | ${listTitle}`.slice(0, 300),
        metadata,
      },
      success_url: `${origin}/dashboard/liste/${encodeURIComponent(
        String(listRow.id)
      )}?upgrade=success&tier=${encodeURIComponent(
        tier
      )}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/dashboard/liste/${encodeURIComponent(
        String(listRow.id)
      )}?upgrade=cancelled`,
    });

    if (!session.url) {
      return jsonUtf8(
        { ok: false, error: "URL de paiement Stripe indisponible." },
        502
      );
    }

    return jsonUtf8({
      ok: true,
      tier,
      sessionId: session.id,
      checkoutUrl: session.url,
    });
  } catch {
    return jsonUtf8(
      { ok: false, error: "Impossible d'initialiser le paiement Stripe." },
      400
    );
  }
}
