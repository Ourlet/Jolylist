---
name: fraicheur-maillage
description: Audite mensuellement les guides SEO existants de Jolylist (dates > 60 jours, liens marchands manquants ou morts, maillage interne, CTA vers /dashboard/nouvelle-liste) et propose des mises à jour ciblées pour pousser les pages en position 6-15. À utiliser pour maintenir et rafraîchir le contenu existant.
---

# Skill : Fraîcheur & Maillage Interne — Jolylist

Respecte `.agents/rules/brand-and-seo.md`.

## Procédure
1. Lancer d'abord l'audit technique pour identifier les guides à rafraîchir :
   ```bash
   node scripts/seo-agents/audit-seo-tech.mjs
   ```
2. Repérer dans `public.seo_gift_guides` et dans les pages statiques :
   - les guides dont `updated_at` dépasse **60 jours**,
   - les guides dont une ou plusieurs idées n'ont ni `productUrl` ni `imageUrl`,
   - les pages piliers sous-maillées (moins de 2 liens internes entrants),
   - les CTA vers `/dashboard/nouvelle-liste` manquants ou incohérents.
3. Proposer un plan de mise à jour minimal et ciblé (diff précis avant application) :
   - ajout de liens internes croisés entre guides d'âges/thèmes voisins,
   - actualisation d'une réponse FAQ ou d'un conseil pratique (saisonnalité),
   - ré-enrichissement des liens marchands (manuellement ou via `Agent 3b` `FcPLfDUOoBQetMmA`).
4. Après validation humaine des mises à jour, appeler la revalidation si des guides Supabase ont changé (`POST /api/growth/revalidate` avec `x-growth-secret`) et journaliser :
   ```bash
   node scripts/seo-agents/log-run.mjs --agent=fraicheur-maillage --status=success --summary="X guides priorisés pour rafraîchissement et maillage" --items=X
   ```
