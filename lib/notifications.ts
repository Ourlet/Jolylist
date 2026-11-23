import type { SupabaseClient } from "@supabase/supabase-js";
import { getAllowedAdminEmails } from "@/lib/admin-auth";
import { sanitizePromptText } from "@/lib/security";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatEur(value: number): string {
  return (
    value.toLocaleString("fr-FR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + " €"
  );
}

function getAppBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && configured.startsWith("http")) {
    return configured.replace(/\/+$/, "");
  }
  return "http://localhost:3000";
}

function getAdminNotificationEmails(): string[] {
  const override = process.env.ADMIN_NOTIFICATION_EMAILS?.trim();
  if (override) {
    return override
      .split(/[,;\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.includes("@"));
  }
  return getAllowedAdminEmails();
}

interface ParentContact {
  email: string | null;
  fullName: string | null;
  phone: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  country: string | null;
}

async function resolveParentContact(
  supabaseAdmin: SupabaseClient,
  parentId: string
): Promise<ParentContact> {
  let authEmail: string | null = null;
  try {
    const { data: authUser } =
      await supabaseAdmin.auth.admin.getUserById(parentId);
    authEmail = authUser.user?.email?.trim() || null;
  } catch {
    // Fallback silencieux si Auth Admin indisponible
  }

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select(
      "email, full_name, phone, shipping_street, shipping_postal_code, shipping_city, shipping_country"
    )
    .eq("id", parentId)
    .maybeSingle();

  const profileEmail = profile?.email?.trim() || null;
  const cleanProfileEmail =
    profileEmail && profileEmail.toLowerCase() !== "camille.dupont@email.fr"
      ? profileEmail
      : null;

  return {
    email: authEmail || cleanProfileEmail || profileEmail,
    fullName: profile?.full_name?.trim() || null,
    phone: profile?.phone?.trim() || null,
    street: profile?.shipping_street?.trim() || null,
    postalCode: profile?.shipping_postal_code?.trim() || null,
    city: profile?.shipping_city?.trim() || null,
    country: profile?.shipping_country?.trim() || "France",
  };
}

interface DispatchOutcome {
  provider: "resend" | "n8n_gmail" | "none";
  status: "sent" | "failed" | "skipped";
  errorMessage: string | null;
}

async function sendEmailViaConfiguredProvider(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<DispatchOutcome> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey && !resendKey.includes("votre")) {
    const fromEmail =
      process.env.RESEND_FROM_EMAIL?.trim() ||
      "CadeauBot <notifications@cadeaubot.fr>";
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resendKey}`,
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [params.to],
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (res.ok) {
        return { provider: "resend", status: "sent", errorMessage: null };
      }

      const errText = await res.text().catch(() => "");
      return {
        provider: "resend",
        status: "failed",
        errorMessage: `Resend HTTP ${res.status} ${errText.slice(0, 220)}`.trim(),
      };
    } catch (err) {
      return {
        provider: "resend",
        status: "failed",
        errorMessage:
          err instanceof Error
            ? err.message.slice(0, 220)
            : "Erreur réseau Resend",
      };
    }
  }

  const n8nUrl = process.env.N8N_NOTIFICATIONS_WEBHOOK_URL?.trim();
  if (n8nUrl && !n8nUrl.includes("votre-instance-n8n")) {
    const secret = process.env.N8N_WEBHOOK_SECRET?.trim();
    try {
      const res = await fetch(n8nUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(secret ? { "x-cadeaubot-secret": secret } : {}),
        },
        body: JSON.stringify({
          to: params.to,
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (res.ok) {
        return { provider: "n8n_gmail", status: "sent", errorMessage: null };
      }

      const errText = await res.text().catch(() => "");
      return {
        provider: "n8n_gmail",
        status: "failed",
        errorMessage: `n8n HTTP ${res.status} ${errText.slice(0, 220)}`.trim(),
      };
    } catch (err) {
      return {
        provider: "n8n_gmail",
        status: "failed",
        errorMessage:
          err instanceof Error
            ? err.message.slice(0, 220)
            : "Erreur réseau n8n Gmail",
      };
    }
  }

  return {
    provider: "none",
    status: "skipped",
    errorMessage:
      "Aucun fournisseur email configuré (N8N_NOTIFICATIONS_WEBHOOK_URL ou RESEND_API_KEY).",
  };
}

async function dispatchAndAuditEmail(
  supabaseAdmin: SupabaseClient,
  params: {
    idempotencyKey?: string;
    eventType:
      | "parent_proposal_ready"
      | "admin_order_ready"
      | "parent_order_placed"
      | "parent_gift_reserved"
      | "parent_pass_activated"
      | "parent_price_drop_alert";
    recipientRole: "parent" | "admin";
    recipientEmail: string;
    subject: string;
    html: string;
    text: string;
    listId?: string | null;
    giftId?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    if (params.idempotencyKey) {
      const { data: existing } = await supabaseAdmin
        .from("notification_events")
        .select("id, status")
        .eq("idempotency_key", params.idempotencyKey)
        .maybeSingle();

      if (existing?.status === "sent") {
        return;
      }
    }

    const outcome = await sendEmailViaConfiguredProvider({
      to: params.recipientEmail,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });

    const record = {
      idempotency_key: params.idempotencyKey ?? null,
      event_type: params.eventType,
      recipient_role: params.recipientRole,
      recipient_email: params.recipientEmail,
      subject:
        sanitizePromptText(params.subject, 240) || "Notification CadeauBot",
      list_id: params.listId ?? null,
      gift_id: params.giftId ?? null,
      provider: outcome.provider,
      status: outcome.status,
      error_message: outcome.errorMessage,
      acknowledged_at: null,
      body_html: params.html,
      body_text: params.text,
      metadata: params.metadata ?? {},
    };

    if (params.idempotencyKey) {
      await supabaseAdmin
        .from("notification_events")
        .upsert(record, { onConflict: "idempotency_key" });
    } else {
      await supabaseAdmin.from("notification_events").insert(record);
    }
  } catch {
    // Ne jamais interrompre un flux principal ou un webhook Stripe sur une erreur d'audit email
  }
}

/**
 * Relance manuellement une notification e-mail en échec ou ignorée depuis `/admin`.
 */
export async function retryNotificationEvent(
  supabaseAdmin: SupabaseClient,
  notificationId: string
): Promise<{
  ok: boolean;
  status: "sent" | "failed" | "skipped";
  errorMessage: string | null;
}> {
  const { data: row, error } = await supabaseAdmin
    .from("notification_events")
    .select("id, recipient_email, subject, body_html, body_text")
    .eq("id", notificationId)
    .maybeSingle();

  if (error || !row) {
    return {
      ok: false,
      status: "failed",
      errorMessage: "Notification introuvable.",
    };
  }

  const fallbackHtml = wrapEmailLayout(
    row.subject,
    "Relance notification CadeauBot",
    `<p>${escapeHtml(row.subject)}</p><p><a href="${escapeHtml(getAppBaseUrl())}/dashboard">Ouvrir CadeauBot →</a></p>`
  );

  const outcome = await sendEmailViaConfiguredProvider({
    to: String(row.recipient_email),
    subject: String(row.subject),
    html: (row.body_html as string | null) || fallbackHtml,
    text: (row.body_text as string | null) || String(row.subject),
  });

  await supabaseAdmin
    .from("notification_events")
    .update({
      status: outcome.status,
      provider: outcome.provider,
      error_message: outcome.errorMessage,
      acknowledged_at:
        outcome.status === "sent" ? new Date().toISOString() : null,
    })
    .eq("id", notificationId);

  return {
    ok: outcome.status === "sent",
    status: outcome.status,
    errorMessage: outcome.errorMessage,
  };
}

function wrapEmailLayout(
  title: string,
  badge: string,
  bodyHtml: string
): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background-color:#FAF8F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1C241E;">
  <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #EAE4DC;border-radius:16px;overflow:hidden;">
    <div style="background:#1F4D36;padding:18px 24px;color:#FFFFFF;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#D8EFE2;">${escapeHtml(badge)}</div>
      <div style="margin-top:4px;font-size:20px;font-weight:700;">CadeauBot • ${escapeHtml(title)}</div>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;color:#273129;">
      ${bodyHtml}
    </div>
    <div style="padding:14px 24px;background:#FAF8F5;border-top:1px solid #EAE4DC;font-size:11px;color:#6E756F;">
      CadeauBot — Notification transactionnelle automatique.
    </div>
  </div>
</body>
</html>`;
}

export async function notifyParentGiftReserved(
  supabaseAdmin: SupabaseClient,
  params: {
    listId: string;
    listTitle: string;
    giftId: string;
    giftTitle: string;
    parentId: string | null;
    reservationId: string;
    guestName: string;
    guestMessage?: string | null;
    selectedMerchant?: string | null;
    idempotencyKey?: string;
  }
): Promise<void> {
  if (!params.parentId) return;
  const parent = await resolveParentContact(supabaseAdmin, params.parentId);
  if (!parent.email) return;

  const baseUrl = getAppBaseUrl();
  const dashboardUrl = `${baseUrl}/dashboard?list=${encodeURIComponent(
    params.listId
  )}&gift=${encodeURIComponent(params.giftId)}`;

  const cleanGuest = sanitizePromptText(params.guestName, 60) || "Un proche";
  const cleanMessage = sanitizePromptText(params.guestMessage, 500);
  const cleanMerchant = sanitizePromptText(params.selectedMerchant, 120);
  const subject = `Cadeau réservé : ${params.giftTitle} (par ${cleanGuest})`;

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Bonjour${parent.fullName ? ` ${escapeHtml(parent.fullName)}` : ""},</p>
    <p style="margin:0 0 14px 0;">
      <strong>${escapeHtml(cleanGuest)}</strong> vient de réserver le cadeau
      <strong>« ${escapeHtml(params.giftTitle)} »</strong> sur votre liste
      <em>${escapeHtml(params.listTitle)}</em>. Il est désormais bloqué pour éviter tout doublon.
    </p>
    <div style="background:#EEF5F1;border:1px solid #B7D7C5;border-radius:12px;padding:14px 16px;margin:16px 0;">
      <div style="font-size:12px;color:#1F4D36;font-weight:700;text-transform:uppercase;">Réservation enregistrée</div>
      <div style="font-size:14px;color:#1C241E;margin-top:6px;">
        Proche : <strong>${escapeHtml(cleanGuest)}</strong>
        ${cleanMerchant ? `<br/>Marchand sélectionné : <strong>${escapeHtml(cleanMerchant)}</strong>` : ""}
      </div>
      ${
        cleanMessage
          ? `<div style="margin-top:10px;padding-top:10px;border-top:1px solid #CFE3D7;font-size:13px;color:#273129;">« ${escapeHtml(cleanMessage)} »</div>`
          : ""
      }
    </div>
    <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#1F4D36;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:8px;">
      Voir la réservation sur mon Dashboard →
    </a>
  `;

  const text = `Bonjour${parent.fullName ? ` ${parent.fullName}` : ""},
${cleanGuest} vient de réserver "${params.giftTitle}" sur votre liste "${params.listTitle}".${cleanMerchant ? `\nMarchand choisi : ${cleanMerchant}` : ""}${cleanMessage ? `\nMot privé : "${cleanMessage}"` : ""}
Dashboard : ${dashboardUrl}`;

  await dispatchAndAuditEmail(supabaseAdmin, {
    idempotencyKey:
      params.idempotencyKey ?? `parent_gift_reserved:${params.reservationId}`,
    eventType: "parent_gift_reserved",
    recipientRole: "parent",
    recipientEmail: parent.email,
    subject,
    html: wrapEmailLayout(
      "Cadeau réservé sans doublon",
      "Réservation invité",
      bodyHtml
    ),
    text,
    listId: params.listId,
    giftId: params.giftId,
    metadata: {
      reservation_id: params.reservationId,
      guest_name: cleanGuest,
      merchant: cleanMerchant || null,
    },
  });
}

export async function notifyParentPassActivated(
  supabaseAdmin: SupabaseClient,
  params: {
    listId: string;
    listTitle: string;
    parentId: string | null;
    amountEuros: number;
    giftsCount?: number;
    idempotencyKey?: string;
  }
): Promise<void> {
  if (!params.parentId) return;
  const parent = await resolveParentContact(supabaseAdmin, params.parentId);
  if (!parent.email) return;

  const baseUrl = getAppBaseUrl();
  const dashboardUrl = `${baseUrl}/dashboard?list=${encodeURIComponent(
    params.listId
  )}`;
  const subject = `Pass Liste Magique activé : ${params.listTitle} ✓`;

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Bonjour${parent.fullName ? ` ${escapeHtml(parent.fullName)}` : ""},</p>
    <p style="margin:0 0 14px 0;">
      Votre <strong>Pass Liste Magique</strong> (${escapeHtml(formatEur(params.amountEuros))} TTC, paiement unique) est désormais actif sur la liste
      <em>${escapeHtml(params.listTitle)}</em>.
    </p>
    <div style="background:#FAF8F5;border:1px solid #EAE4DC;border-radius:12px;padding:14px 16px;margin:16px 0;">
      <div style="font-size:13px;font-weight:700;color:#1F4D36;">Fonctionnalités débloquées</div>
      <ul style="margin:8px 0 0 18px;padding:0;font-size:13px;color:#273129;">
        <li>Générations d'idées IA étendues avec recherche sur-mesure</li>
        <li>Comparateur multi-marchands lancé sur vos cadeaux disponibles${typeof params.giftsCount === "number" ? ` (${params.giftsCount} article(s))` : ""}</li>
        <li>Veille prix quotidienne à 06h00 avec alertes baisse de prix (&ge; 10 %) et rupture</li>
        <li>Lien cagnotte externe personnel configurable sur votre liste</li>
      </ul>
    </div>
    <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#C65D3B;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:8px;">
      Ouvrir ma liste Premium →
    </a>
  `;

  const text = `Bonjour${parent.fullName ? ` ${parent.fullName}` : ""},
Votre Pass Liste Magique (${formatEur(params.amountEuros)} TTC) est actif pour la liste "${params.listTitle}".
Le comparateur multi-marchands et la veille prix quotidienne 06h sont activés.
Dashboard : ${dashboardUrl}`;

  await dispatchAndAuditEmail(supabaseAdmin, {
    idempotencyKey:
      params.idempotencyKey ?? `parent_pass_activated:${params.listId}`,
    eventType: "parent_pass_activated",
    recipientRole: "parent",
    recipientEmail: parent.email,
    subject,
    html: wrapEmailLayout(
      "Pass Liste Magique activé",
      "Confirmation de service",
      bodyHtml
    ),
    text,
    listId: params.listId,
    giftId: null,
    metadata: {
      amount_euros: params.amountEuros,
      gifts_count: params.giftsCount ?? null,
    },
  });
}

export async function notifyParentPriceDropAlert(
  supabaseAdmin: SupabaseClient,
  params: {
    listId: string;
    listTitle: string;
    giftId: string;
    giftTitle: string;
    parentId: string | null;
    alertKind: "price_drop" | "out_of_stock";
    merchant: string;
    previousPriceEuros: number;
    newPriceEuros?: number | null;
    idempotencyKey?: string;
  }
): Promise<void> {
  if (!params.parentId) return;
  const parent = await resolveParentContact(supabaseAdmin, params.parentId);
  if (!parent.email) return;

  const baseUrl = getAppBaseUrl();
  const dashboardUrl = `${baseUrl}/dashboard?list=${encodeURIComponent(
    params.listId
  )}&gift=${encodeURIComponent(params.giftId)}`;
  const isDrop = params.alertKind === "price_drop";
  const cleanMerchant = sanitizePromptText(params.merchant, 80) || "Marchand";

  const subject = isDrop
    ? `Baisse de prix détectée : ${params.giftTitle} (${cleanMerchant})`
    : `Alerte rupture de stock : ${params.giftTitle} (${cleanMerchant})`;

  const bodyHtml = isDrop
    ? `
      <p style="margin:0 0 12px 0;">Bonjour${parent.fullName ? ` ${escapeHtml(parent.fullName)}` : ""},</p>
      <p style="margin:0 0 14px 0;">
        La veille quotidienne CadeauBot a repéré une baisse de prix sur <strong>« ${escapeHtml(params.giftTitle)} »</strong>
        (liste <em>${escapeHtml(params.listTitle)}</em>).
      </p>
      <div style="background:#EEF5F1;border:1px solid #B7D7C5;border-radius:12px;padding:14px 16px;margin:16px 0;">
        <div style="font-size:14px;font-weight:700;color:#1F4D36;">
          ${escapeHtml(cleanMerchant)} — ${escapeHtml(formatEur(params.newPriceEuros ?? params.previousPriceEuros))}
        </div>
        <div style="font-size:12px;color:#47524A;margin-top:4px;">
          Prix précédent : ${escapeHtml(formatEur(params.previousPriceEuros))}
        </div>
      </div>
      <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#1F4D36;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:8px;">
        Voir les offres comparées →
      </a>
    `
    : `
      <p style="margin:0 0 12px 0;">Bonjour${parent.fullName ? ` ${escapeHtml(parent.fullName)}` : ""},</p>
      <p style="margin:0 0 14px 0;">
        Notre veille quotidienne signale une rupture de stock chez <strong>${escapeHtml(cleanMerchant)}</strong>
        pour <strong>« ${escapeHtml(params.giftTitle)} »</strong> (liste <em>${escapeHtml(params.listTitle)}</em>).
      </p>
      <p style="margin:0 0 16px 0;">
        Consultez votre tableau de bord pour vérifier les marchands alternatifs disponibles avant que vos proches ne commandent.
      </p>
      <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#C65D3B;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:8px;">
        Vérifier les marchands alternatifs →
      </a>
    `;

  const text = isDrop
    ? `Bonjour${parent.fullName ? ` ${parent.fullName}` : ""},
Baisse de prix pour "${params.giftTitle}" (${params.listTitle}) : ${formatEur(params.newPriceEuros ?? params.previousPriceEuros)} chez ${cleanMerchant} (au lieu de ${formatEur(params.previousPriceEuros)}).
Voir : ${dashboardUrl}`
    : `Bonjour${parent.fullName ? ` ${parent.fullName}` : ""},
Alerte rupture chez ${cleanMerchant} pour "${params.giftTitle}" (${params.listTitle}).
Vérifier les alternatives : ${dashboardUrl}`;

  await dispatchAndAuditEmail(supabaseAdmin, {
    idempotencyKey:
      params.idempotencyKey ??
      `parent_price_drop_alert:${params.giftId}:${new Date().toISOString().slice(0, 10)}`,
    eventType: "parent_price_drop_alert",
    recipientRole: "parent",
    recipientEmail: parent.email,
    subject,
    html: wrapEmailLayout(
      isDrop ? "Baisse de prix repérée" : "Alerte disponibilité",
      "Veille prix Pass Liste Magique",
      bodyHtml
    ),
    text,
    listId: params.listId,
    giftId: params.giftId,
    metadata: {
      alert_kind: params.alertKind,
      merchant: cleanMerchant,
      previous_price_euros: params.previousPriceEuros,
      new_price_euros: params.newPriceEuros ?? null,
    },
  });
}

export async function notifyParentProposalReady(
  supabaseAdmin: SupabaseClient,
  params: {
    listId: string;
    listTitle: string;
    giftId: string;
    giftTitle: string;
    parentId: string | null;
    recommendedMerchant: string;
    recommendedPriceEuros: number;
    targetPriceEuros: number;
    savingsEuros?: number;
    offersCount?: number;
    idempotencyKey?: string;
  }
): Promise<void> {
  if (!params.parentId) return;
  const parent = await resolveParentContact(supabaseAdmin, params.parentId);
  if (!parent.email) return;

  const baseUrl = getAppBaseUrl();
  const dashboardUrl = `${baseUrl}/dashboard?list=${encodeURIComponent(
    params.listId
  )}&gift=${encodeURIComponent(params.giftId)}`;
  const subject = `Offre prête à valider : ${params.giftTitle} (${params.recommendedMerchant})`;
  const savings =
    typeof params.savingsEuros === "number" && params.savingsEuros > 0.01
      ? params.savingsEuros
      : 0;

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Bonjour${parent.fullName ? ` ${escapeHtml(parent.fullName)}` : ""},</p>
    <p style="margin:0 0 14px 0;">
      Bonne nouvelle ! La cagnotte pour <strong>« ${escapeHtml(params.giftTitle)} »</strong>
      (liste <em>${escapeHtml(params.listTitle)}</em>) vient d'atteindre <strong>100 %</strong>.
    </p>
    <div style="background:#FAF8F5;border:1px solid #EAE4DC;border-radius:12px;padding:14px 16px;margin:16px 0;">
      <div style="font-size:12px;color:#6E756F;">Offre recommandée par l'Agent IA${params.offersCount ? ` (${params.offersCount} marchands comparés)` : ""}</div>
      <div style="font-size:16px;font-weight:700;color:#1F4D36;margin-top:4px;">
        ${escapeHtml(params.recommendedMerchant)} — ${escapeHtml(formatEur(params.recommendedPriceEuros))}
      </div>
      <div style="font-size:12px;color:#6E756F;margin-top:4px;">
        Budget collecté : ${escapeHtml(formatEur(params.targetPriceEuros))}
        ${savings > 0 ? ` • <strong style="color:#1F4D36;">Économie estimée : +${escapeHtml(formatEur(savings))} reportée sur votre liste</strong>` : ""}
      </div>
    </div>
    <p style="margin:0 0 18px 0;">
      Confirmez le marchand souhaité en un clic depuis votre tableau de bord pour que la conciergerie CadeauBot passe immédiatement commande.
    </p>
    <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#C65D3B;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:8px;">
      Choisir le marchand &amp; valider →
    </a>
  `;

  const text = `Bonjour${parent.fullName ? ` ${parent.fullName}` : ""},
La cagnotte pour "${params.giftTitle}" (${params.listTitle}) est financée à 100 %.
Offre recommandée : ${params.recommendedMerchant} à ${formatEur(params.recommendedPriceEuros)}.
Validez votre choix sur : ${dashboardUrl}`;

  await dispatchAndAuditEmail(supabaseAdmin, {
    idempotencyKey:
      params.idempotencyKey ?? `parent_proposal_ready:${params.giftId}`,
    eventType: "parent_proposal_ready",
    recipientRole: "parent",
    recipientEmail: parent.email,
    subject,
    html: wrapEmailLayout(
      "Comparatif prêt à valider",
      "Cagnotte 100 % atteinte",
      bodyHtml
    ),
    text,
    listId: params.listId,
    giftId: params.giftId,
    metadata: {
      merchant: params.recommendedMerchant,
      price_euros: params.recommendedPriceEuros,
    },
  });
}

export async function notifyAdminsOrderApproved(
  supabaseAdmin: SupabaseClient,
  params: {
    listId: string;
    listTitle: string;
    listSlug?: string | null;
    eventDate?: string | null;
    giftId: string;
    giftTitle: string;
    parentId: string;
    approvedMerchant: string;
    approvedPriceEuros: number;
    fundedEuros?: number;
    productUrl?: string | null;
    isDigitalGiftCard?: boolean;
    notes?: string | null;
    idempotencyKey?: string;
  }
): Promise<void> {
  const adminEmails = getAdminNotificationEmails();
  if (adminEmails.length === 0) return;

  const [parent, listRes] = await Promise.all([
    resolveParentContact(supabaseAdmin, params.parentId),
    supabaseAdmin
      .from("lists")
      .select("slug, event_date, shipping_address_json")
      .eq("id", params.listId)
      .maybeSingle(),
  ]);

  const rawAddr =
    (listRes.data?.shipping_address_json as Record<string, unknown> | null) ??
    {};
  const shipName = String(rawAddr.fullName || parent.fullName || "").trim();
  const shipStreet = String(rawAddr.street || parent.street || "").trim();
  const shipPostal = String(
    rawAddr.postalCode || parent.postalCode || ""
  ).trim();
  const shipCity = String(rawAddr.city || parent.city || "").trim();
  const shipCountry = String(
    rawAddr.country || parent.country || "France"
  ).trim();
  const shipPhone = String(rawAddr.phone || parent.phone || "").trim();
  const eventDate =
    params.eventDate ?? (listRes.data?.event_date as string | null) ?? null;

  const baseUrl = getAppBaseUrl();
  const adminUrl = `${baseUrl}/admin?list=${encodeURIComponent(
    params.listId
  )}&gift=${encodeURIComponent(params.giftId)}`;
  const isCard = Boolean(params.isDigitalGiftCard);

  const subject = isCard
    ? `[CadeauBot Admin] Carte-cadeau à émettre : ${params.approvedMerchant} (${formatEur(params.approvedPriceEuros)})`
    : `[CadeauBot Admin] À commander : ${params.giftTitle} (${params.approvedMerchant} • ${formatEur(params.approvedPriceEuros)})`;

  const deliveryBlock = isCard
    ? `<div style="background:#EEF5F1;border:1px solid #B7D7C5;border-radius:10px;padding:12px 14px;margin:14px 0;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#1F4D36;">Destinataire carte-cadeau digitale</div>
        <div style="margin-top:4px;font-size:13px;color:#1C241E;">
          E-mail parent : <strong>${escapeHtml(parent.email || "Non renseigné")}</strong><br/>
          Titulaire : ${escapeHtml(shipName || "Parent")}
        </div>
      </div>`
    : `<div style="background:#FAF8F5;border:1px solid #EAE4DC;border-radius:10px;padding:12px 14px;margin:14px 0;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#6E756F;">Adresse de livraison</div>
        <div style="margin-top:4px;font-size:13px;color:#1C241E;">
          ${shipName ? `<strong>${escapeHtml(shipName)}</strong><br/>` : ""}
          ${shipStreet ? `${escapeHtml(shipStreet)}<br/>` : "Adresse rue non renseignée<br/>"}
          ${escapeHtml([shipPostal, shipCity].filter(Boolean).join(" "))} ${shipCountry ? `• ${escapeHtml(shipCountry)}` : ""}
          ${shipPhone ? `<br/>Tél : ${escapeHtml(shipPhone)}` : ""}
        </div>
      </div>`;

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">
      Un parent vient de valider ${isCard ? "une conversion en carte-cadeau digitale" : "un achat"} dans CadeauBot. La demande est prête dans votre file <strong>/admin</strong>.
    </p>
    <div style="border:1px solid #EAE4DC;border-radius:12px;padding:14px 16px;margin:14px 0;">
      <div style="font-size:15px;font-weight:700;color:#1C241E;">${escapeHtml(params.giftTitle)}</div>
      <div style="font-size:13px;color:#47524A;margin-top:6px;">
        Marchand validé : <strong>${escapeHtml(params.approvedMerchant)}</strong><br/>
        Montant validé : <strong>${escapeHtml(formatEur(params.approvedPriceEuros))}</strong>
        ${params.fundedEuros != null ? ` (cagnotte disponible : ${escapeHtml(formatEur(params.fundedEuros))})` : ""}<br/>
        Client : ${escapeHtml(parent.fullName || parent.email || params.parentId)} (${escapeHtml(parent.email || "email inconnu")})<br/>
        Liste : <em>${escapeHtml(params.listTitle)}</em>${eventDate ? ` • Événement : ${escapeHtml(eventDate)}` : ""}
      </div>
      ${params.productUrl ? `<p style="margin:10px 0 0 0;"><a href="${escapeHtml(params.productUrl)}" style="color:#C65D3B;font-weight:600;">Ouvrir le lien produit chez ${escapeHtml(params.approvedMerchant)} ↗</a></p>` : ""}
      ${params.notes ? `<p style="margin:8px 0 0 0;font-size:12px;color:#6E756F;">Note : ${escapeHtml(params.notes)}</p>` : ""}
    </div>
    ${deliveryBlock}
    <a href="${escapeHtml(adminUrl)}" style="display:inline-block;background:#1C241E;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:8px;">
      Ouvrir la file /admin &amp; passer commande →
    </a>
  `;

  const text = `[CadeauBot Admin] Commande validée à traiter : ${params.giftTitle}
Marchand : ${params.approvedMerchant} (${formatEur(params.approvedPriceEuros)})
Client : ${parent.fullName || ""} (${parent.email || "inconnu"})
Liste : ${params.listTitle}
Back-Office : ${adminUrl}`;

  await Promise.all(
    adminEmails.map((adminEmail) =>
      dispatchAndAuditEmail(supabaseAdmin, {
        idempotencyKey: params.idempotencyKey
          ? `${params.idempotencyKey}:${adminEmail}`
          : `admin_order_ready:${params.giftId}:${adminEmail}`,
        eventType: "admin_order_ready",
        recipientRole: "admin",
        recipientEmail: adminEmail,
        subject,
        html: wrapEmailLayout(
          isCard ? "Carte-cadeau à émettre" : "Nouvelle commande à passer",
          "Action Back-Office /admin requise",
          bodyHtml
        ),
        text,
        listId: params.listId,
        giftId: params.giftId,
        metadata: {
          merchant: params.approvedMerchant,
          price_euros: params.approvedPriceEuros,
          is_digital_gift_card: isCard,
        },
      })
    )
  );
}

export async function notifyParentOrderPlaced(
  supabaseAdmin: SupabaseClient,
  params: {
    listId: string;
    listTitle: string;
    giftId: string;
    giftTitle: string;
    parentId: string;
    orderMerchant: string;
    actualCostEuros: number;
    orderReference: string;
    trackingUrl?: string | null;
    savingsTransferredEuros?: number;
    notes?: string | null;
    isDigitalGiftCard?: boolean;
    idempotencyKey?: string;
  }
): Promise<void> {
  const parent = await resolveParentContact(supabaseAdmin, params.parentId);
  if (!parent.email) return;

  const baseUrl = getAppBaseUrl();
  const dashboardUrl = `${baseUrl}/dashboard?list=${encodeURIComponent(
    params.listId
  )}&gift=${encodeURIComponent(params.giftId)}`;
  const isCard = Boolean(params.isDigitalGiftCard);
  const savings =
    typeof params.savingsTransferredEuros === "number" &&
    params.savingsTransferredEuros > 0.005
      ? params.savingsTransferredEuros
      : 0;

  const subject = isCard
    ? `Votre carte-cadeau ${params.orderMerchant} est prête ✓`
    : `Commande passée : ${params.giftTitle} (${params.orderMerchant}) ✓`;

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Bonjour${parent.fullName ? ` ${escapeHtml(parent.fullName)}` : ""},</p>
    <p style="margin:0 0 14px 0;">
      Votre conciergerie CadeauBot vient de finaliser ${
        isCard
          ? "l'émission de votre carte-cadeau digitale"
          : "la commande de votre cadeau"
      } pour la liste <em>${escapeHtml(params.listTitle)}</em>.
    </p>
    <div style="background:#EEF5F1;border:1px solid #B7D7C5;border-radius:12px;padding:14px 16px;margin:16px 0;">
      <div style="font-size:16px;font-weight:700;color:#1F4D36;">${escapeHtml(params.giftTitle)}</div>
      <div style="font-size:13px;color:#1C241E;margin-top:6px;">
        Marchand : <strong>${escapeHtml(params.orderMerchant)}</strong><br/>
        Montant réglé : <strong>${escapeHtml(formatEur(params.actualCostEuros))}</strong><br/>
        Référence commande : <strong>${escapeHtml(params.orderReference)}</strong>
      </div>
      ${
        params.notes
          ? `<div style="margin-top:8px;padding-top:8px;border-top:1px solid #CFE3D7;font-size:12px;color:#1C241E;">Informations opérateur : ${escapeHtml(params.notes)}</div>`
          : ""
      }
      ${
        params.trackingUrl
          ? `<p style="margin:10px 0 0 0;"><a href="${escapeHtml(params.trackingUrl)}" style="color:#1F4D36;font-weight:700;">Suivre mon colis / accéder au bon ↗</a></p>`
          : ""
      }
    </div>
    ${
      savings > 0
        ? `<div style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:10px;padding:12px 14px;margin:14px 0;font-size:13px;color:#92400E;">
            <strong>Bonne nouvelle :</strong> une économie de <strong>+${escapeHtml(formatEur(savings))}</strong> a été automatiquement reportée sur votre liste CadeauBot !
          </div>`
        : ""
    }
    <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#1F4D36;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:8px;">
      Consulter mon Dashboard Parent →
    </a>
  `;

  const text = `Bonjour${parent.fullName ? ` ${parent.fullName}` : ""},
Commande enregistrée pour "${params.giftTitle}" (${params.listTitle}).
Marchand : ${params.orderMerchant}
Coût : ${formatEur(params.actualCostEuros)}
Référence : ${params.orderReference}${params.trackingUrl ? `\nSuivi : ${params.trackingUrl}` : ""}${savings > 0 ? `\nÉconomie reportée sur la liste : +${formatEur(savings)}` : ""}
Dashboard : ${dashboardUrl}`;

  await dispatchAndAuditEmail(supabaseAdmin, {
    idempotencyKey:
      params.idempotencyKey ?? `parent_order_placed:${params.giftId}`,
    eventType: "parent_order_placed",
    recipientRole: "parent",
    recipientEmail: parent.email,
    subject,
    html: wrapEmailLayout(
      isCard ? "Carte-cadeau émise ✓" : "Commande passée ✓",
      "Confirmation conciergerie CadeauBot",
      bodyHtml
    ),
    text,
    listId: params.listId,
    giftId: params.giftId,
    metadata: {
      merchant: params.orderMerchant,
      cost_euros: params.actualCostEuros,
      order_reference: params.orderReference,
      savings_euros: savings,
      is_digital_gift_card: isCard,
    },
  });
}
