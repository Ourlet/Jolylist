-- ============================================================================
-- CadeauBot — Lot 4 Polish : Acquittement/Retry Notifications & Sync Email Profil
-- ============================================================================

alter table public.notification_events
  add column if not exists acknowledged_at timestamptz,
  add column if not exists body_html text,
  add column if not exists body_text text;

create index if not exists idx_notification_events_unread
  on public.notification_events (created_at desc)
  where acknowledged_at is null;

-- Synchroniser les profils ayant hérité du placeholder démo avec leur véritable e-mail Auth
update public.profiles p
set email = u.email,
    updated_at = now()
from auth.users u
where p.id = u.id
  and p.email = 'camille.dupont@email.fr'
  and u.email is not null
  and u.email <> p.email;
