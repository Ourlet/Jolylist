# Workflows n8n — Jolylist

Instance : `https://n8n.srv1311088.hstgr.cloud`

Ce dossier ne duplique plus les anciens exports JSON V1. Les workflows actifs sont gérés directement sur l'instance n8n :

| ID Workflow | Nom | Rôle dans Jolylist | État |
| :--- | :--- | :--- | :--- |
| `hNLKAupkDskWabVP` | **Personal Shopper IA** | Filet de secours de `lib/product-sourcing.ts` via webhook (`/api/mock-n8n`) si le sourcing principal ne retourne aucun résultat. | **Actif** |
| `UHZx8MnWdsyzaJH3` | **Jolylist — Sync Catalogue Awin (Prêt Phase B)** | Synchronisation nocturne (03h30) des flux CSV Awin vers `public.affiliate_products` sur Supabase. | **Inactif (prêt Phase B)** |
| `n0sQPUWLy7TLaotv` | **Notifications Email** | Envoi des notifications e-mail aux parents lors des réservations et participations invités. | **Actif** |
