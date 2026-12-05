-- ============================================================================
-- CadeauBot — Migration Sécurité PII & RLS (à exécuter dans Supabase SQL Editor)
-- ============================================================================

-- 1. Masquer shipping_address_json (adresse + téléphone parent) aux rôles anon et authenticated en lecture
revoke select on public.lists from anon, authenticated;
grant select (
  id, slug, parent_id, child_id, title, occasion, event_date, status, bonus_savings_cents, created_at, updated_at
) on public.lists to anon, authenticated;

-- 2. Masquer guest_name, guest_message, amount_cents, tip_cents, stripe_session_id à anon ;
--    restreindre la lecture détaillée de contributions au seul parent propriétaire de la liste
revoke select on public.contributions from anon;
grant select (id, list_id, gift_id, payment_status) on public.contributions to anon;

drop policy if exists "Public read paid contributions" on public.contributions;
drop policy if exists "Anon counts paid contributions on active lists" on public.contributions;
drop policy if exists "Parent reads own list contributions" on public.contributions;

create policy "Anon counts paid contributions on active lists"
  on public.contributions for select
  to anon
  using (
    payment_status = 'paid'
    and exists (
      select 1 from public.lists l
      where l.id = contributions.list_id
        and l.status = 'active'
    )
  );

create policy "Parent reads own list contributions"
  on public.contributions for select
  to authenticated
  using (
    exists (
      select 1 from public.lists l
      where l.id = contributions.list_id
        and l.parent_id = (select auth.uid())
    )
  );
