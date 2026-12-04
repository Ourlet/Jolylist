import type { SupabaseClient } from "@supabase/supabase-js";
import { sanitizePromptText } from "@/lib/security";
import { toSafeHttpsUrl } from "@/lib/utils";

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
  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  if (vercelHost) {
    return `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return "http://localhost:3000";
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

const SAFE_EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

async function sendEmailViaConfiguredProvider(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<DispatchOutcome> {
  const cleanTo = params.to.trim();
  if (!SAFE_EMAIL_RE.test(cleanTo) || cleanTo.toLowerCase().endsWith(".local")) {
    return {
      provider: "none",
      status: "skipped",
      errorMessage: "Adresse e-mail destinataire invalide ou anonymisée.",
    };
  }
  const cleanSubject =
    sanitizePromptText(params.subject, 240) || "Notification Jolylist";

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey && !resendKey.includes("votre")) {
    const fromEmail =
      process.env.RESEND_FROM_EMAIL?.trim() ||
      "Jolylist <notifications@jolylist.com>";
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resendKey}`,
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [cleanTo],
          subject: cleanSubject,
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
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          ...(secret ? { "x-cadeaubot-secret": secret } : {}),
        },
        body: JSON.stringify({
          to: cleanTo,
          subject: cleanSubject,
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
        sanitizePromptText(params.subject, 240) || "Notification Jolylist",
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
    .select("id, status, recipient_email, subject, body_html, body_text")
    .eq("id", notificationId)
    .maybeSingle();

  if (error || !row) {
    return {
      ok: false,
      status: "failed",
      errorMessage: "Notification introuvable.",
    };
  }

  if (row.status === "sent") {
    return {
      ok: false,
      status: "skipped",
      errorMessage: "Cette notification a déjà été envoyée.",
    };
  }

  const recipientEmail = String(row.recipient_email ?? "").trim();
  if (!recipientEmail || recipientEmail.toLowerCase().endsWith(".local")) {
    return {
      ok: false,
      status: "skipped",
      errorMessage: "Impossible de relancer une notification anonymisée.",
    };
  }

  const fallbackHtml = wrapEmailLayout(
    row.subject,
    "Relance notification Jolylist",
    `<p>${escapeHtml(row.subject)}</p><p><a href="${escapeHtml(getAppBaseUrl())}/dashboard">Ouvrir Jolylist →</a></p>`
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
<body style="margin:0;padding:24px;background-color:#FAF6F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#241E1A;">
  <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #EFE8DC;border-radius:16px;overflow:hidden;">
    <div style="background:#1F4E3D;padding:18px 24px;color:#FFFFFF;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#E6F0EC;">${escapeHtml(badge)}</div>
      <div style="margin-top:4px;font-size:20px;font-weight:700;">Jolylist • ${escapeHtml(title)}</div>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;color:#241E1A;">
      ${bodyHtml}
    </div>
    <div style="padding:14px 24px;background:#FAF6F0;border-top:1px solid #EFE8DC;font-size:11px;color:#665D55;">
      Jolylist — E-mail automatique lié à ta liste de cadeaux.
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
      <strong>${escapeHtml(cleanGuest)}</strong> vient de réserver
      <strong>« ${escapeHtml(params.giftTitle)} »</strong> sur ta liste
      <em>${escapeHtml(params.listTitle)}</em>. Il est désormais bloqué pour éviter tout doublon.
    </p>
    <div style="background:#EEF5F1;border:1px solid #B7D7C5;border-radius:12px;padding:14px 16px;margin:16px 0;">
      <div style="font-size:12px;color:#1F4D36;font-weight:700;text-transform:uppercase;">Réservation enregistrée</div>
      <div style="font-size:14px;color:#1C241E;margin-top:6px;">
        Proche : <strong>${escapeHtml(cleanGuest)}</strong>
        ${cleanMerchant ? `<br/>Boutique choisie : <strong>${escapeHtml(cleanMerchant)}</strong>` : ""}
      </div>
      ${
        cleanMessage
          ? `<div style="margin-top:10px;padding-top:10px;border-top:1px solid #CFE3D7;font-size:13px;color:#273129;">« ${escapeHtml(cleanMessage)} »</div>`
          : ""
      }
    </div>
    <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#1F4D36;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:8px;">
      Voir sur ma liste →
    </a>
  `;

  const text = `Bonjour${parent.fullName ? ` ${parent.fullName}` : ""},
${cleanGuest} vient de réserver "${params.giftTitle}" sur ta liste "${params.listTitle}".${cleanMerchant ? `\nBoutique choisie : ${cleanMerchant}` : ""}${cleanMessage ? `\nMot privé : "${cleanMessage}"` : ""}
Voir ta liste : ${dashboardUrl}`;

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

export interface DirectPaymentEmailInstructions {
  bankTransfer?: {
    beneficiary: string;
    ibanFormatted: string;
    bic: string | null;
  } | null;
  twintPhone?: string | null;
  weroContact?: string | null;
  externalPot?: {
    url: string;
    label: string;
  } | null;
  shippingAddress?: {
    fullName: string;
    street: string;
    postalCode: string;
    city: string;
    country: string;
    phone: string;
  } | null;
}

export async function notifyParentParticipationReceived(
  supabaseAdmin: SupabaseClient,
  params: {
    listId: string;
    listTitle: string;
    parentId: string | null;
    primaryParticipationId: string;
    primaryGiftId: string;
    guestName: string;
    guestEmail?: string | null;
    guestMessage?: string | null;
    participationType: "full_reservation" | "partial_pledge";
    totalAmountEuros: number;
    paymentMethod:
      | "direct_purchase"
      | "bank_transfer"
      | "twint_wero"
      | "external_pot";
    paymentReference: string;
    allocations: Array<{
      giftId: string;
      giftTitle: string;
      allocatedEuros: number;
    }>;
    idempotencyKey?: string;
  }
): Promise<void> {
  if (!params.parentId) return;
  const parent = await resolveParentContact(supabaseAdmin, params.parentId);
  if (!parent.email) return;

  const baseUrl = getAppBaseUrl();
  const dashboardUrl = `${baseUrl}/dashboard?list=${encodeURIComponent(
    params.listId
  )}&gift=${encodeURIComponent(params.primaryGiftId)}`;

  const cleanGuest = sanitizePromptText(params.guestName, 80) || "Un proche";
  const cleanGuestEmail = params.guestEmail?.trim() || null;
  const cleanMessage = sanitizePromptText(params.guestMessage, 500);
  const methodLabels: Record<typeof params.paymentMethod, string> = {
    direct_purchase: "Achat direct en boutique",
    bank_transfer: "Virement bancaire direct (IBAN / QR SEPA)",
    twint_wero: "Paiement mobile direct (TWINT / Wero)",
    external_pot: "Lien cagnotte externe des parents",
  };
  const methodLabel = methodLabels[params.paymentMethod];
  const isFull = params.participationType === "full_reservation";
  const primaryTitle = params.allocations[0]?.giftTitle || "Cadeau";

  const subject = isFull
    ? `Cadeau réservé : ${primaryTitle} (par ${cleanGuest})`
    : `Nouvelle participation (${formatEur(params.totalAmountEuros)}) sur « ${params.listTitle} »`;

  const allocationsHtml = params.allocations
    .map(
      (a) =>
        `<li><strong>${escapeHtml(a.giftTitle)}</strong> — ${escapeHtml(formatEur(a.allocatedEuros))}</li>`
    )
    .join("");

  const allocationsText = params.allocations
    .map((a) => `- ${a.giftTitle} : ${formatEur(a.allocatedEuros)}`)
    .join("\n");

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Bonjour${parent.fullName ? ` ${escapeHtml(parent.fullName)}` : ""},</p>
    <p style="margin:0 0 14px 0;">
      <strong>${escapeHtml(cleanGuest)}</strong>${cleanGuestEmail ? ` (${escapeHtml(cleanGuestEmail)})` : ""} vient d&apos;enregistrer
      ${
        isFull
          ? `la réservation complète du cadeau <strong>« ${escapeHtml(primaryTitle)} »</strong>`
          : `une participation de <strong>${escapeHtml(formatEur(params.totalAmountEuros))}</strong>`
      } sur ta liste <em>${escapeHtml(params.listTitle)}</em>.
    </p>
    <div style="background:#EEF5F1;border:1px solid #B7D7C5;border-radius:12px;padding:14px 16px;margin:16px 0;">
      <div style="font-size:12px;color:#1F4D36;font-weight:700;text-transform:uppercase;">
        Référence : ${escapeHtml(params.paymentReference)}
      </div>
      <div style="font-size:13px;color:#1C241E;margin-top:6px;">
        Moyen choisi : <strong>${escapeHtml(methodLabel)}</strong>
      </div>
      <ul style="margin:8px 0 0 18px;padding:0;font-size:13px;color:#1C241E;">
        ${allocationsHtml}
      </ul>
      ${
        cleanMessage
          ? `<div style="margin-top:10px;padding-top:10px;border-top:1px solid #CFE3D7;font-size:13px;color:#273129;">« ${escapeHtml(cleanMessage)} »</div>`
          : ""
      }
    </div>
    <p style="margin:0 0 14px 0;font-size:12px;color:#525C54;">
      ${
        isFull
          ? "Le cadeau est désormais bloqué pour les autres invités afin d'éviter tout doublon."
          : "Pense à confirmer la réception dans « Mes listes » dès que le virement arrive sur ton compte."
      }
    </p>
    <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#1F4D36;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:8px;">
      Voir sur ma liste →
    </a>
  `;

  const text = `Bonjour${parent.fullName ? ` ${parent.fullName}` : ""},
${cleanGuest}${cleanGuestEmail ? ` (${cleanGuestEmail})` : ""} a enregistré ${
    isFull
      ? `la réservation de "${primaryTitle}"`
      : `une participation de ${formatEur(params.totalAmountEuros)}`
  } sur ta liste "${params.listTitle}".
Référence : ${params.paymentReference}
Moyen : ${methodLabel}
Répartition :
${allocationsText}${cleanMessage ? `\nMot privé : "${cleanMessage}"` : ""}
Voir ta liste : ${dashboardUrl}`;

  await dispatchAndAuditEmail(supabaseAdmin, {
    idempotencyKey:
      params.idempotencyKey ??
      `parent_participation:${params.primaryParticipationId}`,
    eventType: "parent_gift_reserved",
    recipientRole: "parent",
    recipientEmail: parent.email,
    subject,
    html: wrapEmailLayout(
      isFull ? "Cadeau réservé sans doublon" : "Nouvelle participation directe",
      "Participation invité",
      bodyHtml
    ),
    text,
    listId: params.listId,
    giftId: params.primaryGiftId,
    metadata: {
      participation_id: params.primaryParticipationId,
      participation_type: params.participationType,
      payment_method: params.paymentMethod,
      payment_reference: params.paymentReference,
      amount_euros: params.totalAmountEuros,
      guest_name: cleanGuest,
    },
  });
}

export async function notifyGuestParticipationRecap(params: {
  toEmail: string;
  listSlug: string;
  listTitle: string;
  childName: string;
  participationId: string;
  cancelToken: string;
  paymentReference: string;
  participationType: "full_reservation" | "partial_pledge";
  totalAmountEuros: number;
  paymentMethod:
    | "direct_purchase"
    | "bank_transfer"
    | "twint_wero"
    | "external_pot";
  allocations: Array<{ giftTitle: string; allocatedEuros: number }>;
  instructions: DirectPaymentEmailInstructions;
}): Promise<void> {
  const baseUrl = getAppBaseUrl();
  const manageUrl = `${baseUrl}/liste/${encodeURIComponent(
    params.listSlug
  )}?participation=${encodeURIComponent(
    params.participationId
  )}&cancelToken=${encodeURIComponent(params.cancelToken)}`;

  const isFull = params.participationType === "full_reservation";
  const allocationsHtml = params.allocations
    .map(
      (a) =>
        `<li><strong>${escapeHtml(a.giftTitle)}</strong> (${escapeHtml(formatEur(a.allocatedEuros))})</li>`
    )
    .join("");

  const instructionBlocks: string[] = [];
  const textBlocks: string[] = [];

  if (params.instructions.bankTransfer) {
    const bt = params.instructions.bankTransfer;
    instructionBlocks.push(`
      <div style="margin-top:10px;">
        <strong>Virement bancaire direct :</strong><br/>
        Bénéficiaire : ${escapeHtml(bt.beneficiary)}<br/>
        IBAN : <code>${escapeHtml(bt.ibanFormatted)}</code>
        ${bt.bic ? `<br/>BIC : <code>${escapeHtml(bt.bic)}</code>` : ""}
        <br/>Référence à indiquer : <strong>${escapeHtml(params.paymentReference)}</strong>
      </div>
    `);
    textBlocks.push(
      `Virement direct :\n- Bénéficiaire : ${bt.beneficiary}\n- IBAN : ${bt.ibanFormatted}${bt.bic ? `\n- BIC : ${bt.bic}` : ""}\n- Référence : ${params.paymentReference}`
    );
  }

  if (params.instructions.twintPhone) {
    instructionBlocks.push(
      `<div style="margin-top:10px;"><strong>TWINT :</strong> ${escapeHtml(params.instructions.twintPhone)} (réf. ${escapeHtml(params.paymentReference)})</div>`
    );
    textBlocks.push(
      `TWINT : ${params.instructions.twintPhone} (réf. ${params.paymentReference})`
    );
  }

  if (params.instructions.weroContact) {
    instructionBlocks.push(
      `<div style="margin-top:10px;"><strong>Wero :</strong> ${escapeHtml(params.instructions.weroContact)} (réf. ${escapeHtml(params.paymentReference)})</div>`
    );
    textBlocks.push(
      `Wero : ${params.instructions.weroContact} (réf. ${params.paymentReference})`
    );
  }

  if (params.instructions.externalPot) {
    const safePotUrl = toSafeHttpsUrl(params.instructions.externalPot.url);
    if (safePotUrl) {
      instructionBlocks.push(
        `<div style="margin-top:10px;"><strong>${escapeHtml(params.instructions.externalPot.label)} :</strong> <a href="${escapeHtml(safePotUrl)}">${escapeHtml(safePotUrl)}</a></div>`
      );
      textBlocks.push(
        `${params.instructions.externalPot.label} : ${safePotUrl}`
      );
    }
  }

  if (params.instructions.shippingAddress) {
    const addr = params.instructions.shippingAddress;
    const addrLines = [
      addr.fullName,
      addr.street,
      `${addr.postalCode} ${addr.city}`.trim(),
      addr.country,
      addr.phone ? `Tél : ${addr.phone}` : "",
    ]
      .filter(Boolean)
      .map((l) => escapeHtml(l))
      .join("<br/>");
    instructionBlocks.push(
      `<div style="margin-top:10px;"><strong>Adresse de livraison des parents :</strong><br/>${addrLines}</div>`
    );
    textBlocks.push(
      `Adresse de livraison : ${[addr.fullName, addr.street, `${addr.postalCode} ${addr.city}`.trim(), addr.country].filter(Boolean).join(", ")}`
    );
  }

  const subject = isFull
    ? `Récapitulatif de ta réservation — ${params.listTitle}`
    : `Récapitulatif de ta participation (${formatEur(params.totalAmountEuros)}) — ${params.listTitle}`;

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Merci pour ${escapeHtml(params.childName || "cette fête")} !</p>
    <p style="margin:0 0 14px 0;">
      Ta ${isFull ? "réservation" : `participation de <strong>${escapeHtml(formatEur(params.totalAmountEuros))}</strong>`} sur la liste
      <em>${escapeHtml(params.listTitle)}</em> est bien enregistrée (référence <strong>${escapeHtml(params.paymentReference)}</strong>).
    </p>
    <div style="background:#FAF8F5;border:1px solid #EAE4DC;border-radius:12px;padding:14px 16px;margin:16px 0;">
      <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:#1F4D36;">Détails</div>
      <ul style="margin:8px 0 0 18px;padding:0;font-size:13px;">
        ${allocationsHtml}
      </ul>
      ${instructionBlocks.join("")}
    </div>
    <p style="margin:0 0 14px 0;font-size:12px;color:#525C54;">
      Besoin de modifier ou d&apos;annuler ? Utilise ton lien personnel ci-dessous :
    </p>
    <a href="${escapeHtml(manageUrl)}" style="display:inline-block;background:#1F4D36;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:8px;">
      Gérer ou annuler ma participation →
    </a>
  `;

  const text = `Ta participation sur "${params.listTitle}" est enregistrée (réf. ${params.paymentReference}).
Montant : ${formatEur(params.totalAmountEuros)}
${textBlocks.join("\n")}
Gérer ou annuler : ${manageUrl}`;

  await sendEmailViaConfiguredProvider({
    to: params.toEmail,
    subject,
    html: wrapEmailLayout(
      isFull ? "Réservation confirmée" : "Participation enregistrée",
      "Récapitulatif invité",
      bodyHtml
    ),
    text,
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
    tierName?: string;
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
  const passTitle = params.tierName?.trim() || "Pass Premium";
  const subject = `${passTitle} activé : ${params.listTitle} ✓`;

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Bonjour${parent.fullName ? ` ${escapeHtml(parent.fullName)}` : ""},</p>
    <p style="margin:0 0 14px 0;">
      Ton <strong>${escapeHtml(passTitle)}</strong> (${escapeHtml(formatEur(params.amountEuros))} TTC, paiement unique) est maintenant actif sur la liste
      <em>${escapeHtml(params.listTitle)}</em>.
    </p>
    <div style="background:#FAF8F5;border:1px solid #EAE4DC;border-radius:12px;padding:14px 16px;margin:16px 0;">
      <div style="font-size:13px;font-weight:700;color:#1F4D36;">Fonctionnalités débloquées</div>
      <ul style="margin:8px 0 0 18px;padding:0;font-size:13px;color:#273129;">
        <li>Options activées sur ta liste (${typeof params.giftsCount === "number" ? `${params.giftsCount} cadeau(x) ouvert(s)` : "accès immédiat"})</li>
        <li>Comparateur de boutiques &amp; alertes baisse de prix (avec Radar Prix)</li>
        <li>Thèmes, invitations, carte QR PDF, présences/allergies &amp; mercis (avec Pack Fête)</li>
      </ul>
    </div>
    <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#C65D3B;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:8px;">
      Ouvrir ma liste →
    </a>
  `;

  const text = `Bonjour${parent.fullName ? ` ${parent.fullName}` : ""},
Ton ${passTitle} (${formatEur(params.amountEuros)} TTC) est actif pour la liste "${params.listTitle}".
Voir ta liste : ${dashboardUrl}`;

  await dispatchAndAuditEmail(supabaseAdmin, {
    idempotencyKey:
      params.idempotencyKey ?? `parent_pass_activated:${params.listId}:${passTitle}`,
    eventType: "parent_pass_activated",
    recipientRole: "parent",
    recipientEmail: parent.email,
    subject,
    html: wrapEmailLayout(
      `${passTitle} activé`,
      "Confirmation de service",
      bodyHtml
    ),
    text,
    listId: params.listId,
    giftId: null,
    metadata: {
      amount_euros: params.amountEuros,
      gifts_count: params.giftsCount ?? null,
      tier_name: passTitle,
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
        Bonne nouvelle : le Radar Prix vient de repérer une baisse de prix sur <strong>« ${escapeHtml(params.giftTitle)} »</strong>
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
        Le Radar Prix signale une rupture de stock chez <strong>${escapeHtml(cleanMerchant)}</strong>
        pour <strong>« ${escapeHtml(params.giftTitle)} »</strong> (liste <em>${escapeHtml(params.listTitle)}</em>).
      </p>
      <p style="margin:0 0 16px 0;">
        Jette un œil à ta liste pour voir les autres boutiques en stock avant que tes proches ne commandent.
      </p>
      <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#C65D3B;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:8px;">
        Voir les autres boutiques →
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
      "Radar Prix • Alerte prix",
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

export async function notifyParentRsvpReceived(
  supabaseAdmin: SupabaseClient,
  params: {
    listId: string;
    listTitle: string;
    parentId: string | null;
    rsvpId: string;
    guestName: string;
    guestEmail?: string | null;
    attending: boolean;
    adultsCount: number;
    childrenCount: number;
    allergiesNotes?: string | null;
  }
): Promise<void> {
  if (!params.parentId) return;
  const parent = await resolveParentContact(supabaseAdmin, params.parentId);
  if (!parent.email) return;

  const baseUrl = getAppBaseUrl();
  const dashboardUrl = `${baseUrl}/dashboard?list=${encodeURIComponent(
    params.listId
  )}`;
  const cleanGuest = sanitizePromptText(params.guestName, 80) || "Un proche";
  const cleanAllergies = sanitizePromptText(params.allergiesNotes, 500);
  const statusLabel = params.attending
    ? `Sera présent(e) (${params.adultsCount} adulte(s), ${params.childrenCount} enfant(s))`
    : "Ne pourra malheureusement pas venir";

  const subject = params.attending
    ? `Bonne nouvelle : ${cleanGuest} vient à « ${params.listTitle} » !`
    : `Réponse de ${cleanGuest} pour « ${params.listTitle} »`;

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Bonjour${parent.fullName ? ` ${escapeHtml(parent.fullName)}` : ""},</p>
    <p style="margin:0 0 14px 0;">
      <strong>${escapeHtml(cleanGuest)}</strong>${params.guestEmail ? ` (${escapeHtml(params.guestEmail)})` : ""} vient de répondre à l&apos;invitation pour <em>${escapeHtml(params.listTitle)}</em>.
    </p>
    <div style="background:#EEF5F1;border:1px solid #B7D7C5;border-radius:12px;padding:14px 16px;margin:16px 0;">
      <div style="font-size:13px;font-weight:700;color:#1F4D36;">${escapeHtml(statusLabel)}</div>
      ${
        cleanAllergies
          ? `<div style="margin-top:8px;font-size:13px;color:#1C241E;"><strong>Allergies / remarques :</strong> ${escapeHtml(cleanAllergies)}</div>`
          : ""
      }
    </div>
    <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#1F4D36;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:8px;">
      Voir les réponses →
    </a>
  `;

  const text = `Bonjour${parent.fullName ? ` ${parent.fullName}` : ""},
${cleanGuest} a répondu pour "${params.listTitle}" : ${statusLabel}.${cleanAllergies ? `\nAllergies / remarques : ${cleanAllergies}` : ""}
Voir les réponses : ${dashboardUrl}`;

  await dispatchAndAuditEmail(supabaseAdmin, {
    idempotencyKey: `parent_rsvp:${params.rsvpId}`,
    eventType: "parent_gift_reserved",
    recipientRole: "parent",
    recipientEmail: parent.email,
    subject,
    html: wrapEmailLayout("Nouvelle réponse de présence", "Pack Fête • Présence", bodyHtml),
    text,
    listId: params.listId,
    giftId: null,
    metadata: {
      rsvp_id: params.rsvpId,
      guest_name: cleanGuest,
      attending: params.attending,
      adults_count: params.adultsCount,
      children_count: params.childrenCount,
    },
  });
}

export async function sendGuestThankYouEmail(params: {
  toEmail: string;
  guestName: string;
  listTitle: string;
  listUrl: string;
  thankYouText: string;
}): Promise<DispatchOutcome> {
  const cleanGuest = sanitizePromptText(params.guestName, 80) || "cher proche";
  const subject = `Merci beaucoup ${cleanGuest} ! — ${params.listTitle}`;
  const paragraphsHtml = params.thankYouText
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px 0;">${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`)
    .join("");

  const safeListUrl = toSafeHttpsUrl(params.listUrl) ?? getAppBaseUrl();
  const bodyHtml = `
    ${paragraphsHtml}
    <div style="margin-top:18px;">
      <a href="${escapeHtml(safeListUrl)}" style="display:inline-block;background:#1F4D36;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:10px 18px;border-radius:8px;">
        Revoir la liste de cadeaux →
      </a>
    </div>
  `;

  return sendEmailViaConfiguredProvider({
    to: params.toEmail,
    subject,
    html: wrapEmailLayout(
      `Merci ${cleanGuest}`,
      "Mot de remerciement",
      bodyHtml
    ),
    text: `${params.thankYouText}\n\nVoir la liste : ${safeListUrl}`,
  });
}
