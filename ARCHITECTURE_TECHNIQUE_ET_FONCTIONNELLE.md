# Architecture Technique & Fonctionnelle Exhaustive — CadeauBot

> **Document de référence pré-Go-Live & analyse d'impact pour pivot légal**
> **Date de génération :** 20 novembre 2026
> **État du dépôt :** MVP complet (Lots 1 à 5B implémentés et vérifiés) — Projet Supabase `zfeejyzdwfvrhpkblpza`

---

## Table des matières

1. [Synthèse & Cartographie Générale de la Stack](#1-synthèse--cartographie-générale-de-la-stack)
2. [Architecture Applicative Next.js (`app/`, `components/`, `lib/`)](#2-architecture-applicative-nextjs-app-components-lib)
3. [Modèle de Données, Fonctions SQL & Sécurité Supabase](#3-modèle-de-données-fonctions-sql--sécurité-supabase)
4. [Outils Externes, Workflows n8n, IA & Sécurité Transversale](#4-outils-externes-workflows-n8n-ia--sécurité-transversale)
5. [Flux Métier & Financiers Détaillés](#5-flux-métier--financiers-détaillés)
6. [Analyse d'Impact pour un Pivot Légal](#6-analyse-dimpact-pour-un-pivot-légal)

---

## 1. Synthèse & Cartographie Générale de la Stack

### 1.1 Positionnement technique actuel

**CadeauBot** est une application web monolithique **Next.js 16** (App Router) adossée à :
- **Supabase** pour l'authentification Parent, la base PostgreSQL, les politiques RLS et les écritures comptables atomiques par RPC (`SECURITY DEFINER`),
- **Stripe** pour l'encaissement centralisé par Checkout Session (modèle mono-marchand sans Stripe Connect), la capture de règlement (`BalanceTransaction`), les remboursements et les litiges,
- **n8n** (`https://n8n.srv1311088.hstgr.cloud`) comme orchestrateur d'agents IA Gemini et de passerelle Gmail,
- **APIs auxiliaires** (Google Gemini direct, Serper, Brave Search Images, Microlink, Resend) en renfort ou repli.

| Couche | Technologie / Version exacte | Rôle |
|---|---|---|
| Framework Web | `next` `16.4.6` (App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`) | Pages SSR/PPR, Route Handlers REST, OG images `next/og` |
| UI & Langage | `react` `19.3.0`, `typescript` `^5`, `tailwindcss` `4.3.3`, `lucide-react` `1.75.0`, `clsx`, `tailwind-merge` | Interfaces Parent, Invité, Admin, Pages légales |
| Backend Data & Auth | `@supabase/supabase-js` `^2.119.0` (PostgreSQL + Auth Email / Google OAuth) | Données métier, Grand Livre, Audit notifications, Auth JWT |
| Paiements | `stripe` `^23.2.0` + Stripe CLI / Webhooks signés | Paiement CB / Apple Pay / Google Pay, réconciliation bancaire |
| Orchestration IA & Mail | n8n Cloud/Self-hosted (`hNLKAupkDskWabVP`, `n0sQPUWLy7TLaotv`) + Agents `google/gemini-3.5-flash-lite` | Curation jouets, veille prix multi-marchands, envoi Gmail OAuth2 |

### 1.2 Architecture globale du système

```mermaid
flowchart LR
  subgraph Acteurs["Acteurs & Navigateurs"]
    Invite["Invité (sans compte)"]
    Parent["Parent (Supabase Auth JWT)"]
    Admin["Opérateur Admin (JWT + ADMIN_EMAILS + PASSCODE)"]
  end

  subgraph NextApp["Application Next.js 16 (Vercel / Node.js)"]
    Pages["Pages SSR/PPR & UI Clients"]
    ApiPublic["API Publiques (/api/mock-n8n, /api/extract-gift-url, /api/stripe/checkout, /api/og/liste/...)"]
    ApiParent["API Parent (/api/parent/*, /api/agent-purchase)"]
    ApiAdmin["API Admin (/api/admin/*)"]
    WebhookStripe["Webhook /api/webhooks/stripe (after() Next 16)"]
  end

  subgraph SupabaseCloud["Supabase (zfeejyzdwfvrhpkblpza)"]
    SupaAuth["Supabase Auth (Email + Google OAuth + PKCE Reset)"]
    SupaDB["PostgreSQL (11 tables, 4 vues, 16 fonctions/RPC, RLS)"]
  end

  subgraph StripeCloud["Stripe"]
    StripeCheckout["Stripe Checkout Sessions & PaymentIntents"]
    StripeEvents["Webhooks (checkout, charge, refund, dispute)"]
  end

  subgraph N8nCloud["n8n (n8n.srv1311088.hstgr.cloud)"]
    WfAgents["Workflow Ponts Webhooks (hNLKAupkDskWabVP)"]
    AgentShopper["Agent Personal Shopper (HPNLih7choUtIPnh)"]
    AgentBuyer["Agent Acheteur & Veille Prix (6mkGyPF254pERQzq + Cron 06h)"]
    WfMail["Workflow Notifications Email (n0sQPUWLy7TLaotv -> Gmail OAuth2)"]
  end

  subgraph AuxAPIs["APIs Auxiliaires & Repli"]
    GeminiAPI["Google Gemini API directe (gemini-2.5-flash)"]
    ImageAPIs["Microlink / Serper Google Images / Brave Images"]
    ResendAPI["Resend API (prioritaire si clé active)"]
  end

  Invite --> Pages
  Parent --> Pages
  Admin --> Pages

  Pages --> ApiPublic
  Pages --> ApiParent
  Pages --> ApiAdmin
  Pages <--> SupaAuth
  Pages <-->|"Anon / Owner RLS"| SupaDB

  ApiPublic --> StripeCheckout
  ApiParent --> StripeCheckout
  StripeCheckout -->|"Redirect + Events"| StripeEvents
  StripeEvents -->|"Signature stripe-signature"| WebhookStripe

  ApiPublic <-->|"x-cadeaubot-secret"| WfAgents
  ApiParent <-->|"x-cadeaubot-secret"| WfAgents
  WebhookStripe -->|"after() 100%"| WfAgents
  WfAgents --> AgentShopper
  WfAgents --> AgentBuyer
  AgentShopper -->|"Read curated_catalog"| SupaDB
  AgentBuyer -->|"Cron 06h: Read gifts / Insert agent_logs"| SupaDB

  ApiPublic --> GeminiAPI
  ApiPublic --> ImageAPIs
  AgentShopper --> ImageAPIs
  AgentBuyer --> ImageAPIs

  WebhookStripe --> ResendAPI
  WebhookStripe -->|"x-cadeaubot-secret"| WfMail
  ApiParent --> WfMail
  ApiAdmin --> WfMail

  WebhookStripe -->|"service_role RPC"| SupaDB
  ApiParent -->|"service_role RPC"| SupaDB
  ApiAdmin -->|"service_role RPC & Vues"| SupaDB
```

### 1.3 Inventaire exhaustif des variables d'environnement

| Variable | Catégorie | Présence `.env.example` | Présence `.env.local` | Usage exact |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase | Oui | Oui | URL du projet Supabase (client + admin) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase | Oui | Oui | Clé publique soumise aux politiques RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase (Critique) | Oui | Oui | Bypass RLS serveur (webhooks, RPCs admin/parent, `auth.admin`) |
| `STRIPE_SECRET_KEY` | Stripe (Critique) | Oui | Oui | Création Checkout Sessions, lecture Charges/BalanceTransactions/Refunds |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe | Oui | Non utilisée côté JS | Déclarée dans `.env.example` (Checkout hébergé Stripe utilisé actuellement) |
| `STRIPE_WEBHOOK_SECRET` | Stripe (Critique) | Oui | Oui | Vérification cryptographique `stripe.webhooks.constructEvent` |
| `N8N_CURATION_WEBHOOK_URL` | n8n / IA | Oui | Oui | Appel Agent 1 (`POST .../webhook/cadeaubot-curation`) |
| `N8N_PURCHASE_AGENT_WEBHOOK_URL` | n8n / IA | Oui | Oui | Appel Agent 2 (`POST .../webhook/cadeaubot-goal-reached`) |
| `N8N_NOTIFICATIONS_WEBHOOK_URL` | n8n / E-mail | Non (ajoutée) | Oui | Appel passerelle Gmail (`POST .../webhook/cadeaubot-notifications`) |
| `N8N_WEBHOOK_SECRET` | n8n (Critique) | Oui | Oui | En-tête `x-cadeaubot-secret` vérifié par les webhooks n8n |
| `GEMINI_API_KEY` | IA Repli | Oui | Non | Niveau 2 de curation directe si n8n indisponible |
| `GEMINI_MODEL` | IA Repli | Oui | Non | Modèle direct (défaut `gemini-2.5-flash`) |
| `SERPER_API_KEY` | Images | Oui | Non | Recherche photo produit Google Images dans `searchProductImageByTitle` |
| `BRAVE_API_KEY` | Images | Oui | Non | Recherche photo produit Brave Images en secours de Serper |
| `RESEND_API_KEY` | E-mail Prod | Non (codé) | Non | Fournisseur e-mail prioritaire dans `lib/notifications.ts` si configuré |
| `RESEND_FROM_EMAIL` | E-mail Prod | Non (codé) | Non | Expéditeur Resend (défaut `CadeauBot <notifications@cadeaubot.fr>`) |
| `ADMIN_EMAILS` | Back-office Admin | Oui | Oui | Liste d'e-mails autorisés sur `/admin` et `/api/admin/*` |
| `ADMIN_PASSCODE` | Back-office Admin | Commenté | Non | Second facteur optionnel (`x-admin-passcode`, `timingSafeEqual`) |
| `ADMIN_NOTIFICATION_EMAILS` | Back-office Admin | Non (codé) | Non | Surcharge optionnelle des destinataires d'alertes admin (sinon `ADMIN_EMAILS`) |
| `NEXT_PUBLIC_APP_URL` | Public / SEO / Retours | Oui | Oui | Origine des redirections Stripe Checkout, liens e-mails et `metadataBase` OG |
| `NEXT_PUBLIC_LEGAL_*` (`ENTITY_NAME`, `FORM`, `SIRET`, `ADDRESS`, `DIRECTOR`, `CONTACT_EMAIL`) | Légal (`lib/legal-config.ts`) | Non | Non | Alimente `/cgv`, `/confidentialite`, `/mentions-legales` |
| `ENABLE_SIMULATED_CONTRIBUTIONS` | Dev uniquement | Non (codé) | Non | Réactive l'ancienne route `/api/contribute` si `"true"` hors prod et sans Stripe |

---

## 2. Architecture Applicative Next.js (`app/`, `components/`, `lib/`)

### 2.1 Pages & Routes Interface Utilisateur

| Route | Fichier | Rendu | Accès / Rôle | Fonctionnalités principales |
|---|---|---|---|---|
| `/` | [app/page.tsx](app/page.tsx) | Statique | Public | Vitrine éditoriale, démonstrateur interactif `GiftPotPreview`, accès composition de liste et `/liste/demo` |
| `/login` | [app/login/page.tsx](app/login/page.tsx) | Statique (Client) | Public / Parent | Onglets *Se connecter*, *Créer un compte* (min. 8 car. + CGV), *Mot de passe oublié*, Google OAuth, gestion `?next=`, `?deleted=1`, `?reset=1` |
| `/auth/reset-password` | [app/auth/reset-password/page.tsx](app/auth/reset-password/page.tsx) | Statique (Client) | Parent (lien mail) | Échange `?code=` PKCE ou écoute `PASSWORD_RECOVERY`, saisie nouveau mot de passe |
| `/dashboard` | [app/dashboard/page.tsx](app/dashboard/page.tsx) | Statique (Client protégé) | Parent connecté | Redirection `/login?next=...` si anonyme ; KPI globaux, sync brouillons locaux, listes `ParentListCard`, retour Stripe, deep-links `?list=&gift=` |
| `/dashboard/nouvelle-liste` | [app/dashboard/nouvelle-liste/page.tsx](app/dashboard/nouvelle-liste/page.tsx) | Statique (Client) | Public (« Try-before-signup ») / Parent | Atelier 3 étapes : profil enfant, génération IA `/api/mock-n8n`, ajout lien URL `/api/extract-gift-url`, modale création compte/connexion + adresse + publication Supabase |
| `/dashboard/compte` | [app/dashboard/compte/page.tsx](app/dashboard/compte/page.tsx) | Statique (Client protégé) | Parent connecté | Coordonnées & adresse de livraison, changement email/mot de passe, lien `/admin` si admin, **suppression RGPD** (`POST /api/parent/delete-account`) |
| `/liste/[id]` | [app/liste/[id]/page.tsx](app/liste/%5Bid%5D/page.tsx) | Statique (`demo`) / PPR dynamique (Supabase) | Invité (ou aperçu Parent propriétaire) | Chargement anonyme anonymisant les contributions (`redactGuestList`), `generateMetadata` + `noindex` sur vraies listes, `notFound()` sur slug inconnu |
| `/admin` | [app/admin/page.tsx](app/admin/page.tsx) | Statique (`noindex`) | Admin (`ADMIN_EMAILS` + `ADMIN_PASSCODE`) | File « À commander », enregistrement achat marchand réel, comptabilité & réconciliation Stripe EUR/CHF, exports CSV, centre de notifications e-mail |
| `/cgv`, `/confidentialite`, `/mentions-legales` | [app/cgv/page.tsx](app/cgv/page.tsx), [app/confidentialite/page.tsx](app/confidentialite/page.tsx), [app/mentions-legales/page.tsx](app/mentions-legales/page.tsx) | Statique | Public & Invité | Mandat conciergerie DSP2, tarifs, EU AI Act, RGPD, mentions éditeur via `lib/legal-config.ts` |
| `/opengraph-image` | [app/opengraph-image.tsx](app/opengraph-image.tsx) | Statique (`image/png`) | Public | Carte OG `1200×630` générée par `next/og` (`ImageResponse`) |
| 404 / Erreur | [app/not-found.tsx](app/not-found.tsx), [app/error.tsx](app/error.tsx) | Statique / Client | Public | Écran 404 propre pour liens de cagnotte invalides + Error Boundary Next.js 16 (`retry()`) |

### 2.2 Composants Client & Serveur (`components/`)

- **[components/Navbar.tsx](components/Navbar.tsx)** : barre de navigation contextuelle sensible à `pathname` et à la session Supabase Auth :
  - Sur `/liste/[slug-reel]` sans session : barre épurée Invité (logo centré + cadenas *Paiement sécurisé*, zéro lien Parent ou Démo).
  - Connecté : `Accueil`, `Dashboard Parent`, `Mon compte`, `Composer une liste`.
  - Visiteur non connecté hors liste réelle : `Accueil`, `Voir un exemple`, `Connexion`, `Composer une liste`.
- **[components/SiteFooter.tsx](components/SiteFooter.tsx)** : pied de page contextuel (variante Invité épurée avec liens légaux uniquement vs variante complète Parent/Vitrine).
- **[components/GuestListClient.tsx](components/GuestListClient.tsx)** : interface Invité complète :
  - Carrousel + grille filtrable (`statut`, `budget`, `catégorie`), jauge animée au retour Stripe (`?checkout=success&gift=...&amount=...`), presets `20/30/40/50 €` + puce *« Je l'offre »*, calcul en direct des frais `5 % + 0,50 €` (max `9 €`).
  - Sur cadeau à 100 %, affiche par défaut un écran orientant vers le prochain cadeau ouvert (avec bascule volontaire *« Contribuer quand même »* pour report automatique).
  - Si Parent propriétaire connecté : vérification client RLS et bandeau *« Aperçu Vue Invité • Retour au Dashboard Parent »*.
- **[components/ParentListCard.tsx](components/ParentListCard.tsx)** : carte complète de gestion d'une liste côté Parent (KPI, ajout cadeaux IA ou URL, filtre `À financer` / `Financés` / `Achetés Bot`, états occupés isolés par clé `busyIds`, bandeau bonus d'économies, modale Stripe liste complète, deep-link `#list-<id>` / `#gift-<id>`, ouverture de `GiftDetailDrawer`).
- **[components/GiftDetailDrawer.tsx](components/GiftDetailDrawer.tsx)** : panneau latéral focalisé par cadeau couvrant 5 états :
  1. Cadeau partiel : compléter via Stripe, réaffecter vers un autre cadeau ouvert, ou convertir en bon d'achat/carte-cadeau manuelle (`Autre enseigne` possible).
  2. Cadeau commandé (`ordered`) : référence, coût réel, lien suivi colis.
  3. Cadeau validé parent (`parent_approved`) : en attente de traitement conciergerie `/admin`.
  4. Comparatif prêt (`proposal_ready`) : choix du marchand parmi les offres comparées, gestion du **surcoût** si le marchand choisi dépasse le montant collecté (`scope: "offer_surcharge"`), **ou** conversion en carte-cadeau/bon d'achat même à 100 %.
  5. Financé à 100 % sans comparatif : lancement comparatif IA ou conversion carte-cadeau directe.
  + Liste des participations reçues (prénoms + messages privés) et *Journal IA (EU AI Act)* du cadeau.
- **[components/GiftAgentStepper.tsx](components/GiftAgentStepper.tsx)** : rail 4 étapes (`Cagnotte` → `Comparatif` → `Validation` → `Commande`) + bouton ouvrant `GiftDetailDrawer`.
- **[components/AdminBackofficeClient.tsx](components/AdminBackofficeClient.tsx)** : interface Back-office `/admin` avec authentification JWT + saisie optionnelle `ADMIN_PASSCODE`, filtres globaux par client/liste/recherche, KPI financiers, 3 onglets (*File « À commander »* avec copie d'adresse 1-clic et formulaire `mark-ordered`, *Comptabilité & Réconciliation Stripe* + CSV, *Notifications email* avec filtres, compteur non lues, bannière d'échec, acquittement et relance).
- **Autres composants UI :** `GiftCard.tsx`, `GiftPotPreview.tsx`, `SafeGiftImage.tsx` (repli automatique si URL externe cassée), `LegalPageShell.tsx`, `TrustBadges.tsx`.

### 2.3 Modules métier (`lib/`)

| Fichier | Responsabilité |
|---|---|
| [lib/supabase.ts](lib/supabase.ts) | Client browser Supabase, persistance `savePublishedList` (Supabase ou fallback `localStorage` Try-before-signup), CRUD listes/cadeaux, appels API authentifiés `postAuthenticatedParentApi`, reset mot de passe, suppression de compte, lecture publique anonymisée `fetchPublicGiftListBySlug` + `LEGACY_SLUG_ALIASES` |
| [lib/stripe.ts](lib/stripe.ts) | Singletons `getStripeClient()` et `getSupabaseAdminClient()` (`service_role`), `resolvePublicOrigin()` |
| [lib/pricing.ts](lib/pricing.ts) | Formules financières : frais conciergerie `5 % + 50 cts` plafonnés à `900 cts` (`9,00 €`), estimation livraison (`+4,90 €` sous `60,00 €`) |
| [lib/concierge.ts](lib/concierge.ts) | Types `PurchaseProposal` / `ConciergeOrderSummary`, liste des enseignes cartes-cadeaux (`DIGITAL_GIFT_CARD_BRANDS`, `CUSTOM_GIFT_CARD_BRAND_OPTION`, `resolveGiftCardBrand`), verrouillage suppression `isGiftDeletionLocked`, normalisation sûre `buildStructuredProposal` (interdit de recopier `defaultUrl` sur un marchand concurrent) |
| [lib/notifications.ts](lib/notifications.ts) | Envoi e-mails (`Resend` prioritaire puis `n8n Gmail`), audit `notification_events` avec idempotence, résolution email prioritaire via `auth.admin.getUserById`, `notifyParentProposalReady`, `notifyAdminsOrderApproved`, `notifyParentOrderPlaced`, `retryNotificationEvent` |
| [lib/security.ts](lib/security.ts) | Anti-SSRF (`isPrivateOrBlockedHostname`, `parseSafePublicUrl`, `isSafeHttpsProductUrl`, `safeFetchPublicHtml`), rate-limit mémoire borné (`checkRateLimit`), assainissement prompts (`sanitizePromptText`), validation UUID |
| [lib/auth-helpers.ts](lib/auth-helpers.ts) | `DEMO_LIST_SLUGS`, `isRealGuestListPathname`, `sanitizeNextPath` (anti-open-redirect), `translateAuthError` |
| [lib/parent-api-auth.ts](lib/parent-api-auth.ts) | `requireAuthenticatedParent(request)` — validation JWT Supabase Bearer pour `/api/parent/*` |
| [lib/admin-auth.ts](lib/admin-auth.ts) | `requireAdminFromRequest(request)` — JWT + `ADMIN_EMAILS` + `x-admin-passcode` (`timingSafeEqual`) |
| [lib/extract-product-image.ts](lib/extract-product-image.ts) | Extraction photo produit HTTPS (HTML JSON-LD/OG -> Microlink -> Serper Google Images -> Brave Search Images) |
| [lib/legal-config.ts](lib/legal-config.ts) | Paramètres éditeur (`LEGAL_ENTITY`, `getPublicSiteUrl`) |
| [lib/mock-data.ts](lib/mock-data.ts) | Données éditoriales de démonstration (`leo-7ans`, `maya-4-ans`), tags passions, règles fallback |
| [lib/utils.ts](lib/utils.ts) | `cn`, `formatEuro`, `slugifyFrench`, `readJsonUtf8`, `jsonUtf8` |

### 2.4 Catalogue exhaustif des 20 API Routes (`app/api/**`)

| Route API | Méthode | Auth | Rate-limit | Services externes | Tables / RPC Supabase | Rôle exact |
|---|---|---|---|---|---|---|
| `/api/stripe/checkout` | `POST` | Public | `20` / `5 min` / IP | Stripe `checkout.sessions.create` | Lecture `lists`, `gifts`, `profiles` | Crée la session Stripe Invité (`montant net` + frais conciergerie calculés serveur) |
| `/api/webhooks/stripe` | `POST` | Signature `stripe-signature` | — | Stripe SDK, n8n Agent 2, Resend / n8n Gmail | `record_stripe_contribution`, `attach_stripe_settlement_details`, `record_stripe_refund`, `record_stripe_dispute`, `gifts`, `concierge_orders`, `agent_logs`, `notification_events` | Engagement atomique des paiements/remboursements/litiges, réconciliation et déclenchement Agent 2 via `after()` |
| `/api/parent/checkout-completion` | `POST` | JWT Parent | `20` / `5 min` / IP | Stripe `checkout.sessions.create` | Lecture `lists`, `profiles`, `gifts` | Session Stripe authentifiée pour compléter un cadeau, toute la liste ou un surcoût marchand (`scope: offer_surcharge`) |
| `/api/parent/approve-purchase` | `POST` | JWT Parent | `20` / `5 min` / IP | Resend / n8n Gmail (`after()`) | `lists`, `gifts`, upsert `concierge_orders`, insert `agent_logs`, `notification_events` | Valide le marchand choisi quand le montant est couvert à 100 % (sinon renvoie `400 SURCHARGE_REQUIRED`) |
| `/api/parent/reallocate-funds` | `POST` | JWT Parent | `30` / `5 min` / IP | — | RPC `reallocate_gift_funds_atomic` | Transfère le solde d'un cadeau partiel vers un autre cadeau ouvert de la même liste |
| `/api/parent/convert-gift-card` | `POST` | JWT Parent | `20` / `5 min` / IP | Resend / n8n Gmail (`after()`) | RPC `convert_gift_to_digital_gift_card` + `notification_events` | Convertit le solde collecté (partiel ou 100 %) en demande manuelle de carte-cadeau/bon d'achat |
| `/api/parent/use-bonus-savings` | `POST` | JWT Parent | `20` / `5 min` / IP | Resend / n8n Gmail (`after()`) | RPC `allocate_list_bonus_to_gift` ou `convert_list_bonus_to_gift_card` | Alloue `bonus_savings_cents` sur un cadeau ouvert ou crée une demande de carte-cadeau |
| `/api/parent/delete-account` | `POST` | JWT Parent | `5` / `15 min` / IP | — | Vérif `lists`/`gifts`/`concierge_orders`, anonymisation `notification_events`, `auth.admin.deleteUser` | Suppression RGPD avec blocage `409` si fonds non finalisés/bonus/commandes en cours |
| `/api/agent-purchase` | `POST` | JWT Parent (si Supabase actif) | `10` / `5 min` / IP | n8n Agent 2, Resend / n8n Gmail | `lists`, `gifts`, `concierge_orders` (`proposal_ready`), `agent_logs`, `notification_events` | Déclenche ou actualise manuellement la comparaison multi-marchands (idempotence unifiée `parent_proposal_ready:<giftId>`) |
| `/api/mock-n8n` | `POST` | Public | `12` / `5 min` / IP | n8n Agent 1, Google Gemini API, Microlink, Serper, Brave | Lecture `curated_catalog` | Curation IA à 3 niveaux (n8n -> Gemini direct -> Scoring catalogue Supabase + règles mots-clés) + enrichissement photos |
| `/api/extract-gift-url` | `POST` | Public | `25` / `5 min` / IP | Fetch HTML anti-SSRF, Microlink | — | Extrait titre, marchand, prix et photo depuis une URL e-commerce saisie par le parent |
| `/api/admin/me` | `GET` | JWT (sans passcode) | — | — | — | Retourne `{ isAdmin, email, passcodeRequired }` sans exposer `/admin` |
| `/api/admin/overview` | `GET` | JWT + `ADMIN_EMAILS` + Passcode | — | — | `v_admin_concierge_queue`, `v_accounting_global_summary`, `v_accounting_reconciliation`, `v_accounting_ledger`, `gifts`, `notification_events` | Charge l'ensemble des tableaux du back-office `/admin` |
| `/api/admin/orders/mark-ordered` | `POST` | JWT + `ADMIN_EMAILS` + Passcode | — | Resend / n8n Gmail (`after()`) | RPC `record_merchant_purchase`, `v_admin_concierge_queue`, `notification_events` | Enregistre l'achat marchand réel, débite `gift_funds`, crédite les économies sur `bonus_savings_cents`, notifie le parent |
| `/api/admin/export-csv` | `GET` | JWT + `ADMIN_EMAILS` + Passcode | — | — | `v_accounting_reconciliation` ou `v_accounting_ledger` | Export CSV UTF-8 BOM séparateur `;` (anti-injection formule tableur) |
| `/api/admin/notifications/acknowledge` | `POST` | JWT + `ADMIN_EMAILS` + Passcode | — | — | Update `notification_events.acknowledged_at` | Marque une ou toutes les notifications comme lues |
| `/api/admin/notifications/retry` | `POST` | JWT + `ADMIN_EMAILS` + Passcode | — | Resend / n8n Gmail | `notification_events` | Relance l'envoi d'une notification `failed` ou `skipped` |
| `/api/og/liste/[slug]` | `GET` | Public | — | — | Lecture `lists`, `gifts` (si liste réelle) | Génère une image PNG OpenGraph `1200×630` pour aperçu WhatsApp/SMS |
| `/api/supabase-status` | `GET` | Public | — | — | Lecture `curated_catalog` (5 lignes) | Diagnostic de connectivité Supabase |
| `/api/contribute` | `POST` | Désactivée (`410`) | — | — | `submit_guest_contribution` (si activé en dev) | Route héritée désactivée (`410 Gone`) tant que Stripe Checkout est en place |

---

## 3. Modèle de Données, Fonctions SQL & Sécurité Supabase

### 3.1 Diagramme Entité-Relation (`public` + `auth.users`)

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "id ON DELETE CASCADE"
  PROFILES ||--o{ CHILDREN : "parent_id CASCADE"
  PROFILES ||--o{ LISTS : "parent_id CASCADE"
  CHILDREN ||--o{ LISTS : "child_id"
  LISTS ||--o{ GIFTS : "list_id CASCADE"
  LISTS ||--o{ CONTRIBUTIONS : "list_id CASCADE"
  LISTS ||--o{ AGENT_LOGS : "list_id CASCADE"
  LISTS ||--o{ CONCIERGE_ORDERS : "list_id CASCADE"
  LISTS ||--o{ GIFT_FUND_TRANSFERS : "list_id CASCADE"
  GIFTS ||--o| CONCIERGE_ORDERS : "gift_id unique CASCADE"
  GIFTS ||--o{ CONTRIBUTIONS : "gift_id SET NULL"
  GIFTS ||--o{ AGENT_LOGS : "gift_id SET NULL"
  GIFTS ||--o{ GIFT_FUND_TRANSFERS : "source_gift_id / target_gift_id SET NULL"
  LISTS ||--o{ NOTIFICATION_EVENTS : "list_id SET NULL"
  GIFTS ||--o{ NOTIFICATION_EVENTS : "gift_id SET NULL"
  PROFILES ||--o{ LEDGER_ENTRIES : "parent_id SET NULL"
  LISTS ||--o{ LEDGER_ENTRIES : "list_id SET NULL"
  GIFTS ||--o{ LEDGER_ENTRIES : "gift_id SET NULL"
  CONTRIBUTIONS ||--o{ LEDGER_ENTRIES : "contribution_id SET NULL"

  PROFILES {
    uuid id PK
    text email
    text full_name
    text phone
    text shipping_street
    text shipping_postal_code
    text shipping_city
    text shipping_country
  }
  LISTS {
    uuid id PK
    text slug UK
    uuid parent_id FK
    text title
    text occasion
    date event_date
    text status
    jsonb shipping_address_json
    int4 bonus_savings_cents
  }
  GIFTS {
    uuid id PK
    uuid list_id FK
    int4 price_cents
    int4 funded_cents
    int4 shipping_included_cents
    text merchant
    text external_url
    text status
  }
  CONTRIBUTIONS {
    uuid id PK
    uuid list_id FK
    uuid gift_id FK
    text guest_name
    text guest_message
    int4 amount_cents
    int4 tip_cents
    int4 stripe_fee_cents
    int4 net_cents
    int4 refunded_cents
    text settlement_currency
    numeric settlement_exchange_rate
    text payment_status
    text dispute_status
  }
  CONCIERGE_ORDERS {
    uuid id PK
    uuid gift_id UK
    text workflow_status
    jsonb proposal_json
    text approved_merchant
    int4 approved_price_cents
    text order_merchant
    int4 order_actual_cost_cents
    text order_reference
    int4 savings_transferred_cents
  }
  LEDGER_ENTRIES {
    uuid id PK
    text idempotency_key UK
    text entry_type
    text account_bucket
    int4 amount_cents
    text currency
    uuid parent_id FK
    uuid list_id FK
  }
  NOTIFICATION_EVENTS {
    uuid id PK
    text idempotency_key UK
    text event_type
    text recipient_role
    text recipient_email
    text status
    timestamptz acknowledged_at
  }
```

### 3.2 Dictionnaire des 11 tables et 4 vues SQL

#### Tables de base (`public`)
1. **`profiles`** : identité parent (`id`, `email`, `full_name`, `phone`, `shipping_street`, `shipping_postal_code`, `shipping_city`, `shipping_country`, `created_at`, `updated_at`). Alimentée à la création d'utilisateur par le trigger `handle_new_user`.
2. **`children`** : profils enfants (`id`, `parent_id`, `first_name`, `age`, `gender`, `passions text[]`, `personality_notes`, `created_at`).
3. **`curated_catalog`** : catalogue éditorial de référence (`id`, `slug`, `title`, `category`, `passions`, `min_age`, `max_age`, `price_cents`, `original_price_cents`, `merchant`, `affiliate_url`, `image_url`, `why_ideal_template`, `is_active`, `updated_at`). Lecture publique pour articles actifs (`is_active = true`).
4. **`lists`** : cagnottes publiées (`id`, `slug` normalisé par trigger, `parent_id`, `child_id`, `title`, `occasion`, `event_date`, `status` [`active`, etc.], `shipping_address_json`, `bonus_savings_cents`, `created_at`, `updated_at`).
5. **`gifts`** : cadeaux rattachés à une liste (`id`, `list_id`, `position`, `source` [`ai_curated` | `parent_url`], `title`, `category`, `price_cents`, `funded_cents`, `shipping_included_cents`, `merchant`, `external_url`, `image_url`, `why_ideal`, `status` [`funding`, `funded`, `agent_checking`, `purchased`], `created_at`, `updated_at`).
6. **`contributions`** : paiements Stripe invités et compléments parent (`id`, `list_id`, `gift_id`, `parent_id`, `guest_name`, `guest_message`, `amount_cents`, `tip_cents` [frais conciergerie], `currency`, `stripe_session_id`, `stripe_payment_intent_id`, `stripe_charge_id`, `stripe_balance_transaction_id`, `stripe_fee_cents`, `net_cents`, `refunded_cents`, `dispute_status`, `stripe_dispute_id`, `payment_status`, `settlement_currency`, `settlement_gross_cents`, `settlement_exchange_rate`, `paid_at`, `refunded_at`, `created_at`).
7. **`agent_logs`** : journal horodaté EU AI Act visible par cadeau et par liste (`id`, `list_id`, `gift_id`, `status`, `title`, `detail`, `badge`, `created_at`).
8. **`concierge_orders`** : machine à états humaine en 2 étapes + suivi opérateur (`id`, `gift_id` unique, `list_id`, `parent_id`, `workflow_status` [`proposal_ready` | `parent_approved` | `ordered` | `cancelled`], `proposal_json`, `approved_merchant`, `approved_price_cents`, `approved_url`, `approved_at`, `order_merchant`, `order_actual_cost_cents`, `order_reference`, `order_tracking_url`, `ordered_at`, `ordered_by_email`, `savings_transferred_cents`, `notes`, `created_at`, `updated_at`).
9. **`gift_fund_transfers`** : audit des mouvements sans virement (`id`, `list_id`, `parent_id`, `source_gift_id`, `target_gift_id`, `transfer_type`, `amount_cents`, `notes`, `created_at`).
10. **`ledger_entries`** : Grand Livre comptable **append-only** (`id`, `idempotency_key` unique, `entry_type` parmi `gift_contribution`, `list_overflow_bonus`, `platform_tip`, `stripe_fee`, `stripe_fee_refund`, `refund_gift_funds`, `refund_platform_tip`, `dispute_hold`, `dispute_fee`, `dispute_won_release`, `merchant_purchase`, `parent_payout`, `account_bucket` parmi `gift_funds`, `platform_revenue`, `payment_fees`, `disputes`, `amount_cents <> 0`, `currency`, FKs `parent_id`/`list_id`/`gift_id`/`contribution_id` en `ON DELETE SET NULL`, références Stripe `stripe_session_id`, `stripe_payment_intent_id`, `stripe_charge_id`, `stripe_balance_transaction_id`, `stripe_event_ref`, `description`, `metadata`, `created_at`).
11. **`notification_events`** : historique d'audit e-mail (`id`, `idempotency_key`, `event_type`, `recipient_role`, `recipient_email`, `subject`, `list_id`, `gift_id`, `provider`, `status`, `error_message`, `metadata`, `created_at`, `acknowledged_at`, `body_html`, `body_text`).

#### Vues SQL (`with (security_invoker = true)`, restreintes à `service_role`)
- **`v_accounting_ledger`** : vue enrichie des écritures de `ledger_entries` avec `amount_euros`, email/nom parent, slug/titre liste, titre cadeau et prénom invité.
- **`v_accounting_reconciliation`** : agrégation par liste comparant d'une part le Grand Livre EUR (`gift_funds_in_cents`, `gift_purchases_cents`, `gift_funds_refunded_cents`, `gift_funds_balance_cents`, `platform_revenue_net_cents`) aux contributions brut/remboursé (`eur_reconciliation_diff_cents`), et d'autre part le règlement réel Stripe dans la devise de règlement (`settlement_currency` EUR/CHF, `settlement_gross_cents`, `stripe_fees_net_cents`, `stripe_net_settled_cents`, `settlement_reconciliation_diff_cents`, `reconciliation_diff_cents`).
- **`v_accounting_global_summary`** : totaux agrégés sur toutes les listes actives financièrement (affichés dans les KPI `/admin`).
- **`v_admin_concierge_queue`** : jointure `concierge_orders` + `gifts` + `lists` + `profiles` donnant à `/admin` toutes les informations de commande et d'adresse de livraison.

### 3.3 Fonctions, RPC PL/pgSQL & Triggers

| Objet | Mode | Appelant autorisé | Rôle |
|---|---|---|---|
| `allocate_contribution_with_overflow` | `SECURITY DEFINER` | `service_role` | Répartit un paiement en cascade (Waterfall) sur le cadeau cible puis les suivants non financés, puis verse le reliquat dans `lists.bonus_savings_cents` |
| `record_stripe_contribution` | `SECURITY DEFINER` | `service_role` | Enregistre de façon idempotente la `contribution`, déclenche le Waterfall et écrit `gift_contribution`, `list_overflow_bonus`, `platform_tip` dans `ledger_entries` |
| `attach_stripe_settlement_details` | `SECURITY DEFINER` | `service_role` | Attache `pi_`, `ch_`, `txn_`, frais Stripe réels (`stripe_fee`), net règlement et taux de conversion EUR/CHF |
| `record_merchant_purchase` | `SECURITY DEFINER` | `service_role` | Marque la commande `ordered` et le cadeau `purchased`, écrit `merchant_purchase` (négatif en `gift_funds`) et crédite `bonus_savings_cents` de l'économie réalisée |
| `record_stripe_refund` | `SECURITY DEFINER` | `service_role` | Traite `charge.refunded` : écrit `refund_gift_funds`, `refund_platform_tip`, `stripe_fee_refund` et ajuste la contribution/statut |
| `record_stripe_dispute` | `SECURITY DEFINER` | `service_role` | Traite `charge.dispute.created/closed` (`dispute_hold`, `dispute_fee`, `dispute_won_release`) |
| `reallocate_gift_funds_atomic` | `SECURITY DEFINER` | `service_role` (via API) | Vérifie la propriété parent, transfère atomiquement `funded_cents` d'un cadeau partiel vers un autre cadeau et trace dans `gift_fund_transfers` |
| `convert_gift_to_digital_gift_card` | `SECURITY DEFINER` | `service_role` (via API) | Transforme le solde d'un cadeau (partiel ou 100 %) en bon d'achat conciergerie (`workflow_status = 'parent_approved'`) et trace dans `gift_fund_transfers` |
| `allocate_list_bonus_to_gift` | `SECURITY DEFINER` | `service_role` (via API) | Transfère tout ou partie de `lists.bonus_savings_cents` vers un cadeau ouvert |
| `convert_list_bonus_to_gift_card` | `SECURITY DEFINER` | `service_role` (via API) | Crée un item carte-cadeau financé à 100 % à partir de `lists.bonus_savings_cents` |
| `complete_list_funding_by_parent` | `SECURITY DEFINER` | `service_role` (révoquée aux clients) | Ancienne RPC de complétion sans CB, verrouillée après passage sur `/api/parent/checkout-completion` (Lot 1) |
| `submit_guest_contribution` | `SECURITY DEFINER` | `service_role` | Ancienne RPC de simulation sans Stripe (uniquement dev si activée) |
| `handle_new_user` + trigger `on_auth_user_created` | `SECURITY DEFINER` | Trigger `auth.users` | Crée automatiquement la ligne `public.profiles` à l'inscription |
| `slugify_fr` & `normalize_list_slug` + triggers `trg_lists_normalize_slug` | `SECURITY INVOKER` | Triggers `lists` | Normalise les slugs URL (accents français) sur `INSERT`/`UPDATE` |
| `prevent_ledger_mutation` + triggers `trg_ledger_entries_immutable` | `SECURITY INVOKER` | Triggers `ledger_entries` | Bloque tout `DELETE` et toute modification des colonnes financières/Stripe ; autorise uniquement la mise à `NULL` des FKs (`parent_id`, `list_id`, `gift_id`, `contribution_id`) pour `ON DELETE SET NULL` RGPD |

### 3.4 Matrice RLS, privilèges par colonne & migrations

- **Anonymat strict Vue Invité (`anon`) :** sur `contributions`, `anon` n'a le droit de `SELECT` que sur 4 colonnes (`id`, `list_id`, `gift_id`, `payment_status`) pour afficher les compteurs sur `/liste/[id]` sans jamais pouvoir lire `guest_name`, `guest_message` ni `amount_cents`. Sur `lists`, les adresses (`shipping_address_json`) ne sont jamais requêtées ni exposées publiquement (`fetchPublicGiftListBySlug`).
- **Verrouillage financier Parent (`authenticated`) :** le parent connecté ne peut mettre à jour directement sur `gifts` que `position, title, category, merchant, external_url, image_url, why_ideal, updated_at` (jamais `funded_cents`, `status`, `price_cents`, `shipping_included_cents`), et sur `lists` uniquement `title, occasion, event_date, status, shipping_address_json, updated_at` (jamais `bonus_savings_cents`).
- **Tables fermées côté client (`anon`, `authenticated`) :** `ledger_entries`, `notification_events` et les 4 vues `v_*` ont `using (false)` / `revoke all` (exclusivement accessibles via API serveur `service_role`).
- **Historique complet des 12 migrations SQL (`supabase/`) :**
  `schema.sql`, `security_hardening_migration.sql`, `stripe_hardening_migration.sql`, `stripe_accounting_migration.sql`, `stripe_async_settlement_migration.sql`, `stripe_multicurrency_reconciliation_migration.sql`, `lots_1_2_3_concierge_backoffice_migration.sql`, `parent_stripe_completion_hardening.sql`, `refund_concierge_cleanup_migration.sql`, `lock_ordered_gift_deletion_migration.sql`, `lot_4_notifications_and_gift_cards_migration.sql`, `lot_4_polish_migration.sql`, `account_lifecycle_migration.sql` (+ `seed.sql`).

---

## 4. Outils Externes, Workflows n8n, IA & Sécurité Transversale

### 4.1 Workflows & Agents n8n (`https://n8n.srv1311088.hstgr.cloud`)

| Ressource n8n | ID | Déclencheur / Auth | Modèle & Outils | Contrat E/S |
|---|---|---|---|---|
| **Workflow 1 :** *CadeauBot — Ponts Webhooks Agents* | `hNLKAupkDskWabVP` (`active: true`) | `POST /webhook/cadeaubot-curation` & `POST /webhook/cadeaubot-goal-reached` • Header `x-cadeaubot-secret` (`httpHeaderAuth`) • Retry `3×` / `2s` | Route vers Agent 1 et Agent 2 | Retourne JSON structuré via `Respond to Webhook` |
| **Agent 1 :** *Personal Shopper* | `HPNLih7choUtIPnh` (`published: true`) | Webhook Curation (`N8N_CURATION_WEBHOOK_URL`) | Modèle `google/gemini-3.5-flash-lite` • Skills `curation-catalogue-hybride` & `recherche-jouet-sur-mesure` • Outils Supabase `curated_catalog` (`getAll`), Web search, `Rechercher Photo Produit`, HTTP Request (Microlink) | Entrée : profil enfant + `excludeTitles` entre `<untrusted_data>`. Sortie : 5 suggestions + `reasoningSummary` + `imageUrl` HTTPS |
| **Agent 2 :** *Acheteur & Veille Prix* | `6mkGyPF254pERQzq` (`published: true`) + Tâche cron `task_xC9kntALepH7PQEn` (`0 6 * * * Europe/Zurich`) | Webhook Achat (`N8N_PURCHASE_AGENT_WEBHOOK_URL`) & Cron quotidien 06h00 | Modèle `google/gemini-3.5-flash-lite` • Skill `verification-prix-multi-marchands` • Outils Web search, HTTP Request Microlink, Supabase `gifts`/`agent_logs` | **Mode 1 (webhook) :** strictement lecture seule (`loggedByN8n: false`), exige 2 recherches web min. et interdit de copier l'`externalUrl` sur un autre marchand (`comparedOffers`). **Mode 2 (cron 06h) :** analyse 5 derniers cadeaux `funding`, crée alertes baisse `>= 10 %` ou hausse `>= 15 %` / rupture |
| **Workflow 2 :** *CadeauBot — Notifications Email* | `n0sQPUWLy7TLaotv` (`active: true`) | `POST /webhook/cadeaubot-notifications` • Header `x-cadeaubot-secret` | Nœud Gmail (`gmailOAuth2`, retry `2×` / `1,5s`) | Reçoit `{ to, subject, html, text }` et expédie via le compte Gmail OAuth2 connecté |

### 4.2 Services externes complémentaires

1. **Stripe** : Checkout hébergé (`mode: "payment"`, `currency: "eur"`, `transfer_group: "list_<id>"`, métadonnées complètes), récupération synchrone/différée des `PaymentIntent`, `Charge` et `BalanceTransaction`, gestion des `Refund` et `Dispute`. *(Remarque : en sandbox test actuelle, le compte Stripe règle en CHF sur certains flux avec conversion EUR → CHF ; le passage en production prévoit un IBAN EUR pour éviter les ~2 % de frais de change).*
2. **Resend (`https://api.resend.com/emails`)** : prioritaire devant n8n/Gmail dans `lib/notifications.ts` dès qu'une `RESEND_API_KEY` valide est présente.
3. **Google Gemini API directe** (`generativelanguage.googleapis.com/v1beta/models/...:generateContent`) : niveau 2 de `/api/mock-n8n` avec `responseSchema` JSON structuré.
4. **Microlink (`api.microlink.io`), Serper (`google.serper.dev/images`), Brave Images (`api.search.brave.com`)** : enrichissement images produits et extraction métadonnées.

### 4.3 Contrôles de sécurité transversale

- **Anti-SSRF (`lib/security.ts`) :** refus de tout schéma hors `http:`/`https:`, blocage littéraux IPv6, notation décimale/hexadécimale/octale IPv4, plages privées/CGNAT/link-local (`10/8`, `127/8`, `169.254/16`, `172.16/12`, `192.168/16`, `100.64/10`), domaine `.local`/`.internal`, raccourcisseurs d'URLs (`bit.ly`, `tinyurl.com`, `t.co`, etc.), et contrôle manuel de chaque redirection HTTP 3xx (`safeFetchPublicHtml`).
- **Anti-prompt-injection :** nettoyage des entrées (`sanitizePromptText`, suppression chevrons `<` `>` et caractères de contrôle) + encapsulation `<untrusted_data>...</untrusted_data>` dans les prompts n8n.
- **Anti-CSV formula injection (`export-csv/route.ts`) :** préfixage par `'` des cellules débutant par `=`, `+`, `@`, `\t`, `\r` ou `-` non numérique.
- **Protection Admin (`lib/admin-auth.ts`) :** triple barrière JWT Supabase valide + whitelist `ADMIN_EMAILS` + `ADMIN_PASSCODE` comparé en temps constant (`timingSafeEqual` sur SHA-256).
- **Rate-limiting mémoire par IP (`checkRateLimit`) :** actif sur toutes les routes publiques et mutations sensibles parent (`5` à `30` req selon criticité).

---

## 5. Flux Métier & Financiers Détaillés

### Flux A — Authentification, Cycle de vie Compte & Cloisonnement des Vues
1. **Inscription / Connexion (`/login` ou modale `/dashboard/nouvelle-liste`) :** Supabase Auth (`signUp` avec confirmation mot de passe ≥ 8 car., `signInWithPassword`, Google OAuth). Le trigger PostgreSQL `handle_new_user` crée automatiquement la ligne dans `public.profiles`.
2. **Mot de passe oublié (`/login` → `/auth/reset-password`) :** `resetPasswordForEmail` envoie un lien pointant sur `/auth/reset-password` (échange PKCE `?code=` ou token hash `PASSWORD_RECOVERY` + `updateParentPassword`).
3. **Cloisonnement strict des vues :**
   - `/dashboard` et `/dashboard/compte` redirigent vers `/login?next=...` si aucune session active.
   - `Navbar` et `SiteFooter` masquent toute navigation Parent et lien `/liste/demo` dès lors qu'un invité non connecté ouvre une vraie liste `/liste/[slug]`.
   - Si le parent propriétaire ouvre `/liste/[slug]`, `GuestListClient` vérifie côté client via RLS (`parent_id = user.id`) et affiche un bandeau de retour au Dashboard.
   - Un slug inconnu sur `/liste/[id]` déclenche `notFound()` ([app/not-found.tsx](app/not-found.tsx)).
4. **Suppression RGPD (`/dashboard/compte` → `POST /api/parent/delete-account`) :** refuse (`HTTP 409`) si des commandes `parent_approved` sont en cours, si des cadeaux non achetés ont encore `funded_cents > 0`, ou si `bonus_savings_cents > 0`. Sinon anonymise `notification_events`, puis supprime le compte Auth (cascade `profiles`, `lists`, `gifts`, `contributions`, `concierge_orders`, `children`, `agent_logs`), tout en conservant les écritures de `ledger_entries` avec FKs passées à `NULL` grâce à `prevent_ledger_mutation()`.

### Flux B — Création de liste, Curation IA hybride & Extraction d'URL

```mermaid
sequenceDiagram
  autonumber
  actor Parent
  participant UI as "Atelier /dashboard/nouvelle-liste"
  participant CurationAPI as "POST /api/mock-n8n"
  participant ExtractAPI as "POST /api/extract-gift-url"
  participant N8nAgent1 as "n8n Agent 1 (Personal Shopper)"
  participant Supa as "Supabase DB (lists, gifts)"

  Parent->>UI: Renseigne âge, occasion, passions, description
  UI->>CurationAPI: POST profil + excludeTitles
  CurationAPI->>Supa: Lecture curated_catalog (is_active = true)
  alt N8N_CURATION_WEBHOOK_URL configurée
    CurationAPI->>N8nAgent1: POST webhook + x-cadeaubot-secret
    N8nAgent1-->>CurationAPI: 5 suggestions JSON + reasoningSummary
  else Fallback Niveau 2 (Gemini direct) puis Niveau 3 (Scoring Supabase)
    CurationAPI->>CurationAPI: Génère 5 suggestions + enrichit photos (Serper/Brave/Microlink)
  end
  CurationAPI-->>UI: 5 suggestions prêtes
  opt Parent ajoute un lien marchand externe
    Parent->>ExtractAPI: POST { url }
    ExtractAPI->>ExtractAPI: Contrôle anti-SSRF -> HTML/JSON-LD/OG -> Microlink
    ExtractAPI-->>UI: Titre, marchand, prix (+ livraison 4,90 € < 60 €), imageUrl
  end
  Parent->>UI: Publie la liste (avec adresse livraison & création/connexion compte si besoin)
  UI->>Supa: Upsert profiles + Insert lists + Insert gifts (statut funding)
```

### Flux C — Contribution Invité, Waterfall & Grand Livre Comptable

```mermaid
sequenceDiagram
  autonumber
  actor Invite as "Invité (mobile/web)"
  participant GuestUI as "Vue Invité /liste/[slug]"
  participant CheckoutAPI as "POST /api/stripe/checkout"
  participant Stripe as "Stripe Checkout"
  participant Webhook as "POST /api/webhooks/stripe"
  participant RPC as "PostgreSQL RPC (record_stripe_contribution)"
  participant Agent2 as "n8n Agent 2 + Mail Parent"

  Invite->>GuestUI: Choisit cadeau, montant libre, prénom, mot privé
  GuestUI->>CheckoutAPI: POST { listSlug, giftId, guestName, guestMessage, amountEuros }
  CheckoutAPI->>CheckoutAPI: Calcule frais conciergerie = min(9,00 €, 5 % + 0,50 €)
  CheckoutAPI->>Stripe: Create Session (2 lignes : Cagnotte + Frais Conciergerie, metadata)
  Stripe-->>GuestUI: checkoutUrl
  GuestUI->>Stripe: Paiement CB / Apple Pay / Google Pay
  Stripe-->>GuestUI: Redirection /liste/[slug]?checkout=success&gift=...&amount=...
  Stripe->>Webhook: POST event checkout.session.completed (signé)
  Webhook->>RPC: record_stripe_contribution(session_id, list_id, gift_id, amount_cents, tip_cents)
  RPC->>RPC: allocate_contribution_with_overflow (Waterfall cadeaux -> surplus bonus_savings_cents)
  RPC->>RPC: Insert ledger_entries (gift_contribution, list_overflow_bonus, platform_tip)
  Webhook->>Stripe: Extract Charge & BalanceTransaction (immédiat ou via after() + charge.updated)
  Webhook->>RPC: attach_stripe_settlement_details (stripe_fee, net_cents, devise/taux)
  Webhook-->>Stripe: HTTP 200 OK immédiat
  par Traitement asynchrone after() si cadeau passé à funded (100 %)
    Webhook->>Agent2: Appel webhook cadeaubot-goal-reached -> structuration proposal_json -> notification Parent
  end
```

### Flux D — Compléments & Surcoûts Parent (`checkout-completion`)
- Depuis `ParentListCard` ou `GiftDetailDrawer`, le parent peut solder par CB via Stripe :
  - un cadeau unique (`scope: "gift"`),
  - tous les cadeaux ouverts de la liste (`scope: "list"`),
  - la différence entre le montant collecté et un marchand choisi plus cher (`scope: "offer_surcharge"`).
- Côté serveur, `POST /api/parent/checkout-completion` applique la même tarification `5 % + 0,50 €` (plafonnée à `9,00 €`). Pour `offer_surcharge`, le webhook Stripe augmente `gifts.price_cents` au prix validé, alloue le paiement, passe directement `concierge_orders.workflow_status = 'parent_approved'`, et déclenche l'alerte e-mail Admin dans `after()`.

### Flux E — Comparatif IA, Validation Humaine 2 Étapes & Conciergerie `/admin`

```mermaid
sequenceDiagram
  autonumber
  participant Agent2 as "Agent 2 (ou /api/agent-purchase)"
  actor Parent
  participant ApproveAPI as "POST /api/parent/approve-purchase"
  participant Mail as "lib/notifications (Resend / n8n Gmail)"
  actor Admin as "Opérateur /admin"
  participant MarkAPI as "POST /api/admin/orders/mark-ordered"
  participant LedgerRPC as "RPC record_merchant_purchase"

  Agent2->>Parent: Notification Email "Offre prête à valider" (?list=...&gift=...)
  Parent->>ApproveAPI: Choisit un marchand parmi comparedOffers (prix <= cagnotte)
  ApproveAPI->>ApproveAPI: Upsert concierge_orders (workflow_status = parent_approved) + agent_logs
  ApproveAPI->>Mail: Alerte immédiate Admin (adresse livraison ou email carte-cadeau)
  Admin->>Admin: Passe commande manuellement chez le marchand (ou achète e-carte)
  Admin->>MarkAPI: Saisit marchand réel, coût réel, n° commande, URL suivi
  MarkAPI->>LedgerRPC: Exécute record_merchant_purchase
  LedgerRPC->>LedgerRPC: Cadeau -> purchased ; Commande -> ordered
  LedgerRPC->>LedgerRPC: Insert ledger_entries (entry_type = merchant_purchase, bucket = gift_funds)
  LedgerRPC->>LedgerRPC: Si coût réel < collecté : 100 % économie -> lists.bonus_savings_cents
  MarkAPI->>Mail: Email confirmation + suivi + économie au Parent
```

### Flux F — Sorties de reliquats & cartes-cadeaux manuelles (sans virement KYC)
1. **Réaffectation interne (`reallocate-funds`):** transfère `funded_cents` d'un cadeau partiel non commandé vers un autre cadeau ouvert de la liste (`reallocate_gift_funds_atomic`) ; si la cible atteint 100 %, elle passe à `funded`.
2. **Conversion en carte-cadeau / bon d'achat (`convert-gift-card`):** disponible pour un cadeau partiel **et** pour un cadeau financé à 100 % si les marchands proposés ne conviennent pas. Marque l'item en `digital_gift_card` et `workflow_status = 'parent_approved'` vers `/admin` pour émission manuelle par l'opérateur (enseigne prédéfinie comme *Carte multi-enseignes Illicado/Ethi'Kdo* ou enseigne libre validée par `resolveGiftCardBrand`).
3. **Utilisation du bonus (`use-bonus-savings`):** applique `lists.bonus_savings_cents` sur un cadeau ouvert (`allocate_list_bonus_to_gift`) ou émet une demande de bon d'achat (`convert_list_bonus_to_gift_card`).

### Flux G — Remboursements, Litiges & Réconciliation multi-devises
- **`charge.refunded` :** `/api/webhooks/stripe` liste les `refunds` réussis avec leur `balance_transaction`, puis appelle `record_stripe_refund` qui contre-passe proportionnellement `refund_gift_funds` et `refund_platform_tip` + `stripe_fee_refund` dans `ledger_entries`. *(Point d'attention technique : le remboursement Stripe crédite la carte d'origine du payeur dans Stripe et met à jour le Grand Livre + `contributions.refunded_cents`, mais ne ré-ouvre pas automatiquement un cadeau déjà commandé ni ne déduit manuellement un solde si des achats ont déjà eu lieu).*
- **`charge.dispute.created` / `closed` :** appelle `record_stripe_dispute` (`dispute_hold`, `dispute_fee`, et `dispute_won_release` si gagné).
- **Réconciliation `/admin` :** vérifie deux équations simultanément via `v_accounting_reconciliation` :
  - Écart EUR interne : `(entrées cadeaux + bonus + commissions - remboursements) - (brut payé - total remboursé) == 0`.
  - Écart règlement Stripe : `(brut règlement + frais Stripe + litiges) - (net Stripe versé + ajustements) == 0`.

### Flux H — Notifications transactionnelles & Audit `/admin`
- 3 événements : `parent_proposal_ready`, `admin_order_ready`, `parent_order_placed`.
- `resolveParentContact` interroge d'abord `auth.admin.getUserById()` (source de vérité Auth) avant `profiles.email`.
- Déduplication via `notification_events.idempotency_key` (uniquement bloquant si le statut précédent est `"sent"`).
- Le tableau de bord `/admin` affiche les 100 derniers e-mails, un badge piloté par les non-lus (`acknowledged_at IS NULL`) et échecs, des filtres (rôle, statut, événement), l'acquittement unitaire ou global et le bouton **« Réessayer »** s'appuyant sur `body_html`/`body_text` stockés en base.

---

## 6. Analyse d'Impact pour un Pivot Légal

### 6.1 Diagnostic des points sensibles juridiques actuels

L'architecture actuelle repose sur 3 hypothèses fortes qui concentrent les contraintes réglementaires (DSP2 / ACPR / FINMA, TVA, droit de la consommation) :

| Point d'architecture actuel | Implémentation exacte dans le code | Sensibilité légale typique |
|---|---|---|
| **1. Encaissement centralisé sur compte Stripe propre sans cantonnement PSP tiers** | `app/api/stripe/checkout/route.ts` et `app/api/parent/checkout-completion/route.ts` créent des `Checkout Session` directement sur le compte Stripe de l'éditeur (aucun `transfer_data`, `on_behalf_of` ni sous-compte Stripe Connect). | Qualification potentielle de **fourniture de services de paiement / encaissement pour compte de tiers** (nécessite agrément PSP ou mandat strict d'agent / recours à un PSP de cantonnement type Mangopay, Stripe Connect ou Swan/Lemonway). |
| **2. Mandat d'achat conciergerie vs Achat-Revente** | L'opérateur commande manuellement chez des marchands tiers avec les fonds collectés (`record_merchant_purchase`) ; le prix cible inclut le port ; les frais conciergerie (`5 % + 0,50 €` max `9 €`) sont encaissés au checkout. | Qualification fiscale **débours strict vs commission vs achat-revente** (assiette de TVA sur prix total vs sur commission), responsabilité civile du vendeur / garantie légale de conformité / droit de rétractation 14 jours. |
| **3. Gestion manuelle de cartes-cadeaux & reports** | `convert_gift_to_digital_gift_card` et `convert_list_bonus_to_gift_card` convertissent une cagnotte en bon d'achat multi-enseignes ou mono-enseigne acheté manuellement. | Directive européenne sur les **bons à usage unique (BUU) vs multi-usages (BUM)** (régime TVA différent au moment de l'émission vs utilisation) et qualification de monnaie électronique selon le périmètre d'acceptation. |

### 6.2 Matrice de couplage par module (Réutilisable vs À modifier)

| Domaine fonctionnel | Fichiers / Objets concernés | Couplage au modèle d'encaissement actuel | Réutilisabilité lors d'un pivot |
|---|---|---|---|
| **Authentification & Comptes Parent** | `app/login/*`, `app/auth/*`, `app/dashboard/compte/*`, `api/parent/delete-account`, `lib/auth-helpers.ts`, `profiles` | **Faible** (seul `delete-account` vérifie les cagnottes non soldées) | **~95 % réutilisable** |
| **Atelier Liste & Curation IA** | `app/dashboard/nouvelle-liste/*`, `api/mock-n8n`, `curated_catalog`, n8n `hNLKAupkDskWabVP` + Agent `HPNLih7choUtIPnh` | **Aucun** | **100 % réutilisable** |
| **Extracteur URL & Médias Produits** | `api/extract-gift-url`, `lib/extract-product-image.ts`, `lib/security.ts`, `SafeGiftImage` | **Aucun** | **100 % réutilisable** |
| **Vue Invité, Cloisonnement & OpenGraph** | `app/liste/[id]/*`, `GuestListClient.tsx` (catalogue/carrousel/filtres), `Navbar`, `SiteFooter`, `/api/og/liste/[slug]` | **Moyen** (la colonne droite de `GuestListClient.tsx` appelle `/api/stripe/checkout`) | **~75 % réutilisable** (seul le bloc de droite paiement/réservation change) |
| **Veille Prix & Alertes Marchands** | `api/agent-purchase`, `lib/concierge.ts`, n8n Agent `6mkGyPF254pERQzq` (Mode 1 & Cron 06h), `agent_logs` | **Moyen** (déclenché à 100 % aujourd'hui, mais facilement basculable sur toute liste ou alerte prix avant achat) | **~85 % réutilisable** |
| **Tunnel Stripe Checkout & Webhook** | `api/stripe/checkout`, `api/parent/checkout-completion`, `api/webhooks/stripe`, `lib/pricing.ts`, `lib/stripe.ts` | **Critique (100 %)** | À reconfigurer (Connect / frais) ou supprimer (si zéro encaissement) |
| **Grand Livre & Réconciliation** | `ledger_entries`, `contributions`, `v_accounting_*`, RPCs `record_stripe_*`, `attach_stripe_settlement_details` | **Critique (100 %)** | Dépend du pivot (conservé si e-commerce/PSP, retiré si affiliation pure) |
| **Conciergerie `/admin` & Commandes** | `app/admin/*`, `AdminBackofficeClient`, `api/admin/*`, `concierge_orders`, `v_admin_concierge_queue`, `record_merchant_purchase` | **Élevé** | Adaptable en back-office e-commerce ou supprimable si le parent/invité achète en direct |
| **Sorties Reliquats & Bons manuels** | `api/parent/reallocate-funds`, `convert-gift-card`, `use-bonus-savings`, `gift_fund_transfers`, Waterfall SQL | **Critique (100 %)** | Spécifique au modèle actuel de cagnotte par cadeau ; devient caduc en modèle affiliation ou e-commerce pur |
| **Pages Légales** | `app/cgv/*`, `app/confidentialite/*`, `app/mentions-legales/*`, `lib/legal-config.ts` | **Élevé (contenu juridique)** | Gabarit 100 % réutilisable ; texte à réécrire selon le nouveau statut juridique |

### 6.3 Comparatif de 4 scénarios de pivot légal

#### Pivot 1 — Cagnotte cantonnée via PSP agréé (Stripe Connect Custom/Express, Mangopay ou Lemonway)
- **Principe :** Les fonds des invités sont cantonnés chez un établissement de paiement agréé (avec KYC sur le Parent bénéficiaire ou flux *Separate Charges & Transfers* / *Destination Charges* selon l'architecture validée avec le PSP). CadeauBot ne perçoit que sa commission technique.
- **Ce que l'on garde :** Toute l'UX Parent/Invité, l'IA, le Waterfall, le schéma global des listes/cadeaux, l'audit des notifications.
- **Ce que l'on modifie :**
  - `app/api/stripe/checkout` et `checkout-completion` : ajout de l'onboarding KYC parent (`profiles` + colonne `psp_account_id`) et routage des fonds vers le compte cantonné / connecté (`transfer_data` ou API Mangopay Wallets) avec `application_fee_amount` pour CadeauBot.
  - `v_accounting_reconciliation` & `ledger_entries` : adapter les seules écritures de commission vs flux cantonnés.
  - `app/cgv/page.tsx` : intégrer les CGU du PSP partenaire (ex. Stripe Connected Account Agreement).
- **Effort technique estimé :** Moyen à élevé (intégration KYC + adaptation webhooks `account.updated` / payouts).

#### Pivot 2 — Liste de souhaits IA + Réservation « sans paiement » + Affiliation marchande *(Risque légal minimal)*
- **Principe :** Suppression totale de l'encaissement tiers et de la détention d'argent. L'invité consulte la liste curatée par l'IA, clique sur **« Offrir / Réserver ce cadeau »** (anti-doublon sans compte), puis est redirigé vers le site marchand via un lien affilié (`curated_catalog.affiliate_url` / réseau Awin, Effinity, Amazon Partenaires) pour acheter lui-même, ou coordonne une cagnotte libre entre proches hors plateforme. CadeauBot se rémunère en affiliation + abonnement Parent optionnel (veille prix 06h, comparateur illimité).
- **Ce que l'on garde tel quel :**
  - 100 % des Agents IA (`Personal Shopper` + `Acheteur & Veille Prix` qui devient comparateur de liens affiliés), extracteur URL, comptes Parent, RGPD, OpenGraph WhatsApp, cloisonnement des vues.
- **Ce que l'on modifie :**
  - `components/GuestListClient.tsx` : remplacer le formulaire montant/Stripe par un module **« Réserver ce cadeau (gratuit) »** + bouton **« Acheter chez Marchand ↗ »** (lien affilié).
  - Base SQL : remplacer `contributions` (paiement) par une table légère `gift_reservations` (`gift_id`, `guest_name`, `guest_message`, `status: reserved | purchased_declared`).
  - `components/GiftDetailDrawer.tsx` & `ParentListCard.tsx` : afficher qui a réservé quel cadeau au lieu des jauges en euros.
- **Ce que l'on retire :** Stripe Checkout / Webhooks de cagnotte, `ledger_entries`, `/admin` file d'achats, `convert-gift-card`, `reallocate-funds`, waterfall.
- **Effort technique estimé :** Faible à moyen (code existant propre et modulaire ; zéro contrainte DSP2/ACPR, zéro risque débours/TVA marchandise).

#### Pivot 3 — E-commerce / Achat-Revente Direct (*Merchant of Record*)
- **Principe :** CadeauBot devient vendeur officiel (ou revendeur en dropshipping / catalogue fournisseur API) d'un catalogue maîtrisé. Les invités paient un produit ou participent à un avoir/bon d'achat CadeauBot pour acquérir le produit **chez CadeauBot**. Plus d'encaissement « pour compte de tiers » puisque CadeauBot vend ses propres stocks/commandes fournisseurs et facture avec TVA standard.
- **Ce que l'on garde :** Tunnel Stripe Checkout, Waterfall par cadeau, `ParentListCard`, `/admin` (qui devient l'outil de préparation/expédition de commandes e-commerce), `ledger_entries` (simplifié en ventes TTC / coût d'achat fournisseur).
- **Ce que l'on modifie / retire :**
  - **Retirer ou limiter l'ajout libre d'URL externes** (`extract-gift-url`) et le comparatif multi-marchands libre sur tout le web (`Agent 2`), au profit d'un catalogue connecté à des fournisseurs/grossistes avec marges, stocks et délais de livraison maîtrisés (`curated_catalog`).
  - **Facturation & TVA :** ajouter génération de factures TTC client et intégrer le coût d'achat HT + TVA déductible dans `/admin` et `/cgv` (droit de rétractation e-commerce 14 jours + garantie légale de conformité 2 ans assumées par CadeauBot).
- **Effort technique estimé :** Moyen côté app, structurant côté logistique/catalogue fournisseurs et facturation.

#### Pivot 4 — Bons d'achat / Cartes-cadeaux via API d'un émetteur agréé (mono ou multi-enseignes)
- **Principe :** Au lieu d'acheter des jouets physiques ou de conserver des fonds en vue d'un achat futur incertain, chaque participation achète directement (ou crédite instantanément) un bon d'achat émis via API d'un partenaire émetteur réglementé (ou *Merchant of Record* spécialiste du chèque-cadeau).
- **Ce que l'on garde :** Toute l'expérience d'onboarding IA (la liste sert d'inspiration/objectif cible), Vue Invité, Stripe Checkout (adapté ou délégué à l'émetteur), `notification_events`.
- **Ce que l'on modifie :**
  - Remplacer `mark-ordered` manuel dans `/admin` par un appel API partenaire à 100 % ou à la demande du parent.
  - Adapter les reliquats et CGV au régime fiscal exact du partenaire (BUU vs BUM).
- **Effort technique estimé :** Moyen à élevé selon l'API de l'émetteur partenaire et la structure d'encaissement retenue avec lui.

### 6.4 Tableau synthétique d'aide à la décision juridique

| Critère | Architecture actuelle (MVP) | Pivot 1 (PSP Connect / Cantonnée) | Pivot 2 (Wishlist IA + Réservation + Affiliation) | Pivot 3 (E-commerce / Achat-Revente) | Pivot 4 (API Cartes-cadeaux agréée) |
|---|---|---|---|---|---|
| Réglementation paiement (DSP2/ACPR) | Risque élevé sans statut / dérogation claire | **Conforme** (délégué au PSP agréé) | **Hors champ** (zéro flux financier) | **Hors champ** (encaissement pour compte propre) | Dépend du partenaire (souvent hors champ si émission directe) |
| Régime TVA & Débours | Complexe (justification débours par facture marchande au nom du mandant) | Sur commission uniquement si mandat transparent | Simple (prestation de service / affiliation / SaaS) | Simple (e-commerce TVA sur vente + déduction achat) | Régime BUU / BUM selon partenaire |
| Responsabilité colis / SAV | Forte (mandataire impliqué sur des sites tiers) | Moyenne à forte si conciergerie maintenue | **Nulle** (achat direct chez le marchand) | Totale (vendeur légal) | Nulle sur les produits physiques |
| Temps d'adaptation du code actuel | Existant | ~1 à 2 semaines | **~3 à 5 jours** | ~1 à 2 semaines (+ catalogue fournisseur) | ~1 à 2 semaines (selon API) |
