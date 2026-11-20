import { requireAdminFromRequest } from "@/lib/admin-auth";
import { jsonUtf8 } from "@/lib/utils";

const WORKFLOW_PRIORITY: Record<string, number> = {
  parent_approved: 0,
  proposal_ready: 1,
  ordered: 2,
  cancelled: 3,
};

/**
 * Agrège toutes les données du Back-Office `/admin` (file conciergerie + comptabilité Stripe).
 */
export async function GET(request: Request) {
  const admin = await requireAdminFromRequest(request);
  if (!admin.ok) {
    return jsonUtf8(
      { ok: false, error: admin.error, ...(admin.code ? { code: admin.code } : {}) },
      admin.status
    );
  }

  const { supabaseAdmin } = admin;
  const isLiveStripe =
    process.env.STRIPE_SECRET_KEY?.trim().startsWith("sk_live_") ?? false;
  const stripeDashboardBaseUrl = isLiveStripe
    ? "https://dashboard.stripe.com"
    : "https://dashboard.stripe.com/test";

  const [
    queueRes,
    summaryRes,
    reconciliationRes,
    ledgerRes,
    fundedGiftsRes,
    notificationsRes,
  ] = await Promise.all([
    supabaseAdmin
      .from("v_admin_concierge_queue")
      .select("*")
      .order("updated_at", { ascending: false }),
    supabaseAdmin.from("v_accounting_global_summary").select("*").maybeSingle(),
    supabaseAdmin
      .from("v_accounting_reconciliation")
      .select("*")
      .order("list_title", { ascending: true }),
    supabaseAdmin
      .from("v_accounting_ledger")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
    supabaseAdmin
      .from("gifts")
      .select(
        "id, list_id, title, merchant, price_cents, funded_cents, shipping_included_cents, external_url, image_url, status, updated_at, lists(id, slug, title, parent_id, shipping_address_json)"
      )
      .in("status", ["funded", "agent_checking"])
      .order("updated_at", { ascending: false }),
    supabaseAdmin
      .from("notification_events")
      .select(
        "id, created_at, event_type, recipient_role, recipient_email, subject, list_id, gift_id, provider, status, error_message, acknowledged_at, metadata"
      )
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  if (queueRes.error || reconciliationRes.error || ledgerRes.error) {
    return jsonUtf8(
      {
        ok: false,
        error:
          queueRes.error?.message ||
          reconciliationRes.error?.message ||
          ledgerRes.error?.message ||
          "Erreur lors du chargement du back-office.",
      },
      500
    );
  }

  const queue = (queueRes.data ?? []).slice().sort((a, b) => {
    const pa = WORKFLOW_PRIORITY[String(a.workflow_status ?? "")] ?? 9;
    const pb = WORKFLOW_PRIORITY[String(b.workflow_status ?? "")] ?? 9;
    if (pa !== pb) return pa - pb;
    return (
      new Date(String(b.updated_at ?? 0)).getTime() -
      new Date(String(a.updated_at ?? 0)).getTime()
    );
  });

  const existingOrderGiftIds = new Set(queue.map((row) => String(row.gift_id)));
  const fundedWithoutOrder = (fundedGiftsRes.data ?? []).filter(
    (g) => !existingOrderGiftIds.has(String(g.id))
  );

  return jsonUtf8({
    ok: true,
    adminEmail: admin.email,
    stripeDashboardBaseUrl,
    queue,
    fundedWithoutOrder,
    summary: summaryRes.data ?? null,
    reconciliation: reconciliationRes.data ?? [],
    ledger: ledgerRes.data ?? [],
    notifications: notificationsRes.data ?? [],
  });
}
