import { createClient } from "@supabase/supabase-js";
import { calculateConciergeFeeCents } from "@/lib/pricing";
import {
  checkRateLimit,
  getClientIp,
  sanitizePromptText,
} from "@/lib/security";
import {
  getStripeClient,
  getSupabaseAdminClient,
  resolvePublicOrigin,
} from "@/lib/stripe";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface CheckoutRequestBody {
  listSlug?: string;
  giftId?: string | null;
  guestName?: string;
  guestMessage?: string;
  amountEuros?: number;
}

const CHECKOUT_RATE_LIMIT = 20;
const CHECKOUT_WINDOW_MS = 5 * 60_000;

/**
 * Crée une session Stripe Checkout sécurisée pour une participation invité (cagnotte + frais de conciergerie).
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
    const listSlug = (body.listSlug ?? "").trim().slice(0, 100);
    const giftId = body.giftId?.trim() || null;
    const amountEuros = Number(body.amountEuros ?? 0);

    if (!listSlug) {
      return jsonUtf8({ ok: false, error: "Identifiant de liste manquant." }, 400);
    }
    if (!Number.isFinite(amountEuros) || amountEuros < 1 || amountEuros > 5000) {
      return jsonUtf8(
        { ok: false, error: "Montant invalide (entre 1 € et 5 000 €)." },
        400
      );
    }

    const amountCents = Math.round(amountEuros * 100);
    // Calcul autoritaire côté serveur : 5 % + 0,50 €, plafonné à 9,00 €
    const conciergeFeeCents = calculateConciergeFeeCents(amountCents);
    const guestName =
      sanitizePromptText(body.guestName, 80) || "Un proche attentionné";
    const guestMessage = sanitizePromptText(body.guestMessage, 300);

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

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (
      !supabaseUrl ||
      !supabaseAnonKey ||
      supabaseUrl.includes("votre-projet") ||
      supabaseAnonKey.includes("votre-cle")
    ) {
      return jsonUtf8({ ok: false, error: "Supabase n'est pas configuré." }, 503);
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const supabase = supabaseAdmin ?? createClient(supabaseUrl, supabaseAnonKey);

    const { data: listRow, error: listErr } = await supabase
      .from("lists")
      .select("id, parent_id, slug, title, status")
      .eq("slug", listSlug)
      .eq("status", "active")
      .maybeSingle();

    if (listErr || !listRow) {
      return jsonUtf8({ ok: false, error: "Liste introuvable ou inactive." }, 404);
    }

    let parentEmail = "";
    if (supabaseAdmin && listRow.parent_id) {
      const { data: profileRow } = await supabaseAdmin
        .from("profiles")
        .select("email, full_name")
        .eq("id", listRow.parent_id)
        .maybeSingle();
      parentEmail = sanitizePromptText(profileRow?.email, 120);
    }

    const { data: giftRows, error: giftErr } = await supabase
      .from("gifts")
      .select("id, list_id, title, merchant, price_cents, funded_cents")
      .eq("list_id", listRow.id)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });

    if (giftErr || !Array.isArray(giftRows) || giftRows.length === 0) {
      return jsonUtf8(
        { ok: false, error: "Aucun cadeau disponible dans cette liste." },
        404
      );
    }

    const targetGift =
      (giftId ? giftRows.find((g) => g.id === giftId) : undefined) ??
      giftRows[0];

    const listTitle = sanitizePromptText(listRow.title, 120) || "Liste CadeauBot";
    const giftTitle = sanitizePromptText(targetGift.title, 140) || "Cadeau";
    const merchantName =
      sanitizePromptText(targetGift.merchant, 80) || "CadeauBot";

    const lineItems: {
      quantity: number;
      price_data: {
        currency: string;
        unit_amount: number;
        product_data: { name: string; description: string };
      };
    }[] = [
      {
        quantity: 1,
        price_data: {
          currency: "eur",
          unit_amount: amountCents,
          product_data: {
            name: `Participation cadeau — ${giftTitle}`.slice(0, 120),
            description: `${listTitle} (${merchantName})`.slice(0, 200),
          },
        },
      },
    ];

    if (conciergeFeeCents > 0) {
      lineItems.push({
        quantity: 1,
        price_data: {
          currency: "eur",
          unit_amount: conciergeFeeCents,
          product_data: {
            name: "Frais de conciergerie CadeauBot",
            description:
              "Paiement sécurisé, recherche du meilleur prix et livraison gérée pour les parents",
          },
        },
      });
    }

    const origin = resolvePublicOrigin(request);
    const encodedSlug = encodeURIComponent(String(listRow.slug));
    const sharedMetadata: Record<string, string> = {
      parent_id: String(listRow.parent_id ?? "").slice(0, 64),
      ...(parentEmail ? { parent_email: parentEmail.slice(0, 120) } : {}),
      list_id: String(listRow.id),
      list_slug: String(listRow.slug).slice(0, 100),
      list_title: listTitle.slice(0, 120),
      gift_id: String(targetGift.id),
      gift_title: giftTitle.slice(0, 140),
      guest_name: guestName.slice(0, 80),
      amount_cents: String(amountCents),
      concierge_fee_cents: String(conciergeFeeCents),
      tip_cents: String(conciergeFeeCents),
      source: "cadeaubot_checkout",
    };

    const paymentDescription = `CadeauBot | ${listTitle} | ${giftTitle} (Cagnotte ${(
      amountCents / 100
    ).toFixed(2)} € + Conciergerie ${(conciergeFeeCents / 100).toFixed(
      2
    )} €)`.slice(0, 350);

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      client_reference_id: String(listRow.id),
      line_items: lineItems,
      metadata: {
        ...sharedMetadata,
        guest_message: guestMessage.slice(0, 300),
      },
      payment_intent_data: {
        description: paymentDescription,
        transfer_group: `list_${listRow.id}`,
        metadata: sharedMetadata,
      },
      success_url: `${origin}/liste/${encodedSlug}?checkout=success&gift=${encodeURIComponent(String(targetGift.id))}&amount=${encodeURIComponent(String(amountCents))}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/liste/${encodedSlug}?checkout=cancelled&gift=${encodeURIComponent(String(targetGift.id))}`,
    });

    if (!session.url) {
      return jsonUtf8(
        { ok: false, error: "URL de paiement Stripe indisponible." },
        502
      );
    }

    return jsonUtf8({
      ok: true,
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
