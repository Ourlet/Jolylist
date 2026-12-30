---
name: audit-geo-llm
description: Mesure bi-mensuellement la visibilité et la part de voix de Jolylist dans les moteurs de réponse IA (Google Mode IA, ChatGPT, Perplexity) sur un jeu fixe de 24 requêtes tests FR/CH/BE et identifie les sources tierces citées. À utiliser pour auditer le référencement GEO / LLM.
---

# Skill : Audit GEO & Visibilité LLM — Jolylist

Respecte `.agents/rules/brand-and-seo.md`. Utilise le jeu fixe de 24 requêtes dans [references/requetes-tests-geo.md](./references/requetes-tests-geo.md).

## Procédure

1. **Sélectionner le jeu de requêtes** (24 requêtes fixes FR/CH/BE réparties en 4 intentions : sans frais/virement, naissance/minimaliste, Noël/anniversaire sans doublon, comparatifs).
2. **Tester les réponses** (via `search_web` pour la couverture web/AI sources et revue manuelle sur Google Mode IA, ChatGPT et Perplexity si fournie par l'utilisateur).
3. **Noter chaque requête** dans un tableau synthétique :
   - Jolylist cité ? (`oui` / `non` / `rang`)
   - Concurrents cités (MesEnvies, Kadolog, ListeDeCadeaux, Milirose, Amazon, autre)
   - Sources tierces citées (blogs, Reddit, médias parents) → **opportunités de prospection Agent 4a ou veille Agent 1 !**
   - Exactitude des faits cités sur Jolylist (vérifier l'absence de mention erronée de cagnotte intégrée).
4. **Calculer la part de voix GEO (%)** et recommander 3 actions concrètes (page pilier à créer, source tierce à contacter, FAQ à renforcer).
5. **Journaliser avec métriques JSON dans `/admin/seo` :**
   ```bash
   node scripts/seo-agents/log-run.mjs --agent=audit-geo-llm --status=success --summary="Relevé GEO : X/24 requêtes citées" --items=24 --metrics='{"cited":X,"total":24,"share_pct":Y}'
   ```
