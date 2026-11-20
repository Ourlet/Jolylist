---
name: verification-prix-stock-marchand
description: Vérifie la fiche produit, compare systématiquement les prix TTC chez 2 à 3 marchands francophones via Web search et assure la veille quotidienne des baisses >= 10 % sur les cadeaux en financement.
---

# Vérification Prix & Comparaison Multi-Marchands (CadeauBot)

Applique cette compétence dans deux cas : lorsqu'une cagnotte cadeau atteint **100 %** (Mode 1), ou lors de la **veille quotidienne automatique de 6h00** (Mode 2).

## Mode 1 — Cagnotte à 100 % (comparaison multi-marchands obligatoire)
1. **Contrôle de la fiche d'origine :** Si `externalUrl` est fournie, appelle d'abord ton outil `HTTP Request` (Microlink) sur cette URL pour vérifier que la page répond (`HTTP 200`) et relever le prix affiché.
2. **Comparaison multi-marchands OBLIGATOIRE :** MÊME si l'`externalUrl` répond `HTTP 200` et est déjà sous le budget collecté (`priceEuros`), tu DOIS lancer au moins **2 recherches `Web search`** pour comparer le prix TTC (frais de port standard inclus si applicable) et la disponibilité en stock chez **2 à 3 marchands francophones fiables** (Decathlon, Alltricks, Fnac, Galaxus, Boulanger, Nature & Découvertes, Cultura, Oxybul, JouéClub, Amazon).
3. **Sélection du meilleur prix en stock :** Retiens l'offre vérifiée **en stock la moins chère** (`verifiedMerchant`, `verifiedPriceEuros`) et calcule `savingsEuros = max(0, round(priceEuros - verifiedPriceEuros, 2))`.
4. **Transparence EU AI Act :** Cite **explicitement** dans `agentLogDetail` les marchands et les prix comparés (ex. « Comparé : Alltricks 229,99 €, Fnac 249,99 €, Decathlon 249,99 € — Alltricks retenu »).
5. **Gestion des ruptures :** Si le marchand initial est en rupture, retiens l'alternative en stock la moins chère ; si aucun marchand fiable n'a de stock, retourne `stockConfirmed: false` avec explication claire.

## Mode 2 — Veille quotidienne automatique (Schedule 6h00)
1. Appelle sans aucun paramètre SQL `Lire Cadeaux En Financement` (`public.gifts` où `status = 'funding'`) et `Lire Logs Recents` (`public.agent_logs`, 20 dernières entrées) afin d'éviter toute alerte en doublon.
2. Sélectionne au maximum les **5 cadeaux les plus récents** en cours de financement (en priorisant ceux ayant une `external_url` ou un nom de modèle précis). Calcule le budget cible en euros : `budgetEur = price_cents / 100`.
3. Pour chaque cadeau analysé, vérifie l'`external_url` via `HTTP Request` (si présente) et lance une recherche `Web search` multi-marchands pour relever le meilleur prix TTC vérifié (`bestPriceEur`).
4. **Alerte baisse de prix `>= 10 %` :** Si `(budgetEur - bestPriceEur) / budgetEur >= 0.10` ET qu'aucune alerte récente similaire n'existe déjà dans `Lire Logs Recents` pour ce `gift_id`, crée une ligne dans `agent_logs` via `Supabase` avec :
   - `status`: `"active"`
   - `title`: `"Baisse de prix (-X %) : <title>"`
   - `detail`: détail des marchands comparés, ancien prix (`budgetEur`), nouveau prix (`bestPriceEur`), économie potentielle et URL marchande vérifiée
   - `badge`: `"Alerte Prix • -X %"`
5. **Alerte rupture ou hausse `>= 15 %` :** Si le cadeau est en rupture généralisée ou a augmenté de `>= 15 %` sans alerte existante pour ce `gift_id`, logue via `Supabase` avec `status: "warning"` et `badge: "Alerte Stock / Prix"`.
6. **Zéro invention :** Ne cite JAMAIS un prix ou un marchand qui n'a pas été lu dans les retours de `HTTP Request` ou `Web search` du tour courant.
