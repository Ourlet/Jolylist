# Product Requirements Document (PRD)
**Nom du Produit :** CadeauBot (Nom de code : Personal Shopper IA)
**Version :** 1.0 (MVP)
**Objectif :** Créer une plateforme web permettant aux parents de générer des listes de cadeaux par IA, de collecter des fonds via une cagnotte, et de déléguer l'achat final au meilleur prix à un agent IA autonome.

---

## 1. Stack Technologique (Contexte pour l'IDE)
- **Frontend :** Next.js (App Router), React, TypeScript.
- **Styling :** Tailwind CSS, composants shadcn/ui, Lucide React (icônes).
- **Backend & Auth :** Supabase (PostgreSQL).
- **Orchestration IA & Automatisation :** n8n (via Webhooks).
- **Intelligence Artificielle :** Gemini Pro (via n8n).
- **Paiement & Agentic Commerce :** Stripe (Checkout pour la cagnotte, Shared Payment Tokens pour l'achat agentique).

---

## 2. Personas Utilisateurs
1. **Le Parent (Créateur) :** Manque de temps, cherche des idées originales, veut éviter la charge mentale des achats sur de multiples sites.
2. **L'Invité (Contributeur) :** Famille ou ami. Veut participer facilement financièrement sans avoir à créer de compte. Expérience mobile fluide requise.
3. **L'Agent IA (Le Système) :** Entité autonome qui cherche le meilleur prix et exécute la transaction.

---

## 3. Story Mapping & User Stories (MVP)

### EPIC 1 : Onboarding & Profil (Priorité : Haute)
*Fonctionnalité : Authentification et création du compte parent.*
- **Story 1.1 :** En tant que parent, je veux m'inscrire/me connecter via Email ou Google OAuth pour sauvegarder mes listes.
  - *Critères d'acceptation :* Intégration Supabase Auth. Redirection vers le dashboard après connexion.
- **Story 1.2 :** En tant que parent, je veux un tableau de bord (Dashboard) simple affichant mes listes en cours et un bouton "Créer une nouvelle liste".

### EPIC 2 : Le Cerveau - Curation IA (Priorité : Haute)
*Fonctionnalité : Génération d'idées de cadeaux via Gemini Pro.*
- **Story 2.1 :** En tant que parent, je veux remplir un formulaire rapide sur mon enfant (Âge, Sexe, Passions/Tags, Description libre) pour contextualiser la recherche.
- **Story 2.2 :** En tant que parent, je veux cliquer sur "Générer" et voir un état de chargement magique pendant que l'IA réfléchit.
  - *Tech note :* Appel Webhook vers n8n (mocké dans un premier temps).
- **Story 2.3 :** En tant que parent, je veux recevoir une liste de 5 suggestions de cadeaux avec image, titre, prix estimé et "Pourquoi c'est idéal".
- **Story 2.4 :** En tant que parent, je veux pouvoir sélectionner les cadeaux qui me plaisent pour les ajouter à la liste finale (ou ajouter manuellement un lien externe).

### EPIC 3 : La Cagnotte - Vue Invité (Priorité : Haute)
*Fonctionnalité : Collecte des fonds de manière sécurisée.*
- **Story 3.1 :** En tant que parent, je veux pouvoir partager une URL publique de ma liste.
- **Story 3.2 :** En tant qu'invité, je veux accéder à la liste depuis mon smartphone sans me connecter, voir les cadeaux et la barre de progression de la cagnotte.
- **Story 3.3 :** En tant qu'invité, je veux pouvoir contribuer du montant de mon choix via Stripe (Carte bancaire, Apple Pay, Google Pay).
  - *Critères d'acceptation :* Le paiement met à jour le montant total de la cagnotte dans Supabase en temps réel.

### EPIC 4 : Le Bras Armé - Achat Agentique (Priorité : Moyenne/Étape 2)
*Fonctionnalité : L'agent autonome achète le cadeau (Géré par n8n).*
- **Story 4.1 :** En tant que système, je veux détecter (via Webhook Supabase) quand la somme requise pour un cadeau est atteinte afin de réveiller l'agent n8n.
- **Story 4.2 :** En tant que système, je veux que Gemini vérifie en temps réel le meilleur prix et le stock disponible sur le web.
- **Story 4.3 :** En tant que système, je veux émettre un jeton Stripe virtuel (Agentic Token) limité au montant exact du jouet pour procéder à l'achat de manière sécurisée.
- **Story 4.4 :** En tant que parent, je veux être notifié par email quand mon Agent IA a acheté un cadeau.

### EPIC 5 : Transparence et Suivi (Priorité : Moyenne)
*Fonctionnalité : Tracking des actions de l'IA.*
- **Story 5.1 :** En tant que parent, je veux voir dans mon Dashboard un journal des actions de mon agent (ex: "Recherche en cours", "Achat validé chez Marchand X").
  - *Critères d'acceptation :* UI inspirant la confiance, essentielle pour rassurer l'utilisateur (compliance EU AI Act).

---

## 4. État d'Avancement & Plan de Développement

### Ce qui est fait et vérifié en conditions réelles
**Phase 1 : Socle UI/UX éditorial (Next.js 16 + Tailwind CSS v4)**
- [x] Landing Page, flux multi-étapes `/dashboard/nouvelle-liste` (« Try-before-signup »), Vue Invité mobile-first (`/liste/[slug]` avec carrousel + grille + filtres) et Dashboard Parent (`/dashboard` + `/dashboard/compte`).

**Phase 2 : Supabase (Data, Auth & Sécurité PII/RLS)**
- [x] Supabase Auth (Email + Google OAuth), création automatique de `profiles` par trigger.
- [x] Schéma PostgreSQL complet (`profiles`, `children`, `curated_catalog`, `lists`, `gifts`, `contributions`, `agent_logs`) + durcissement PII/RLS (adresses de livraison et détails contributeurs masqués à `anon`, normalisation automatique des slugs français).

**Phase 3 : Intégration de l'IA (n8n + Gemini + Brave Images + Anti-injection)**
- [x] Workflow pont sécurisé par `x-cadeaubot-secret` (`httpHeaderAuth`) + balises `<untrusted_data>` + retry automatique.
- [x] Agent 1 (`Personal Shopper`) : curation hybride (catalogue Supabase + web) + vraies photos HTTPS via Brave Images Search.
- [x] Agent 2 (`Acheteur & Veille Prix`) : comparaison multi-marchands temps réel + vérification stock (Mode 1) et veille quotidienne automatisée à `06h00 Europe/Zurich` (Mode 2).
- [x] Route `/api/extract-gift-url` durcie contre SSRF (blocage IPs privées/cloud metadata).

**Phase 4 : Paiements Stripe, Grand Livre Comptable & Conciergerie (Lots 1, 2 & 3)**
- [x] Stripe Checkout invité sécurisé avec propagation complète sur `PaymentIntent` (`description`, `transfer_group`, `metadata` parent/liste/cadeau/ventilation).
- [x] Webhook Stripe signé idempotent (`after()` Next.js 16 pour zéro timeout, gestion `checkout.session.completed`, `charge.succeeded`, `charge.updated`, `charge.refunded`, `charge.dispute.created/closed`) + allocation waterfall atomique en base.
- [x] Grand Livre comptable immuable (`public.ledger_entries` append-only) + réconciliation multi-devises EUR (cagnotte) / CHF-EUR (règlement Stripe BalanceTransaction) à `0 €` d'écart (`v_accounting_ledger`, `v_accounting_reconciliation`, `v_accounting_global_summary`).
- [x] **Lot 1 — Modèle économique conciergerie :** frais de conciergerie transparents `5 % + 0,50 €` (plafonnés à `9,00 €`) calculés côté serveur (sur les participations invités `/api/stripe/checkout` **et** sur les compléments parent cadeau ou liste `/api/parent/checkout-completion`, après révocation de `complete_list_funding_by_parent` côté `authenticated`) + estimation « Livraison incluse » sur l'ajout de cadeaux.
- [x] **Lot 2 — Validation humaine en 2 étapes & Journal IA contextualisé :** l'Agent 2 stocke son comparatif structuré dans `public.concierge_orders` (`proposal_ready`) → le parent choisit/valide l'offre en 1 clic (`parent_approved`) → la commande arrive en file conciergerie ; suivi par **stepper 4 étapes + tiroir Journal IA par cadeau** et accordéon *Journal IA* par liste (suppression du journal global).
- [x] **Lot 3 — Back-Office Admin `/admin` :** interface dédiée protégée par JWT Supabase + `ADMIN_EMAILS` + `ADMIN_PASSCODE`, 3 onglets (*File « À commander »* avec copie d'adresse / e-mail e-carte 1-clic & enregistrement `record_merchant_purchase`, *Comptabilité & Réconciliation Stripe* + Exports CSV, et *Notifications email*).
- [x] **Lot 4A — Notifications Email Parent & Admin (Story 4.4) :** workflow n8n Gmail dédié (`CadeauBot — Notifications Email`, fallback Resend) + table d'audit `public.notification_events` ; envoi automatique au parent dès qu'un cadeau atteint 100 % (*offre prête à valider*) puis à la confirmation de commande dans `/admin` (*confirmation + suivi + économie*), et alerte immédiate aux administrateurs dès validation parent (`parent_approved` / surcoût Stripe / carte-cadeau digitale).
- [x] **Lot 4B — Sorties reliquats sans Stripe Connect & Verrouillage `funded_cents` :** 3 sorties sécurisées serveur via RPC atomiques (`reallocate_gift_funds_atomic`, `convert_gift_to_digital_gift_card`, `allocate_list_bonus_to_gift`, `convert_list_bonus_to_gift_card` tracées dans `public.gift_fund_transfers`) + révocation de la mise à jour directe par `authenticated` sur `gifts.funded_cents`, `gifts.status` et `lists.bonus_savings_cents`.
- [x] **Lot 5A — Gestion complète des comptes Parents & Cloisonnement Invité / Parent :** inscription avec confirmation de mot de passe & erreurs traduites (`lib/auth-helpers.ts`), réinitialisation de mot de passe oublié (`/login` → `/auth/reset-password`), suppression RGPD sécurisée (`/api/parent/delete-account` avec blocage si fonds ou commandes en cours et préservation anonymisée du Grand Livre immuable), redirection auth stricte sur `/dashboard` et `/dashboard/compte`, page 404 dédiée pour slugs invalides (`/liste/[id]`), et séparation stricte Navbar/Footer entre Vue Invité et Vue Parent (avec bandeau *Aperçu Vue Invité* pour le parent propriétaire).
- [x] **Lot 5B — Pages légales, OpenGraph WhatsApp/SMS & Error Boundary :** pages `/cgv` (mandat conciergerie DSP2, frais `5 % + 0,50 €` max `9 €`, TVA, EU AI Act), `/confidentialite` (RGPD) et `/mentions-legales` via `lib/legal-config.ts`, liens légaux au pied de page / paiement invité / inscription, cartes OG `1200×630` dynamiques (`app/opengraph-image.tsx` et `/api/og/liste/[slug]` + `generateMetadata` `noindex` sur `/liste/[id]`), et `app/error.tsx`.

### Ce qui reste à faire (Mise en Production)
- [ ] **Pré-Production & Conformité Bancaire :**
  - [ ] Ajouter un IBAN EUR dans *Stripe → Settings → Bank accounts & currencies* pour encaisser/régler directement en EUR et supprimer les ~2 % de frais de change EUR → CHF.
  - [x] Rédiger CGV / Mandat d'achat conciergerie, Politique RGPD & Mentions légales (`/cgv`, `/confidentialite`, `/mentions-legales`) — renseigner les variables `NEXT_PUBLIC_LEGAL_*` avant ouverture commerciale.
  - [ ] Rotation des clés secrètes (`SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_WEBHOOK_SECRET`, clés live `pk_live_`/`sk_live_`) et déploiement production Vercel + n8n.

---

## 5. Décisions d'Architecture & Règles Métier Validées (`/grill-me`)

1. **Cagnotte par cadeau avec report automatique du surplus (Waterfall) :** Chaque invité finance un cadeau précis ; dès 100 %, tout excédent glisse automatiquement vers le cadeau suivant non financé (puis vers `lists.bonus_savings_cents`).
2. **Conciergerie opérée par le fondateur + Validation humaine en 2 étapes :** Au lancement (50–200 premiers cadeaux), zéro KYC parent et zéro fragilité anti-bot e-commerce : l'Agent 2 compare en prix livré réel (`proposal_ready`), le parent valide le site en 1 clic (`parent_approved`), puis l'opérateur passe la commande depuis `/admin` en 1–2 min (`ordered` + écriture `merchant_purchase`). Automatisation ultérieure possible par Stripe Issuing.
3. **Fin de cagnotte souple sans Stripe Connect :** 3 sorties pour les cadeaux partiels ou reliquats : compléter par CB (Stripe Checkout), remplacer par un cadeau au budget exact collecté, ou convertir en carte-cadeau digitale achetée par la conciergerie.
4. **Modèle économique rentable & transparent (Lot 1) :** Frais de conciergerie `5 % + 0,50 €` (plafonnés à `9,00 €`) payés par l'invité au checkout (en remplacement du pourboire), permettant de couvrir les frais Stripe dès 10 € tout en assurant recherche qualité, veille prix et livraison gérée. Objectifs cadeaux affichés *livraison incluse* (+4,90 € estimés sous 60 €) et **100 % des économies IA** reportées sur la liste.
5. **Back-Office `/admin` intégré & Grand Livre immuable :** Accès restreint côté serveur via JWT Supabase contrôlé contre `ADMIN_EMAILS`, alimenté par `v_admin_concierge_queue` et les vues comptables `v_accounting_*` sur `ledger_entries`.
6. **Curation Hybride & Onboarding « Try-before-signup » :** Curation IA (catalogue vérifié + recherche web) + ajout d'URL externe ; inscription et adresse de livraison demandées au moment de publier la liste.
