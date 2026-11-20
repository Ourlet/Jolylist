import { requireAdminFromRequest } from "@/lib/admin-auth";
import { isUuid } from "@/lib/security";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

interface AcknowledgeBody {
  notificationId?: string;
  acknowledgeAll?: boolean;
}

/**
 * Marque une ou toutes les notifications e-mail comme lues dans `/admin`.
 */
export async function POST(request: Request) {
  const admin = await requireAdminFromRequest(request);
  if (!admin.ok) {
    return jsonUtf8(
      { ok: false, error: admin.error, ...(admin.code ? { code: admin.code } : {}) },
      admin.status
    );
  }

  try {
    const body = await readJsonUtf8<AcknowledgeBody>(request);
    const nowIso = new Date().toISOString();

    if (body.acknowledgeAll) {
      const { error } = await admin.supabaseAdmin
        .from("notification_events")
        .update({ acknowledged_at: nowIso })
        .is("acknowledged_at", null);

      if (error) {
        return jsonUtf8(
          { ok: false, error: error.message || "Impossible d'acquitter les notifications." },
          500
        );
      }

      return jsonUtf8({ ok: true, acknowledgedAll: true });
    }

    const notificationId = body.notificationId?.trim() ?? "";
    if (!isUuid(notificationId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiant de notification invalide." },
        400
      );
    }

    const { error } = await admin.supabaseAdmin
      .from("notification_events")
      .update({ acknowledged_at: nowIso })
      .eq("id", notificationId);

    if (error) {
      return jsonUtf8(
        { ok: false, error: error.message || "Impossible d'acquitter cette notification." },
        500
      );
    }

    return jsonUtf8({ ok: true, notificationId });
  } catch {
    return jsonUtf8(
      { ok: false, error: "Requête d'acquittement invalide." },
      400
    );
  }
}
