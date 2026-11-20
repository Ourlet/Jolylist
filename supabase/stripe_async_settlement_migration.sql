-- ============================================================================
-- CadeauBot — Règlement Stripe asynchrone (BalanceTransaction) & Charge Hooks
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Corriger attach_stripe_settlement_details (ne jamais simuler de règlement sans BalanceTransaction)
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
     or (v_charge_id is not null and c.stripe_charge_id = v_charge_id)
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', 'contribution_not_found');
  end if;

  -- Si Stripe n'a pas encore généré la BalanceTransaction (cas fréquent à T+0ms),
  -- on attache uniquement pi_ / ch_ sans inventer de devise ou montant net de règlement.
  if v_bt_id is null then
    update public.contributions
    set parent_id = coalesce(parent_id, v_contrib.parent_id),
        stripe_payment_intent_id = coalesce(v_pi_id, stripe_payment_intent_id),
        stripe_charge_id = coalesce(v_charge_id, stripe_charge_id),
        paid_at = coalesce(paid_at, now())
    where id = v_contrib.id;

    return jsonb_build_object(
      'ok', true,
      'contribution_id', v_contrib.id,
      'pending_balance_transaction', true
    );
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
      stripe_balance_transaction_id = v_bt_id,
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
      format('fee:%s', v_bt_id),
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
-- 2. Durcir v_accounting_reconciliation (exclure lignes sans BalanceTransaction du cumul settlement)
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
    coalesce(max(c.settlement_currency) filter (where c.stripe_balance_transaction_id is not null), 'eur') as settlement_currency,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then (c.amount_cents + c.tip_cents) else 0 end), 0)::bigint as gross_paid_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then c.stripe_fee_cents else 0 end), 0)::bigint as stripe_fees_recorded_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') and c.stripe_balance_transaction_id is not null then c.settlement_gross_cents else 0 end), 0)::bigint as settlement_gross_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') and c.stripe_balance_transaction_id is not null then c.net_cents else 0 end), 0)::bigint as stripe_net_settled_cents,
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

revoke all on public.v_accounting_reconciliation
  from public, anon, authenticated;
grant select on public.v_accounting_reconciliation
  to service_role;

-- ----------------------------------------------------------------------------
-- 3. Nettoyage préventif des lignes encore sans BalanceTransaction
-- ----------------------------------------------------------------------------
update public.contributions
set settlement_currency = null,
    settlement_gross_cents = 0,
    net_cents = 0,
    settlement_exchange_rate = null
where stripe_balance_transaction_id is null
  and stripe_payment_intent_id is not null;
