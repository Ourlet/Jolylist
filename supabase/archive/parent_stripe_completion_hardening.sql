-- ============================================================================
-- CadeauBot — Révocation de la complétion directe sans paiement (Lot 1 Parent Stripe Checkout)
-- ============================================================================

-- La complétion parent passe désormais par Stripe Checkout (/api/parent/checkout-completion)
-- avec application serveur des frais de conciergerie (5 % + 0,50 €, plafonnés à 9,00 €).
revoke execute on function public.complete_list_funding_by_parent(uuid)
  from public, anon, authenticated;
grant execute on function public.complete_list_funding_by_parent(uuid)
  to service_role;
