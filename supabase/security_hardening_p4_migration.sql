-- =============================================================================
-- Jolylist — Lot Sécurité P4 : Durcissement Supabase Post-Sourcing
-- =============================================================================
-- Script idempotent (Postgres 17+) :
--   - S3 : Révoquer EXECUTE public sur la fonction trigger SECURITY DEFINER `sync_profile_email_from_auth`
--   - S4 : Révoquer les privilèges SQL superflus sur `public.affiliate_products` et borner `p_query`/`p_ean` dans `search_affiliate_products`
--   - S7 : Supprimer la policy SELECT redondante `"Owner reads own lists"` sur `public.lists`
-- =============================================================================

-- S3 : Révocation des droits EXECUTE sur fonction trigger SECURITY DEFINER
revoke all on function public.sync_profile_email_from_auth() from public, anon, authenticated;

-- S4a : Moindre privilège strict sur public.affiliate_products (lecture seule anon/authenticated sous RLS)
revoke insert, update, delete, truncate, references, trigger
  on table public.affiliate_products from public, anon, authenticated;
grant select on table public.affiliate_products to anon, authenticated;

-- S4b : Troncature SQL défensive de p_query (<= 150 car.) et p_ean (<= 32 car.) avant websearch_to_tsquery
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

-- S7b : Fusion de la policy SELECT redondante sur public.lists (on conserve "Parent selects own lists")
drop policy if exists "Owner reads own lists" on public.lists;
