-- =============================================================================
-- Jolylist — Fondation Base de Données Marketing & SEO (4 Agents n8n)
-- =============================================================================
-- Script idempotent (Postgres 17+ / Supabase) :
--   1. public.seo_gift_guides     (lecture publique published = true, écriture service_role)
--   2. public.growth_opportunities (service_role uniquement)
--   3. public.growth_creatives     (service_role uniquement)
--   4. public.growth_prospects     (service_role uniquement)
-- =============================================================================

-- 1. Guides éditoriaux SEO (/idees-cadeaux & /idees-cadeaux/[slug])
create table if not exists public.seo_gift_guides (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  meta_description text not null,
  h1 text not null,
  intro text not null,
  occasion text not null,
  age_range text not null,
  theme text,
  tips jsonb not null default '[]'::jsonb,
  gift_ideas jsonb not null default '[]'::jsonb,
  faq jsonb not null default '[]'::jsonb,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_seo_gift_guides_published_occasion
  on public.seo_gift_guides (published, occasion, created_at desc);

create index if not exists idx_seo_gift_guides_age_range
  on public.seo_gift_guides (published, age_range);

alter table public.seo_gift_guides enable row level security;

revoke insert, update, delete, truncate, references, trigger
  on table public.seo_gift_guides from public, anon, authenticated;
grant select on table public.seo_gift_guides to anon, authenticated;
grant all on table public.seo_gift_guides to service_role;

drop policy if exists "seo_gift_guides_public_read_published" on public.seo_gift_guides;
create policy "seo_gift_guides_public_read_published"
  on public.seo_gift_guides
  for select
  to anon, authenticated
  using (published = true);

-- 2. Veille communautaire & opportunités (accès service_role uniquement)
create table if not exists public.growth_opportunities (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  community text,
  external_id text unique not null,
  post_url text not null,
  post_title text not null,
  post_excerpt text,
  relevance_score integer not null default 0,
  suggested_reply text,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

create index if not exists idx_growth_opportunities_status_created
  on public.growth_opportunities (status, created_at desc);

alter table public.growth_opportunities enable row level security;

revoke all on table public.growth_opportunities from public, anon, authenticated;
grant all on table public.growth_opportunities to service_role;

-- 3. Créations sociales (Pinterest Pins & Carrousels TikTok/Reels, service_role uniquement)
create table if not exists public.growth_creatives (
  id uuid primary key default gen_random_uuid(),
  format text not null,
  angle text,
  title text not null,
  caption text,
  hashtags text[] not null default '{}'::text[],
  target_url text,
  slides jsonb not null default '[]'::jsonb,
  status text not null default 'draft',
  pinterest_pin_id text,
  created_at timestamptz not null default now()
);

create index if not exists idx_growth_creatives_status_created
  on public.growth_creatives (status, created_at desc);

alter table public.growth_creatives enable row level security;

revoke all on table public.growth_creatives from public, anon, authenticated;
grant all on table public.growth_creatives to service_role;

-- 4. Prospection créateurs / partenaires FR (service_role uniquement)
create table if not exists public.growth_prospects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  platform text not null,
  profile_url text unique not null,
  contact_email text,
  audience_note text,
  recent_hook text,
  draft_subject text,
  draft_message text,
  gmail_draft_id text,
  status text not null default 'draft',
  sent_at timestamptz,
  followup_notified boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_growth_prospects_status_created
  on public.growth_prospects (status, created_at desc);

alter table public.growth_prospects enable row level security;

revoke all on table public.growth_prospects from public, anon, authenticated;
grant all on table public.growth_prospects to service_role;
