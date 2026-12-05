-- ============================================================================
-- CadeauBot — Lot 4 : Notifications Email, Cartes-Cadeaux Digitales & Verrouillage Fonds
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Journal d'audit & déduplication des notifications email (Lot 4A)
-- ----------------------------------------------------------------------------
create table if not exists public.notification_events (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text unique,
  event_type text not null check (
    event_type in ('parent_proposal_ready', 'admin_order_ready', 'parent_order_placed')
  ),
  recipient_role text not null check (recipient_role in ('parent', 'admin')),
  recipient_email text not null,
  subject text not null,
  list_id uuid references public.lists (id) on delete set null,
  gift_id uuid references public.gifts (id) on delete set null,
  provider text not null default 'none' check (provider in ('resend', 'n8n_gmail', 'none')),
  status text not null check (status in ('sent', 'failed', 'skipped')),
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_notification_events_created_at
  on public.notification_events (created_at desc);

create index if not exists idx_notification_events_list_id
  on public.notification_events (list_id);

create index if not exists idx_notification_events_gift_id
  on public.notification_events (gift_id);

alter table public.notification_events enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'notification_events'
      and policyname = 'Deny client access to notification_events'
  ) then
    create policy "Deny client access to notification_events"
      on public.notification_events for all
      to anon, authenticated
      using (false)
      with check (false);
  end if;
end $$;

revoke all on table public.notification_events from public, anon, authenticated;
grant select, insert, update on table public.notification_events to service_role;

-- ----------------------------------------------------------------------------
-- 2. Journal des mouvements internes de cagnotte (Lot 4B)
-- ----------------------------------------------------------------------------
create table if not exists public.gift_fund_transfers (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  parent_id uuid not null references public.profiles (id) on delete cascade,
  source_gift_id uuid references public.gifts (id) on delete set null,
  target_gift_id uuid references public.gifts (id) on delete set null,
  transfer_type text not null check (
    transfer_type in (
      'gift_to_gift',
      'bonus_to_gift',
      'gift_to_gift_card',
      'bonus_to_gift_card'
    )
  ),
  amount_cents integer not null check (amount_cents > 0),
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_gift_fund_transfers_list_id
  on public.gift_fund_transfers (list_id, created_at desc);

create index if not exists idx_gift_fund_transfers_parent_id
  on public.gift_fund_transfers (parent_id);

alter table public.gift_fund_transfers enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'gift_fund_transfers'
      and policyname = 'Parent selects own gift fund transfers'
  ) then
    create policy "Parent selects own gift fund transfers"
      on public.gift_fund_transfers for select
      to authenticated
      using ((select auth.uid()) = parent_id);
  end if;
end $$;

revoke all on table public.gift_fund_transfers from public, anon, authenticated;
grant select on table public.gift_fund_transfers to authenticated;
grant select, insert on table public.gift_fund_transfers to service_role;

-- ----------------------------------------------------------------------------
-- 3. Verrouillage des colonnes financières côté client (gifts & lists)
-- ----------------------------------------------------------------------------
revoke update on public.gifts from authenticated;
grant update (
  position,
  title,
  category,
  merchant,
  external_url,
  image_url,
  why_ideal,
  updated_at
) on public.gifts to authenticated;

alter policy "Parent inserts gifts in own lists"
  on public.gifts
  to authenticated
  with check (
    funded_cents = 0
    and status = 'funding'
    and exists (
      select 1 from public.lists l
      where l.id = gifts.list_id
        and l.parent_id = (select auth.uid())
    )
  );

revoke update on public.lists from authenticated;
grant update (
  title,
  occasion,
  event_date,
  status,
  shipping_address_json,
  updated_at
) on public.lists to authenticated;

alter policy "Parent inserts own lists"
  on public.lists
  to authenticated
  with check (
    (select auth.uid()) = parent_id
    and bonus_savings_cents = 0
  );

-- ----------------------------------------------------------------------------
-- 4. RPC atomique : réaffecter la cagnotte d'un cadeau vers un autre cadeau
-- ----------------------------------------------------------------------------
create or replace function public.reallocate_gift_funds_atomic(
  p_parent_id uuid,
  p_list_id uuid,
  p_source_gift_id uuid,
  p_target_gift_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_list record;
  v_row record;
  v_source record;
  v_target record;
  v_has_source boolean := false;
  v_has_target boolean := false;
  v_target_needed integer := 0;
  v_transfer_cents integer := 0;
  v_next_source_funded integer := 0;
  v_next_target_funded integer := 0;
  v_target_reached boolean := false;
  v_next_target_status text;
  v_transfer_euros_str text;
begin
  if p_parent_id is null or p_list_id is null or p_source_gift_id is null or p_target_gift_id is null then
    raise exception 'Paramètres de réaffectation incomplets.';
  end if;

  if p_source_gift_id = p_target_gift_id then
    raise exception 'Choisissez un autre cadeau cible.';
  end if;

  select id, parent_id, title into v_list
  from public.lists
  where id = p_list_id
    and parent_id = p_parent_id
  limit 1;

  if not found then
    raise exception 'Liste introuvable ou accès refusé.';
  end if;

  for v_row in
    select *
    from public.gifts
    where list_id = p_list_id
      and id in (p_source_gift_id, p_target_gift_id)
    order by id asc
    for update
  loop
    if v_row.id = p_source_gift_id then
      v_source := v_row;
      v_has_source := true;
    end if;
    if v_row.id = p_target_gift_id then
      v_target := v_row;
      v_has_target := true;
    end if;
  end loop;

  if not v_has_source or not v_has_target then
    raise exception 'Cadeau source ou cible introuvable dans cette liste.';
  end if;

  if v_source.status = 'purchased' or v_target.status = 'purchased' then
    raise exception 'Impossible de réaffecter un cadeau déjà commandé.';
  end if;

  if exists (
    select 1 from public.concierge_orders co
    where co.gift_id in (p_source_gift_id, p_target_gift_id)
      and co.workflow_status in ('parent_approved', 'ordered')
  ) then
    raise exception 'Un des cadeaux est déjà validé pour commande.';
  end if;

  v_target_needed := greatest(0, v_target.price_cents - v_target.funded_cents);
  v_transfer_cents := least(v_source.funded_cents, v_target_needed);

  if v_transfer_cents <= 0 then
    raise exception 'Aucun montant transférable vers ce cadeau.';
  end if;

  v_next_source_funded := v_source.funded_cents - v_transfer_cents;
  v_next_target_funded := v_target.funded_cents + v_transfer_cents;
  v_target_reached := (v_next_target_funded >= v_target.price_cents);
  v_next_target_status := case when v_target_reached then 'funded' else 'funding' end;

  update public.gifts
  set funded_cents = v_next_source_funded,
      status = 'funding',
      updated_at = now()
  where id = v_source.id;

  update public.concierge_orders
  set workflow_status = 'cancelled',
      updated_at = now()
  where gift_id = v_source.id
    and workflow_status = 'proposal_ready';

  update public.gifts
  set funded_cents = v_next_target_funded,
      status = v_next_target_status,
      updated_at = now()
  where id = v_target.id;

  insert into public.gift_fund_transfers (
    list_id,
    parent_id,
    source_gift_id,
    target_gift_id,
    transfer_type,
    amount_cents,
    notes
  ) values (
    v_list.id,
    p_parent_id,
    v_source.id,
    v_target.id,
    'gift_to_gift',
    v_transfer_cents,
    format('Réaffectation de « %s » vers « %s »', v_source.title, v_target.title)
  );

  v_transfer_euros_str := trim(to_char(v_transfer_cents / 100.0, 'FM999990D00'));

  insert into public.agent_logs (
    list_id,
    gift_id,
    status,
    title,
    detail,
    badge
  ) values (
    v_list.id,
    v_target.id,
    'done',
    format('Réaffectation de cagnotte : %s € transférés', v_transfer_euros_str),
    format(
      'Le parent a transféré %s € depuis « %s » vers « %s » (%s).',
      v_transfer_euros_str,
      v_source.title,
      v_target.title,
      v_list.title
    ),
    'Réaffectation'
  );

  return jsonb_build_object(
    'ok', true,
    'transferred_cents', v_transfer_cents,
    'target_reached_100', v_target_reached,
    'list_title', v_list.title,
    'target_gift', jsonb_build_object(
      'id', v_target.id,
      'title', v_target.title,
      'merchant', v_target.merchant,
      'price_cents', v_target.price_cents,
      'external_url', v_target.external_url
    )
  );
end;
$$;

revoke execute on function public.reallocate_gift_funds_atomic(uuid, uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.reallocate_gift_funds_atomic(uuid, uuid, uuid, uuid)
  to service_role;

-- ----------------------------------------------------------------------------
-- 5. RPC atomique : convertir un solde cadeau en carte-cadeau digitale (hors DSP2)
-- ----------------------------------------------------------------------------
create or replace function public.convert_gift_to_digital_gift_card(
  p_parent_id uuid,
  p_list_id uuid,
  p_gift_id uuid,
  p_brand text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_list record;
  v_gift record;
  v_brand text := nullif(trim(coalesce(p_brand, '')), '');
  v_merchant text;
  v_amount_cents integer;
  v_amount_str text;
  v_new_title text;
  v_proposal jsonb;
begin
  if p_parent_id is null or p_list_id is null or p_gift_id is null then
    raise exception 'Paramètres incomplets pour la conversion en carte-cadeau.';
  end if;

  if v_brand is null or char_length(v_brand) > 80 then
    raise exception 'Enseigne de carte-cadeau invalide.';
  end if;

  select id, parent_id, title, slug, event_date into v_list
  from public.lists
  where id = p_list_id
    and parent_id = p_parent_id
  limit 1;

  if not found then
    raise exception 'Liste introuvable ou accès refusé.';
  end if;

  select * into v_gift
  from public.gifts
  where id = p_gift_id
    and list_id = p_list_id
  for update;

  if not found then
    raise exception 'Cadeau introuvable dans cette liste.';
  end if;

  if v_gift.status = 'purchased' or exists (
    select 1 from public.concierge_orders co
    where co.gift_id = v_gift.id
      and co.workflow_status in ('parent_approved', 'ordered')
  ) then
    raise exception 'Ce cadeau est déjà validé ou commandé.';
  end if;

  v_amount_cents := greatest(0, v_gift.funded_cents);
  if v_amount_cents < 100 then
    raise exception 'Un minimum de 1,00 € collecté est requis pour émettre une carte-cadeau digitale.';
  end if;

  v_merchant := 'Carte-cadeau ' || v_brand;
  v_amount_str := trim(to_char(v_amount_cents / 100.0, 'FM999990D00'));
  v_new_title := format('Carte-cadeau digitale %s (%s €)', v_brand, v_amount_str);

  update public.gifts
  set title = v_new_title,
      category = 'Carte-cadeau digitale',
      merchant = v_merchant,
      price_cents = v_amount_cents,
      shipping_included_cents = 0,
      external_url = null,
      status = 'agent_checking',
      why_ideal = format('Solde collecté (%s €) converti en carte-cadeau digitale %s par le parent.', v_amount_str, v_brand),
      updated_at = now()
  where id = v_gift.id;

  v_proposal := jsonb_build_object(
    'orderKind', 'digital_gift_card',
    'brand', v_brand,
    'originalGiftTitle', v_gift.title,
    'checkedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'source', 'parent_gift_card',
    'recommendedMerchant', v_merchant,
    'recommendedPriceEuros', round((v_amount_cents / 100.0)::numeric, 2),
    'recommendedUrl', null,
    'savingsEuros', 0,
    'stockConfirmed', true,
    'badge', 'Carte-cadeau digitale',
    'agentLogDetail', format('Conversion en carte-cadeau digitale %s (%s €) demandée pour « %s ».', v_brand, v_amount_str, v_gift.title),
    'offers', '[]'::jsonb
  );

  insert into public.concierge_orders (
    gift_id,
    list_id,
    parent_id,
    workflow_status,
    proposal_json,
    approved_merchant,
    approved_price_cents,
    approved_url,
    approved_at,
    notes,
    updated_at
  ) values (
    v_gift.id,
    v_list.id,
    p_parent_id,
    'parent_approved',
    v_proposal,
    v_merchant,
    v_amount_cents,
    null,
    now(),
    format('Carte-cadeau digitale %s (%s €) — à envoyer par e-mail au parent (cadeau initial : %s)', v_brand, v_amount_str, v_gift.title),
    now()
  )
  on conflict (gift_id) do update set
    workflow_status = 'parent_approved',
    proposal_json = excluded.proposal_json,
    approved_merchant = excluded.approved_merchant,
    approved_price_cents = excluded.approved_price_cents,
    approved_url = null,
    approved_at = excluded.approved_at,
    notes = excluded.notes,
    updated_at = now();

  insert into public.gift_fund_transfers (
    list_id,
    parent_id,
    source_gift_id,
    target_gift_id,
    transfer_type,
    amount_cents,
    notes
  ) values (
    v_list.id,
    p_parent_id,
    v_gift.id,
    v_gift.id,
    'gift_to_gift_card',
    v_amount_cents,
    format('Conversion « %s » en carte-cadeau %s (%s €)', v_gift.title, v_brand, v_amount_str)
  );

  insert into public.agent_logs (
    list_id,
    gift_id,
    status,
    title,
    detail,
    badge
  ) values (
    v_list.id,
    v_gift.id,
    'done',
    format('Conversion en carte-cadeau %s (%s €)', v_brand, v_amount_str),
    format('Le solde de %s € (« %s ») a été converti en carte-cadeau digitale %s. Transmis à la conciergerie CadeauBot pour émission et envoi par e-mail.', v_amount_str, v_gift.title, v_brand),
    'Carte-cadeau • En cours'
  );

  return jsonb_build_object(
    'ok', true,
    'gift_id', v_gift.id,
    'list_id', v_list.id,
    'list_title', v_list.title,
    'list_slug', v_list.slug,
    'event_date', v_list.event_date,
    'brand', v_brand,
    'merchant', v_merchant,
    'amount_cents', v_amount_cents,
    'gift_title', v_new_title,
    'original_gift_title', v_gift.title
  );
end;
$$;

revoke execute on function public.convert_gift_to_digital_gift_card(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.convert_gift_to_digital_gift_card(uuid, uuid, uuid, text)
  to service_role;

-- ----------------------------------------------------------------------------
-- 6. RPC atomiques : valoriser le bonus d'économies d'une liste (bonus_savings_cents)
-- ----------------------------------------------------------------------------
create or replace function public.allocate_list_bonus_to_gift(
  p_parent_id uuid,
  p_list_id uuid,
  p_target_gift_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_list record;
  v_target record;
  v_apply_cents integer := 0;
  v_remaining_bonus integer := 0;
  v_next_target_funded integer := 0;
  v_target_reached boolean := false;
  v_next_target_status text;
  v_apply_str text;
begin
  if p_parent_id is null or p_list_id is null or p_target_gift_id is null then
    raise exception 'Paramètres incomplets.';
  end if;

  select * into v_list
  from public.lists
  where id = p_list_id
    and parent_id = p_parent_id
  for update;

  if not found then
    raise exception 'Liste introuvable ou accès refusé.';
  end if;

  if coalesce(v_list.bonus_savings_cents, 0) <= 0 then
    raise exception 'Aucun bonus disponible sur cette liste.';
  end if;

  select * into v_target
  from public.gifts
  where id = p_target_gift_id
    and list_id = p_list_id
  for update;

  if not found then
    raise exception 'Cadeau cible introuvable dans cette liste.';
  end if;

  if v_target.status = 'purchased' or exists (
    select 1 from public.concierge_orders co
    where co.gift_id = v_target.id
      and co.workflow_status in ('parent_approved', 'ordered')
  ) then
    raise exception 'Ce cadeau est déjà validé ou commandé.';
  end if;

  v_apply_cents := least(
    v_list.bonus_savings_cents,
    greatest(0, v_target.price_cents - v_target.funded_cents)
  );

  if v_apply_cents <= 0 then
    raise exception 'Ce cadeau est déjà intégralement financé.';
  end if;

  v_remaining_bonus := v_list.bonus_savings_cents - v_apply_cents;
  v_next_target_funded := v_target.funded_cents + v_apply_cents;
  v_target_reached := (v_next_target_funded >= v_target.price_cents);
  v_next_target_status := case when v_target_reached then 'funded' else 'funding' end;

  update public.lists
  set bonus_savings_cents = v_remaining_bonus,
      updated_at = now()
  where id = v_list.id;

  update public.gifts
  set funded_cents = v_next_target_funded,
      status = v_next_target_status,
      updated_at = now()
  where id = v_target.id;

  insert into public.gift_fund_transfers (
    list_id,
    parent_id,
    target_gift_id,
    transfer_type,
    amount_cents,
    notes
  ) values (
    v_list.id,
    p_parent_id,
    v_target.id,
    'bonus_to_gift',
    v_apply_cents,
    format('Application du bonus liste vers « %s »', v_target.title)
  );

  v_apply_str := trim(to_char(v_apply_cents / 100.0, 'FM999990D00'));

  insert into public.agent_logs (
    list_id,
    gift_id,
    status,
    title,
    detail,
    badge
  ) values (
    v_list.id,
    v_target.id,
    'done',
    format('Bonus économies appliqué : +%s € sur %s', v_apply_str, v_target.title),
    format('Le parent a affecté %s € du bonus liste vers « %s ».', v_apply_str, v_target.title),
    'Bonus appliqué'
  );

  return jsonb_build_object(
    'ok', true,
    'applied_cents', v_apply_cents,
    'remaining_bonus_cents', v_remaining_bonus,
    'target_reached_100', v_target_reached,
    'list_title', v_list.title,
    'target_gift', jsonb_build_object(
      'id', v_target.id,
      'title', v_target.title,
      'merchant', v_target.merchant,
      'price_cents', v_target.price_cents,
      'external_url', v_target.external_url
    )
  );
end;
$$;

revoke execute on function public.allocate_list_bonus_to_gift(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.allocate_list_bonus_to_gift(uuid, uuid, uuid)
  to service_role;

create or replace function public.convert_list_bonus_to_gift_card(
  p_parent_id uuid,
  p_list_id uuid,
  p_brand text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_list record;
  v_brand text := nullif(trim(coalesce(p_brand, '')), '');
  v_merchant text;
  v_amount_cents integer;
  v_amount_str text;
  v_gift_title text;
  v_next_pos integer := 0;
  v_new_gift_id uuid;
  v_proposal jsonb;
begin
  if p_parent_id is null or p_list_id is null then
    raise exception 'Paramètres incomplets.';
  end if;

  if v_brand is null or char_length(v_brand) > 80 then
    raise exception 'Enseigne de carte-cadeau invalide.';
  end if;

  select * into v_list
  from public.lists
  where id = p_list_id
    and parent_id = p_parent_id
  for update;

  if not found then
    raise exception 'Liste introuvable ou accès refusé.';
  end if;

  v_amount_cents := greatest(0, coalesce(v_list.bonus_savings_cents, 0));
  if v_amount_cents < 100 then
    raise exception 'Un minimum de 1,00 € de bonus est requis pour générer une carte-cadeau digitale.';
  end if;

  select coalesce(max(position), -1) + 1 into v_next_pos
  from public.gifts
  where list_id = v_list.id;

  v_merchant := 'Carte-cadeau ' || v_brand;
  v_amount_str := trim(to_char(v_amount_cents / 100.0, 'FM999990D00'));
  v_gift_title := format('Carte-cadeau digitale %s (%s € — bonus liste)', v_brand, v_amount_str);

  insert into public.gifts (
    list_id,
    position,
    source,
    title,
    category,
    price_cents,
    funded_cents,
    shipping_included_cents,
    merchant,
    external_url,
    image_url,
    why_ideal,
    status
  ) values (
    v_list.id,
    v_next_pos,
    'parent_url',
    v_gift_title,
    'Carte-cadeau digitale',
    v_amount_cents,
    v_amount_cents,
    0,
    v_merchant,
    null,
    '/images/hero-gift-box.svg',
    format('Bonus d''économies de la liste (%s €) converti en carte-cadeau digitale %s.', v_amount_str, v_brand),
    'agent_checking'
  )
  returning id into v_new_gift_id;

  update public.lists
  set bonus_savings_cents = 0,
      updated_at = now()
  where id = v_list.id;

  v_proposal := jsonb_build_object(
    'orderKind', 'digital_gift_card',
    'brand', v_brand,
    'checkedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'source', 'parent_bonus_gift_card',
    'recommendedMerchant', v_merchant,
    'recommendedPriceEuros', round((v_amount_cents / 100.0)::numeric, 2),
    'recommendedUrl', null,
    'savingsEuros', 0,
    'stockConfirmed', true,
    'badge', 'Carte-cadeau digitale',
    'agentLogDetail', format('Bonus liste de %s € converti en carte-cadeau digitale %s.', v_amount_str, v_brand),
    'offers', '[]'::jsonb
  );

  insert into public.concierge_orders (
    gift_id,
    list_id,
    parent_id,
    workflow_status,
    proposal_json,
    approved_merchant,
    approved_price_cents,
    approved_url,
    approved_at,
    notes,
    updated_at
  ) values (
    v_new_gift_id,
    v_list.id,
    p_parent_id,
    'parent_approved',
    v_proposal,
    v_merchant,
    v_amount_cents,
    null,
    now(),
    format('Carte-cadeau digitale %s (%s € issue du bonus liste) — à envoyer par e-mail au parent', v_brand, v_amount_str),
    now()
  );

  insert into public.gift_fund_transfers (
    list_id,
    parent_id,
    target_gift_id,
    transfer_type,
    amount_cents,
    notes
  ) values (
    v_list.id,
    p_parent_id,
    v_new_gift_id,
    'bonus_to_gift_card',
    v_amount_cents,
    format('Conversion du bonus liste (%s €) en carte-cadeau %s', v_amount_str, v_brand)
  );

  insert into public.agent_logs (
    list_id,
    gift_id,
    status,
    title,
    detail,
    badge
  ) values (
    v_list.id,
    v_new_gift_id,
    'done',
    format('Bonus converti en carte-cadeau %s (%s €)', v_brand, v_amount_str),
    format('Le bonus d''économies de %s € a été converti en carte-cadeau digitale %s et transmis à la conciergerie CadeauBot.', v_amount_str, v_brand),
    'Carte-cadeau • En cours'
  );

  return jsonb_build_object(
    'ok', true,
    'gift_id', v_new_gift_id,
    'list_id', v_list.id,
    'list_title', v_list.title,
    'list_slug', v_list.slug,
    'event_date', v_list.event_date,
    'brand', v_brand,
    'merchant', v_merchant,
    'amount_cents', v_amount_cents,
    'gift_title', v_gift_title
  );
end;
$$;

revoke execute on function public.convert_list_bonus_to_gift_card(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.convert_list_bonus_to_gift_card(uuid, uuid, text)
  to service_role;
