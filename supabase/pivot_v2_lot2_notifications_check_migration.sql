-- ============================================================================
-- CadeauBot V2 — Lot 2 : Extension de notification_events.event_type
-- Ajoute les 3 types d'événements V2 tout en conservant les 3 types V1
-- pour préserver l'historique existant. Idempotent.
-- ============================================================================

begin;

alter table public.notification_events
  drop constraint if exists notification_events_event_type_check;

alter table public.notification_events
  add constraint notification_events_event_type_check
  check (
    event_type in (
      'parent_proposal_ready',
      'admin_order_ready',
      'parent_order_placed',
      'parent_gift_reserved',
      'parent_pass_activated',
      'parent_price_drop_alert'
    )
  );

commit;
