-- ============================================================================
-- CadeauBot — Réconciliation Multi-Devises (Cagnotte EUR / Règlement Stripe CHF-EUR)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Colonnes additives de devise de règlement sur public.contributions
-- ----------------------------------------------------------------------------
alter table public.contributions
  add column if not exists settlement_currency text,
  add column if not exists settlement_gross_cents integer not null default 0 check (settlement_gross_cents >= 0),
  add column if not exists settlement_exchange_rate numeric(12, 6);

update public.contributions
set settlement_currency = case
      when stripe_balance_transaction_id is not null then coalesce(settlement_currency, currency)
      else settlement_currency
    end,
    settlement_gross_cents = case
      when stripe_balance_transaction_id is not null then greatest(0, net_cents + stripe_fee_cents)
      else settlement_gross_cents
    end,
    settlement_exchange_rate = case
      when stripe_balance_transaction_id is null then settlement_exchange_rate
      when coalesce(settlement_currency, currency) = 'eur' then 1.000000
      else round((greatest(0, net_cents + stripe_fee_cents)::numeric / nullif(amount_cents + tip_cents, 0)), 6)
    end,
    currency = 'eur'
where stripe_balance_transaction_id is not null;

-- ----------------------------------------------------------------------------
-- 2. Mise à jour attach_stripe_settlement_details (conserve contributions.currency = 'eur')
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
  v_settlement_currency text := coalesce(nullif(lower(trim(coalesce(p_currency, ''))), ''), 'eur');
  v_fee_cents integer := greatest(0, coalesce(p_stripe_fee_cents, 0));
  v_net_cents integer := coalesce(p_net_cents, 0);
  v_gross_settlement integer := greatest(0, coalesce(p_net_cents, 0) + greatest(0, coalesce(p_stripe_fee_cents, 0)));
  v_contrib record;
  v_charge_currency text;
  v_exchange_rate numeric(12, 6);
  v_fee_inserted boolean := false;
  v_fee_entry_id uuid;
begin
  select c.id,
         c.list_id,
         coalesce(c.parent_id, l.parent_id) as parent_id,
         c.gift_id,
         c.stripe_session_id,
         c.amount_cents,
         c.tip_cents,
         c.currency
  into v_contrib
  from public.contributions c
  left join public.lists l on l.id = c.list_id
  where (v_session_id is not null and c.stripe_session_id = v_session_id)
     or (v_pi_id is not null and c.stripe_payment_intent_id = v_pi_id)
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', 'contribution_not_found');
  end if;

  v_charge_currency := coalesce(nullif(lower(trim(coalesce(v_contrib.currency, ''))), ''), 'eur');
  v_exchange_rate := case
    when v_settlement_currency = v_charge_currency then 1.000000
    when (v_contrib.amount_cents + v_contrib.tip_cents) > 0 and v_gross_settlement > 0
      then round((v_gross_settlement::numeric / (v_contrib.amount_cents + v_contrib.tip_cents)::numeric), 6)
    else null
  end;

  update public.contributions
  set parent_id = coalesce(parent_id, v_contrib.parent_id),
      stripe_payment_intent_id = coalesce(v_pi_id, stripe_payment_intent_id),
      stripe_charge_id = coalesce(v_charge_id, stripe_charge_id),
      stripe_balance_transaction_id = coalesce(v_bt_id, stripe_balance_transaction_id),
      stripe_fee_cents = case when v_fee_cents > 0 then v_fee_cents else stripe_fee_cents end,
      net_cents = case when p_net_cents is not null then v_net_cents else net_cents end,
      settlement_currency = v_settlement_currency,
      settlement_gross_cents = case when p_net_cents is not null then v_gross_settlement else settlement_gross_cents end,
      settlement_exchange_rate = coalesce(v_exchange_rate, settlement_exchange_rate),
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
      v_settlement_currency,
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
        'settlement_currency', v_settlement_currency,
        'settlement_gross_cents', v_gross_settlement,
        'settlement_net_cents', v_net_cents,
        'charge_currency', v_charge_currency,
        'charge_gross_cents', v_contrib.amount_cents + v_contrib.tip_cents,
        'exchange_rate', v_exchange_rate
      )
    )
    on conflict (idempotency_key) do nothing
    returning id into v_fee_entry_id;

    v_fee_inserted := v_fee_entry_id is not null;
  end if;

  return jsonb_build_object(
    'ok', true,
    'contribution_id', v_contrib.id,
    'settlement_currency', v_settlement_currency,
    'settlement_gross_cents', v_gross_settlement,
    'fee_cents', v_fee_cents,
    'net_cents', v_net_cents,
    'fee_ledger_inserted', v_fee_inserted
  );
end;
$$;

revoke execute on function public.attach_stripe_settlement_details(text, text, text, text, integer, integer, text)
  from public, anon, authenticated;
grant execute on function public.attach_stripe_settlement_details(text, text, text, text, integer, integer, text)
  to service_role;

-- ----------------------------------------------------------------------------
-- 3. Ajustement devise sur record_stripe_refund & record_stripe_dispute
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
  v_charge_currency text;
  v_settlement_currency text;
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

  v_charge_currency := coalesce(v_contrib.currency, 'eur');
  v_settlement_currency := coalesce(v_contrib.settlement_currency, v_charge_currency, 'eur');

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
      idempotency_key, entry_type, account_bucket, amount_cents, currency,
      parent_id, list_id, gift_id, contribution_id,
      stripe_session_id, stripe_payment_intent_id, stripe_charge_id,
      stripe_balance_transaction_id, stripe_event_ref, description, metadata
    ) values (
      format('refund:%s:gift', v_refund_id), 'refund_gift_funds', 'gift_funds',
      -abs(v_refund_gift), v_charge_currency, v_contrib.resolved_parent_id,
      v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
      coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
      coalesce(v_charge_id, v_contrib.stripe_charge_id),
      v_bt_id, v_refund_id,
      format('Remboursement Stripe fonds cagnotte (%s)', v_contrib.guest_name),
      jsonb_build_object('reason', coalesce(p_reason, 'requested_by_customer'))
    )
    on conflict (idempotency_key) do nothing;
  end if;

  if v_refund_tip > 0 then
    insert into public.ledger_entries (
      idempotency_key, entry_type, account_bucket, amount_cents, currency,
      parent_id, list_id, gift_id, contribution_id,
      stripe_session_id, stripe_payment_intent_id, stripe_charge_id,
      stripe_balance_transaction_id, stripe_event_ref, description, metadata
    ) values (
      format('refund:%s:tip', v_refund_id), 'refund_platform_tip', 'platform_revenue',
      -abs(v_refund_tip), v_charge_currency, v_contrib.resolved_parent_id,
      v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
      coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
      coalesce(v_charge_id, v_contrib.stripe_charge_id),
      v_bt_id, v_refund_id,
      format('Remboursement Stripe pourboire CadeauBot (%s)', v_contrib.guest_name),
      jsonb_build_object('reason', coalesce(p_reason, 'requested_by_customer'))
    )
    on conflict (idempotency_key) do nothing;
  end if;

  if v_fee_refund > 0 then
    insert into public.ledger_entries (
      idempotency_key, entry_type, account_bucket, amount_cents, currency,
      parent_id, list_id, gift_id, contribution_id,
      stripe_session_id, stripe_payment_intent_id, stripe_charge_id,
      stripe_balance_transaction_id, stripe_event_ref, description
    ) values (
      format('refund:%s:fee', v_refund_id), 'stripe_fee_refund', 'payment_fees',
      abs(v_fee_refund), v_settlement_currency, v_contrib.resolved_parent_id,
      v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
      coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
      coalesce(v_charge_id, v_contrib.stripe_charge_id),
      v_bt_id, v_refund_id,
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

  insert into public.agent_logs (list_id, gift_id, status, title, detail, badge)
  values (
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
  v_dispute_currency text;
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

  v_dispute_currency := coalesce(v_contrib.settlement_currency, v_contrib.currency, 'eur');

  update public.contributions
  set stripe_dispute_id = v_dispute_id,
      dispute_status = case
        when v_status in (
          'warning_needs_response', 'warning_under_review', 'warning_closed',
          'needs_response', 'under_review', 'won', 'lost'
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
        format('dispute:%s:created', v_dispute_id), 'dispute_hold', 'disputes',
        -abs(v_amount), v_dispute_currency, v_contrib.resolved_parent_id,
        v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
        coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
        coalesce(v_charge_id, v_contrib.stripe_charge_id), v_dispute_id,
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
        format('dispute:%s:fee', v_dispute_id), 'dispute_fee', 'payment_fees',
        -abs(v_fee), v_dispute_currency, v_contrib.resolved_parent_id,
        v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
        coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
        coalesce(v_charge_id, v_contrib.stripe_charge_id), v_dispute_id,
        'Frais de contestation Stripe'
      )
      on conflict (idempotency_key) do nothing;
    end if;

    insert into public.agent_logs (list_id, gift_id, status, title, detail, badge)
    values (
      v_contrib.list_id, v_contrib.gift_id, 'warning',
      format('Litige Stripe ouvert (%s)', v_dispute_currency),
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
        format('dispute:%s:won', v_dispute_id), 'dispute_won_release', 'disputes',
        abs(v_amount), v_dispute_currency, v_contrib.resolved_parent_id,
        v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
        coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
        coalesce(v_charge_id, v_contrib.stripe_charge_id), v_dispute_id,
        'Libération fonds — litige Stripe gagné', jsonb_build_object('status', v_status)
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
        format('dispute:%s:fee_refund', v_dispute_id), 'stripe_fee_refund', 'payment_fees',
        abs(v_fee), v_dispute_currency, v_contrib.resolved_parent_id,
        v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
        coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
        coalesce(v_charge_id, v_contrib.stripe_charge_id), v_dispute_id,
        'Restitution frais contestation — litige gagné'
      )
      on conflict (idempotency_key) do nothing;
    end if;

    insert into public.agent_logs (list_id, gift_id, status, title, detail, badge)
    values (
      v_contrib.list_id, v_contrib.gift_id, 'done',
      format('Litige Stripe gagné (%s)', v_dispute_currency),
      format('La contestation %s a été tranchée en votre faveur et les fonds sont libérés.', v_dispute_id),
      'Litige gagné'
    );
  elsif v_phase = 'closed' and v_status = 'lost' then
    insert into public.agent_logs (list_id, gift_id, status, title, detail, badge)
    values (
      v_contrib.list_id, v_contrib.gift_id, 'warning',
      format('Litige Stripe perdu (%s)', v_dispute_currency),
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
-- 4. Vues de réconciliation multi-devises (ajout colonnes en fin de vue)
-- ----------------------------------------------------------------------------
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
    coalesce(sum(case when le.entry_type in ('stripe_fee_refund', 'dispute_fee') then le.amount_cents else 0 end), 0)::bigint as non_initial_fee_adjustments_cents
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
    coalesce(max(c.currency), 'eur') as charge_currency,
    coalesce(max(c.settlement_currency), 'eur') as settlement_currency,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then (c.amount_cents + c.tip_cents) else 0 end), 0)::bigint as gross_paid_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then c.stripe_fee_cents else 0 end), 0)::bigint as stripe_fees_recorded_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then
      case
        when c.stripe_balance_transaction_id is not null then c.settlement_gross_cents
        else (c.amount_cents + c.tip_cents)
      end
    else 0 end), 0)::bigint as settlement_gross_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then
      case
        when c.stripe_balance_transaction_id is not null then c.net_cents
        else (c.amount_cents + c.tip_cents - c.stripe_fee_cents)
      end
    else 0 end), 0)::bigint as stripe_net_settled_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then c.refunded_cents else 0 end), 0)::bigint as total_refunded_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') and c.stripe_fee_cents > 0
      then round(c.stripe_fee_cents::numeric / nullif(coalesce(c.settlement_exchange_rate, 1.0), 0))
      else 0 end), 0)::bigint as stripe_fee_eur_equiv_cents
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
  (coalesce(cb.settlement_gross_cents, 0) + coalesce(lb.stripe_fees_net_cents, 0) + coalesce(lb.disputes_net_cents, 0))::bigint as expected_stripe_net_balance_cents,
  coalesce(cb.gross_paid_cents, 0) as gross_paid_cents,
  coalesce(cb.stripe_fees_recorded_cents, 0) as stripe_fees_recorded_cents,
  coalesce(cb.stripe_net_settled_cents, 0) as stripe_net_settled_cents,
  coalesce(cb.total_refunded_cents, 0) as total_refunded_cents,
  (coalesce(cb.stripe_net_settled_cents, 0) + coalesce(lb.disputes_net_cents, 0) + coalesce(lb.non_initial_fee_adjustments_cents, 0))::bigint as contributions_net_check_cents,
  (
    abs((coalesce(lb.gift_funds_in_cents, 0) + coalesce(lb.gift_funds_refunded_cents, 0) + coalesce(lb.platform_tips_in_cents, 0) + coalesce(lb.platform_tips_refunded_cents, 0)) - (coalesce(cb.gross_paid_cents, 0) - coalesce(cb.total_refunded_cents, 0)))
    + abs((coalesce(cb.settlement_gross_cents, 0) + coalesce(lb.stripe_fees_net_cents, 0) + coalesce(lb.disputes_net_cents, 0)) - (coalesce(cb.stripe_net_settled_cents, 0) + coalesce(lb.disputes_net_cents, 0) + coalesce(lb.non_initial_fee_adjustments_cents, 0)))
  )::bigint as reconciliation_diff_cents,
  coalesce(cb.charge_currency, 'eur') as charge_currency,
  coalesce(cb.settlement_currency, 'eur') as settlement_currency,
  coalesce(cb.settlement_gross_cents, 0) as settlement_gross_cents,
  ((coalesce(lb.gift_funds_in_cents, 0) + coalesce(lb.gift_funds_refunded_cents, 0) + coalesce(lb.platform_tips_in_cents, 0) + coalesce(lb.platform_tips_refunded_cents, 0)) - (coalesce(cb.gross_paid_cents, 0) - coalesce(cb.total_refunded_cents, 0)))::bigint as eur_reconciliation_diff_cents,
  ((coalesce(cb.settlement_gross_cents, 0) + coalesce(lb.stripe_fees_net_cents, 0) + coalesce(lb.disputes_net_cents, 0)) - (coalesce(cb.stripe_net_settled_cents, 0) + coalesce(lb.disputes_net_cents, 0) + coalesce(lb.non_initial_fee_adjustments_cents, 0)))::bigint as settlement_reconciliation_diff_cents,
  coalesce(cb.stripe_fee_eur_equiv_cents, 0) as stripe_fee_eur_equiv_cents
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
  coalesce(sum(reconciliation_diff_cents), 0)::bigint as total_reconciliation_diff_cents,
  coalesce(string_agg(distinct settlement_currency, ', ' order by settlement_currency), 'eur') as settlement_currencies,
  coalesce(sum(settlement_gross_cents), 0)::bigint as total_settlement_gross_cents,
  coalesce(sum(stripe_fee_eur_equiv_cents), 0)::bigint as total_stripe_fee_eur_equiv_cents,
  coalesce(sum(eur_reconciliation_diff_cents), 0)::bigint as total_eur_reconciliation_diff_cents,
  coalesce(sum(settlement_reconciliation_diff_cents), 0)::bigint as total_settlement_reconciliation_diff_cents
from public.v_accounting_reconciliation;

revoke all on public.v_accounting_reconciliation, public.v_accounting_global_summary
  from public, anon, authenticated;
grant select on public.v_accounting_reconciliation, public.v_accounting_global_summary
  to service_role;
