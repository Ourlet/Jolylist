"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarHeart,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Heart,
  Loader2,
  Lock,
  Mail,
  Pencil,
  Printer,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import { JolylistLogo } from "@/components/JolylistLogo";
import { QrCodeSvg } from "@/components/QrCodeSvg";
import { trackEvent, type PassModalSource } from "@/lib/analytics";
import {
  LIST_THEMES,
  resolveListTheme,
  type ListThemePreset,
} from "@/lib/list-themes";
import { hasEventPackAccess, type PaidPremiumTier } from "@/lib/payment-direct";
import {
  fetchListRsvpsForParent,
  generateInvitationForList,
  generateThankYouForParticipation,
  type RsvpSummary,
  type SupabaseParentList,
  type SupabaseRsvpItem,
  updateParentListSettings,
} from "@/lib/supabase";
import { cn, formatEuro, formatEventDateFr } from "@/lib/utils";

type StudioThemeStyle = "sage" | "terracotta" | "cosmos" | "pastel";

function mapPresetToThemeStyle(preset: ListThemePreset): StudioThemeStyle {
  if (preset === "starry") return "cosmos";
  if (preset === "pastel") return "pastel";
  if (preset === "festive" || preset === "adventure") return "terracotta";
  return "sage";
}

interface EventPackStudioProps {
  list: SupabaseParentList;
  isDemo?: boolean;
  onDemoChange?: (updated: SupabaseParentList) => void;
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
  onOpenUpgradePass: (
    reason?: string,
    preferredTier?: PaidPremiumTier,
    source?: PassModalSource
  ) => void;
}

/**
 * Tiroir « Pack Fête » (Opportunité 1) :
 * - Studio Invitation (thème, heure/lieu, texte IA, QR code, Print PDF, Copier WhatsApp)
 * - Suivi RSVP & Allergies
 * - Remerciements IA (copie WhatsApp & envoi e-mail si `guest_email`)
 */
function resolveInitialPreset(list: SupabaseParentList): ListThemePreset {
  if (list.themePreset && LIST_THEMES.some((t) => t.id === list.themePreset)) {
    return list.themePreset;
  }
  if (list.themeStyle === "cosmos") return "starry";
  if (list.themeStyle === "pastel") return "pastel";
  if (list.themeStyle === "terracotta") return "festive";
  return "classic";
}

export function EventPackStudio({
  list,
  isDemo = false,
  onDemoChange,
  onRefresh,
  onNotice,
  onOpenUpgradePass,
}: EventPackStudioProps) {
  const hasEventPack = hasEventPackAccess(list.premiumTier, list.isPremium);

  const [themePreset, setThemePreset] = useState<ListThemePreset>(() =>
    resolveInitialPreset(list)
  );
  const themeStyle = mapPresetToThemeStyle(themePreset);
  const [eventTime, setEventTime] = useState(list.eventTime ?? "");
  const [eventLocation, setEventLocation] = useState(list.eventLocation ?? "");
  const [invitationText, setInvitationText] = useState(
    list.invitationText ?? ""
  );
  const [rsvpEnabled, setRsvpEnabled] = useState(list.rsvpEnabled);
  const [generatingInvite, setGeneratingInvite] = useState(false);
  const [savingStudio, setSavingStudio] = useState(false);
  const [copiedWhatsapp, setCopiedWhatsapp] = useState(false);
  const [showEditInvitation, setShowEditInvitation] = useState(false);

  // RSVP state
  const [rsvpLoading, setRsvpLoading] = useState(false);
  const [rsvps, setRsvps] = useState<SupabaseRsvpItem[]>([]);
  const [rsvpSummary, setRsvpSummary] = useState<RsvpSummary | null>(null);

  // Remerciements IA state
  const [thankYouTexts, setThankYouTexts] = useState<Record<string, string>>(
    {}
  );
  const [thankYouBusyId, setThankYouBusyId] = useState<string | null>(null);
  const [copiedThankId, setCopiedThankId] = useState<string | null>(null);
  const [origin, setOrigin] = useState("https://jolylist.com");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const frameId = window.requestAnimationFrame(() => {
      setOrigin(window.location.origin);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, []);

  const publicListUrl = `${origin}/liste/${encodeURIComponent(list.slug)}`;

  useEffect(() => {
    if (isDemo || !hasEventPack) return;
    let active = true;
    const timerId = window.setTimeout(() => {
      if (!active) return;
      setRsvpLoading(true);
      void fetchListRsvpsForParent(list.id).then((res) => {
        if (!active) return;
        setRsvpLoading(false);
        if (res.ok) {
          setRsvps(res.rsvps);
          setRsvpSummary(res.summary);
        }
      });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timerId);
    };
  }, [list.id, hasEventPack, isDemo]);

  const activeTheme = resolveListTheme(themePreset);

  const handleGenerateInvitation = async () => {
    if (!hasEventPack) {
      onOpenUpgradePass(
        "Débloque les invitations prêtes à envoyer et la carte QR imprimable avec le Pack Fête (7,90 €).",
        "event_pack",
        "event_paywall"
      );
      return;
    }

    if (isDemo && onDemoChange) {
      const sample = `Tu es chaleureusement invité(e) à célébrer ${list.title} !\n\n🕒 ${eventTime || "14h30"} • 📍 ${eventLocation || "À la maison"}\n\nConfirme ta présence et découvre les idées cadeaux ici :\n${publicListUrl}`;
      setInvitationText(sample);
      onDemoChange({
        ...list,
        themePreset,
        themeStyle,
        eventTime,
        eventLocation,
        invitationText: sample,
      });
      onNotice("Texte d'invitation généré (aperçu démo) ✓");
      return;
    }

    setGeneratingInvite(true);
    const res = await generateInvitationForList(list.id, {
      eventTime: eventTime.trim() || undefined,
      eventLocation: eventLocation.trim() || undefined,
    });
    setGeneratingInvite(false);

    if (!res.ok) {
      if (res.code === "PREMIUM_EVENT_PACK_REQUIRED") {
        onOpenUpgradePass(res.error, "event_pack", "event_paywall");
      } else {
        onNotice(res.error || "Impossible de générer l'invitation.");
      }
      return;
    }

    if (res.invitationText) {
      setInvitationText(res.invitationText);
    }
    onNotice("Invitation générée et sauvegardée ✓");
    await onRefresh();
  };

  const handleSaveStudioSettings = async () => {
    if (!hasEventPack) {
      onOpenUpgradePass(
        "Les réglages d'invitation et de suivi des présences sont inclus dans le Pack Fête (7,90 €).",
        "event_pack",
        "event_paywall"
      );
      return;
    }

    if (isDemo && onDemoChange) {
      onDemoChange({
        ...list,
        themePreset,
        themeStyle,
        eventTime: eventTime.trim() || null,
        eventLocation: eventLocation.trim() || null,
        rsvpEnabled,
        invitationText: invitationText.trim() || null,
      });
      setShowEditInvitation(false);
      onNotice("Infos de la fête enregistrées (démo) ✓");
      return;
    }

    setSavingStudio(true);
    const res = await updateParentListSettings(list.id, {
      themePreset,
      themeStyle,
      eventTime: eventTime.trim() || null,
      eventLocation: eventLocation.trim() || null,
      rsvpEnabled,
      invitationText: invitationText.trim() || null,
    });
    setSavingStudio(false);

    if (!res.ok) {
      if (res.code === "PASS_REQUIRED") {
        onOpenUpgradePass(res.error, "event_pack", "event_paywall");
      } else {
        onNotice(res.error || "Impossible d'enregistrer les informations de la fête.");
      }
      return;
    }

    setShowEditInvitation(false);
    onNotice("Infos de la fête enregistrées ✓");
    await onRefresh();
  };

  const handlePrintCard = () => {
    if (!hasEventPack) {
      onOpenUpgradePass(
        "La carte d'invitation PDF avec QR code est incluse dans le Pack Fête (7,90 €).",
        "event_pack",
        "event_paywall"
      );
      return;
    }
    if (typeof window === "undefined") return;
    document.body.classList.add("printing-invitation");
    const cleanup = () => {
      document.body.classList.remove("printing-invitation");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    trackEvent("list_shared", { channel: "pdf_qr" });
    window.print();
    window.setTimeout(cleanup, 1500);
  };

  const handleCopyWhatsapp = async () => {
    if (!hasEventPack) {
      onOpenUpgradePass(
        "Le partage WhatsApp de l'invitation est inclus dans le Pack Fête (7,90 €).",
        "event_pack",
        "event_paywall"
      );
      return;
    }
    const content =
      invitationText.trim() ||
      `Coucou ! Voici l'invitation pour ${list.title}${eventTime ? ` (${eventTime})` : ""}${eventLocation ? ` à ${eventLocation}` : ""} : ${publicListUrl}`;
    try {
      await navigator.clipboard.writeText(content);
      trackEvent("list_shared", { channel: "whatsapp" });
      setCopiedWhatsapp(true);
      window.setTimeout(() => setCopiedWhatsapp(false), 2500);
    } catch {
      onNotice("Copie impossible depuis ce navigateur.");
    }
  };

  const handleGenerateThankYou = async (
    participationId: string,
    sendEmail: boolean
  ) => {
    if (!hasEventPack) {
      onOpenUpgradePass(
        "Les petits mots de remerciement personnalisés sont inclus dans le Pack Fête (7,90 €).",
        "event_pack",
        "event_paywall"
      );
      return;
    }
    if (isDemo) {
      const part = list.participations.find((p) => p.id === participationId);
      setThankYouTexts((prev) => ({
        ...prev,
        [participationId]: `Un grand merci ${part?.guestName || "pour ton geste"} pour cette belle attention à l'occasion de ${list.title} ! On a vraiment hâte de te voir très vite.`,
      }));
      onNotice("Message de remerciement généré (démo) ✓");
      return;
    }

    setThankYouBusyId(participationId);
    const res = await generateThankYouForParticipation({
      listId: list.id,
      participationId,
      sendEmail,
      customText: sendEmail ? thankYouTexts[participationId] : undefined,
    });
    setThankYouBusyId(null);

    if (res.thankYouText) {
      setThankYouTexts((prev) => ({
        ...prev,
        [participationId]: res.thankYouText!,
      }));
    }

    if (!res.ok) {
      if (res.code === "PREMIUM_EVENT_PACK_REQUIRED") {
        onOpenUpgradePass(res.error, "event_pack", "event_paywall");
      } else {
        onNotice(res.error || "Impossible de générer ce remerciement.");
      }
      return;
    }

    if (sendEmail && res.emailSent) {
      onNotice("E-mail de remerciement envoyé ✓");
      await onRefresh();
    } else if (sendEmail && res.emailError) {
      onNotice(res.emailError);
    } else {
      onNotice("Merci personnalisé prêt à copier ✓");
    }
  };

  const activeParticipations = list.participations.filter(
    (p) => p.status !== "cancelled"
  );

  const isEventConfigured = Boolean(
    hasEventPack &&
      (invitationText.trim() || eventTime.trim() || eventLocation.trim())
  );

  const printableCardElement = (
    <div
      className={cn(
        "printable-invitation-card min-w-0 max-w-full overflow-hidden flex flex-col justify-between gap-4 rounded-2xl border p-4 shadow-sm sm:p-5",
        activeTheme.bannerClass
      )}
    >
      <div className="min-w-0">
        <span
          className={cn(
            "inline-block max-w-full break-words rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
            activeTheme.badgeClass
          )}
        >
          {list.occasion}
          {list.eventDate ? ` • ${formatEventDateFr(list.eventDate)}` : ""}
        </span>
        <h4
          className={cn(
            "mt-2 break-words font-serif text-lg font-bold leading-snug",
            activeTheme.titleClass
          )}
        >
          {list.title}
        </h4>
        {(eventTime || eventLocation) && (
          <p
            className={cn(
              "mt-1 break-words text-[11px] opacity-85",
              activeTheme.textClass
            )}
          >
            {eventTime ? `🕒 ${eventTime}` : ""}
            {eventTime && eventLocation ? " • " : ""}
            {eventLocation ? `📍 ${eventLocation}` : ""}
          </p>
        )}
        <p
          className={cn(
            "mt-3 whitespace-pre-line break-words text-xs leading-relaxed opacity-90",
            activeTheme.textClass
          )}
        >
          {invitationText.trim() ||
            "Ton carton d'invitation apparaîtra ici avec le QR code vers la liste."}
        </p>
      </div>

      <div className="flex min-w-0 max-w-full flex-col items-start gap-3 rounded-xl bg-white/90 p-3 text-ink sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 w-full flex-1 space-y-1.5">
          <JolylistLogo size="sm" />
          <p className="text-[11px] font-bold text-forest-ink">
            Scanne pour voir la liste &amp; confirmer
          </p>
          <p className="break-all text-[10px] text-muted">{publicListUrl}</p>
        </div>
        <QrCodeSvg
          value={publicListUrl}
          size={84}
          label={`QR Code vers ${list.title}`}
          className="shrink-0 rounded-md border border-cream-dark"
        />
      </div>
    </div>
  );

  const invitationEditorBlock = (
    <div className="grid min-w-0 max-w-full gap-4 lg:grid-cols-12">
      <div className="min-w-0 max-w-full space-y-3 lg:col-span-7">
        <div>
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-muted">
            1. Thème de la carte &amp; détails
          </span>
          <div className="flex flex-wrap gap-1.5">
            {LIST_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setThemePreset(t.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold transition",
                  themePreset === t.id
                    ? "border-forest bg-forest text-white"
                    : "border-cream-dark bg-white text-ink hover:border-forest/50"
                )}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/60"
                  style={{ backgroundColor: t.swatchPrimary }}
                />
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <input
            id={`studio-event-time-${list.id}`}
            name="eventTime"
            type="text"
            value={eventTime}
            onChange={(e) => setEventTime(e.target.value)}
            placeholder="Heure (ex : 14h30 – 17h30)"
            className="w-full min-w-0 rounded-lg border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest"
          />
          <input
            id={`studio-event-location-${list.id}`}
            name="eventLocation"
            type="text"
            value={eventLocation}
            onChange={(e) => setEventLocation(e.target.value)}
            placeholder="Lieu (ex : 12 rue Victor Hugo, Lyon)"
            className="w-full min-w-0 rounded-lg border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest"
          />
        </div>

        <div className="flex flex-col items-start gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-ink">
            <input
              id={`studio-rsvp-enabled-${list.id}`}
              name="rsvpEnabled"
              type="checkbox"
              checked={rsvpEnabled}
              onChange={(e) => setRsvpEnabled(e.target.checked)}
              className="h-4 w-4 shrink-0 rounded accent-forest"
            />
            <span>Activer le formulaire RSVP &amp; allergies pour les invités</span>
          </label>

          <button
            type="button"
            disabled={generatingInvite}
            onClick={() => void handleGenerateInvitation()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-terracotta px-3 py-2 text-[11px] font-bold text-white hover:opacity-95 disabled:opacity-60 sm:w-auto sm:py-1.5"
          >
            {generatingInvite ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : !hasEventPack ? (
              <Lock className="h-3.5 w-3.5" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Rédiger une invitation pour moi
          </button>
        </div>

        <textarea
          id={`studio-invitation-text-${list.id}`}
          name="invitationText"
          rows={4}
          maxLength={2000}
          value={invitationText}
          onChange={(e) => setInvitationText(e.target.value)}
          placeholder="Clique sur « Rédiger une invitation pour moi » ou écris ton propre texte..."
          className="w-full min-w-0 rounded-lg border border-cream-dark bg-white px-3 py-2 text-xs outline-none focus:border-forest"
        />

        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
          <button
            type="button"
            disabled={savingStudio}
            onClick={() => void handleSaveStudioSettings()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-forest px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {!hasEventPack && <Lock className="h-3.5 w-3.5" />}
            {savingStudio ? "Enregistrement..." : "Enregistrer l'invitation"}
          </button>
          <button
            type="button"
            onClick={() => void handleCopyWhatsapp()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-forest/35 bg-white px-3 py-2 text-xs font-semibold text-forest-ink hover:bg-forest-soft"
          >
            {!hasEventPack ? (
              <>
                <Lock className="h-3.5 w-3.5 text-terracotta" />
                Copier WhatsApp
              </>
            ) : copiedWhatsapp ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copié pour WhatsApp
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copier pour WhatsApp
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handlePrintCard}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cream-dark bg-white px-3 py-2 text-xs font-semibold text-ink hover:border-forest"
          >
            {!hasEventPack ? (
              <Lock className="h-3.5 w-3.5 text-terracotta" />
            ) : (
              <Printer className="h-3.5 w-3.5" />
            )}
            Imprimer / PDF
          </button>
        </div>
      </div>

      {/* Aperçu carte imprimable + QR Code */}
      <div className="min-w-0 max-w-full lg:col-span-5">
        {printableCardElement}
      </div>
    </div>
  );

  const compactReadyInvitationCard = (
    <div className="min-w-0 max-w-full space-y-3 overflow-hidden rounded-xl border border-forest/25 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-forest-soft px-2.5 py-0.5 text-[10px] font-bold text-forest-ink">
              <Check className="h-3 w-3" />
              Invitation prête
            </span>
            <span className="text-[11px] font-semibold text-muted">
              {list.occasion}
              {list.eventDate ? ` • ${formatEventDateFr(list.eventDate)}` : ""}
            </span>
          </div>

          {(eventTime.trim() || eventLocation.trim()) && (
            <p className="break-words text-xs font-semibold text-ink">
              {eventTime.trim() ? `🕒 ${eventTime.trim()}` : ""}
              {eventTime.trim() && eventLocation.trim() ? " • " : ""}
              {eventLocation.trim() ? `📍 ${eventLocation.trim()}` : ""}
            </p>
          )}
        </div>
      </div>

      {invitationText.trim() && (
        <p className="line-clamp-3 whitespace-pre-line break-words rounded-lg border border-cream-dark bg-cream/35 px-3 py-2 text-xs leading-relaxed text-ink">
          {invitationText.trim()}
        </p>
      )}

      <p className="break-all text-[11px] text-muted">
        Lien partagé : <span className="font-mono text-forest-ink">{publicListUrl}</span>
      </p>

      <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <button
          type="button"
          onClick={() => void handleCopyWhatsapp()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-forest px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95"
        >
          {copiedWhatsapp ? (
            <>
              <Check className="h-3.5 w-3.5" />
              Copié pour WhatsApp
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copier pour WhatsApp
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handlePrintCard}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-forest/35 bg-white px-3.5 py-2 text-xs font-semibold text-forest-ink hover:bg-forest-soft"
        >
          <Printer className="h-3.5 w-3.5" />
          Imprimer / PDF
        </button>

        <button
          type="button"
          onClick={() => setShowEditInvitation((prev) => !prev)}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cream-dark bg-cream/40 px-3.5 py-2 text-xs font-semibold text-ink hover:border-forest"
        >
          <Pencil className="h-3.5 w-3.5 text-muted" />
          <span>
            {showEditInvitation
              ? "Masquer le formulaire"
              : "Modifier l'invitation et les infos"}
          </span>
          {showEditInvitation ? (
            <ChevronUp className="h-3.5 w-3.5 text-muted" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-muted" />
          )}
        </button>
      </div>
    </div>
  );

  const rsvpBlock = (
    <div className="min-w-0 max-w-full overflow-hidden rounded-xl border border-cream-dark bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-ink">
          <Users className="h-4 w-4 shrink-0 text-forest" />
          Présences &amp; allergies
        </span>
        {rsvpSummary && (
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
            <span className="rounded-full bg-forest-soft px-2.5 py-0.5 text-forest-ink">
              {rsvpSummary.attendingCount} présent(s)
            </span>
            <span className="rounded-full bg-cream px-2.5 py-0.5 text-ink">
              {rsvpSummary.totalAdults} adulte(s) • {rsvpSummary.totalChildren}{" "}
              enfant(s)
            </span>
            {rsvpSummary.allergies.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-950">
                <AlertTriangle className="h-3 w-3" />
                {rsvpSummary.allergies.length} allergie(s)
              </span>
            )}
          </div>
        )}
      </div>

      {!hasEventPack ? (
        <p className="mt-2 text-muted">
          Active le Pack Fête pour recueillir les présences et allergies
          alimentaires directement en haut de ta liste.
        </p>
      ) : rsvpLoading ? (
        <p className="mt-2 text-muted">Chargement des réponses RSVP...</p>
      ) : rsvps.length === 0 ? (
        <p className="mt-2 text-muted">
          Aucune réponse pour le moment. Tes proches peuvent répondre
          directement depuis le bandeau « Confirmer ma présence » en haut de ta
          liste.
        </p>
      ) : (
        <div className="mt-3 w-full max-w-full overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-xs">
            <thead className="border-b border-cream-dark text-[11px] text-muted">
              <tr>
                <th className="py-1.5 pr-3">Invité</th>
                <th className="py-1.5 pr-3">Statut</th>
                <th className="py-1.5 pr-3">Adultes / Enfants</th>
                <th className="py-1.5">Allergies / Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-dark/60">
              {rsvps.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 pr-3 font-semibold text-ink">
                    {r.guest_name}
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={cn(
                        "whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold",
                        r.attending
                          ? "bg-forest-soft text-forest-ink"
                          : "bg-cream-dark text-muted"
                      )}
                    >
                      {r.attending ? "Vient ✓" : "Absent"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 tabular-nums text-muted">
                    {r.attending
                      ? `${r.adults_count} ad. / ${r.children_count} enf.`
                      : "—"}
                  </td>
                  <td className="py-2 break-words">
                    {r.allergies_notes ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-950">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        {r.allergies_notes}
                      </span>
                    ) : (
                      <span className="text-muted">Aucune</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const thankYouBlock = (
    <div className="min-w-0 max-w-full overflow-hidden rounded-xl border border-cream-dark bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-ink">
          <Heart className="h-4 w-4 shrink-0 text-terracotta" />
          Petits mots de remerciement ({activeParticipations.length})
        </span>
      </div>

      {activeParticipations.length === 0 ? (
        <p className="mt-2 text-muted">
          Dès qu&apos;un proche réserve ou participe à un cadeau, il apparaît
          ici pour que tu puisses lui envoyer un petit mot de merci.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          {activeParticipations.map((p) => {
            const giftTitle =
              list.gifts.find((g) => g.id === p.giftId)?.title || "Cadeau";
            const draftText = thankYouTexts[p.id];
            const isBusy = thankYouBusyId === p.id;
            return (
              <div
                key={p.id}
                className="min-w-0 max-w-full overflow-hidden rounded-xl border border-cream-dark bg-cream/35 p-3"
              >
                <div className="flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <div className="min-w-0 break-words">
                    <span className="font-bold text-ink">{p.guestName}</span>
                    <span className="ml-2 text-[11px] text-muted">
                      {giftTitle} •{" "}
                      {p.participationType === "full_reservation"
                        ? "Cadeau réservé"
                        : formatEuro(p.amountEuros)}
                    </span>
                    {p.thankYouSentAt && (
                      <span className="ml-2 inline-block rounded-full bg-forest-soft px-2 py-0.5 text-[10px] font-bold text-forest-ink">
                        Merci envoyé ✓
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleGenerateThankYou(p.id, false)}
                    className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-forest px-2.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-95 disabled:opacity-50 sm:w-auto"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : !hasEventPack ? (
                      <Lock className="h-3 w-3" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    Générer un merci personnalisé
                  </button>
                </div>

                {draftText && (
                  <div className="mt-2.5 space-y-2">
                    <textarea
                      rows={3}
                      value={draftText}
                      onChange={(e) =>
                        setThankYouTexts((prev) => ({
                          ...prev,
                          [p.id]: e.target.value,
                        }))
                      }
                      className="w-full min-w-0 rounded-lg border border-cream-dark bg-white px-2.5 py-1.5 text-xs outline-none focus:border-forest"
                    />
                    <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(draftText);
                          setCopiedThankId(p.id);
                          window.setTimeout(() => setCopiedThankId(null), 2000);
                        }}
                        className="inline-flex items-center justify-center gap-1 rounded-md border border-cream-dark bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:border-forest sm:py-1"
                      >
                        {copiedThankId === p.id ? (
                          <>
                            <Check className="h-3 w-3 text-forest" />
                            Copié !
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copier WhatsApp
                          </>
                        )}
                      </button>

                      {p.guestEmail ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleGenerateThankYou(p.id, true)
                          }
                          className="inline-flex items-center justify-center gap-1 break-all rounded-md bg-terracotta px-2.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-95 disabled:opacity-50 sm:py-1"
                        >
                          <Send className="h-3 w-3 shrink-0" />
                          <span>Envoyer par e-mail ({p.guestEmail})</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                          <Mail className="h-3 w-3 shrink-0" />
                          Pas d&apos;e-mail laissé par ce proche (copie le texte
                          pour WhatsApp ou SMS)
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="min-w-0 max-w-full space-y-5 overflow-hidden rounded-xl border border-amber-300/70 bg-cream/35 p-3.5 text-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-dark pb-3">
        <div className="min-w-0 flex-1">
          <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-forest-ink">
            <CalendarHeart className="h-4 w-4 shrink-0 text-terracotta" />
            Pack Fête
          </span>
          <p className="mt-0.5 text-[11px] text-muted">
            Textes d&apos;invitation, carte PDF avec QR code, suivi des
            présences/allergies et petits mots de merci.
          </p>
        </div>

        {!hasEventPack && (
          <button
            type="button"
            onClick={() =>
              onOpenUpgradePass(
                "Débloque les invitations prêtes à envoyer, la carte PDF avec QR code, le suivi des présences et les mots de merci.",
                "event_pack",
                "event_paywall"
              )
            }
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-terracotta px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-95 sm:w-auto"
          >
            <Lock className="h-3 w-3" />
            Débloquer Pack Fête (7,90 €)
          </button>
        )}
      </div>

      {isEventConfigured ? (
        <>
          {rsvpBlock}
          {compactReadyInvitationCard}
          {showEditInvitation ? (
            invitationEditorBlock
          ) : (
            <div className="hidden print:block">{printableCardElement}</div>
          )}
        </>
      ) : (
        <>
          {invitationEditorBlock}
          {rsvpBlock}
        </>
      )}

      {thankYouBlock}
    </div>
  );
}
