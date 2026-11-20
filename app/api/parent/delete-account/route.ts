import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import { checkRateLimit, getClientIp } from "@/lib/security";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface DeleteAccountBody {
  confirmEmail?: string;
}

const DELETE_ACCOUNT_LIMIT = 5;
const DELETE_ACCOUNT_WINDOW_MS = 15 * 60_000;

/**
 * Supprime définitivement le compte parent (RGPD) après vérification qu'aucune
 * cagnotte non soldée, bonus inutilisé ni commande en cours ne subsiste.
 * Les écritures du Grand Livre (`ledger_entries`) sont conservées anonymisées.
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(
      `parent-delete-account:${getClientIp(request)}`,
      DELETE_ACCOUNT_LIMIT,
      DELETE_ACCOUNT_WINDOW_MS
    );
    if (!rate.allowed) {
      return Response.json(
        {
          ok: false,
          error: "Trop de tentatives. Veuillez patienter avant de réessayer.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const auth = await requireAuthenticatedParent(request);
    if (!auth.ok) return auth.response;

    const body = await readJsonUtf8<DeleteAccountBody>(request);
    const providedEmail = body.confirmEmail?.trim().toLowerCase() ?? "";

    let accountEmail = auth.userEmail?.trim().toLowerCase() ?? "";
    if (!accountEmail) {
      const { data: userLookup } =
        await auth.supabaseAdmin.auth.admin.getUserById(auth.userId);
      accountEmail = userLookup.user?.email?.trim().toLowerCase() ?? "";
    }

    if (!accountEmail || providedEmail !== accountEmail) {
      return jsonUtf8(
        {
          ok: false,
          error:
            "L'adresse email de confirmation ne correspond pas à celle de votre compte.",
        },
        400
      );
    }

    const { data: lists, error: listsErr } = await auth.supabaseAdmin
      .from("lists")
      .select("id, title, bonus_savings_cents")
      .eq("parent_id", auth.userId);

    if (listsErr) {
      return jsonUtf8(
        {
          ok: false,
          error: "Impossible de vérifier vos listes avant suppression.",
        },
        500
      );
    }

    const ownedLists = lists ?? [];
    const listIds = ownedLists.map((l) => l.id as string);
    const blockers: string[] = [];

    if (listIds.length > 0) {
      const [{ data: gifts, error: giftsErr }, { data: orders, error: ordersErr }] =
        await Promise.all([
          auth.supabaseAdmin
            .from("gifts")
            .select("id, title, status, funded_cents")
            .in("list_id", listIds),
          auth.supabaseAdmin
            .from("concierge_orders")
            .select("id, workflow_status")
            .in("list_id", listIds),
        ]);

      if (giftsErr || ordersErr) {
        return jsonUtf8(
          {
            ok: false,
            error: "Impossible de vérifier l'état de vos commandes et cagnottes.",
          },
          500
        );
      }

      const pendingApprovals = (orders ?? []).filter(
        (o) => o.workflow_status === "parent_approved"
      );
      if (pendingApprovals.length > 0) {
        blockers.push(
          `${pendingApprovals.length} commande(s) validée(s) sont encore en cours de traitement par la conciergerie.`
        );
      }

      const unsettledGifts = (gifts ?? []).filter(
        (g) => g.status !== "purchased" && Number(g.funded_cents ?? 0) > 0
      );
      if (unsettledGifts.length > 0) {
        const unsettledCents = unsettledGifts.reduce(
          (sum, g) => sum + Number(g.funded_cents ?? 0),
          0
        );
        const formattedEuros = (unsettledCents / 100).toLocaleString("fr-FR", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
        blockers.push(
          `${unsettledGifts.length} cadeau(x) comportent encore ${formattedEuros} € de fonds collectés non finalisés. Finalisez-les, convertissez-les ou demandez un remboursement avant de supprimer votre compte.`
        );
      }

      const totalBonusCents = ownedLists.reduce(
        (sum, l) => sum + Math.max(0, Number(l.bonus_savings_cents ?? 0)),
        0
      );
      if (totalBonusCents > 0) {
        const formattedBonus = (totalBonusCents / 100).toLocaleString("fr-FR", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
        blockers.push(
          `Il reste ${formattedBonus} € de bonus d'économies non utilisé sur vos listes.`
        );
      }
    }

    if (blockers.length > 0) {
      return jsonUtf8(
        {
          ok: false,
          error: blockers[0],
          blockers,
        },
        409
      );
    }

    // Anonymiser les traces d'e-mails contenant la PII parent avant la suppression
    const anonymizedPayload = {
      recipient_email: "compte-supprime@anonymise.local",
      body_html: null,
      body_text: null,
      metadata: {},
    };

    if (listIds.length > 0) {
      await auth.supabaseAdmin
        .from("notification_events")
        .update(anonymizedPayload)
        .in("list_id", listIds);
    }

    if (accountEmail) {
      await auth.supabaseAdmin
        .from("notification_events")
        .update(anonymizedPayload)
        .eq("recipient_role", "parent")
        .ilike("recipient_email", accountEmail);
    }

    const { error: deleteErr } = await auth.supabaseAdmin.auth.admin.deleteUser(
      auth.userId
    );

    if (deleteErr) {
      return jsonUtf8(
        {
          ok: false,
          error:
            deleteErr.message ||
            "Impossible de supprimer votre compte pour le moment.",
        },
        500
      );
    }

    return jsonUtf8({ ok: true }, 200);
  } catch {
    return jsonUtf8(
      { ok: false, error: "Erreur lors de la suppression du compte." },
      500
    );
  }
}
