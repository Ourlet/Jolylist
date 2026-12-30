# Kits Sociaux Multi-Plateformes — Pages P0 (30 décembre 2026)

> [!IMPORTANT]
> Tous les carrousels respectent strictement les contraintes Satori (`/api/growth/render-slide`) : **zéro emoji** dans `badge`, `title`, `subtitle` et `pillCta`, `badge` ≤ 22 car., `title` ≤ 48 car., `subtitle` ≤ 85 car., `pillCta` ≤ 42 car., et un `photoQuery` anglais unique par slide.

---

## Kit 1 — Comparatif : Jolylist vs MesEnvies vs Kadolog

- **Page cible :** `/comparatif-liste-cadeaux-universelle`
- **UTM TikTok :** `https://www.jolylist.com/comparatif-liste-cadeaux-universelle?utm_source=tiktok&utm_campaign=seo_recycle`
- **UTM Instagram :** `https://www.jolylist.com/comparatif-liste-cadeaux-universelle?utm_source=instagram&utm_campaign=seo_recycle`
- **UTM Facebook :** `https://www.jolylist.com/comparatif-liste-cadeaux-universelle?utm_source=facebook&utm_campaign=seo_recycle`

### Script vidéo TikTok / Reels (~28 s)
- **Hook (0–3 s) :** « Tu hésites entre MesEnvies, Kadolog et Jolylist pour ta liste de cadeaux ? Voici la vraie différence en 20 secondes. »
- **Point 1 (3–10 s) :** « MesEnvies, c'est la valeur sûre historique en France. Interface classique, mais efficace et libre. »
- **Point 2 (10–18 s) :** « Kadolog est top en Belgique si tu veux une cagnotte par carte intégrée, avec des options parfois payantes. »
- **Point 3 (18–25 s) :** « Jolylist, c'est pensé pour FR, CH et BE : zéro compte invité, et 0 % de frais grâce au virement direct SEPA, Wero ou TWINT. »
- **CTA (25–28 s) :** « Le tableau comparatif neutre est sur jolylist.com, lien en bio. »

### JSON Carrousel 5 slides (prêt pour `growth_creatives`)
```json
{
  "format": "tiktok_carousel",
  "angle": "comparatif_neutre",
  "title": "Jolylist vs MesEnvies vs Kadolog : le match honnete",
  "caption": "Choisir sa liste de cadeaux entre MesEnvies, Kadolog et Jolylist depend surtout d'un critere : cagnotte par carte ou virement direct a 0 % de frais. Retrouve notre tableau comparatif neutre (FR, CH, BE) sur jolylist.com. Et toi, qu'est-ce qui compte le plus pour ta famille ?",
  "hashtags": ["#listecadeaux", "#listenaissance", "#parentalite", "#astuceparents", "#jolylist"],
  "target_url": "https://www.jolylist.com/comparatif-liste-cadeaux-universelle?utm_source=instagram&utm_campaign=seo_recycle",
  "slides": [
    {
      "badge": "COMPARATIF 2026",
      "title": "Quelle liste de cadeaux choisir ?",
      "subtitle": "Jolylist vs MesEnvies vs Kadolog : la verite sans langue de bois.",
      "pillCta": "FR / CH / BE • 3 options",
      "photoQuery": "parents planning gift list warm desk"
    },
    {
      "badge": "MESENVIES",
      "title": "La reference historique francaise",
      "subtitle": "Multi-boutiques et flexible, mais une interface un peu plus classique.",
      "pillCta": "",
      "photoQuery": "minimalist notebook coffee cozy table"
    },
    {
      "badge": "KADOLOG",
      "title": "Forte en Belgique avec cagnotte carte",
      "subtitle": "Parfaite pour les services et la seconde main, options parfois payantes.",
      "pillCta": "",
      "photoQuery": "neutral linen baby room warm light"
    },
    {
      "badge": "JOLYLIST",
      "title": "Zero compte invite, 0 % de frais",
      "subtitle": "Virement direct SEPA, Wero ou TWINT sans cagnotte bloquee.",
      "pillCta": "",
      "photoQuery": "happy family opening wrapped gift"
    },
    {
      "badge": "TABLEAU COMPLET",
      "title": "Compare les 8 criteres en 1 min",
      "subtitle": "Gratuit pour demarrer, pense pour la France, la Suisse et la Belgique.",
      "pillCta": "jolylist.com • Lien en bio",
      "photoQuery": "wooden toys warm aesthetic shelf"
    }
  ]
}
```

### Post Facebook court
> « Parents en France, Suisse ou Belgique : vous avez utilisé quel site pour votre dernière liste de naissance ou d'anniversaire (MesEnvies, Kadolog, Milirose, autre) ? On vient de publier un comparatif neutre entre les 3 approches — notamment quand une cagnotte par carte a du sens face au virement direct à 0 % de frais : https://www.jolylist.com/comparatif-liste-cadeaux-universelle?utm_source=facebook&utm_campaign=seo_recycle »

---

## Kit 2 — Participations sans frais de cagnotte (SEPA, Wero, TWINT)

- **Page cible :** `/liste-cadeaux-sans-frais-cagnotte`
- **UTM TikTok :** `https://www.jolylist.com/liste-cadeaux-sans-frais-cagnotte?utm_source=tiktok&utm_campaign=seo_recycle`
- **UTM Instagram :** `https://www.jolylist.com/liste-cadeaux-sans-frais-cagnotte?utm_source=instagram&utm_campaign=seo_recycle`
- **UTM Facebook :** `https://www.jolylist.com/liste-cadeaux-sans-frais-cagnotte?utm_source=facebook&utm_campaign=seo_recycle`

### Script vidéo TikTok / Reels (~25 s)
- **Hook (0–3 s) :** « Sur 1 200 € collectés pour une poussette, une cagnotte à 4 % te coûte 48 €. Pourquoi laisser partir ça ? »
- **Point 1 (3–10 s) :** « L'astuce simple : pas de cagnotte intermédiaire qui bloque l'argent. »
- **Point 2 (10–18 s) :** « Tes proches déclarent leur participation en 1 clic sans compte, puis envoient par Wero ou SEPA en France/Belgique, ou TWINT en Suisse. »
- **Point 3 (18–22 s) :** « Résultat : 0 % de commission et tout arrive direct sur ton compte. »
- **CTA (22–25 s) :** « Le guide complet est sur jolylist.com, lien en bio. »

### JSON Carrousel 5 slides (prêt pour `growth_creatives`)
```json
{
  "format": "tiktok_carousel",
  "angle": "zero_frais_wero_twint",
  "title": "0 % de frais sur les cadeaux a plusieurs",
  "caption": "Pourquoi payer 3 a 4 % de frais de cagnotte quand tes proches peuvent te virer directement via SEPA, Wero ou TWINT ? Decouvre la methode en 4 etapes sur jolylist.com. Tu preferes la cagnotte carte ou le virement direct en famille ?",
  "hashtags": ["#sansfrais", "#cadeauenfant", "#budgetfamille", "#listenaissance", "#jolylist"],
  "target_url": "https://www.jolylist.com/liste-cadeaux-sans-frais-cagnotte?utm_source=instagram&utm_campaign=seo_recycle",
  "slides": [
    {
      "badge": "ASTUCE BUDGET",
      "title": "Arrete les frais de cagnotte",
      "subtitle": "Sur 1 200 EUR/CHF, 4 % representent 48 EUR/CHF perdus.",
      "pillCta": "Virement direct • 0 % frais",
      "photoQuery": "kraft wrapped gift ribbon cozy"
    },
    {
      "badge": "FRANCE",
      "title": "Wero ou virement SEPA direct",
      "subtitle": "Tes proches envoient en 30 secondes depuis leur app bancaire.",
      "pillCta": "",
      "photoQuery": "smartphone coffee table morning light"
    },
    {
      "badge": "SUISSE",
      "title": "TWINT ou QR-facture CHF",
      "subtitle": "Gratuit entre particuliers, zero conversion de devise.",
      "pillCta": "",
      "photoQuery": "alpine cozy home wooden interior"
    },
    {
      "badge": "BELGIQUE",
      "title": "SEPA instantane ou Payconiq",
      "subtitle": "Zéro compte a creer pour les grands-parents et amis.",
      "pillCta": "",
      "photoQuery": "family dinner table warm celebration"
    },
    {
      "badge": "0 % COMMISSION",
      "title": "Garde 100 % pour le cadeau",
      "subtitle": "Jolylist n'encaisse pas l'argent : tout va sur ton compte.",
      "pillCta": "jolylist.com • Lien en bio",
      "photoQuery": "kids bicycle gift ribbon outdoor"
    }
  ]
}
```

### Post Facebook court
> « Quand la famille se cotise pour un gros cadeau (vélo, poussette, lit), vous passez par une cagnotte en ligne ou par virement direct (Wero / SEPA / TWINT) ? Voici comment éviter les 3 à 4 % de frais en gardant une liste claire pour tout le monde : https://www.jolylist.com/liste-cadeaux-sans-frais-cagnotte?utm_source=facebook&utm_campaign=seo_recycle »

---

## Kit 3 — Modèle liste de naissance minimaliste (15 essentiels)

- **Page cible :** `/liste-naissance-minimaliste`
- **UTM TikTok :** `https://www.jolylist.com/liste-naissance-minimaliste?utm_source=tiktok&utm_campaign=seo_recycle`
- **UTM Instagram :** `https://www.jolylist.com/liste-naissance-minimaliste?utm_source=instagram&utm_campaign=seo_recycle`
- **UTM Facebook :** `https://www.jolylist.com/liste-naissance-minimaliste?utm_source=facebook&utm_campaign=seo_recycle`

### Script vidéo TikTok / Reels (~25 s)
- **Hook (0–3 s) :** « Tu prépares ta liste de naissance et tout le monde te dit d'acheter 40 trucs ? En vrai, 15 essentiels suffisent pour les 6 premiers mois. »
- **Point 1 (3–10 s) :** « Tu peux rayer direct le chauffe-biberon, la poubelle à recharges et le parc rigide. »
- **Point 2 (10–18 s) :** « Garde 5 petits prix sous 25 € / CHF, 5 moyens entre 25 et 60, et 5 gros équipements à offrir à plusieurs. »
- **Point 3 (18–22 s) :** « Ajoute même de la seconde main, sauf le matelas et le siège-auto. »
- **CTA (22–25 s) :** « Le modèle complet est dispo gratuitement sur jolylist.com, lien en bio. »

### JSON Carrousel 5 slides (prêt pour `growth_creatives`)
```json
{
  "format": "tiktok_carousel",
  "angle": "naissance_minimaliste",
  "title": "Liste de naissance : 15 essentiels suffisent",
  "caption": "Pas besoin de 40 objets pour accueillir bebe. Voici notre modele minimaliste en 15 essentiels classes par budget (EUR / CHF) et la checklist des 6 achats a rayer sans regret. Lequel rajouterais-tu absolument a ta liste ?",
  "hashtags": ["#listenaissance", "#minimalisme", "#futursparents", "#bebe", "#jolylist"],
  "target_url": "https://www.jolylist.com/liste-naissance-minimaliste?utm_source=instagram&utm_campaign=seo_recycle",
  "slides": [
    {
      "badge": "NAISSANCE FR/CH/BE",
      "title": "15 essentiels suffisent vraiment",
      "subtitle": "Le modele minimaliste sans encombrer ton salon ni payer de frais.",
      "pillCta": "Modele complet • jolylist.com",
      "photoQuery": "minimalist baby nursery wooden crib"
    },
    {
      "badge": "MOINS DE 25 EUR/CHF",
      "title": "5 petits indispensables utiles",
      "subtitle": "Langes coton bio, thermometres, cape de bain, livre et dentition.",
      "pillCta": "",
      "photoQuery": "folded organic cotton baby blankets"
    },
    {
      "badge": "PLUS DE 60 EUR/CHF",
      "title": "5 gros achats a offrir ensemble",
      "subtitle": "Siege-auto i-Size, portage, lit evolutif, poussette, chaise haute.",
      "pillCta": "",
      "photoQuery": "neutral baby stroller morning walk"
    },
    {
      "badge": "ANTI-SUPERFLU",
      "title": "Ce que tu peux rayer sans regret",
      "subtitle": "Chauffe-biberon, poubelle a recharges, sterilisateur et tour de lit.",
      "pillCta": "",
      "photoQuery": "bright tidy minimalist living room"
    },
    {
      "badge": "GRATUIT • 0 % FRAIS",
      "title": "Cree ta liste en 2 minutes",
      "subtitle": "Zero compte invite. Virement direct SEPA, Wero ou TWINT.",
      "pillCta": "jolylist.com • Lien en bio",
      "photoQuery": "baby tiny feet warm blanket"
    }
  ]
}
```

### Post Facebook court
> « Parents et futurs parents : s'il ne fallait garder que 3 articles vraiment indispensables sur une liste de naissance (et 1 achat totalement inutile à rayer direct), vous choisiriez lesquels ? On vient de publier notre modèle minimaliste en 15 essentiels (classé par budget € / CHF) : https://www.jolylist.com/liste-naissance-minimaliste?utm_source=facebook&utm_campaign=seo_recycle »
