-- ============================================================================
-- Migration Lot 5A : Cycle de vie compte parent (suppression RGPD)
-- Autorise uniquement la mise à NULL des clés étrangères (ON DELETE SET NULL)
-- sur public.ledger_entries lors de la suppression de compte/liste/cadeau,
-- tout en préservant l'immutabilité comptable stricte de toutes les autres colonnes.
-- ============================================================================

create or replace function public.prevent_ledger_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    if (
      new.id is not distinct from old.id
      and new.idempotency_key is not distinct from old.idempotency_key
      and new.entry_type is not distinct from old.entry_type
      and new.account_bucket is not distinct from old.account_bucket
      and new.amount_cents is not distinct from old.amount_cents
      and new.currency is not distinct from old.currency
      and new.stripe_session_id is not distinct from old.stripe_session_id
      and new.stripe_payment_intent_id is not distinct from old.stripe_payment_intent_id
      and new.stripe_charge_id is not distinct from old.stripe_charge_id
      and new.stripe_balance_transaction_id is not distinct from old.stripe_balance_transaction_id
      and new.stripe_event_ref is not distinct from old.stripe_event_ref
      and new.description is not distinct from old.description
      and new.metadata is not distinct from old.metadata
      and new.created_at is not distinct from old.created_at
      and (new.parent_id is null or new.parent_id is not distinct from old.parent_id)
      and (new.list_id is null or new.list_id is not distinct from old.list_id)
      and (new.gift_id is null or new.gift_id is not distinct from old.gift_id)
      and (new.contribution_id is null or new.contribution_id is not distinct from old.contribution_id)
    ) then
      return new;
    end if;
  end if;

  raise exception 'public.ledger_entries est immuable (append-only) : enregistrez une écriture de contre-passation.';
end;
$$;
