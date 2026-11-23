-- =============================================================================
-- CadeauBot V2 — Jeu de données UAT complet & isolé (idempotent)
-- =============================================================================
-- Prérequis : profil parent existant (`fe65cb7d-36f7-42d8-aeed-07c46935dfe3` / xlavigne@tuta.io).
-- Toutes les lignes utilisent des UUIDs déterministes `00000000-0000-4000-8000-...`
-- et des préfixes `uat-` / `[UAT]` / `cs_test_uat_` pour un nettoyage propre
-- avant mise en production via `supabase/uat_v2_cleanup.sql`.
-- =============================================================================

BEGIN;

-- 1. Deux listes UAT : Plan Gratuit (`uat-gratuit-noa`) & Pass Liste Magique (`uat-premium-emma`)
INSERT INTO public.lists (
  id,
  slug,
  parent_id,
  title,
  occasion,
  event_date,
  status,
  shipping_address_json,
  is_premium,
  premium_unlocked_at,
  ai_generations_used,
  external_pot_url,
  share_shipping_on_reserve,
  theme_preset,
  welcome_message,
  cover_image_url
)
VALUES
  (
    '00000000-0000-4000-8000-000000000001',
    'uat-gratuit-noa',
    'fe65cb7d-36f7-42d8-aeed-07c46935dfe3',
    '[UAT] Anniversaire de Noa (6 ans — Gratuit)',
    'Anniversaire',
    (current_date + 25),
    'active',
    '{"fullName":"Famille de Noa [UAT]","street":"12 rue Victor Hugo","postalCode":"69002","city":"Lyon","country":"France","phone":"06 00 00 00 01"}'::jsonb,
    false,
    NULL,
    1,
    NULL,
    false,
    'classic',
    NULL,
    NULL
  ),
  (
    '00000000-0000-4000-8000-000000000002',
    'uat-premium-emma',
    'fe65cb7d-36f7-42d8-aeed-07c46935dfe3',
    '[UAT] Noël d''Emma (8 ans — Pass Magique)',
    'Noël',
    (current_date + 18),
    'active',
    '{"fullName":"Famille d''Emma [UAT]","street":"24 avenue Jean Jaurès","postalCode":"69007","city":"Lyon","country":"France","phone":"06 00 00 00 02"}'::jsonb,
    true,
    now() - interval '2 hours',
    3,
    'https://paypal.me/cadeaubot-uat-demo',
    true,
    'festive',
    'Merci à toute la famille de célébrer Noël et les 8 ans d''Emma avec nous ✨ Pensez à réserver votre cadeau en 1 clic pour éviter les doublons !',
    '/images/telescope.svg'
  )
ON CONFLICT (id) DO UPDATE SET
  slug = EXCLUDED.slug,
  title = EXCLUDED.title,
  occasion = EXCLUDED.occasion,
  event_date = EXCLUDED.event_date,
  status = EXCLUDED.status,
  shipping_address_json = EXCLUDED.shipping_address_json,
  is_premium = EXCLUDED.is_premium,
  premium_unlocked_at = EXCLUDED.premium_unlocked_at,
  ai_generations_used = EXCLUDED.ai_generations_used,
  external_pot_url = EXCLUDED.external_pot_url,
  share_shipping_on_reserve = EXCLUDED.share_shipping_on_reserve,
  theme_preset = EXCLUDED.theme_preset,
  welcome_message = EXCLUDED.welcome_message,
  cover_image_url = EXCLUDED.cover_image_url;

-- 2. Cadeaux UAT (3 sur la liste gratuite, 3 sur la liste Premium)
INSERT INTO public.gifts (
  id,
  list_id,
  position,
  source,
  title,
  category,
  price_cents,
  merchant,
  external_url,
  image_url,
  why_ideal,
  status,
  compared_offers_json,
  offers_updated_at,
  best_price_cents
)
VALUES
  -- Liste Gratuite 1 : 1er aperçu comparateur déjà offert + économie -12 € (pour test /api/out & pourboire)
  (
    '00000000-0000-4000-8000-000000000101',
    '00000000-0000-4000-8000-000000000001',
    0,
    'ai_curated',
    '[UAT] Lego City Fusée Spatiale',
    'Espace & Construction',
    5990,
    'Amazon',
    'https://www.amazon.fr/dp/B09UATDEMO1',
    '/images/space-kit.svg',
    'Parfait pour construire et imaginer des missions spatiales.',
    'available',
    '[
      {"merchant":"Amazon","priceEuros":47.90,"url":"https://www.amazon.fr/dp/B09UATDEMO1","inStock":true,"isRecommended":true},
      {"merchant":"Fnac","priceEuros":54.99,"url":"https://www.fnac.com/uat-demo-fusee","inStock":true,"isRecommended":false},
      {"merchant":"Oxybul","priceEuros":59.90,"url":"https://www.oxybul.com/uat-demo-fusee","inStock":true,"isRecommended":false}
    ]'::jsonb,
    now() - interval '1 hour',
    4790
  ),
  -- Liste Gratuite 2 : disponible sans comparateur (doit renvoyer 402 PASS_REQUIRED au clic "Comparer")
  (
    '00000000-0000-4000-8000-000000000102',
    '00000000-0000-4000-8000-000000000001',
    1,
    'parent_url',
    '[UAT] Trottinette 3 Roues Évolutive',
    'Plein air & Sport',
    7990,
    'Decathlon',
    'https://www.decathlon.fr/p/uat-trottinette-demo',
    '/images/hero-gift-box.svg',
    'Cadeau repéré par les parents pour les sorties au parc.',
    'available',
    '[]'::jsonb,
    NULL,
    NULL
  ),
  -- Liste Gratuite 3 : déjà réservé par Tatie Claire [UAT]
  (
    '00000000-0000-4000-8000-000000000103',
    '00000000-0000-4000-8000-000000000001',
    2,
    'ai_curated',
    '[UAT] Coffret Dinosaures Fouilles',
    'Sciences & Dinosaures',
    2990,
    'Nature & Découvertes',
    'https://www.natureetdecouvertes.com/uat-dino-demo',
    '/images/dino-kit.svg',
    'Un kit ludique de paléontologie adapté à 6 ans.',
    'reserved',
    '[]'::jsonb,
    NULL,
    NULL
  ),
  -- Liste Premium 1 : disponible avec comparatif multi-marchands + économie -14,10 €
  (
    '00000000-0000-4000-8000-000000000104',
    '00000000-0000-4000-8000-000000000002',
    0,
    'ai_curated',
    '[UAT] Télescope Découverte Astronomie',
    'Sciences & Espace',
    8900,
    'Nature & Découvertes',
    'https://www.natureetdecouvertes.com/uat-telescope-demo',
    '/images/telescope.svg',
    'Très adapté pour observer la Lune en famille.',
    'available',
    '[
      {"merchant":"Nature & Découvertes","priceEuros":74.90,"url":"https://www.natureetdecouvertes.com/uat-telescope-demo","inStock":true,"isRecommended":true},
      {"merchant":"Fnac","priceEuros":82.50,"url":"https://www.fnac.com/uat-telescope-demo","inStock":true,"isRecommended":false},
      {"merchant":"Cultura","priceEuros":89.00,"url":"https://www.cultura.com/uat-telescope-demo","inStock":true,"isRecommended":false}
    ]'::jsonb,
    now() - interval '30 minutes',
    7490
  ),
  -- Liste Premium 2 : disponible sans comparatif encore lancé (autorisé en Premium pour test /api/agent-purchase)
  (
    '00000000-0000-4000-8000-000000000105',
    '00000000-0000-4000-8000-000000000002',
    1,
    'ai_curated',
    '[UAT] Robot Éducatif Sans Écran',
    'Tech & Logique',
    6800,
    'Boulanger',
    'https://www.boulanger.com/uat-robot-educatif',
    '/images/space-kit.svg',
    'Initiation sans écran à la logique et aux séquences.',
    'available',
    '[]'::jsonb,
    NULL,
    NULL
  ),
  -- Liste Premium 3 : déjà marqué acheté par Papi Henri [UAT]
  (
    '00000000-0000-4000-8000-000000000106',
    '00000000-0000-4000-8000-000000000002',
    2,
    'ai_curated',
    '[UAT] Grand Atlas Pop-Up Dinosaures',
    'Lecture & Découverte',
    2900,
    'Cultura',
    'https://www.cultura.com/uat-atlas-dinosaure',
    '/images/dino-kit.svg',
    'Planches illustrées en relief pour les lectures du soir.',
    'purchased',
    '[
      {"merchant":"Cultura","priceEuros":26.50,"url":"https://www.cultura.com/uat-atlas-dinosaure","inStock":true,"isRecommended":true}
    ]'::jsonb,
    now() - interval '2 hours',
    2650
  )
ON CONFLICT (id) DO UPDATE SET
  list_id = EXCLUDED.list_id,
  position = EXCLUDED.position,
  title = EXCLUDED.title,
  price_cents = EXCLUDED.price_cents,
  merchant = EXCLUDED.merchant,
  external_url = EXCLUDED.external_url,
  image_url = EXCLUDED.image_url,
  status = EXCLUDED.status,
  compared_offers_json = EXCLUDED.compared_offers_json,
  offers_updated_at = EXCLUDED.offers_updated_at,
  best_price_cents = EXCLUDED.best_price_cents;

-- 3. Réservations UAT (tokens en clair documentés dans le cahier UAT :
--    `uat-token-claire-2026` et `uat-token-henri-2026`)
INSERT INTO public.gift_reservations (
  id,
  list_id,
  gift_id,
  guest_name,
  guest_message,
  selected_merchant,
  status,
  cancel_token_hash
)
VALUES
  (
    '00000000-0000-4000-8000-000000000201',
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000103',
    'Tatie Claire [UAT]',
    'Hâte de fêter tes 6 ans Noa !',
    'Nature & Découvertes',
    'reserved',
    '3896a3577b47977dd79e9a5fdf9ded255d1dfb01ca5285a65a6ab390651658e1'
  ),
  (
    '00000000-0000-4000-8000-000000000202',
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000106',
    'Papi Henri [UAT]',
    'Pour les lectures du soir !',
    'Cultura',
    'purchased',
    '2e680e66dfe0a60bab984af8939d9231f397b862127bc1e26726ff73853024f6'
  )
ON CONFLICT (id) DO UPDATE SET
  guest_name = EXCLUDED.guest_name,
  guest_message = EXCLUDED.guest_message,
  selected_merchant = EXCLUDED.selected_merchant,
  status = EXCLUDED.status,
  cancel_token_hash = EXCLUDED.cancel_token_hash;

-- 4. Ventes numériques Stripe UAT (1 Pass 6,90 EUR + 1 Pourboire invité 4,00 EUR)
INSERT INTO public.digital_sales (
  id,
  sale_type,
  parent_id,
  list_id,
  gift_id,
  amount_cents,
  currency,
  stripe_session_id,
  stripe_payment_intent_id,
  stripe_fee_cents,
  net_cents,
  status,
  waived_withdrawal_right,
  created_at
)
VALUES
  (
    '00000000-0000-4000-8000-000000000301',
    'list_pass',
    'fe65cb7d-36f7-42d8-aeed-07c46935dfe3',
    '00000000-0000-4000-8000-000000000002',
    NULL,
    690,
    'eur',
    'cs_test_uat_pass_emma_001',
    'pi_test_uat_pass_emma_001',
    37,
    653,
    'paid',
    true,
    now() - interval '2 hours'
  ),
  (
    '00000000-0000-4000-8000-000000000302',
    'guest_tip',
    NULL,
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000104',
    400,
    'eur',
    'cs_test_uat_tip_emma_002',
    'pi_test_uat_tip_emma_002',
    31,
    369,
    'paid',
    false,
    now() - interval '45 minutes'
  )
ON CONFLICT (id) DO UPDATE SET
  amount_cents = EXCLUDED.amount_cents,
  stripe_fee_cents = EXCLUDED.stripe_fee_cents,
  net_cents = EXCLUDED.net_cents,
  status = EXCLUDED.status;

-- 5. Clics affiliés sortants UAT (pour alimenter `/admin` Onglet Affiliation & Clics)
INSERT INTO public.outbound_clicks (
  id,
  list_id,
  gift_id,
  merchant,
  target_url,
  affiliate_network,
  created_at
)
VALUES
  (
    '00000000-0000-4000-8000-000000000401',
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000101',
    'Amazon',
    'https://www.amazon.fr/dp/B09UATDEMO1?tag=cadeaubot-21',
    'amazon',
    now() - interval '1 hour'
  ),
  (
    '00000000-0000-4000-8000-000000000402',
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000101',
    'Fnac',
    'https://go.skimresources.com/?id=uat&url=https%3A%2F%2Fwww.fnac.com%2Fuat-demo-fusee',
    'skimlinks',
    now() - interval '50 minutes'
  ),
  (
    '00000000-0000-4000-8000-000000000403',
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000104',
    'Nature & Découvertes',
    'https://www.natureetdecouvertes.com/uat-telescope-demo',
    'direct',
    now() - interval '20 minutes'
  )
ON CONFLICT (id) DO NOTHING;

-- 6. Logs agent transparents UAT (EU AI Act)
INSERT INTO public.agent_logs (
  id,
  list_id,
  gift_id,
  status,
  title,
  detail,
  badge,
  created_at
)
VALUES
  (
    '00000000-0000-4000-8000-000000000501',
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000104',
    'done',
    '[UAT] Comparatif multi-marchands vérifié',
    'Comparé : Nature & Découvertes (74,90 €), Fnac (82,50 €), Cultura (89,00 €) — économie de 14,10 € identifiée.',
    'Comparatif OK',
    now() - interval '30 minutes'
  ),
  (
    '00000000-0000-4000-8000-000000000502',
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000104',
    'active',
    '[UAT] Baisse de prix (-16 %) : Télescope Découverte Astronomie',
    'Baisse détectée de 89,00 € à 74,90 € chez Nature & Découvertes (en stock).',
    'Alerte Prix • -16 %',
    now() - interval '15 minutes'
  )
ON CONFLICT (id) DO NOTHING;

-- 7. Cache prix 24h UAT (`product_price_cache`) pour tester le cache hit instantané
INSERT INTO public.product_price_cache (
  cache_key,
  normalized_title,
  offers_json,
  best_price_cents,
  updated_at
)
VALUES (
  'ab0df2b85a359cdd6ff8f87bae7e2d7a816cf4ad596ec151cb820fa96d1032de',
  'uat telescope decouverte astronomie',
  '[
    {"merchant":"Nature & Découvertes","priceEuros":74.90,"url":"https://www.natureetdecouvertes.com/uat-telescope-demo","inStock":true,"isRecommended":true},
    {"merchant":"Fnac","priceEuros":82.50,"url":"https://www.fnac.com/uat-telescope-demo","inStock":true,"isRecommended":false},
    {"merchant":"Cultura","priceEuros":89.00,"url":"https://www.cultura.com/uat-telescope-demo","inStock":true,"isRecommended":false}
  ]'::jsonb,
  7490,
  now()
)
ON CONFLICT (cache_key) DO UPDATE SET
  offers_json = EXCLUDED.offers_json,
  best_price_cents = EXCLUDED.best_price_cents,
  updated_at = EXCLUDED.updated_at;

-- 8. Notifications e-mail UAT (pour tester `/admin` Onglet Notifications email)
INSERT INTO public.notification_events (
  id,
  idempotency_key,
  event_type,
  recipient_role,
  recipient_email,
  subject,
  list_id,
  gift_id,
  provider,
  status,
  metadata,
  created_at
)
VALUES
  (
    '00000000-0000-4000-8000-000000000601',
    'uat:pass:emma:001',
    'parent_pass_activated',
    'parent',
    'xlavigne@tuta.io',
    '[UAT] Pass Liste Magique activé sur « Noël d''Emma »',
    '00000000-0000-4000-8000-000000000002',
    NULL,
    'n8n_gmail',
    'sent',
    '{"uat":true,"amountEuros":6.9}'::jsonb,
    now() - interval '2 hours'
  ),
  (
    '00000000-0000-4000-8000-000000000602',
    'uat:res:noa:001',
    'parent_gift_reserved',
    'parent',
    'xlavigne@tuta.io',
    '[UAT] Tatie Claire a réservé « Coffret Dinosaures Fouilles »',
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000103',
    'n8n_gmail',
    'sent',
    '{"uat":true,"guestName":"Tatie Claire [UAT]"}'::jsonb,
    now() - interval '35 minutes'
  )
ON CONFLICT (id) DO NOTHING;

COMMIT;
