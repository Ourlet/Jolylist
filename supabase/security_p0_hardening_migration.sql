-- =============================================================================
-- Jolylist — Migration de durcissement sécurité Lot P0
-- =============================================================================
-- À exécuter dans le SQL Editor de Supabase (Production).
-- Script idempotent couvrant :
--   [C1] Verrouillage SELECT `public.lists` & `public.gifts` (zéro lecture inter-parents ni `anon`)
--   [H2] Correction contournement Pack Fête (`radar_pack` / `theme_preset` / `welcome_message`) + `search_path`
--   [M8] Révocation `UPDATE` direct sur `public.gift_participations` (passage obligatoire par RPC atomique)
--   [H7] Contraintes `CHECK` sur les schémas URL de `public.gifts` (`NOT VALID` pour ne pas bloquer l'existant)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. [C1] Verrouillage SELECT `public.lists` et `public.gifts`
-- Les pages publiques `/liste/[slug]` et `/api/og/liste/[slug]` utilisent déjà
-- `SUPABASE_SERVICE_ROLE_KEY` côté serveur. Aucun client `anon` ni aucun autre
-- parent authentifié ne doit pouvoir lire les lignes d'un tiers via PostgREST.
-- -----------------------------------------------------------------------------
drop policy if exists "Public or owner read lists" on public.lists;
drop policy if exists "Parent selects own lists" on public.lists;
create policy "Parent selects own lists"
  on public.lists for select
  to authenticated
  using ((select auth.uid()) = parent_id);

revoke all on table public.lists from public, anon;
grant select on table public.lists to authenticated;

drop policy if exists "Public or owner read gifts" on public.gifts;
drop policy if exists "Parent selects own gifts" on public.gifts;
create policy "Parent selects own gifts"
  on public.gifts for select
  to authenticated
  using (
    exists (
      select 1
      from public.lists l
      where l.id = gifts.list_id
        and l.parent_id = (select auth.uid())
    )
  );

revoke all on table public.gifts from public, anon;
grant select on table public.gifts to authenticated;

-- -----------------------------------------------------------------------------
-- 2. [H2] Consolidation colonnes Pack Fête + privilèges + trigger anti-bypass
-- -----------------------------------------------------------------------------
alter table public.lists
  add column if not exists theme_preset text not null default 'classic'
    check (theme_preset in ('classic', 'starry', 'pastel', 'festive', 'adventure')),
  add column if not exists welcome_message text
    check (welcome_message is null or char_length(welcome_message) <= 400);

revoke update on table public.lists from authenticated;
grant update (
  title,
  occasion,
  event_date,
  status,
  shipping_address_json,
  partial_funding_enabled,
  payment_beneficiary,
  payment_iban,
  payment_bic,
  payment_twint_phone,
  payment_wero_contact,
  external_pot_url,
  external_pot_label,
  share_shipping_on_reserve,
  theme_style,
  theme_preset,
  welcome_message,
  cover_image_url,
  event_time,
  event_location,
  rsvp_enabled,
  invitation_text,
  updated_at
) on public.lists to authenticated;

alter policy "Parent inserts own lists"
  on public.lists
  to authenticated
  with check (
    (select auth.uid()) = parent_id
    and bonus_savings_cents = 0
    and is_premium = false
    and premium_unlocked_at is null
    and premium_tier = 'free'
    and premium_paid_at is null
    and premium_stripe_session_id is null
    and ai_generations_used = 0
    and ai_curation_count = 0
    and theme_style = 'sage'
    and theme_preset = 'classic'
    and welcome_message is null
    and cover_image_url is null
    and rsvp_enabled = false
    and invitation_text is null
  );

create or replace function public.enforce_list_premium_features()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_has_event_pack boolean;
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  -- Cohérent avec normalizePremiumTier() côté applicatif :
  -- `is_premium` seul ne donne accès au Pack Fête que pour les listes V1 (`premium_tier = 'free'`),
  -- jamais pour un achat `radar_pack` uniquement.
  v_has_event_pack := new.premium_tier in ('event_pack', 'full_pack')
    or (new.premium_tier = 'free' and new.is_premium = true);

  if not v_has_event_pack then
    if new.theme_style is distinct from 'sage'
       and (tg_op = 'INSERT' or new.theme_style is distinct from old.theme_style)
    then
      raise exception 'PASS_REQUIRED: les thèmes visuels sont réservés au Pack Fête'
        using errcode = '42501';
    end if;

    if new.theme_preset is distinct from 'classic'
       and (tg_op = 'INSERT' or new.theme_preset is distinct from old.theme_preset)
    then
      raise exception 'PASS_REQUIRED: les thèmes visuels sont réservés au Pack Fête'
        using errcode = '42501';
    end if;

    if new.welcome_message is not null
       and (tg_op = 'INSERT' or new.welcome_message is distinct from old.welcome_message)
    then
      raise exception 'PASS_REQUIRED: le mot d''accueil personnalisé est réservé au Pack Fête'
        using errcode = '42501';
    end if;

    if new.cover_image_url is not null
       and (tg_op = 'INSERT' or new.cover_image_url is distinct from old.cover_image_url)
    then
      raise exception 'PASS_REQUIRED: l''image de couverture est réservée au Pack Fête'
        using errcode = '42501';
    end if;

    if new.rsvp_enabled = true
       and (tg_op = 'INSERT' or new.rsvp_enabled is distinct from old.rsvp_enabled)
    then
      raise exception 'PASS_REQUIRED: le module RSVP & allergies est réservé au Pack Fête'
        using errcode = '42501';
    end if;

    if new.invitation_text is not null
       and (tg_op = 'INSERT' or new.invitation_text is distinct from old.invitation_text)
    then
      raise exception 'PASS_REQUIRED: le texte d''invitation personnalisé est réservé au Pack Fête'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_lists_enforce_premium_features on public.lists;
create trigger trg_lists_enforce_premium_features
  before insert or update of
    theme_style,
    theme_preset,
    welcome_message,
    cover_image_url,
    rsvp_enabled,
    invitation_text
  on public.lists
  for each row execute function public.enforce_list_premium_features();

-- -----------------------------------------------------------------------------
-- 3. [M8] Révocation UPDATE direct sur `public.gift_participations`
-- Toutes les mutations passent côté serveur par `update_participation_status_atomic`.
-- -----------------------------------------------------------------------------
revoke update on table public.gift_participations from authenticated;
drop policy if exists "Parent updates participations of own lists" on public.gift_participations;

-- -----------------------------------------------------------------------------
-- 4. [H7] Contraintes schémas URL sûrs sur `public.gifts` (NOT VALID)
-- Appliquées immédiatement à toute nouvelle insertion/mise à jour sans bloquer
-- d'éventuelles lignes historiques lors du déploiement.
-- -----------------------------------------------------------------------------
alter table public.gifts
  drop constraint if exists gifts_external_url_scheme_check;
alter table public.gifts
  add constraint gifts_external_url_scheme_check
  check (
    external_url is null
    or (char_length(external_url) <= 2048 and external_url ~* '^https://[^\s]+$')
  ) not valid;

alter table public.gifts
  drop constraint if exists gifts_image_url_scheme_check;
alter table public.gifts
  add constraint gifts_image_url_scheme_check
  check (
    image_url is null
    or (
      char_length(image_url) <= 2048
      and (
        image_url ~* '^https://[^\s]+$'
        or image_url ~ '^/images/[a-zA-Z0-9._-]+$'
      )
    )
  ) not valid;
