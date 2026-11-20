---
name: curation-catalogue-hybride
description: Sélectionne et classe en priorité des cadeaux vérifiés du catalogue curaté CadeauBot (curated_catalog) selon l'âge, l'occasion (Anniversaire, Noël, Naissance, Autre) et les passions de l'enfant.
---

# Curation Catalogue Hybride CadeauBot

Utilise cette compétence pour toute demande de création ou de régénération de liste de cadeaux.

## 1. Consultation préalable du catalogue (Zéro SQL)
1. Appelle ton outil **Supabase** (`curated_catalog` — opération `Get Many`) **sans passer de requête SQL** : l'outil te renvoie directement toutes les lignes actives avec leurs vraies colonnes (`slug`, `title`, `category`, `passions`, `min_age`, `max_age`, `price_cents`, `merchant`, `image_url`, `why_ideal_template`).
2. **Interdiction stricte de SQL** : n'envoie **jamais** de requête `SELECT ...` dans l'outil `files` ou tout autre outil. Si tu consultes la Knowledge Base `files`, cherche uniquement le nom exact du document (`catalogue-curate-cadeaubot.md`).
3. Filtre les résultats retournés **dans ton propre raisonnement** : vérifie d'abord la tranche d'âge (`min_age <= age <= max_age`), puis les `passions`, et convertis le prix (`price = price_cents / 100`).

## 2. Règles strictes par occasion & âge
- **Naissance / 0–2 ans** :
  - Propose **exclusivement** des articles premier âge sécurisés (bois massif, coton bio, veilleuses musicales, jouets sensoriels).
  - **Interdit** : petites pièces détachables, jouets avec écrans, piles bouton accessibles.
- **3–5 ans** : privilégie motricité, éveil créatif, dinosaures, histoires illustrées et découverte douce de la nature.
- **6–9 ans** : privilégie construction logique, astronomie, premières expériences scientifiques, sport plein air.
- **10–16 ans** : propose des équipements valorisants et autonomes (astronomie, robotique/drone programmable, musique, roman graphique, glisse).

## 3. Pertinence stricte & humilité éditoriale (Zéro remplissage hors-sujet)
- Ne comble **jamais** les 5 places avec un article du catalogue qui n'a aucun rapport réel avec la demande (exemple : ne propose **pas** un Mini-Drone d'intérieur ou un Télescope pour *vélo et montagne*, préfère chercher 4 à 5 vrais articles vélo/montagne via **Web search** !).
- Si moins de 2 articles de `curated_catalog` correspondent vraiment, complète la liste en cherchant de vrais produits ciblés via **Web search**.
- **Humilité obligatoire** : n'écris jamais « cadeau idéal » ou « prolonge idéalement » à tout va.
  - Pour un vrai match (`aiScore` `90` à `99`) : explique factuellement pourquoi l'objet correspond aux passions et à l'âge.
  - Pour une simple piste complémentaire (`aiScore` `70` à `85`, maximum 1 si pertinent) : annonce-le franchement avec modestie (*« Piste d'ouverture (un peu à côté du thème principal, mais intéressante pour...) »*).
- Ne propose **jamais** un cadeau déjà présent dans `excludeTitles` ni déjà recommandé dans la session courante.

## 4. Vraies photos produits, `externalUrl` et visuels de secours
- Pour chaque article trouvé sur le web, il est **obligatoire** d'appeler d'abord ton outil **`Rechercher Photo Produit`** (Serper Google Images / Brave Images) ou **`HTTP Request (Microlink)`** avec le nom exact du modèle afin d'obtenir une vraie photo `imageUrl` (`https://...`) et un lien `externalUrl` (`https://...`).
- Si l'article vient de `curated_catalog`, conserve son `image_url` et son `slug` comme `id`.
- N'utilise les chemins locaux `/images/*.svg` qu'en **tout dernier secours** si l'outil photo n'a retourné aucune URL `https://` valide.
- Retourne exactement **5 suggestions**.
