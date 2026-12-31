-- Colonnes dédiées à Agent 2b (Facebook Cadeaux Publisher) dans public.growth_creatives
ALTER TABLE public.growth_creatives
  ADD COLUMN IF NOT EXISTS first_comment text,
  ADD COLUMN IF NOT EXISTS fb_pillar text,
  ADD COLUMN IF NOT EXISTS source_slug text,
  ADD COLUMN IF NOT EXISTS published_facebook_id text;

CREATE INDEX IF NOT EXISTS idx_growth_creatives_status_created
  ON public.growth_creatives (status, created_at DESC);
