import { after } from "next/server";
import { notifyParentRsvpReceived } from "@/lib/notifications";
import { requireAuthenticatedParent } from "@/lib/parent-api-auth";
import { hasEventPackAccess } from "@/lib/payment-direct";
import {
  checkRateLimit,
  getClientIp,
  isUuid,
  sanitizePromptText,
} from "@/lib/security";
import { getSupabaseAdminClient } from "@/lib/stripe";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

export const maxDuration = 30;

const RSVP_POST_LIMIT = 20;
const RSVP_WINDOW_MS = 5 * 60_000;
const MAX_RSVPS_PER_LIST = 250;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

interface CreateRsvpBody {
  listSlug?: string;
  listId?: string;
  guestName?: string;
  guestEmail?: string;
  attending?: boolean;
  adultsCount?: number;
  childrenCount?: number;
  allergiesNotes?: string;
}

/**
 * POST /api/rsvp
 * Permet à un invité sans compte de confirmer sa présence et les allergies (Pack Fête).
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(
      `rsvp-post:${getClientIp(request)}`,
      RSVP_POST_LIMIT,
      RSVP_WINDOW_MS
    );
    if (!rate.allowed) {
      return Response.json(
        { ok: false, error: "Trop de tentatives. Patiente quelques instants avant de réessayer." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonUtf8<CreateRsvpBody>(request);
    const listSlug = (body.listSlug ?? "").trim().slice(0, 120);
    const listId = (body.listId ?? "").trim();
    const guestName = sanitizePromptText(body.guestName, 80);
    const rawEmail = body.guestEmail?.trim() ?? "";
    const allergiesNotes = sanitizePromptText(body.allergiesNotes, 500) || null;

    if (!isUuid(listId) && !listSlug) {
      return jsonUtf8(
        { ok: false, error: "Identifiant ou slug de liste requis." },
        400
      );
    }
    if (guestName.length < 1) {
      return jsonUtf8(
        { ok: false, error: "Indique ton prénom ou ton nom (80 caractères maximum)." },
        400
      );
    }
    if (typeof body.attending !== "boolean") {
      return jsonUtf8(
        { ok: false, error: "Indique si tu seras présent(e) ou non." },
        400
      );
    }

    let guestEmail: string | null = null;
    if (rawEmail) {
      if (rawEmail.length > 254 || !EMAIL_RE.test(rawEmail)) {
        return jsonUtf8(
          { ok: false, error: "Adresse e-mail invalide." },
          400
        );
      }
      guestEmail = rawEmail.toLowerCase();
    }

    const adultsRaw = Number(body.adultsCount ?? (body.attending ? 1 : 0));
    const childrenRaw = Number(body.childrenCount ?? (body.attending ? 1 : 0));
    const adultsCount = body.attending
      ? Math.max(0, Math.min(20, Number.isFinite(adultsRaw) ? Math.round(adultsRaw) : 1))
      : 0;
    const childrenCount = body.attending
      ? Math.max(0, Math.min(20, Number.isFinite(childrenRaw) ? Math.round(childrenRaw) : 0))
      : 0;

    if (body.attending && adultsCount + childrenCount < 1) {
      return jsonUtf8(
        { ok: false, error: "Indique au moins 1 participant si tu viens." },
        400
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return jsonUtf8(
        { ok: false, error: "Service momentanément indisponible. Réessaie dans quelques instants." },
        503
      );
    }

    let query = supabaseAdmin
      .from("lists")
      .select("id, slug, parent_id, title, status, is_premium, premium_tier, rsvp_enabled");
    query = isUuid(listId) ? query.eq("id", listId) : query.eq("slug", listSlug);

    const { data: listRow, error: listErr } = await query.maybeSingle();

    if (listErr || !listRow) {
      return jsonUtf8({ ok: false, error: "Liste introuvable." }, 404);
    }
    if (listRow.status !== "active") {
      return jsonUtf8(
        { ok: false, error: "Cette liste n'est pas active." },
        403
      );
    }
    if (!hasEventPackAccess(listRow.premium_tier, Boolean(listRow.is_premium))) {
      return jsonUtf8(
        {
          ok: false,
          code: "PREMIUM_EVENT_PACK_REQUIRED",
          error: "Le module RSVP & allergies est réservé au Pack Fête.",
        },
        402
      );
    }
    if (listRow.rsvp_enabled !== true) {
      return jsonUtf8(
        {
          ok: false,
          code: "RSVP_DISABLED",
          error: "La confirmation de présence n'est pas activée sur cette liste.",
        },
        403
      );
    }

    const { count: existingRsvpCount } = await supabaseAdmin
      .from("event_rsvps")
      .select("id", { count: "exact", head: true })
      .eq("list_id", listRow.id);

    if ((existingRsvpCount ?? 0) >= MAX_RSVPS_PER_LIST) {
      return jsonUtf8(
        {
          ok: false,
          error: "Le nombre maximal de réponses pour cette fête a été atteint.",
        },
        429
      );
    }

    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from("event_rsvps")
      .insert({
        list_id: listRow.id,
        guest_name: guestName,
        guest_email: guestEmail,
        attending: body.attending,
        adults_count: adultsCount,
        children_count: childrenCount,
        allergies_notes: allergiesNotes,
      })
      .select("id")
      .single();

    if (insertErr || !inserted) {
      return jsonUtf8(
        {
          ok: false,
          error: "Impossible d'enregistrer ta réponse pour le moment.",
        },
        500
      );
    }

    const rsvpId = String(inserted.id);
    const parentId = (listRow.parent_id as string | null) ?? null;
    const listTitle =
      sanitizePromptText(listRow.title, 120) || "Liste Jolylist";

    if (parentId) {
      after(async () => {
        await notifyParentRsvpReceived(supabaseAdmin, {
          listId: String(listRow.id),
          listTitle,
          parentId,
          rsvpId,
          guestName,
          guestEmail,
          attending: Boolean(body.attending),
          adultsCount,
          childrenCount,
          allergiesNotes,
        });
      });
    }

    return jsonUtf8(
      {
        ok: true,
        rsvpId,
        attending: body.attending,
        adultsCount,
        childrenCount,
      },
      201
    );
  } catch {
    return jsonUtf8(
      { ok: false, error: "Impossible d'enregistrer ta réponse pour le moment." },
      400
    );
  }
}

/**
 * GET /api/rsvp?listId=...
 * Renvoie au Parent propriétaire la liste complète des RSVP et le bilan agrégé.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuthenticatedParent(request);
    if (!auth.ok) return auth.response;

    const { searchParams } = new URL(request.url);
    const listId = searchParams.get("listId")?.trim() ?? "";

    if (!isUuid(listId)) {
      return jsonUtf8(
        { ok: false, error: "Identifiant de liste invalide." },
        400
      );
    }

    const { data: listRow, error: listErr } = await auth.supabaseAdmin
      .from("lists")
      .select("id, parent_id")
      .eq("id", listId)
      .maybeSingle();

    if (listErr || !listRow || listRow.parent_id !== auth.userId) {
      return jsonUtf8(
        { ok: false, error: "Accès refusé à cette liste." },
        403
      );
    }

    const { data: rows, error: rsvpErr } = await auth.supabaseAdmin
      .from("event_rsvps")
      .select(
        "id, guest_name, guest_email, attending, adults_count, children_count, allergies_notes, created_at"
      )
      .eq("list_id", listId)
      .order("created_at", { ascending: false });

    if (rsvpErr) {
      return jsonUtf8(
        { ok: false, error: "Impossible de charger les réponses RSVP." },
        500
      );
    }

    const rsvps = rows ?? [];
    let attendingCount = 0;
    let declinedCount = 0;
    let totalAdults = 0;
    let totalChildren = 0;
    const allergies: Array<{ guestName: string; note: string }> = [];

    for (const row of rsvps) {
      if (row.attending) {
        attendingCount += 1;
        totalAdults += Number(row.adults_count ?? 0);
        totalChildren += Number(row.children_count ?? 0);
      } else {
        declinedCount += 1;
      }
      if (typeof row.allergies_notes === "string" && row.allergies_notes.trim()) {
        allergies.push({
          guestName: String(row.guest_name),
          note: row.allergies_notes.trim(),
        });
      }
    }

    return jsonUtf8({
      ok: true,
      listId,
      rsvps,
      summary: {
        totalResponses: rsvps.length,
        attendingCount,
        declinedCount,
        totalAdults,
        totalChildren,
        allergies,
      },
    });
  } catch {
    return jsonUtf8(
      { ok: false, error: "Impossible de lire les réponses RSVP." },
      400
    );
  }
}
