-- ============================================================================
-- CadeauBot — Verrouillage RLS : empêcher la suppression d'un cadeau validé ou commandé
-- ============================================================================
alter policy "Parent deletes gifts in own lists"
  on public.gifts
  to authenticated
  using (
    status <> 'purchased'
    and exists (
      select 1 from public.lists l
      where l.id = gifts.list_id
        and l.parent_id = (select auth.uid())
    )
    and not exists (
      select 1 from public.concierge_orders co
      where co.gift_id = gifts.id
        and co.workflow_status in ('parent_approved', 'ordered')
    )
  );
