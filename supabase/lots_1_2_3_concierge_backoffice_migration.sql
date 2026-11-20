-- ============================================================================
-- CadeauBot — Lots 1, 2 & 3 : Livraison incluse, Validation Humaine 2 Étapes & Back-Office /admin
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Colonne livraison incluse sur public.gifts (Lot 1)
-- ----------------------------------------------------------------------------
alter table public.gifts
  add column if not exists shipping_included_cents integer not null default 0 check (shipping_included_cents >= 0);

-- ----------------------------------------------------------------------------
-- 2. Table public.concierge_orders (Validation Parent -> File Conciergerie /admin)
-- ----------------------------------------------------------------------------
create table if not exists public.concierge_orders (
  id uuid primary key default gen_random_uuid(),
  gift_id uuid unique not null references public.gifts (id) on delete cascade,
  list_id uuid not null references public.lists (id) on delete cascade,
  parent_id uuid not null references public.profiles (id) on delete cascade,
  workflow_status text not null default 'proposal_ready' check (
    workflow_status in ('proposal_ready', 'parent_approved', 'ordered', 'cancelled')
  ),
  proposal_json jsonb not null default '{}'::jsonb,
  approved_merchant text,
  approved_price_cents integer check (approved_price_cents is null or approved_price_cents > 0),
  approved_url text,
  approved_at timestamptz,
  order_merchant text,
  order_actual_cost_cents integer check (order_actual_cost_cents is null or order_actual_cost_cents > 0),
  order_reference text,
  order_tracking_url text,
  ordered_at timestamptz,
  ordered_by_email text,
  savings_transferred_cents integer not null default 0 check (savings_transferred_cents >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_concierge_orders_list_id
  on public.concierge_orders (list_id);

create index if not exists idx_concierge_orders_parent_id
  on public.concierge_orders (parent_id);

create index if not exists idx_concierge_orders_workflow_status
  on public.concierge_orders (workflow_status, updated_at desc);

alter table public.concierge_orders enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'concierge_orders'
      and policyname = 'Parent selects own concierge orders'
  ) then
    create policy "Parent selects own concierge orders"
      on public.concierge_orders for select
      to authenticated
      using ((select auth.uid()) = parent_id);
  end if;
end $$;

revoke all on table public.concierge_orders from public, anon, authenticated;
grant select on table public.concierge_orders to authenticated;
grant select, insert, update on table public.concierge_orders to service_role;

-- ----------------------------------------------------------------------------
-- 3. Libellé comptable Frais de conciergerie dans record_stripe_contribution (Lot 1)
-- ----------------------------------------------------------------------------
create or replace function public.record_stripe_contribution(
  p_stripe_session_id text,
  p_list_id uuid,
  p_target_gift_id uuid,
  p_guest_name text,
  p_guest_message text,
  p_amount_cents integer,
  p_tip_cents integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session_id text := nullif(trim(coalesce(p_stripe_session_id, '')), '');
  v_list record;
  v_target_gift record;
  v_contrib_id uuid;
  v_alloc record;
  v_gift_info record;
  v_allocations jsonb := '[]'::jsonb;
  v_clean_name text;
  v_total_allocated_cents integer := 0;
  v_overflow_cents integer := 0;
begin
  if v_session_id is null then
    raise exception 'Identifiant de session Stripe manquant.';
  end if;

  if p_amount_cents is null or p_amount_cents < 100 or p_amount_cents > 500000 then
    raise exception 'Montant de contribution invalide (entre 1 € et 5 000 €).';
  end if;

  if p_tip_cents is null or p_tip_cents < 0 or p_tip_cents > 50000 then
    raise exception 'Montant de frais conciergerie invalide.';
  end if;

  select id, parent_id, title, slug into v_list
  from public.lists
  where id = p_list_id and status = 'active'
  limit 1;

  if not found then
    raise exception 'Liste introuvable ou inactive.';
  end if;

  if p_target_gift_id is not null then
    select id, title into v_target_gift
    from public.gifts
    where id = p_target_gift_id and list_id = v_list.id
    limit 1;
  end if;

  if v_target_gift.id is null then
    select id, title into v_target_gift
    from public.gifts
    where list_id = v_list.id
    order by position asc, created_at asc
    limit 1;
  end if;

  if v_target_gift.id is null then
    raise exception 'Aucun cadeau disponible dans cette liste.';
  end if;

  v_clean_name := coalesce(nullif(trim(p_guest_name), ''), 'Un proche attentionné');

  insert into public.contributions (
    parent_id,
    list_id,
    gift_id,
    guest_name,
    guest_message,
    amount_cents,
    tip_cents,
    stripe_session_id,
    payment_status,
    currency,
    paid_at
  ) values (
    v_list.parent_id,
    v_list.id,
    v_target_gift.id,
    v_clean_name,
    nullif(trim(coalesce(p_guest_message, '')), ''),
    p_amount_cents,
    p_tip_cents,
    v_session_id,
    'paid',
    'eur',
    now()
  )
  on conflict (stripe_session_id) do nothing
  returning id into v_contrib_id;

  if v_contrib_id is null then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'allocations', '[]'::jsonb
    );
  end if;

  for v_alloc in
    select * from public.allocate_contribution_with_overflow(
      v_list.id,
      v_target_gift.id,
      p_amount_cents
    )
  loop
    select id, title, price_cents, merchant, external_url into v_gift_info
    from public.gifts
    where id = v_alloc.allocated_gift_id;

    v_total_allocated_cents := v_total_allocated_cents + coalesce(v_alloc.allocated_cents, 0);

    if coalesce(v_alloc.allocated_cents, 0) > 0 then
      insert into public.ledger_entries (
        idempotency_key,
        entry_type,
        account_bucket,
        amount_cents,
        currency,
        parent_id,
        list_id,
        gift_id,
        contribution_id,
        stripe_session_id,
        description,
        metadata
      ) values (
        format('session:%s:gift:%s', v_session_id, v_alloc.allocated_gift_id),
        'gift_contribution',
        'gift_funds',
        v_alloc.allocated_cents,
        'eur',
        v_list.parent_id,
        v_list.id,
        v_alloc.allocated_gift_id,
        v_contrib_id,
        v_session_id,
        format('Cagnotte cadeau — %s (%s)', coalesce(v_gift_info.title, 'Cadeau'), v_clean_name),
        jsonb_build_object(
          'list_slug', v_list.slug,
          'target_gift_id', v_target_gift.id,
          'allocated_gift_id', v_alloc.allocated_gift_id,
          'new_status', v_alloc.new_status
        )
      )
      on conflict (idempotency_key) do nothing;
    end if;

    v_allocations := v_allocations || jsonb_build_array(
      jsonb_build_object(
        'gift_id', v_alloc.allocated_gift_id,
        'title', coalesce(v_gift_info.title, 'Cadeau'),
        'merchant', coalesce(v_gift_info.merchant, 'Boutique partenaire'),
        'price_cents', coalesce(v_gift_info.price_cents, 0),
        'external_url', v_gift_info.external_url,
        'allocated_cents', v_alloc.allocated_cents,
        'new_status', v_alloc.new_status
      )
    );

    if v_alloc.new_status = 'funded' then
      insert into public.agent_logs (
        list_id,
        gift_id,
        status,
        title,
        detail,
        badge
      ) values (
        v_list.id,
        v_alloc.allocated_gift_id,
        'done',
        format('Palier 100 %% atteint : %s', coalesce(v_gift_info.title, 'Cadeau')),
        format(
          'Cagnotte Stripe confirmée (%s €) par %s. Comparatif multi-marchands lancé avant validation parent.',
          trim(to_char(coalesce(v_gift_info.price_cents, 0) / 100.0, 'FM999990D00')),
          v_clean_name
        ),
        'Palier 100 %'
      );
    end if;
  end loop;

  v_overflow_cents := p_amount_cents - v_total_allocated_cents;
  if v_overflow_cents > 0 then
    insert into public.ledger_entries (
      idempotency_key,
      entry_type,
      account_bucket,
      amount_cents,
      currency,
      parent_id,
      list_id,
      gift_id,
      contribution_id,
      stripe_session_id,
      description,
      metadata
    ) values (
      format('session:%s:overflow', v_session_id),
      'list_overflow_bonus',
      'gift_funds',
      v_overflow_cents,
      'eur',
      v_list.parent_id,
      v_list.id,
      v_target_gift.id,
      v_contrib_id,
      v_session_id,
      format('Excédent cagnotte crédité sur bonus liste (%s)', v_list.title),
      jsonb_build_object('list_slug', v_list.slug)
    )
    on conflict (idempotency_key) do nothing;
  end if;

  if p_tip_cents > 0 then
    insert into public.ledger_entries (
      idempotency_key,
      entry_type,
      account_bucket,
      amount_cents,
      currency,
      parent_id,
      list_id,
      gift_id,
      contribution_id,
      stripe_session_id,
      description,
      metadata
    ) values (
      format('session:%s:tip', v_session_id),
      'platform_tip',
      'platform_revenue',
      p_tip_cents,
      'eur',
      v_list.parent_id,
      v_list.id,
      v_target_gift.id,
      v_contrib_id,
      v_session_id,
      format('Frais de conciergerie CadeauBot (%s)', v_clean_name),
      jsonb_build_object('list_slug', v_list.slug, 'fee_model', 'concierge_5pct_plus_50c_cap9')
    )
    on conflict (idempotency_key) do nothing;
  end if;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'contribution_id', v_contrib_id,
    'parent_id', v_list.parent_id,
    'list_id', v_list.id,
    'list_title', v_list.title,
    'allocations', v_allocations
  );
end;
$$;

revoke execute on function public.record_stripe_contribution(text, uuid, uuid, text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.record_stripe_contribution(text, uuid, uuid, text, text, integer, integer)
  to service_role;

-- ----------------------------------------------------------------------------
-- 4. RPC record_merchant_purchase (Lot 3 : Validation commande /admin -> Ledger + Économie)
-- ----------------------------------------------------------------------------
create or replace function public.record_merchant_purchase(
  p_gift_id uuid,
  p_order_merchant text,
  p_order_actual_cost_cents integer,
  p_order_reference text,
  p_order_tracking_url text default null,
  p_ordered_by_email text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_gift record;
  v_list record;
  v_merchant text := coalesce(nullif(trim(coalesce(p_order_merchant, '')), ''), 'Marchand');
  v_ref text := coalesce(nullif(trim(coalesce(p_order_reference, '')), ''), 'CMD-' || upper(left(p_gift_id::text, 8)));
  v_tracking text := nullif(trim(coalesce(p_order_tracking_url, '')), '');
  v_admin_email text := nullif(trim(coalesce(p_ordered_by_email, '')), '');
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_savings_cents integer := 0;
begin
  if p_gift_id is null then
    raise exception 'Identifiant de cadeau manquant.';
  end if;

  if p_order_actual_cost_cents is null or p_order_actual_cost_cents <= 0 or p_order_actual_cost_cents > 1000000 then
    raise exception 'Coût réel d''achat invalide.';
  end if;

  select * into v_gift
  from public.gifts
  where id = p_gift_id
  for update;

  if not found then
    raise exception 'Cadeau introuvable.';
  end if;

  if v_gift.funded_cents < v_gift.price_cents then
    raise exception 'Ce cadeau n''est pas encore financé à 100 %%.';
  end if;

  select id, parent_id, title, slug into v_list
  from public.lists
  where id = v_gift.list_id
  limit 1;

  if not found then
    raise exception 'Liste introuvable.';
  end if;

  if exists (
    select 1 from public.ledger_entries
    where idempotency_key = format('purchase:gift:%s', v_gift.id)
  ) or exists (
    select 1 from public.concierge_orders
    where gift_id = v_gift.id and workflow_status = 'ordered'
  ) then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'gift_id', v_gift.id
    );
  end if;

  v_savings_cents := greatest(0, v_gift.funded_cents - p_order_actual_cost_cents);

  insert into public.concierge_orders (
    gift_id,
    list_id,
    parent_id,
    workflow_status,
    approved_merchant,
    approved_price_cents,
    approved_at,
    order_merchant,
    order_actual_cost_cents,
    order_reference,
    order_tracking_url,
    ordered_at,
    ordered_by_email,
    savings_transferred_cents,
    notes,
    updated_at
  ) values (
    v_gift.id,
    v_list.id,
    v_list.parent_id,
    'ordered',
    v_merchant,
    p_order_actual_cost_cents,
    now(),
    v_merchant,
    p_order_actual_cost_cents,
    v_ref,
    v_tracking,
    now(),
    v_admin_email,
    v_savings_cents,
    v_notes,
    now()
  )
  on conflict (gift_id) do update set
    workflow_status = 'ordered',
    approved_merchant = coalesce(concierge_orders.approved_merchant, excluded.approved_merchant),
    approved_price_cents = coalesce(concierge_orders.approved_price_cents, excluded.approved_price_cents),
    approved_at = coalesce(concierge_orders.approved_at, excluded.approved_at),
    order_merchant = excluded.order_merchant,
    order_actual_cost_cents = excluded.order_actual_cost_cents,
    order_reference = excluded.order_reference,
    order_tracking_url = excluded.order_tracking_url,
    ordered_at = excluded.ordered_at,
    ordered_by_email = excluded.ordered_by_email,
    savings_transferred_cents = excluded.savings_transferred_cents,
    notes = coalesce(excluded.notes, concierge_orders.notes),
    updated_at = now();

  insert into public.ledger_entries (
    idempotency_key,
    entry_type,
    account_bucket,
    amount_cents,
    currency,
    parent_id,
    list_id,
    gift_id,
    description,
    metadata
  ) values (
    format('purchase:gift:%s', v_gift.id),
    'merchant_purchase',
    'gift_funds',
    -abs(p_order_actual_cost_cents),
    'eur',
    v_list.parent_id,
    v_list.id,
    v_gift.id,
    format('Achat conciergerie %s — %s (réf. %s)', v_merchant, v_gift.title, v_ref),
    jsonb_build_object(
      'order_reference', v_ref,
      'tracking_url', v_tracking,
      'budget_funded_cents', v_gift.funded_cents,
      'savings_cents', v_savings_cents,
      'ordered_by', v_admin_email
    )
  )
  on conflict (idempotency_key) do nothing;

  update public.gifts
  set status = 'purchased',
      updated_at = now()
  where id = v_gift.id;

  if v_savings_cents > 0 then
    perform public.allocate_contribution_with_overflow(
      v_list.id,
      v_gift.id,
      v_savings_cents
    );
  end if;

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
    format('Commande conciergerie passée : %s', v_gift.title),
    format(
      'Commandé chez %s pour %s € livrés (réf. %s).%s',
      v_merchant,
      trim(to_char(p_order_actual_cost_cents / 100.0, 'FM999990D00')),
      v_ref,
      case
        when v_savings_cents > 0 then format(' Économie de %s € reportée sur la liste.', trim(to_char(v_savings_cents / 100.0, 'FM999990D00')))
        else ''
      end
    ),
    'Commandé ✓'
  );

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'gift_id', v_gift.id,
    'list_id', v_list.id,
    'order_merchant', v_merchant,
    'order_actual_cost_cents', p_order_actual_cost_cents,
    'order_reference', v_ref,
    'savings_transferred_cents', v_savings_cents
  );
end;
$$;

revoke execute on function public.record_merchant_purchase(uuid, text, integer, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.record_merchant_purchase(uuid, text, integer, text, text, text, text)
  to service_role;

-- ----------------------------------------------------------------------------
-- 5. Vue admin v_admin_concierge_queue (service_role uniquement)
-- ----------------------------------------------------------------------------
create or replace view public.v_admin_concierge_queue
with (security_invoker = true) as
select
  co.id as order_id,
  co.gift_id,
  co.list_id,
  co.parent_id,
  co.workflow_status,
  g.title as gift_title,
  g.image_url as gift_image_url,
  g.merchant as gift_merchant,
  g.external_url as gift_external_url,
  g.price_cents as gift_price_cents,
  g.funded_cents as gift_funded_cents,
  g.shipping_included_cents as gift_shipping_included_cents,
  g.status as gift_status,
  l.slug as list_slug,
  l.title as list_title,
  l.event_date,
  l.shipping_address_json,
  p.email as parent_email,
  p.full_name as parent_name,
  p.phone as parent_phone,
  p.shipping_street as parent_street,
  p.shipping_postal_code as parent_postal_code,
  p.shipping_city as parent_city,
  p.shipping_country as parent_country,
  co.proposal_json,
  co.approved_merchant,
  co.approved_price_cents,
  co.approved_url,
  co.approved_at,
  co.order_merchant,
  co.order_actual_cost_cents,
  co.order_reference,
  co.order_tracking_url,
  co.ordered_at,
  co.ordered_by_email,
  co.savings_transferred_cents,
  co.notes,
  co.updated_at
from public.concierge_orders co
join public.gifts g on g.id = co.gift_id
join public.lists l on l.id = co.list_id
left join public.profiles p on p.id = co.parent_id;

revoke all on public.v_admin_concierge_queue
  from public, anon, authenticated;
grant select on public.v_admin_concierge_queue
  to service_role;
