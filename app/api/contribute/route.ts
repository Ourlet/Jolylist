import { getStripeClient, getSupabaseAdminClient } from "@/lib/stripe";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface ContributeBody {
  listSlug?: string;
  giftId?: string | null;
  guestName?: string;
  guestMessage?: string;
  amountEuros?: number;
  tipEuros?: number;
}

/**
 * Route héritée de participation directe : désactivée dès que Stripe Checkout est en place
 * ou hors activation explicite en développement local.
 */
export async function POST(request: Request) {
  const allowSimulatedDev =
    process.env.NODE_ENV !== "production" &&
    !getStripeClient() &&
    process.env.ENABLE_SIMULATED_CONTRIBUTIONS === "true";

  if (!allowSimulatedDev) {
    return jsonUtf8(
      {
        ok: false,
        error:
          "Les participations directes sont désactivées : utilisez Stripe Checkout (/api/stripe/checkout).",
      },
      410
    );
  }

  try {
    const body = await readJsonUtf8<ContributeBody>(request);
    const listSlug = body.listSlug?.trim() ?? "";
    const amountEuros = Number(body.amountEuros ?? 0);
    const tipEuros = Number(body.tipEuros ?? 0);

    if (!listSlug) {
      return jsonUtf8({ ok: false, error: "Identifiant de liste manquant." }, 400);
    }
    if (!Number.isFinite(amountEuros) || amountEuros < 1 || amountEuros > 5000) {
      return jsonUtf8(
        { ok: false, error: "Montant invalide (entre 1 € et 5 000 €)." },
        400
      );
    }
    if (!Number.isFinite(tipEuros) || tipEuros < 0 || tipEuros > 500) {
      return jsonUtf8({ ok: false, error: "Pourboire invalide." }, 400);
    }

    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return jsonUtf8(
        {
          ok: false,
          error: "SUPABASE_SERVICE_ROLE_KEY requis pour la simulation serveur.",
        },
        503
      );
    }

    const { data, error } = await supabaseAdmin.rpc("submit_guest_contribution", {
      p_list_slug: listSlug,
      p_target_gift_id: body.giftId || null,
      p_guest_name: body.guestName?.trim() || "Un proche attentionné",
      p_guest_message: body.guestMessage?.trim() || "",
      p_amount_cents: Math.round(amountEuros * 100),
      p_tip_cents: Math.round(tipEuros * 100),
    });

    if (error) {
      return jsonUtf8({ ok: false, error: error.message }, 400);
    }

    return jsonUtf8(data, 200);
  } catch {
    return jsonUtf8(
      { ok: false, error: "Impossible d'enregistrer la participation." },
      400
    );
  }
}
