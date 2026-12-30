-- Socle de pilotage des agents SEO/GEO & tableau de bord /admin/seo
-- Idempotent, RLS activé (accès serveur via service_role uniquement).

create table if not exists public.seo_agent_runs (
  id uuid primary key default gen_random_uuid(),
  agent_slug text not null,
  agent_source text not null default 'antigravity'
    check (agent_source in ('antigravity', 'n8n', 'script')),
  status text not null default 'success'
    check (status in ('running', 'success', 'warning', 'error')),
  summary text not null,
  items_processed integer not null default 0,
  metrics jsonb not null default '{}'::jsonb,
  artifacts jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_seo_agent_runs_created_at
  on public.seo_agent_runs (created_at desc);

create index if not exists idx_seo_agent_runs_agent_created
  on public.seo_agent_runs (agent_slug, created_at desc);

alter table public.seo_agent_runs enable row level security;

drop policy if exists "seo_agent_runs_service_role_all" on public.seo_agent_runs;
create policy "seo_agent_runs_service_role_all"
  on public.seo_agent_runs
  for all
  to service_role
  using (true)
  with check (true);

create table if not exists public.seo_content_backlog (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  target_query text not null,
  page_type text not null default 'guide-pratique'
    check (page_type in ('guide-pratique', 'modele-de-liste', 'comparatif-neutre')),
  event_type text not null default 'generaliste',
  market text not null default 'FR/CH/BE',
  priority text not null default 'P1'
    check (priority in ('P0', 'P1', 'P2')),
  status text not null default 'idea'
    check (status in ('idea', 'briefed', 'draft', 'published', 'archived')),
  assigned_agent text not null default 'redaction-seo-geo',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_seo_content_backlog_status_priority
  on public.seo_content_backlog (status, priority, created_at desc);

alter table public.seo_content_backlog enable row level security;

drop policy if exists "seo_content_backlog_service_role_all" on public.seo_content_backlog;
create policy "seo_content_backlog_service_role_all"
  on public.seo_content_backlog
  for all
  to service_role
  using (true)
  with check (true);

-- Seed initial (5 sujets P0/P1 issus du plan 12 semaines)
insert into public.seo_content_backlog (
  slug, title, target_query, page_type, event_type, market, priority, status, assigned_agent, notes
) values
  (
    'modele-liste-naissance-minimaliste-15-essentiels',
    'Modèle liste de naissance minimaliste : les 15 essentiels sans superflu',
    'modèle liste de naissance minimaliste',
    'modele-de-liste',
    'naissance',
    'FR/CH/BE',
    'P0',
    'idea',
    'redaction-seo-geo',
    'Regrouper par tranche de budget (< 25 €/CHF, 25–60 €/CHF, > 60 €/CHF) avec ItemList JSON-LD et CTA création de liste.'
  ),
  (
    'liste-cadeaux-sans-frais-cagnotte-virement-direct',
    'Recevoir des participations cadeaux sans frais de cagnotte (virement direct)',
    'liste de cadeaux gratuite sans commission cagnotte',
    'guide-pratique',
    'generaliste',
    'FR/CH/BE',
    'P0',
    'idea',
    'redaction-seo-geo',
    'Expliquer clairement le modèle 0 % commission via virement direct (SEPA, Wero, TWINT) sans jamais promettre de cagnotte intégrée.'
  ),
  (
    'comparatif-liste-cadeaux-universelle-jolylist-mesenvies-kadolog',
    'Jolylist vs MesEnvies vs Kadolog : quelle liste de cadeaux choisir ?',
    'comparatif liste de naissance universelle sans frais',
    'comparatif-neutre',
    'generaliste',
    'FR/CH/BE',
    'P0',
    'idea',
    'redaction-seo-geo',
    'Tableau comparatif neutre et honnête (universalité, frais, compte invité, virement direct vs cagnotte intégrée).'
  ),
  (
    'liste-noel-familiale-sans-doublon-methode',
    'Liste de Noël familiale sans doublon : la méthode simple pour éviter le chaos WhatsApp',
    'liste de noel familiale sans doublon sans compte',
    'guide-pratique',
    'noel',
    'FR/CH/BE',
    'P1',
    'idea',
    'redaction-seo-geo',
    'Mettre en avant la réservation en 1 clic sans création de compte pour les grands-parents.'
  ),
  (
    'liste-anniversaire-enfant-grands-parents-sans-compte',
    'Organiser une liste d''anniversaire enfant facile pour les grands-parents',
    'liste anniversaire enfant sans compte invités',
    'guide-pratique',
    'anniversaire',
    'FR/CH/BE',
    'P1',
    'idea',
    'redaction-seo-geo',
    'Inclure checklist d''organisation, timing d''envoi et exemples de messages WhatsApp prêts à copier.'
  )
on conflict (slug) do nothing;
