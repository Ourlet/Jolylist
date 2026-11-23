# Product Requirements Document (PRD V2) — CadeauBot

**Nom du Produit :** CadeauBot — Liste de cadeaux intelligente & Comparateur de prix IA  
**Version :** 2.0 (Pivot Légal & Rentabilité : Freemium + Pass Événement + Affiliation)  
**Référence Codebase :** `ARCHITECTURE_TECHNIQUE_ET_FONCTIONNELLE.md` (Next.js `16.4.6`, React `19.3.0`, Tailwind `4.3.3`, Supabase `zfeejyzdwfvrhpkblpza`, Stripe `^23.2.0`, n8n `n8n.srv1311088.hstgr.cloud`)  
**Cible Géographique & Cadre Juridique :** Éditeur en Raison Individuelle de droit suisse ciblant en priorité les consommateurs en France (puis Suisse romande).

---

## 1. Vision Produit, Modèle Économique & Maîtrise des Coûts IA

### 1.1 Le Pivot Stratégique (Pourquoi la V2)
CadeauBot abandonne la collecte de cagnottes et l'achat pour compte de tiers (conciergerie financière soumise à DSP2/ACPR/FINMA, comptabilité de débours et SAV colis) pour devenir une **plateforme SaaS B2C + Comparateur IA affilié** :
- **Zéro détention de fonds tiers :** aucun argent destiné à acheter un jouet ne transite par CadeauBot. Les invités achètent directement sur les sites marchands (Amazon, Fnac, Oxybul, Vertbaudet, etc.).
- **Stripe conservé uniquement pour la vente de nos propres services numériques :** encaissement direct du chiffre d'affaires CadeauBot (100 % conforme, comptabilité e-service simple, zéro blocage KYC cagnotte).
- **Double moteur de rentabilité :** les appels IA sont financés dès la création de la liste par le **Pass Liste Magique**, complétés par l'**affiliation marchande** et un **pourboire facultatif** côté invité lorsque l'IA lui fait économiser de l'argent.

### 1.2 Grille d'Offre (Gratuit vs Pass Liste Magique)

| Fonctionnalité | Plan Gratuit (`is_premium = false`) | Pass Liste Magique (`is_premium = true`) — **6,90 € TTC** (paiement unique / liste) |
|---|---|---|
| Création & partage d'une liste sans doublon | Illimité | Illimité |
| Réservation anti-doublon par les invités (sans compte) | Oui (100 % gratuit pour les invités) | Oui (100 % gratuit pour les invités) |
| Génération d'idées IA (`/api/mock-n8n`) | **2 générations max / liste** (priorité `curated_catalog` Supabase = 0 € coût API) | **Illimitées** (jusqu'à 20/jour anti-abus, recherche web sur-mesure activée) |
| Ajout de cadeaux par URL (`/api/extract-gift-url`) | Illimité | Illimité |
| Comparateur multi-marchands IA (`Agent 2`) | **1 cadeau offert en aperçu** (pour prouver la valeur) | **Tous les cadeaux de la liste** + actualisation manuelle |
| Veille prix quotidienne 06h00 & alertes baisse/rupture (Cron n8n) | Désactivée | **Activée** (e-mail d'alerte baisse $\ge 10\%$ ou rupture) |
| Personnalisation de la liste (5 thèmes visuels, mot d'accueil, bannière) | Non (thème Classique Forêt) | **Oui** (`theme_preset`, `welcome_message`, `cover_image_url`) |
| Lien cagnotte externe optionnel (Twint, PayPal.me, Wero, Lydia) | Non | **Oui** (affiché en bas de liste invité) |
| Partage conditionnel de l'adresse après réservation (`share_shipping_on_reserve`) | Oui | Oui |

### 1.3 Les 3 Sources de Revenus Directs
1. **Pass Liste Magique (`6,90 €` TTC paiement unique par liste) :** encaissé via Stripe Checkout par CadeauBot en tant que prestation de service numérique propre.
2. **Affiliation marchande automatique (`/api/out`) :** chaque clic vers un marchand injecte le tag affilié (Amazon Partenaires, Skimlinks, Awin/Effinity ou `curated_catalog.affiliate_url`), générant $3\%$ à $10\%$ de commission sans surcoût pour l'utilisateur.
3. **Pourboire facultatif sur économie (Invité — `2 €` / `4 €` / `6 €`) :** affiché de façon non intrusive après réservation lorsqu'une offre comparée affiche une économie par rapport au prix initial (*« Notre IA vous a fait économiser X € — soutenir CadeauBot ? »*). Paiement direct Stripe pour soutien au service, 100 % optionnel.

### 1.4 Garde-fous de Coûts IA (Protection de Marge)
- **Cache mutualisé de prix (`product_price_cache`) :** avant d'appeler l'Agent 2 n8n pour un jouet, le serveur vérifie si une recherche pour le même titre normalisé / URL existe depuis moins de **24 heures**. Si oui, le cache est servi instantanément (**0 € d'API**).
- **Priorité `curated_catalog` sur le plan Gratuit :** en plan gratuit, `/api/mock-n8n` privilégie le scoring intelligent sur `curated_catalog` (déjà doté de photos et liens affiliés) avant d'invoquer une recherche web coûteuse.
- **Cron 06h00 filtré Premium :** la tâche n8n `task_xC9kntALepH7PQEn` ne scanne **que** les cadeaux `status = 'available'` appartenant à des listes où `is_premium = true` et `event_date >= current_date - 7 days`.

---

## 2. Contraintes Légales & Conformité Intégrées par Conception

- **Hébergement & Données :** Base Supabase à **Zurich (Suisse)**, n8n à **Francfort (UE)**, API Gemini en mode **payant** (sans réentraînement sur les données). Double conformité **RGPD (France/UE)** et **nLPD (Suisse)**.
- **Transparence IA (EU AI Act — Art. 50) :** maintien du journal `agent_logs` et mention explicite que les idées et comparatifs tarifaires sont assistés par IA.
- **Transparence commerciale & Affiliation (DGCCRF — Art. L111-7 C. conso) :** mention visible à proximité des boutons `/api/out` précisant le critère de classement (prix total croissant) et l'existence de liens affiliés sans surcoût. Attribut HTML obligatoire `rel="sponsored noopener noreferrer"`.
- **Droit de rétractation sur le Pass numérique (Art. L221-28 13° C. conso) :** case à cocher obligatoire avant paiement Stripe Checkout du Pass (*« Je demande l'activation immédiate du Pass Liste Magique et reconnais renoncer à mon droit de rétractation de 14 jours une fois les fonctionnalités IA débloquées »*).
- **Confidentialité Invité :** `anon` n'accède jamais aux prénoms d'invités, messages privés ni adresses postales.

---

## 3. Cartographie d'Impact sur la Codebase Existante

### 3.1 Modules Conservés Intacts (~75 % du code)
- Auth & comptes : `app/login/*`, `app/auth/reset-password/*`, `app/dashboard/compte/*`, `lib/auth-helpers.ts`, `lib/parent-api-auth.ts`, `lib/admin-auth.ts`, tables `profiles` et `children`.
- Atelier IA & URL : `app/api/extract-gift-url`, `lib/extract-product-image.ts`, `lib/security.ts`, `components/SafeGiftImage.tsx`, `curated_catalog`, Workflow n8n `hNLKAupkDskWabVP` + Agent 1 `HPNLih7choUtIPnh`.
- Cloisonnement & OG : `app/liste/[id]/page.tsx`, `app/api/og/liste/[slug]/route.ts`, `app/not-found.tsx`, `app/error.tsx`, `components/LegalPageShell.tsx`, `components/TrustBadges.tsx`.
- Infrastructure e-mail : `notification_events`, Workflow n8n Gmail `n0sQPUWLy7TLaotv` + Resend dans `lib/notifications.ts`.

### 3.2 Modules Refactorisés, Créés ou Dépréciés

| Action | Fichiers / Objets | Détail exact |
|---|---|---|
| **Créer** | `supabase/pivot_v2_freemium_affiliation_migration.sql` | Tables `gift_reservations`, `outbound_clicks`, `digital_sales`, `product_price_cache` ; colonnes `lists.is_premium`, `lists.ai_generations_used`, `lists.external_pot_url`, `lists.share_shipping_on_reserve`, `gifts.compared_offers_json`, `gifts.offers_updated_at` ; RPCs atomiques |
| **Créer** | `lib/affiliate.ts` | Réécriture sécurisée d'URL marchande en lien affilié (`amazon`, `skimlinks`, `awin`, `curated`, `direct`) |
| **Créer** | `app/api/out/route.ts` | Redirecteur `302` anti-Open-Redirect (résout l'URL depuis la DB par `giftId` + `offerIndex`) + log `outbound_clicks` via `after()` |
| **Créer** | `app/api/reservations/route.ts` | `POST` (réservation anti-doublon sans compte + token d'annulation hashé) et `PATCH` (annuler ou déclarer acheté via `cancelToken` ou JWT Parent) |
| **Refactoriser** | `lib/pricing.ts` | Supprimer les frais `5 % + 0,50 €` et la livraison ; définir `LIST_PASS_PRICE_CENTS = 690` et `GUEST_TIP_PRESETS_CENTS = [200, 400, 600]` |
| **Refactoriser** | `app/api/stripe/checkout/route.ts` | Uniquement 2 modes : `checkoutType: "list_pass"` (JWT Parent requis + consentement rétractation validé) ou `checkoutType: "guest_tip"` (public, montant borné `1 €` à `50 €`) |
| **Refactoriser** | `app/api/webhooks/stripe/route.ts` | Simplifié : écoute `checkout.session.completed` et `charge.refunded` -> écrit dans `digital_sales`, active `lists.is_premium = true`, lance en `after()` le comparateur IA sur les cadeaux `available` de la liste + notifie le Parent |
| **Refactoriser** | `app/api/mock-n8n/route.ts` | Contrôle du quota `ai_generations_used` (max 2 en gratuit avec priorité `curated_catalog`, illimité jusqu'à 20/j en Premium) |
| **Refactoriser** | `app/api/agent-purchase/route.ts` | Devient le comparateur multi-marchands avec lecture/écriture `product_price_cache` (TTL 24h) + vérification quota (1 cadeau gratuit max si `is_premium = false`, illimité si `is_premium = true`) |
| **Refactoriser** | `app/api/parent/delete-account/route.ts` | Retirer les blocages `409` liés aux cagnottes, bonus et commandes conciergerie |
| **Refactoriser** | `lib/notifications.ts` | Remplacer les 3 événements conciergerie par `parent_gift_reserved`, `parent_pass_activated`, `parent_price_drop_alert` |
| **Refactoriser** | `GuestListClient.tsx`, `ParentListCard.tsx`, `GiftDetailDrawer.tsx`, `GiftAgentStepper.tsx`, `Navbar.tsx`, `SiteFooter.tsx`, `app/page.tsx`, `GiftPotPreview.tsx`, `AdminBackofficeClient.tsx`, `/api/admin/overview`, `/api/admin/export-csv` | Suppression totale des jauges d'euros/Waterfall/conciergerie ; ajout comparateur affilié, réservation anti-doublon, modale d'upgrade Pass Liste Magique, pourboire facultatif sur économie, analytics `/admin` |
| **Déprécier (`410 Gone`)** | `/api/parent/checkout-completion`, `/api/parent/approve-purchase`, `/api/parent/reallocate-funds`, `/api/parent/convert-gift-card`, `/api/parent/use-bonus-savings`, `/api/admin/orders/mark-ordered`, `/api/contribute` | Retournent `410 Gone` sans casser les imports existants ; anciennes tables comptables conservées en base en lecture froide |

---

## 4. Schéma de Base de Données V2 (Migration SQL)

### 4.1 Évolutions des tables existantes
- **`public.lists` :**
  - `is_premium boolean not null default false`
  - `premium_unlocked_at timestamptz`
  - `ai_generations_used int4 not null default 0`
  - `external_pot_url text`
  - `share_shipping_on_reserve boolean not null default false`
- **`public.gifts` :**
  - `compared_offers_json jsonb not null default '[]'::jsonb`
  - `offers_updated_at timestamptz`
  - `best_price_cents int4` (prix total le plus bas trouvé par l'IA, utilisé pour calculer l'économie affichée)
  - Mise à jour de la contrainte `status` : `('available', 'reserved', 'purchased')` (migration des anciens `funding`/`funded`/`agent_checking` vers `available`).

### 4.2 Nouvelles tables
1. **`public.gift_reservations`** : `id uuid pk`, `list_id uuid fk cascade`, `gift_id uuid fk cascade`, `guest_name text not null`, `guest_message text`, `selected_merchant text`, `status text check ('reserved','purchased','cancelled')`, `cancel_token_hash text not null`, `created_at timestamptz`, `updated_at timestamptz`.
   - *Index unique anti-doublon :* `create unique index idx_gift_reservations_active_unique on public.gift_reservations(gift_id) where status in ('reserved', 'purchased');`
   - *RLS :* `anon` = aucun accès `SELECT` ; `authenticated` = `SELECT` uniquement si `lists.parent_id = auth.uid()`.
2. **`public.digital_sales`** : `id uuid pk`, `sale_type text check ('list_pass','guest_tip')`, `parent_id uuid fk set null`, `list_id uuid fk set null`, `gift_id uuid fk set null`, `amount_cents int4 not null`, `currency text not null default 'eur'`, `stripe_session_id text unique not null`, `stripe_payment_intent_id text`, `stripe_fee_cents int4`, `net_cents int4`, `status text check ('paid','refunded','disputed') default 'paid'`, `waived_withdrawal_right boolean not null default false`, `created_at timestamptz`, `refunded_at timestamptz`.
   - *RLS :* fermé (`using (false)`), écriture/lecture `service_role` uniquement (et `SELECT` limité pour le Parent sur ses propres `list_pass` si souhaité pour reçu).
3. **`public.outbound_clicks`** : `id uuid pk`, `list_id uuid fk set null`, `gift_id uuid fk set null`, `merchant text not null`, `target_url text not null`, `affiliate_network text not null`, `created_at timestamptz`.
   - *RLS :* fermé (`using (false)`), `service_role` uniquement.
4. **`public.product_price_cache`** : `cache_key text pk` (hash SHA-256 du titre normalisé ou domaine+chemin URL), `normalized_title text not null`, `offers_json jsonb not null`, `best_price_cents int4`, `updated_at timestamptz not null default now()`.
   - *RLS :* fermé (`using (false)`), `service_role` uniquement.

### 4.3 Fonctions RPC Atomiques (`SECURITY DEFINER`, `service_role` uniquement)
- `reserve_gift_atomic(p_gift_id uuid, p_guest_name text, p_guest_message text, p_selected_merchant text, p_cancel_token_hash text)` : verrouille `gifts` (`FOR UPDATE`), vérifie `status = 'available'`, insère dans `gift_reservations`, passe `gifts.status = 'reserved'`.
- `update_gift_reservation_atomic(p_gift_id uuid, p_action text, p_cancel_token_hash text, p_parent_id uuid)` : gère `'cancel'` (repasse `gifts.status = 'available'` et réservation `'cancelled'`) ou `'mark_purchased'` (passe `gifts.status = 'purchased'` et réservation `'purchased'`).
- `activate_list_pass_atomic(p_list_id uuid, p_parent_id uuid, p_stripe_session_id text, p_payment_intent_id text, p_amount_cents int4, p_waived_withdrawal boolean)` : insère de manière idempotente dans `digital_sales` (`ON CONFLICT (stripe_session_id) DO NOTHING`) et passe `lists.is_premium = true`, `lists.premium_unlocked_at = now()`.

---

## 5. Story Mapping & User Stories V2

### EPIC 1 — Maîtrise des coûts IA & Cache Prix (Priorité : Critique)
- **US 1.1 (Quota Curation) :** En tant que système, je limite un compte sur liste gratuite à 2 appels IA de curation en priorisant `curated_catalog`, et j'autorise les générations étendues dès que `lists.is_premium = true`.
  - *Critères d'acceptation :* compteur `lists.ai_generations_used` incrémenté côté serveur ; renvoie `402 PAYMENT_REQUIRED` avec payload explicite pour ouvrir la modale d'upgrade Pass.
- **US 1.2 (Cache Prix 24h) :** En tant que système, je consulte `product_price_cache` avant d'appeler n8n Agent 2 afin de ne jamais payer deux fois la même recherche web dans les 24 heures.
  - *Critères d'acceptation :* si cache hit `< 24h`, aucun appel HTTP sortant vers n8n ; `agent_logs` mentionne une vérification instantanée.

### EPIC 2 — Pass Liste Magique via Stripe Direct (Priorité : Haute)
- **US 2.1 (Upgrade Parent) :** En tant que Parent, je peux débloquer le **Pass Liste Magique (6,90 € unique)** pour ma liste depuis le Dashboard ou après le 1er aperçu comparateur, après avoir coché le renoncement au droit de rétractation numérique.
  - *Critères d'acceptation :* `POST /api/stripe/checkout` (`checkoutType: "list_pass"`) exige un JWT Parent propriétaire + `waivedWithdrawalRight === true` ; crée une session Stripe standard sur le compte CadeauBot.
- **US 2.2 (Activation & Comparatif Automatique) :** En tant que système, à réception de `checkout.session.completed` pour un `list_pass`, j'active `lists.is_premium = true`, j'enregistre la vente dans `digital_sales`, je déclenche en `after()` le comparateur IA sur tous les cadeaux `available` de la liste, et j'envoie l'e-mail `parent_pass_activated`.

### EPIC 3 — Moteur d'Affiliation Sécurisé & Comparateur IA (Priorité : Haute)
- **US 3.1 (Redirecteur `/api/out`) :** En tant qu'Invité, lorsque je clique sur « Acheter chez [Marchand] », je suis redirigé vers la fiche produit avec le tag affilié CadeauBot sans jamais exposer la plateforme à un Open Redirect.
  - *Critères d'acceptation :* l'URL cible provient exclusivement de la base Supabase (`gifts.external_url` ou `gifts.compared_offers_json[offerIndex].url`), validée par `parseSafePublicUrl` ; clic enregistré dans `outbound_clicks` via `after()`.
- **US 3.2 (Aperçu Gratuit + Comparatif Complet Premium) :** En tant que Parent gratuit, je peux tester le comparateur multi-marchands IA sur **1 cadeau** pour constater les économies ; les autres cadeaux affichent un bouton *« Débloquer le comparateur sur toute la liste (6,90 €) »*.

### EPIC 4 — Vue Invité Anti-Doublon & Pourboire sur Économie (Priorité : Haute)
- **US 4.1 (Réservation Atomique) :** En tant qu'Invité sans compte, je réserve un cadeau en saisissant mon prénom et un mot privé optionnel ; personne d'autre ne peut plus le réserver.
  - *Critères d'acceptation :* `POST /api/reservations` exécute `reserve_gift_atomic` ; le `cancelToken` est stocké localement dans le navigateur de l'invité pour lui permettre d'annuler ou de confirmer l'achat.
- **US 4.2 (Transparence & Pourboire Facultatif) :** En tant qu'Invité venant de réserver un cadeau où l'IA a trouvé une économie (ou comparé plusieurs marchands), je vois un encart non intrusif me proposant de soutenir le service (`2 €`, `4 €`, `6 €` ou `Non merci`).
  - *Critères d'acceptation :* clic sur un montant -> `POST /api/stripe/checkout` (`checkoutType: "guest_tip"`) ; aucune obligation ni blocage du lien d'achat marchand.

### EPIC 5 — Dashboard Parent V2 & Back-office `/admin` Analytics (Priorité : Moyenne)
- **US 5.1 (Gestion Liste Parent) :** En tant que Parent, je vois quel proche a réservé quel cadeau (avec son mot privé), je peux libérer un cadeau si besoin, configurer un lien cagnotte externe (`external_pot_url` si Premium) et déclencher l'actualisation des prix IA.
- **US 5.2 (Back-office `/admin` Revenus & Affiliation) :** En tant qu'Admin, je consulte sur `/admin` : chiffre d'affaires Pass Liste Magique + Pourboires (`digital_sales`), nombre de clics affiliés par marchand et réseau (`outbound_clicks`), taux de conversion Gratuit → Pass, exports CSV et centre de notifications e-mail.

### EPIC 6 — Workflows n8n & Pages Légales V2 (Priorité : Haute avant Go-Live)
- **US 6.1 (Cron 06h Premium) :** Le cron quotidien n8n `task_xC9kntALepH7PQEn` ne veille que sur les listes `is_premium = true` actives, met à jour `compared_offers_json` + `product_price_cache`, et envoie `parent_price_drop_alert` en cas de baisse $\ge 10\%$ ou rupture.
- **US 6.2 (Pages Légales Alignées) :** `/cgv`, `/confidentialite` et `/mentions-legales` reflètent la Raison Individuelle suisse, la vente du Pass numérique (avec rétractation Art. L221-28 13°), la transparence affiliation/IA, l'hébergement Zurich/Francfort, Bloctel et le Médiateur de la consommation français.

---

## 6. Guide d'Exécution & Prompts Prêts à Copier dans Antigravity IDE

> **Règle d'or :** Créez une branche Git dédiée (`git checkout -b feat/v2-freemium-pass-affiliation`). Exécutez **un lot à la fois** et validez `npm run build` entre chaque lot.

---

### LOT 1 — Migration SQL Supabase & Cycle de vie RGPD

**Prompt Antigravity IDE :**
> Lis `PRD_V2_FREEMIUM_AFFILIATION.md` et `ARCHITECTURE_TECHNIQUE_ET_FONCTIONNELLE.md`. Exécute uniquement le **Lot 1 (Base de données & Suppression de compte)**.
> 1. Crée `supabase/pivot_v2_freemium_affiliation_migration.sql` (idempotent, sans supprimer les anciennes tables comptables existantes). Implémente exactement la section 4 du PRD V2 :
>    - Colonnes ajoutées sur `lists` (`is_premium`, `premium_unlocked_at`, `ai_generations_used`, `external_pot_url`, `share_shipping_on_reserve`) et `gifts` (`compared_offers_json`, `offers_updated_at`, `best_price_cents`, migration et contrainte `status` vers `available`, `reserved`, `purchased`).
>    - Nouvelles tables `gift_reservations` (avec index unique anti-doublon), `digital_sales`, `outbound_clicks` et `product_price_cache` avec leurs politiques RLS strictes.
>    - Mettre à jour les privilèges colonne `authenticated` sur `lists` pour autoriser la mise à jour de `external_pot_url` et `share_shipping_on_reserve`, tout en interdisant toute modification directe de `is_premium`, `premium_unlocked_at` et `ai_generations_used`.
>    - Les 3 RPC `SECURITY DEFINER` réservées à `service_role` : `reserve_gift_atomic`, `update_gift_reservation_atomic` et `activate_list_pass_atomic`.
> 2. Mets à jour `app/api/parent/delete-account/route.ts` pour supprimer les blocages `HTTP 409` liés aux cagnottes/bonus/conciergerie, tout en anonymisant proprement `notification_events` et en laissant `digital_sales.parent_id` passer à `NULL` (`ON DELETE SET NULL`) pour la conservation comptable 10 ans.

*Action manuelle :* Exécuter `supabase/pivot_v2_freemium_affiliation_migration.sql` dans le SQL Editor Supabase (`zfeejyzdwfvrhpkblpza`).

---

### LOT 2 — Affiliation (`/api/out`), Réservations & Stripe Direct (Pass + Pourboire)

**Prompt Antigravity IDE :**
> Lis `PRD_V2_FREEMIUM_AFFILIATION.md` et exécute uniquement le **Lot 2 (Backend : Affiliation, Réservations, Stripe Services Numériques)**. Respecte les utilitaires de `lib/security.ts`.
> 1. Crée `lib/affiliate.ts` avec `buildAffiliateUrl(rawUrl: string, merchant?: string)` : validation via `parseSafePublicUrl`, injection propre de `AFFILIATE_AMAZON_FR_TAG` sur les domaines `amazon.*`, redirection `AFFILIATE_SKIMLINKS_ID` sur les marchands tiers éligibles, ou retour URL directe propre avec le nom du réseau (`amazon` | `skimlinks` | `curated` | `direct`).
> 2. Crée `app/api/out/route.ts` (`GET /api/out?giftId=...&offerIndex=...`) : anti-Open-Redirect strict (URL lue uniquement en base Supabase), réécriture via `buildAffiliateUrl`, insertion asynchrone dans `outbound_clicks` via `after()` Next 16, redirection `302` avec `Cache-Control: no-store` et `X-Robots-Tag: noindex, nofollow`.
> 3. Crée `app/api/reservations/route.ts` :
>    - `POST` (public, rate-limit `15 / 5 min / IP`) : appelle `reserve_gift_atomic` avec un `cancelToken` généré via `crypto.randomBytes(16).toString('hex')` (stocké en SHA-256). Renvoie `{ reservationId, cancelToken, shippingAddress }` (`shippingAddress` uniquement si `lists.share_shipping_on_reserve === true`). Envoie `notifyParentGiftReserved` via `after()`.
>    - `PATCH` (accepte soit `cancelToken` invité, soit JWT Parent propriétaire via `requireAuthenticatedParent`) : appelle `update_gift_reservation_atomic` (`action: "cancel" | "mark_purchased"`).
> 4. Refactorise `lib/pricing.ts` pour exposer `LIST_PASS_PRICE_CENTS = 690` (`6,90 €`) et `GUEST_TIP_PRESETS_CENTS = [200, 400, 600]`, et retirer la logique de frais `5 % + 0,50 €`.
> 5. Refactorise `app/api/stripe/checkout/route.ts` pour gérer uniquement :
>    - `checkoutType: "list_pass"` : exige JWT Parent propriétaire de `listId`, vérifie `!list.is_premium` et `waivedWithdrawalRight === true`, crée une Stripe Checkout Session de `6,90 €` (`Pass Liste Magique — CadeauBot`) avec métadonnées `{ checkoutType: "list_pass", listId, parentId, waivedWithdrawalRight: "true" }`.
>    - `checkoutType: "guest_tip"` : public (rate-limit `15 / 5 min / IP`), montant entre `100` et `5000` centimes, crée une Stripe Checkout Session (`Soutien CadeauBot`) avec métadonnées `{ checkoutType: "guest_tip", listId, giftId }`.
> 6. Refactorise `app/api/webhooks/stripe/route.ts` : vérifie `stripe-signature`, gère `checkout.session.completed` (`list_pass` -> appelle `activate_list_pass_atomic`, puis en `after()` lance le comparateur prix sur les cadeaux `available` et envoie `notifyParentPassActivated` ; `guest_tip` -> insère dans `digital_sales`), et gère `charge.refunded` (passe `digital_sales.status = 'refunded'` et révoque `is_premium` si un pass est remboursé).
> 7. Mets à jour `lib/notifications.ts` pour ajouter `notifyParentGiftReserved`, `notifyParentPassActivated` et `notifyParentPriceDropAlert`.
> 8. Passe les routes obsolètes (`/api/parent/checkout-completion`, `/api/parent/approve-purchase`, `/api/parent/reallocate-funds`, `/api/parent/convert-gift-card`, `/api/parent/use-bonus-savings`, `/api/admin/orders/mark-ordered`) en `HTTP 410 Gone`.

---

### LOT 3 — Quotas IA & Cache Prix 24h (`/api/mock-n8n` & `/api/agent-purchase`)

**Prompt Antigravity IDE :**
> Lis `PRD_V2_FREEMIUM_AFFILIATION.md` (Section 1.4 et EPIC 1) et exécute uniquement le **Lot 3 (Garde-fous de coûts IA)**.
> 1. Mets à jour `app/api/mock-n8n/route.ts` :
>    - Accepte un `listId` optionnel (et un Bearer JWT si connecté).
>    - Si `listId` est fourni : vérifie `lists.is_premium` et `lists.ai_generations_used`. Si `!is_premium && ai_generations_used >= 2`, retourne `HTTP 402` `{ code: "PASS_REQUIRED", error: "Limite de 2 générations gratuites atteinte pour cette liste." }`. Sinon incrémente `ai_generations_used`.
>    - En mode gratuit ou visiteur anonyme ("Try-before-signup"), privilégie d'abord les suggestions qualifiées issues de `curated_catalog` avant d'appeler une recherche web externe, tout en conservant le contrat JSON de réponse attendu par `app/dashboard/nouvelle-liste/page.tsx`.
> 2. Refactorise `app/api/agent-purchase/route.ts` (et crée une fonction serveur réutilisable `lib/price-comparator.ts` pour pouvoir aussi l'appeler depuis le webhook Stripe `after()`) :
>    - Retire toute dépendance à `concierge_orders` et à la cagnotte 100 %.
>    - Vérifie la règle Freemium : si `!list.is_premium`, autorise le comparateur uniquement si la liste a `0` cadeau ayant déjà `offers_updated_at IS NOT NULL` (1 cadeau offert en aperçu gratuit) ; au-delà retourne `HTTP 402` `{ code: "PASS_REQUIRED" }`.
>    - Avant d'appeler n8n Agent 2, calcule un `cache_key` (SHA-256 du titre normalisé en minuscules sans accents) et consulte `product_price_cache`. Si une entrée existe depuis moins de `24h`, réutilise directement `offers_json` et `best_price_cents` sans appeler n8n.
>    - Sinon appelle n8n Agent 2, normalise via `buildStructuredProposal` (`lib/concierge.ts`), met à jour `product_price_cache` (upsert), sauvegarde `compared_offers_json`, `offers_updated_at` et `best_price_cents` sur `gifts`, et insère une entrée transparente dans `agent_logs`.

---

### LOT 4 — Refonte Vue Invité, Accueil & Tunnel Pourboire

**Prompt Antigravity IDE :**
> Lis `PRD_V2_FREEMIUM_AFFILIATION.md` (EPIC 3 & EPIC 4) et exécute uniquement le **Lot 4 (UI Publique & Vue Invité)**. Conserve le design system Tailwind 4, `SafeGiftImage`, `TrustBadges` et le cloisonnement strict des vues (`Navbar`, `SiteFooter`).
> 1. Mets à jour `lib/supabase.ts` (`fetchPublicGiftListBySlug`) pour charger `is_premium`, `external_pot_url`, `share_shipping_on_reserve` et pour chaque cadeau `status`, `compared_offers_json`, `offers_updated_at`, `best_price_cents` — sans jamais exposer `guest_name`, `guest_message` ni d'adresse postale.
> 2. Refactorise `components/GuestListClient.tsx` :
>    - Supprime toute jauge d'euros, presets `20/30/40/50 €`, calcul de frais `5% + 0,50€` et Waterfall.
>    - Affiche pour le cadeau sélectionné :
>      - **Bloc Comparateur IA & Achat Direct :** liste les offres de `compared_offers_json` triées par prix total croissant (ou le marchand par défaut si vide). Si `best_price_cents < price_cents`, affiche un badge vert *« Économie trouvée par l'IA : -X € »*. Chaque bouton pointe vers `/api/out?giftId=...&offerIndex=...` avec `target="_blank" rel="sponsored noopener noreferrer"`, accompagné d'une mention discrète : *« Classement par prix total. Liens partenaires affiliés sans surcoût pour vous. »*
>      - **Bloc Réservation Anti-Doublon (100 % gratuit) :** si `status === 'available'`, formulaire Prénom + mot privé optionnel -> `POST /api/reservations`. Stocke le `cancelToken` dans `localStorage` (`cadeaubot_res_<giftId>`), affiche la confirmation, l'adresse de livraison si retournée, les liens d'achat `/api/out`, et un encart facultatif et discret **« Soutenir CadeauBot »** (`2 €`, `4 €`, `6 €`, `Non merci`) appelant `POST /api/stripe/checkout` (`checkoutType: "guest_tip"`).
>      - Si `status === 'reserved'` ou `'purchased'` : badge *« Déjà réservé par un proche — zéro doublon »* + bouton vers le prochain cadeau disponible. Si `localStorage` contient le `cancelToken` de cet invité, affiche les boutons *« J'ai bien acheté ce cadeau »* (`mark_purchased`) et *« Annuler ma réservation »* (`cancel`).
>    - Si `list.is_premium && list.external_pot_url` est valide, affiche un bandeau discret en pied de liste vers la cagnotte personnelle externe des parents.
>    - Gère le retour `?tip=success` avec un message de remerciement simple.
> 3. Mets à jour `components/Navbar.tsx` (badge Invité : *"Liste gratuite • Zéro doublon"*), `app/page.tsx` et `components/GiftPotPreview.tsx` pour présenter la proposition de valeur V2 (Gratuit + Pass Liste Magique `6,90 €` + Comparateur IA + Zéro frais pour les invités).

---

### LOT 5 — Refonte Dashboard Parent, Modale Pass Liste Magique & Back-office `/admin`

**Prompt Antigravity IDE :**
> Lis `PRD_V2_FREEMIUM_AFFILIATION.md` (EPIC 2 & EPIC 5) et exécute uniquement le **Lot 5 (Dashboard Parent & Admin Analytics)**.
> 1. Crée un composant `components/UpgradePassModal.tsx` :
>    - Présente les avantages du **Pass Liste Magique (`6,90 €` TTC — paiement unique, sans abonnement)** : IA illimitée, comparateur multi-marchands sur toute la liste, alertes baisse de prix/rupture quotidiennes à 06h, lien cagnotte externe.
>    - Inclut la **case à cocher obligatoire** de renoncement au droit de rétractation numérique (Art. L221-28 13° du Code de la consommation).
>    - Au clic, appelle `POST /api/stripe/checkout` (`checkoutType: "list_pass"`, `waivedWithdrawalRight: true`) avec le JWT Parent et redirige vers Stripe Checkout.
> 2. Refactorise `components/ParentListCard.tsx`, `components/GiftDetailDrawer.tsx` et `components/GiftAgentStepper.tsx` :
>    - KPI en tête de liste : `X / Y cadeaux réservés ou offerts`, statut du Pass (`Gratuit` avec bouton *« Passer au Pass Liste Magique (6,90 €) »* ou badge doré `Pass Liste Magique actif`), et gestion du retour `?pass=success`.
>    - Paramètres rapides de la liste : case `share_shipping_on_reserve` et champ `external_pot_url` (verrouillé avec bouton upgrade si `!is_premium`).
>    - Dans `GiftDetailDrawer.tsx` :
>      - Si `available` : affiche les offres comparées + bouton *« Comparer / Actualiser les prix (IA) »* (appelle `/api/agent-purchase`, ouvre `UpgradePassModal` si `402 PASS_REQUIRED`) + journal `agent_logs`.
>      - Si `reserved` ou `purchased` : affiche le prénom de l'invité et son message privé issus de `gift_reservations`, + bouton *« Libérer ce cadeau »* (`PATCH /api/reservations`).
>    - Dans `app/dashboard/nouvelle-liste/page.tsx` : rends l'adresse de livraison **facultative** lors de la publication et gère la réponse `402 PASS_REQUIRED` sur `/api/mock-n8n` en proposant le Pass.
> 3. Refactorise `app/api/admin/overview/route.ts`, `app/api/admin/export-csv/route.ts` et `components/AdminBackofficeClient.tsx` :
>    - Garde intacte l'authentification triple barrière (`lib/admin-auth.ts`) et l'onglet **Notifications email** existant.
>    - Remplace les onglets conciergerie/Stripe cagnotte par :
>      - **Onglet 1 — Revenus & Pass (`digital_sales`) :** CA Pass Liste Magique, CA Pourboires invités, frais Stripe nets, taux de conversion listes gratuites → Pass, export CSV sécurisé (anti-injection formule).
>      - **Onglet 2 — Affiliation & Clics (`outbound_clicks` + `gift_reservations`) :** volume de clics sortants 7j/30j par marchand et par réseau affilié, taux de réservation des listes, export CSV.

---

### LOT 6 — Pages Légales V2 & Adaptation n8n (Pré-Go-Live)

**Prompt Antigravity IDE :**
> Lis `PRD_V2_FREEMIUM_AFFILIATION.md` (Section 2) et mets à jour `app/cgv/page.tsx`, `app/confidentialite/page.tsx`, `app/mentions-legales/page.tsx` et `lib/legal-config.ts` pour refléter strictement le modèle V2 :
> - Éditeur : Raison individuelle de droit suisse (`CadeauBot - [Nom]`), avec mention de non-inscription au Registre du commerce sous le seuil légal suisse tant que applicable.
> - CGV : suppression totale du mandat d'achat conciergerie, des frais 5%, du Waterfall et des cartes-cadeaux ; ajout des conditions du **Pass Liste Magique (6,90 € TTC paiement unique)**, du pourboire facultatif, de l'exclusion du droit de rétractation après exécution immédiate du contenu numérique (Art. L221-28 13°), de la transparence affiliation/classement des offres (Art. L111-7), de l'absence de responsabilité sur les ventes conclues chez les marchands tiers, et de la clause Médiateur de la consommation français (variable `NEXT_PUBLIC_LEGAL_MEDIATOR_*`).
> - Confidentialité : double cadre **RGPD (CNIL)** & **nLPD (PFPDT)**, hébergement exact (**Supabase Zurich**, **n8n Francfort**, **Vercel US DPF**, **Stripe Europe**, **Google Gemini API payante sans entraînement**), mention **Bloctel** (Art. L223-2), et suppression autonome immédiate du compte.

**Action manuelle dans n8n (`https://n8n.srv1311088.hstgr.cloud`) :**
1. Dans la tâche Cron 06h (`task_xC9kntALepH7PQEn`) de l'Agent 2 (`6mkGyPF254pERQzq`), modifier la requête Supabase pour filtrer uniquement les cadeaux `status = 'available'` dont la liste jointe a `is_premium = true` et `event_date >= current_date - 7 days`.
2. Mettre à jour `gifts.compared_offers_json`, `gifts.best_price_cents`, `gifts.offers_updated_at` et `product_price_cache` à la fin du passage, puis déclencher le workflow e-mail `n0sQPUWLy7TLaotv` si baisse de prix $\ge 10\%$ ou rupture détectée.

---

## 7. Variables d'Environnement Cibles (`.env.local` & Vercel)

```env
# Conservées
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
STRIPE_SECRET_KEY=...            # Uniquement pour Pass Liste Magique & Pourboires
STRIPE_WEBHOOK_SECRET=...
N8N_CURATION_WEBHOOK_URL=...
N8N_PURCHASE_AGENT_WEBHOOK_URL=...
N8N_NOTIFICATIONS_WEBHOOK_URL=...
N8N_WEBHOOK_SECRET=...
ADMIN_EMAILS=...
ADMIN_PASSCODE=...
NEXT_PUBLIC_APP_URL=https://cadeaubot.fr

# Nouvelles (Affiliation & Légal Suisse -> France)
AFFILIATE_AMAZON_FR_TAG=votretag-21
AFFILIATE_SKIMLINKS_ID=votre_id_skimlinks
NEXT_PUBLIC_LEGAL_ENTITY_NAME="CadeauBot — [Votre Prénom Nom]"
NEXT_PUBLIC_LEGAL_FORM="Raison individuelle (droit suisse)"
NEXT_PUBLIC_LEGAL_ADDRESS="[Votre adresse complète en Suisse]"
NEXT_PUBLIC_LEGAL_DIRECTOR="[Votre Prénom Nom]"
NEXT_PUBLIC_LEGAL_CONTACT_EMAIL="contact@cadeaubot.fr"
NEXT_PUBLIC_LEGAL_MEDIATOR_NAME="[Nom du médiateur français agréé]"
NEXT_PUBLIC_LEGAL_MEDIATOR_URL="[URL du médiateur]"
```

## 8. Checklist QA de Validation Finale (Go-Live)

- [ ] **Coût IA contrôlé :** En mode gratuit, le 3e appel à `/api/mock-n8n` et le 2e appel à `/api/agent-purchase` retournent bien `402 PASS_REQUIRED` et ouvrent `UpgradePassModal`.
- [ ] **Cache 24h actif :** Comparer le même jouet sur deux listes différentes en moins de 24h n'émet qu'un seul appel n8n (vérifier les logs d'exécution n8n).
- [ ] **Tunnel Pass Stripe :** Impossible de cliquer « Payer 6,90 € » sans cocher le renoncement au droit de rétractation ; après paiement test Stripe, `lists.is_premium` passe à `true`, `digital_sales` contient la ligne, le comparateur se lance en `after()` et l'e-mail arrive.
- [ ] **Anti-doublon & Anti-Open-Redirect :** Deux réservations simultanées sur un cadeau n'en acceptent qu'une ; `/api/out` ignore toute URL passée en paramètre et logue bien dans `outbound_clicks`.
- [ ] **Confidentialité Invité :** Aucune fuite de `guest_name`, `guest_message` ou adresse postale dans la réponse réseau de `/liste/[slug]` en mode déconnecté.
- [ ] **Build Production :** `npm run build` passe à 0 erreur TypeScript/Next 16 (`cacheComponents: true`).