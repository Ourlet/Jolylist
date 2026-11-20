-- ============================================================================
-- CadeauBot V2 — Pivot Freemium + Pass Liste Magique + Affiliation  (LOT 1)
-- Référence : PRD_V2_FREEMIUM_AFFILIATION.md, section 4
--
-- Idempotent : peut être rejoué sans erreur.
-- Ne supprime AUCUNE ancienne table/vue/fonction comptable V1 (lecture froide).
--
-- ATTENTION : cette migration change la contrainte gifts.status
-- ('funding'|'funded'|'agent_checking'|'purchased' -> 'available'|'reserved'|'purchased').
-- Le code V1 (branche main / tag v1-mvp-backup) n'est PAS compatible avec une
-- base ayant reçu cette migration. À appliquer sur la base de la V2 uniquement.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Évolutions de public.lists
-- ----------------------------------------------------------------------------
alter table public.lists
  add column if not exists is_premium boolean not null default false,
  add column if not exists premium_unlocked_at timestamptz,
  add column if not exists ai_generations_used integer not null default 0,
  add column if not exists external_pot_url text,
  add column if not exists share_shipping_on_reserve boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.lists'::regclass and conname = 'lists_ai_generations_used_check'
  ) then
    alter table public.lists
      add constraint lists_ai_generations_used_check check (ai_generations_used >= 0);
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
end $$;

-- ----------------------------------------------------------------------------
-- 2. Évolutions de public.gifts
-- ----------------------------------------------------------------------------
alter table public.gifts
  add column if not exists compared_offers_json jsonb not null default '[]'::jsonb,
  add column if not exists offers_updated_at timestamptz,
  add column if not exists best_price_cents integer;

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
    where conrelid = 'public.gifts'::regclass and conname = 'gifts_best_price_cents_check'
  ) then
    alter table public.gifts
      add constraint gifts_best_price_cents_check
      check (best_price_cents is null or best_price_cents > 0);
  end if;
end $$;

-- Nouveau cycle de vie : available -> reserved -> purchased
alter table public.gifts drop constraint if exists gifts_status_check;

update public.gifts
set status = 'available',
    updated_at = now()
where status in ('funding', 'funded', 'agent_checking');

alter table public.gifts alter column status set default 'available';

alter table public.gifts
  add constraint gifts_status_check
  check (status in ('available', 'reserved', 'purchased'));

-- ----------------------------------------------------------------------------
-- 3. Nouvelles tables
-- ----------------------------------------------------------------------------

-- 3.1 Réservations anti-doublon (invités sans compte)
create table if not exists public.gift_reservations (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  gift_id uuid not null references public.gifts (id) on delete cascade,
  guest_name text not null check (char_length(btrim(guest_name)) between 1 and 60),
  guest_message text check (guest_message is null or char_length(guest_message) <= 500),
  selected_merchant text check (selected_merchant is null or char_length(selected_merchant) <= 120),
  status text not null default 'reserved' check (status in ('reserved', 'purchased', 'cancelled')),
  cancel_token_hash text not null check (cancel_token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_gift_reservations_active_unique
  on public.gift_reservations (gift_id)
  where status in ('reserved', 'purchased');

create index if not exists idx_gift_reservations_list_id
  on public.gift_reservations (list_id);

alter table public.gift_reservations enable row level security;

drop policy if exists "Parent reads reservations of own lists" on public.gift_reservations;
create policy "Parent reads reservations of own lists"
  on public.gift_reservations
  for select
  to authenticated
  using (
    exists (
      select 1 from public.lists l
      where l.id = gift_reservations.list_id
        and l.parent_id = (select auth.uid())
    )
  );

revoke all on table public.gift_reservations from public, anon, authenticated;
-- Le hash du jeton d'annulation n'est jamais lisible côté client.
grant select (
  id, list_id, gift_id, guest_name, guest_message, selected_merchant,
  status, created_at, updated_at
) on public.gift_reservations to authenticated;
grant select, insert, update on table public.gift_reservations to service_role;

-- 3.2 Ventes de services numériques CadeauBot (Pass + pourboires)
create table if not exists public.digital_sales (
  id uuid primary key default gen_random_uuid(),
  sale_type text not null check (sale_type in ('list_pass', 'guest_tip')),
  parent_id uuid references public.profiles (id) on delete set null,
  list_id uuid references public.lists (id) on delete set null,
  gift_id uuid references public.gifts (id) on delete set null,
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'eur',
  stripe_session_id text not null unique,
  stripe_payment_intent_id text,
  stripe_fee_cents integer,
  net_cents integer,
  status text not null default 'paid' check (status in ('paid', 'refunded', 'disputed')),
  waived_withdrawal_right boolean not null default false,
  created_at timestamptz not null default now(),
  refunded_at timestamptz
);

create index if not exists idx_digital_sales_list_id on public.digital_sales (list_id);
create index if not exists idx_digital_sales_payment_intent
  on public.digital_sales (stripe_payment_intent_id);
create index if not exists idx_digital_sales_created_at on public.digital_sales (created_at desc);

alter table public.digital_sales enable row level security;

drop policy if exists "Digital sales closed to clients" on public.digital_sales;
create policy "Digital sales closed to clients"
  on public.digital_sales
  for all
  to anon, authenticated
  using (false)
  with check (false);

revoke all on table public.digital_sales from public, anon, authenticated;
grant select, insert, update on table public.digital_sales to service_role;

-- 3.3 Clics sortants affiliés
create table if not exists public.outbound_clicks (
  id uuid primary key default gen_random_uuid(),
  list_id uuid references public.lists (id) on delete set null,
  gift_id uuid references public.gifts (id) on delete set null,
  merchant text not null,
  target_url text not null,
  affiliate_network text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_outbound_clicks_created_at on public.outbound_clicks (created_at desc);
create index if not exists idx_outbound_clicks_merchant on public.outbound_clicks (merchant);
create index if not exists idx_outbound_clicks_list_id on public.outbound_clicks (list_id);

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

-- 3.4 Cache mutualisé des comparatifs de prix (TTL 24 h appliqué côté serveur)
create table if not exists public.product_price_cache (
  cache_key text primary key,
  normalized_title text not null,
  offers_json jsonb not null,
  best_price_cents integer check (best_price_cents is null or best_price_cents > 0),
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_price_cache_updated_at
  on public.product_price_cache (updated_at desc);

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

-- ----------------------------------------------------------------------------
-- 4. Privilèges colonne & RLS (lists / gifts)
-- ----------------------------------------------------------------------------

-- Lecture : colonnes publiques nécessaires à la vue Invité (jamais d'adresse).
grant select (is_premium, external_pot_url, share_shipping_on_reserve)
  on public.lists to anon, authenticated;
-- Lecture réservée au parent connecté (quota IA, date d'activation du Pass).
grant select (ai_generations_used, premium_unlocked_at)
  on public.lists to authenticated;

-- Écriture : le parent peut régler 2 nouveaux champs, jamais le statut Premium.
revoke update on public.lists from authenticated;
grant update (
  title,
  occasion,
  event_date,
  status,
  shipping_address_json,
  external_pot_url,
  share_shipping_on_reserve,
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
    and ai_generations_used = 0
    and external_pot_url is null
  );

-- external_pot_url est réservé au Pass : un client authentifié ne peut pas
-- (ré)écrire ce champ tant que la liste n'est pas Premium. Les appels
-- service_role / SQL (auth.uid() nul) ne sont pas concernés.
create or replace function public.enforce_list_premium_features()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (select auth.uid()) is not null
     and new.external_pot_url is not null
     and new.is_premium = false
     and (tg_op = 'INSERT' or new.external_pot_url is distinct from old.external_pot_url)
  then
    raise exception 'PASS_REQUIRED: le lien de cagnotte externe est réservé au Pass Liste Magique'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_lists_enforce_premium_features on public.lists;
create trigger trg_lists_enforce_premium_features
  before insert or update of external_pot_url on public.lists
  for each row execute function public.enforce_list_premium_features();

-- Un parent ne peut créer un cadeau que "disponible" et sans offres falsifiées.
alter policy "Parent inserts gifts in own lists"
  on public.gifts
  to authenticated
  with check (
    funded_cents = 0
    and status = 'available'
    and compared_offers_json = '[]'::jsonb
    and offers_updated_at is null
    and best_price_cents is null
    and exists (
      select 1 from public.lists l
      where l.id = gifts.list_id
        and l.parent_id = (select auth.uid())
    )
  );

-- ----------------------------------------------------------------------------
-- 5. RPC atomiques (SECURITY DEFINER, service_role uniquement)
-- ----------------------------------------------------------------------------

-- 5.1 Réservation anti-doublon
create or replace function public.reserve_gift_atomic(
  p_gift_id uuid,
  p_guest_name text,
  p_guest_message text,
  p_selected_merchant text,
  p_cancel_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gift public.gifts%rowtype;
  v_list_status text;
  v_name text := btrim(coalesce(p_guest_name, ''));
  v_message text := nullif(btrim(coalesce(p_guest_message, '')), '');
  v_merchant text := nullif(btrim(coalesce(p_selected_merchant, '')), '');
  v_reservation_id uuid;
begin
  if char_length(v_name) < 1 or char_length(v_name) > 60 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT',
      'error', 'Le prénom doit contenir entre 1 et 60 caractères.');
  end if;
  if v_message is not null and char_length(v_message) > 500 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT',
      'error', 'Le message ne peut pas dépasser 500 caractères.');
  end if;
  if v_merchant is not null and char_length(v_merchant) > 120 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT',
      'error', 'Nom de marchand trop long.');
  end if;
  if p_cancel_token_hash is null or p_cancel_token_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT',
      'error', 'Jeton d''annulation invalide.');
  end if;

  select * into v_gift from public.gifts where id = p_gift_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'GIFT_NOT_FOUND',
      'error', 'Cadeau introuvable.');
  end if;

  select status into v_list_status from public.lists where id = v_gift.list_id;
  if v_list_status is distinct from 'active' then
    return jsonb_build_object('ok', false, 'code', 'LIST_INACTIVE',
      'error', 'Cette liste n''est pas ouverte aux réservations.');
  end if;

  if v_gift.status <> 'available' then
    return jsonb_build_object('ok', false, 'code', 'GIFT_UNAVAILABLE',
      'error', 'Ce cadeau vient d''être réservé par un proche.');
  end if;

  begin
    insert into public.gift_reservations (
      list_id, gift_id, guest_name, guest_message, selected_merchant, cancel_token_hash
    ) values (
      v_gift.list_id, v_gift.id, v_name, v_message, v_merchant, p_cancel_token_hash
    )
    returning id into v_reservation_id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'GIFT_UNAVAILABLE',
      'error', 'Ce cadeau vient d''être réservé par un proche.');
  end;

  update public.gifts
  set status = 'reserved', updated_at = now()
  where id = v_gift.id;

  return jsonb_build_object(
    'ok', true,
    'reservation_id', v_reservation_id,
    'gift_id', v_gift.id,
    'list_id', v_gift.list_id
  );
end;
$$;

-- 5.2 Annulation / déclaration d'achat (invité via jeton OU parent propriétaire)
create or replace function public.update_gift_reservation_atomic(
  p_gift_id uuid,
  p_action text,
  p_cancel_token_hash text,
  p_parent_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_gift public.gifts%rowtype;
  v_list_parent uuid;
  v_res public.gift_reservations%rowtype;
  v_is_parent boolean;
begin
  if v_action not in ('cancel', 'mark_purchased') then
    return jsonb_build_object('ok', false, 'code', 'INVALID_ACTION',
      'error', 'Action inconnue.');
  end if;

  select * into v_gift from public.gifts where id = p_gift_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'GIFT_NOT_FOUND',
      'error', 'Cadeau introuvable.');
  end if;

  select parent_id into v_list_parent from public.lists where id = v_gift.list_id;

  select * into v_res
  from public.gift_reservations
  where gift_id = p_gift_id and status in ('reserved', 'purchased')
  order by created_at desc
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'RESERVATION_NOT_FOUND',
      'error', 'Aucune réservation active pour ce cadeau.');
  end if;

  v_is_parent := p_parent_id is not null and p_parent_id = v_list_parent;

  if not (
    v_is_parent
    or (p_cancel_token_hash is not null and p_cancel_token_hash = v_res.cancel_token_hash)
  ) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN',
      'error', 'Vous n''êtes pas autorisé à modifier cette réservation.');
  end if;

  if v_action = 'cancel' then
    update public.gift_reservations
    set status = 'cancelled', updated_at = now()
    where id = v_res.id;

    update public.gifts
    set status = 'available', updated_at = now()
    where id = v_gift.id;

    return jsonb_build_object(
      'ok', true, 'action', 'cancel',
      'actor', case when v_is_parent then 'parent' else 'guest' end,
      'reservation_id', v_res.id, 'gift_id', v_gift.id, 'list_id', v_gift.list_id,
      'gift_status', 'available', 'reservation_status', 'cancelled'
    );
  end if;

  -- mark_purchased (idempotent)
  if v_res.status = 'purchased' then
    return jsonb_build_object(
      'ok', true, 'action', 'mark_purchased', 'already', true,
      'actor', case when v_is_parent then 'parent' else 'guest' end,
      'reservation_id', v_res.id, 'gift_id', v_gift.id, 'list_id', v_gift.list_id,
      'gift_status', 'purchased', 'reservation_status', 'purchased'
    );
  end if;

  update public.gift_reservations
  set status = 'purchased', updated_at = now()
  where id = v_res.id;

  update public.gifts
  set status = 'purchased', updated_at = now()
  where id = v_gift.id;

  return jsonb_build_object(
    'ok', true, 'action', 'mark_purchased', 'already', false,
    'actor', case when v_is_parent then 'parent' else 'guest' end,
    'reservation_id', v_res.id, 'gift_id', v_gift.id, 'list_id', v_gift.list_id,
    'gift_status', 'purchased', 'reservation_status', 'purchased'
  );
end;
$$;

-- 5.3 Activation idempotente du Pass Liste Magique (appelée par le webhook Stripe)
create or replace function public.activate_list_pass_atomic(
  p_list_id uuid,
  p_parent_id uuid,
  p_stripe_session_id text,
  p_payment_intent_id text,
  p_amount_cents integer,
  p_waived_withdrawal boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_list public.lists%rowtype;
  v_sale_id uuid;
  v_found boolean;
begin
  if p_stripe_session_id is null or btrim(p_stripe_session_id) = ''
     or p_amount_cents is null or p_amount_cents <= 0 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT',
      'error', 'Session Stripe ou montant invalide.');
  end if;

  select * into v_list from public.lists where id = p_list_id for update;
  v_found := found;

  if not v_found or v_list.parent_id is distinct from p_parent_id then
    -- Le paiement a bien eu lieu : on le trace pour la comptabilité, sans activer de liste.
    insert into public.digital_sales (
      sale_type, parent_id, list_id, amount_cents, stripe_session_id,
      stripe_payment_intent_id, waived_withdrawal_right
    ) values (
      'list_pass',
      (select id from public.profiles where id = p_parent_id),
      null,
      p_amount_cents,
      p_stripe_session_id,
      p_payment_intent_id,
      coalesce(p_waived_withdrawal, false)
    )
    on conflict (stripe_session_id) do nothing;

    return jsonb_build_object(
      'ok', false,
      'code', case when v_found then 'PARENT_MISMATCH' else 'LIST_NOT_FOUND' end,
      'sale_recorded', true,
      'error', 'Liste introuvable ou parent incohérent : vente enregistrée sans activation.'
    );
  end if;

  insert into public.digital_sales (
    sale_type, parent_id, list_id, amount_cents, stripe_session_id,
    stripe_payment_intent_id, waived_withdrawal_right
  ) values (
    'list_pass', p_parent_id, p_list_id, p_amount_cents, p_stripe_session_id,
    p_payment_intent_id, coalesce(p_waived_withdrawal, false)
  )
  on conflict (stripe_session_id) do nothing
  returning id into v_sale_id;

  if v_sale_id is null then
    return jsonb_build_object(
      'ok', true, 'duplicate', true, 'is_premium', v_list.is_premium
    );
  end if;

  update public.lists
  set is_premium = true,
      premium_unlocked_at = case when v_list.is_premium then v_list.premium_unlocked_at else now() end,
      updated_at = now()
  where id = p_list_id;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'already_premium', v_list.is_premium,
    'sale_id', v_sale_id,
    'list_id', p_list_id
  );
end;
$$;

revoke all on function public.reserve_gift_atomic(uuid, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.update_gift_reservation_atomic(uuid, text, text, uuid)
  from public, anon, authenticated;
revoke all on function public.activate_list_pass_atomic(uuid, uuid, text, text, integer, boolean)
  from public, anon, authenticated;

grant execute on function public.reserve_gift_atomic(uuid, text, text, text, text)
  to service_role;
grant execute on function public.update_gift_reservation_atomic(uuid, text, text, uuid)
  to service_role;
grant execute on function public.activate_list_pass_atomic(uuid, uuid, text, text, integer, boolean)
  to service_role;

commit;
