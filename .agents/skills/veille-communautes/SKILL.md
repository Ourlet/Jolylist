---
name: veille-communautes
description: Prépare des brouillons de réponses utiles, neutres et transparentes (règle 90/10) pour Reddit FR/CH/BE et forums parentaux/mariage, en coordination avec les workflows n8n Agent 1 (growth_opportunities) et Agent 5 (social_engagement_queue). Strictement Human-in-the-Loop, zéro publication automatique.
---

# Skill : Veille Communautés (Human-in-the-Loop) — Jolylist

Respecte `.agents/rules/brand-and-seo.md`. **Interdiction absolue de poster automatiquement sur un site tiers.**

## Sources complémentaires (n8n déjà en place)
- **Agent 1 (`growth_opportunities`)** : alertes Reddit F5Bot (posts francophones).
- **Agent 5 (`social_engagement_queue`)** : vidéos TikTok & Reels Instagram FR à commenter sans autopromo.

## Procédure
1. Consulter les opportunités en statut `pending` dans `public.growth_opportunities` et `public.social_engagement_queue` (via Supabase MCP ou `/admin/seo`), ou rechercher via `search_web` des discussions actives sur Reddit (`r/ParentingFR`, `r/AskFrance`, `r/suisse`, `r/belgium`) et forums parentaux.
2. Écarter toute discussion trop ancienne (> 72 h sur Reddit, > 7 jours sur forum) ou hors sujet.
3. Rédiger des brouillons **90 % conseil utile / 10 % produit** :
   - Sur **Reddit / forums** : transparence totale (« petit outil gratuit que j'ai créé »), lien UTM `https://www.jolylist.com/?utm_source=reddit&utm_campaign=communaute`, zéro ton commercial.
   - Sur **TikTok / Instagram (Agent 5)** : **zéro autopromo**, ne jamais citer Jolylist ni mettre de lien.
4. Livrer à l'utilisateur la liste prête à copier-coller manuellement et journaliser :
   ```bash
   node scripts/seo-agents/log-run.mjs --agent=veille-communautes --status=success --summary="X brouillons de réponses préparés" --items=X
   ```
