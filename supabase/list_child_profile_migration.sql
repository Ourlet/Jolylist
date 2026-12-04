-- =============================================================================
-- Jolylist — Migration Profil Enfant sur `public.lists`
-- =============================================================================
-- À exécuter dans le SQL Editor de Supabase (Production).
-- Persiste le profil enfant utilisé lors de la création de la liste afin de
-- pré-remplir le panneau « Idées cadeaux » sur le tableau de bord.
-- Script idempotent.
-- =============================================================================

alter table public.lists
  add column if not exists child_name text
    check (child_name is null or char_length(child_name) <= 80),
  add column if not exists child_age integer
    check (child_age is null or (child_age >= 0 and child_age <= 18)),
  add column if not exists child_gender text
    check (child_gender is null or child_gender in ('Fille', 'Garçon', 'Neutre')),
  add column if not exists child_passions text[] not null default '{}',
  add column if not exists ai_description text
    check (ai_description is null or char_length(ai_description) <= 400);

alter table public.lists
  drop constraint if exists lists_child_passions_max_len_check;
alter table public.lists
  add constraint lists_child_passions_max_len_check
  check (coalesce(array_length(child_passions, 1), 0) <= 8) not valid;

grant update (
  child_name,
  child_age,
  child_gender,
  child_passions,
  ai_description
) on public.lists to authenticated;
