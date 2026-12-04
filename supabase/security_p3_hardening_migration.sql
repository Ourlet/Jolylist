-- =============================================================================
-- Jolylist — Migration de durcissement sécurité Lot P3
-- =============================================================================
-- À exécuter dans le SQL Editor de Supabase (Production) après P0 et P2.
-- Script idempotent couvrant :
--   [F1] Colonnes profil enfant sur `public.lists` + garde-fou `child_passions <= 8`
--   [H2] Quota IA atomique sur `consume_list_ai_quota` (avant appel IA/n8n + plafond journalier free & premium)
--   [M1] Enregistrement transactionnel de la 1re liste en attente (`save_pending_list_atomic`)
-- =============================================================================

-- 1. [F1] Colonnes profil enfant sur `public.lists` + borne `child_passions`
alter table public.lists
  add column if not exists child_name text
    check (child_name is null or char_length(child_name) <= 80),
  add column if not exists child_age integer
    check (child_age is null or (child_age >= 0 and child_age <= 18)),
  add column if not exists child_gender text
    check (child_gender is null or child_gender in ('Fille', 'Garçon', 'Neutre')),
  add column if not exists child_passions text[] not null default '{}',
  add column if not exists ai_description text
    check (ai_description is null or char_length(ai_description) <= 400);

alter table public.lists
  drop constraint if exists lists_child_passions_max_len_check;
alter table public.lists
  add constraint lists_child_passions_max_len_check
  check (coalesce(array_length(child_passions, 1), 0) <= 8) not valid;

grant update (
  child_name,
  child_age,
  child_gender,
  child_passions,
  ai_description
) on public.lists to authenticated;

-- 2. [H2] Consommation atomique du quota IA d'une liste parent (`FOR UPDATE` + plafond journalier)
create or replace function public.consume_list_ai_quota(
  p_list_id uuid,
  p_parent_id uuid,
  p_free_list_limit integer default 1,
  p_free_user_daily_limit integer default 3,
  p_premium_daily_limit integer default 20
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_list record;
  v_tier text;
  v_is_radar_premium boolean := false;
  v_used integer := 0;
  v_day date := (now() at time zone 'utc')::date;
  v_scope_key text;
  v_daily_limit integer;
  v_daily_used integer := 0;
begin
  if p_list_id is null or p_parent_id is null then
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;

  select
    id,
    parent_id,
    is_premium,
    premium_tier,
    ai_curation_count,
    ai_generations_used
  into v_list
  from public.lists
  where id = p_list_id
    and parent_id = p_parent_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;

  v_tier := coalesce(nullif(btrim(v_list.premium_tier), ''), 'free');
  v_is_radar_premium := (
    v_tier in ('radar_pack', 'full_pack')
    or (v_tier <> 'event_pack' and coalesce(v_list.is_premium, false) = true)
  );
  v_used := greatest(
    coalesce(v_list.ai_curation_count, 0),
    coalesce(v_list.ai_generations_used, 0)
  );

  if not v_is_radar_premium then
    if v_used >= greatest(coalesce(p_free_list_limit, 1), 0) then
      return jsonb_build_object(
        'ok', false,
        'reason', 'free_list_limit',
        'is_premium', false,
        'used', v_used,
        'limit', greatest(coalesce(p_free_list_limit, 1), 0)
      );
    end if;

    v_scope_key := 'free-user:' || p_parent_id::text;
    v_daily_limit := greatest(coalesce(p_free_user_daily_limit, 3), 0);

    insert into public.ai_wizard_quotas (day_utc, scope_key, used_count)
    values (v_day, v_scope_key, 0)
    on conflict (day_utc, scope_key) do nothing;

    select used_count
    into v_daily_used
    from public.ai_wizard_quotas
    where day_utc = v_day
      and scope_key = v_scope_key
    for update;

    if v_daily_used >= v_daily_limit then
      return jsonb_build_object(
        'ok', false,
        'reason', 'free_user_daily_limit',
        'is_premium', false,
        'used', v_daily_used,
        'limit', v_daily_limit
      );
    end if;

    update public.ai_wizard_quotas
    set used_count = used_count + 1,
        updated_at = now()
    where day_utc = v_day
      and scope_key = v_scope_key;

    update public.lists
    set ai_curation_count = v_used + 1,
        ai_generations_used = v_used + 1,
        updated_at = now()
    where id = p_list_id;

    return jsonb_build_object(
      'ok', true,
      'reason', 'ok',
      'is_premium', false,
      'used', v_used + 1,
      'limit', greatest(coalesce(p_free_list_limit, 1), 0)
    );
  end if;

  -- Radar Prix activé : plafond journalier persistant par liste
  v_scope_key := 'prem-list:' || p_list_id::text;
  v_daily_limit := greatest(coalesce(p_premium_daily_limit, 20), 0);

  insert into public.ai_wizard_quotas (day_utc, scope_key, used_count)
  values (v_day, v_scope_key, 0)
  on conflict (day_utc, scope_key) do nothing;

  select used_count
  into v_daily_used
  from public.ai_wizard_quotas
  where day_utc = v_day
    and scope_key = v_scope_key
  for update;

  if v_daily_used >= v_daily_limit then
    return jsonb_build_object(
      'ok', false,
      'reason', 'premium_daily_limit',
      'is_premium', true,
      'used', v_daily_used,
      'limit', v_daily_limit
    );
  end if;

  update public.ai_wizard_quotas
  set used_count = used_count + 1,
      updated_at = now()
  where day_utc = v_day
    and scope_key = v_scope_key;

  update public.lists
  set ai_curation_count = v_used + 1,
      ai_generations_used = v_used + 1,
      updated_at = now()
  where id = p_list_id;

  return jsonb_build_object(
    'ok', true,
    'reason', 'ok',
    'is_premium', true,
    'used', v_daily_used + 1,
    'limit', v_daily_limit
  );
end;
$$;

revoke all on function public.consume_list_ai_quota(uuid, uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_list_ai_quota(uuid, uuid, integer, integer, integer) to service_role;

-- 3. [M1] Enregistrement transactionnel de la 1re liste avant confirmation e-mail
create or replace function public.save_pending_list_atomic(
  p_user_id uuid,
  p_email text,
  p_profile jsonb,
  p_list jsonb,
  p_gifts jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_slug text := left(coalesce(nullif(btrim(p_list->>'slug'), ''), 'liste'), 80);
  v_title text := coalesce(nullif(btrim(p_list->>'title'), ''), 'Liste de cadeaux');
  v_existing record;
  v_has_any boolean := false;
  v_final_slug text;
  v_list_id uuid;
  v_passions text[];
  v_event_date date;
  v_gift jsonb;
  v_pos integer := 0;
begin
  if p_user_id is null or p_email is null or btrim(p_email) = '' then
    return jsonb_build_object('ok', false, 'reason', 'invalid_input');
  end if;

  if p_gifts is null or jsonb_typeof(p_gifts) <> 'array' or jsonb_array_length(p_gifts) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_gifts');
  end if;

  perform pg_advisory_xact_lock(hashtext('save_pending_list:' || p_user_id::text));

  select id, slug
  into v_existing
  from public.lists
  where parent_id = p_user_id
    and (
      lower(slug) = lower(v_slug)
      or lower(title) = lower(v_title)
    )
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', true,
      'already_exists', true,
      'list_id', v_existing.id,
      'slug', v_existing.slug
    );
  end if;

  select exists(
    select 1 from public.lists where parent_id = p_user_id
  ) into v_has_any;

  if v_has_any then
    return jsonb_build_object('ok', false, 'reason', 'conflict');
  end if;

  insert into public.profiles (
    id,
    email,
    full_name,
    shipping_street,
    shipping_postal_code,
    shipping_city,
    shipping_country,
    updated_at
  )
  values (
    p_user_id,
    btrim(p_email),
    nullif(btrim(p_profile->>'full_name'), ''),
    nullif(btrim(p_profile->>'shipping_street'), ''),
    nullif(btrim(p_profile->>'shipping_postal_code'), ''),
    nullif(btrim(p_profile->>'shipping_city'), ''),
    coalesce(nullif(btrim(p_profile->>'shipping_country'), ''), 'France'),
    now()
  )
  on conflict (id) do update
    set full_name = coalesce(excluded.full_name, public.profiles.full_name),
        shipping_street = coalesce(excluded.shipping_street, public.profiles.shipping_street),
        shipping_postal_code = coalesce(excluded.shipping_postal_code, public.profiles.shipping_postal_code),
        shipping_city = coalesce(excluded.shipping_city, public.profiles.shipping_city),
        shipping_country = coalesce(excluded.shipping_country, public.profiles.shipping_country),
        updated_at = now();

  v_final_slug := v_slug;
  if exists(select 1 from public.lists where slug = v_final_slug) then
    v_final_slug := left(v_slug, 75) || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 4);
  end if;

  select coalesce(array_agg(left(btrim(val), 30)), '{}'::text[])
  into v_passions
  from (
    select val
    from jsonb_array_elements_text(coalesce(p_list->'child_passions', '[]'::jsonb)) as t(val)
    where btrim(val) <> ''
    limit 8
  ) s;

  v_event_date := nullif(btrim(p_list->>'event_date'), '')::date;

  insert into public.lists (
    slug,
    parent_id,
    title,
    occasion,
    event_date,
    status,
    shipping_address_json,
    bonus_savings_cents,
    is_premium,
    ai_generations_used,
    premium_tier,
    ai_curation_count,
    theme_style,
    theme_preset,
    welcome_message,
    cover_image_url,
    rsvp_enabled,
    invitation_text,
    partial_funding_enabled,
    payment_beneficiary,
    payment_iban,
    payment_bic,
    payment_twint_phone,
    payment_wero_contact,
    external_pot_url,
    external_pot_label,
    share_shipping_on_reserve,
    child_name,
    child_age,
    child_gender,
    child_passions,
    ai_description
  )
  values (
    v_final_slug,
    p_user_id,
    v_title,
    coalesce(nullif(btrim(p_list->>'occasion'), ''), 'Anniversaire'),
    v_event_date,
    'active',
    coalesce(p_list->'shipping_address_json', '{}'::jsonb),
    0,
    false,
    0,
    'free',
    0,
    'sage',
    'classic',
    null,
    null,
    false,
    null,
    coalesce((p_list->>'partial_funding_enabled')::boolean, false),
    nullif(btrim(p_list->>'payment_beneficiary'), ''),
    nullif(btrim(p_list->>'payment_iban'), ''),
    nullif(btrim(p_list->>'payment_bic'), ''),
    nullif(btrim(p_list->>'payment_twint_phone'), ''),
    nullif(btrim(p_list->>'payment_wero_contact'), ''),
    nullif(btrim(p_list->>'external_pot_url'), ''),
    nullif(btrim(p_list->>'external_pot_label'), ''),
    coalesce((p_list->>'share_shipping_on_reserve')::boolean, false),
    nullif(btrim(p_list->>'child_name'), ''),
    (p_list->>'child_age')::integer,
    coalesce(nullif(btrim(p_list->>'child_gender'), ''), 'Neutre'),
    v_passions,
    nullif(btrim(p_list->>'ai_description'), '')
  )
  returning id into v_list_id;

  for v_gift in
    select value from jsonb_array_elements(p_gifts)
  loop
    insert into public.gifts (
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
      status
    )
    values (
      v_list_id,
      coalesce((v_gift->>'position')::integer, v_pos),
      case when (v_gift->>'source') = 'parent_url' then 'parent_url' else 'ai_curated' end,
      btrim(v_gift->>'title'),
      coalesce(nullif(btrim(v_gift->>'category'), ''), 'Sélection'),
      greatest(1, (v_gift->>'price_cents')::integer),
      coalesce(nullif(btrim(v_gift->>'merchant'), ''), 'Boutique partenaire'),
      nullif(btrim(v_gift->>'external_url'), ''),
      nullif(btrim(v_gift->>'image_url'), ''),
      nullif(btrim(v_gift->>'why_ideal'), ''),
      'available'
    );
    v_pos := v_pos + 1;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'already_exists', false,
    'list_id', v_list_id,
    'slug', v_final_slug
  );
end;
$$;

revoke all on function public.save_pending_list_atomic(uuid, text, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_pending_list_atomic(uuid, text, jsonb, jsonb, jsonb) to service_role;
