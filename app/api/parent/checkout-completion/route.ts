import { createClient } from "@supabase/supabase-js";
import { calculateConciergeFeeCents } from "@/lib/pricing";
import {
  checkRateLimit,
  getClientIp,
  isSafeHttpsProductUrl,
  isUuid,
  sanitizePromptText,
} from "@/lib/security";
import {
  getStripeClient,
  getSupabaseAdminClient,
  resolvePublicOrigin,
} from "@/lib/stripe";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface ParentCheckoutBody {
  scope?: "gift" | "list" | "offer_surcharge";
  listId?: string;
  giftId?: string | null;
  merchant?: string;
  priceEuros?: number;
  productUrl?: string | null;
}

const PARENT_CHECKOUT_RATE_LIMIT = 20;
const PARENT_CHECKOUT_WINDOW_MS = 5 * 60_000;

/**
 * Crée une session Stripe Checkout authentifiée pour la complétion parent
 * (un cadeau, toute la liste, ou le surcoût d'une offre marchande choisie)
 * avec application serveur autoritaire des frais de conciergerie Lot 1 (5 % + 0,50 €, plafonnés à 9,00 €).
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(
      `parent-checkout:${getClientIp(request)}`,
      PARENT_CHECKOUT_RATE_LIMIT,
      PARENT_CHECKOUT_WINDOW_MS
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

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    const supabaseAdmin = getSupabaseAdminClient();

    if (
      !supabaseUrl ||
      !supabaseAnonKey ||
      !supabaseAdmin ||
      supabaseUrl.includes("votre-projet") ||
      supabaseAnonKey.includes("votre-cle")
    ) {
      return jsonUtf8(
        { ok: false, error: "Configuration Supabase Admin requise." },
        503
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

    const body = await readJsonUtf8<ParentCheckoutBody>(request);
    const scope = body.scope;
    const listId = body.listId?.trim() ?? "";
    const giftId = body.giftId?.trim() || null;

    if (scope !== "gift" && scope !== "list" && scope !== "offer_surcharge") {
      return jsonUtf8(
        {
          ok: false,
          error:
            "Portée de complétion invalide ('gift', 'list' ou 'offer_surcharge').",
        },
        400
      );
    }

    if (!isUuid(listId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiant de liste invalide." },
        400
      );
    }

    if (
      (scope === "gift" || scope === "offer_surcharge") &&
      (!giftId || !isUuid(giftId))
    ) {
      return jsonUtf8(
        { ok: false, error: "Identifiant de cadeau invalide." },
        400
      );
    }

    const [
      { data: listRow, error: listErr },
      { data: profileRow },
      { data: giftRows, error: giftErr },
    ] = await Promise.all([
      supabaseAdmin
        .from("lists")
        .select("id, parent_id, slug, title, status")
        .eq("id", listId)
        .maybeSingle(),
      supabaseAdmin
        .from("profiles")
        .select("email, full_name")
        .eq("id", userRes.user.id)
        .maybeSingle(),
      supabaseAdmin
        .from("gifts")
        .select("id, title, merchant, price_cents, funded_cents, status")
        .eq("list_id", listId)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);

    if (listErr || !listRow || listRow.parent_id !== userRes.user.id) {
      return jsonUtf8(
        { ok: false, error: "Liste introuvable ou accès refusé." },
        403
      );
    }

    if (listRow.status !== "active") {
      return jsonUtf8(
        {
          ok: false,
          error: "Cette liste doit être active pour enregistrer un paiement.",
        },
        400
      );
    }

    if (giftErr || !Array.isArray(giftRows) || giftRows.length === 0) {
      return jsonUtf8(
        { ok: false, error: "Aucun cadeau disponible dans cette liste." },
        404
      );
    }

    let targetGift: (typeof giftRows)[number] | undefined;
    let rawRemainingCents = 0;
    let unfundedCount = 0;
    let surchargeMerchant = "";
    let surchargeApprovedPriceCents = 0;
    let surchargeApprovedUrl: string | null = null;

    if (scope === "gift") {
      targetGift = giftRows.find((g) => g.id === giftId);
      if (!targetGift) {
        return jsonUtf8(
          { ok: false, error: "Cadeau introuvable dans cette liste." },
          404
        );
      }

      const priceCents = Number(targetGift.price_cents ?? 0);
      const fundedCents = Number(targetGift.funded_cents ?? 0);
      if (targetGift.status === "purchased" || fundedCents >= priceCents) {
        return jsonUtf8(
          {
            ok: false,
            error: "Ce cadeau est déjà financé à 100 % ou déjà commandé.",
          },
          400
        );
      }
      rawRemainingCents = Math.max(0, priceCents - fundedCents);
      unfundedCount = 1;
    } else if (scope === "offer_surcharge") {
      targetGift = giftRows.find((g) => g.id === giftId);
      if (!targetGift) {
        return jsonUtf8(
          { ok: false, error: "Cadeau introuvable dans cette liste." },
          404
        );
      }
      if (targetGift.status === "purchased") {
        return jsonUtf8(
          { ok: false, error: "Ce cadeau a déjà été commandé." },
          400
        );
      }

      surchargeMerchant = sanitizePromptText(body.merchant, 80);
      const requestedPriceEuros = Number(body.priceEuros ?? 0);
      surchargeApprovedUrl = isSafeHttpsProductUrl(body.productUrl) ?? null;

      if (
        !surchargeMerchant ||
        !Number.isFinite(requestedPriceEuros) ||
        requestedPriceEuros <= 0 ||
        requestedPriceEuros > 10000
      ) {
        return jsonUtf8(
          { ok: false, error: "Offre marchande ou prix invalide." },
          400
        );
      }

      surchargeApprovedPriceCents = Math.round(requestedPriceEuros * 100);
      const fundedCents = Number(targetGift.funded_cents ?? 0);
      rawRemainingCents = surchargeApprovedPriceCents - fundedCents;
      if (rawRemainingCents <= 0) {
        return jsonUtf8(
          { ok: false, error: "Aucun surcoût à régler pour cette offre." },
          400
        );
      }
      unfundedCount = 1;
    } else {
      const unfundedGifts = giftRows.filter(
        (g) =>
          g.status !== "purchased" &&
          Number(g.funded_cents ?? 0) < Number(g.price_cents ?? 0)
      );
      if (unfundedGifts.length === 0) {
        return jsonUtf8(
          {
            ok: false,
            error: "Tous les cadeaux de cette liste sont déjà financés à 100 %.",
          },
          400
        );
      }
      targetGift = unfundedGifts[0];
      rawRemainingCents = unfundedGifts.reduce(
        (sum, g) =>
          sum +
          Math.max(0, Number(g.price_cents ?? 0) - Number(g.funded_cents ?? 0)),
        0
      );
      unfundedCount = unfundedGifts.length;
    }

    if (!targetGift || rawRemainingCents <= 0) {
      return jsonUtf8(
        { ok: false, error: "Aucun solde restant à compléter." },
        400
      );
    }

    // Respecte le minimum de 1,00 € requis par Stripe Checkout et record_stripe_contribution
    const amountCents = Math.max(100, rawRemainingCents);
    if (amountCents > 500000) {
      return jsonUtf8(
        {
          ok: false,
          error:
            "Le solde restant dépasse le plafond de 5 000 € par transaction Stripe. Complétez cadeau par cadeau.",
        },
        400
      );
    }

    // Calcul autoritaire côté serveur : 5 % + 0,50 €, plafonné à 9,00 €
    const conciergeFeeCents = calculateConciergeFeeCents(amountCents);

    const listTitle =
      sanitizePromptText(listRow.title, 120) || "Liste CadeauBot";
    const giftTitle = sanitizePromptText(targetGift.title, 140) || "Cadeau";
    const merchantName =
      sanitizePromptText(targetGift.merchant, 80) || "Boutique partenaire";
    const parentEmail = sanitizePromptText(
      profileRow?.email ?? userRes.user.email,
      120
    );
    const parentName = sanitizePromptText(profileRow?.full_name, 50);

    const guestName =
      sanitizePromptText(
        parentName ? `Complément Parent (${parentName})` : "Complément Parent",
        80
      ) || "Complément Parent";
    const guestMessage = sanitizePromptText(
      scope === "list"
        ? "Solde de la liste complété par le parent via Stripe."
        : scope === "offer_surcharge"
          ? `Surcoût marchand (${surchargeMerchant}) complété pour « ${giftTitle} ».`
          : `Complément parent pour « ${giftTitle} » via Stripe.`,
      300
    );

    const lineItems: {
      quantity: number;
      price_data: {
        currency: string;
        unit_amount: number;
        product_data: { name: string; description: string };
      };
    }[] = [
      scope === "list"
        ? {
            quantity: 1,
            price_data: {
              currency: "eur",
              unit_amount: amountCents,
              product_data: {
                name: `Complément parent (${unfundedCount} cadeaux) — ${listTitle}`.slice(
                  0,
                  120
                ),
                description: "Solde restant de la liste CadeauBot",
              },
            },
          }
        : scope === "offer_surcharge"
          ? {
              quantity: 1,
              price_data: {
                currency: "eur",
                unit_amount: amountCents,
                product_data: {
                  name: `Surcoût marchand (${surchargeMerchant}) — ${giftTitle}`.slice(
                    0,
                    120
                  ),
                  description: `Ajustement prix offre validée (${(
                    surchargeApprovedPriceCents / 100
                  ).toFixed(2)} €)`,
                },
              },
            }
          : {
              quantity: 1,
              price_data: {
                currency: "eur",
                unit_amount: amountCents,
                product_data: {
                  name: `Complément parent — ${giftTitle}`.slice(0, 120),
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
      ...(parentEmail ? { parent_email: parentEmail } : {}),
      list_id: String(listRow.id),
      list_slug: String(listRow.slug).slice(0, 100),
      list_title: listTitle.slice(0, 120),
      gift_id: String(targetGift.id),
      gift_title: giftTitle.slice(0, 140),
      guest_name: guestName,
      amount_cents: String(amountCents),
      concierge_fee_cents: String(conciergeFeeCents),
      tip_cents: String(conciergeFeeCents),
      source: "cadeaubot_parent_completion",
      completion_scope: scope,
      ...(scope === "offer_surcharge"
        ? {
            approved_merchant: surchargeMerchant,
            approved_price_cents: String(surchargeApprovedPriceCents),
            ...(surchargeApprovedUrl
              ? { approved_url: surchargeApprovedUrl.slice(0, 480) }
              : {}),
          }
        : {}),
    };

    const paymentDescription =
      `CadeauBot | Complément Parent | ${listTitle} | ${
        scope === "list"
          ? "Liste complète"
          : scope === "offer_surcharge"
            ? `Surcoût ${surchargeMerchant} — ${giftTitle}`
            : giftTitle
      } (Cagnotte ${(amountCents / 100).toFixed(2)} € + Conciergerie ${(
        conciergeFeeCents / 100
      ).toFixed(2)} €)`.slice(0, 350);

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      client_reference_id: String(listRow.id),
      ...(parentEmail && parentEmail.includes("@")
        ? { customer_email: parentEmail }
        : {}),
      line_items: lineItems,
      metadata: {
        ...sharedMetadata,
        guest_message: guestMessage,
      },
      payment_intent_data: {
        description: paymentDescription,
        transfer_group: `list_${listRow.id}`,
        metadata: sharedMetadata,
      },
      success_url:
        scope === "offer_surcharge"
          ? `${origin}/dashboard?checkout=success&scope=offer_surcharge&list=${encodedSlug}&gift=${encodeURIComponent(String(targetGift.id))}&session_id={CHECKOUT_SESSION_ID}`
          : `${origin}/dashboard?checkout=success&scope=${scope}&list=${encodedSlug}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/dashboard?checkout=cancelled&list=${encodedSlug}`,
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
      amountCents,
      conciergeFeeCents,
      totalCents: amountCents + conciergeFeeCents,
    });
  } catch {
    return jsonUtf8(
      { ok: false, error: "Impossible d'initialiser le paiement Stripe parent." },
      400
    );
  }
}
