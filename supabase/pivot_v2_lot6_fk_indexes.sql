-- =============================================================================
-- CadeauBot V2 — Lot 6 : Index couvrants sur clés étrangères V2 (Performance Advisor)
-- =============================================================================
-- Ajoute des index partiels sur les clés étrangères non indexées des tables V2
-- `public.digital_sales` et `public.outbound_clicks` (zéro verrou bloquant en V2).
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_digital_sales_gift_id
  ON public.digital_sales (gift_id)
  WHERE gift_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_digital_sales_parent_id
  ON public.digital_sales (parent_id)
  WHERE parent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outbound_clicks_gift_id
  ON public.outbound_clicks (gift_id)
  WHERE gift_id IS NOT NULL;
