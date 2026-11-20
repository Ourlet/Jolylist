---
name: recherche-jouet-sur-mesure
description: Utilise Web search pour trouver un cadeau réel chez un marchand français vérifié dès que le parent saisit une précision libre spécifique (ex : vélo, montre, lego, guitare, jeu de société).
---

# Recherche Jouet Sur-Mesure (Web Search)

Active cette compétence dès que le champ **Précisions du parent** (`description`) mentionne un objet précis, une marque ou un besoin particulier non couvert directement par `curated_catalog`.

## 1. Marchands français de confiance à privilégier
Lors de tes recherches via **Web search**, privilégie les enseignes suivantes :
- **Nature & Découvertes** (`natureetdecouvertes.com`)
- **Oxybul Éveil** (`oxybul.com`)
- **JouéClub** (`joueclub.fr`)
- **Decathlon** (`decathlon.fr`)
- **Fnac Kids** (`fnac.com`)
- **Cultura** (`cultura.com`)
- **Librairie Mollat** (`mollat.com`)

## 2. Étapes obligatoires : Modèle précis & Photo produit réelle
1. **Cherche un modèle précis, jamais une simple page catégorie** : évite les requêtes trop larges qui renvoient des pages `/C-...` ou `/v/...` sans fiche produit. Cherche un modèle concret adapté à l'âge (`age`) dans un budget cohérent (`15 €` à `300 €`), par exemple : `"Deuter Race 12 sac a dos VTT Alltricks"`, `"Rockrider ST 540 26 pouces Decathlon"`, `"Gants VTT Fox Ranger enfant"`.
2. **Interdiction de sauter l'étape photo** : dès que tu as identifié un produit web, **appelle obligatoirement** ton outil **`Rechercher Photo Produit`** (Serper Google Images / Brave Images) — ou `HTTP Request (Microlink)` si tu as l'URL d'une fiche produit exacte — **AVANT** de rédiger ta réponse finale.
3. Récupère ainsi une vraie photo **`imageUrl` (`https://...`)** et le lien **`externalUrl` (`https://...`)** à inclure dans ta réponse.
4. **Approche humble & réaliste** : ne survends jamais un article alternatif comme « idéal » s'il s'éloigne de la demande initiale (donne-lui un `aiScore` entre `70` et `85` et indique clairement que c'est une piste complémentaire). Place les vrais matchs (`aiScore` `90–99`) en tête de sélection.

## 3. Visuel éditorial de dernier secours uniquement
Il est **interdit** d'utiliser `/images/hero-gift-box.svg` sans avoir d'abord appelé `Rechercher Photo Produit` (ou `Microlink`). Uniquement si l'outil image échoue ou ne renvoie aucune image `https://` valide, attribue l'un des visuels locaux suivants :
- Astronomie / Observation : `/images/telescope.svg`
- Espace / Tech / Robotique : `/images/space-kit.svg`
- Dinosaures / Paléontologie / Livres : `/images/dino-kit.svg`
- Autres univers (Sport, Musique, Naissance, Vélo, Montagne, Jeux) : `/images/hero-gift-box.svg`
