import { requireAdminFromRequest } from "@/lib/admin-auth";
import { retryNotificationEvent } from "@/lib/notifications";
import { isUuid } from "@/lib/security";
import { jsonNoStore, readJsonUtf8 } from "@/lib/utils";

interface RetryBody {
  notificationId?: string;
}

/**
 * Relance l'envoi d'une notification e-mail en échec ou ignorée depuis `/admin`.
 */
export async function POST(request: Request) {
  const admin = await requireAdminFromRequest(request);
  if (!admin.ok) {
    return jsonNoStore(
      { ok: false, error: admin.error, ...(admin.code ? { code: admin.code } : {}) },
      admin.status
    );
  }

  try {
    const body = await readJsonUtf8<RetryBody>(request);
    const notificationId = body.notificationId?.trim() ?? "";
    if (!isUuid(notificationId)) {
      return jsonNoStore(
        { ok: false, error: "Identifiant de notification invalide." },
        400
      );
    }

    const result = await retryNotificationEvent(
      admin.supabaseAdmin,
      notificationId
    );
    return jsonNoStore(result, result.ok ? 200 : 400);
  } catch {
    return jsonNoStore(
      { ok: false, error: "Requête de relance notification invalide." },
      400
    );
  }
}
