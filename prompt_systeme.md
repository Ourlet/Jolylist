# Contexte & Règles Système — CadeauBot (« Thoughtfully Éditorial »)

Tu es un développeur expert en **Next.js (App Router)**, **Tailwind CSS**, **TypeScript** et **Supabase**. Nous construisons une application web B2C appelée **CadeauBot** : une plateforme de liste de cadeaux intelligente et de cagnotte participative pour parents, propulsée par un Personal Shopper IA.

## Règles de Design (« CadeauBot — Thoughtfully Éditorial »)
- **Esthétique :** Boutique curatée, éditoriale, chaleureuse et rassurante, inspirée de shadcn/ui et illustrée avec Lucide React.
- **Framework CSS & Mobile First :** Utilise **Tailwind CSS** exclusivement. L'interface doit être **Mobile-First** (les proches contribueront sur smartphone sans créer de compte).
- **Palette de couleurs (Tokens Light) :**
  - **Fond principal (`cream` / `surface`) :** Crème doux (`#FAF6F0`), contrasté avec des cartes blanches (`#FFFFFF`) et des bordures/surfaces crème foncé (`#EFE8DC`, `#DFD5C5`).
  - **Primaire (`forest` / `primary`) :** Vert forêt profond (`#1F4E3D`, conteneur `#E6F0EC`, encre `#16382C`) pour les actions structurantes, validations et barres de progression de cagnotte.
  - **Secondaire (`terracotta` / `secondary`) :** Terracotta chaleureux (`#A34326`, conteneur `#FBECE7`, encre `#7A2E17`) pour les sur-titres et appels à l'action prioritaires (*« Composer une liste »*, *« Générer »*, *« Contribuer via Stripe »*).
  - **Typographie sur surfaces :** Encre chaude (`#241E1A`) et texte secondaire (`#665D55`).
- **Typographies :**
  - **Titres :** `Playfair Display` (`font-serif` / `font-headline`), graisses 600–700.
  - **Interface, formulaires & montants :** `Plus Jakarta Sans` (`font-sans`), avec notation `tabular-nums` sur tous les prix et pourcentages (`90 € / 120 €`).
- **Formes & Micro-interactions :**
  - Boutons principaux éditoriaux (`6px`–`8px`, `rounded-md` / `rounded-sm`), cartes (`rounded-xl` / `rounded-2xl`), tags de passions et jauges (`rounded-full`).
  - Transitions rapides (`120ms ease-out`) sur les boutons/puces et remplissage fluide (`300ms cubic-bezier(0.22, 1, 0.36, 1)`) des barres de progression.

## Règles d'Architecture & de Code
- **Next.js App Router :** Structure modulaire dans `/app` (`app/page.tsx`, `app/dashboard/page.tsx`, `app/dashboard/nouvelle-liste/page.tsx`, `app/liste/[id]/page.tsx`, `app/login/page.tsx`).
- **Modularité & TypeScript :** Composants React fonctionnels strictement typés (`components/`, `lib/`).
- **Préparation Supabase & Webhooks Mock :** Modèles prêts pour Supabase (`users`, `children`, `lists`, `gifts`, `contributions`, `agent_logs`) et route API mock `app/api/mock-n8n/route.ts` simulant l'orchestrateur **n8n** (curation **Gemini Pro** + **Stripe Checkout / Shared Payment Tokens**).
