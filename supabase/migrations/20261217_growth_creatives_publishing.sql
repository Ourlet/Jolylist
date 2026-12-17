-- Suivi de publication multi-plateformes (Instagram, Pinterest, TikTok) sur growth_creatives
ALTER TABLE public.growth_creatives
  ADD COLUMN IF NOT EXISTS published_instagram_id text,
  ADD COLUMN IF NOT EXISTS published_pinterest_id text,
  ADD COLUMN IF NOT EXISTS published_tiktok_publish_id text,
  ADD COLUMN IF NOT EXISTS publish_errors jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS published_at timestamptz;
