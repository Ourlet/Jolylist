-- =============================================================================
-- Jolylist — Option B : Catalogue marchand vérifié Awin (`public.merchant_offers`)
-- =============================================================================
-- Script idempotent (Postgres 17+ / Supabase) :
--   1. Active `unaccent` et `pg_trgm` dans le schéma `extensions`
--   2. Crée `public.merchant_offers` + index (EAN partiel, stock/devise/prix, GIN trigramme, fraîcheur)
--   3. Active RLS strictement fermé au public (`service_role` uniquement)
--   4. Ajoute la colonne optionnelle `ean text` sur `public.gifts`
--   5. Crée les RPC `search_merchant_offers` et `mark_stale_merchant_offers`
-- =============================================================================

create schema if not exists extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create table if not exists public.merchant_offers (
  id text primary key,
  source text not null default 'awin',
  merchant_id text not null,
  merchant_name text not null,
  ean text,
  title text not null,
  brand text,
  category text,
  description text,
  price_cents integer not null check (price_cents > 0),
  rrp_cents integer check (rrp_cents is null or rrp_cents > 0),
  delivery_cents integer not null default 0 check (delivery_cents >= 0),
  total_price_cents integer generated always as (price_cents + delivery_cents) stored,
  currency text not null default 'EUR',
  in_stock boolean not null default true,
  image_url text,
  affiliate_url text not null,
  search_text text not null,
  last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_merchant_offers_ean
  on public.merchant_offers (ean)
  where ean is not null and in_stock = true;

create index if not exists idx_merchant_offers_stock_currency_price
  on public.merchant_offers (in_stock, currency, total_price_cents);

create index if not exists idx_merchant_offers_search_text_trgm
  on public.merchant_offers using gin (search_text extensions.gin_trgm_ops);

create index if not exists idx_merchant_offers_last_seen_at
  on public.merchant_offers (last_seen_at desc);

alter table public.merchant_offers enable row level security;

revoke all on table public.merchant_offers from public, anon, authenticated;
grant select, insert, update, delete on table public.merchant_offers to service_role;

alter table public.gifts
  add column if not exists ean text;

create index if not exists idx_gifts_ean
  on public.gifts (ean)
  where ean is not null;

create or replace function public.search_merchant_offers(
  query_text text,
  max_price_cents integer default null,
  currency_filter text default 'EUR',
  result_limit integer default 12
)
returns table (
  id text,
  source text,
  merchant_id text,
  merchant_name text,
  ean text,
  title text,
  brand text,
  category text,
  description text,
  price_cents integer,
  rrp_cents integer,
  delivery_cents integer,
  total_price_cents integer,
  currency text,
  in_stock boolean,
  image_url text,
  affiliate_url text,
  last_seen_at timestamptz,
  similarity_score real
)
language plpgsql
stable
security invoker
set search_path = public, extensions, pg_temp
as $$
declare
  v_norm_query text;
  v_currency text;
begin
  v_norm_query := trim(
    regexp_replace(
      unaccent(lower(left(btrim(coalesce(query_text, '')), 150))),
      '[^a-z0-9]+',
      ' ',
      'g'
    )
  );
  if v_norm_query is null or length(v_norm_query) < 2 then
    return;
  end if;

  v_currency := upper(left(btrim(coalesce(currency_filter, 'EUR')), 8));
  if v_currency = '' then
    v_currency := 'EUR';
  end if;

  perform set_config('pg_trgm.similarity_threshold', '0.20', true);
  perform set_config('pg_trgm.word_similarity_threshold', '0.55', true);

  return query
  select
    m.id,
    m.source,
    m.merchant_id,
    m.merchant_name,
    m.ean,
    m.title,
    m.brand,
    m.category,
    m.description,
    m.price_cents,
    m.rrp_cents,
    m.delivery_cents,
    m.total_price_cents,
    m.currency,
    m.in_stock,
    m.image_url,
    m.affiliate_url,
    m.last_seen_at,
    greatest(
      similarity(m.search_text, v_norm_query),
      word_similarity(v_norm_query, m.search_text) * 0.85
    )::real as similarity_score
  from public.merchant_offers m
  where m.in_stock = true
    and m.currency = v_currency
    and (max_price_cents is null or m.total_price_cents <= max_price_cents)
    and (m.search_text % v_norm_query or v_norm_query <% m.search_text)
    and (
      similarity(m.search_text, v_norm_query) >= 0.20
      or word_similarity(v_norm_query, m.search_text) >= 0.55
    )
  order by
    similarity(m.search_text, v_norm_query) desc,
    word_similarity(v_norm_query, m.search_text) desc,
    m.total_price_cents asc
  limit least(greatest(coalesce(result_limit, 12), 1), 50);
end;
$$;

revoke all on function public.search_merchant_offers(text, integer, text, integer)
  from public, anon, authenticated;
grant execute on function public.search_merchant_offers(text, integer, text, integer)
  to service_role;

create or replace function public.mark_stale_merchant_offers(
  older_than_hours integer default 48
)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_hours integer := greatest(1, coalesce(older_than_hours, 48));
  v_updated integer := 0;
begin
  update public.merchant_offers
     set in_stock = false,
         updated_at = now()
   where in_stock = true
     and last_seen_at < now() - make_interval(hours => v_hours);

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;

revoke all on function public.mark_stale_merchant_offers(integer)
  from public, anon, authenticated;
grant execute on function public.mark_stale_merchant_offers(integer)
  to service_role;
