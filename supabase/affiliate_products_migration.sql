-- =============================================================================
-- Jolylist — Phase A Sourcing Hybride : Table `public.affiliate_products` & FTS
-- =============================================================================
-- Script idempotent (Postgres 17+) :
--   - Stocke les flux officiels (Awin Datafeeds, Amazon PA-API, partenaires directs)
--   - Index plein texte français (`tsvector`) + index partiel sur `in_stock = true` & `ean`
--   - RLS lecture publique limitée aux articles en stock (`service_role` uniquement en écriture)
--   - RPC `search_affiliate_products` classant Tier 1 (magasins réels) puis Tier 2 (Amazon)
-- =============================================================================

create table if not exists public.affiliate_products (
  id bigint generated always as identity primary key,
  network text not null check (network in ('awin', 'amazon', 'direct')),
  external_product_id text not null,
  ean text,
  merchant_id text,
  merchant_name text not null,
  merchant_domain text not null,
  merchant_tier smallint not null default 1 check (merchant_tier in (1, 2)),
  title text not null,
  brand text,
  category text,
  description text,
  price_cents integer not null check (price_cents > 0 and price_cents < 5000000),
  rrp_price_cents integer check (rrp_price_cents is null or (rrp_price_cents > 0 and rrp_price_cents < 5000000)),
  currency text not null default 'EUR' check (currency = 'EUR'),
  in_stock boolean not null default true,
  product_url text not null,
  affiliate_url text not null,
  image_url text not null,
  min_age smallint check (min_age is null or (min_age >= 0 and min_age <= 18)),
  max_age smallint check (max_age is null or (max_age >= 0 and max_age <= 18)),
  last_synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_vector tsvector generated always as (
    setweight(to_tsvector('french', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('french', coalesce(brand, '') || ' ' || coalesce(category, '')), 'B') ||
    setweight(to_tsvector('french', coalesce(description, '')), 'C')
  ) stored,
  constraint affiliate_products_network_ext_id_key unique (network, external_product_id)
);

create index if not exists idx_affiliate_products_search_vector
  on public.affiliate_products using gin (search_vector);

create index if not exists idx_affiliate_products_in_stock_tier
  on public.affiliate_products (merchant_tier, price_cents)
  where in_stock = true;

create index if not exists idx_affiliate_products_ean
  on public.affiliate_products (ean)
  where ean is not null and in_stock = true;

create index if not exists idx_affiliate_products_last_synced
  on public.affiliate_products (last_synced_at desc);

alter table public.affiliate_products enable row level security;

revoke insert, update, delete, truncate, references, trigger
  on table public.affiliate_products from public, anon, authenticated;
grant select on table public.affiliate_products to anon, authenticated;

drop policy if exists "affiliate_products_read_in_stock" on public.affiliate_products;
create policy "affiliate_products_read_in_stock"
  on public.affiliate_products
  for select
  to anon, authenticated
  using (in_stock = true);

create or replace function public.search_affiliate_products(
  p_query text,
  p_age smallint default null,
  p_ean text default null,
  p_limit integer default 20
)
returns table (
  id bigint,
  network text,
  external_product_id text,
  ean text,
  merchant_id text,
  merchant_name text,
  merchant_domain text,
  merchant_tier smallint,
  title text,
  brand text,
  category text,
  price_cents integer,
  rrp_price_cents integer,
  in_stock boolean,
  product_url text,
  affiliate_url text,
  image_url text,
  min_age smallint,
  max_age smallint,
  last_synced_at timestamptz,
  rank real
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with q as (
    select
      nullif(left(btrim(coalesce(p_query, '')), 150), '') as raw_query,
      nullif(left(btrim(coalesce(p_ean, '')), 32), '') as clean_ean,
      nullif(
        websearch_to_tsquery('french', coalesce(nullif(left(btrim(coalesce(p_query, '')), 150), ''), '')),
        ''::tsquery
      ) as tsq
  )
  select
    ap.id,
    ap.network,
    ap.external_product_id,
    ap.ean,
    ap.merchant_id,
    ap.merchant_name,
    ap.merchant_domain,
    ap.merchant_tier,
    ap.title,
    ap.brand,
    ap.category,
    ap.price_cents,
    ap.rrp_price_cents,
    ap.in_stock,
    ap.product_url,
    ap.affiliate_url,
    ap.image_url,
    ap.min_age,
    ap.max_age,
    ap.last_synced_at,
    coalesce(
      case
        when q.tsq is not null then ts_rank_cd(ap.search_vector, q.tsq)::real
        else 0::real
      end,
      0::real
    ) as rank
  from public.affiliate_products ap
  cross join q
  where ap.in_stock = true
    and (
      p_age is null
      or (
        (ap.min_age is null or ap.min_age <= p_age)
        and (ap.max_age is null or ap.max_age >= p_age)
      )
    )
    and (
      (q.clean_ean is not null and ap.ean = q.clean_ean)
      or (q.tsq is not null and ap.search_vector @@ q.tsq)
      or (q.raw_query is null and q.clean_ean is null)
    )
  order by
    case when q.clean_ean is not null and ap.ean = q.clean_ean then 0 else 1 end asc,
    ap.merchant_tier asc,
    rank desc,
    ap.last_synced_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

grant execute on function public.search_affiliate_products(text, smallint, text, integer)
  to anon, authenticated, service_role;
