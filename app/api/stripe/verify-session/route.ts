import { after } from "next/server";
import type Stripe from "stripe";
import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import { checkRateLimit, getClientIp, isUuid } from "@/lib/security";
import { getStripeClient } from "@/lib/stripe";
import {
  fulfillPremiumPassSession,
  runPremiumPostActivationTasks,
} from "@/lib/stripe-premium-fulfillment";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

export const maxDuration = 60;

interface VerifySessionBody {
  listId?: string;
  sessionId?: string;
}

const VERIFY_RATE_LIMIT = 20;
const VERIFY_WINDOW_MS = 5 * 60_000;
const STRIPE_SESSION_ID_REGEX = /^cs_[a-zA-Z0-9_]{8,200}$/;

function isMatchingPaidPassSession(
  session: Stripe.Checkout.Session,
  listId: string,
  parentId: string
): boolean {
  const meta = session.metadata ?? {};
  return (
    meta.type === "list_premium_pass" &&
    meta.list_id === listId &&
    meta.parent_id === parentId
  );
}

/**
 * POST /api/stripe/verify-session
 * Vérifie directement auprès de l'API Stripe si un Pass Premium a été payé pour
 * la liste donnée (soit via `sessionId` au retour de Checkout, soit en retrouvant
 * la session payée la plus récente pour cette liste) et l'active immédiatement.
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(
      `stripe-verify-session:${getClientIp(request)}`,
      VERIFY_RATE_LIMIT,
      VERIFY_WINDOW_MS
    );
    if (!rate.allowed) {
      return Response.json(
        {
          ok: false,
          error: "Trop de tentatives. Patiente quelques instants avant de réessayer.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const auth = await requireAuthenticatedParent(request);
    if (!auth.ok) return auth.response;

    const body = await readJsonUtf8<VerifySessionBody>(request);
    const listId = (body.listId ?? "").trim();
    const rawSessionId = (body.sessionId ?? "").trim();

    if (!isUuid(listId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiant de liste invalide." },
        400
      );
    }

    if (rawSessionId && !STRIPE_SESSION_ID_REGEX.test(rawSessionId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiant de session Stripe invalide." },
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
            "La vérification du paiement est momentanément indisponible. Réessaie dans quelques instants.",
        },
        503
      );
    }

    const { data: ownedList, error: ownedErr } = await auth.supabaseAdmin
      .from("lists")
      .select("id")
      .eq("id", listId)
      .eq("parent_id", auth.userId)
      .maybeSingle();

    if (ownedErr || !ownedList) {
      return jsonUtf8(
        { ok: false, error: "Liste introuvable ou accès refusé." },
        404
      );
    }

    let targetSession: Stripe.Checkout.Session | null = null;
    let sawPendingSession = false;

    if (rawSessionId) {
      const retrieved = await stripe.checkout.sessions.retrieve(rawSessionId);
      if (!isMatchingPaidPassSession(retrieved, listId, auth.userId)) {
        return jsonUtf8(
          {
            ok: false,
            code: "SESSION_MISMATCH",
            error: "Cette session Stripe ne correspond pas à cette liste.",
          },
          403
        );
      }
      if (retrieved.payment_status === "paid") {
        targetSession = retrieved;
      } else {
        sawPendingSession = true;
      }
    } else {
      const { data: revokedSales } = await auth.supabaseAdmin
        .from("digital_sales")
        .select("stripe_session_id")
        .eq("list_id", listId)
        .in("status", ["refunded", "disputed"]);

      const revokedSessionIds = new Set(
        (revokedSales ?? [])
          .map((row) => row.stripe_session_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0)
      );

      const sessions = await stripe.checkout.sessions.list({ limit: 30 });
      for (const s of sessions.data) {
        if (revokedSessionIds.has(s.id)) continue;
        if (!isMatchingPaidPassSession(s, listId, auth.userId)) continue;
        if (s.payment_status === "paid") {
          targetSession = s;
          break;
        }
        sawPendingSession = true;
      }
    }

    if (!targetSession) {
      if (sawPendingSession) {
        return jsonUtf8(
          {
            ok: false,
            code: "PAYMENT_PENDING",
            error:
              "Ton paiement est en cours de confirmation. Réessaie dans quelques secondes.",
          },
          409
        );
      }
      return jsonUtf8(
        {
          ok: false,
          code: "NO_PAID_SESSION",
          error:
            "Aucun paiement Stripe confirmé n'a été trouvé pour cette liste.",
        },
        404
      );
    }

    const result = await fulfillPremiumPassSession({
      stripe,
      supabaseAdmin: auth.supabaseAdmin,
      session: targetSession,
    });

    if (!result.ok) {
      if ("skipped" in result && result.skipped === "refunded_or_disputed") {
        return jsonUtf8(
          {
            ok: false,
            code: "PAYMENT_REVOKED",
            error:
              "Ce paiement a été remboursé ou contesté et ne peut pas réactiver de Pass.",
          },
          403
        );
      }
      return jsonUtf8(
        {
          ok: false,
          error:
            "error" in result
              ? result.error
              : "Impossible de valider cette session Stripe.",
        },
        result.statusCode
      );
    }

    if (!result.duplicate) {
      const supabaseAdmin = auth.supabaseAdmin;
      after(async () => {
        await runPremiumPostActivationTasks(supabaseAdmin, {
          listId: result.listId,
          listTitle: result.listTitle,
          parentId: result.parentId,
          amountCents: result.amountCents,
          tier: result.tier,
          sessionId: targetSession.id,
        });
      });
    }

    return jsonUtf8({
      ok: true,
      activated: true,
      duplicate: result.duplicate,
      listId: result.listId,
      tier: result.tier,
    });
  } catch {
    return jsonUtf8(
      {
        ok: false,
        error: "Impossible de vérifier le paiement Stripe pour le moment.",
      },
      500
    );
  }
}
