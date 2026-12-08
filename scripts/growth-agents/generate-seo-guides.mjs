#!/usr/bin/env node
/**
 * Jolylist — Agent SEO « Idées cadeaux »
 * Génère des guides éditoriaux structurés via Gemini et les enregistre dans `public.seo_gift_guides`.
 *
 * Exemples :
 *   node scripts/growth-agents/generate-seo-guides.mjs --limit=1 --dry-run
 *   node scripts/growth-agents/generate-seo-guides.mjs --limit=15
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

function loadEnvFiles() {
  for (const filename of [".env.local", ".env"]) {
    const filePath = path.join(REPO_ROOT, filename);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env) || !process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

function parseCliArgs(argv) {
  const args = {
    limit: 5,
    dryRun: false,
    force: false,
  };

  for (const raw of argv) {
    if (raw === "--dry-run") {
      args.dryRun = true;
    } else if (raw === "--force") {
      args.force = true;
    } else if (raw.startsWith("--limit=")) {
      const n = Number.parseInt(raw.slice("--limit=".length), 10);
      if (Number.isInteger(n) && n >= 1 && n <= 50) {
        args.limit = n;
      }
    }
  }
  return args;
}

function sanitizeText(raw, maxLen) {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

const FORBIDDEN_SWISS_RE = /\b(?:chf|twint|suisse|romande|gen[èe]ve|lausanne|zurich)\b/i;
const FORBIDDEN_PROMO_RE = /\b(?:promo\s*-?\d+%|prix\s+barr[ée]|sold[ée]\s+[àa]|offre\s+flash)\b/i;

function assertCleanFrenchCopy(text, fieldName) {
  if (FORBIDDEN_SWISS_RE.test(text)) {
    throw new Error(`Contenu hors périmètre France détecté dans ${fieldName}.`);
  }
  if (FORBIDDEN_PROMO_RE.test(text)) {
    throw new Error(`Faux prix promotionnel détecté dans ${fieldName}.`);
  }
}

async function generateGuideWithGemini(topic, apiKey, model) {
  const systemInstruction = [
    "Tu es le rédacteur éditorial expert de Jolylist (plateforme française de listes de cadeaux sans doublon).",
    "Rédige un guide d'idées cadeaux naturel, concret, utile pour des parents en France.",
    "RÈGLES STRICTES :",
    "1. Langue et marché : français de France uniquement, prix indicatifs en euros (€). JAMAIS de mention de la Suisse, des CHF ou de TWINT.",
    "2. Honnêteté & conformité Amazon : n'invente JAMAIS d'URL, ne cite jamais de faux prix barrés ni de fausses promotions. Donne uniquement un entier `estimatedPriceEur` réaliste et indicatif.",
    "3. Idées concrètes : exactement 8 idées de cadeaux réels avec des marques connues disponibles en France (ex: LEGO, Ravensburger, Janod, Djeco, Playmobil, Nathan, Decathlon, Brio, Lunii, Clementoni, Kapla, Moulin Roty, VTech, Nintendo).",
    "4. Conseils & FAQ : exactement 3 ou 4 conseils pratiques courts (`tips`) et exactement 3 questions/réponses naturelles (`faq`) adaptées aux recherches Google.",
    "5. `searchQuery` : courte requête produit propre (marque + modèle) sans URL ni nom de site.",
  ].join("\n");

  const userPrompt = JSON.stringify({
    slug: topic.slug,
    occasion: topic.occasion,
    ageRange: topic.ageRange,
    theme: topic.theme,
    targetKeyword: topic.targetKeyword,
    angle: topic.angle,
  });

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      signal: AbortSignal.timeout(35_000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.55,
          maxOutputTokens: 3200,
          ...(model.startsWith("gemini-2.5")
            ? { thinkingConfig: { thinkingBudget: 0 } }
            : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              title: { type: "STRING" },
              metaDescription: { type: "STRING" },
              h1: { type: "STRING" },
              intro: { type: "STRING" },
              tips: {
                type: "ARRAY",
                items: { type: "STRING" },
              },
              giftIdeas: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    title: { type: "STRING" },
                    brand: { type: "STRING" },
                    category: { type: "STRING" },
                    estimatedPriceEur: { type: "INTEGER" },
                    whyIdeal: { type: "STRING" },
                    searchQuery: { type: "STRING" },
                  },
                  required: [
                    "title",
                    "brand",
                    "category",
                    "estimatedPriceEur",
                    "whyIdeal",
                    "searchQuery",
                  ],
                },
              },
              faq: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    question: { type: "STRING" },
                    answer: { type: "STRING" },
                  },
                  required: ["question", "answer"],
                },
              },
            },
            required: [
              "title",
              "metaDescription",
              "h1",
              "intro",
              "tips",
              "giftIdeas",
              "faq",
            ],
          },
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 220)}`);
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Réponse Gemini vide.");
  }

  const parsed = JSON.parse(rawText);
  const title = sanitizeText(parsed.title, 90);
  const metaDescription = sanitizeText(parsed.metaDescription, 175);
  const h1 = sanitizeText(parsed.h1, 110);
  const intro = sanitizeText(parsed.intro, 600);

  if (!title || !metaDescription || !h1 || !intro) {
    throw new Error("Champs éditoriaux principaux manquants.");
  }
  assertCleanFrenchCopy(`${title} ${metaDescription} ${h1} ${intro}`, "header");

  const tips = (Array.isArray(parsed.tips) ? parsed.tips : [])
    .map((t) => sanitizeText(t, 260))
    .filter(Boolean)
    .slice(0, 4);

  const giftIdeas = (Array.isArray(parsed.giftIdeas) ? parsed.giftIdeas : [])
    .map((idea) => {
      const ideaTitle = sanitizeText(idea?.title, 120);
      const brand = sanitizeText(idea?.brand, 60) || "Marque reconnue";
      const category = sanitizeText(idea?.category, 60) || "Jeux & Jouets";
      const whyIdeal = sanitizeText(idea?.whyIdeal, 280);
      const searchQuery =
        sanitizeText(idea?.searchQuery, 90) || `${brand} ${ideaTitle}`.slice(0, 90);
      const priceNum = Number(idea?.estimatedPriceEur);
      const estimatedPriceEur =
        Number.isFinite(priceNum) && priceNum >= 5 && priceNum <= 400
          ? Math.round(priceNum)
          : 25;

      assertCleanFrenchCopy(`${ideaTitle} ${whyIdeal}`, "giftIdeas");

      return {
        title: ideaTitle,
        brand,
        category,
        estimatedPriceEur,
        whyIdeal,
        searchQuery,
      };
    })
    .filter((g) => g.title && g.whyIdeal)
    .slice(0, 8);

  if (giftIdeas.length < 6) {
    throw new Error(`Trop peu d'idées valides (${giftIdeas.length}).`);
  }

  const faq = (Array.isArray(parsed.faq) ? parsed.faq : [])
    .map((item) => ({
      question: sanitizeText(item?.question, 180),
      answer: sanitizeText(item?.answer, 420),
    }))
    .filter((item) => item.question && item.answer)
    .slice(0, 4);

  return {
    slug: topic.slug,
    title,
    meta_description: metaDescription,
    h1,
    intro,
    occasion: topic.occasion,
    age_range: topic.ageRange,
    theme: topic.theme || null,
    tips,
    gift_ideas: giftIdeas,
    faq,
    published: true,
    updated_at: new Date().toISOString(),
  };
}

async function createSupabaseAdmin(dryRun) {
  if (dryRun) return null;
  const supabaseUrl = (
    process.env.SUPABASE_URL ??
    process.env.NEXT_PUBLIC_SUPABASE_URL ??
    ""
  ).trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "SUPABASE_URL (ou NEXT_PUBLIC_SUPABASE_URL) et SUPABASE_SERVICE_ROLE_KEY requis hors mode --dry-run."
    );
  }

  const { createClient } = await import("@supabase/supabase-js");
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function main() {
  loadEnvFiles();
  const args = parseCliArgs(process.argv.slice(2));

  const geminiApiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  const hasGeminiKey = Boolean(
    geminiApiKey && !geminiApiKey.includes("votre-cle")
  );
  if (!hasGeminiKey && !args.dryRun) {
    throw new Error("Variable GEMINI_API_KEY manquante ou invalide.");
  }
  const model = (process.env.GEMINI_MODEL ?? "gemini-2.5-flash").trim();

  const topicsPath = path.join(__dirname, "seo-topics.json");
  const allTopics = JSON.parse(fs.readFileSync(topicsPath, "utf8"));
  if (!Array.isArray(allTopics) || allTopics.length === 0) {
    throw new Error("seo-topics.json est vide ou invalide.");
  }
  const supabase = await createSupabaseAdmin(args.dryRun);

  let existingSlugs = new Set();
  if (!args.dryRun && !args.force && supabase) {
    const { data, error } = await supabase
      .from("seo_gift_guides")
      .select("slug");
    if (error) {
      throw new Error(
        `Impossible de lire public.seo_gift_guides (la migration 20261207_seo_gift_guides.sql est-elle appliquée ?) : ${error.message}`
      );
    }
    existingSlugs = new Set((data ?? []).map((row) => row.slug));
  }

  const pendingTopics = allTopics
    .filter((t) => args.force || !existingSlugs.has(t.slug))
    .slice(0, args.limit);

  if (args.dryRun && !hasGeminiKey) {
    console.log(
      JSON.stringify(
        {
          mode: "dry-run-config-check",
          totalTopicsConfigured: allTopics.length,
          requestedLimit: args.limit,
          selectedTopics: pendingTopics,
          geminiStatus:
            "GEMINI_API_KEY absente de l'environnement local (.env.local). Renseignez GEMINI_API_KEY (ou exécutez sur le VPS / via vercel env pull) pour prévisualiser ou générer le JSON Gemini.",
        },
        null,
        2
      )
    );
    return;
  }

  if (pendingTopics.length === 0) {
    console.log(
      JSON.stringify(
        {
          mode: args.dryRun ? "dry-run" : "live",
          message: "Tous les sujets SEO sont déjà présents dans Supabase.",
          totalTopics: allTopics.length,
        },
        null,
        2
      )
    );
    return;
  }

  const generated = [];
  const errors = [];

  for (const topic of pendingTopics) {
    try {
      const guide = await generateGuideWithGemini(topic, geminiApiKey, model);
      if (!args.dryRun && supabase) {
        const { error: upsertErr } = await supabase
          .from("seo_gift_guides")
          .upsert(guide, { onConflict: "slug" });
        if (upsertErr) {
          throw new Error(`Upsert ${topic.slug} : ${upsertErr.message}`);
        }
      }
      generated.push(guide);
    } catch (err) {
      errors.push({
        slug: topic.slug,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  console.log(
    JSON.stringify(
      {
        mode: args.dryRun ? "dry-run" : "live",
        model,
        requestedLimit: args.limit,
        processedCount: pendingTopics.length,
        succeededCount: generated.length,
        errors,
        ...(args.dryRun
          ? { guides: generated }
          : { slugs: generated.map((g) => g.slug) }),
      },
      null,
      2
    )
  );

  if (generated.length === 0 && errors.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(
    "[generate-seo-guides] Échec :",
    err instanceof Error ? err.message : String(err)
  );
  process.exit(1);
});
