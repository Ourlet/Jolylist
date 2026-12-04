-- =============================================================================
-- Jolylist — Migration de durcissement sécurité Lot P2
-- =============================================================================
-- À exécuter dans le SQL Editor de Supabase (Production) après P0.
-- Script idempotent couvrant :
--   [M4] Protection `profiles.email` contre l'écriture client directe + synchro depuis `auth.users`
--   [F4] Durcissement suppression cadeaux (`status = 'available' and funded_cents = 0`)
--   [F4] Contrôle d'appartenance `lists.child_id` dans les politiques INSERT/UPDATE
--   [F4] Liste blanche `theme_style` en `NOT VALID` + `search_path = public, pg_temp` sur les RPCs V2
--   [WIZ] Quota persistant IA wizard pré-inscription (`ai_wizard_quotas` + RPC atomique `consume_wizard_ai_quota`)
-- =============================================================================

-- 1. [M4] Empêcher un parent de modifier `profiles.email` avant confirmation
revoke update on table public.profiles from authenticated;
grant update (
  full_name,
  phone,
  shipping_street,
  shipping_postal_code,
  shipping_city,
  shipping_country,
  updated_at
) on public.profiles to authenticated;

create or replace function public.sync_profile_email_from_auth()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.email is distinct from old.email and new.email is not null then
    update public.profiles
      set email = new.email,
          updated_at = now()
      where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_profile_email_from_auth on auth.users;
create trigger trg_sync_profile_email_from_auth
  after update of email on auth.users
  for each row execute function public.sync_profile_email_from_auth();

-- 2. [F4] Empêcher la suppression directe d'un cadeau déjà engagé / financé
drop policy if exists "Parent deletes gifts in own lists" on public.gifts;
create policy "Parent deletes gifts in own lists"
  on public.gifts for delete
  to authenticated
  using (
    status = 'available'
    and coalesce(funded_cents, 0) = 0
    and exists (
      select 1
      from public.lists l
      where l.id = gifts.list_id
        and l.parent_id = (select auth.uid())
    )
  );

-- 3. [F4] Vérifier que `lists.child_id` (si la colonne existe) appartient bien au parent
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'lists'
      and column_name = 'child_id'
  ) and to_regclass('public.children') is not null then
    execute $policy$
      alter policy "Parent inserts own lists"
        on public.lists
        to authenticated
        with check (
          (select auth.uid()) = parent_id
          and (
            child_id is null
            or exists (
              select 1
              from public.children c
              where c.id = lists.child_id
                and c.parent_id = (select auth.uid())
            )
          )
          and bonus_savings_cents = 0
          and is_premium = false
          and premium_unlocked_at is null
          and premium_tier = 'free'
          and premium_paid_at is null
          and premium_stripe_session_id is null
          and ai_generations_used = 0
          and ai_curation_count = 0
          and theme_style = 'sage'
          and theme_preset = 'classic'
          and welcome_message is null
          and cover_image_url is null
          and rsvp_enabled = false
          and invitation_text is null
        );
    $policy$;

    execute $policy$
      alter policy "Parent updates own lists"
        on public.lists
        to authenticated
        using ((select auth.uid()) = parent_id)
        with check (
          (select auth.uid()) = parent_id
          and (
            child_id is null
            or exists (
              select 1
              from public.children c
              where c.id = lists.child_id
                and c.parent_id = (select auth.uid())
            )
          )
        );
    $policy$;
  end if;
end
$$;

-- 4. [F4] Allowlist `theme_style` (NOT VALID)
alter table public.lists
  drop constraint if exists lists_theme_style_allowlist_check;
alter table public.lists
  add constraint lists_theme_style_allowlist_check
  check (theme_style in ('sage', 'terracotta', 'cosmos', 'pastel')) not valid;

-- 5. [F4] Standardiser `SET search_path = public, pg_temp` sur les RPCs V2 existantes
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, n.nspname, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'record_direct_participation_atomic',
        'update_participation_status_atomic',
        'reserve_gift_atomic',
        'update_gift_reservation_atomic',
        'cancel_gift_reservation_atomic',
        'prevent_gift_delete_when_reserved_or_ordered'
      )
  loop
    execute format(
      'alter function %I.%I(%s) set search_path = public, pg_temp',
      v_proc.nspname,
      v_proc.proname,
      pg_get_function_identity_arguments(v_proc.oid)
    );
  end loop;
end
$$;

-- 6. [WIZ] Quota IA persistant pour le wizard pré-inscription (max 3/jour/visiteur, 300/jour global)
create table if not exists public.ai_wizard_quotas (
  day_utc date not null,
  scope_key text not null,
  used_count integer not null default 0 check (used_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (day_utc, scope_key)
);

alter table public.ai_wizard_quotas enable row level security;

revoke all on table public.ai_wizard_quotas from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_wizard_quotas to service_role;

create or replace function public.consume_wizard_ai_quota(
  p_day date,
  p_actor_keys text[],
  p_per_actor_limit integer default 3,
  p_global_limit integer default 300
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_day date := coalesce(p_day, (now() at time zone 'utc')::date);
  v_keys text[];
  v_key text;
  v_global_used integer := 0;
  v_current integer := 0;
  v_actor_max integer := 0;
begin
  if random() < 0.05 then
    delete from public.ai_wizard_quotas
    where day_utc < (v_day - 7);
  end if;

  select coalesce(array_agg(distinct trim(k) order by trim(k)), '{}'::text[])
  into v_keys
  from unnest(coalesce(p_actor_keys, '{}'::text[])) as t(k)
  where k is not null
    and length(trim(k)) > 0
    and trim(k) <> 'global';

  insert into public.ai_wizard_quotas (day_utc, scope_key, used_count)
  values (v_day, 'global', 0)
  on conflict (day_utc, scope_key) do nothing;

  select used_count
  into v_global_used
  from public.ai_wizard_quotas
  where day_utc = v_day
    and scope_key = 'global'
  for update;

  if v_global_used >= greatest(coalesce(p_global_limit, 300), 0) then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'global_limit',
      'global_used', v_global_used
    );
  end if;

  foreach v_key in array v_keys loop
    insert into public.ai_wizard_quotas (day_utc, scope_key, used_count)
    values (v_day, v_key, 0)
    on conflict (day_utc, scope_key) do nothing;

    select used_count
    into v_current
    from public.ai_wizard_quotas
    where day_utc = v_day
      and scope_key = v_key
    for update;

    if v_current > v_actor_max then
      v_actor_max := v_current;
    end if;

    if v_current >= greatest(coalesce(p_per_actor_limit, 3), 0) then
      return jsonb_build_object(
        'allowed', false,
        'reason', 'actor_limit',
        'global_used', v_global_used,
        'actor_used', v_current
      );
    end if;
  end loop;

  update public.ai_wizard_quotas
  set used_count = used_count + 1,
      updated_at = now()
  where day_utc = v_day
    and (scope_key = 'global' or scope_key = any(v_keys));

  return jsonb_build_object(
    'allowed', true,
    'reason', 'ok',
    'global_used', v_global_used + 1,
    'actor_used', v_actor_max + 1
  );
end;
$$;

revoke all on function public.consume_wizard_ai_quota(date, text[], integer, integer) from public, anon, authenticated;
grant execute on function public.consume_wizard_ai_quota(date, text[], integer, integer) to service_role;
