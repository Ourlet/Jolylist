-- =============================================================================
-- Jolylist — Agent 5 : Radar Social (TikTok & Instagram France)
-- =============================================================================
-- File d'attente de vidéos FR à commenter manuellement sans doublon.
-- Accès réservé au serveur / n8n via service_role.
-- =============================================================================

create table if not exists public.social_engagement_queue (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('tiktok', 'instagram')),
  post_url text not null unique,
  creator_handle text,
  title text,
  snippet text,
  suggested_comment text,
  relevance_score integer,
  status text not null default 'pending' check (status in ('pending', 'done', 'skipped')),
  created_at timestamptz not null default now()
);

create index if not exists idx_social_engagement_queue_status_created
  on public.social_engagement_queue (status, created_at desc);

alter table public.social_engagement_queue enable row level security;

revoke all on table public.social_engagement_queue from public, anon, authenticated;
grant all on table public.social_engagement_queue to service_role;
