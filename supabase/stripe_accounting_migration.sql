-- ============================================================================
-- CadeauBot — Traçabilité Stripe & Comptabilité (Grand Livre + Réconciliation)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Colonnes comptables additives sur public.contributions
-- ----------------------------------------------------------------------------
alter table public.contributions
  add column if not exists parent_id uuid references public.profiles (id) on delete set null,
  add column if not exists stripe_payment_intent_id text,
  add column if not exists stripe_charge_id text,
  add column if not exists stripe_balance_transaction_id text,
  add column if not exists stripe_fee_cents integer not null default 0 check (stripe_fee_cents >= 0),
  add column if not exists net_cents integer not null default 0,
  add column if not exists refunded_cents integer not null default 0 check (refunded_cents >= 0),
  add column if not exists dispute_status text check (
    dispute_status is null or dispute_status in (
      'warning_needs_response',
      'warning_under_review',
      'warning_closed',
      'needs_response',
      'under_review',
      'won',
      'lost'
    )
  ),
  add column if not exists stripe_dispute_id text,
  add column if not exists currency text not null default 'eur',
  add column if not exists paid_at timestamptz,
  add column if not exists refunded_at timestamptz;

create index if not exists idx_contributions_parent_id
  on public.contributions (parent_id);

create unique index if not exists idx_contributions_stripe_pi_unique
  on public.contributions (stripe_payment_intent_id)
  where stripe_payment_intent_id is not null;

create unique index if not exists idx_contributions_stripe_charge_unique
  on public.contributions (stripe_charge_id)
  where stripe_charge_id is not null;

-- ----------------------------------------------------------------------------
-- 2. Table immuable public.ledger_entries (Grand Livre append-only)
-- ----------------------------------------------------------------------------
create table if not exists public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text unique not null,
  entry_type text not null check (entry_type in (
    'gift_contribution',
    'list_overflow_bonus',
    'platform_tip',
    'stripe_fee',
    'stripe_fee_refund',
    'refund_gift_funds',
    'refund_platform_tip',
    'dispute_hold',
    'dispute_fee',
    'dispute_won_release',
    'merchant_purchase',
    'parent_payout'
  )),
  account_bucket text not null check (account_bucket in (
    'gift_funds',
    'platform_revenue',
    'payment_fees',
    'disputes'
  )),
  amount_cents integer not null check (amount_cents <> 0),
  currency text not null default 'eur',
  parent_id uuid references public.profiles (id) on delete set null,
  list_id uuid references public.lists (id) on delete set null,
  gift_id uuid references public.gifts (id) on delete set null,
  contribution_id uuid references public.contributions (id) on delete set null,
  stripe_session_id text,
  stripe_payment_intent_id text,
  stripe_charge_id text,
  stripe_balance_transaction_id text,
  stripe_event_ref text,
  description text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_ledger_entries_parent_id
  on public.ledger_entries (parent_id);

create index if not exists idx_ledger_entries_list_id
  on public.ledger_entries (list_id);

create index if not exists idx_ledger_entries_gift_id
  on public.ledger_entries (gift_id);

create index if not exists idx_ledger_entries_contribution_id
  on public.ledger_entries (contribution_id);

create index if not exists idx_ledger_entries_created_at
  on public.ledger_entries (created_at desc);

create index if not exists idx_ledger_entries_bucket_type
  on public.ledger_entries (account_bucket, entry_type);

alter table public.ledger_entries enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'ledger_entries'
      and policyname = 'Deny client access to ledger_entries'
  ) then
    create policy "Deny client access to ledger_entries"
      on public.ledger_entries for all
      to anon, authenticated
      using (false)
      with check (false);
  end if;
end $$;

create or replace function public.prevent_ledger_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'public.ledger_entries est immuable (append-only) : enregistrez une écriture de contre-passation.';
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_ledger_entries_immutable'
      and tgrelid = 'public.ledger_entries'::regclass
  ) then
    create trigger trg_ledger_entries_immutable
      before update or delete on public.ledger_entries
      for each row execute function public.prevent_ledger_mutation();
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 3. Mise à jour de record_stripe_contribution (même signature à 7 arguments)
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
    raise exception 'Montant de pourboire invalide.';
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
          'Cagnotte Stripe confirmée (%s €) par %s. Vérification du meilleur prix chez %s et déclenchement de l''agent d''achat.',
          trim(to_char(coalesce(v_gift_info.price_cents, 0) / 100.0, 'FM999990D00')),
          v_clean_name,
          coalesce(v_gift_info.merchant, 'le marchand')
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
      format('Pourboire soutien CadeauBot (%s)', v_clean_name),
      jsonb_build_object('list_slug', v_list.slug)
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
-- 4. RPC 1 : Attacher les IDs Stripe (pi/ch/txn) & les frais réels BalanceTransaction
-- ----------------------------------------------------------------------------
create or replace function public.attach_stripe_settlement_details(
  p_stripe_session_id text,
  p_stripe_payment_intent_id text,
  p_stripe_charge_id text,
  p_stripe_balance_transaction_id text,
  p_stripe_fee_cents integer,
  p_net_cents integer,
  p_currency text default 'eur'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session_id text := nullif(trim(coalesce(p_stripe_session_id, '')), '');
  v_pi_id text := nullif(trim(coalesce(p_stripe_payment_intent_id, '')), '');
  v_charge_id text := nullif(trim(coalesce(p_stripe_charge_id, '')), '');
  v_bt_id text := nullif(trim(coalesce(p_stripe_balance_transaction_id, '')), '');
  v_currency text := coalesce(nullif(lower(trim(coalesce(p_currency, ''))), ''), 'eur');
  v_fee_cents integer := greatest(0, coalesce(p_stripe_fee_cents, 0));
  v_contrib record;
  v_fee_inserted boolean := false;
  v_fee_entry_id uuid;
begin
  select c.id,
         c.list_id,
         coalesce(c.parent_id, l.parent_id) as parent_id,
         c.gift_id,
         c.stripe_session_id,
         c.amount_cents,
         c.tip_cents
  into v_contrib
  from public.contributions c
  left join public.lists l on l.id = c.list_id
  where (v_session_id is not null and c.stripe_session_id = v_session_id)
     or (v_pi_id is not null and c.stripe_payment_intent_id = v_pi_id)
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', 'contribution_not_found');
  end if;

  update public.contributions
  set parent_id = coalesce(parent_id, v_contrib.parent_id),
      stripe_payment_intent_id = coalesce(v_pi_id, stripe_payment_intent_id),
      stripe_charge_id = coalesce(v_charge_id, stripe_charge_id),
      stripe_balance_transaction_id = coalesce(v_bt_id, stripe_balance_transaction_id),
      stripe_fee_cents = case when v_fee_cents > 0 then v_fee_cents else stripe_fee_cents end,
      net_cents = case when p_net_cents is not null then p_net_cents else net_cents end,
      currency = v_currency,
      paid_at = coalesce(paid_at, now())
  where id = v_contrib.id;

  if v_fee_cents > 0 then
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
      stripe_payment_intent_id,
      stripe_charge_id,
      stripe_balance_transaction_id,
      description,
      metadata
    ) values (
      format('fee:%s', coalesce(v_bt_id, v_charge_id, v_contrib.stripe_session_id, v_contrib.id::text)),
      'stripe_fee',
      'payment_fees',
      -abs(v_fee_cents),
      v_currency,
      v_contrib.parent_id,
      v_contrib.list_id,
      v_contrib.gift_id,
      v_contrib.id,
      v_contrib.stripe_session_id,
      v_pi_id,
      v_charge_id,
      v_bt_id,
      'Frais de traitement Stripe (BalanceTransaction)',
      jsonb_build_object(
        'gross_cents', v_contrib.amount_cents + v_contrib.tip_cents,
        'net_cents', p_net_cents
      )
    )
    on conflict (idempotency_key) do nothing
    returning id into v_fee_entry_id;

    v_fee_inserted := v_fee_entry_id is not null;
  end if;

  return jsonb_build_object(
    'ok', true,
    'contribution_id', v_contrib.id,
    'fee_cents', v_fee_cents,
    'fee_ledger_inserted', v_fee_inserted
  );
end;
$$;

revoke execute on function public.attach_stripe_settlement_details(text, text, text, text, integer, integer, text)
  from public, anon, authenticated;
grant execute on function public.attach_stripe_settlement_details(text, text, text, text, integer, integer, text)
  to service_role;

-- ----------------------------------------------------------------------------
-- 5. RPC 2 : Enregistrer un remboursement Stripe (total ou partiel) + contre-passation
-- ----------------------------------------------------------------------------
create or replace function public.record_stripe_refund(
  p_stripe_refund_id text,
  p_stripe_charge_id text,
  p_stripe_payment_intent_id text,
  p_refund_amount_cents integer,
  p_charge_amount_refunded_cents integer,
  p_charge_fully_refunded boolean,
  p_stripe_balance_transaction_id text default null,
  p_fee_refund_cents integer default 0,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_refund_id text := nullif(trim(coalesce(p_stripe_refund_id, '')), '');
  v_charge_id text := nullif(trim(coalesce(p_stripe_charge_id, '')), '');
  v_pi_id text := nullif(trim(coalesce(p_stripe_payment_intent_id, '')), '');
  v_bt_id text := nullif(trim(coalesce(p_stripe_balance_transaction_id, '')), '');
  v_contrib record;
  v_rem_gift_cents integer := 0;
  v_rem_tip_cents integer := 0;
  v_refund_rem integer := greatest(0, coalesce(p_refund_amount_cents, 0));
  v_refund_gift integer := 0;
  v_refund_tip integer := 0;
  v_fee_refund integer := greatest(0, coalesce(p_fee_refund_cents, 0));
  v_new_refunded_total integer := 0;
  v_is_fully_refunded boolean := false;
  v_to_revert integer := 0;
  v_alloc_gift record;
  v_gift record;
  v_delta integer := 0;
  v_has_purchased_gift boolean := false;
begin
  if v_refund_id is null then
    raise exception 'Identifiant de remboursement Stripe manquant.';
  end if;

  select c.*,
         coalesce(c.parent_id, l.parent_id) as resolved_parent_id,
         l.title as list_title
  into v_contrib
  from public.contributions c
  left join public.lists l on l.id = c.list_id
  where (v_charge_id is not null and c.stripe_charge_id = v_charge_id)
     or (v_pi_id is not null and c.stripe_payment_intent_id = v_pi_id)
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', 'contribution_not_found');
  end if;

  v_new_refunded_total := greatest(v_contrib.refunded_cents, coalesce(p_charge_amount_refunded_cents, v_refund_rem));
  v_is_fully_refunded := coalesce(p_charge_fully_refunded, false)
    or v_new_refunded_total >= (v_contrib.amount_cents + v_contrib.tip_cents);

  if exists (
    select 1 from public.ledger_entries
    where idempotency_key in (
      format('refund:%s:gift', v_refund_id),
      format('refund:%s:tip', v_refund_id)
    )
  ) then
    update public.contributions
    set refunded_cents = v_new_refunded_total,
        payment_status = case when v_is_fully_refunded then 'refunded' else payment_status end,
        refunded_at = coalesce(refunded_at, now())
    where id = v_contrib.id;

    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'contribution_id', v_contrib.id
    );
  end if;

  select
    coalesce(sum(case when entry_type in ('gift_contribution', 'list_overflow_bonus', 'refund_gift_funds') then amount_cents else 0 end), 0),
    coalesce(sum(case when entry_type in ('platform_tip', 'refund_platform_tip') then amount_cents else 0 end), 0)
  into v_rem_gift_cents, v_rem_tip_cents
  from public.ledger_entries
  where contribution_id = v_contrib.id;

  v_refund_gift := least(v_refund_rem, greatest(0, v_rem_gift_cents));
  v_refund_tip := least(greatest(0, v_refund_rem - v_refund_gift), greatest(0, v_rem_tip_cents));

  if v_refund_gift > 0 then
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
      stripe_payment_intent_id,
      stripe_charge_id,
      stripe_balance_transaction_id,
      stripe_event_ref,
      description,
      metadata
    ) values (
      format('refund:%s:gift', v_refund_id),
      'refund_gift_funds',
      'gift_funds',
      -abs(v_refund_gift),
      v_contrib.currency,
      v_contrib.resolved_parent_id,
      v_contrib.list_id,
      v_contrib.gift_id,
      v_contrib.id,
      v_contrib.stripe_session_id,
      coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
      coalesce(v_charge_id, v_contrib.stripe_charge_id),
      v_bt_id,
      v_refund_id,
      format('Remboursement Stripe fonds cagnotte (%s)', v_contrib.guest_name),
      jsonb_build_object('reason', coalesce(p_reason, 'requested_by_customer'))
    )
    on conflict (idempotency_key) do nothing;
  end if;

  if v_refund_tip > 0 then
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
      stripe_payment_intent_id,
      stripe_charge_id,
      stripe_balance_transaction_id,
      stripe_event_ref,
      description,
      metadata
    ) values (
      format('refund:%s:tip', v_refund_id),
      'refund_platform_tip',
      'platform_revenue',
      -abs(v_refund_tip),
      v_contrib.currency,
      v_contrib.resolved_parent_id,
      v_contrib.list_id,
      v_contrib.gift_id,
      v_contrib.id,
      v_contrib.stripe_session_id,
      coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
      coalesce(v_charge_id, v_contrib.stripe_charge_id),
      v_bt_id,
      v_refund_id,
      format('Remboursement Stripe pourboire CadeauBot (%s)', v_contrib.guest_name),
      jsonb_build_object('reason', coalesce(p_reason, 'requested_by_customer'))
    )
    on conflict (idempotency_key) do nothing;
  end if;

  if v_fee_refund > 0 then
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
      stripe_payment_intent_id,
      stripe_charge_id,
      stripe_balance_transaction_id,
      stripe_event_ref,
      description
    ) values (
      format('refund:%s:fee', v_refund_id),
      'stripe_fee_refund',
      'payment_fees',
      abs(v_fee_refund),
      v_contrib.currency,
      v_contrib.resolved_parent_id,
      v_contrib.list_id,
      v_contrib.gift_id,
      v_contrib.id,
      v_contrib.stripe_session_id,
      coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
      coalesce(v_charge_id, v_contrib.stripe_charge_id),
      v_bt_id,
      v_refund_id,
      'Rétrocession frais Stripe sur remboursement'
    )
    on conflict (idempotency_key) do nothing;
  end if;

  update public.contributions
  set refunded_cents = v_new_refunded_total,
      payment_status = case when v_is_fully_refunded then 'refunded' else payment_status end,
      refunded_at = coalesce(refunded_at, now())
  where id = v_contrib.id;

  if v_refund_gift > 0 then
    v_to_revert := v_refund_gift;

    for v_alloc_gift in
      select gift_id, sum(amount_cents)::integer as orig_cents
      from public.ledger_entries
      where contribution_id = v_contrib.id
        and entry_type = 'gift_contribution'
        and gift_id is not null
      group by gift_id
      order by max(created_at) desc
    loop
      exit when v_to_revert <= 0;

      select id, title, price_cents, funded_cents, status
      into v_gift
      from public.gifts
      where id = v_alloc_gift.gift_id
      for update;

      if found then
        if v_gift.status in ('funding', 'funded', 'agent_checking') then
          v_delta := least(v_to_revert, greatest(0, v_alloc_gift.orig_cents), greatest(0, v_gift.funded_cents));
          if v_delta > 0 then
            update public.gifts
            set funded_cents = greatest(0, funded_cents - v_delta),
                status = case
                  when greatest(0, funded_cents - v_delta) < price_cents then 'funding'
                  else status
                end,
                updated_at = now()
            where id = v_gift.id;
            v_to_revert := v_to_revert - v_delta;
          end if;
        elsif v_gift.status = 'purchased' then
          v_has_purchased_gift := true;
        end if;
      end if;
    end loop;

    if v_to_revert > 0 then
      update public.lists
      set bonus_savings_cents = greatest(0, bonus_savings_cents - v_to_revert),
          updated_at = now()
      where id = v_contrib.list_id;
    end if;
  end if;

  insert into public.agent_logs (
    list_id,
    gift_id,
    status,
    title,
    detail,
    badge
  ) values (
    v_contrib.list_id,
    v_contrib.gift_id,
    'warning',
    format('Remboursement Stripe enregistré (%s €)', trim(to_char(v_refund_rem / 100.0, 'FM999990D00'))),
    format(
      'Remboursement %s pour %s (%s € cagnotte, %s € pourboire).%s',
      v_refund_id,
      v_contrib.guest_name,
      trim(to_char(v_refund_gift / 100.0, 'FM999990D00')),
      trim(to_char(v_refund_tip / 100.0, 'FM999990D00')),
      case when v_has_purchased_gift then ' Attention : un cadeau concerné est déjà marqué purchased.' else '' end
    ),
    'Remboursement Stripe'
  );

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'contribution_id', v_contrib.id,
    'refunded_gift_cents', v_refund_gift,
    'refunded_tip_cents', v_refund_tip,
    'fully_refunded', v_is_fully_refunded
  );
end;
$$;

revoke execute on function public.record_stripe_refund(text, text, text, integer, integer, boolean, text, integer, text)
  from public, anon, authenticated;
grant execute on function public.record_stripe_refund(text, text, text, integer, integer, boolean, text, integer, text)
  to service_role;

-- ----------------------------------------------------------------------------
-- 6. RPC 3 : Enregistrer les litiges / contestations Stripe (charge.dispute.*)
-- ----------------------------------------------------------------------------
create or replace function public.record_stripe_dispute(
  p_stripe_dispute_id text,
  p_stripe_charge_id text,
  p_stripe_payment_intent_id text,
  p_event_phase text,
  p_dispute_status text,
  p_amount_cents integer,
  p_fee_cents integer default 0,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_dispute_id text := nullif(trim(coalesce(p_stripe_dispute_id, '')), '');
  v_charge_id text := nullif(trim(coalesce(p_stripe_charge_id, '')), '');
  v_pi_id text := nullif(trim(coalesce(p_stripe_payment_intent_id, '')), '');
  v_phase text := lower(trim(coalesce(p_event_phase, '')));
  v_status text := lower(trim(coalesce(p_dispute_status, '')));
  v_amount integer := greatest(0, coalesce(p_amount_cents, 0));
  v_fee integer := greatest(0, coalesce(p_fee_cents, 0));
  v_contrib record;
begin
  if v_dispute_id is null then
    raise exception 'Identifiant de litige Stripe manquant.';
  end if;

  select c.*, coalesce(c.parent_id, l.parent_id) as resolved_parent_id
  into v_contrib
  from public.contributions c
  left join public.lists l on l.id = c.list_id
  where (v_charge_id is not null and c.stripe_charge_id = v_charge_id)
     or (v_pi_id is not null and c.stripe_payment_intent_id = v_pi_id)
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', 'contribution_not_found');
  end if;

  update public.contributions
  set stripe_dispute_id = v_dispute_id,
      dispute_status = case
        when v_status in (
          'warning_needs_response',
          'warning_under_review',
          'warning_closed',
          'needs_response',
          'under_review',
          'won',
          'lost'
        ) then v_status
        else dispute_status
      end
  where id = v_contrib.id;

  if v_phase = 'created' then
    if v_amount > 0 then
      insert into public.ledger_entries (
        idempotency_key, entry_type, account_bucket, amount_cents, currency,
        parent_id, list_id, gift_id, contribution_id,
        stripe_session_id, stripe_payment_intent_id, stripe_charge_id, stripe_event_ref,
        description, metadata
      ) values (
        format('dispute:%s:created', v_dispute_id),
        'dispute_hold',
        'disputes',
        -abs(v_amount),
        v_contrib.currency,
        v_contrib.resolved_parent_id,
        v_contrib.list_id,
        v_contrib.gift_id,
        v_contrib.id,
        v_contrib.stripe_session_id,
        coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
        coalesce(v_charge_id, v_contrib.stripe_charge_id),
        v_dispute_id,
        format('Blocage contestation Stripe (%s)', coalesce(p_reason, 'dispute')),
        jsonb_build_object('status', v_status, 'reason', p_reason)
      )
      on conflict (idempotency_key) do nothing;
    end if;

    if v_fee > 0 then
      insert into public.ledger_entries (
        idempotency_key, entry_type, account_bucket, amount_cents, currency,
        parent_id, list_id, gift_id, contribution_id,
        stripe_session_id, stripe_payment_intent_id, stripe_charge_id, stripe_event_ref,
        description
      ) values (
        format('dispute:%s:fee', v_dispute_id),
        'dispute_fee',
        'payment_fees',
        -abs(v_fee),
        v_contrib.currency,
        v_contrib.resolved_parent_id,
        v_contrib.list_id,
        v_contrib.gift_id,
        v_contrib.id,
        v_contrib.stripe_session_id,
        coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
        coalesce(v_charge_id, v_contrib.stripe_charge_id),
        v_dispute_id,
        'Frais de contestation Stripe'
      )
      on conflict (idempotency_key) do nothing;
    end if;

    insert into public.agent_logs (list_id, gift_id, status, title, detail, badge)
    values (
      v_contrib.list_id,
      v_contrib.gift_id,
      'warning',
      format('Litige Stripe ouvert (%s €)', trim(to_char(v_amount / 100.0, 'FM999990D00'))),
      format('Contestation %s reçue sur la contribution de %s (motif : %s).', v_dispute_id, v_contrib.guest_name, coalesce(p_reason, 'non précisé')),
      'Litige Stripe'
    );
  elsif v_phase = 'closed' and v_status = 'won' then
    if v_amount > 0 then
      insert into public.ledger_entries (
        idempotency_key, entry_type, account_bucket, amount_cents, currency,
        parent_id, list_id, gift_id, contribution_id,
        stripe_session_id, stripe_payment_intent_id, stripe_charge_id, stripe_event_ref,
        description, metadata
      ) values (
        format('dispute:%s:won', v_dispute_id),
        'dispute_won_release',
        'disputes',
        abs(v_amount),
        v_contrib.currency,
        v_contrib.resolved_parent_id,
        v_contrib.list_id,
        v_contrib.gift_id,
        v_contrib.id,
        v_contrib.stripe_session_id,
        coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
        coalesce(v_charge_id, v_contrib.stripe_charge_id),
        v_dispute_id,
        'Libération fonds — litige Stripe gagné',
        jsonb_build_object('status', v_status)
      )
      on conflict (idempotency_key) do nothing;
    end if;

    if v_fee > 0 then
      insert into public.ledger_entries (
        idempotency_key, entry_type, account_bucket, amount_cents, currency,
        parent_id, list_id, gift_id, contribution_id,
        stripe_session_id, stripe_payment_intent_id, stripe_charge_id, stripe_event_ref,
        description
      ) values (
        format('dispute:%s:fee_refund', v_dispute_id),
        'stripe_fee_refund',
        'payment_fees',
        abs(v_fee),
        v_contrib.currency,
        v_contrib.resolved_parent_id,
        v_contrib.list_id,
        v_contrib.gift_id,
        v_contrib.id,
        v_contrib.stripe_session_id,
        coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
        coalesce(v_charge_id, v_contrib.stripe_charge_id),
        v_dispute_id,
        'Restitution frais contestation — litige gagné'
      )
      on conflict (idempotency_key) do nothing;
    end if;

    insert into public.agent_logs (list_id, gift_id, status, title, detail, badge)
    values (
      v_contrib.list_id,
      v_contrib.gift_id,
      'done',
      format('Litige Stripe gagné (%s €)', trim(to_char(v_amount / 100.0, 'FM999990D00'))),
      format('La contestation %s a été tranchée en votre faveur et les fonds sont libérés.', v_dispute_id),
      'Litige gagné'
    );
  elsif v_phase = 'closed' and v_status = 'lost' then
    insert into public.agent_logs (list_id, gift_id, status, title, detail, badge)
    values (
      v_contrib.list_id,
      v_contrib.gift_id,
      'warning',
      format('Litige Stripe perdu (%s €)', trim(to_char(v_amount / 100.0, 'FM999990D00'))),
      format('La contestation %s sur la contribution de %s a été perdue (vérifier les achats associés).', v_dispute_id, v_contrib.guest_name),
      'Litige perdu'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'contribution_id', v_contrib.id,
    'dispute_id', v_dispute_id,
    'dispute_status', v_status
  );
end;
$$;

revoke execute on function public.record_stripe_dispute(text, text, text, text, text, integer, integer, text)
  from public, anon, authenticated;
grant execute on function public.record_stripe_dispute(text, text, text, text, text, integer, integer, text)
  to service_role;

-- ----------------------------------------------------------------------------
-- 7. Vues SQL Back-Office (security_invoker = true, sans produit cartésien)
-- ----------------------------------------------------------------------------
create or replace view public.v_accounting_ledger
with (security_invoker = true) as
select
  le.id,
  le.created_at,
  le.idempotency_key,
  le.entry_type,
  le.account_bucket,
  le.amount_cents,
  round((le.amount_cents / 100.0)::numeric, 2) as amount_euros,
  le.currency,
  coalesce(le.parent_id, l.parent_id) as parent_id,
  p.email as parent_email,
  p.full_name as parent_name,
  le.list_id,
  l.slug as list_slug,
  l.title as list_title,
  le.gift_id,
  g.title as gift_title,
  le.contribution_id,
  c.guest_name,
  c.payment_status,
  coalesce(le.stripe_session_id, c.stripe_session_id) as stripe_session_id,
  coalesce(le.stripe_payment_intent_id, c.stripe_payment_intent_id) as stripe_payment_intent_id,
  coalesce(le.stripe_charge_id, c.stripe_charge_id) as stripe_charge_id,
  coalesce(le.stripe_balance_transaction_id, c.stripe_balance_transaction_id) as stripe_balance_transaction_id,
  le.stripe_event_ref,
  le.description,
  le.metadata
from public.ledger_entries le
left join public.lists l on l.id = le.list_id
left join public.profiles p on p.id = coalesce(le.parent_id, l.parent_id)
left join public.gifts g on g.id = le.gift_id
left join public.contributions c on c.id = le.contribution_id;

create or replace view public.v_accounting_reconciliation
with (security_invoker = true) as
with ledger_by_list as (
  select
    le.list_id,
    count(*)::integer as ledger_entries_count,
    coalesce(sum(case when le.entry_type in ('gift_contribution', 'list_overflow_bonus') then le.amount_cents else 0 end), 0)::bigint as gift_funds_in_cents,
    coalesce(sum(case when le.entry_type = 'refund_gift_funds' then le.amount_cents else 0 end), 0)::bigint as gift_funds_refunded_cents,
    coalesce(sum(case when le.entry_type = 'merchant_purchase' then le.amount_cents else 0 end), 0)::bigint as gift_purchases_cents,
    coalesce(sum(case when le.entry_type = 'parent_payout' then le.amount_cents else 0 end), 0)::bigint as parent_payouts_cents,
    coalesce(sum(case when le.account_bucket = 'gift_funds' then le.amount_cents else 0 end), 0)::bigint as gift_funds_balance_cents,
    coalesce(sum(case when le.entry_type = 'platform_tip' then le.amount_cents else 0 end), 0)::bigint as platform_tips_in_cents,
    coalesce(sum(case when le.entry_type = 'refund_platform_tip' then le.amount_cents else 0 end), 0)::bigint as platform_tips_refunded_cents,
    coalesce(sum(case when le.account_bucket = 'platform_revenue' then le.amount_cents else 0 end), 0)::bigint as platform_revenue_net_cents,
    coalesce(sum(case when le.account_bucket = 'payment_fees' then le.amount_cents else 0 end), 0)::bigint as stripe_fees_net_cents,
    coalesce(sum(case when le.account_bucket = 'disputes' then le.amount_cents else 0 end), 0)::bigint as disputes_net_cents,
    coalesce(sum(case when le.entry_type in ('stripe_fee_refund', 'dispute_fee', 'dispute_hold', 'dispute_won_release', 'merchant_purchase', 'parent_payout') then le.amount_cents else 0 end), 0)::bigint as other_ledger_adjustments_cents,
    coalesce(sum(le.amount_cents), 0)::bigint as expected_stripe_net_balance_cents
  from public.ledger_entries le
  where le.list_id is not null
  group by le.list_id
),
contribs_by_list as (
  select
    c.list_id,
    count(*) filter (where c.payment_status = 'paid')::integer as paid_contributions_count,
    count(*) filter (where c.payment_status = 'refunded')::integer as refunded_contributions_count,
    count(*) filter (where c.dispute_status in ('warning_needs_response', 'warning_under_review', 'needs_response', 'under_review'))::integer as active_disputes_count,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then (c.amount_cents + c.tip_cents) else 0 end), 0)::bigint as gross_paid_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then c.stripe_fee_cents else 0 end), 0)::bigint as stripe_fees_recorded_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then
      case
        when c.stripe_balance_transaction_id is not null then c.net_cents
        else (c.amount_cents + c.tip_cents - c.stripe_fee_cents)
      end
    else 0 end), 0)::bigint as stripe_net_settled_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then c.refunded_cents else 0 end), 0)::bigint as total_refunded_cents
  from public.contributions c
  group by c.list_id
)
select
  l.parent_id,
  p.email as parent_email,
  p.full_name as parent_name,
  l.id as list_id,
  l.slug as list_slug,
  l.title as list_title,
  l.status as list_status,
  coalesce(cb.paid_contributions_count, 0) as paid_contributions_count,
  coalesce(cb.refunded_contributions_count, 0) as refunded_contributions_count,
  coalesce(cb.active_disputes_count, 0) as active_disputes_count,
  coalesce(lb.ledger_entries_count, 0) as ledger_entries_count,
  coalesce(lb.gift_funds_in_cents, 0) as gift_funds_in_cents,
  coalesce(lb.gift_funds_refunded_cents, 0) as gift_funds_refunded_cents,
  coalesce(lb.gift_purchases_cents, 0) as gift_purchases_cents,
  coalesce(lb.parent_payouts_cents, 0) as parent_payouts_cents,
  coalesce(lb.gift_funds_balance_cents, 0) as gift_funds_balance_cents,
  coalesce(lb.platform_tips_in_cents, 0) as platform_tips_in_cents,
  coalesce(lb.platform_tips_refunded_cents, 0) as platform_tips_refunded_cents,
  coalesce(lb.platform_revenue_net_cents, 0) as platform_revenue_net_cents,
  coalesce(lb.stripe_fees_net_cents, 0) as stripe_fees_net_cents,
  coalesce(lb.disputes_net_cents, 0) as disputes_net_cents,
  coalesce(lb.expected_stripe_net_balance_cents, 0) as expected_stripe_net_balance_cents,
  coalesce(cb.gross_paid_cents, 0) as gross_paid_cents,
  coalesce(cb.stripe_fees_recorded_cents, 0) as stripe_fees_recorded_cents,
  coalesce(cb.stripe_net_settled_cents, 0) as stripe_net_settled_cents,
  coalesce(cb.total_refunded_cents, 0) as total_refunded_cents,
  (coalesce(cb.stripe_net_settled_cents, 0) - coalesce(cb.total_refunded_cents, 0) + coalesce(lb.other_ledger_adjustments_cents, 0))::bigint as contributions_net_check_cents,
  (coalesce(lb.expected_stripe_net_balance_cents, 0) - (coalesce(cb.stripe_net_settled_cents, 0) - coalesce(cb.total_refunded_cents, 0) + coalesce(lb.other_ledger_adjustments_cents, 0)))::bigint as reconciliation_diff_cents
from public.lists l
left join public.profiles p on p.id = l.parent_id
left join ledger_by_list lb on lb.list_id = l.id
left join contribs_by_list cb on cb.list_id = l.id
where coalesce(cb.paid_contributions_count, 0) > 0
   or coalesce(cb.refunded_contributions_count, 0) > 0
   or coalesce(lb.ledger_entries_count, 0) > 0;

create or replace view public.v_accounting_global_summary
with (security_invoker = true) as
select
  count(*)::integer as lists_with_activity_count,
  coalesce(sum(paid_contributions_count), 0)::bigint as total_paid_contributions,
  coalesce(sum(refunded_contributions_count), 0)::bigint as total_refunded_contributions,
  coalesce(sum(active_disputes_count), 0)::bigint as total_active_disputes,
  coalesce(sum(gross_paid_cents), 0)::bigint as total_gross_paid_cents,
  coalesce(sum(gift_funds_in_cents), 0)::bigint as total_gift_funds_in_cents,
  coalesce(sum(gift_funds_balance_cents), 0)::bigint as total_gift_funds_balance_cents,
  coalesce(sum(platform_revenue_net_cents), 0)::bigint as total_platform_revenue_net_cents,
  coalesce(sum(stripe_fees_net_cents), 0)::bigint as total_stripe_fees_net_cents,
  coalesce(sum(disputes_net_cents), 0)::bigint as total_disputes_net_cents,
  coalesce(sum(expected_stripe_net_balance_cents), 0)::bigint as total_expected_stripe_net_balance_cents,
  coalesce(sum(reconciliation_diff_cents), 0)::bigint as total_reconciliation_diff_cents
from public.v_accounting_reconciliation;

-- ----------------------------------------------------------------------------
-- 8. Backfill idempotent des contributions Stripe existantes
-- ----------------------------------------------------------------------------
update public.contributions c
set parent_id = l.parent_id,
    paid_at = coalesce(c.paid_at, c.created_at)
from public.lists l
where l.id = c.list_id
  and (c.parent_id is null or (c.payment_status = 'paid' and c.paid_at is null));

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
  stripe_payment_intent_id,
  stripe_charge_id,
  stripe_balance_transaction_id,
  description,
  metadata,
  created_at
)
select
  format('session:%s:gift:%s', coalesce(nullif(trim(c.stripe_session_id), ''), c.id::text), coalesce(c.gift_id::text, 'none')),
  'gift_contribution',
  'gift_funds',
  c.amount_cents,
  coalesce(c.currency, 'eur'),
  coalesce(c.parent_id, l.parent_id),
  c.list_id,
  c.gift_id,
  c.id,
  c.stripe_session_id,
  c.stripe_payment_intent_id,
  c.stripe_charge_id,
  c.stripe_balance_transaction_id,
  format('Backfill cagnotte cadeau (%s)', c.guest_name),
  jsonb_build_object('backfill', true, 'list_slug', l.slug),
  c.created_at
from public.contributions c
join public.lists l on l.id = c.list_id
where c.payment_status in ('paid', 'refunded')
  and not exists (
    select 1 from public.ledger_entries le
    where le.contribution_id = c.id
      and le.entry_type in ('gift_contribution', 'list_overflow_bonus')
  )
on conflict (idempotency_key) do nothing;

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
  stripe_payment_intent_id,
  stripe_charge_id,
  stripe_balance_transaction_id,
  description,
  metadata,
  created_at
)
select
  format('session:%s:tip', coalesce(nullif(trim(c.stripe_session_id), ''), c.id::text)),
  'platform_tip',
  'platform_revenue',
  c.tip_cents,
  coalesce(c.currency, 'eur'),
  coalesce(c.parent_id, l.parent_id),
  c.list_id,
  c.gift_id,
  c.id,
  c.stripe_session_id,
  c.stripe_payment_intent_id,
  c.stripe_charge_id,
  c.stripe_balance_transaction_id,
  format('Backfill pourboire CadeauBot (%s)', c.guest_name),
  jsonb_build_object('backfill', true, 'list_slug', l.slug),
  c.created_at
from public.contributions c
join public.lists l on l.id = c.list_id
where c.payment_status in ('paid', 'refunded')
  and c.tip_cents > 0
  and not exists (
    select 1 from public.ledger_entries le
    where le.contribution_id = c.id
      and le.entry_type = 'platform_tip'
  )
on conflict (idempotency_key) do nothing;

-- ----------------------------------------------------------------------------
-- 9. Verrouillage des privilèges Grand Livre & Vues Back-Office (service_role)
-- ----------------------------------------------------------------------------
revoke all on table public.ledger_entries from public, anon, authenticated;
grant select, insert on table public.ledger_entries to service_role;

revoke all on public.v_accounting_ledger, public.v_accounting_reconciliation, public.v_accounting_global_summary
  from public, anon, authenticated;
grant select on public.v_accounting_ledger, public.v_accounting_reconciliation, public.v_accounting_global_summary
  to service_role;
