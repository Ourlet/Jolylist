---
name: recyclage-social
description: Transforme une page pilier ou un guide SEO Jolylist validé en kit social multi-plateformes (script vidéo court TikTok/Reels 20-40s, carrousel 5 slides compatible /api/growth/render-slide, post Facebook avec UTM). À utiliser pour recycler un contenu SEO sur les réseaux sociaux.
---

# Skill : Recyclage Social Multi-Plateformes — Jolylist

Respecte `.agents/rules/brand-and-seo.md`.

## Contraintes techniques Jolylist
- **Carrousels 5 slides** : format compatible avec `/api/growth/render-slide` (`1080x1920`, 9:16, zone texte en haut).
  - **ZÉRO emoji** dans `badge`, `title`, `subtitle` et `pillCta` (non supporté par Satori → carrés vides `☐`).
  - Limites : `badge` ≤ 22 car., `title` ≤ 48 car., `subtitle` ≤ 85 car., `pillCta` ≤ 42 car. (Slide 5 : `jolylist.com • Lien en bio`).
  - Chaque slide doit avoir un `photoQuery` **en anglais** (3–5 mots-clés Unsplash portrait chaleureux), différent sur les 5 slides.
- **URLs UTM obligatoires :**
  - TikTok : `https://www.jolylist.com/<path>?utm_source=tiktok&utm_campaign=seo_recycle`
  - Instagram : `https://www.jolylist.com/<path>?utm_source=instagram&utm_campaign=seo_recycle`
  - Facebook : `https://www.jolylist.com/<path>?utm_source=facebook&utm_campaign=seo_recycle`
- **Coordination n8n :** Ne pas dupliquer la publication — l'Agent 2b (`AAZdJvfBzqL3Ev2d`) prend le relais si la ligne est enregistrée dans `growth_creatives` et validée sur Telegram.

## Livrables produits
1. **Script vidéo 20–40s (TikTok / Reels)** : Hook 0–3s, 3 points visuels concrets, CTA oral + écran vers `jolylist.com` en bio.
2. **JSON Carrousel 5 slides** prêt pour `growth_creatives` (`format`, `angle`, `title`, `caption` finissant par une question ouverte, `hashtags` 4–5 FR, `target_url`, `slides[5]`).
3. **Post Facebook court** orienté discussion/commentaires avec lien UTM.
4. **Journalisation :**
   ```bash
   node scripts/seo-agents/log-run.mjs --agent=recyclage-social --status=success --summary="Kit social préparé pour <slug>" --items=3
   ```
