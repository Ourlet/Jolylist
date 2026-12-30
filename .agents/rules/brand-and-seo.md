---
description: Identité de marque Jolylist, vérités produit, règles Next.js 16 et standards SEO/GEO/E-E-A-T à respecter dans tout le projet.
---

# Règles Marque, Produit & SEO/GEO — Jolylist

## 1. Vérités produit (NE JAMAIS CONTREDIRE)
- **Identité :** **Jolylist** (`https://www.jolylist.com`) est un service gratuit de création de listes de cadeaux universelles (anniversaire enfant, Noël, naissance, événements familiaux) conçu par un parent développeur indépendant.
- **Liste universelle :** Les parents ajoutent des articles depuis n'importe quelle boutique en ligne ou physique, sans enseigne imposée, plus 1 sélection d'idées IA offerte au démarrage.
- **Fonctionnement pour les invités (zéro compte requis) :**
  1. **Achat libre :** L'invité consulte le lien proposé, achète où il le souhaite et marque le cadeau comme réservé en 1 clic pour éviter les doublons.
  2. **Participation par virement direct :** Pour un gros cadeau à plusieurs, l'invité envoie sa participation directement au créateur de la liste (virement bancaire SEPA / QR-facture, Wero, TWINT selon le pays).
- **INTERDICTION ABSOLUE — Pas de cagnotte intégrée :** Ne JAMAIS écrire que Jolylist propose une « cagnotte en ligne intégrée », un « paiement par carte des invités sur la plateforme » ou « encaisse l'argent des proches ». L'avantage réel est : **0 % de commission, 0 frais cachés, argent directement sur le compte des parents**.
- **Modèle économique & Transparence (E-E-A-T) :** Gratuit pour démarrer (1 sélection d'idées IA + ajouts de liens illimités). Financement transparent via liens d'affiliation et Pass Premium ponctuels sans abonnement (**Radar Prix IA : 4,90 €**, **Pack Fête : 7,90 €**, **Pack Complet : 9,90 €**).

## 2. Ton & Adaptation géographique
- **Tutoiement cohérent :** Utiliser le **tutoiement** sur Jolylist (aligné avec la page d'accueil et l'espace parent), sur un ton chaleureux, clair, pragmatique et sans jargon marketing creux.
- **Zones géographiques :**
  - Guides `/idees-cadeaux/[slug]` existants (`seo_gift_guides`) : **marché France** (prix indicatifs en **€**, mention Wero/virement, zéro mention suisse/TWINT dans ces fiches FR).
  - Pages piliers, modèles et comparatifs transverses (ex. `seo_content_backlog` marqué `FR/CH/BE`) : français naturel compréhensible en **France, Suisse et Belgique** (budgets en `€ / CHF`, moyens de paiement `virement / Wero / TWINT`).

## 3. Standards SEO, GEO (Mode IA, ChatGPT, Perplexity) & Conformité
- **Answer-First :** Toute page éditoriale répond directement à l'intention principale dans les **2 à 3 premières phrases** (40–60 mots, factuelle et autonome, extractible en citation par un LLM).
- **Titres orientés questions :** H2/H3 reprenant les formulations réelles des utilisateurs.
- **Information Gain :** Chaque page apporte un élément concret (tableau comparatif factuel, checklist actionnable, tranches de budget ou modèle de liste prêt à cloner).
- **Honnêteté comparative & prix :** Rester neutre face aux concurrents (MesEnvies, Kadolog, ListeDeCadeaux, Milirose, Amazon). **Zéro scraping Amazon**, zéro faux prix barré ou faux badge promo (`priceVerified` strict). Mention Amazon obligatoire dans les pages concernées si affiliation active.
- **Fraîcheur :** Afficher une date de publication et de dernière mise à jour sur chaque contenu éditorial.

## 4. Garde-fous techniques Next.js 16 & Human-in-the-Loop
- **Stack :** Next.js `16.4.6` App Router avec **`cacheComponents: true`**. Ne **jamais** exporter `runtime` ou `dynamic` dans un Route Handler (`app/api/**/route.ts`) ni utiliser `params` synchrone (toujours `params: Promise<...>`).
- **Rendu d'images Satori (`/api/growth/render-slide`) :** **zéro emoji** dans les textes passés à Satori (carrés vides `☐`).
- **Hygiène SEO :** `<title>` unique (≤ 60 car.), `<meta name="description">` (140–155 car.), un seul `<h1>`, URL courte en minuscules avec tirets, JSON-LD valide (`Article`, `FAQPage`, `ItemList` si liste) et présence dans `app/sitemap.ts`.
- **URL canonique :** Toujours privilégier `https://www.jolylist.com` pour les URLs média/API (`jolylist.com` redirige en `308` vers `www.jolylist.com`).
- **Validation humaine obligatoire :** Ne jamais déployer en production, pousser sur `main` ou publier automatiquement sur un forum/réseau tiers. Livrer un brouillon ou diff à valider.
- **Journalisation d'activité :** À la fin de chaque mission SEO/GEO exécutée, enregistrer un run dans Supabase (`public.seo_agent_runs`) via `node scripts/seo-agents/log-run.mjs` afin qu'il apparaisse dans **`/admin/seo`**.
