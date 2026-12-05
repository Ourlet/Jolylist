-- ============================================================================
-- CadeauBot — Scénario 8 : Verrouillage concurrence remboursements Stripe
-- et annulation automatique des commandes concierge_orders associées
-- ============================================================================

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
  v_resolved_parent_id uuid;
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

  -- Verrou ligne par ligne sur contributions pour sérialiser d'éventuels webhooks concurrents
  select c.*
  into v_contrib
  from public.contributions c
  where (v_charge_id is not null and c.stripe_charge_id = v_charge_id)
     or (v_pi_id is not null and c.stripe_payment_intent_id = v_pi_id)
  limit 1
  for update;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', 'contribution_not_found');
  end if;

  select coalesce(v_contrib.parent_id, l.parent_id)
  into v_resolved_parent_id
  from public.lists l
  where l.id = v_contrib.list_id
  limit 1;
  v_resolved_parent_id := coalesce(v_resolved_parent_id, v_contrib.parent_id);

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
      -abs(v_refund_gift), v_charge_currency, v_resolved_parent_id,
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
      -abs(v_refund_tip), v_charge_currency, v_resolved_parent_id,
      v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
      coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
      coalesce(v_charge_id, v_contrib.stripe_charge_id),
      v_bt_id, v_refund_id,
      format('Remboursement Stripe frais de conciergerie CadeauBot (%s)', v_contrib.guest_name),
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
      abs(v_fee_refund), v_settlement_currency, v_resolved_parent_id,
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

            if greatest(0, v_gift.funded_cents - v_delta) < v_gift.price_cents then
              update public.concierge_orders
              set workflow_status = 'cancelled',
                  updated_at = now()
              where gift_id = v_gift.id
                and workflow_status in ('proposal_ready', 'parent_approved');
            end if;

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
      'Remboursement %s pour %s (%s € cagnotte, %s € frais de conciergerie).%s',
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

-- Rattrapage des commandes concierge_orders dont le cadeau a déjà été remis sous 100 % par remboursement
update public.concierge_orders co
set workflow_status = 'cancelled',
    updated_at = now()
from public.gifts g
where co.gift_id = g.id
  and g.funded_cents < g.price_cents
  and co.workflow_status in ('proposal_ready', 'parent_approved');
