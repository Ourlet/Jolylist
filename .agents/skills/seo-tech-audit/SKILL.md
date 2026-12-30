---
name: seo-tech-audit
description: Audite la santé SEO technique du dépôt Next.js 16 de Jolylist et de la table Supabase seo_gift_guides (métadonnées, JSON-LD, liens/images marchands, fraîcheur, sitemap, robots). À utiliser pour contrôler le SEO technique ou préparer un plan d'optimisation.
---

# Skill : Audit SEO Technique — Jolylist

Respecte `.agents/rules/brand-and-seo.md`.

## Procédure

1. **Exécuter le script d'audit automatique :**
   ```bash
   node scripts/seo-agents/audit-seo-tech.mjs
   ```
   Il inspecte les fichiers `app/sitemap.ts`, `app/robots.ts`, `app/idees-cadeaux/page.tsx`, `app/idees-cadeaux/[slug]/page.tsx` et tous les guides de `public.seo_gift_guides` (longueurs `title`/`meta_description`, idées sans `productUrl` ou `imageUrl`, FAQ manquante, fraîcheur > 60 jours), calcule un score /100 et enregistre le run dans `public.seo_agent_runs`.

2. **Compléter par un contrôle code ciblé (si demandé) :**
   - Vérifier la cohérence des balises canoniques (`LEGAL_CONFIG.appUrl`), des `robots` (`index: false` sur `/admin`, `/dashboard`, `/login`), et du JSON-LD (`Article`, `FAQPage`, `ItemList`) dans [page.tsx](../../../app/idees-cadeaux/%5Bslug%5D/page.tsx).
   - Vérifier qu'aucun Route Handler Next.js 16 n'exporte `runtime` ou `dynamic` (`cacheComponents: true`).
   - Identifier les guides prioritaires à enrichir en liens marchands (voir aussi le workflow n8n `Agent 3b` `FcPLfDUOoBQetMmA`).

3. **Restitution :**
   - Score global /100, nombre de guides publiés, top 5 des actions correctives classées par impact SEO (`P0` / `P1` / `P2`).
   - Ne modifier aucun fichier sans accord de l'utilisateur ; orienter vers `/admin/seo` pour le suivi.
