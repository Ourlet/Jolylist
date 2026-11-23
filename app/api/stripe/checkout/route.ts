import { createClient } from "@supabase/supabase-js";
import {
  isValidCoverImageUrl,
  isValidListThemePreset,
} from "@/lib/list-themes";
import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import {
  isValidGuestTipCents,
  LIST_PASS_PRICE_CENTS,
} from "@/lib/pricing";
import {
  checkRateLimit,
  getClientIp,
  isUuid,
  sanitizePromptText,
} from "@/lib/security";
import {
  getStripeClient,
  getSupabaseAdminClient,
  resolvePublicOrigin,
} from "@/lib/stripe";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface CheckoutRequestBody {
  checkoutType?: "list_pass" | "guest_tip" | string;
  listId?: string;
  listSlug?: string;
  giftId?: string | null;
  amountCents?: number;
  amountEuros?: number;
  waivedWithdrawalRight?: boolean;
  customization?: {
    themePreset?: string;
    welcomeMessage?: string | null;
    coverImageUrl?: string | null;
  };
}

const CHECKOUT_RATE_LIMIT = 15;
const CHECKOUT_WINDOW_MS = 5 * 60_000;

/**
 * POST /api/stripe/checkout (V2)
 * Uniquement dédié aux services numériques propres CadeauBot :
 * 1. `list_pass` (6,90 € TTC paiement unique par liste, JWT Parent + renoncement rétractation)
 * 2. `guest_tip` (pourboire facultatif invité 1 € à 50 €)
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
        { ok: false, error: "Trop de requêtes. Veuillez patienter quelques instants." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonUtf8<CheckoutRequestBody>(request);
    const checkoutType = (body.checkoutType ?? "").trim();

    if (checkoutType !== "list_pass" && checkoutType !== "guest_tip") {
      return jsonUtf8(
        {
          ok: false,
          error:
            "Type de paiement invalide (list_pass ou guest_tip attendu).",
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

    const origin = resolvePublicOrigin(request);

    // ------------------------------------------------------------------------
    // Mode 1 : Pass Liste Magique (6,90 € TTC) — Parent authentifié requis
    // ------------------------------------------------------------------------
    if (checkoutType === "list_pass") {
      const auth = await requireAuthenticatedParent(request);
      if (!auth.ok) return auth.response;

      const listId = (body.listId ?? "").trim();
      if (!isUuid(listId)) {
        return jsonUtf8(
          { ok: false, error: "Identifiant de liste invalide." },
          400
        );
      }

      if (body.waivedWithdrawalRight !== true) {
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

      const { data: listRow, error: listErr } = await auth.supabaseAdmin
        .from("lists")
        .select("id, parent_id, title, slug, is_premium")
        .eq("id", listId)
        .eq("parent_id", auth.userId)
        .maybeSingle();

      if (listErr || !listRow) {
        return jsonUtf8(
          { ok: false, error: "Liste introuvable ou accès refusé." },
          404
        );
      }

      if (listRow.is_premium) {
        return jsonUtf8(
          {
            ok: false,
            code: "ALREADY_PREMIUM",
            error: "Le Pass Liste Magique est déjà actif sur cette liste.",
          },
          409
        );
      }

      const listTitle =
        sanitizePromptText(listRow.title, 120) || "Liste CadeauBot";
      const customTheme = isValidListThemePreset(body.customization?.themePreset)
        ? body.customization.themePreset
        : null;
      const customWelcome = sanitizePromptText(
        body.customization?.welcomeMessage,
        400
      );
      const rawCustomCover = body.customization?.coverImageUrl?.trim() ?? "";
      const customCover =
        rawCustomCover && isValidCoverImageUrl(rawCustomCover)
          ? rawCustomCover
          : null;

      const metadata: Record<string, string> = {
        checkoutType: "list_pass",
        listId: String(listRow.id),
        parentId: auth.userId,
        waivedWithdrawalRight: "true",
        source: "cadeaubot_v2",
        ...(customTheme && customTheme !== "classic"
          ? { themePreset: customTheme }
          : {}),
        ...(customWelcome ? { welcomeMessage: customWelcome } : {}),
        ...(customCover ? { coverImageUrl: customCover } : {}),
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
              unit_amount: LIST_PASS_PRICE_CENTS,
              product_data: {
                name: "Pass Liste Magique — CadeauBot",
                description:
                  `Liste « ${listTitle} » : IA illimitée, comparateur multi-marchands complet, veille prix 06h et cagnotte externe.`.slice(
                    0,
                    220
                  ),
              },
            },
          },
        ],
        metadata,
        payment_intent_data: {
          description: `CadeauBot Pass Liste Magique | ${listTitle}`.slice(
            0,
            300
          ),
          metadata,
        },
        success_url: `${origin}/dashboard?pass=success&list=${encodeURIComponent(
          String(listRow.id)
        )}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/dashboard?pass=cancelled&list=${encodeURIComponent(
          String(listRow.id)
        )}`,
      });

      if (!session.url) {
        return jsonUtf8(
          { ok: false, error: "URL de paiement Stripe indisponible." },
          502
        );
      }

      return jsonUtf8({
        ok: true,
        checkoutType: "list_pass",
        sessionId: session.id,
        checkoutUrl: session.url,
      });
    }

    // ------------------------------------------------------------------------
    // Mode 2 : Pourboire facultatif Invité (1 € à 50 €)
    // ------------------------------------------------------------------------
    const rawAmountCents =
      typeof body.amountCents === "number" && Number.isFinite(body.amountCents)
        ? Math.round(body.amountCents)
        : Math.round(Number(body.amountEuros ?? 0) * 100);

    if (!isValidGuestTipCents(rawAmountCents)) {
      return jsonUtf8(
        {
          ok: false,
          error: "Montant de soutien invalide (entre 1,00 € et 50,00 €).",
        },
        400
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    if (
      !supabaseUrl ||
      !supabaseAnonKey ||
      supabaseUrl.includes("votre-projet") ||
      supabaseAnonKey.includes("votre-cle")
    ) {
      return jsonUtf8(
        { ok: false, error: "Supabase n'est pas configuré." },
        503
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const supabase = supabaseAdmin ?? createClient(supabaseUrl, supabaseAnonKey);

    const listIdInput = (body.listId ?? "").trim();
    const listSlugInput = (body.listSlug ?? "").trim().slice(0, 100);

    if (!isUuid(listIdInput) && !listSlugInput) {
      return jsonUtf8(
        { ok: false, error: "Identifiant ou slug de liste requis." },
        400
      );
    }

    let listQuery = supabase
      .from("lists")
      .select("id, slug, title, status")
      .eq("status", "active");

    listQuery = isUuid(listIdInput)
      ? listQuery.eq("id", listIdInput)
      : listQuery.eq("slug", listSlugInput);

    const { data: listRow, error: listErr } = await listQuery.maybeSingle();

    if (listErr || !listRow) {
      return jsonUtf8(
        { ok: false, error: "Liste introuvable ou inactive." },
        404
      );
    }

    const giftIdInput = body.giftId?.trim() || "";
    let validGiftId: string | null = null;
    if (giftIdInput) {
      if (!isUuid(giftIdInput)) {
        return jsonUtf8(
          { ok: false, error: "Identifiant de cadeau invalide." },
          400
        );
      }
      const { data: giftRow } = await supabase
        .from("gifts")
        .select("id")
        .eq("id", giftIdInput)
        .eq("list_id", listRow.id)
        .maybeSingle();
      if (!giftRow) {
        return jsonUtf8(
          { ok: false, error: "Cadeau introuvable sur cette liste." },
          404
        );
      }
      validGiftId = String(giftRow.id);
    }

    const listTitle =
      sanitizePromptText(listRow.title, 120) || "Liste CadeauBot";
    const metadata: Record<string, string> = {
      checkoutType: "guest_tip",
      listId: String(listRow.id),
      ...(validGiftId ? { giftId: validGiftId } : {}),
      source: "cadeaubot_v2",
    };

    const encodedSlug = encodeURIComponent(String(listRow.slug));
    const giftParam = validGiftId
      ? `&gift=${encodeURIComponent(validGiftId)}`
      : "";

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      client_reference_id: String(listRow.id),
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "eur",
            unit_amount: rawAmountCents,
            product_data: {
              name: "Soutien CadeauBot",
              description:
                `Contribution facultative de soutien au comparateur CadeauBot (${listTitle})`.slice(
                  0,
                  200
                ),
            },
          },
        },
      ],
      metadata,
      payment_intent_data: {
        description: `Soutien CadeauBot | ${listTitle}`.slice(0, 300),
        metadata,
      },
      success_url: `${origin}/liste/${encodedSlug}?tip=success${giftParam}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/liste/${encodedSlug}?tip=cancelled${giftParam}`,
    });

    if (!session.url) {
      return jsonUtf8(
        { ok: false, error: "URL de paiement Stripe indisponible." },
        502
      );
    }

    return jsonUtf8({
      ok: true,
      checkoutType: "guest_tip",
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
