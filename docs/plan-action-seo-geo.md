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
| **Forums & Communautés (Reddit, parents, mariage)** | Mentions externes crédibles (signal fort pour les LLM) via N4 & Agent 5 | **P1** | Réponses utiles publiées manuellement, clics référents |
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
| **6** | `/veille-communautes` | Prépare des réponses neutres (règle 90/10) sur Reddit FR/CH/BE et forums en synergie avec **N4** et **Agent 5**. | **Strictement manuel** | **P1** |
| **7** | `/fraicheur-maillage` | Audite mensuellement les guides > 60 jours, liens cassés, pages orphelines et CTA `/dashboard/nouvelle-liste`. | **Assisté** | **P2** |

### B. Cartographie finale des 11 workflows n8n & 5 bots Telegram (VPS Hostinger)

| Pôle | Workflow ID | Nom & Cadence | Bot Telegram | État |
| :--- | :--- | :--- | :--- | :--- |
| **`[SEO]`** | `x4l5LFY0SK05g8iG` | **N1** — Radar Tendances, Actu & Concurrence (lundi 07h30 CET, plafond dur **2 sujets/semaine** en `proposed`, anti-cannibalisation, boutons `seo_n1:*`) | **`SEO Studio`** (`5fk9Ivn89IbGpOYz`) | Inactif (à relire) |
| **`[SEO]`** | `fErHhpBpf5gGVoIX` | **N2** — Routeur Telegram SEO & Producteur Guides (`Telegram Trigger` unique pour `seo_n1:*` & `seo_n2:*` : prompt Antigravity si `nextjs_pillar`, ou brouillon `seo_gift_guides` + N3 inline + kit social `growth_creatives` + bouton `Publier en prod`) | **`SEO Studio`** (`5fk9Ivn89IbGpOYz`) | Inactif (à relire) |
| **`[SEO]`** | `FcPLfDUOoBQetMmA` | **N3** — Backfill Liens Guides SEO (Agent 3b, URLs marchands hors Amazon & `og:image`, validé 24/24) | Aucun (manuel/ponctuel) | Inactif |
| **`[SEO]`** | `bC2VO9eBIVJqKtYj` | **N5** — Sentinelle Santé SEO & Récap Hebdo (dimanche 18h00 CET, `/sitemap.xml`, guides, backlog & runs) | **`SEO Studio`** (`5fk9Ivn89IbGpOYz`) | Inactif (à relire) |
| **`[GEO]`** | `LTJ1Bzq4WTWc1Mub` | **N4** — Veille Communautés & Signaux GEO FR-CH-BE (mar & jeu 09h00 CET via Serper, brouillons 90/10 en copier-coller manuel sans callback, **0 autopost**) | **`GEO veille`** (`WZ38ET6wfXdoLfTd`) | Inactif (à relire) |
| **`[GROWTH]`** | `prfeZC43PUyEcjgH` | **Agent 2** — Visuels Pinterest & Carrousels TikTok (`growth_creatives`) | **`growth`** (`9xdo76OIR5WKJyNh`) | Actif |
| **`[GROWTH]`** | `AAZdJvfBzqL3Ev2d` | **Agent 2b** — Facebook Cadeaux Publisher (Mar 18h30 Guide, Jeu 12h30 Actu, Dim 10h00 Audit ; visuel Satori 4:5, 1er commentaire UTM, validation 1-clic `growth` → Meta Graph API v22.0, anti-répétition 45j) | **`growth`** (`9xdo76OIR5WKJyNh`) | Inactif (à relire) |
| **`[PROSPECTION]`** | `Br72XmlBcwU4DKb7` | **Agent 4a** — Prospection Blogs & Créatrices (`growth_prospects`) | **`Prospection`** (`jBMcyMGXlTmYHEwT`) | Actif |
| **`[PROSPECTION]`** | `kA3acFFw8YBjG9VD` | **Agent 4b** — Relances Prospection J+3 | **`Prospection`** (`jBMcyMGXlTmYHEwT`) | Actif |
| **`[RADAR]`** | `T6eu0lPNqoH4nvlN` | **Agent 5** — Radar Social TikTok & Instagram FR (`social_engagement_queue`, Schedule uniquement) | **`Radar Bot`** (`kUMvmSfktCOAahPi`, exclusif) | Actif |
| **`[AFFILIATION]`** | `UHZx8MnWdsyzaJH3` | **Sync Catalogue Awin** (prêt Phase B) | Aucun | Inactif |

*(Les anciens doublons `Agent 1` et `Agent 3` ont été supprimés.)*

### C. Tableau de bord de pilotage

- **`/admin/seo`** ([app/admin/seo/page.tsx](file:///app/admin/seo/page.tsx)) centralise :
  - le score de santé SEO des guides `seo_gift_guides`,
  - le statut des agents (7 Antigravity + N1–N5 + workflows growth historiques),
  - le backlog éditorial `public.seo_content_backlog` (statuts `idea`, `proposed`, `approved`, `briefed`, `draft`, `published`, `rejected`, `archived` + `target_route_type` & `source_signal`),
  - le journal des exécutions `public.seo_agent_runs` filtrable par source (`n8n` / `antigravity` / `script`).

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

### Phase 1 : Fondations & Socle (Acquis)
- [x] Créer la règle `.agents/rules/brand-and-seo.md`, les 7 skills et l'orchestrateur.
- [x] Créer les tables `seo_agent_runs` et `seo_content_backlog` + migration `20261231_seo_autonomous_squad.sql` (`source_signal`, `target_route_type`, `telegram_message_id`, `draft_guide_id`, statuts `proposed`/`approved`/`rejected`).
- [x] Mettre en place `/admin/seo` et `/api/admin/seo-activity` (agents N1–N5, filtres source, `target_route_type`).
- [x] Assainir les 30 guides `seo_gift_guides` (`100/100`) et capturer la baseline GEO T0 (`0/24` dans `docs/audit-geo-t0-2026-12.md`).
- [x] Publier les 3 pages piliers P0 (`/comparatif-liste-cadeaux-universelle`, `/liste-cadeaux-sans-frais-cagnotte`, `/liste-naissance-minimaliste`), `docs/kits-sociaux-p0-2026-12.md` et le Panier d'idées persistant (Sprint #2, `c88897f`).
- [x] Corriger `<lastmod>` de `/idees-cadeaux` dans `app/sitemap.ts` (calé sur le `updated_at` réel des guides publiés).

### Phase 2 : Déploiement N1–N5 & Boucle Virale (En cours)
- [x] Créer N1 (`x4l5LFY0SK05g8iG`), N2 (`fErHhpBpf5gGVoIX`), N4 (`LTJ1Bzq4WTWc1Mub`) et N5 (`bC2VO9eBIVJqKtYj`) inactifs dans n8n + réutiliser N3 (`FcPLfDUOoBQetMmA`) + supprimer les anciens doublons `Agent 1` / `Agent 3`.
- [x] Séparer les **5 bots Telegram** (`SEO Studio` pour N1/N2/N5, `GEO veille` pour N4 sans callback, `growth` pour 2/2b, `Prospection` pour 4a/4b, `Radar Bot` exclusif à Agent 5) et préfixer les 11 workflows par pôle.
- [ ] Relecture humaine des credentials `HTTP Request` dans l'UI n8n, tests manuels (`N2` actif → `N5` → `N4` → `N1`) et activation.
- [ ] Recycler et diffuser les 3 kits sociaux P0 + demander l'indexation GSC des 3 pages piliers.
- [ ] Faire le point S+4 (conversions Umami `guide_selection_saved`, impressions GSC et relevé GEO T1).

### Phase 3 : Signaux Externes P1 & Consolidation (Semaines 7–12)
- [ ] Maintenir 3 à 5 réponses manuelles/semaine via N4 / Agent 5 / `/veille-communautes` et outreach blogs T0 (`mamanboussole.ch`, `leslouves.com`, `keepcoolnewmom.com`).
- [ ] Enrichir le maillage interne des guides en position 6–15 via `/fraicheur-maillage`.
- [ ] Mettre à jour les guides `seo_gift_guides` dont les liens marchands ou dates dépassent 60 jours.
