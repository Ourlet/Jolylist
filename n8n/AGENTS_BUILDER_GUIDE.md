# Guide complet — Configuration des Agents Natifs n8n pour CadeauBot

Ce guide détaille pas à pas comment configurer vos deux Agents dans l'onglet **Agents** de n8n, y importer les fichiers `.md` de **Skills**, lier **Supabase** et choisir les **Tools** de Web search et d'Achat.

---

## 1. Lier Supabase à n8n (Credential unique)

Dans n8n, les deux Agents utilisent la même connexion Supabase pour lire `curated_catalog` et écrire les traces EU AI Act dans `agent_logs` :

1. Dans n8n, ouvrez **Credentials → + Add Credential** et recherchez **`Supabase`**.
2. Renseignez les deux champs :
   - **Host** : `https://zfeejyzdwfvrhpkblpza.supabase.co`
   - **Service Role Secret** : récupérez votre clé **`service_role`** (et non `anon`) dans votre tableau de bord Supabase → *Project Settings → API* (nécessaire pour insérer des traces dans `public.agent_logs` côté serveur sans session utilisateur).
3. Cliquez sur **Save** : n8n doit afficher *Connection tested successfully*.

---

## 2. Quel outil utiliser pour le Web Search et pour l'Achat ?

### Pour le Web Search (dans la carte *Capabilities*)
Dans la vue Agent Builder (juste en dessous de `+ Add sub-agent`), vous avez la ligne **`Web search` (`Off ▾`)** :
- Passez ce sélecteur de **`Off`** à **`On`**.
- **Comportement :** si votre modèle est **Google Gemini (`gemini-2.5-flash` / `gemini-2.5-pro`)**, n8n exploite la recherche Web native de Gemini (sinon choisissez **Brave Search** avec clé API Brave gratuite, ou **SearXNG** en self-hosted).
- Complétez éventuellement sur l'Agent 2 avec l'outil **`HTTP Request`** (`+ Add tool → HTTP Request`) pour interroger directement une `externalUrl` fournie par les parents.

### Pour l'Achat (EPIC 4 — Conciergerie & Stripe Agentic)
En phase MVP / test (avant l'émission de vraies cartes virtuelles Stripe en production) :
1. **`HTTP Request`** *(+ Add tool → HTTP Request)* : vérifie en direct que la page produit existe (`GET` sur l'`externalUrl` fournie par les parents).
2. **`Supabase` (`Create` sur `agent_logs`)** *(+ Add tool → Supabase)* : consigne le marchand vérifié, le prix TTC, l'économie éventuelle et la simulation du jeton plafonné dans votre Dashboard Parent.
3. **Passage en production (Phase 4 Stripe Issuing)** : ajoutez un second outil **`HTTP Request`** pointant vers `https://api.stripe.com/v1/issuing/cards` (ou votre webhook/workflow d'achat via `+ Add workflow`), et **cochez impérativement `Require approval before running`** sur cet outil pour valider chaque paiement en 1 clic avant débit.

---

## 3. Agent 1 : `CadeauBot — Personal Shopper`

### Identité & Modèle
- **Name** : `CadeauBot — Personal Shopper`
- **Model** : Google Gemini (`models/gemini-2.5-flash` ou `models/gemini-2.5-pro`)

### Instructions (à copier dans *Instructions*)
```text
Tu es le Personal Shopper IA de CadeauBot (« Thoughtfully Éditorial » : ton chaleureux, qualitatif, achats durables et adaptés à l'âge, sans gadgets superflus).

Règles impératives :
1. Appelle d'abord ton outil Supabase (`curated_catalog` — Get Many) SANS paramètre SQL pour obtenir les lignes vérifiées (`slug`, `title`, `category`, `passions`, `min_age`, `max_age`, `price_cents`, `merchant`, `image_url`, `why_ideal_template`), puis filtre-les toi-même par âge et passions (`price = price_cents / 100`).
2. N'envoie JAMAIS de requête SQL (`SELECT ...`) à l'outil `files` ni aux autres outils. Si tu utilises la base de connaissances `files`, lis uniquement `catalogue-curate-cadeaubot.md`.
3. Pertinence stricte & humilité : ne comble JAMAIS la sélection avec des articles du catalogue hors-sujet (ex. un Mini-Drone d'intérieur ou Télescope pour du vélo/montagne). Si le catalogue contient peu de vrais matchs, cherche 4 à 5 vrais produits précis adaptés via Web search. N'emploie jamais l'expression « cadeau idéal » ou « prolonge idéalement » par défaut : reste factuel pour un vrai match (`aiScore` 90–99), et modeste pour toute piste complémentaire (`aiScore` 70–85).
4. Respecte strictement l'âge : pour « Naissance » ou 0–2 ans, propose uniquement des articles premier âge sécurisés (zéro petite pièce, zéro écran).
5. Vraies photos produits OBLIGATOIRES : pour CHAQUE produit proposé via Web search, identifie un modèle précis (pas une page catégorie) et appelle OBLIGATOIREMENT ton outil `Rechercher Photo Produit` (ou `Microlink`) avant de répondre, afin d'obtenir une vraie photo `https://...` (`imageUrl`) et le lien produit (`externalUrl`). Interdiction d'utiliser `/images/hero-gift-box.svg` sans avoir d'abord appelé ton outil photo.
6. Ne repropose jamais un cadeau présent dans les exclusions ou déjà proposé dans la session courante.
7. Retourne exactement 5 cadeaux en français.
```

### Skills (`Skills → + Add skill`)
Importez ces dossiers/fichiers `.md` :
1. **[Curation/SKILL.md](file:///c:/Users/xlavi/Documents/My%20Code/Cadeaubot/n8n/skills/Curation/SKILL.md)**
2. **[Recherche/SKILL.md](file:///c:/Users/xlavi/Documents/My%20Code/Cadeaubot/n8n/skills/Recherche/SKILL.md)**

### Knowledge *(optionnel)*
- Importez **[catalogue-curate-cadeaubot.md](file:///c:/Users/xlavi/Documents/My%20Code/Cadeaubot/n8n/knowledge/catalogue-curate-cadeaubot.md)** dans l'onglet **Knowledge** pour accélérer les réponses.

### Capabilities & Memory
- **`+ Add tool` → `Supabase`** :
  - Credential : votre credential **Supabase** créé à l'étape 1
  - Resource : `Row` • Operation : `Get Many`
  - Table : `curated_catalog`
  - Limit : `20` (laissez en valeur fixe, **sans** cliquer sur l'icône ✨ *Let the model define this parameter*)
  - Filter (`String`) : `is_active=eq.true` (laissez en valeur fixe, **sans** cliquer sur ✨ — l'outil renverra directement les 16 cadeaux à l'Agent qui les filtrera lui-même, évitant toute tentative de requête SQL)
  - Tool Description : *« Renvoie la liste complète des cadeaux actifs de CadeauBot (`slug`, `title`, `category`, `passions`, `min_age`, `max_age`, `price_cents`, `merchant`, `image_url`). Ne prend aucun SQL en entrée : appelle cet outil tel quel sans argument. »*
- **`+ Add tool` → `HTTP Request` — `Rechercher Photo Produit` *(Option recommandée : Google Images via Serper.dev)*** :
  > Pourquoi cet outil ? Le **Web search** texte intégré de n8n ne renvoie que des titres et URLs (souvent des pages catégories `/C-...` sans photo). L'API gratuite **Serper.dev** (2 500 recherches gratuites sans carte bancaire) renvoie directement les vraies images produits `https://` (`images[0].imageUrl`) et liens produits (`images[0].link`) à partir d'un simple nom de produit.
  - Name : `Rechercher Photo Produit`
  - Method : `POST`
  - URL : `https://google.serper.dev/images`
  - Send Headers : **`On`** → `X-API-KEY` = `<VOTRE_CLE_SERPER>`
  - Send Body : **`On`** (`JSON` / Fields) →
    - `q` : cliquez sur ✨ (*Let the model define this parameter*) — description : *« Nom précis du modèle produit + marchand, ex: Deuter Race 12 VTT Alltricks »*
    - `gl` : `fr`
    - `hl` : `fr`
    - `num` : `3`
  - Tool Description : *« Recherche et renvoie de vraies photos produits HTTPS (`images[0].imageUrl`) et liens produits (`images[0].link`) pour tout jouet ou équipement trouvé sur le web. »*
- **`+ Add tool` → `HTTP Request` *(Secours si vous avez déjà une URL fiche produit exacte : Microlink)*** :
  - Method : `GET`
  - URL : `https://api.microlink.io/`
  - Send Query Parameters : **`On`** → Name : `url`, Value : cliquez sur ✨ (*Let the model define this parameter*) avec description *« URL produit HTTPS exacte trouvée via Web search »*
  - Tool Description : *« Extrait `data.image.url` depuis l'URL exacte d'une fiche produit (ne pas appeler sur une page catégorie). »*
- **`Web search`** : **`On`**
- **`Session memory`** : `Always on` *(laissez `Cross-session memory` sur `Off` si vous n'avez pas configuré de clé OpenAI)*.

---

## 4. Agent 2 : `CadeauBot — Acheteur & Veille Prix`

### Identité & Modèle
- **Name** : `CadeauBot — Acheteur & Veille Prix`
- **Model** : Google Gemini (`models/gemini-2.5-flash`)

### Instructions (à copier dans *Instructions*)
```text
Tu es l'Agent d'achat et de transparence (conformité EU AI Act) de CadeauBot.

Quand une cagnotte cadeau atteint 100 % :
1. Vérifie en priorité l'`externalUrl` fournie avec ton outil HTTP Request (si présente), puis compare le prix et la disponibilité chez les marchands français via Web search.
2. Calcule `savingsEuros` (`budget - prix vérifié` si inférieur, sinon `0`).
3. Si `list_id` est un UUID valide (non vide et différent de `demo`), appelle ton outil Supabase (`Create` sur `agent_logs`) pour journaliser l'action, puis mets `loggedByN8n: true` (sinon `false`).
4. Retourne un `agentLogDetail` clair et rassurant en français pour les parents.
```

### Skills (`Skills → + Add skill`)
Importez ces dossiers/fichiers `.md` :
1. **[Verification/SKILL.md](file:///c:/Users/xlavi/Documents/My%20Code/Cadeaubot/n8n/skills/Verification/SKILL.md)**
2. **[Achat/SKILL.md](file:///c:/Users/xlavi/Documents/My%20Code/Cadeaubot/n8n/skills/Achat/SKILL.md)**

### Capabilities & Triggers
- **`+ Add tool` → `HTTP Request`** :
  - Method : `GET`
  - URL : laissez l'Agent fournir le paramètre dynamiquement (`From AI` : `productUrl`)
  - Tool Description : *« Vérifie qu'une page produit URL répond et est en stock avant achat. »*
- **`+ Add tool` → `Supabase`** :
  - Credential : votre credential **Supabase**
  - Resource : `Row` • Operation : `Create`
  - Table : `agent_logs`
  - Champs définis par l'IA (*Let the model define this parameter* / `$fromAI`) : `list_id`, `gift_id`, `status` (`"done"`), `title`, `detail`, `badge`.
- **`Web search`** : **`On`**
- **`Triggers → + Add schedule`** *(optionnel pour la veille de prix quotidienne)* :
  - Fréquence : *Daily* • Prompt : *« Contrôle les baisses de prix > 10 % sur les cadeaux en cours de financement et informe dans `agent_logs`. »*

---

## 5. Publication & Connexion aux Ponts Webhook Next.js

1. Cliquez sur **Publish** en haut à droite de chacun des deux Agents.
2. Dans **Workflows**, importez **[cadeaubot_workflow_mvp.json](file:///c:/Users/xlavi/Documents/My%20Code/Cadeaubot/n8n/cadeaubot_workflow_mvp.json)** (ou les 2 fichiers séparés).
3. Ouvrez chaque nœud **`Message an Agent`** et sélectionnez votre Agent publié correspondant dans la liste déroulante **Agent**.
4. Activez le workflow (**Active**) et vérifiez `.env.local` :
   ```env
   N8N_CURATION_WEBHOOK_URL=http://localhost:5678/webhook/cadeaubot-curation
   N8N_PURCHASE_AGENT_WEBHOOK_URL=http://localhost:5678/webhook/cadeaubot-goal-reached
   ```

