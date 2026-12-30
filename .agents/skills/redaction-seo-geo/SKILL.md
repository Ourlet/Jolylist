---
name: redaction-seo-geo
description: Rédige et prépare l'intégration dans Jolylist (Next.js 16 ou table Supabase seo_gift_guides) de pages éditoriales piliers, comparatifs neutres et modèles de listes optimisés pour le SEO longue traîne et la citabilité IA (Google Mode IA, ChatGPT, Perplexity). À utiliser pour créer ou enrichir un guide ou une page pilier.
---

# Skill : Rédaction & Intégration SEO / GEO — Jolylist

Respecte strictement `.agents/rules/brand-and-seo.md`. Consulte le gabarit technique dans [references/template-guide-nextjs.md](./references/template-guide-nextjs.md).

## Entrées attendues
Si non précisées, déduis-les du backlog `public.seo_content_backlog` ou pose 1 à 2 questions rapides :
1. **Sujet / Requête cible principale**
2. **Type de page** : `guide-pratique` | `modele-de-liste` | `comparatif-neutre`
3. **Événement & marché** (`naissance`, `noel`, `anniversaire`, `generaliste` — `FR` ou `FR/CH/BE`)
4. **Cible technique** :
   - Fiche idées cadeaux par âge/thème → ligne `public.seo_gift_guides` (affichée sur `/idees-cadeaux/[slug]`, marché FR en €).
   - Page pilier, modèle minimaliste ou comparatif neutre → nouvelle page statique Next.js App Router (incluse dans `app/sitemap.ts`).

## Étapes obligatoires

### 1. Inspection du dépôt (Avant d'écrire)
- Vérifier `app/idees-cadeaux/page.tsx`, `app/idees-cadeaux/[slug]/page.tsx`, `lib/seo-guides.ts` et `app/sitemap.ts`.
- Lister les guides existants dans `seo_gift_guides` pour préparer **3 à 5 liens internes** et éviter toute cannibalisation.

### 2. Squelette Answer-First (GEO / Mode IA)
1. **Réponse directe (40–60 mots) :** répond immédiatement à l'intention dès les 2–3 premières phrases (zéro intro bateau).
2. **H2/H3 orientés questions réelles** et paragraphes courts (3–4 lignes max).
3. **Information Gain obligatoire :** au moins **1 tableau structuré** (budgets `€` ou `€ / CHF`, critères objectifs, quantités) ou une checklist actionnable.
4. **Honnêteté comparative :** pour `comparatif-neutre`, rester neutre (y compris lorsqu'un concurrent à cagnotte intégrée convient mieux), sans jamais attribuer de cagnotte intégrée à Jolylist.
5. **Encart CTA naturel** vers `/dashboard/nouvelle-liste` (tutoiement, 0 % commission, zéro compte invité).
6. **Section FAQ (4 à 6 questions réelles)** avec réponses courtes (2–3 phrases) strictement reflétées dans le JSON-LD `FAQPage`.
7. **Bloc E-E-A-T :** auteur identifiable, date de publication, date de mise à jour et mention transparente en cas de liens affiliés.

### 3. JSON-LD & Maillage
- `Article` (`headline`, `datePublished`, `dateModified`, `author`, `publisher`) + `FAQPage`.
- Ajouter `ItemList` pour les `modele-de-liste` ou `HowTo` pour les tutoriels.
- Valider la syntaxe JSON et l'échappement `<` (`serializeJsonLd` avec `.replace(/</g, "\\u003c")`).
- Suggérer 2 pages existantes à modifier plus tard pour pointer vers la nouvelle page.

### 4. Livraison Human-in-the-Loop + Journalisation
- Livrer un brouillon (ou diff propre sur branche dédiée, **sans `git push`**).
- Vérifier `npx tsc --noEmit` si du code Next.js est ajouté.
- Fournir en annexe une **graine de recyclage social** (1 hook vidéo 25s, 1 carrousel 5 slides, 1 question FB).
- Mettre à jour `seo_content_backlog.status = 'draft'` (si issu du backlog) et logger le run :
  ```bash
  node scripts/seo-agents/log-run.mjs --agent=redaction-seo-geo --status=success --summary="Brouillon créé : <slug>" --items=1
  ```

## Checklist qualité
- [ ] Zéro mention erronée de « cagnotte intégrée » ou d'encaissement par Jolylist.
- [ ] Zéro scraping Amazon, zéro faux prix barré.
- [ ] Tutoiement cohérent et marché respecté (`FR` € vs `FR/CH/BE` € / CHF).
- [ ] Réponse directe dans les 3 premières lignes + 1 tableau/checklist.
- [ ] JSON-LD valide et aligné mot pour mot avec la FAQ visible.
- [ ] Run journalisé dans `/admin/seo`.
