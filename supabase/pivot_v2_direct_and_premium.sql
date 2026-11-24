-- =============================================================================
-- CadeauBot V2 — Lot 1 : Participations directes au parent, RSVP, Packs Premium
-- =============================================================================
-- Base gratuite :
--   - Liste IA (1 génération gratuite) + réservation anti-doublon
--   - Participation partielle activable par le parent avec paiement DIRECT
--     (IBAN / QR SEPA / Suisse / Twint / Wero ou lien cagnotte externe)
-- Monétisation :
--   - Affiliation marchande sur les liens sortants (`outbound_clicks`)
--   - Packs Premium paiement unique Stripe :
--     * `event_pack` (Pack Fête : thèmes, couverture, texte invitation, RSVP)
--     * `radar_pack` (Radar Prix IA : générations & comparateur illimités + veille 06h)
--     * `full_pack`  (Pack Complet)
--
-- Migration idempotente. Conserve `ledger_entries` et `contributions` (historique V1).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Évolutions de public.lists
-- -----------------------------------------------------------------------------
alter table public.lists
  add column if not exists partial_funding_enabled boolean not null default false,
  add column if not exists payment_beneficiary text,
  add column if not exists payment_iban text,
  add column if not exists payment_bic text,
  add column if not exists payment_twint_phone text,
  add column if not exists payment_wero_contact text,
  add column if not exists external_pot_url text,
  add column if not exists external_pot_label text,
  add column if not exists share_shipping_on_reserve boolean not null default false,
  add column if not exists premium_tier text not null default 'free',
  add column if not exists premium_paid_at timestamptz,
  add column if not exists premium_stripe_session_id text,
  add column if not exists ai_curation_count integer not null default 0,
  add column if not exists theme_style text not null default 'sage',
  add column if not exists cover_image_url text,
  add column if not exists event_time text,
  add column if not exists event_location text,
  add column if not exists rsvp_enabled boolean not null default false,
  add column if not exists invitation_text text,
  add column if not exists theme_preset text not null default 'classic',
  add column if not exists welcome_message text;

-- Synchronisation idempotente avec les colonnes V2 existantes (`is_premium`, `ai_generations_used`)
update public.lists
set premium_tier = case
      when is_premium = true and premium_tier = 'free' then 'full_pack'
      else premium_tier
    end,
    premium_paid_at = coalesce(premium_paid_at, premium_unlocked_at),
    ai_curation_count = greatest(ai_curation_count, coalesce(ai_generations_used, 0))
where (is_premium = true and premium_tier = 'free')
   or (premium_unlocked_at is not null and premium_paid_at is null)
   or ai_curation_count < coalesce(ai_generations_used, 0);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.lists'::regclass and conname = 'lists_premium_tier_check'
  ) then
    alter table public.lists
      add constraint lists_premium_tier_check
      check (premium_tier in ('free', 'radar_pack', 'event_pack', 'full_pack'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.lists'::regclass and conname = 'lists_ai_curation_count_check'
  ) then
    alter table public.lists
      add constraint lists_ai_curation_count_check check (ai_curation_count >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.lists'::regclass and conname = 'lists_external_pot_url_check'
  ) then
    alter table public.lists
      add constraint lists_external_pot_url_check check (
        external_pot_url is null
        or (char_length(external_pot_url) <= 500 and external_pot_url ~* '^https://[^\s]+$')
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.lists'::regclass and conname = 'lists_cover_image_url_check'
  ) then
    alter table public.lists
      add constraint lists_cover_image_url_check check (
        cover_image_url is null
        or cover_image_url ~ '^https://[^\s]+$'
        or cover_image_url ~ '^/images/[a-zA-Z0-9._-]+$'
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.lists'::regclass and conname = 'lists_payment_lengths_check'
  ) then
    alter table public.lists
      add constraint lists_payment_lengths_check check (
        (payment_beneficiary is null or char_length(payment_beneficiary) <= 120)
        and (payment_iban is null or char_length(payment_iban) <= 42)
        and (payment_bic is null or char_length(payment_bic) <= 16)
        and (payment_twint_phone is null or char_length(payment_twint_phone) <= 30)
        and (payment_wero_contact is null or char_length(payment_wero_contact) <= 120)
        and (external_pot_label is null or char_length(external_pot_label) <= 80)
        and char_length(theme_style) <= 40
        and (event_time is null or char_length(event_time) <= 32)
        and (event_location is null or char_length(event_location) <= 240)
        and (invitation_text is null or char_length(invitation_text) <= 2000)
      );
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Évolutions de public.gifts
-- -----------------------------------------------------------------------------
alter table public.gifts
  add column if not exists compared_offers_json jsonb not null default '[]'::jsonb,
  add column if not exists offers_updated_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.gifts'::regclass and conname = 'gifts_compared_offers_json_check'
  ) then
    alter table public.gifts
      add constraint gifts_compared_offers_json_check
      check (jsonb_typeof(compared_offers_json) = 'array');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.gifts'::regclass and conname = 'gifts_funded_cents_check'
  ) then
    alter table public.gifts
      add constraint gifts_funded_cents_check check (funded_cents >= 0);
  end if;
end $$;

alter table public.gifts drop constraint if exists gifts_status_check;
alter table public.gifts alter column status set default 'available';
alter table public.gifts
  add constraint gifts_status_check
  check (status in ('available', 'funding', 'reserved', 'funded', 'purchased'));

-- -----------------------------------------------------------------------------
-- 3. Table public.gift_participations (promesses directes + réservations)
-- -----------------------------------------------------------------------------
create table if not exists public.gift_participations (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  gift_id uuid not null references public.gifts (id) on delete cascade,
  participation_type text not null check (
    participation_type in ('full_reservation', 'partial_pledge')
  ),
  guest_name text not null check (char_length(btrim(guest_name)) between 1 and 80),
  guest_email text check (guest_email is null or char_length(guest_email) <= 254),
  guest_message text check (guest_message is null or char_length(guest_message) <= 500),
  amount_cents integer not null check (amount_cents > 0),
  payment_method text not null check (
    payment_method in ('direct_purchase', 'bank_transfer', 'twint_wero', 'external_pot')
  ),
  payment_reference text not null check (char_length(btrim(payment_reference)) between 1 and 80),
  status text not null default 'pledged' check (
    status in ('pledged', 'confirmed_by_parent', 'purchased', 'cancelled')
  ),
  cancel_token_hash text not null check (cancel_token_hash ~ '^[0-9a-f]{64}$'),
  thank_you_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gift_participations_list_id
  on public.gift_participations (list_id, created_at desc);

create index if not exists idx_gift_participations_gift_id
  on public.gift_participations (gift_id, status);

create index if not exists idx_gift_participations_cancel_token
  on public.gift_participations (cancel_token_hash);

create unique index if not exists idx_gift_participations_active_full_unique
  on public.gift_participations (gift_id)
  where participation_type = 'full_reservation'
    and status in ('pledged', 'confirmed_by_parent', 'purchased');

alter table public.gift_participations enable row level security;

drop policy if exists "Parent reads participations of own lists" on public.gift_participations;
create policy "Parent reads participations of own lists"
  on public.gift_participations
  for select
  to authenticated
  using (
    exists (
      select 1 from public.lists l
      where l.id = gift_participations.list_id
        and l.parent_id = (select auth.uid())
    )
  );

drop policy if exists "Parent updates participations of own lists" on public.gift_participations;
create policy "Parent updates participations of own lists"
  on public.gift_participations
  for update
  to authenticated
  using (
    exists (
      select 1 from public.lists l
      where l.id = gift_participations.list_id
        and l.parent_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.lists l
      where l.id = gift_participations.list_id
        and l.parent_id = (select auth.uid())
    )
  );

revoke all on table public.gift_participations from public, anon, authenticated;
-- `anon` n'a aucun SELECT direct ; le parent authentifié ne lit jamais `cancel_token_hash`.
grant select (
  id,
  list_id,
  gift_id,
  participation_type,
  guest_name,
  guest_email,
  guest_message,
  amount_cents,
  payment_method,
  payment_reference,
  status,
  thank_you_sent_at,
  created_at,
  updated_at
) on public.gift_participations to authenticated;
grant update (status, thank_you_sent_at, updated_at) on public.gift_participations to authenticated;
grant select, insert, update, delete on table public.gift_participations to service_role;

-- -----------------------------------------------------------------------------
-- 4. Table public.event_rsvps (Pack Fête : présence & allergies)
-- -----------------------------------------------------------------------------
create table if not exists public.event_rsvps (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  guest_name text not null check (char_length(btrim(guest_name)) between 1 and 80),
  guest_email text check (guest_email is null or char_length(guest_email) <= 254),
  attending boolean not null,
  adults_count integer not null default 1 check (adults_count >= 0 and adults_count <= 20),
  children_count integer not null default 1 check (children_count >= 0 and children_count <= 20),
  allergies_notes text check (allergies_notes is null or char_length(allergies_notes) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_event_rsvps_list_id
  on public.event_rsvps (list_id, created_at desc);

alter table public.event_rsvps enable row level security;

drop policy if exists "Parent reads rsvps of own lists" on public.event_rsvps;
create policy "Parent reads rsvps of own lists"
  on public.event_rsvps
  for select
  to authenticated
  using (
    exists (
      select 1 from public.lists l
      where l.id = event_rsvps.list_id
        and l.parent_id = (select auth.uid())
    )
  );

drop policy if exists "Parent deletes rsvps of own lists" on public.event_rsvps;
create policy "Parent deletes rsvps of own lists"
  on public.event_rsvps
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.lists l
      where l.id = event_rsvps.list_id
        and l.parent_id = (select auth.uid())
    )
  );

revoke all on table public.event_rsvps from public, anon, authenticated;
grant select, delete on table public.event_rsvps to authenticated;
grant select, insert, update, delete on table public.event_rsvps to service_role;

-- -----------------------------------------------------------------------------
-- 5. Table public.outbound_clicks (traçage clics affiliés /api/out)
-- -----------------------------------------------------------------------------
create table if not exists public.outbound_clicks (
  id uuid primary key default gen_random_uuid(),
  list_id uuid references public.lists (id) on delete set null,
  gift_id uuid references public.gifts (id) on delete set null,
  actor_role text check (actor_role is null or actor_role in ('guest', 'parent')),
  merchant text not null,
  target_url text not null,
  affiliate_network text,
  created_at timestamptz not null default now()
);

alter table public.outbound_clicks
  add column if not exists actor_role text;

alter table public.outbound_clicks
  alter column affiliate_network drop not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.outbound_clicks'::regclass and conname = 'outbound_clicks_actor_role_check'
  ) then
    alter table public.outbound_clicks
      add constraint outbound_clicks_actor_role_check
      check (actor_role is null or actor_role in ('guest', 'parent'));
  end if;
end $$;

create index if not exists idx_outbound_clicks_created_at on public.outbound_clicks (created_at desc);
create index if not exists idx_outbound_clicks_merchant on public.outbound_clicks (merchant);
create index if not exists idx_outbound_clicks_list_id on public.outbound_clicks (list_id);
create index if not exists idx_outbound_clicks_gift_id on public.outbound_clicks (gift_id);

alter table public.outbound_clicks enable row level security;

drop policy if exists "Outbound clicks closed to clients" on public.outbound_clicks;
create policy "Outbound clicks closed to clients"
  on public.outbound_clicks
  for all
  to anon, authenticated
  using (false)
  with check (false);

revoke all on table public.outbound_clicks from public, anon, authenticated;
grant select, insert on table public.outbound_clicks to service_role;

-- -----------------------------------------------------------------------------
-- 6. Table public.product_price_cache (cache mutualisé 24h, service_role only)
-- -----------------------------------------------------------------------------
create table if not exists public.product_price_cache (
  normalized_key text primary key,
  title text,
  compared_offers_json jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.product_price_cache
  add column if not exists normalized_key text,
  add column if not exists title text,
  add column if not exists compared_offers_json jsonb not null default '[]'::jsonb,
  add column if not exists cache_key text,
  add column if not exists normalized_title text,
  add column if not exists offers_json jsonb not null default '[]'::jsonb,
  add column if not exists best_price_cents integer;

-- `cache_key` peut être la clé primaire existante : on laisse sa contrainte telle
-- quelle et le trigger `BEFORE INSERT OR UPDATE` ci-dessous la renseigne toujours
-- depuis `normalized_key` (et réciproquement).
alter table public.product_price_cache
  alter column normalized_title drop not null;

update public.product_price_cache
set normalized_key = coalesce(normalized_key, cache_key),
    cache_key = coalesce(cache_key, normalized_key),
    title = coalesce(title, normalized_title),
    normalized_title = coalesce(normalized_title, title),
    compared_offers_json = case
      when compared_offers_json = '[]'::jsonb and offers_json is not null then offers_json
      else compared_offers_json
    end,
    offers_json = case
      when offers_json = '[]'::jsonb and compared_offers_json is not null then compared_offers_json
      else offers_json
    end;

create unique index if not exists idx_product_price_cache_normalized_key
  on public.product_price_cache (normalized_key);

create unique index if not exists idx_product_price_cache_cache_key
  on public.product_price_cache (cache_key);

create index if not exists idx_product_price_cache_updated_at
  on public.product_price_cache (updated_at desc);

create or replace function public.sync_product_price_cache_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.normalized_key is null and new.cache_key is not null then
    new.normalized_key := new.cache_key;
  elsif new.cache_key is null and new.normalized_key is not null then
    new.cache_key := new.normalized_key;
  end if;

  if new.title is null and new.normalized_title is not null then
    new.title := new.normalized_title;
  elsif new.normalized_title is null and new.title is not null then
    new.normalized_title := new.title;
  end if;

  if tg_op = 'INSERT' then
    if coalesce(jsonb_array_length(new.offers_json), 0) > 0
       and coalesce(jsonb_array_length(new.compared_offers_json), 0) = 0 then
      new.compared_offers_json := new.offers_json;
    elsif coalesce(jsonb_array_length(new.compared_offers_json), 0) > 0
       and coalesce(jsonb_array_length(new.offers_json), 0) = 0 then
      new.offers_json := new.compared_offers_json;
    end if;
  else
    if new.offers_json is distinct from old.offers_json
       and new.compared_offers_json is not distinct from old.compared_offers_json then
      new.compared_offers_json := new.offers_json;
    elsif new.compared_offers_json is distinct from old.compared_offers_json
       and new.offers_json is not distinct from old.offers_json then
      new.offers_json := new.compared_offers_json;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_product_price_cache_sync_columns on public.product_price_cache;
create trigger trg_product_price_cache_sync_columns
  before insert or update on public.product_price_cache
  for each row execute function public.sync_product_price_cache_columns();

alter table public.product_price_cache enable row level security;

drop policy if exists "Price cache closed to clients" on public.product_price_cache;
create policy "Price cache closed to clients"
  on public.product_price_cache
  for all
  to anon, authenticated
  using (false)
  with check (false);

revoke all on table public.product_price_cache from public, anon, authenticated;
grant select, insert, update, delete on table public.product_price_cache to service_role;

-- -----------------------------------------------------------------------------
-- 7. Privilèges colonnes, RLS INSERT & trigger Pack Fête sur public.lists
-- -----------------------------------------------------------------------------
-- `anon` NE PEUT JAMAIS lire `payment_iban`, `payment_bic`, `payment_twint_phone`,
-- `payment_wero_contact`, `external_pot_url`, `shipping_address_json` ni
-- `premium_stripe_session_id` en requête directe.
revoke all on table public.lists from public, anon;
grant select (
  id,
  slug,
  parent_id,
  child_id,
  title,
  occasion,
  event_date,
  status,
  bonus_savings_cents,
  created_at,
  updated_at,
  is_premium,
  share_shipping_on_reserve,
  partial_funding_enabled,
  payment_beneficiary,
  external_pot_label,
  premium_tier,
  theme_style,
  cover_image_url,
  event_time,
  event_location,
  rsvp_enabled,
  invitation_text
) on public.lists to anon;

grant select on table public.lists to authenticated;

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
  cover_image_url,
  event_time,
  event_location,
  rsvp_enabled,
  invitation_text,
  updated_at
) on public.lists to authenticated;

-- À l'insertion, le parent peut activer ses options gratuites (paiement direct /
-- lien externe), mais ne peut forger ni statut Premium ni quota IA ni bonus.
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
  );

-- Les options Pack Fête (`theme_style <> 'sage'`, `cover_image_url`, `rsvp_enabled`,
-- `invitation_text`) nécessitent `event_pack` / `full_pack` (ou `is_premium = true`).
-- `external_pot_url` et les coordonnées de paiement direct sont désormais gratuits.
create or replace function public.enforce_list_premium_features()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_has_event_pack boolean;
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  v_has_event_pack := new.is_premium = true
    or new.premium_tier in ('event_pack', 'full_pack');

  if not v_has_event_pack then
    if new.theme_style is distinct from 'sage'
       and (tg_op = 'INSERT' or new.theme_style is distinct from old.theme_style)
    then
      raise exception 'PASS_REQUIRED: les thèmes visuels sont réservés au Pack Fête'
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
  before insert or update of theme_style, cover_image_url, rsvp_enabled, invitation_text on public.lists
  for each row execute function public.enforce_list_premium_features();

-- -----------------------------------------------------------------------------
-- 8. RPC atomiques SECURITY DEFINER (service_role uniquement)
-- -----------------------------------------------------------------------------

-- 8.1 Enregistrement atomique d'une réservation complète ou promesse partielle (Waterfall)
create or replace function public.record_direct_participation_atomic(
  p_list_id uuid,
  p_gift_id uuid,
  p_participation_type text,
  p_guest_name text,
  p_guest_email text,
  p_guest_message text,
  p_amount_cents integer,
  p_payment_method text,
  p_payment_reference text,
  p_cancel_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_list public.lists%rowtype;
  v_target public.gifts%rowtype;
  v_gift public.gifts%rowtype;
  v_type text := lower(btrim(coalesce(p_participation_type, '')));
  v_method text := lower(btrim(coalesce(p_payment_method, '')));
  v_name text := btrim(coalesce(p_guest_name, ''));
  v_email text := nullif(btrim(coalesce(p_guest_email, '')), '');
  v_message text := nullif(btrim(coalesce(p_guest_message, '')), '');
  v_ref text := btrim(coalesce(p_payment_reference, ''));
  v_remaining integer;
  v_need integer;
  v_alloc integer;
  v_new_funded integer;
  v_new_status text;
  v_part_id uuid;
  v_primary_id uuid;
  v_allocations jsonb := '[]'::jsonb;
  v_target_amount integer;
begin
  if v_type not in ('full_reservation', 'partial_pledge') then
    return jsonb_build_object('ok', false, 'code', 'INVALID_TYPE',
      'error', 'Type de participation invalide.');
  end if;

  if v_method not in ('direct_purchase', 'bank_transfer', 'twint_wero', 'external_pot') then
    return jsonb_build_object('ok', false, 'code', 'INVALID_METHOD',
      'error', 'Mode de paiement invalide.');
  end if;

  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT',
      'error', 'Le prénom doit contenir entre 1 et 80 caractères.');
  end if;

  if v_email is not null and char_length(v_email) > 254 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT',
      'error', 'Adresse e-mail trop longue.');
  end if;

  if v_message is not null and char_length(v_message) > 500 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT',
      'error', 'Le message ne peut pas dépasser 500 caractères.');
  end if;

  if char_length(v_ref) < 1 or char_length(v_ref) > 80 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT',
      'error', 'Référence de paiement invalide.');
  end if;

  if p_cancel_token_hash is null or p_cancel_token_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT',
      'error', 'Jeton d''annulation invalide.');
  end if;

  select * into v_list from public.lists where id = p_list_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'LIST_NOT_FOUND',
      'error', 'Liste introuvable.');
  end if;

  if v_list.status is distinct from 'active' then
    return jsonb_build_object('ok', false, 'code', 'LIST_INACTIVE',
      'error', 'Cette liste n''est pas ouverte aux participations.');
  end if;

  -- Verrouillage déterministe de tous les cadeaux de la liste pour éviter tout deadlock Waterfall
  perform 1
  from public.gifts
  where list_id = p_list_id
  order by position asc, id asc
  for update;

  select * into v_target
  from public.gifts
  where id = p_gift_id and list_id = p_list_id;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'GIFT_NOT_FOUND',
      'error', 'Cadeau introuvable sur cette liste.');
  end if;

  -- Cas 1 : Réservation complète anti-doublon (cadeau disponible sans financement partiel)
  if v_type = 'full_reservation' then
    if v_target.status <> 'available' or coalesce(v_target.funded_cents, 0) > 0 then
      return jsonb_build_object('ok', false, 'code', 'GIFT_UNAVAILABLE',
        'error', 'Ce cadeau n''est plus disponible en réservation complète.');
    end if;

    v_target_amount := case
      when p_amount_cents is not null and p_amount_cents > 0 then p_amount_cents
      else v_target.price_cents
    end;

    begin
      insert into public.gift_participations (
        list_id, gift_id, participation_type, guest_name, guest_email,
        guest_message, amount_cents, payment_method, payment_reference,
        status, cancel_token_hash
      ) values (
        p_list_id, v_target.id, 'full_reservation', v_name, v_email,
        v_message, v_target_amount, v_method, v_ref,
        'pledged', p_cancel_token_hash
      )
      returning id into v_part_id;
    exception when unique_violation then
      return jsonb_build_object('ok', false, 'code', 'GIFT_UNAVAILABLE',
        'error', 'Ce cadeau vient d''être réservé par un autre proche.');
    end;

    update public.gifts
    set status = 'reserved', updated_at = now()
    where id = v_target.id;

    return jsonb_build_object(
      'ok', true,
      'participation_type', 'full_reservation',
      'primary_participation_id', v_part_id,
      'allocations', jsonb_build_array(
        jsonb_build_object(
          'participation_id', v_part_id,
          'gift_id', v_target.id,
          'gift_title', v_target.title,
          'allocated_cents', v_target_amount,
          'gift_status', 'reserved'
        )
      ),
      'overflow_cents', 0
    );
  end if;

  -- Cas 2 : Promesse de participation partielle (paiement direct au parent + Waterfall)
  if v_list.partial_funding_enabled is distinct from true then
    return jsonb_build_object('ok', false, 'code', 'PARTIAL_FUNDING_DISABLED',
      'error', 'La participation partielle n''est pas activée sur cette liste.');
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_AMOUNT',
      'error', 'Le montant de la participation doit être positif.');
  end if;

  if v_target.status in ('reserved', 'purchased') then
    return jsonb_build_object('ok', false, 'code', 'GIFT_UNAVAILABLE',
      'error', 'Ce cadeau est déjà réservé ou offert en intégralité.');
  end if;

  v_remaining := p_amount_cents;

  -- 2a. Allouer en priorité sur le cadeau ciblé s'il lui manque un reste à financer
  v_need := greatest(0, v_target.price_cents - coalesce(v_target.funded_cents, 0));
  v_alloc := least(v_remaining, v_need);

  if v_alloc > 0 then
    v_new_funded := coalesce(v_target.funded_cents, 0) + v_alloc;
    v_new_status := case when v_new_funded >= v_target.price_cents then 'funded' else 'funding' end;

    update public.gifts
    set funded_cents = v_new_funded, status = v_new_status, updated_at = now()
    where id = v_target.id;

    insert into public.gift_participations (
      list_id, gift_id, participation_type, guest_name, guest_email,
      guest_message, amount_cents, payment_method, payment_reference,
      status, cancel_token_hash
    ) values (
      p_list_id, v_target.id, 'partial_pledge', v_name, v_email,
      v_message, v_alloc, v_method, v_ref,
      'pledged', p_cancel_token_hash
    )
    returning id into v_part_id;

    v_primary_id := v_part_id;
    v_remaining := v_remaining - v_alloc;
    v_allocations := v_allocations || jsonb_build_object(
      'participation_id', v_part_id,
      'gift_id', v_target.id,
      'gift_title', v_target.title,
      'allocated_cents', v_alloc,
      'gift_status', v_new_status
    );
  end if;

  -- 2b. Waterfall automatique sur les cadeaux ouverts suivants si un excédent subsiste
  if v_remaining > 0 then
    for v_gift in
      select *
      from public.gifts
      where list_id = p_list_id
        and id <> v_target.id
        and status in ('available', 'funding')
        and funded_cents < price_cents
      order by position asc, id asc
    loop
      exit when v_remaining <= 0;
      v_need := greatest(0, v_gift.price_cents - coalesce(v_gift.funded_cents, 0));
      v_alloc := least(v_remaining, v_need);
      continue when v_alloc <= 0;

      v_new_funded := coalesce(v_gift.funded_cents, 0) + v_alloc;
      v_new_status := case when v_new_funded >= v_gift.price_cents then 'funded' else 'funding' end;

      update public.gifts
      set funded_cents = v_new_funded, status = v_new_status, updated_at = now()
      where id = v_gift.id;

      insert into public.gift_participations (
        list_id, gift_id, participation_type, guest_name, guest_email,
        guest_message, amount_cents, payment_method, payment_reference,
        status, cancel_token_hash
      ) values (
        p_list_id, v_gift.id, 'partial_pledge', v_name, v_email,
        v_message, v_alloc, v_method, v_ref,
        'pledged', p_cancel_token_hash
      )
      returning id into v_part_id;

      v_primary_id := coalesce(v_primary_id, v_part_id);
      v_remaining := v_remaining - v_alloc;
      v_allocations := v_allocations || jsonb_build_object(
        'participation_id', v_part_id,
        'gift_id', v_gift.id,
        'gift_title', v_gift.title,
        'allocated_cents', v_alloc,
        'gift_status', v_new_status
      );
    end loop;
  end if;

  -- 2c. Si toute la liste est déjà à 100 %, rattacher le surplus au cadeau ciblé
  --     pour préserver l'égalité sum(gift_participations) == sum(gifts.funded_cents).
  if v_remaining > 0 then
    select * into v_target from public.gifts where id = p_gift_id;
    v_new_funded := coalesce(v_target.funded_cents, 0) + v_remaining;

    update public.gifts
    set funded_cents = v_new_funded, status = 'funded', updated_at = now()
    where id = v_target.id;

    insert into public.gift_participations (
      list_id, gift_id, participation_type, guest_name, guest_email,
      guest_message, amount_cents, payment_method, payment_reference,
      status, cancel_token_hash
    ) values (
      p_list_id, v_target.id, 'partial_pledge', v_name, v_email,
      v_message, v_remaining, v_method, v_ref,
      'pledged', p_cancel_token_hash
    )
    returning id into v_part_id;

    v_primary_id := coalesce(v_primary_id, v_part_id);
    v_allocations := v_allocations || jsonb_build_object(
      'participation_id', v_part_id,
      'gift_id', v_target.id,
      'gift_title', v_target.title,
      'allocated_cents', v_remaining,
      'gift_status', 'funded',
      'is_overflow', true
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'participation_type', 'partial_pledge',
    'primary_participation_id', v_primary_id,
    'allocations', v_allocations,
    'overflow_cents', greatest(0, v_remaining)
  );
end;
$$;

-- 8.2 Changement d'état atomique d'une participation (parent ou invité via jeton)
create or replace function public.update_participation_status_atomic(
  p_participation_id uuid,
  p_new_status text,
  p_cancel_token_hash text,
  p_parent_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text := lower(btrim(coalesce(p_new_status, '')));
  v_part public.gift_participations%rowtype;
  v_gift public.gifts%rowtype;
  v_list_parent uuid;
  v_is_parent boolean;
  v_is_guest boolean;
  v_target_part_ids uuid[];
  v_affected_gift_ids uuid[];
  v_gid uuid;
  v_new_funded_cents integer;
  v_has_purchased boolean;
  v_has_full_active boolean;
  v_new_gift_status text;
  v_primary_gift_status text;
  v_primary_gift_funded integer;
  v_updated_gifts jsonb := '[]'::jsonb;
begin
  if v_status not in ('confirmed_by_parent', 'purchased', 'cancelled') then
    return jsonb_build_object('ok', false, 'code', 'INVALID_STATUS',
      'error', 'Statut cible invalide.');
  end if;

  select * into v_part
  from public.gift_participations
  where id = p_participation_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'PARTICIPATION_NOT_FOUND',
      'error', 'Participation introuvable.');
  end if;

  select parent_id into v_list_parent
  from public.lists
  where id = v_part.list_id;

  v_is_parent := p_parent_id is not null and p_parent_id = v_list_parent;
  v_is_guest := p_cancel_token_hash is not null and p_cancel_token_hash = v_part.cancel_token_hash;

  if not (v_is_parent or v_is_guest) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN',
      'error', 'Vous n''êtes pas autorisé à modifier cette participation.');
  end if;

  if v_status = 'confirmed_by_parent' and not v_is_parent then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN',
      'error', 'Seul le parent peut confirmer la réception du règlement.');
  end if;

  if v_status = 'purchased'
     and not v_is_parent
     and v_part.participation_type <> 'full_reservation' then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN',
      'error', 'Seul le parent peut marquer un cadeau financé à plusieurs comme acheté.');
  end if;

  if v_part.status = v_status then
    select * into v_gift from public.gifts where id = v_part.gift_id;
    return jsonb_build_object(
      'ok', true,
      'already', true,
      'actor', case when v_is_parent then 'parent' else 'guest' end,
      'participation_id', v_part.id,
      'gift_id', v_gift.id,
      'list_id', v_part.list_id,
      'participation_status', v_part.status,
      'gift_status', v_gift.status,
      'gift_funded_cents', v_gift.funded_cents,
      'updated_gifts', jsonb_build_array(
        jsonb_build_object(
          'gift_id', v_gift.id,
          'gift_status', v_gift.status,
          'gift_funded_cents', v_gift.funded_cents
        )
      )
    );
  end if;

  if v_part.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'code', 'ALREADY_CANCELLED',
      'error', 'Cette participation a déjà été annulée.');
  end if;

  -- Pour cancelled et confirmed_by_parent, propager à toutes les allocations sœurs (Waterfall)
  if v_status in ('cancelled', 'confirmed_by_parent') then
    select coalesce(array_agg(id order by created_at, id), array[v_part.id])
    into v_target_part_ids
    from public.gift_participations
    where list_id = v_part.list_id
      and payment_reference = v_part.payment_reference
      and cancel_token_hash = v_part.cancel_token_hash
      and status <> 'cancelled';
  else
    v_target_part_ids := array[v_part.id];
  end if;

  perform 1
  from public.gift_participations
  where id = any(v_target_part_ids)
  order by id asc
  for update;

  select coalesce(array_agg(distinct gift_id), array[v_part.gift_id])
  into v_affected_gift_ids
  from public.gift_participations
  where id = any(v_target_part_ids);

  perform 1
  from public.gifts
  where id = any(v_affected_gift_ids)
  order by position asc, id asc
  for update;

  update public.gift_participations
  set status = v_status, updated_at = now()
  where id = any(v_target_part_ids);

  -- Recalcul complet de chaque cadeau impacté (principal + cadeaux financés en Waterfall)
  for v_gid in
    select g.id
    from public.gifts g
    where g.id = any(v_affected_gift_ids)
    order by g.position asc, g.id asc
  loop
    select * into v_gift from public.gifts where id = v_gid;

    select
      coalesce(sum(amount_cents) filter (
        where participation_type = 'partial_pledge' and status <> 'cancelled'
      ), 0),
      exists (
        select 1 from public.gift_participations gp2
        where gp2.gift_id = v_gid and gp2.status = 'purchased'
      ),
      exists (
        select 1 from public.gift_participations gp3
        where gp3.gift_id = v_gid
          and gp3.participation_type = 'full_reservation'
          and gp3.status in ('pledged', 'confirmed_by_parent', 'purchased')
      )
    into v_new_funded_cents, v_has_purchased, v_has_full_active
    from public.gift_participations
    where gift_id = v_gid;

    if v_has_purchased then
      v_new_gift_status := 'purchased';
    elsif v_has_full_active then
      v_new_gift_status := 'reserved';
    elsif v_new_funded_cents >= v_gift.price_cents then
      v_new_gift_status := 'funded';
    elsif v_new_funded_cents > 0 then
      v_new_gift_status := 'funding';
    else
      v_new_gift_status := 'available';
    end if;

    update public.gifts
    set funded_cents = v_new_funded_cents,
        status = v_new_gift_status,
        updated_at = now()
    where id = v_gid;

    if v_gid = v_part.gift_id then
      v_primary_gift_status := v_new_gift_status;
      v_primary_gift_funded := v_new_funded_cents;
    end if;

    v_updated_gifts := v_updated_gifts || jsonb_build_object(
      'gift_id', v_gid,
      'gift_status', v_new_gift_status,
      'gift_funded_cents', v_new_funded_cents
    );
  end loop;

  return jsonb_build_object(
    'ok', true,
    'already', false,
    'actor', case when v_is_parent then 'parent' else 'guest' end,
    'participation_id', v_part.id,
    'gift_id', v_part.gift_id,
    'list_id', v_part.list_id,
    'participation_status', v_status,
    'gift_status', coalesce(v_primary_gift_status, 'available'),
    'gift_funded_cents', coalesce(v_primary_gift_funded, 0),
    'updated_gifts', v_updated_gifts
  );
end;
$$;

revoke all on function public.record_direct_participation_atomic(
  uuid, uuid, text, text, text, text, integer, text, text, text
) from public, anon, authenticated;

revoke all on function public.update_participation_status_atomic(
  uuid, text, text, uuid
) from public, anon, authenticated;

grant execute on function public.record_direct_participation_atomic(
  uuid, uuid, text, text, text, text, integer, text, text, text
) to service_role;

grant execute on function public.update_participation_status_atomic(
  uuid, text, text, uuid
) to service_role;

commit;
