# Plan d'action SEO, GEO & Architecture d'Agents IA — Jolylist

> Document de référence du dépôt pour cadrer les règles (`.agents/rules/`), les skills (`.agents/skills/`), l'orchestrateur (`.agents/agents/`) et le tableau de bord de suivi (`/admin/seo`).

---

## 1. Cadrage Produit & Stack (Réalité Jolylist)

* **Produit :** Jolylist (`https://www.jolylist.com`) — plateforme B2C gratuite de création de listes de cadeaux universelles (enfant, anniversaire, Noël, naissance, événements familiaux).
* **Proposition de valeur différenciante (Angle SEO/GEO) :**
  * **100 % universel :** ajout d'articles depuis n'importe quelle boutique en ligne ou physique, sans enseigne imposée.
  * **Zéro compte pour les proches :** réservation en 1 clic pour éviter les doublons.
  * **0 % de frais / Pas de cagnotte intégrée :** soit les proches achètent librement via le lien proposé, soit ils participent par **virement direct** vers le créateur (SEPA, Wero, TWINT selon le pays), sans commission ni encaissement par Jolylist.
  * **Gratuit pour démarrer :** 1 sélection d'idées IA offerte + ajouts de liens illimités. Options ponctuelles sans abonnement : Radar Prix IA (`4,90 €`), Pack Fête (`7,90 €`), Pack Complet (`9,90 €`).
* **Marché cible :** Particuliers francophones :
  * `/idees-cadeaux` (guides existants) : orientés **France (€ / Wero)**.
  * Guides piliers, modèles & comparatifs transverses : **FR / CH / BE (€ / CHF, SEPA / Wero / TWINT)**.
* **Stack technique :** Next.js `16.4.6` App Router (`cacheComponents: true`), Tailwind v4, Supabase Postgres (`seo_gift_guides`, `seo_agent_runs`, `seo_content_backlog`, `growth_*`), Vercel, n8n auto-hébergé (VPS Hostinger).

---

## 2. Matrice de Priorisation des Canaux

| Canal | Rôle principal | Priorité | KPI principal |
| :--- | :--- | :--- | :--- |
| **SEO longue traîne & Mode IA / LLM (GEO)** | Capter l'intention active (*« liste de naissance gratuite sans cagnotte »*, *« liste de Noël sans doublon »*) et être cité par Google Mode IA / ChatGPT / Perplexity | **P0** | Impressions/clics GSC hors marque, taux de citation IA (24 requêtes tests), listes créées |
| **Boucle virale produit & Modèles clonables** | Transformer chaque liste partagée et chaque modèle SEO en nouveaux créateurs | **P0** | Conversion visite → liste créée, part d'invités devenant créateurs |
| **TikTok & Instagram Reels (+ cross-post FB)** | Découverte, démo produit et carrousels enregistrables (Agent 2 + 2b) | **P0** (TT/IG) / **P1** (FB) | Vues qualifiées, enregistrements/partages, clics UTM |
| **Forums & Communautés (Reddit, parents, mariage)** | Mentions externes crédibles (signal fort pour les LLM) via Agent 1 + Agent 5 | **P1** | Réponses utiles publiées manuellement, clics référents |
| **Email & Prospection blogs/créatrices** | Liens/citations organiques via Agent 4a/4b et rappels saisonniers | **P1** | Brouillons envoyés, mentions et backlinks acquis |

---

## 3. Architecture Hybride : Escouade Antigravity + Automations n8n

### A. Les 7 Skills Antigravity (`.agents/skills/`) & l'Orchestrateur

| # | Skill | Mission & Livrable | Mode | Phase |
| :--- | :--- | :--- | :--- | :--- |
| **1** | `/seo-tech-audit` | Audite le dépôt Next.js + `public.seo_gift_guides` (`scripts/seo-agents/audit-seo-tech.mjs`) : méta, JSON-LD, liens/images marchands, fraîcheur, `sitemap.ts` et `robots.ts`. | Script + revue | **P0** |
| **2** | `/veille-tendances-concurrence` | Surveille MesEnvies, Kadolog, ListeDeCadeaux, Milirose, Amazon et la saisonnalité +6/+8 semaines. Alimente `public.seo_content_backlog`. | Assisté | **P0** |
| **3** | `/redaction-seo-geo` | Produit des guides (`seo_gift_guides`) ou pages piliers Next.js en format **Answer-First** avec tableaux, FAQ, JSON-LD et maillage interne. | **Human-in-the-Loop** (PR / diff) | **P0** |
| **4** | `/recyclage-social` | Convertit chaque page pilier validée en script vidéo 20–40s, carrousel 5 slides compatible `/api/growth/render-slide` et post FB UTM. | **Human-in-the-Loop** | **P0** |
| **5** | `/audit-geo-llm` | Teste 24 requêtes fixes sur Google Mode IA, ChatGPT et Perplexity, calcule la part de voix et liste les sources tierces citées. | Bi-mensuel | **P1** |
| **6** | `/veille-communautes` | Prépare des réponses neutres (règle 90/10) sur Reddit FR/CH/BE et forums en synergie avec les Agents n8n 1 & 5. | **Strictement manuel** | **P1** |
| **7** | `/fraicheur-maillage` | Audite mensuellement les guides > 60 jours, liens cassés, pages orphelines et CTA `/dashboard/nouvelle-liste`. | **Assisté** | **P2** |

### B. Les 5 Agents n8n autonomes (déjà en place sur VPS)

- **Agent 1 (`Wf7JwbD1VxI76hxK`)** : Veille Reddit via F5Bot (`growth_opportunities`).
- **Agent 2 (`prfeZC43PUyEcjgH`)** & **Agent 2b (`AAZdJvfBzqL3Ev2d`)** : Carrousels 5 slides (`growth_creatives`) + publication 1-tap IG/Pinterest/TikTok Brouillon.
- **Agent 3 (`GVs8L1vS7JV66oKb`)** : Génération guides SEO `seo_gift_guides` (30/30 sujets initiaux publiés).
- **Agent 4a / 4b (`Br72XmlBcwU4DKb7` / `kA3acFFw8YBjG9VD`)** : Prospection blogs & créatrices (`growth_prospects`) + relances J+3.
- **Agent 5 (`T6eu0lPNqoH4nvlN`)** : Radar Social TikTok & Instagram FR (`social_engagement_queue`).

### C. Tableau de bord de pilotage

- **`/admin/seo`** ([app/admin/seo/page.tsx](file:///app/admin/seo/page.tsx)) centralise :
  - le score de santé SEO des guides `seo_gift_guides`,
  - le statut des 12 agents (7 Antigravity + 5 n8n),
  - le backlog éditorial `public.seo_content_backlog`,
  - le journal des exécutions `public.seo_agent_runs`.

---

## 4. Arborescence dans le dépôt

```text
.agents/
├── rules/
│   └── brand-and-seo.md
├── agents/
│   └── seo-orchestrator.md
└── skills/
    ├── seo-tech-audit/SKILL.md
    ├── veille-tendances-concurrence/SKILL.md
    ├── redaction-seo-geo/
    │   ├── SKILL.md
    │   └── references/template-guide-nextjs.md
    ├── recyclage-social/SKILL.md
    ├── audit-geo-llm/
    │   ├── SKILL.md
    │   └── references/requetes-tests-geo.md
    ├── veille-communautes/SKILL.md
    └── fraicheur-maillage/SKILL.md
scripts/seo-agents/
├── log-run.mjs
└── audit-seo-tech.mjs
```

---

## 5. Feuille de route 12 semaines

### Phase 1 : Fondations & Socle (Semaines 1–2)
- [x] Créer la règle `.agents/rules/brand-and-seo.md`, les 7 skills et l'orchestrateur.
- [x] Créer les tables `seo_agent_runs` et `seo_content_backlog` + seed P0/P1.
- [x] Mettre en place `/admin/seo` et `/api/admin/seo-activity`.
- [x] Lancer l'audit T0 via `node scripts/seo-agents/audit-seo-tech.mjs`.
- [ ] Effectuer le relevé GEO T0 (`/audit-geo-llm`) sur les 24 requêtes tests.

### Phase 2 : Production P0 & Boucle Virale (Semaines 3–6)
- [ ] Rédiger et valider 1 page pilier/modèle par semaine depuis `seo_content_backlog` via `/redaction-seo-geo`.
- [ ] Recycler chaque nouvelle page validée via `/recyclage-social` (carrousels 5 slides + Reels/TikTok + FB).
- [ ] Faire le point S6 (impressions GSC, conversions et 2e relevé GEO).

### Phase 3 : Signaux Externes P1 & Consolidation (Semaines 7–12)
- [ ] Maintenir 3 à 5 réponses manuelles/semaine via Agent 1 / Agent 5 / `/veille-communautes`.
- [ ] Enrichir le maillage interne des guides en position 6–15 via `/fraicheur-maillage`.
- [ ] Mettre à jour les 30 guides `seo_gift_guides` dont les liens marchands ou dates dépassent 60 jours.
