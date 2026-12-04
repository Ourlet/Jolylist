import { requireAdminFromRequest } from "@/lib/admin-auth";
import { jsonNoStore } from "@/lib/utils";

function sanitizeCsvCell(value: unknown): string {
  if (value == null) return "";
  let str =
    typeof value === "object" ? JSON.stringify(value) : String(value);

  // Neutraliser l'injection de formules tableur (y compris après espaces/retours à la ligne)
  // tout en conservant les nombres négatifs valides
  if (
    /^[\s\u00A0]*[=+@\t\r\n]/.test(str) ||
    (/^[\s\u00A0]*-/.test(str) && !/^-?\d+(?:[.,]\d+)?$/.test(str.trim()))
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
 * Exporte les ventes numériques (`sales` -> `digital_sales`), les clics affiliés
 * (`clicks` -> `outbound_clicks`) ou les participations (`participations` -> `gift_participations`)
 * au format CSV Excel FR sécurisé.
 */
export async function GET(request: Request) {
  const admin = await requireAdminFromRequest(request);
  if (!admin.ok) {
    return jsonNoStore(
      { ok: false, error: admin.error, ...(admin.code ? { code: admin.code } : {}) },
      admin.status
    );
  }

  const url = new URL(request.url);
  const rawType = url.searchParams.get("type");
  const type =
    rawType === "clicks"
      ? "clicks"
      : rawType === "participations"
        ? "participations"
        : "sales";
  const dateTag = new Date().toISOString().slice(0, 10);

  if (type === "clicks") {
    let { data, error } = await admin.supabaseAdmin
      .from("outbound_clicks")
      .select(
        "id, created_at, actor_role, merchant, affiliate_network, list_id, gift_id, target_url"
      )
      .order("created_at", { ascending: false })
      .limit(5000);

    if (error && /actor_role|column/i.test(error.message)) {
      const fallback = await admin.supabaseAdmin
        .from("outbound_clicks")
        .select("id, created_at, merchant, affiliate_network, list_id, gift_id, target_url")
        .order("created_at", { ascending: false })
        .limit(5000);
      data = fallback.data as typeof data;
      error = fallback.error;
    }

    if (error) {
      return jsonNoStore({ ok: false, error: "Erreur lors de l'export." }, 500);
    }

    const headers = [
      "id",
      "created_at",
      "actor_role",
      "merchant",
      "affiliate_network",
      "list_id",
      "gift_id",
      "target_url",
    ];

    const normalized = ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      ...row,
      actor_role: row.actor_role === "parent" ? "parent" : "guest",
    }));
    const csv = toFrenchCsv(headers, normalized);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="jolylist-affiliation-clicks-${dateTag}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (type === "participations") {
    const { data, error } = await admin.supabaseAdmin
      .from("gift_participations")
      .select(
        "id, created_at, participation_type, status, payment_method, amount_cents, payment_reference, list_id, gift_id"
      )
      .order("created_at", { ascending: false })
      .limit(5000);

    if (error) {
      return jsonNoStore({ ok: false, error: "Erreur lors de l'export." }, 500);
    }

    const headers = [
      "id",
      "created_at",
      "participation_type",
      "status",
      "payment_method",
      "amount_cents",
      "payment_reference",
      "list_id",
      "gift_id",
    ];

    const csv = toFrenchCsv(headers, (data ?? []) as Record<string, unknown>[]);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="jolylist-participations-${dateTag}.csv"`,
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
    return jsonNoStore({ ok: false, error: "Erreur lors de l'export." }, 500);
  }

  const headers = [
    "id",
    "created_at",
    "sale_type",
    "resolved_tier",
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

  const rowsWithTier = ((data ?? []) as Record<string, unknown>[]).map((row) => {
    const cents = Number(row.amount_cents ?? 0);
    const resolvedTier =
      row.sale_type !== "list_pass"
        ? "guest_tip"
        : cents === 490
          ? "radar_pack"
          : cents === 790
            ? "event_pack"
            : cents === 990
              ? "full_pack"
              : "legacy";
    return { ...row, resolved_tier: resolvedTier };
  });

  const csv = toFrenchCsv(headers, rowsWithTier);
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="jolylist-digital-sales-${dateTag}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
