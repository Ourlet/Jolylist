import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

function daysSince(dateIso) {
  const ms = Date.parse(String(dateIso || ""));
  if (!Number.isFinite(ms)) return 999;
  return Math.max(0, Math.floor((Date.now() - ms) / (24 * 60 * 60 * 1000)));
}

function evaluateGuides(guides) {
  let missingProductLinks = 0;
  let missingImages = 0;
  let staleGuides = 0;
  let titleTooLong = 0;
  let metaOutOfRange = 0;
  let missingFaq = 0;
  let totalIdeas = 0;

  const flaggedGuides = [];

  for (const g of guides) {
    const issues = [];
    const titleLen = String(g.title || "").trim().length;
    const metaLen = String(g.meta_description || "").trim().length;
    const ideas = Array.isArray(g.gift_ideas) ? g.gift_ideas : [];
    const faq = Array.isArray(g.faq) ? g.faq : [];
    const ageDays = daysSince(g.updated_at || g.created_at);

    totalIdeas += ideas.length;
    let gMissingLinks = 0;
    let gMissingImgs = 0;

    for (const idea of ideas) {
      if (!idea || typeof idea !== "object") continue;
      if (!idea.productUrl || typeof idea.productUrl !== "string" || !idea.productUrl.startsWith("https://")) {
        gMissingLinks += 1;
      }
      if (!idea.imageUrl || typeof idea.imageUrl !== "string" || !idea.imageUrl.startsWith("https://")) {
        gMissingImgs += 1;
      }
    }

    missingProductLinks += gMissingLinks;
    missingImages += gMissingImgs;

    if (titleLen > 65) {
      titleTooLong += 1;
      issues.push(`Titre long (${titleLen} car.)`);
    }
    if (metaLen < 110 || metaLen > 165) {
      metaOutOfRange += 1;
      issues.push(`Meta desc (${metaLen} car.)`);
    }
    if (gMissingLinks > 0) {
      issues.push(`${gMissingLinks}/${ideas.length} liens manquants`);
    }
    if (gMissingImgs > 0) {
      issues.push(`${gMissingImgs}/${ideas.length} images manquantes`);
    }
    if (faq.length === 0) {
      missingFaq += 1;
      issues.push("FAQ absente");
    }
    if (ageDays > 60) {
      staleGuides += 1;
      issues.push(`À rafraîchir (${ageDays} j)`);
    }

    if (issues.length > 0) {
      flaggedGuides.push({
        slug: g.slug,
        title: g.title,
        ageDays,
        issues,
      });
    }
  }

  const publishedCount = guides.filter((g) => g.published === true).length;
  const maxPenaltyCheck = Math.max(1, guides.length);
  const linkRatioOk = totalIdeas > 0 ? (totalIdeas - missingProductLinks) / totalIdeas : 1;
  const imageRatioOk = totalIdeas > 0 ? (totalIdeas - missingImages) / totalIdeas : 1;
  const metaRatioOk = (maxPenaltyCheck - metaOutOfRange) / maxPenaltyCheck;
  const titleRatioOk = (maxPenaltyCheck - titleTooLong) / maxPenaltyCheck;
  const faqRatioOk = (maxPenaltyCheck - missingFaq) / maxPenaltyCheck;
  const freshRatioOk = (maxPenaltyCheck - staleGuides) / maxPenaltyCheck;

  const healthScore = Math.round(
    linkRatioOk * 30 +
      imageRatioOk * 20 +
      metaRatioOk * 15 +
      titleRatioOk * 10 +
      faqRatioOk * 10 +
      freshRatioOk * 15
  );

  return {
    totalGuides: guides.length,
    publishedCount,
    totalIdeas,
    missingProductLinks,
    missingImages,
    staleGuides,
    titleTooLong,
    metaOutOfRange,
    missingFaq,
    healthScore: Math.max(0, Math.min(100, healthScore)),
    flaggedGuides: flaggedGuides.slice(0, 15),
  };
}

async function main() {
  loadEnvLocal();
  const dryRun = process.argv.includes("--dry-run");

  const requiredFiles = [
    "app/sitemap.ts",
    "app/robots.ts",
    "app/idees-cadeaux/page.tsx",
    "app/idees-cadeaux/[slug]/page.tsx",
  ];
  const fileChecks = {};
  let missingCoreFiles = 0;
  for (const rel of requiredFiles) {
    const exists = fs.existsSync(path.resolve(process.cwd(), rel));
    fileChecks[rel] = exists;
    if (!exists) missingCoreFiles += 1;
  }

  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceKey) {
    console.error("Variables NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquantes.");
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const [guidesRes, backlogRes] = await Promise.all([
    supabase
      .from("seo_gift_guides")
      .select("id, slug, title, meta_description, gift_ideas, faq, published, created_at, updated_at")
      .order("updated_at", { ascending: false }),
    supabase.from("seo_content_backlog").select("id, status"),
  ]);

  if (guidesRes.error) {
    console.error("Erreur lecture seo_gift_guides :", guidesRes.error.message);
    process.exit(1);
  }

  const guides = guidesRes.data || [];
  const report = evaluateGuides(guides);
  const backlogCount = (backlogRes.data || []).length;
  const status =
    missingCoreFiles > 0 || report.healthScore < 60
      ? "warning"
      : "success";

  const summary = `Audit SEO T0 : score ${report.healthScore}/100 sur ${report.publishedCount} guide(s) publié(s), ${report.missingProductLinks} lien(s) manquant(s), ${report.missingImages} image(s) manquante(s), ${report.staleGuides} > 60 j, ${backlogCount} sujet(s) en backlog.`;

  const metrics = {
    health_score: report.healthScore,
    total_guides: report.totalGuides,
    published_guides: report.publishedCount,
    total_ideas: report.totalIdeas,
    missing_product_links: report.missingProductLinks,
    missing_images: report.missingImages,
    stale_guides: report.staleGuides,
    title_too_long: report.titleTooLong,
    meta_out_of_range: report.metaOutOfRange,
    missing_faq: report.missingFaq,
    backlog_count: backlogCount,
    core_files: fileChecks,
  };

  console.log("=== AUDIT SEO TECHNIQUE JOLYLIST ===");
  console.log(summary);
  console.log("Fichiers cœur :", JSON.stringify(fileChecks));
  if (report.flaggedGuides.length > 0) {
    console.log("Guides avec points d'attention (top 10) :");
    for (const fg of report.flaggedGuides.slice(0, 10)) {
      console.log(` - ${fg.slug} : ${fg.issues.join(" | ")}`);
    }
  }

  if (dryRun) {
    console.log("[dry-run] Run non enregistré dans seo_agent_runs.");
    return;
  }

  const { data, error } = await supabase
    .from("seo_agent_runs")
    .insert({
      agent_slug: "seo-tech-audit",
      agent_source: "script",
      status,
      summary,
      items_processed: report.totalGuides,
      metrics,
      artifacts: report.flaggedGuides.slice(0, 10).map((fg) => ({
        slug: fg.slug,
        issues: fg.issues,
      })),
    })
    .select("id, created_at, status")
    .single();

  if (error) {
    console.error("Erreur enregistrement run :", error.message);
    process.exit(1);
  }

  console.log("Audit enregistré dans seo_agent_runs :", JSON.stringify(data));
}

main().catch((err) => {
  console.error("Erreur fatale audit-seo-tech.mjs :", err);
  process.exit(1);
});
