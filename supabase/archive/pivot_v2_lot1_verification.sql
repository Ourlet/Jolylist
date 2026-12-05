-- ============================================================================
-- CadeauBot V2 — LOT 1 : script de vérification (SANS EFFET DURABLE)
-- À exécuter APRÈS pivot_v2_freemium_affiliation_migration.sql.
--
-- Le script joue des scénarios réels (réservation, annulation, activation du
-- Pass, droits anon/authenticated) puis se termine volontairement par une
-- exception "LOT1_VERIFICATION" qui annule TOUTE la transaction : aucune donnée
-- n'est conservée. Le résultat s'affiche dans le message d'erreur.
-- Prérequis : au moins une liste active avec un cadeau 'available'.
-- ============================================================================

begin;

do $$
declare
  v_gift record;
  v_log text := '';
  v_fail int := 0;
  r jsonb;
  v_hash text := repeat('a', 64);
  v_hash2 text := repeat('b', 64);
  v_claims text;
  v_err text;

  procedure_ok boolean;
begin
  select g.id as gift_id, g.list_id, l.parent_id
    into v_gift
  from public.gifts g
  join public.lists l on l.id = g.list_id
  where g.status = 'available' and l.status = 'active' and l.is_premium = false
  limit 1;

  if not found then
    raise exception 'LOT1_VERIFICATION: aucune liste active avec un cadeau available.';
  end if;

  -- Helper local : consigne un test
  -- (écrit en ligne car plpgsql n'a pas de fonctions imbriquées)

  -- T1 : contrainte status
  procedure_ok := exists (
    select 1 from pg_constraint
    where conrelid = 'public.gifts'::regclass and conname = 'gifts_status_check'
      and pg_get_constraintdef(oid) like '%available%reserved%purchased%'
  ) and not exists (
    select 1 from public.gifts where status not in ('available', 'reserved', 'purchased')
  );
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T1 contrainte gifts.status';
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T2 : réservation OK
  r := public.reserve_gift_atomic(v_gift.gift_id, '  Camille ', 'Joyeux anniversaire', 'Galaxus', v_hash);
  procedure_ok := (r->>'ok')::boolean
    and (select status from public.gifts where id = v_gift.gift_id) = 'reserved';
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T2 reserve_gift_atomic ok -> ' || r::text;
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T3 : double réservation refusée
  r := public.reserve_gift_atomic(v_gift.gift_id, 'Autre invité', null, null, v_hash2);
  procedure_ok := not (r->>'ok')::boolean and r->>'code' = 'GIFT_UNAVAILABLE';
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T3 anti-doublon -> ' || r::text;
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T4 : jeton incorrect refusé
  r := public.update_gift_reservation_atomic(v_gift.gift_id, 'cancel', v_hash2, null);
  procedure_ok := not (r->>'ok')::boolean and r->>'code' = 'FORBIDDEN';
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T4 mauvais jeton -> ' || r::text;
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T5 : mark_purchased via jeton invité
  r := public.update_gift_reservation_atomic(v_gift.gift_id, 'mark_purchased', v_hash, null);
  procedure_ok := (r->>'ok')::boolean
    and (select status from public.gifts where id = v_gift.gift_id) = 'purchased';
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T5 mark_purchased (invité) -> ' || r::text;
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T6 : libération par le parent propriétaire
  r := public.update_gift_reservation_atomic(v_gift.gift_id, 'cancel', null, v_gift.parent_id);
  procedure_ok := (r->>'ok')::boolean and r->>'actor' = 'parent'
    and (select status from public.gifts where id = v_gift.gift_id) = 'available';
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T6 cancel (parent) -> ' || r::text;
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T7 : re-réservation possible après annulation
  r := public.reserve_gift_atomic(v_gift.gift_id, 'Marc', null, null, v_hash2);
  procedure_ok := (r->>'ok')::boolean;
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T7 re-réservation -> ' || r::text;
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T8 : entrées invalides
  r := public.reserve_gift_atomic(v_gift.gift_id, '', null, null, v_hash);
  procedure_ok := r->>'code' = 'INVALID_INPUT';
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T8 prénom vide refusé';
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T9 : droits (privilèges colonne / fonctions)
  procedure_ok :=
    not has_column_privilege('anon', 'public.gift_reservations', 'guest_name', 'select')
    and not has_table_privilege('anon', 'public.gift_reservations', 'select')
    and not has_column_privilege('authenticated', 'public.gift_reservations', 'cancel_token_hash', 'select')
    and has_column_privilege('authenticated', 'public.gift_reservations', 'guest_name', 'select')
    and has_column_privilege('anon', 'public.lists', 'is_premium', 'select')
    and not has_column_privilege('anon', 'public.lists', 'shipping_address_json', 'select')
    and not has_column_privilege('anon', 'public.lists', 'ai_generations_used', 'select')
    and not has_column_privilege('authenticated', 'public.lists', 'is_premium', 'update')
    and not has_column_privilege('authenticated', 'public.lists', 'premium_unlocked_at', 'update')
    and not has_column_privilege('authenticated', 'public.lists', 'ai_generations_used', 'update')
    and has_column_privilege('authenticated', 'public.lists', 'external_pot_url', 'update')
    and has_column_privilege('authenticated', 'public.lists', 'share_shipping_on_reserve', 'update')
    and not has_table_privilege('anon', 'public.digital_sales', 'select')
    and not has_table_privilege('authenticated', 'public.digital_sales', 'select')
    and not has_table_privilege('authenticated', 'public.outbound_clicks', 'select')
    and not has_table_privilege('authenticated', 'public.product_price_cache', 'select')
    and not has_function_privilege('anon', 'public.reserve_gift_atomic(uuid,text,text,text,text)', 'execute')
    and not has_function_privilege('authenticated', 'public.activate_list_pass_atomic(uuid,uuid,text,text,integer,boolean)', 'execute')
    and has_function_privilege('service_role', 'public.activate_list_pass_atomic(uuid,uuid,text,text,integer,boolean)', 'execute');
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T9 privilèges colonnes/tables/fonctions';
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T10 : un parent connecté ne peut pas poser external_pot_url tant que la liste est gratuite
  v_claims := json_build_object('sub', v_gift.parent_id, 'role', 'authenticated')::text;
  perform set_config('request.jwt.claims', v_claims, true);
  set local role authenticated;
  begin
    update public.lists set external_pot_url = 'https://paypal.me/test' where id = v_gift.list_id;
    procedure_ok := false;
    v_err := 'aucune erreur';
  exception when others then
    procedure_ok := sqlstate = '42501' and sqlerrm like 'PASS_REQUIRED%';
    v_err := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T10 external_pot_url bloqué hors Pass -> ' || v_err;
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T11 : un parent ne peut pas s'auto-attribuer le Pass
  set local role authenticated;
  begin
    update public.lists set is_premium = true where id = v_gift.list_id;
    procedure_ok := false;
    v_err := 'aucune erreur';
  exception when others then
    procedure_ok := sqlstate = '42501';
    v_err := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T11 is_premium non modifiable -> ' || v_err;
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T12 : le parent ne peut pas insérer une liste déjà Premium
  set local role authenticated;
  begin
    insert into public.lists (slug, parent_id, title, occasion, status, is_premium)
    values ('verif-lot1-' || substr(gen_random_uuid()::text, 1, 8), v_gift.parent_id, 'Test', 'Test', 'active', true);
    procedure_ok := false;
    v_err := 'aucune erreur';
  exception when others then
    procedure_ok := sqlstate = '42501';
    v_err := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T12 insert liste is_premium=true refusé -> ' || v_err;
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T13 : activation du Pass (+ idempotence)
  r := public.activate_list_pass_atomic(v_gift.list_id, v_gift.parent_id, 'cs_verif_lot1_1', 'pi_verif_1', 690, true);
  procedure_ok := (r->>'ok')::boolean and not (r->>'duplicate')::boolean
    and (select is_premium from public.lists where id = v_gift.list_id)
    and (select count(*) from public.digital_sales where stripe_session_id = 'cs_verif_lot1_1') = 1;
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T13 activate_list_pass_atomic -> ' || r::text;
  if not procedure_ok then v_fail := v_fail + 1; end if;

  r := public.activate_list_pass_atomic(v_gift.list_id, v_gift.parent_id, 'cs_verif_lot1_1', 'pi_verif_1', 690, true);
  procedure_ok := (r->>'ok')::boolean and (r->>'duplicate')::boolean
    and (select count(*) from public.digital_sales where stripe_session_id = 'cs_verif_lot1_1') = 1;
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T14 idempotence webhook rejoué -> ' || r::text;
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T15 : liste inconnue -> vente tracée sans activation
  r := public.activate_list_pass_atomic(gen_random_uuid(), v_gift.parent_id, 'cs_verif_lot1_2', 'pi_verif_2', 690, true);
  procedure_ok := not (r->>'ok')::boolean and r->>'code' = 'LIST_NOT_FOUND'
    and (select count(*) from public.digital_sales where stripe_session_id = 'cs_verif_lot1_2' and list_id is null) = 1;
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T15 liste inconnue -> ' || r::text;
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T16 : une fois Premium, le parent peut poser external_pot_url
  set local role authenticated;
  begin
    update public.lists set external_pot_url = 'https://paypal.me/test' where id = v_gift.list_id;
    procedure_ok := (select external_pot_url from public.lists where id = v_gift.list_id) = 'https://paypal.me/test';
    v_err := 'ok';
  exception when others then
    procedure_ok := false;
    v_err := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T16 external_pot_url autorisé en Premium -> ' || v_err;
  if not procedure_ok then v_fail := v_fail + 1; end if;

  -- T17 : URL externe non-https refusée par la contrainte
  begin
    update public.lists set external_pot_url = 'http://insecure.example' where id = v_gift.list_id;
    procedure_ok := false;
  exception when check_violation then
    procedure_ok := true;
  end;
  v_log := v_log || E'\n' || case when procedure_ok then 'PASS' else 'FAIL' end || ' T17 external_pot_url http:// refusée';
  if not procedure_ok then v_fail := v_fail + 1; end if;

  raise exception 'LOT1_VERIFICATION % echec(s) sur 17 tests (transaction annulée)%', v_fail, v_log;
end $$;

rollback;
