---
name: veille-tendances-concurrence
description: Surveille les concurrents francophones de listes de cadeaux (MesEnvies, Kadolog, ListeDeCadeaux, Milirose, Amazon), la saisonnalité à +6/+8 semaines et alimente le backlog éditorial seo_content_backlog dans Supabase. À utiliser pour trouver de nouveaux sujets SEO/GEO.
---

# Skill : Veille Tendances & Concurrence — Jolylist

Respecte `.agents/rules/brand-and-seo.md`.

## Procédure

1. **Analyser le backlog existant avant toute proposition** pour éviter les doublons/cannibalisations :
   - Interroger `public.seo_content_backlog` et `public.seo_gift_guides` (via MCP Supabase ou lecture dans `/admin/seo`).

2. **Collecter les signaux de marché (saisonnalité +6/+8 semaines) :**
   - Concurrents à observer : **MesEnvies**, **Kadolog**, **ListeDeCadeaux**, **Milirose**, **Amazon Liste de souhaits**.
   - Rechercher via `search_web` les *content gaps* autour des angles forts de Jolylist :
     - *0 % de frais / virement direct sans cagnotte intégrée* (SEPA, Wero, TWINT).
     - *Zéro compte requis pour les grands-parents / invités*.
     - *Comparateur anti-surcoût & anti-doublon multi-boutiques*.
     - *Modèles clonables* (naissance minimaliste, Noël, anniversaire par âge, crémaillère).

3. **Formater 3 à 5 nouvelles opportunités (sans modifier les pages existantes) :**
   - Pour chaque sujet : `slug`, `title` (≤ 60 car.), `target_query`, `page_type` (`guide-pratique` | `modele-de-liste` | `comparatif-neutre`), `event_type`, `market` (`FR` ou `FR/CH/BE`), `priority` (`P0`/`P1`/`P2`), `notes`.
   - Proposer l'insertion dans `public.seo_content_backlog` (après accord si écriture directe, ou via `/admin/seo`).

4. **Journaliser l'exécution dans `/admin/seo` :**
   ```bash
   node scripts/seo-agents/log-run.mjs --agent=veille-tendances-concurrence --status=success --summary="Brief veille concurrence : X nouvelles opportunités" --items=X
   ```
