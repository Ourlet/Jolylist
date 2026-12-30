export type AnalyticsEventName =
  | "cta_create_list"
  | "ideas_generated"
  | "gift_added"
  | "list_published"
  | "list_shared"
  | "pass_modal_opened"
  | "pass_checkout_started"
  | "pass_activated"
  | "gift_drawer_opened"
  | "gift_reserved"
  | "gift_pledged"
  | "merchant_click"
  | "rsvp_submitted"
  | "guide_item_selected"
  | "guide_bulk_select"
  | "guide_selection_cta_clicked"
  | "guide_selection_saved";

export type PassModalSource =
  | "header"
  | "radar_paywall"
  | "event_paywall"
  | "banner";

export type AnalyticsEventData = Record<
  string,
  string | number | boolean | undefined
>;

declare global {
  interface Window {
    umami?: {
      track: (
        eventName: string,
        data?: Record<string, string | number | boolean>
      ) => void;
    };
  }
}

/**
 * Envoie un événement Umami strictement anonyme côté navigateur.
 * Silencieux si Umami est absent ou bloqué par un bloqueur de contenu.
 */
export function trackEvent(
  eventName: AnalyticsEventName,
  data?: AnalyticsEventData
): void {
  if (typeof window === "undefined") return;

  try {
    const umami = window.umami;
    if (!umami || typeof umami.track !== "function") return;

    if (!data) {
      umami.track(eventName);
      return;
    }

    const cleanData: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) {
        cleanData[key] = value;
      }
    }

    if (Object.keys(cleanData).length > 0) {
      umami.track(eventName, cleanData);
    } else {
      umami.track(eventName);
    }
  } catch {
    // Silencieux : ne jamais bloquer la navigation ni les formulaires
  }
}
