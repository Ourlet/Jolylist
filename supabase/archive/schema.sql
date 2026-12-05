-- ============================================================================
-- CadeauBot — Schéma PostgreSQL complet pour Supabase (Phase 2)
-- Optimisé selon les bonnes pratiques Supabase (Index FK, InitPlan RLS,
-- search_path sécurisé et permissions explicites).
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. PROFILS PARENTS & ADRESSE DE LIVRAISON
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  shipping_street text,
  shipping_postal_code text,
  shipping_city text,
  shipping_country text not null default 'France',
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. PROFILS ENFANTS
-- ----------------------------------------------------------------------------
create table if not exists public.children (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.profiles (id) on delete cascade,
  first_name text not null,
  age integer not null check (age >= 0 and age <= 18),
  gender text not null default 'Neutre' check (gender in ('Fille', 'Garçon', 'Neutre')),
  passions text[] not null default '{}',
  personality_notes text default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_children_parent_id on public.children (parent_id);

-- ----------------------------------------------------------------------------
-- 3. CATALOGUE CURATÉ VÉRIFIÉ (APPROCHE HYBRIDE GEMINI + SUPABASE)
-- ----------------------------------------------------------------------------
create table if not exists public.curated_catalog (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  category text not null,
  passions text[] not null default '{}',
  min_age integer not null default 1,
  max_age integer not null default 14,
  price_cents integer not null check (price_cents > 0),
  original_price_cents integer,
  merchant text not null,
  affiliate_url text not null,
  image_url text not null,
  why_ideal_template text not null,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create index if not exists idx_curated_catalog_active
  on public.curated_catalog (is_active)
  where is_active = true;

-- ----------------------------------------------------------------------------
-- 4. LISTES DE CADEAUX & CAGNOTTES
-- ----------------------------------------------------------------------------
create table if not exists public.lists (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  parent_id uuid not null references public.profiles (id) on delete cascade,
  child_id uuid references public.children (id) on delete set null,
  title text not null,
  occasion text not null default 'Anniversaire'
    check (occasion in ('Anniversaire', 'Noël', 'Naissance', 'Naissance / Baptême', 'Autre')),
  event_date date,
  status text not null default 'draft' check (status in ('draft', 'active', 'closed')),
  shipping_address_json jsonb,
  bonus_savings_cents integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_lists_parent_id on public.lists (parent_id);
create index if not exists idx_lists_child_id on public.lists (child_id);

-- ----------------------------------------------------------------------------
-- 5. CADEAUX DE LA LISTE (CURATÉS PAR IA OU AJOUTÉS PAR URL EXTERNE)
-- ----------------------------------------------------------------------------
create table if not exists public.gifts (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  position integer not null default 0,
  source text not null default 'ai_curated' check (source in ('ai_curated', 'parent_url')),
  title text not null,
  category text not null default 'Sélection',
  price_cents integer not null check (price_cents > 0),
  funded_cents integer not null default 0 check (funded_cents >= 0),
  shipping_included_cents integer not null default 0 check (shipping_included_cents >= 0),
  merchant text not null default 'Boutique partenaire',
  external_url text,
  image_url text,
  why_ideal text,
  status text not null default 'funding'
    check (status in ('funding', 'funded', 'agent_checking', 'purchased')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gifts_list_id_position
  on public.gifts (list_id, position, created_at);

-- ----------------------------------------------------------------------------
-- 6. CONTRIBUTIONS DES INVITÉS (STRIPE CHECKOUT + POURBOIRE LIBRE)
-- ----------------------------------------------------------------------------
create table if not exists public.contributions (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.profiles (id) on delete set null,
  list_id uuid not null references public.lists (id) on delete cascade,
  gift_id uuid references public.gifts (id) on delete set null,
  guest_name text not null,
  guest_message text,
  amount_cents integer not null check (amount_cents > 0),
  tip_cents integer not null default 0 check (tip_cents >= 0),
  stripe_session_id text unique,
  stripe_payment_intent_id text,
  stripe_charge_id text,
  stripe_balance_transaction_id text,
  stripe_fee_cents integer not null default 0 check (stripe_fee_cents >= 0),
  net_cents integer not null default 0,
  refunded_cents integer not null default 0 check (refunded_cents >= 0),
  dispute_status text check (
    dispute_status is null or dispute_status in (
      'warning_needs_response',
      'warning_under_review',
      'warning_closed',
      'needs_response',
      'under_review',
      'won',
      'lost'
    )
  ),
  stripe_dispute_id text,
  currency text not null default 'eur',
  settlement_currency text,
  settlement_gross_cents integer not null default 0 check (settlement_gross_cents >= 0),
  settlement_exchange_rate numeric(12, 6),
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'refunded')),
  paid_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_contributions_parent_id on public.contributions (parent_id);
create index if not exists idx_contributions_list_id on public.contributions (list_id);
create index if not exists idx_contributions_gift_id on public.contributions (gift_id);
create unique index if not exists idx_contributions_stripe_pi_unique
  on public.contributions (stripe_payment_intent_id)
  where stripe_payment_intent_id is not null;
create unique index if not exists idx_contributions_stripe_charge_unique
  on public.contributions (stripe_charge_id)
  where stripe_charge_id is not null;

-- ----------------------------------------------------------------------------
-- 7. JOURNAL DE TRANSPARENCE DE L'AGENT IA (CONFORMITÉ EU AI ACT)
-- ----------------------------------------------------------------------------
create table if not exists public.agent_logs (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  gift_id uuid references public.gifts (id) on delete set null,
  status text not null default 'active' check (status in ('active', 'done', 'warning')),
  title text not null,
  detail text not null,
  badge text not null default 'Agent IA',
  created_at timestamptz not null default now()
);

create index if not exists idx_agent_logs_list_id on public.agent_logs (list_id);
create index if not exists idx_agent_logs_gift_id on public.agent_logs (gift_id);

-- ----------------------------------------------------------------------------
-- 8. FONCTION WATERFALL : REPORT AUTOMATIQUE DU SURPLUS SUR LE CADEAU SUIVANT
-- ----------------------------------------------------------------------------
create or replace function public.allocate_contribution_with_overflow(
  p_list_id uuid,
  p_target_gift_id uuid,
  p_amount_cents integer
)
returns table (
  allocated_gift_id uuid,
  allocated_cents integer,
  new_status text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_remaining integer := p_amount_cents;
  v_gift record;
  v_needed integer;
  v_apply integer;
  v_next_status text;
begin
  -- 1. Allouer en priorité sur le cadeau ciblé par l'invité
  select * into v_gift
  from public.gifts
  where id = p_target_gift_id and list_id = p_list_id
  for update;

  if found and v_remaining > 0 then
    v_needed := greatest(0, v_gift.price_cents - v_gift.funded_cents);
    v_apply := least(v_remaining, v_needed);

    if v_apply > 0 then
      v_next_status := case
        when (v_gift.funded_cents + v_apply) >= v_gift.price_cents then 'funded'
        else v_gift.status
      end;

      update public.gifts
      set funded_cents = funded_cents + v_apply,
          status = v_next_status,
          updated_at = now()
      where id = v_gift.id;

      v_remaining := v_remaining - v_apply;
      allocated_gift_id := v_gift.id;
      allocated_cents := v_apply;
      new_status := v_next_status;
      return next;
    end if;
  end if;

  -- 2. Reporter tout excédent sur les cadeaux suivants non financés (par position)
  if v_remaining > 0 then
    for v_gift in
      select * from public.gifts
      where list_id = p_list_id
        and id <> p_target_gift_id
        and funded_cents < price_cents
      order by position asc, created_at asc
      for update
    loop
      exit when v_remaining <= 0;

      v_needed := greatest(0, v_gift.price_cents - v_gift.funded_cents);
      v_apply := least(v_remaining, v_needed);

      if v_apply > 0 then
        v_next_status := case
          when (v_gift.funded_cents + v_apply) >= v_gift.price_cents then 'funded'
          else v_gift.status
        end;

        update public.gifts
        set funded_cents = funded_cents + v_apply,
            status = v_next_status,
            updated_at = now()
        where id = v_gift.id;

        v_remaining := v_remaining - v_apply;
        allocated_gift_id := v_gift.id;
        allocated_cents := v_apply;
        new_status := v_next_status;
        return next;
      end if;
    end loop;
  end if;

  -- 3. Si toute la liste est financée à 100 %, créditer le bonus de liste
  if v_remaining > 0 then
    update public.lists
    set bonus_savings_cents = bonus_savings_cents + v_remaining,
        updated_at = now()
    where id = p_list_id;
  end if;
end;
$$;

-- Restreindre l'exécution de la fonction waterfall aux webhooks serveur (service_role)
revoke execute on function public.allocate_contribution_with_overflow(uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.allocate_contribution_with_overflow(uuid, uuid, integer)
  to service_role;

-- ----------------------------------------------------------------------------
-- 9. EXPOSITION DATA API & POLITIQUES ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select on public.curated_catalog, public.gifts
  to anon, authenticated;
grant select (
  id, slug, parent_id, child_id, title, occasion, event_date, status, bonus_savings_cents, created_at, updated_at
) on public.lists to anon, authenticated;
grant select (id, list_id, gift_id, payment_status) on public.contributions
  to anon;
grant select on public.contributions to authenticated;
grant insert, update, delete on public.profiles, public.children, public.lists, public.gifts
  to authenticated;
grant select on public.profiles, public.children, public.agent_logs
  to authenticated;
grant insert on public.agent_logs to authenticated;

alter table public.profiles enable row level security;
alter table public.children enable row level security;
alter table public.curated_catalog enable row level security;
alter table public.lists enable row level security;
alter table public.gifts enable row level security;
alter table public.contributions enable row level security;
alter table public.agent_logs enable row level security;

-- Profils : accès uniquement au parent propriétaire
create policy "Parent selects own profile"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "Parent inserts own profile"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "Parent updates own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Enfants : accès uniquement au parent propriétaire
create policy "Parent selects own children"
  on public.children for select
  to authenticated
  using ((select auth.uid()) = parent_id);

create policy "Parent inserts own children"
  on public.children for insert
  to authenticated
  with check ((select auth.uid()) = parent_id);

create policy "Parent updates own children"
  on public.children for update
  to authenticated
  using ((select auth.uid()) = parent_id)
  with check ((select auth.uid()) = parent_id);

create policy "Parent deletes own children"
  on public.children for delete
  to authenticated
  using ((select auth.uid()) = parent_id);

-- Catalogue curaté : lecture publique des articles actifs
create policy "Public read active curated catalog"
  on public.curated_catalog for select
  to anon, authenticated
  using (is_active = true);

-- Listes : lecture publique des listes actives + gestion par le parent propriétaire
create policy "Public or owner read lists"
  on public.lists for select
  to anon, authenticated
  using (status = 'active' or (select auth.uid()) = parent_id);

create policy "Parent inserts own lists"
  on public.lists for insert
  to authenticated
  with check ((select auth.uid()) = parent_id);

create policy "Parent updates own lists"
  on public.lists for update
  to authenticated
  using ((select auth.uid()) = parent_id)
  with check ((select auth.uid()) = parent_id);

create policy "Parent deletes own lists"
  on public.lists for delete
  to authenticated
  using ((select auth.uid()) = parent_id);

-- Cadeaux : lecture publique si la liste est active, écriture par le parent
create policy "Public or owner read gifts"
  on public.gifts for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.lists l
      where l.id = gifts.list_id
        and (l.status = 'active' or l.parent_id = (select auth.uid()))
    )
  );

create policy "Parent inserts gifts in own lists"
  on public.gifts for insert
  to authenticated
  with check (
    exists (
      select 1 from public.lists l
      where l.id = gifts.list_id and l.parent_id = (select auth.uid())
    )
  );

create policy "Parent updates gifts in own lists"
  on public.gifts for update
  to authenticated
  using (
    exists (
      select 1 from public.lists l
      where l.id = gifts.list_id and l.parent_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.lists l
      where l.id = gifts.list_id and l.parent_id = (select auth.uid())
    )
  );

-- Renforcée en section 14 après création de public.concierge_orders
create policy "Parent deletes gifts in own lists"
  on public.gifts for delete
  to authenticated
  using (
    status <> 'purchased'
    and exists (
      select 1 from public.lists l
      where l.id = gifts.list_id and l.parent_id = (select auth.uid())
    )
  );

-- Contributions : comptage anonyme autorisé sur liste active, détails réservés au parent propriétaire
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

-- Journal Agent IA : lecture et création de trace réservées au parent propriétaire
create policy "Parent reads own agent logs"
  on public.agent_logs for select
  to authenticated
  using (
    exists (
      select 1 from public.lists l
      where l.id = agent_logs.list_id and l.parent_id = (select auth.uid())
    )
  );

create policy "Parent inserts logs in own lists"
  on public.agent_logs for insert
  to authenticated
  with check (
    exists (
      select 1 from public.lists l
      where l.id = agent_logs.list_id and l.parent_id = (select auth.uid())
    )
  );

-- ----------------------------------------------------------------------------
-- 10. TRIGGER CRÉATION AUTOMATIQUE DE PROFIL À L'INSCRIPTION
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user()
  from public, anon, authenticated;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 11. RPC PARTICIPATIONS INVITÉS (WATERFALL) & COMPLÉTION PARENT 1-CLIC
-- ----------------------------------------------------------------------------
create or replace function public.submit_guest_contribution(
  p_list_slug text,
  p_target_gift_id uuid,
  p_guest_name text,
  p_guest_message text,
  p_amount_cents integer,
  p_tip_cents integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_list record;
  v_target_gift record;
  v_contrib_id uuid;
  v_alloc record;
  v_gift_info record;
  v_allocations jsonb := '[]'::jsonb;
  v_clean_name text;
begin
  if p_amount_cents is null or p_amount_cents < 100 or p_amount_cents > 500000 then
    raise exception 'Montant de contribution invalide (entre 1 € et 5 000 €).';
  end if;

  if p_tip_cents is null or p_tip_cents < 0 or p_tip_cents > 50000 then
    raise exception 'Montant de pourboire invalide.';
  end if;

  select id, title, occasion into v_list
  from public.lists
  where slug = p_list_slug and status = 'active'
  limit 1;

  if not found then
    raise exception 'Liste introuvable ou inactive.';
  end if;

  if p_target_gift_id is not null then
    select id, title into v_target_gift
    from public.gifts
    where id = p_target_gift_id and list_id = v_list.id
    limit 1;
  end if;

  if v_target_gift.id is null then
    select id, title into v_target_gift
    from public.gifts
    where list_id = v_list.id
    order by position asc, created_at asc
    limit 1;
  end if;

  if v_target_gift.id is null then
    raise exception 'Aucun cadeau disponible dans cette liste.';
  end if;

  v_clean_name := coalesce(nullif(trim(p_guest_name), ''), 'Un proche attentionné');

  insert into public.contributions (
    list_id,
    gift_id,
    guest_name,
    guest_message,
    amount_cents,
    tip_cents,
    payment_status
  ) values (
    v_list.id,
    v_target_gift.id,
    v_clean_name,
    nullif(trim(coalesce(p_guest_message, '')), ''),
    p_amount_cents,
    p_tip_cents,
    'paid'
  )
  returning id into v_contrib_id;

  for v_alloc in
    select * from public.allocate_contribution_with_overflow(
      v_list.id,
      v_target_gift.id,
      p_amount_cents
    )
  loop
    select id, title, price_cents, merchant into v_gift_info
    from public.gifts
    where id = v_alloc.allocated_gift_id;

    v_allocations := v_allocations || jsonb_build_array(
      jsonb_build_object(
        'gift_id', v_alloc.allocated_gift_id,
        'title', coalesce(v_gift_info.title, 'Cadeau'),
        'allocated_cents', v_alloc.allocated_cents,
        'new_status', v_alloc.new_status
      )
    );

    if v_alloc.new_status = 'funded' then
      insert into public.agent_logs (
        list_id,
        gift_id,
        status,
        title,
        detail,
        badge
      ) values (
        v_list.id,
        v_alloc.allocated_gift_id,
        'done',
        format('Palier 100 %% atteint : %s', coalesce(v_gift_info.title, 'Cadeau')),
        format(
          'Cagnotte complétée (%s €) par %s. Vérification du meilleur prix chez %s et préparation de l''achat assisté.',
          trim(to_char(coalesce(v_gift_info.price_cents, 0) / 100.0, 'FM999990D00')),
          v_clean_name,
          coalesce(v_gift_info.merchant, 'le marchand')
        ),
        'Palier 100 %'
      );
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'contribution_id', v_contrib_id,
    'allocations', v_allocations
  );
end;
$$;

revoke execute on function public.submit_guest_contribution(text, uuid, text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.submit_guest_contribution(text, uuid, text, text, integer, integer)
  to service_role;

create or replace function public.record_stripe_contribution(
  p_stripe_session_id text,
  p_list_id uuid,
  p_target_gift_id uuid,
  p_guest_name text,
  p_guest_message text,
  p_amount_cents integer,
  p_tip_cents integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session_id text := nullif(trim(coalesce(p_stripe_session_id, '')), '');
  v_list record;
  v_target_gift record;
  v_contrib_id uuid;
  v_alloc record;
  v_gift_info record;
  v_allocations jsonb := '[]'::jsonb;
  v_clean_name text;
  v_total_allocated_cents integer := 0;
  v_overflow_cents integer := 0;
begin
  if v_session_id is null then
    raise exception 'Identifiant de session Stripe manquant.';
  end if;

  if p_amount_cents is null or p_amount_cents < 100 or p_amount_cents > 500000 then
    raise exception 'Montant de contribution invalide (entre 1 € et 5 000 €).';
  end if;

  if p_tip_cents is null or p_tip_cents < 0 or p_tip_cents > 50000 then
    raise exception 'Montant de pourboire invalide.';
  end if;

  select id, parent_id, title, slug into v_list
  from public.lists
  where id = p_list_id and status = 'active'
  limit 1;

  if not found then
    raise exception 'Liste introuvable ou inactive.';
  end if;

  if p_target_gift_id is not null then
    select id, title into v_target_gift
    from public.gifts
    where id = p_target_gift_id and list_id = v_list.id
    limit 1;
  end if;

  if v_target_gift.id is null then
    select id, title into v_target_gift
    from public.gifts
    where list_id = v_list.id
    order by position asc, created_at asc
    limit 1;
  end if;

  if v_target_gift.id is null then
    raise exception 'Aucun cadeau disponible dans cette liste.';
  end if;

  v_clean_name := coalesce(nullif(trim(p_guest_name), ''), 'Un proche attentionné');

  insert into public.contributions (
    parent_id,
    list_id,
    gift_id,
    guest_name,
    guest_message,
    amount_cents,
    tip_cents,
    stripe_session_id,
    payment_status,
    currency,
    paid_at
  ) values (
    v_list.parent_id,
    v_list.id,
    v_target_gift.id,
    v_clean_name,
    nullif(trim(coalesce(p_guest_message, '')), ''),
    p_amount_cents,
    p_tip_cents,
    v_session_id,
    'paid',
    'eur',
    now()
  )
  on conflict (stripe_session_id) do nothing
  returning id into v_contrib_id;

  if v_contrib_id is null then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'allocations', '[]'::jsonb
    );
  end if;

  for v_alloc in
    select * from public.allocate_contribution_with_overflow(
      v_list.id,
      v_target_gift.id,
      p_amount_cents
    )
  loop
    select id, title, price_cents, merchant, external_url into v_gift_info
    from public.gifts
    where id = v_alloc.allocated_gift_id;

    v_total_allocated_cents := v_total_allocated_cents + coalesce(v_alloc.allocated_cents, 0);

    if coalesce(v_alloc.allocated_cents, 0) > 0 then
      insert into public.ledger_entries (
        idempotency_key,
        entry_type,
        account_bucket,
        amount_cents,
        currency,
        parent_id,
        list_id,
        gift_id,
        contribution_id,
        stripe_session_id,
        description,
        metadata
      ) values (
        format('session:%s:gift:%s', v_session_id, v_alloc.allocated_gift_id),
        'gift_contribution',
        'gift_funds',
        v_alloc.allocated_cents,
        'eur',
        v_list.parent_id,
        v_list.id,
        v_alloc.allocated_gift_id,
        v_contrib_id,
        v_session_id,
        format('Cagnotte cadeau — %s (%s)', coalesce(v_gift_info.title, 'Cadeau'), v_clean_name),
        jsonb_build_object(
          'list_slug', v_list.slug,
          'target_gift_id', v_target_gift.id,
          'allocated_gift_id', v_alloc.allocated_gift_id,
          'new_status', v_alloc.new_status
        )
      )
      on conflict (idempotency_key) do nothing;
    end if;

    v_allocations := v_allocations || jsonb_build_array(
      jsonb_build_object(
        'gift_id', v_alloc.allocated_gift_id,
        'title', coalesce(v_gift_info.title, 'Cadeau'),
        'merchant', coalesce(v_gift_info.merchant, 'Boutique partenaire'),
        'price_cents', coalesce(v_gift_info.price_cents, 0),
        'external_url', v_gift_info.external_url,
        'allocated_cents', v_alloc.allocated_cents,
        'new_status', v_alloc.new_status
      )
    );

    if v_alloc.new_status = 'funded' then
      insert into public.agent_logs (
        list_id,
        gift_id,
        status,
        title,
        detail,
        badge
      ) values (
        v_list.id,
        v_alloc.allocated_gift_id,
        'done',
        format('Palier 100 %% atteint : %s', coalesce(v_gift_info.title, 'Cadeau')),
        format(
          'Cagnotte Stripe confirmée (%s €) par %s. Comparatif multi-marchands lancé avant validation parent.',
          trim(to_char(coalesce(v_gift_info.price_cents, 0) / 100.0, 'FM999990D00')),
          v_clean_name
        ),
        'Palier 100 %'
      );
    end if;
  end loop;

  v_overflow_cents := p_amount_cents - v_total_allocated_cents;
  if v_overflow_cents > 0 then
    insert into public.ledger_entries (
      idempotency_key,
      entry_type,
      account_bucket,
      amount_cents,
      currency,
      parent_id,
      list_id,
      gift_id,
      contribution_id,
      stripe_session_id,
      description,
      metadata
    ) values (
      format('session:%s:overflow', v_session_id),
      'list_overflow_bonus',
      'gift_funds',
      v_overflow_cents,
      'eur',
      v_list.parent_id,
      v_list.id,
      v_target_gift.id,
      v_contrib_id,
      v_session_id,
      format('Excédent cagnotte crédité sur bonus liste (%s)', v_list.title),
      jsonb_build_object('list_slug', v_list.slug)
    )
    on conflict (idempotency_key) do nothing;
  end if;

  if p_tip_cents > 0 then
    insert into public.ledger_entries (
      idempotency_key,
      entry_type,
      account_bucket,
      amount_cents,
      currency,
      parent_id,
      list_id,
      gift_id,
      contribution_id,
      stripe_session_id,
      description,
      metadata
    ) values (
      format('session:%s:tip', v_session_id),
      'platform_tip',
      'platform_revenue',
      p_tip_cents,
      'eur',
      v_list.parent_id,
      v_list.id,
      v_target_gift.id,
      v_contrib_id,
      v_session_id,
      format('Frais de conciergerie CadeauBot (%s)', v_clean_name),
      jsonb_build_object('list_slug', v_list.slug, 'fee_model', 'concierge_5pct_plus_50c_cap9')
    )
    on conflict (idempotency_key) do nothing;
  end if;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'contribution_id', v_contrib_id,
    'parent_id', v_list.parent_id,
    'list_id', v_list.id,
    'list_title', v_list.title,
    'allocations', v_allocations
  );
end;
$$;

revoke execute on function public.record_stripe_contribution(text, uuid, uuid, text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.record_stripe_contribution(text, uuid, uuid, text, text, integer, integer)
  to service_role;

create or replace function public.complete_list_funding_by_parent(
  p_list_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid;
  v_list record;
  v_remaining_cents integer := 0;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentification requise.';
  end if;

  select id, title, parent_id into v_list
  from public.lists
  where id = p_list_id and parent_id = v_uid
  limit 1;

  if not found then
    raise exception 'Liste introuvable ou accès refusé.';
  end if;

  select coalesce(sum(greatest(0, price_cents - funded_cents)), 0)
  into v_remaining_cents
  from public.gifts
  where list_id = v_list.id;

  if v_remaining_cents > 0 then
    update public.gifts
    set funded_cents = price_cents,
        status = 'funded',
        updated_at = now()
    where list_id = v_list.id and funded_cents < price_cents;

    insert into public.contributions (
      list_id,
      gift_id,
      guest_name,
      guest_message,
      amount_cents,
      tip_cents,
      payment_status
    ) values (
      v_list.id,
      null,
      'Complément Parent (1-clic)',
      'Solde complété pour déclencher l''achat des cadeaux.',
      v_remaining_cents,
      0,
      'paid'
    );

    insert into public.agent_logs (
      list_id,
      gift_id,
      status,
      title,
      detail,
      badge
    ) values (
      v_list.id,
      null,
      'done',
      format('Complément 1-clic parent validé — %s', v_list.title),
      format(
        'Solde de %s € complété par le parent. Tous les cadeaux de la liste sont prêts pour l''achat assisté.',
        trim(to_char(v_remaining_cents / 100.0, 'FM999990D00'))
      ),
      'Conciergerie prête'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'completed_cents', v_remaining_cents
  );
end;
$$;

revoke execute on function public.complete_list_funding_by_parent(uuid)
  from public, anon, authenticated;
grant execute on function public.complete_list_funding_by_parent(uuid)
  to service_role;

-- ----------------------------------------------------------------------------
-- 12. NORMALISATION AUTOMATIQUE DES SLUGS FRANÇAIS (ACCENTS & LIGATURES)
-- ----------------------------------------------------------------------------
create or replace function public.slugify_fr(p_input text)
returns text
language plpgsql
immutable
strict
set search_path = public, pg_temp
as $$
declare
  v_clean text;
begin
  v_clean := lower(p_input);
  v_clean := replace(v_clean, 'œ', 'oe');
  v_clean := replace(v_clean, 'æ', 'ae');
  v_clean := translate(
    v_clean,
    'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ',
    'aaaaaaceeeeiiiinooooouuuuyy'
  );
  v_clean := regexp_replace(v_clean, '[^a-z0-9]+', '-', 'g');
  v_clean := trim(both '-' from v_clean);
  return v_clean;
end;
$$;

create or replace function public.normalize_list_slug()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.slug is null or trim(new.slug) = '' then
    new.slug := public.slugify_fr(new.title);
  else
    new.slug := public.slugify_fr(new.slug);
  end if;
  if new.slug = '' then
    new.slug := 'liste-cadeaubot';
  end if;
  return new;
end;
$$;

create or replace trigger trg_lists_normalize_slug
  before insert or update of slug on public.lists
  for each row execute function public.normalize_list_slug();

-- ----------------------------------------------------------------------------
-- 13. GRAND LIVRE COMPTABLE IMMUABLE, RPC STRIPE & VUES BACK-OFFICE
-- ----------------------------------------------------------------------------
create table if not exists public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text unique not null,
  entry_type text not null check (entry_type in (
    'gift_contribution',
    'list_overflow_bonus',
    'platform_tip',
    'stripe_fee',
    'stripe_fee_refund',
    'refund_gift_funds',
    'refund_platform_tip',
    'dispute_hold',
    'dispute_fee',
    'dispute_won_release',
    'merchant_purchase',
    'parent_payout'
  )),
  account_bucket text not null check (account_bucket in (
    'gift_funds',
    'platform_revenue',
    'payment_fees',
    'disputes'
  )),
  amount_cents integer not null check (amount_cents <> 0),
  currency text not null default 'eur',
  parent_id uuid references public.profiles (id) on delete set null,
  list_id uuid references public.lists (id) on delete set null,
  gift_id uuid references public.gifts (id) on delete set null,
  contribution_id uuid references public.contributions (id) on delete set null,
  stripe_session_id text,
  stripe_payment_intent_id text,
  stripe_charge_id text,
  stripe_balance_transaction_id text,
  stripe_event_ref text,
  description text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_ledger_entries_parent_id on public.ledger_entries (parent_id);
create index if not exists idx_ledger_entries_list_id on public.ledger_entries (list_id);
create index if not exists idx_ledger_entries_gift_id on public.ledger_entries (gift_id);
create index if not exists idx_ledger_entries_contribution_id on public.ledger_entries (contribution_id);
create index if not exists idx_ledger_entries_created_at on public.ledger_entries (created_at desc);
create index if not exists idx_ledger_entries_bucket_type on public.ledger_entries (account_bucket, entry_type);

alter table public.ledger_entries enable row level security;

create policy "Deny client access to ledger_entries"
  on public.ledger_entries for all
  to anon, authenticated
  using (false)
  with check (false);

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

create or replace trigger trg_ledger_entries_immutable
  before update or delete on public.ledger_entries
  for each row execute function public.prevent_ledger_mutation();

create or replace function public.attach_stripe_settlement_details(
  p_stripe_session_id text,
  p_stripe_payment_intent_id text,
  p_stripe_charge_id text,
  p_stripe_balance_transaction_id text,
  p_stripe_fee_cents integer,
  p_net_cents integer,
  p_currency text default 'eur'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session_id text := nullif(trim(coalesce(p_stripe_session_id, '')), '');
  v_pi_id text := nullif(trim(coalesce(p_stripe_payment_intent_id, '')), '');
  v_charge_id text := nullif(trim(coalesce(p_stripe_charge_id, '')), '');
  v_bt_id text := nullif(trim(coalesce(p_stripe_balance_transaction_id, '')), '');
  v_settlement_currency text := coalesce(nullif(lower(trim(coalesce(p_currency, ''))), ''), 'eur');
  v_fee_cents integer := greatest(0, coalesce(p_stripe_fee_cents, 0));
  v_net_cents integer := coalesce(p_net_cents, 0);
  v_gross_settlement integer := greatest(0, coalesce(p_net_cents, 0) + greatest(0, coalesce(p_stripe_fee_cents, 0)));
  v_contrib record;
  v_charge_currency text;
  v_exchange_rate numeric(12, 6);
  v_fee_inserted boolean := false;
  v_fee_entry_id uuid;
begin
  select c.id,
         c.list_id,
         coalesce(c.parent_id, l.parent_id) as parent_id,
         c.gift_id,
         c.stripe_session_id,
         c.amount_cents,
         c.tip_cents,
         c.currency
  into v_contrib
  from public.contributions c
  left join public.lists l on l.id = c.list_id
  where (v_session_id is not null and c.stripe_session_id = v_session_id)
     or (v_pi_id is not null and c.stripe_payment_intent_id = v_pi_id)
     or (v_charge_id is not null and c.stripe_charge_id = v_charge_id)
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', 'contribution_not_found');
  end if;

  -- Si Stripe n'a pas encore généré la BalanceTransaction (cas fréquent à T+0ms),
  -- on attache uniquement pi_ / ch_ sans inventer de devise ou montant net de règlement.
  if v_bt_id is null then
    update public.contributions
    set parent_id = coalesce(parent_id, v_contrib.parent_id),
        stripe_payment_intent_id = coalesce(v_pi_id, stripe_payment_intent_id),
        stripe_charge_id = coalesce(v_charge_id, stripe_charge_id),
        paid_at = coalesce(paid_at, now())
    where id = v_contrib.id;

    return jsonb_build_object(
      'ok', true,
      'contribution_id', v_contrib.id,
      'pending_balance_transaction', true
    );
  end if;

  v_charge_currency := coalesce(nullif(lower(trim(coalesce(v_contrib.currency, ''))), ''), 'eur');
  v_exchange_rate := case
    when v_settlement_currency = v_charge_currency then 1.000000
    when (v_contrib.amount_cents + v_contrib.tip_cents) > 0 and v_gross_settlement > 0
      then round((v_gross_settlement::numeric / (v_contrib.amount_cents + v_contrib.tip_cents)::numeric), 6)
    else null
  end;

  update public.contributions
  set parent_id = coalesce(parent_id, v_contrib.parent_id),
      stripe_payment_intent_id = coalesce(v_pi_id, stripe_payment_intent_id),
      stripe_charge_id = coalesce(v_charge_id, stripe_charge_id),
      stripe_balance_transaction_id = v_bt_id,
      stripe_fee_cents = case when v_fee_cents > 0 then v_fee_cents else stripe_fee_cents end,
      net_cents = case when p_net_cents is not null then v_net_cents else net_cents end,
      settlement_currency = v_settlement_currency,
      settlement_gross_cents = case when p_net_cents is not null then v_gross_settlement else settlement_gross_cents end,
      settlement_exchange_rate = coalesce(v_exchange_rate, settlement_exchange_rate),
      paid_at = coalesce(paid_at, now())
  where id = v_contrib.id;

  if v_fee_cents > 0 then
    insert into public.ledger_entries (
      idempotency_key,
      entry_type,
      account_bucket,
      amount_cents,
      currency,
      parent_id,
      list_id,
      gift_id,
      contribution_id,
      stripe_session_id,
      stripe_payment_intent_id,
      stripe_charge_id,
      stripe_balance_transaction_id,
      description,
      metadata
    ) values (
      format('fee:%s', v_bt_id),
      'stripe_fee',
      'payment_fees',
      -abs(v_fee_cents),
      v_settlement_currency,
      v_contrib.parent_id,
      v_contrib.list_id,
      v_contrib.gift_id,
      v_contrib.id,
      v_contrib.stripe_session_id,
      v_pi_id,
      v_charge_id,
      v_bt_id,
      'Frais de traitement Stripe (BalanceTransaction)',
      jsonb_build_object(
        'settlement_currency', v_settlement_currency,
        'settlement_gross_cents', v_gross_settlement,
        'settlement_net_cents', v_net_cents,
        'charge_currency', v_charge_currency,
        'charge_gross_cents', v_contrib.amount_cents + v_contrib.tip_cents,
        'exchange_rate', v_exchange_rate
      )
    )
    on conflict (idempotency_key) do nothing
    returning id into v_fee_entry_id;

    v_fee_inserted := v_fee_entry_id is not null;
  end if;

  return jsonb_build_object(
    'ok', true,
    'contribution_id', v_contrib.id,
    'settlement_currency', v_settlement_currency,
    'settlement_gross_cents', v_gross_settlement,
    'fee_cents', v_fee_cents,
    'net_cents', v_net_cents,
    'fee_ledger_inserted', v_fee_inserted
  );
end;
$$;

revoke execute on function public.attach_stripe_settlement_details(text, text, text, text, integer, integer, text)
  from public, anon, authenticated;
grant execute on function public.attach_stripe_settlement_details(text, text, text, text, integer, integer, text)
  to service_role;

create or replace function public.record_stripe_refund(
  p_stripe_refund_id text,
  p_stripe_charge_id text,
  p_stripe_payment_intent_id text,
  p_refund_amount_cents integer,
  p_charge_amount_refunded_cents integer,
  p_charge_fully_refunded boolean,
  p_stripe_balance_transaction_id text default null,
  p_fee_refund_cents integer default 0,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_refund_id text := nullif(trim(coalesce(p_stripe_refund_id, '')), '');
  v_charge_id text := nullif(trim(coalesce(p_stripe_charge_id, '')), '');
  v_pi_id text := nullif(trim(coalesce(p_stripe_payment_intent_id, '')), '');
  v_bt_id text := nullif(trim(coalesce(p_stripe_balance_transaction_id, '')), '');
  v_contrib record;
  v_resolved_parent_id uuid;
  v_charge_currency text;
  v_settlement_currency text;
  v_rem_gift_cents integer := 0;
  v_rem_tip_cents integer := 0;
  v_refund_rem integer := greatest(0, coalesce(p_refund_amount_cents, 0));
  v_refund_gift integer := 0;
  v_refund_tip integer := 0;
  v_fee_refund integer := greatest(0, coalesce(p_fee_refund_cents, 0));
  v_new_refunded_total integer := 0;
  v_is_fully_refunded boolean := false;
  v_to_revert integer := 0;
  v_alloc_gift record;
  v_gift record;
  v_delta integer := 0;
  v_has_purchased_gift boolean := false;
begin
  if v_refund_id is null then
    raise exception 'Identifiant de remboursement Stripe manquant.';
  end if;

  select c.*
  into v_contrib
  from public.contributions c
  where (v_charge_id is not null and c.stripe_charge_id = v_charge_id)
     or (v_pi_id is not null and c.stripe_payment_intent_id = v_pi_id)
  limit 1
  for update;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', 'contribution_not_found');
  end if;

  select coalesce(v_contrib.parent_id, l.parent_id)
  into v_resolved_parent_id
  from public.lists l
  where l.id = v_contrib.list_id
  limit 1;
  v_resolved_parent_id := coalesce(v_resolved_parent_id, v_contrib.parent_id);

  v_charge_currency := coalesce(v_contrib.currency, 'eur');
  v_settlement_currency := coalesce(v_contrib.settlement_currency, v_charge_currency, 'eur');

  v_new_refunded_total := greatest(v_contrib.refunded_cents, coalesce(p_charge_amount_refunded_cents, v_refund_rem));
  v_is_fully_refunded := coalesce(p_charge_fully_refunded, false)
    or v_new_refunded_total >= (v_contrib.amount_cents + v_contrib.tip_cents);

  if exists (
    select 1 from public.ledger_entries
    where idempotency_key in (
      format('refund:%s:gift', v_refund_id),
      format('refund:%s:tip', v_refund_id)
    )
  ) then
    update public.contributions
    set refunded_cents = v_new_refunded_total,
        payment_status = case when v_is_fully_refunded then 'refunded' else payment_status end,
        refunded_at = coalesce(refunded_at, now())
    where id = v_contrib.id;

    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'contribution_id', v_contrib.id
    );
  end if;

  select
    coalesce(sum(case when entry_type in ('gift_contribution', 'list_overflow_bonus', 'refund_gift_funds') then amount_cents else 0 end), 0),
    coalesce(sum(case when entry_type in ('platform_tip', 'refund_platform_tip') then amount_cents else 0 end), 0)
  into v_rem_gift_cents, v_rem_tip_cents
  from public.ledger_entries
  where contribution_id = v_contrib.id;

  v_refund_gift := least(v_refund_rem, greatest(0, v_rem_gift_cents));
  v_refund_tip := least(greatest(0, v_refund_rem - v_refund_gift), greatest(0, v_rem_tip_cents));

  if v_refund_gift > 0 then
    insert into public.ledger_entries (
      idempotency_key, entry_type, account_bucket, amount_cents, currency,
      parent_id, list_id, gift_id, contribution_id,
      stripe_session_id, stripe_payment_intent_id, stripe_charge_id,
      stripe_balance_transaction_id, stripe_event_ref, description, metadata
    ) values (
      format('refund:%s:gift', v_refund_id), 'refund_gift_funds', 'gift_funds',
      -abs(v_refund_gift), v_charge_currency, v_resolved_parent_id,
      v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
      coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
      coalesce(v_charge_id, v_contrib.stripe_charge_id),
      v_bt_id, v_refund_id,
      format('Remboursement Stripe fonds cagnotte (%s)', v_contrib.guest_name),
      jsonb_build_object('reason', coalesce(p_reason, 'requested_by_customer'))
    )
    on conflict (idempotency_key) do nothing;
  end if;

  if v_refund_tip > 0 then
    insert into public.ledger_entries (
      idempotency_key, entry_type, account_bucket, amount_cents, currency,
      parent_id, list_id, gift_id, contribution_id,
      stripe_session_id, stripe_payment_intent_id, stripe_charge_id,
      stripe_balance_transaction_id, stripe_event_ref, description, metadata
    ) values (
      format('refund:%s:tip', v_refund_id), 'refund_platform_tip', 'platform_revenue',
      -abs(v_refund_tip), v_charge_currency, v_resolved_parent_id,
      v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
      coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
      coalesce(v_charge_id, v_contrib.stripe_charge_id),
      v_bt_id, v_refund_id,
      format('Remboursement Stripe frais de conciergerie CadeauBot (%s)', v_contrib.guest_name),
      jsonb_build_object('reason', coalesce(p_reason, 'requested_by_customer'))
    )
    on conflict (idempotency_key) do nothing;
  end if;

  if v_fee_refund > 0 then
    insert into public.ledger_entries (
      idempotency_key, entry_type, account_bucket, amount_cents, currency,
      parent_id, list_id, gift_id, contribution_id,
      stripe_session_id, stripe_payment_intent_id, stripe_charge_id,
      stripe_balance_transaction_id, stripe_event_ref, description
    ) values (
      format('refund:%s:fee', v_refund_id), 'stripe_fee_refund', 'payment_fees',
      abs(v_fee_refund), v_settlement_currency, v_resolved_parent_id,
      v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
      coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
      coalesce(v_charge_id, v_contrib.stripe_charge_id),
      v_bt_id, v_refund_id,
      'Rétrocession frais Stripe sur remboursement'
    )
    on conflict (idempotency_key) do nothing;
  end if;

  update public.contributions
  set refunded_cents = v_new_refunded_total,
      payment_status = case when v_is_fully_refunded then 'refunded' else payment_status end,
      refunded_at = coalesce(refunded_at, now())
  where id = v_contrib.id;

  if v_refund_gift > 0 then
    v_to_revert := v_refund_gift;

    for v_alloc_gift in
      select gift_id, sum(amount_cents)::integer as orig_cents
      from public.ledger_entries
      where contribution_id = v_contrib.id
        and entry_type = 'gift_contribution'
        and gift_id is not null
      group by gift_id
      order by max(created_at) desc
    loop
      exit when v_to_revert <= 0;

      select id, title, price_cents, funded_cents, status
      into v_gift
      from public.gifts
      where id = v_alloc_gift.gift_id
      for update;

      if found then
        if v_gift.status in ('funding', 'funded', 'agent_checking') then
          v_delta := least(v_to_revert, greatest(0, v_alloc_gift.orig_cents), greatest(0, v_gift.funded_cents));
          if v_delta > 0 then
            update public.gifts
            set funded_cents = greatest(0, funded_cents - v_delta),
                status = case
                  when greatest(0, funded_cents - v_delta) < price_cents then 'funding'
                  else status
                end,
                updated_at = now()
            where id = v_gift.id;

            if greatest(0, v_gift.funded_cents - v_delta) < v_gift.price_cents then
              update public.concierge_orders
              set workflow_status = 'cancelled',
                  updated_at = now()
              where gift_id = v_gift.id
                and workflow_status in ('proposal_ready', 'parent_approved');
            end if;

            v_to_revert := v_to_revert - v_delta;
          end if;
        elsif v_gift.status = 'purchased' then
          v_has_purchased_gift := true;
        end if;
      end if;
    end loop;

    if v_to_revert > 0 then
      update public.lists
      set bonus_savings_cents = greatest(0, bonus_savings_cents - v_to_revert),
          updated_at = now()
      where id = v_contrib.list_id;
    end if;
  end if;

  insert into public.agent_logs (list_id, gift_id, status, title, detail, badge)
  values (
    v_contrib.list_id,
    v_contrib.gift_id,
    'warning',
    format('Remboursement Stripe enregistré (%s €)', trim(to_char(v_refund_rem / 100.0, 'FM999990D00'))),
    format(
      'Remboursement %s pour %s (%s € cagnotte, %s € frais de conciergerie).%s',
      v_refund_id,
      v_contrib.guest_name,
      trim(to_char(v_refund_gift / 100.0, 'FM999990D00')),
      trim(to_char(v_refund_tip / 100.0, 'FM999990D00')),
      case when v_has_purchased_gift then ' Attention : un cadeau concerné est déjà marqué purchased.' else '' end
    ),
    'Remboursement Stripe'
  );

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'contribution_id', v_contrib.id,
    'refunded_gift_cents', v_refund_gift,
    'refunded_tip_cents', v_refund_tip,
    'fully_refunded', v_is_fully_refunded
  );
end;
$$;

revoke execute on function public.record_stripe_refund(text, text, text, integer, integer, boolean, text, integer, text)
  from public, anon, authenticated;
grant execute on function public.record_stripe_refund(text, text, text, integer, integer, boolean, text, integer, text)
  to service_role;

create or replace function public.record_stripe_dispute(
  p_stripe_dispute_id text,
  p_stripe_charge_id text,
  p_stripe_payment_intent_id text,
  p_event_phase text,
  p_dispute_status text,
  p_amount_cents integer,
  p_fee_cents integer default 0,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_dispute_id text := nullif(trim(coalesce(p_stripe_dispute_id, '')), '');
  v_charge_id text := nullif(trim(coalesce(p_stripe_charge_id, '')), '');
  v_pi_id text := nullif(trim(coalesce(p_stripe_payment_intent_id, '')), '');
  v_phase text := lower(trim(coalesce(p_event_phase, '')));
  v_status text := lower(trim(coalesce(p_dispute_status, '')));
  v_amount integer := greatest(0, coalesce(p_amount_cents, 0));
  v_fee integer := greatest(0, coalesce(p_fee_cents, 0));
  v_contrib record;
  v_dispute_currency text;
begin
  if v_dispute_id is null then
    raise exception 'Identifiant de litige Stripe manquant.';
  end if;

  select c.*, coalesce(c.parent_id, l.parent_id) as resolved_parent_id
  into v_contrib
  from public.contributions c
  left join public.lists l on l.id = c.list_id
  where (v_charge_id is not null and c.stripe_charge_id = v_charge_id)
     or (v_pi_id is not null and c.stripe_payment_intent_id = v_pi_id)
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'skipped', 'contribution_not_found');
  end if;

  v_dispute_currency := coalesce(v_contrib.settlement_currency, v_contrib.currency, 'eur');

  update public.contributions
  set stripe_dispute_id = v_dispute_id,
      dispute_status = case
        when v_status in (
          'warning_needs_response', 'warning_under_review', 'warning_closed',
          'needs_response', 'under_review', 'won', 'lost'
        ) then v_status
        else dispute_status
      end
  where id = v_contrib.id;

  if v_phase = 'created' then
    if v_amount > 0 then
      insert into public.ledger_entries (
        idempotency_key, entry_type, account_bucket, amount_cents, currency,
        parent_id, list_id, gift_id, contribution_id,
        stripe_session_id, stripe_payment_intent_id, stripe_charge_id, stripe_event_ref,
        description, metadata
      ) values (
        format('dispute:%s:created', v_dispute_id), 'dispute_hold', 'disputes',
        -abs(v_amount), v_dispute_currency, v_contrib.resolved_parent_id,
        v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
        coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
        coalesce(v_charge_id, v_contrib.stripe_charge_id), v_dispute_id,
        format('Blocage contestation Stripe (%s)', coalesce(p_reason, 'dispute')),
        jsonb_build_object('status', v_status, 'reason', p_reason)
      )
      on conflict (idempotency_key) do nothing;
    end if;

    if v_fee > 0 then
      insert into public.ledger_entries (
        idempotency_key, entry_type, account_bucket, amount_cents, currency,
        parent_id, list_id, gift_id, contribution_id,
        stripe_session_id, stripe_payment_intent_id, stripe_charge_id, stripe_event_ref,
        description
      ) values (
        format('dispute:%s:fee', v_dispute_id), 'dispute_fee', 'payment_fees',
        -abs(v_fee), v_dispute_currency, v_contrib.resolved_parent_id,
        v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
        coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
        coalesce(v_charge_id, v_contrib.stripe_charge_id), v_dispute_id,
        'Frais de contestation Stripe'
      )
      on conflict (idempotency_key) do nothing;
    end if;

    insert into public.agent_logs (list_id, gift_id, status, title, detail, badge)
    values (
      v_contrib.list_id, v_contrib.gift_id, 'warning',
      format('Litige Stripe ouvert (%s)', v_dispute_currency),
      format('Contestation %s reçue sur la contribution de %s (motif : %s).', v_dispute_id, v_contrib.guest_name, coalesce(p_reason, 'non précisé')),
      'Litige Stripe'
    );
  elsif v_phase = 'closed' and v_status = 'won' then
    if v_amount > 0 then
      insert into public.ledger_entries (
        idempotency_key, entry_type, account_bucket, amount_cents, currency,
        parent_id, list_id, gift_id, contribution_id,
        stripe_session_id, stripe_payment_intent_id, stripe_charge_id, stripe_event_ref,
        description, metadata
      ) values (
        format('dispute:%s:won', v_dispute_id), 'dispute_won_release', 'disputes',
        abs(v_amount), v_dispute_currency, v_contrib.resolved_parent_id,
        v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
        coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
        coalesce(v_charge_id, v_contrib.stripe_charge_id), v_dispute_id,
        'Libération fonds — litige Stripe gagné', jsonb_build_object('status', v_status)
      )
      on conflict (idempotency_key) do nothing;
    end if;

    if v_fee > 0 then
      insert into public.ledger_entries (
        idempotency_key, entry_type, account_bucket, amount_cents, currency,
        parent_id, list_id, gift_id, contribution_id,
        stripe_session_id, stripe_payment_intent_id, stripe_charge_id, stripe_event_ref,
        description
      ) values (
        format('dispute:%s:fee_refund', v_dispute_id), 'stripe_fee_refund', 'payment_fees',
        abs(v_fee), v_dispute_currency, v_contrib.resolved_parent_id,
        v_contrib.list_id, v_contrib.gift_id, v_contrib.id, v_contrib.stripe_session_id,
        coalesce(v_pi_id, v_contrib.stripe_payment_intent_id),
        coalesce(v_charge_id, v_contrib.stripe_charge_id), v_dispute_id,
        'Restitution frais contestation — litige gagné'
      )
      on conflict (idempotency_key) do nothing;
    end if;

    insert into public.agent_logs (list_id, gift_id, status, title, detail, badge)
    values (
      v_contrib.list_id, v_contrib.gift_id, 'done',
      format('Litige Stripe gagné (%s)', v_dispute_currency),
      format('La contestation %s a été tranchée en votre faveur et les fonds sont libérés.', v_dispute_id),
      'Litige gagné'
    );
  elsif v_phase = 'closed' and v_status = 'lost' then
    insert into public.agent_logs (list_id, gift_id, status, title, detail, badge)
    values (
      v_contrib.list_id, v_contrib.gift_id, 'warning',
      format('Litige Stripe perdu (%s)', v_dispute_currency),
      format('La contestation %s sur la contribution de %s a été perdue (vérifier les achats associés).', v_dispute_id, v_contrib.guest_name),
      'Litige perdu'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'contribution_id', v_contrib.id,
    'dispute_id', v_dispute_id,
    'dispute_status', v_status
  );
end;
$$;

revoke execute on function public.record_stripe_dispute(text, text, text, text, text, integer, integer, text)
  from public, anon, authenticated;
grant execute on function public.record_stripe_dispute(text, text, text, text, text, integer, integer, text)
  to service_role;

create or replace view public.v_accounting_ledger
with (security_invoker = true) as
select
  le.id,
  le.created_at,
  le.idempotency_key,
  le.entry_type,
  le.account_bucket,
  le.amount_cents,
  round((le.amount_cents / 100.0)::numeric, 2) as amount_euros,
  le.currency,
  coalesce(le.parent_id, l.parent_id) as parent_id,
  p.email as parent_email,
  p.full_name as parent_name,
  le.list_id,
  l.slug as list_slug,
  l.title as list_title,
  le.gift_id,
  g.title as gift_title,
  le.contribution_id,
  c.guest_name,
  c.payment_status,
  coalesce(le.stripe_session_id, c.stripe_session_id) as stripe_session_id,
  coalesce(le.stripe_payment_intent_id, c.stripe_payment_intent_id) as stripe_payment_intent_id,
  coalesce(le.stripe_charge_id, c.stripe_charge_id) as stripe_charge_id,
  coalesce(le.stripe_balance_transaction_id, c.stripe_balance_transaction_id) as stripe_balance_transaction_id,
  le.stripe_event_ref,
  le.description,
  le.metadata
from public.ledger_entries le
left join public.lists l on l.id = le.list_id
left join public.profiles p on p.id = coalesce(le.parent_id, l.parent_id)
left join public.gifts g on g.id = le.gift_id
left join public.contributions c on c.id = le.contribution_id;

create or replace view public.v_accounting_reconciliation
with (security_invoker = true) as
with ledger_by_list as (
  select
    le.list_id,
    count(*)::integer as ledger_entries_count,
    coalesce(sum(case when le.entry_type in ('gift_contribution', 'list_overflow_bonus') then le.amount_cents else 0 end), 0)::bigint as gift_funds_in_cents,
    coalesce(sum(case when le.entry_type = 'refund_gift_funds' then le.amount_cents else 0 end), 0)::bigint as gift_funds_refunded_cents,
    coalesce(sum(case when le.entry_type = 'merchant_purchase' then le.amount_cents else 0 end), 0)::bigint as gift_purchases_cents,
    coalesce(sum(case when le.entry_type = 'parent_payout' then le.amount_cents else 0 end), 0)::bigint as parent_payouts_cents,
    coalesce(sum(case when le.account_bucket = 'gift_funds' then le.amount_cents else 0 end), 0)::bigint as gift_funds_balance_cents,
    coalesce(sum(case when le.entry_type = 'platform_tip' then le.amount_cents else 0 end), 0)::bigint as platform_tips_in_cents,
    coalesce(sum(case when le.entry_type = 'refund_platform_tip' then le.amount_cents else 0 end), 0)::bigint as platform_tips_refunded_cents,
    coalesce(sum(case when le.account_bucket = 'platform_revenue' then le.amount_cents else 0 end), 0)::bigint as platform_revenue_net_cents,
    coalesce(sum(case when le.account_bucket = 'payment_fees' then le.amount_cents else 0 end), 0)::bigint as stripe_fees_net_cents,
    coalesce(sum(case when le.account_bucket = 'disputes' then le.amount_cents else 0 end), 0)::bigint as disputes_net_cents,
    coalesce(sum(case when le.entry_type in ('stripe_fee_refund', 'dispute_fee') then le.amount_cents else 0 end), 0)::bigint as non_initial_fee_adjustments_cents
  from public.ledger_entries le
  where le.list_id is not null
  group by le.list_id
),
contribs_by_list as (
  select
    c.list_id,
    count(*) filter (where c.payment_status = 'paid')::integer as paid_contributions_count,
    count(*) filter (where c.payment_status = 'refunded')::integer as refunded_contributions_count,
    count(*) filter (where c.dispute_status in ('warning_needs_response', 'warning_under_review', 'needs_response', 'under_review'))::integer as active_disputes_count,
    coalesce(max(c.currency), 'eur') as charge_currency,
    coalesce(max(c.settlement_currency) filter (where c.stripe_balance_transaction_id is not null), 'eur') as settlement_currency,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then (c.amount_cents + c.tip_cents) else 0 end), 0)::bigint as gross_paid_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then c.stripe_fee_cents else 0 end), 0)::bigint as stripe_fees_recorded_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') and c.stripe_balance_transaction_id is not null then c.settlement_gross_cents else 0 end), 0)::bigint as settlement_gross_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') and c.stripe_balance_transaction_id is not null then c.net_cents else 0 end), 0)::bigint as stripe_net_settled_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') then c.refunded_cents else 0 end), 0)::bigint as total_refunded_cents,
    coalesce(sum(case when c.payment_status in ('paid', 'refunded') and c.stripe_fee_cents > 0
      then round(c.stripe_fee_cents::numeric / nullif(coalesce(c.settlement_exchange_rate, 1.0), 0))
      else 0 end), 0)::bigint as stripe_fee_eur_equiv_cents
  from public.contributions c
  group by c.list_id
)
select
  l.parent_id,
  p.email as parent_email,
  p.full_name as parent_name,
  l.id as list_id,
  l.slug as list_slug,
  l.title as list_title,
  l.status as list_status,
  coalesce(cb.paid_contributions_count, 0) as paid_contributions_count,
  coalesce(cb.refunded_contributions_count, 0) as refunded_contributions_count,
  coalesce(cb.active_disputes_count, 0) as active_disputes_count,
  coalesce(lb.ledger_entries_count, 0) as ledger_entries_count,
  coalesce(lb.gift_funds_in_cents, 0) as gift_funds_in_cents,
  coalesce(lb.gift_funds_refunded_cents, 0) as gift_funds_refunded_cents,
  coalesce(lb.gift_purchases_cents, 0) as gift_purchases_cents,
  coalesce(lb.parent_payouts_cents, 0) as parent_payouts_cents,
  coalesce(lb.gift_funds_balance_cents, 0) as gift_funds_balance_cents,
  coalesce(lb.platform_tips_in_cents, 0) as platform_tips_in_cents,
  coalesce(lb.platform_tips_refunded_cents, 0) as platform_tips_refunded_cents,
  coalesce(lb.platform_revenue_net_cents, 0) as platform_revenue_net_cents,
  coalesce(lb.stripe_fees_net_cents, 0) as stripe_fees_net_cents,
  coalesce(lb.disputes_net_cents, 0) as disputes_net_cents,
  (coalesce(cb.settlement_gross_cents, 0) + coalesce(lb.stripe_fees_net_cents, 0) + coalesce(lb.disputes_net_cents, 0))::bigint as expected_stripe_net_balance_cents,
  coalesce(cb.gross_paid_cents, 0) as gross_paid_cents,
  coalesce(cb.stripe_fees_recorded_cents, 0) as stripe_fees_recorded_cents,
  coalesce(cb.stripe_net_settled_cents, 0) as stripe_net_settled_cents,
  coalesce(cb.total_refunded_cents, 0) as total_refunded_cents,
  (coalesce(cb.stripe_net_settled_cents, 0) + coalesce(lb.disputes_net_cents, 0) + coalesce(lb.non_initial_fee_adjustments_cents, 0))::bigint as contributions_net_check_cents,
  (
    abs((coalesce(lb.gift_funds_in_cents, 0) + coalesce(lb.gift_funds_refunded_cents, 0) + coalesce(lb.platform_tips_in_cents, 0) + coalesce(lb.platform_tips_refunded_cents, 0)) - (coalesce(cb.gross_paid_cents, 0) - coalesce(cb.total_refunded_cents, 0)))
    + abs((coalesce(cb.settlement_gross_cents, 0) + coalesce(lb.stripe_fees_net_cents, 0) + coalesce(lb.disputes_net_cents, 0)) - (coalesce(cb.stripe_net_settled_cents, 0) + coalesce(lb.disputes_net_cents, 0) + coalesce(lb.non_initial_fee_adjustments_cents, 0)))
  )::bigint as reconciliation_diff_cents,
  coalesce(cb.charge_currency, 'eur') as charge_currency,
  coalesce(cb.settlement_currency, 'eur') as settlement_currency,
  coalesce(cb.settlement_gross_cents, 0) as settlement_gross_cents,
  ((coalesce(lb.gift_funds_in_cents, 0) + coalesce(lb.gift_funds_refunded_cents, 0) + coalesce(lb.platform_tips_in_cents, 0) + coalesce(lb.platform_tips_refunded_cents, 0)) - (coalesce(cb.gross_paid_cents, 0) - coalesce(cb.total_refunded_cents, 0)))::bigint as eur_reconciliation_diff_cents,
  ((coalesce(cb.settlement_gross_cents, 0) + coalesce(lb.stripe_fees_net_cents, 0) + coalesce(lb.disputes_net_cents, 0)) - (coalesce(cb.stripe_net_settled_cents, 0) + coalesce(lb.disputes_net_cents, 0) + coalesce(lb.non_initial_fee_adjustments_cents, 0)))::bigint as settlement_reconciliation_diff_cents,
  coalesce(cb.stripe_fee_eur_equiv_cents, 0) as stripe_fee_eur_equiv_cents
from public.lists l
left join public.profiles p on p.id = l.parent_id
left join ledger_by_list lb on lb.list_id = l.id
left join contribs_by_list cb on cb.list_id = l.id
where coalesce(cb.paid_contributions_count, 0) > 0
   or coalesce(cb.refunded_contributions_count, 0) > 0
   or coalesce(lb.ledger_entries_count, 0) > 0;

create or replace view public.v_accounting_global_summary
with (security_invoker = true) as
select
  count(*)::integer as lists_with_activity_count,
  coalesce(sum(paid_contributions_count), 0)::bigint as total_paid_contributions,
  coalesce(sum(refunded_contributions_count), 0)::bigint as total_refunded_contributions,
  coalesce(sum(active_disputes_count), 0)::bigint as total_active_disputes,
  coalesce(sum(gross_paid_cents), 0)::bigint as total_gross_paid_cents,
  coalesce(sum(gift_funds_in_cents), 0)::bigint as total_gift_funds_in_cents,
  coalesce(sum(gift_funds_balance_cents), 0)::bigint as total_gift_funds_balance_cents,
  coalesce(sum(platform_revenue_net_cents), 0)::bigint as total_platform_revenue_net_cents,
  coalesce(sum(stripe_fees_net_cents), 0)::bigint as total_stripe_fees_net_cents,
  coalesce(sum(disputes_net_cents), 0)::bigint as total_disputes_net_cents,
  coalesce(sum(expected_stripe_net_balance_cents), 0)::bigint as total_expected_stripe_net_balance_cents,
  coalesce(sum(reconciliation_diff_cents), 0)::bigint as total_reconciliation_diff_cents,
  coalesce(string_agg(distinct settlement_currency, ', ' order by settlement_currency), 'eur') as settlement_currencies,
  coalesce(sum(settlement_gross_cents), 0)::bigint as total_settlement_gross_cents,
  coalesce(sum(stripe_fee_eur_equiv_cents), 0)::bigint as total_stripe_fee_eur_equiv_cents,
  coalesce(sum(eur_reconciliation_diff_cents), 0)::bigint as total_eur_reconciliation_diff_cents,
  coalesce(sum(settlement_reconciliation_diff_cents), 0)::bigint as total_settlement_reconciliation_diff_cents
from public.v_accounting_reconciliation;

revoke all on table public.ledger_entries from public, anon, authenticated;
grant select, insert on table public.ledger_entries to service_role;

revoke all on public.v_accounting_ledger, public.v_accounting_reconciliation, public.v_accounting_global_summary
  from public, anon, authenticated;
grant select on public.v_accounting_ledger, public.v_accounting_reconciliation, public.v_accounting_global_summary
  to service_role;

-- ----------------------------------------------------------------------------
-- 14. VALIDATION HUMAINE 2 ÉTAPES & BACK-OFFICE CONCIERGERIE (/admin)
-- ----------------------------------------------------------------------------
create table if not exists public.concierge_orders (
  id uuid primary key default gen_random_uuid(),
  gift_id uuid unique not null references public.gifts (id) on delete cascade,
  list_id uuid not null references public.lists (id) on delete cascade,
  parent_id uuid not null references public.profiles (id) on delete cascade,
  workflow_status text not null default 'proposal_ready' check (
    workflow_status in ('proposal_ready', 'parent_approved', 'ordered', 'cancelled')
  ),
  proposal_json jsonb not null default '{}'::jsonb,
  approved_merchant text,
  approved_price_cents integer check (approved_price_cents is null or approved_price_cents > 0),
  approved_url text,
  approved_at timestamptz,
  order_merchant text,
  order_actual_cost_cents integer check (order_actual_cost_cents is null or order_actual_cost_cents > 0),
  order_reference text,
  order_tracking_url text,
  ordered_at timestamptz,
  ordered_by_email text,
  savings_transferred_cents integer not null default 0 check (savings_transferred_cents >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_concierge_orders_list_id on public.concierge_orders (list_id);
create index if not exists idx_concierge_orders_parent_id on public.concierge_orders (parent_id);
create index if not exists idx_concierge_orders_workflow_status
  on public.concierge_orders (workflow_status, updated_at desc);

alter table public.concierge_orders enable row level security;

create policy "Parent selects own concierge orders"
  on public.concierge_orders for select
  to authenticated
  using ((select auth.uid()) = parent_id);

revoke all on table public.concierge_orders from public, anon, authenticated;
grant select on table public.concierge_orders to authenticated;
grant select, insert, update on table public.concierge_orders to service_role;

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

create or replace function public.record_merchant_purchase(
  p_gift_id uuid,
  p_order_merchant text,
  p_order_actual_cost_cents integer,
  p_order_reference text,
  p_order_tracking_url text default null,
  p_ordered_by_email text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_gift record;
  v_list record;
  v_merchant text := coalesce(nullif(trim(coalesce(p_order_merchant, '')), ''), 'Marchand');
  v_ref text := coalesce(nullif(trim(coalesce(p_order_reference, '')), ''), 'CMD-' || upper(left(p_gift_id::text, 8)));
  v_tracking text := nullif(trim(coalesce(p_order_tracking_url, '')), '');
  v_admin_email text := nullif(trim(coalesce(p_ordered_by_email, '')), '');
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_savings_cents integer := 0;
begin
  if p_gift_id is null then
    raise exception 'Identifiant de cadeau manquant.';
  end if;

  if p_order_actual_cost_cents is null or p_order_actual_cost_cents <= 0 or p_order_actual_cost_cents > 1000000 then
    raise exception 'Coût réel d''achat invalide.';
  end if;

  select * into v_gift
  from public.gifts
  where id = p_gift_id
  for update;

  if not found then
    raise exception 'Cadeau introuvable.';
  end if;

  if v_gift.funded_cents < v_gift.price_cents then
    raise exception 'Ce cadeau n''est pas encore financé à 100 %%.';
  end if;

  select id, parent_id, title, slug into v_list
  from public.lists
  where id = v_gift.list_id
  limit 1;

  if not found then
    raise exception 'Liste introuvable.';
  end if;

  if exists (
    select 1 from public.ledger_entries
    where idempotency_key = format('purchase:gift:%s', v_gift.id)
  ) or exists (
    select 1 from public.concierge_orders
    where gift_id = v_gift.id and workflow_status = 'ordered'
  ) then
    return jsonb_build_object('ok', true, 'duplicate', true, 'gift_id', v_gift.id);
  end if;

  v_savings_cents := greatest(0, v_gift.funded_cents - p_order_actual_cost_cents);

  insert into public.concierge_orders (
    gift_id, list_id, parent_id, workflow_status,
    approved_merchant, approved_price_cents, approved_at,
    order_merchant, order_actual_cost_cents, order_reference, order_tracking_url,
    ordered_at, ordered_by_email, savings_transferred_cents, notes, updated_at
  ) values (
    v_gift.id, v_list.id, v_list.parent_id, 'ordered',
    v_merchant, p_order_actual_cost_cents, now(),
    v_merchant, p_order_actual_cost_cents, v_ref, v_tracking,
    now(), v_admin_email, v_savings_cents, v_notes, now()
  )
  on conflict (gift_id) do update set
    workflow_status = 'ordered',
    approved_merchant = coalesce(concierge_orders.approved_merchant, excluded.approved_merchant),
    approved_price_cents = coalesce(concierge_orders.approved_price_cents, excluded.approved_price_cents),
    approved_at = coalesce(concierge_orders.approved_at, excluded.approved_at),
    order_merchant = excluded.order_merchant,
    order_actual_cost_cents = excluded.order_actual_cost_cents,
    order_reference = excluded.order_reference,
    order_tracking_url = excluded.order_tracking_url,
    ordered_at = excluded.ordered_at,
    ordered_by_email = excluded.ordered_by_email,
    savings_transferred_cents = excluded.savings_transferred_cents,
    notes = coalesce(excluded.notes, concierge_orders.notes),
    updated_at = now();

  insert into public.ledger_entries (
    idempotency_key, entry_type, account_bucket, amount_cents, currency,
    parent_id, list_id, gift_id, description, metadata
  ) values (
    format('purchase:gift:%s', v_gift.id),
    'merchant_purchase',
    'gift_funds',
    -abs(p_order_actual_cost_cents),
    'eur',
    v_list.parent_id,
    v_list.id,
    v_gift.id,
    format('Achat conciergerie %s — %s (réf. %s)', v_merchant, v_gift.title, v_ref),
    jsonb_build_object(
      'order_reference', v_ref,
      'tracking_url', v_tracking,
      'budget_funded_cents', v_gift.funded_cents,
      'savings_cents', v_savings_cents,
      'ordered_by', v_admin_email
    )
  )
  on conflict (idempotency_key) do nothing;

  update public.gifts set status = 'purchased', updated_at = now() where id = v_gift.id;

  if v_savings_cents > 0 then
    perform public.allocate_contribution_with_overflow(v_list.id, v_gift.id, v_savings_cents);
  end if;

  insert into public.agent_logs (list_id, gift_id, status, title, detail, badge)
  values (
    v_list.id,
    v_gift.id,
    'done',
    format('Commande conciergerie passée : %s', v_gift.title),
    format(
      'Commandé chez %s pour %s € livrés (réf. %s).%s',
      v_merchant,
      trim(to_char(p_order_actual_cost_cents / 100.0, 'FM999990D00')),
      v_ref,
      case
        when v_savings_cents > 0 then format(' Économie de %s € reportée sur la liste.', trim(to_char(v_savings_cents / 100.0, 'FM999990D00')))
        else ''
      end
    ),
    'Commandé ✓'
  );

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'gift_id', v_gift.id,
    'list_id', v_list.id,
    'order_merchant', v_merchant,
    'order_actual_cost_cents', p_order_actual_cost_cents,
    'order_reference', v_ref,
    'savings_transferred_cents', v_savings_cents
  );
end;
$$;

revoke execute on function public.record_merchant_purchase(uuid, text, integer, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.record_merchant_purchase(uuid, text, integer, text, text, text, text)
  to service_role;

create or replace view public.v_admin_concierge_queue
with (security_invoker = true) as
select
  co.id as order_id,
  co.gift_id,
  co.list_id,
  co.parent_id,
  co.workflow_status,
  g.title as gift_title,
  g.image_url as gift_image_url,
  g.merchant as gift_merchant,
  g.external_url as gift_external_url,
  g.price_cents as gift_price_cents,
  g.funded_cents as gift_funded_cents,
  g.shipping_included_cents as gift_shipping_included_cents,
  g.status as gift_status,
  l.slug as list_slug,
  l.title as list_title,
  l.event_date,
  l.shipping_address_json,
  p.email as parent_email,
  p.full_name as parent_name,
  p.phone as parent_phone,
  p.shipping_street as parent_street,
  p.shipping_postal_code as parent_postal_code,
  p.shipping_city as parent_city,
  p.shipping_country as parent_country,
  co.proposal_json,
  co.approved_merchant,
  co.approved_price_cents,
  co.approved_url,
  co.approved_at,
  co.order_merchant,
  co.order_actual_cost_cents,
  co.order_reference,
  co.order_tracking_url,
  co.ordered_at,
  co.ordered_by_email,
  co.savings_transferred_cents,
  co.notes,
  co.updated_at
from public.concierge_orders co
join public.gifts g on g.id = co.gift_id
join public.lists l on l.id = co.list_id
left join public.profiles p on p.id = co.parent_id;

revoke all on public.v_admin_concierge_queue from public, anon, authenticated;
grant select on public.v_admin_concierge_queue to service_role;

-- ----------------------------------------------------------------------------
-- 15. LOT 4 — NOTIFICATIONS EMAIL, CARTES-CADEAUX & VERROUILLAGE FONDS
-- ----------------------------------------------------------------------------
create table if not exists public.notification_events (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text unique,
  event_type text not null check (
    event_type in ('parent_proposal_ready', 'admin_order_ready', 'parent_order_placed')
  ),
  recipient_role text not null check (recipient_role in ('parent', 'admin')),
  recipient_email text not null,
  subject text not null,
  list_id uuid references public.lists (id) on delete set null,
  gift_id uuid references public.gifts (id) on delete set null,
  provider text not null default 'none' check (provider in ('resend', 'n8n_gmail', 'none')),
  status text not null check (status in ('sent', 'failed', 'skipped')),
  error_message text,
  acknowledged_at timestamptz,
  body_html text,
  body_text text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_notification_events_created_at
  on public.notification_events (created_at desc);
create index if not exists idx_notification_events_unread
  on public.notification_events (created_at desc)
  where acknowledged_at is null;
create index if not exists idx_notification_events_list_id
  on public.notification_events (list_id);
create index if not exists idx_notification_events_gift_id
  on public.notification_events (gift_id);

alter table public.notification_events enable row level security;

create policy "Deny client access to notification_events"
  on public.notification_events for all
  to anon, authenticated
  using (false)
  with check (false);

revoke all on table public.notification_events from public, anon, authenticated;
grant select, insert, update on table public.notification_events to service_role;

create table if not exists public.gift_fund_transfers (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  parent_id uuid not null references public.profiles (id) on delete cascade,
  source_gift_id uuid references public.gifts (id) on delete set null,
  target_gift_id uuid references public.gifts (id) on delete set null,
  transfer_type text not null check (
    transfer_type in ('gift_to_gift', 'bonus_to_gift', 'gift_to_gift_card', 'bonus_to_gift_card')
  ),
  amount_cents integer not null check (amount_cents > 0),
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_gift_fund_transfers_list_id
  on public.gift_fund_transfers (list_id, created_at desc);
create index if not exists idx_gift_fund_transfers_parent_id
  on public.gift_fund_transfers (parent_id);

alter table public.gift_fund_transfers enable row level security;

create policy "Parent selects own gift fund transfers"
  on public.gift_fund_transfers for select
  to authenticated
  using ((select auth.uid()) = parent_id);

revoke all on table public.gift_fund_transfers from public, anon, authenticated;
grant select on table public.gift_fund_transfers to authenticated;
grant select, insert on table public.gift_fund_transfers to service_role;

revoke update on public.gifts from authenticated;
grant update (position, title, category, merchant, external_url, image_url, why_ideal, updated_at)
  on public.gifts to authenticated;

alter policy "Parent inserts gifts in own lists"
  on public.gifts
  to authenticated
  with check (
    funded_cents = 0
    and status = 'funding'
    and exists (
      select 1 from public.lists l
      where l.id = gifts.list_id and l.parent_id = (select auth.uid())
    )
  );

revoke update on public.lists from authenticated;
grant update (title, occasion, event_date, status, shipping_address_json, updated_at)
  on public.lists to authenticated;

alter policy "Parent inserts own lists"
  on public.lists
  to authenticated
  with check ((select auth.uid()) = parent_id and bonus_savings_cents = 0);
