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

function toFrenchCsv(
  headers: string[],
  rows: Record<string, unknown>[]
): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(";");
  const bodyLines = rows.map((row) =>
    headers.map((h) => sanitizeCsvCell(row[h])).join(";")
  );
  return `\uFEFF${[headerLine, ...bodyLines].join("\r\n")}`;
}

/**
 * Exporte les ventes numériques (`sales` -> `digital_sales`) ou les clics affiliés
 * (`clicks` -> `outbound_clicks`) au format CSV Excel FR sécurisé.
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
  const type = url.searchParams.get("type") === "clicks" ? "clicks" : "sales";
  const dateTag = new Date().toISOString().slice(0, 10);

  if (type === "clicks") {
    const { data, error } = await admin.supabaseAdmin
      .from("outbound_clicks")
      .select(
        "id, created_at, merchant, affiliate_network, list_id, gift_id, target_url"
      )
      .order("created_at", { ascending: false })
      .limit(5000);

    if (error) {
      return jsonUtf8({ ok: false, error: error.message }, 500);
    }

    const headers = [
      "id",
      "created_at",
      "merchant",
      "affiliate_network",
      "list_id",
      "gift_id",
      "target_url",
    ];

    const csv = toFrenchCsv(headers, (data ?? []) as Record<string, unknown>[]);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="cadeaubot-affiliation-clicks-${dateTag}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const { data, error } = await admin.supabaseAdmin
    .from("digital_sales")
    .select(
      "id, created_at, sale_type, status, amount_cents, stripe_fee_cents, net_cents, currency, waived_withdrawal_right, parent_id, list_id, gift_id, stripe_payment_intent_id, stripe_session_id, refunded_at"
    )
    .order("created_at", { ascending: false })
    .limit(5000);

  if (error) {
    return jsonUtf8({ ok: false, error: error.message }, 500);
  }

  const headers = [
    "id",
    "created_at",
    "sale_type",
    "status",
    "amount_cents",
    "stripe_fee_cents",
    "net_cents",
    "currency",
    "waived_withdrawal_right",
    "parent_id",
    "list_id",
    "gift_id",
    "stripe_payment_intent_id",
    "stripe_session_id",
    "refunded_at",
  ];

  const csv = toFrenchCsv(headers, (data ?? []) as Record<string, unknown>[]);
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="cadeaubot-digital-sales-${dateTag}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
