-- Phase 2 SEO/GEO Hybride (Antigravity + n8n N1-N5)
-- Extension idempotente de public.seo_content_backlog pour la validation Telegram mobile

ALTER TABLE public.seo_content_backlog
  DROP CONSTRAINT IF EXISTS seo_content_backlog_status_check;

ALTER TABLE public.seo_content_backlog
  ADD CONSTRAINT seo_content_backlog_status_check
  CHECK (
    status = ANY (
      ARRAY[
        'idea'::text,
        'proposed'::text,
        'approved'::text,
        'briefed'::text,
        'draft'::text,
        'published'::text,
        'rejected'::text,
        'archived'::text
      ]
    )
  );

ALTER TABLE public.seo_content_backlog
  ADD COLUMN IF NOT EXISTS source_signal text,
  ADD COLUMN IF NOT EXISTS target_route_type text NOT NULL DEFAULT 'supabase_guide',
  ADD COLUMN IF NOT EXISTS telegram_message_id text,
  ADD COLUMN IF NOT EXISTS draft_guide_id uuid REFERENCES public.seo_gift_guides(id) ON DELETE SET NULL;

ALTER TABLE public.seo_content_backlog
  DROP CONSTRAINT IF EXISTS seo_content_backlog_target_route_type_check;

ALTER TABLE public.seo_content_backlog
  ADD CONSTRAINT seo_content_backlog_target_route_type_check
  CHECK (target_route_type = ANY (ARRAY['supabase_guide'::text, 'nextjs_pillar'::text]));

CREATE INDEX IF NOT EXISTS idx_seo_content_backlog_status_priority
  ON public.seo_content_backlog (status, priority);

CREATE INDEX IF NOT EXISTS idx_seo_content_backlog_draft_guide_id
  ON public.seo_content_backlog (draft_guide_id)
  WHERE draft_guide_id IS NOT NULL;

UPDATE public.seo_content_backlog
SET target_route_type = 'nextjs_pillar',
    updated_at = now()
WHERE slug IN (
  'comparatif-liste-cadeaux-universelle-jolylist-mesenvies-kadolog',
  'liste-cadeaux-sans-frais-cagnotte-virement-direct',
  'modele-liste-naissance-minimaliste-15-essentiels'
);
