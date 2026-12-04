import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import { checkRateLimit, getClientIp } from "@/lib/security";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface DeleteAccountBody {
  confirmEmail?: string;
}

const DELETE_ACCOUNT_LIMIT = 5;
const DELETE_ACCOUNT_WINDOW_MS = 15 * 60_000;

/**
 * Supprime définitivement le compte parent (RGPD), immédiatement et sans blocage.
 * CadeauBot ne détient aucun fonds tiers : aucun refus HTTP 409 lié à des cagnottes,
 * bonus ou commandes n'est appliqué. Les cascades SQL suppriment profil, listes,
 * cadeaux, `gift_reservations`, `gift_participations` et `event_rsvps` ; les traces
 * comptables/analytiques (`digital_sales`, `outbound_clicks`, ancien `ledger_entries`)
 * sont conservées avec leurs clés étrangères passées à NULL (`ON DELETE SET NULL`).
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
            "L'adresse e-mail de confirmation ne correspond pas à celle de ton compte.",
        },
        400
      );
    }

    // V2 : plus de fonds tiers, de bonus ni de commandes conciergerie -> aucun blocage.
    // Seules les listes du parent sont lues pour anonymiser les traces e-mail.
    const { data: lists, error: listsErr } = await auth.supabaseAdmin
      .from("lists")
      .select("id")
      .eq("parent_id", auth.userId);

    if (listsErr) {
      return jsonUtf8(
        {
          ok: false,
          error: "Impossible de vérifier tes listes avant suppression.",
        },
        500
      );
    }

    const listIds = (lists ?? []).map((l) => l.id as string);

    // Pré-collecter les identifiants `notification_events` à anonymiser avant suppression
    // (car `auth.admin.deleteUser` déclenche `ON DELETE SET NULL` sur `list_id`).
    const notificationIdsToAnonymize = new Set<string>();

    if (listIds.length > 0) {
      const { data: listNotifs } = await auth.supabaseAdmin
        .from("notification_events")
        .select("id")
        .in("list_id", listIds);
      for (const row of listNotifs ?? []) {
        if (typeof row.id === "string") notificationIdsToAnonymize.add(row.id);
      }
    }

    if (accountEmail) {
      const escapedEmail = accountEmail.replace(/[\\%_]/g, "\\$&");
      const { data: emailNotifs } = await auth.supabaseAdmin
        .from("notification_events")
        .select("id")
        .eq("recipient_role", "parent")
        .ilike("recipient_email", escapedEmail);
      for (const row of emailNotifs ?? []) {
        if (typeof row.id === "string") notificationIdsToAnonymize.add(row.id);
      }
    }

    const { error: deleteErr } = await auth.supabaseAdmin.auth.admin.deleteUser(
      auth.userId
    );

    if (deleteErr) {
      return jsonUtf8(
        {
          ok: false,
          error: "Impossible de supprimer ton compte pour le moment.",
        },
        500
      );
    }

    const anonymizedPayload = {
      recipient_email: "compte-supprime@anonymise.local",
      subject: "Notification anonymisée (compte supprimé)",
      body_html: null,
      body_text: null,
      metadata: {},
    };

    const idsArray = Array.from(notificationIdsToAnonymize);
    if (idsArray.length > 0) {
      await auth.supabaseAdmin
        .from("notification_events")
        .update(anonymizedPayload)
        .in("id", idsArray);
    }

    return jsonUtf8({ ok: true }, 200);
  } catch {
    return jsonUtf8(
      { ok: false, error: "Erreur lors de la suppression du compte." },
      500
    );
  }
}
