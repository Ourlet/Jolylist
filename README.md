# Jolylist

Plateforme de listes de cadeaux sans doublon et comparateur de prix IA pour les parents, avec espace invité sans création de compte.

- **Production :** `https://jolylist.com`
- **Base de données :** Supabase Postgres (`zfeejyzdwfvrhpkblpza`) avec Row Level Security (RLS) activée sur toutes les tables publiques.

---

## Stack technique

| Couche | Technologies |
| :--- | :--- |
| **Framework & UI** | Next.js `16.4.6` (App Router), React `19.3.0`, TypeScript `^5`, Tailwind CSS `^4`, Lucide React |
| **Base & Auth** | Supabase (`@supabase/supabase-js`, PostgreSQL 17, Auth Email & Google OAuth) |
| **Paiements numériques** | Stripe Checkout & Webhooks signés (Pass Radar Prix / Pack Complet, sans détention de fonds tiers) |
| **Sourcing & IA** | Google Gemini API, Serper Google Shopping FR, Amazon PA-API 5.0 (Phase B), catalogue Awin (`affiliate_products`) |
| **Automatisation & E-mails** | n8n (`https://n8n.srv1311088.hstgr.cloud`) + Resend / Gmail |

---

## Architecture du sourcing hybride (*Retrieve-then-Rank*)

Le moteur de curation ([lib/product-sourcing.ts](lib/product-sourcing.ts)) et le comparateur Radar Prix ([lib/price-comparator.ts](lib/price-comparator.ts)) s'appuient sur des produits réels, en stock et vendus par des enseignes françaises vérifiées :

1. **Planification de requêtes (Gemini)** : traduit le profil enfant (âge, genre, passions, description) en 4 requêtes magasin concrètes adaptées à l'âge.
2. **Collecte multi-couches (3 tiroirs)** :
   - **Couche 1 (`public.affiliate_products`)** : recherche plein texte français et EAN via `search_affiliate_products` (flux Awin / Amazon).
   - **Couche 2 (Serper Google Shopping FR)** : recherche en direct (`gl: fr`, `hl: fr`), résolution des redirections marchandes et contrôle strict sur ~45 enseignes françaises autorisées (exclusion des sites étrangers, comparateurs, blogs, occasions et ruptures de stock).
   - **Couche 3 (Amazon PA-API 5.0)** : interrogation signée AWSv4 sur `webservices.amazon.fr` dès configuration des clés API.
3. **Sélection ancrée (Gemini)** : sélectionne 5 à 6 candidats réels par `candidateId` sans jamais inventer ni prix, ni photo, ni URL (avec filet de secours n8n `hNLKAupkDskWabVP` si besoin).

---

## Démarrage local

1. Copier `.env.example` vers `.env.local` et renseigner les clés requises (Supabase, Stripe, Gemini, Serper, secrets admin/webhook).
2. Installer les dépendances et lancer le serveur de développement :

```bash
npm install
npm run dev
```

### Vérifications avant déploiement

```bash
npx tsc --noEmit --incremental false
npm run lint
npm run build
```

---

## Structure du dépôt

- `app/` : Pages App Router (`/`, `/dashboard`, `/dashboard/nouvelle-liste`, `/liste/[id]`, `/admin`) et API routes (`/api/mock-n8n`, `/api/agent-purchase`, `/api/extract-gift-url`, `/api/out`, `/api/participations`, `/api/stripe/*`, etc.).
- `components/` : Composants UI Parent, Invité, Admin et thème éditorial.
- `lib/` : Logique métier, sourcing hybride (`product-sourcing.ts`), comparateur (`price-comparator.ts`), affiliation (`affiliate.ts`), sécurité SSRF/anti-OOS/rate-limit (`security.ts`), clients Supabase/Stripe.
- `supabase/` : Migrations actives V2, sécurité (`security_p0` à `security_p4`), table `affiliate_products`, templates e-mails, et `supabase/archive/` (historique V1 & UAT).
- `n8n/` : Documentation des workflows live hébergés sur n8n (`n8n/README.md`).
- `docs/archive/` : Ancien PRD V2 archivé pour historique.
- `scripts/` : Utilitaires de maintenance catalogue (`hydrate-catalog-images.ts`).
