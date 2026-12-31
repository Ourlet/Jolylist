import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdminFromRequest } from "@/lib/admin-auth";
import { isUuid, sanitizePromptText } from "@/lib/security";
import { jsonNoStore, slugifyFrench } from "@/lib/utils";

const DAY_MS = 24 * 60 * 60 * 1000;

interface AgentCatalogEntry {
  slug: string;
  name: string;
  source: "antigravity" | "n8n";
  phase: "P0" | "P1" | "P2";
  mission: string;
  command: string;
  workflowId?: string;
}

const AGENTS_CATALOG: AgentCatalogEntry[] = [
  {
    slug: "seo-tech-audit",
    name: "Audit SEO Technique",
    source: "antigravity",
    phase: "P0",
    mission:
      "Audite Next.js, méta, JSON-LD, liens/images marchands, fraîcheur et sitemap/robots.",
    command: "/seo-tech-audit",
  },
  {
    slug: "veille-tendances-concurrence",
    name: "Veille Tendances & Concurrence",
    source: "antigravity",
    phase: "P0",
    mission:
      "Surveille MesEnvies, Kadolog, ListeDeCadeaux, Milirose, Amazon et alimente le backlog.",
    command: "/veille-tendances-concurrence",
  },
  {
    slug: "redaction-seo-geo",
    name: "Rédaction SEO / GEO",
    source: "antigravity",
    phase: "P0",
    mission:
      "Rédige des guides, modèles et comparatifs Answer-First avec tableaux, FAQ et JSON-LD.",
    command: "/redaction-seo-geo",
  },
  {
    slug: "recyclage-social",
    name: "Recyclage Social",
    source: "antigravity",
    phase: "P0",
    mission:
      "Décline chaque page pilier en script vidéo 20–40s, carrousel 5 slides et post Facebook UTM.",
    command: "/recyclage-social",
  },
  {
    slug: "audit-geo-llm",
    name: "Audit GEO & LLM",
    source: "antigravity",
    phase: "P1",
    mission:
      "Mesure la part de voix de Jolylist sur 24 requêtes tests (Google Mode IA, ChatGPT, Perplexity).",
    command: "/audit-geo-llm",
  },
  {
    slug: "veille-communautes",
    name: "Veille Communautés",
    source: "antigravity",
    phase: "P1",
    mission:
      "Prépare des réponses utiles 90/10 sur Reddit FR/CH/BE et forums (validation manuelle).",
    command: "/veille-communautes",
  },
  {
    slug: "fraicheur-maillage",
    name: "Fraîcheur & Maillage",
    source: "antigravity",
    phase: "P2",
    mission:
      "Actualise mensuellement les guides > 60 jours, liens cassés et maillage interne.",
    command: "/fraicheur-maillage",
  },
  {
    slug: "n8n-n1-radar",
    name: "[SEO] N1 — Radar Tendances, Actu & Concurrence",
    source: "n8n",
    phase: "P0",
    mission:
      "Collecte Google Trends FR/CH, Google News et médias T0 (lundi 07h30 CET), filtre anti-cannibalisation et propose max 2 sujets/semaine sur SEO Studio.",
    command: "seo_content_backlog",
    workflowId: "x4l5LFY0SK05g8iG",
  },
  {
    slug: "n8n-n2-producteur",
    name: "[SEO] N2 — Routeur SEO Studio & Producteur Guides",
    source: "n8n",
    phase: "P0",
    mission:
      "Routeur Telegram SEO Studio (N1/N2) : produit les brouillons Supabase + kit social (N3 inline), envoie les prompts piliers et publie en prod avec revalidation.",
    command: "seo_gift_guides",
    workflowId: "fErHhpBpf5gGVoIX",
  },
  {
    slug: "n8n-agent-3-seo-guides",
    name: "[SEO] N3 — Backfill Liens & Images Guides (Agent 3b)",
    source: "n8n",
    phase: "P0",
    mission:
      "Enrichit les URLs marchands vérifiées (hors Amazon) et images produits des guides SEO dans seo_gift_guides (24/24 validé).",
    command: "seo_gift_guides",
    workflowId: "FcPLfDUOoBQetMmA",
  },
  {
    slug: "n8n-n4-communautes",
    name: "[GEO] N4 — Veille Communautés FR/CH/BE",
    source: "n8n",
    phase: "P1",
    mission:
      "Détecte les posts Reddit FR/CH/BE et forums (mar/jeu 09h00 CET) via Serper et envoie des brouillons 90/10 sur GEO veille (copier-coller manuel, 0 autopost).",
    command: "growth_opportunities",
    workflowId: "LTJ1Bzq4WTWc1Mub",
  },
  {
    slug: "n8n-n5-sentinelle",
    name: "[SEO] N5 — Sentinelle Santé SEO & Récap Hebdo",
    source: "n8n",
    phase: "P1",
    mission:
      "Contrôle le sitemap prod, les guides et les runs (dimanche 18h00 CET) puis envoie un récap compact sur SEO Studio.",
    command: "seo_agent_runs",
    workflowId: "bC2VO9eBIVJqKtYj",
  },
  {
    slug: "n8n-agent-2-creatives",
    name: "[GROWTH] Agent 2 — Carrousels TikTok & Pinterest",
    source: "n8n",
    phase: "P0",
    mission:
      "Génère 5 slides 9:16 via Unsplash + Satori et les envoie chaque jour à 17h sur le bot growth.",
    command: "growth_creatives",
    workflowId: "prfeZC43PUyEcjgH",
  },
  {
    slug: "n8n-agent-2b-facebook",
    name: "[GROWTH] Agent 2b — Facebook Cadeaux Publisher",
    source: "n8n",
    phase: "P0",
    mission:
      "3 posts Facebook/semaine (Mar Guide, Jeu Actu, Dim Audit), visuel Satori 4:5, zéro lien dans le corps, 1er commentaire UTM et validation 1-clic Telegram growth -> Meta Graph API v22.0.",
    command: "seo_agent_runs",
    workflowId: "AAZdJvfBzqL3Ev2d",
  },
  {
    slug: "n8n-agent-4-prospection",
    name: "[PROSPECTION] Agent 4a / 4b — Prospection Blogs",
    source: "n8n",
    phase: "P1",
    mission:
      "Crée des brouillons Gmail / DM personnalisés pour blogs et créatrices + relances J+3 via le bot Prospection.",
    command: "growth_prospects",
    workflowId: "Br72XmlBcwU4DKb7",
  },
  {
    slug: "n8n-agent-5-radar-social",
    name: "[RADAR] Agent 5 — Radar Social TikTok & IG",
    source: "n8n",
    phase: "P1",
    mission:
      "Repère quotidiennement 5 vidéos FR via Serper et envoie des commentaires humains sans autopromo via Radar Bot (exclusif).",
    command: "social_engagement_queue",
    workflowId: "T6eu0lPNqoH4nvlN",
  },
];

interface RawGuideRow {
  id: string;
  slug: string;
  title: string;
  meta_description: string | null;
  gift_ideas: unknown;
  faq: unknown;
  published: boolean;
  created_at: string;
  updated_at: string;
}

interface GuideHealthItem {
  id: string;
  slug: string;
  title: string;
  published: boolean;
  updatedAt: string;
  ageDays: number;
  ideasCount: number;
  missingLinks: number;
  missingImages: number;
  faqCount: number;
  issues: string[];
}

function computeDaysSince(iso: string | null | undefined): number {
  const ms = Date.parse(String(iso || ""));
  if (!Number.isFinite(ms)) return 999;
  return Math.max(0, Math.floor((Date.now() - ms) / DAY_MS));
}

function evaluateGuideHealth(guides: RawGuideRow[]) {
  let totalIdeas = 0;
  let missingProductLinks = 0;
  let missingImages = 0;
  let staleGuides = 0;
  let titleTooLong = 0;
  let metaOutOfRange = 0;
  let missingFaq = 0;

  const items: GuideHealthItem[] = [];

  for (const g of guides) {
    const issues: string[] = [];
    const titleLen = String(g.title || "").trim().length;
    const metaLen = String(g.meta_description || "").trim().length;
    const ideas = Array.isArray(g.gift_ideas) ? g.gift_ideas : [];
    const faq = Array.isArray(g.faq) ? g.faq : [];
    const ageDays = computeDaysSince(g.updated_at || g.created_at);

    totalIdeas += ideas.length;
    let gMissingLinks = 0;
    let gMissingImages = 0;

    for (const rawIdea of ideas) {
      if (!rawIdea || typeof rawIdea !== "object") continue;
      const idea = rawIdea as Record<string, unknown>;
      if (
        typeof idea.productUrl !== "string" ||
        !idea.productUrl.trim().startsWith("https://")
      ) {
        gMissingLinks += 1;
      }
      if (
        typeof idea.imageUrl !== "string" ||
        !idea.imageUrl.trim().startsWith("https://")
      ) {
        gMissingImages += 1;
      }
    }

    missingProductLinks += gMissingLinks;
    missingImages += gMissingImages;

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
    if (gMissingImages > 0) {
      issues.push(`${gMissingImages}/${ideas.length} images manquantes`);
    }
    if (faq.length === 0) {
      missingFaq += 1;
      issues.push("FAQ absente");
    }
    if (ageDays > 60) {
      staleGuides += 1;
      issues.push(`À rafraîchir (${ageDays} j)`);
    }

    items.push({
      id: g.id,
      slug: g.slug,
      title: g.title,
      published: g.published === true,
      updatedAt: g.updated_at || g.created_at,
      ageDays,
      ideasCount: ideas.length,
      missingLinks: gMissingLinks,
      missingImages: gMissingImages,
      faqCount: faq.length,
      issues,
    });
  }

  const publishedCount = guides.filter((g) => g.published === true).length;
  const denom = Math.max(1, guides.length);
  const linkRatioOk =
    totalIdeas > 0 ? (totalIdeas - missingProductLinks) / totalIdeas : 1;
  const imageRatioOk =
    totalIdeas > 0 ? (totalIdeas - missingImages) / totalIdeas : 1;
  const metaRatioOk = (denom - metaOutOfRange) / denom;
  const titleRatioOk = (denom - titleTooLong) / denom;
  const faqRatioOk = (denom - missingFaq) / denom;
  const freshRatioOk = (denom - staleGuides) / denom;

  const healthScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        linkRatioOk * 30 +
          imageRatioOk * 20 +
          metaRatioOk * 15 +
          titleRatioOk * 10 +
          faqRatioOk * 10 +
          freshRatioOk * 15
      )
    )
  );

  items.sort((a, b) => b.issues.length - a.issues.length || b.ageDays - a.ageDays);

  return {
    healthScore,
    totalGuides: guides.length,
    publishedCount,
    totalIdeas,
    missingProductLinks,
    missingImages,
    staleGuides,
    titleTooLong,
    metaOutOfRange,
    missingFaq,
    flaggedGuides: items.filter((it) => it.issues.length > 0),
    allGuides: items,
  };
}

async function fetchDashboardPayload(
  supabaseAdmin: SupabaseClient,
  adminEmail: string
) {
  const [
    runsRes,
    backlogRes,
    guidesRes,
    creativesRes,
    opportunitiesRes,
    socialQueueRes,
    prospectsRes,
  ] = await Promise.all([
    supabaseAdmin
      .from("seo_agent_runs")
      .select(
        "id, agent_slug, agent_source, status, summary, items_processed, metrics, artifacts, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(50),
    supabaseAdmin
      .from("seo_content_backlog")
      .select(
        "id, slug, title, target_query, page_type, event_type, market, priority, status, assigned_agent, notes, source_signal, target_route_type, telegram_message_id, draft_guide_id, created_at, updated_at"
      )
      .order("created_at", { ascending: false })
      .limit(100),
    supabaseAdmin
      .from("seo_gift_guides")
      .select(
        "id, slug, title, meta_description, gift_ideas, faq, published, created_at, updated_at"
      )
      .order("updated_at", { ascending: false }),
    supabaseAdmin
      .from("growth_creatives")
      .select("id, title, status, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .limit(10),
    supabaseAdmin
      .from("growth_opportunities")
      .select("id, status, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .limit(10),
    supabaseAdmin
      .from("social_engagement_queue")
      .select("id, status, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .limit(10),
    supabaseAdmin
      .from("growth_prospects")
      .select("id, status, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const runs = runsRes.data ?? [];
  const backlog = backlogRes.data ?? [];
  const guides = (guidesRes.data ?? []) as RawGuideRow[];
  const guideHealth = evaluateGuideHealth(guides);

  const runsBySlug = new Map<
    string,
    { count: number; lastRun: (typeof runs)[number] | null }
  >();
  for (const r of runs) {
    const existing = runsBySlug.get(r.agent_slug);
    if (!existing) {
      runsBySlug.set(r.agent_slug, { count: 1, lastRun: r });
    } else {
      existing.count += 1;
    }
  }

  const n8nStatsBySlug: Record<string, { count: number; lastAt: string | null }> = {
    "n8n-agent-2-creatives": {
      count: creativesRes.count ?? 0,
      lastAt: creativesRes.data?.[0]?.created_at ?? null,
    },
    "n8n-agent-3-seo-guides": {
      count: guides.length,
      lastAt: guides[0]?.created_at ?? null,
    },
    "n8n-agent-4-prospection": {
      count: prospectsRes.count ?? 0,
      lastAt: prospectsRes.data?.[0]?.created_at ?? null,
    },
    "n8n-agent-5-radar-social": {
      count: socialQueueRes.count ?? 0,
      lastAt: socialQueueRes.data?.[0]?.created_at ?? null,
    },
  };

  const agents = AGENTS_CATALOG.map((agent) => {
    const runInfo = runsBySlug.get(agent.slug);
    const n8nStat = n8nStatsBySlug[agent.slug];
    return {
      ...agent,
      runsCount:
        agent.source === "n8n"
          ? n8nStat?.count ?? runInfo?.count ?? 0
          : runInfo?.count ?? 0,
      lastRunAt:
        agent.source === "n8n"
          ? runInfo?.lastRun?.created_at ?? n8nStat?.lastAt ?? null
          : runInfo?.lastRun?.created_at ?? null,
      lastStatus:
        runInfo?.lastRun?.status ??
        (agent.source === "n8n" && (n8nStat?.count ?? 0) > 0
          ? "success"
          : "idle"),
      lastSummary: runInfo?.lastRun?.summary ?? null,
    };
  });

  const backlogActiveCount = backlog.filter(
    (b) =>
      b.status === "idea" ||
      b.status === "proposed" ||
      b.status === "approved" ||
      b.status === "briefed" ||
      b.status === "draft"
  ).length;
  const backlogP0Count = backlog.filter(
    (b) =>
      b.priority === "P0" &&
      b.status !== "published" &&
      b.status !== "rejected" &&
      b.status !== "archived"
  ).length;

  const sevenDaysAgoMs = Date.now() - 7 * DAY_MS;
  const runsLast7d = runs.filter(
    (r) => Date.parse(String(r.created_at)) >= sevenDaysAgoMs
  ).length;

  return {
    ok: true,
    adminEmail,
    kpis: {
      healthScore: guideHealth.healthScore,
      publishedGuides: guideHealth.publishedCount,
      totalGuides: guideHealth.totalGuides,
      missingProductLinks: guideHealth.missingProductLinks,
      staleGuides: guideHealth.staleGuides,
      backlogActiveCount,
      backlogP0Count,
      backlogTotalCount: backlog.length,
      totalRunsLogged: runs.length,
      runsLast7d,
      creativesCount: creativesRes.count ?? 0,
      opportunitiesCount: opportunitiesRes.count ?? 0,
      socialQueueCount: socialQueueRes.count ?? 0,
      prospectsCount: prospectsRes.count ?? 0,
    },
    agents,
    backlog,
    recentRuns: runs,
    guideHealth: {
      healthScore: guideHealth.healthScore,
      totalGuides: guideHealth.totalGuides,
      publishedCount: guideHealth.publishedCount,
      totalIdeas: guideHealth.totalIdeas,
      missingProductLinks: guideHealth.missingProductLinks,
      missingImages: guideHealth.missingImages,
      staleGuides: guideHealth.staleGuides,
      titleTooLong: guideHealth.titleTooLong,
      metaOutOfRange: guideHealth.metaOutOfRange,
      missingFaq: guideHealth.missingFaq,
      flaggedGuides: guideHealth.flaggedGuides.slice(0, 20),
    },
  };
}

/**
 * GET /api/admin/seo-activity
 * Agrège l'activité des agents SEO/GEO (Antigravity + n8n), le backlog éditorial et la santé des guides.
 */
export async function GET(request: Request): Promise<Response> {
  const admin = await requireAdminFromRequest(request);
  if (!admin.ok) {
    return jsonNoStore(
      { ok: false, error: admin.error, ...(admin.code ? { code: admin.code } : {}) },
      admin.status
    );
  }

  try {
    const payload = await fetchDashboardPayload(admin.supabaseAdmin, admin.email);
    return jsonNoStore(payload, 200);
  } catch {
    return jsonNoStore(
      { ok: false, error: "Impossible de charger les données SEO." },
      500
    );
  }
}

const ALLOWED_PAGE_TYPES = new Set([
  "guide-pratique",
  "modele-de-liste",
  "comparatif-neutre",
]);
const ALLOWED_PRIORITIES = new Set(["P0", "P1", "P2"]);
const ALLOWED_BACKLOG_STATUSES = new Set([
  "idea",
  "proposed",
  "approved",
  "briefed",
  "draft",
  "published",
  "rejected",
  "archived",
]);

/**
 * POST /api/admin/seo-activity
 * Actions supportées : `run_tech_audit`, `add_backlog`, `update_backlog_status`.
 */
export async function POST(request: Request): Promise<Response> {
  const admin = await requireAdminFromRequest(request);
  if (!admin.ok) {
    return jsonNoStore(
      { ok: false, error: admin.error, ...(admin.code ? { code: admin.code } : {}) },
      admin.status
    );
  }

  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await request.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    return jsonNoStore({ ok: false, error: "JSON invalide." }, 400);
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";

  if (action === "run_tech_audit") {
    const { data: guides, error: guidesError } = await admin.supabaseAdmin
      .from("seo_gift_guides")
      .select(
        "id, slug, title, meta_description, gift_ideas, faq, published, created_at, updated_at"
      )
      .order("updated_at", { ascending: false });

    if (guidesError) {
      return jsonNoStore(
        { ok: false, error: "Erreur lecture seo_gift_guides." },
        500
      );
    }

    const report = evaluateGuideHealth((guides ?? []) as RawGuideRow[]);
    const summary = `Audit SEO (/admin/seo) : score ${report.healthScore}/100 sur ${report.publishedCount} guide(s) publié(s), ${report.missingProductLinks} lien(s) manquant(s), ${report.missingImages} image(s) manquante(s), ${report.staleGuides} > 60 j.`;
    const status = report.healthScore < 60 ? "warning" : "success";

    const { error: insertError } = await admin.supabaseAdmin
      .from("seo_agent_runs")
      .insert({
        agent_slug: "seo-tech-audit",
        agent_source: "script",
        status,
        summary,
        items_processed: report.totalGuides,
        metrics: {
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
        },
        artifacts: report.flaggedGuides.slice(0, 10).map((fg) => ({
          slug: fg.slug,
          issues: fg.issues,
        })),
      });

    if (insertError) {
      return jsonNoStore(
        { ok: false, error: "Erreur lors de l'enregistrement de l'audit." },
        500
      );
    }

    const payload = await fetchDashboardPayload(admin.supabaseAdmin, admin.email);
    return jsonNoStore({ ...payload, actionMessage: summary }, 200);
  }

  if (action === "add_backlog") {
    const title = sanitizePromptText(body.title, 140);
    const targetQuery = sanitizePromptText(body.targetQuery, 140);
    const eventType = sanitizePromptText(body.eventType, 40) || "generaliste";
    const market = sanitizePromptText(body.market, 20) || "FR/CH/BE";
    const notes = sanitizePromptText(body.notes, 400) || null;

    const rawPageType =
      typeof body.pageType === "string" ? body.pageType.trim() : "guide-pratique";
    const pageType = ALLOWED_PAGE_TYPES.has(rawPageType)
      ? rawPageType
      : "guide-pratique";

    const rawPriority =
      typeof body.priority === "string" ? body.priority.trim().toUpperCase() : "P1";
    const priority = ALLOWED_PRIORITIES.has(rawPriority) ? rawPriority : "P1";

    if (!title || !targetQuery) {
      return jsonNoStore(
        { ok: false, error: "Titre et requête cible obligatoires." },
        400
      );
    }

    const baseSlug = slugifyFrench(title).slice(0, 80);
    if (!baseSlug) {
      return jsonNoStore({ ok: false, error: "Titre invalide pour générer un slug." }, 400);
    }

    const { error: insertError } = await admin.supabaseAdmin
      .from("seo_content_backlog")
      .insert({
        slug: baseSlug,
        title,
        target_query: targetQuery,
        page_type: pageType,
        event_type: eventType,
        market,
        priority,
        status: "idea",
        assigned_agent: "redaction-seo-geo",
        notes,
      });

    if (insertError) {
      const msg = insertError.code === "23505"
        ? "Un sujet avec ce slug existe déjà dans le backlog."
        : "Impossible d'ajouter ce sujet au backlog.";
      return jsonNoStore({ ok: false, error: msg }, insertError.code === "23505" ? 409 : 500);
    }

    const payload = await fetchDashboardPayload(admin.supabaseAdmin, admin.email);
    return jsonNoStore(
      { ...payload, actionMessage: `Sujet ajouté au backlog : « ${title} »` },
      200
    );
  }

  if (action === "update_backlog_status") {
    const id = typeof body.id === "string" ? body.id.trim() : "";
    const status = typeof body.status === "string" ? body.status.trim() : "";

    if (!isUuid(id) || !ALLOWED_BACKLOG_STATUSES.has(status)) {
      return jsonNoStore(
        { ok: false, error: "Identifiant ou statut invalide." },
        400
      );
    }

    const { error: updateError } = await admin.supabaseAdmin
      .from("seo_content_backlog")
      .update({
        status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (updateError) {
      return jsonNoStore(
        { ok: false, error: "Impossible de mettre à jour le statut." },
        500
      );
    }

    const payload = await fetchDashboardPayload(admin.supabaseAdmin, admin.email);
    return jsonNoStore(
      { ...payload, actionMessage: "Statut du backlog mis à jour." },
      200
    );
  }

  return jsonNoStore({ ok: false, error: "Action non reconnue." }, 400);
}
