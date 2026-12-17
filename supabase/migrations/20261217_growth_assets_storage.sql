-- =============================================================================
-- Jolylist — Bucket Storage `growth-assets` & colonne `growth_creatives.slide_urls`
-- =============================================================================
-- Script idempotent (sans DROP) :
--   1. Crée/met à jour le bucket public `growth-assets` pour les carrousels 9:16.
--   2. Ajoute la politique RLS SELECT publique sur `storage.objects` si absente.
--   3. Ajoute la colonne `slide_urls jsonb` sur `public.growth_creatives`.
-- =============================================================================

insert into storage.buckets (id, name, public)
values ('growth-assets', 'growth-assets', true)
on conflict (id) do update set public = true;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'growth_assets_public_read'
  ) then
    execute $pol$
      create policy "growth_assets_public_read"
        on storage.objects
        for select
        to public
        using (bucket_id = 'growth-assets')
    $pol$;
  end if;
end
$$;

alter table public.growth_creatives
  add column if not exists slide_urls jsonb not null default '[]'::jsonb;
