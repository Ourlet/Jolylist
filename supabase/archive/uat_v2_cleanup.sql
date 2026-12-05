-- =============================================================================
-- CadeauBot V2 — Nettoyage complet des données UAT avant mise en production
-- =============================================================================
-- Supprime proprement toutes les données injectées par `supabase/uat_v2_seed.sql`
-- ainsi que toutes les réservations, clics, ventes Stripe test, logs IA ou
-- notifications générés pendant vos tests sur les listes `uat-*`.
-- Ne touche JAMAIS aux vraies listes ni aux tables de sauvegarde `backup_v1`.
-- =============================================================================

BEGIN;

-- 1. Récupérer tous les IDs de listes UAT (seedées + éventuelles créées pendant les UAT)
CREATE TEMP TABLE _uat_list_ids ON COMMIT DROP AS
SELECT id
FROM public.lists
WHERE id IN (
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002'
)
   OR slug LIKE 'uat-%'
   OR title LIKE '[UAT]%';

CREATE TEMP TABLE _uat_gift_ids ON COMMIT DROP AS
SELECT id
FROM public.gifts
WHERE list_id IN (SELECT id FROM _uat_list_ids)
   OR title LIKE '[UAT]%';

-- 2. Supprimer les logs et événements rattachés (sans cascade automatique sur ON DELETE SET NULL)
DELETE FROM public.notification_events
WHERE idempotency_key LIKE 'uat:%'
   OR list_id IN (SELECT id FROM _uat_list_ids)
   OR gift_id IN (SELECT id FROM _uat_gift_ids)
   OR subject LIKE '[UAT]%';

DELETE FROM public.agent_logs
WHERE list_id IN (SELECT id FROM _uat_list_ids)
   OR gift_id IN (SELECT id FROM _uat_gift_ids)
   OR title LIKE '[UAT]%';

DELETE FROM public.outbound_clicks
WHERE list_id IN (SELECT id FROM _uat_list_ids)
   OR gift_id IN (SELECT id FROM _uat_gift_ids)
   OR target_url LIKE '%uat-%'
   OR target_url LIKE '%B09UATDEMO1%';

DELETE FROM public.digital_sales
WHERE stripe_session_id LIKE 'cs_test_uat_%'
   OR list_id IN (SELECT id FROM _uat_list_ids)
   OR gift_id IN (SELECT id FROM _uat_gift_ids);

DELETE FROM public.product_price_cache
WHERE cache_key = 'ab0df2b85a359cdd6ff8f87bae7e2d7a816cf4ad596ec151cb820fa96d1032de'
   OR normalized_title LIKE 'uat %'
   OR normalized_title LIKE '[uat]%';

-- 3. Supprimer les réservations, cadeaux puis listes UAT
DELETE FROM public.gift_reservations
WHERE list_id IN (SELECT id FROM _uat_list_ids)
   OR gift_id IN (SELECT id FROM _uat_gift_ids)
   OR guest_name LIKE '%[UAT]%';

DELETE FROM public.gifts
WHERE id IN (SELECT id FROM _uat_gift_ids);

DELETE FROM public.lists
WHERE id IN (SELECT id FROM _uat_list_ids);

COMMIT;

-- 4. Contrôle final : toutes les valeurs doivent être à 0
SELECT
  (SELECT count(*) FROM public.lists WHERE slug LIKE 'uat-%' OR title LIKE '[UAT]%') AS uat_lists_remaining,
  (SELECT count(*) FROM public.gifts WHERE title LIKE '[UAT]%') AS uat_gifts_remaining,
  (SELECT count(*) FROM public.gift_reservations WHERE guest_name LIKE '%[UAT]%') AS uat_reservations_remaining,
  (SELECT count(*) FROM public.digital_sales WHERE stripe_session_id LIKE 'cs_test_uat_%') AS uat_sales_remaining,
  (SELECT count(*) FROM public.outbound_clicks WHERE target_url LIKE '%uat-demo%' OR target_url LIKE '%B09UATDEMO1%') AS uat_clicks_remaining,
  (SELECT count(*) FROM public.product_price_cache WHERE normalized_title LIKE 'uat %') AS uat_cache_remaining,
  (SELECT count(*) FROM public.notification_events WHERE idempotency_key LIKE 'uat:%') AS uat_notifs_remaining;
