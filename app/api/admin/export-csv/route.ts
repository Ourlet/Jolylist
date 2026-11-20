import { requireAdminFromRequest } from "@/lib/admin-auth";
import { jsonUtf8 } from "@/lib/utils";

function sanitizeCsvCell(value: unknown): string {
  if (value == null) return "";
  let str =
    typeof value === "object" ? JSON.stringify(value) : String(value);

  // Neutraliser l'injection de formules tableur tout en conservant les nombres négatifs
  if (
    /^[=+@\t\r]/.test(str) ||
    (/^-/.test(str) && !/^-\d+(?:[.,]\d+)?$/.test(str))
  ) {
    str = `'${str}`;
  }

  return `"${str.replace(/"/g, '""')}"`;
}

function toFrenchCsv(headers: string[], rows: Record<string, unknown>[]): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(";");
  const bodyLines = rows.map((row) =>
    headers.map((h) => sanitizeCsvCell(row[h])).join(";")
  );
  return `\uFEFF${[headerLine, ...bodyLines].join("\r\n")}`;
}

/**
 * Exporte le Grand Livre (`ledger`) ou la Réconciliation (`reconciliation`) au format CSV Excel FR.
 */
export async function GET(request: Request) {
  const admin = await requireAdminFromRequest(request);
  if (!admin.ok) {
    return jsonUtf8(
      { ok: false, error: admin.error, ...(admin.code ? { code: admin.code } : {}) },
      admin.status
    );
  }

  const url = new URL(request.url);
  const type = url.searchParams.get("type") === "reconciliation"
    ? "reconciliation"
    : "ledger";
  const dateTag = new Date().toISOString().slice(0, 10);

  if (type === "reconciliation") {
    const { data, error } = await admin.supabaseAdmin
      .from("v_accounting_reconciliation")
      .select("*")
      .order("list_title", { ascending: true });

    if (error) {
      return jsonUtf8({ ok: false, error: error.message }, 500);
    }

    const headers = [
      "parent_email",
      "parent_name",
      "list_slug",
      "list_title",
      "list_status",
      "paid_contributions_count",
      "refunded_contributions_count",
      "active_disputes_count",
      "charge_currency",
      "gross_paid_cents",
      "gift_funds_in_cents",
      "gift_purchases_cents",
      "gift_funds_refunded_cents",
      "gift_funds_balance_cents",
      "platform_revenue_net_cents",
      "settlement_currency",
      "settlement_gross_cents",
      "stripe_fees_net_cents",
      "stripe_fee_eur_equiv_cents",
      "stripe_net_settled_cents",
      "expected_stripe_net_balance_cents",
      "eur_reconciliation_diff_cents",
      "settlement_reconciliation_diff_cents",
      "reconciliation_diff_cents",
    ];

    const csv = toFrenchCsv(headers, (data ?? []) as Record<string, unknown>[]);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="cadeaubot-reconciliation-${dateTag}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const { data, error } = await admin.supabaseAdmin
    .from("v_accounting_ledger")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(5000);

  if (error) {
    return jsonUtf8({ ok: false, error: error.message }, 500);
  }

  const headers = [
    "created_at",
    "entry_type",
    "account_bucket",
    "amount_cents",
    "amount_euros",
    "currency",
    "parent_email",
    "parent_name",
    "list_slug",
    "list_title",
    "gift_title",
    "guest_name",
    "payment_status",
    "stripe_payment_intent_id",
    "stripe_charge_id",
    "stripe_balance_transaction_id",
    "stripe_session_id",
    "stripe_event_ref",
    "description",
  ];

  const csv = toFrenchCsv(headers, (data ?? []) as Record<string, unknown>[]);
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="cadeaubot-ledger-${dateTag}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
