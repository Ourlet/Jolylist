# Gabarit Next.js 16 — Page Pilier SEO/GEO Jolylist

Points techniques obligatoires dans ce dépôt (`next@16.4.6`, `cacheComponents: true`) :

1. **Emplacement :**
   - Guides idées cadeaux FR (données Supabase) : `/idees-cadeaux/[slug]` via table `public.seo_gift_guides`.
   - Pages piliers / comparatifs / modèles statiques : dossier dédié sous `app/` (ex. `app/liste-naissance-minimaliste/page.tsx`) + entrée ajoutée dans `app/sitemap.ts` et `allow` dans `app/robots.ts` si nécessaire.
2. **Metadata :**
   - Utiliser `LEGAL_CONFIG.appUrl` depuis `@/lib/legal-config` pour `alternates.canonical` et `openGraph.url`.
   - `title` ≤ 60 car., `description` entre 140 et 155 car., un seul `<h1>`.
3. **Cache Components (`cacheComponents: true`) :**
   - Ne jamais exporter `runtime` ni `dynamic`.
   - Pour les pages dynamiques avec `params`, typer `params: Promise<{ slug: string }>` et appeler `await params` (et `await connection()` si lecture dynamique en direct).
4. **JSON-LD sécurisé (anti-XSS) :**
   ```ts
   function serializeJsonLd(payload: unknown): string {
     return JSON.stringify(payload).replace(/</g, "\\u003c");
   }
   ```
   Injecter dans `<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(...) }} />`.
5. **CTA principal cohérent :**
   - Lien vers `/dashboard/nouvelle-liste` (ou pré-rempli via `?prefillTitle=...&prefillAge=...&prefillOccasion=...`).
6. **Charte visuelle :**
   - Utiliser les tokens Tailwind existants de Jolylist (`bg-cream`, `bg-white`, `border-cream-dark`, `text-ink`, `text-muted`, `bg-forest`, `text-terracotta`, `font-serif`).
