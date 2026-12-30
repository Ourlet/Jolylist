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

function parseArgs(argv) {
  const out = {};
  for (const arg of argv) {
    if (!arg.startsWith("--")) continue;
    const eqIdx = arg.indexOf("=");
    if (eqIdx === -1) {
      out[arg.slice(2)] = "true";
    } else {
      out[arg.slice(2, eqIdx)] = arg.slice(eqIdx + 1);
    }
  }
  return out;
}

function parseJsonArg(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function main() {
  loadEnvLocal();
  const args = parseArgs(process.argv.slice(2));

  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceKey) {
    console.error("Variables NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquantes.");
    process.exit(1);
  }

  const agentSlug = String(args.agent || "").trim();
  const summary = String(args.summary || "").trim();
  if (!agentSlug || !summary) {
    console.error(
      "Usage: node scripts/seo-agents/log-run.mjs --agent=<slug> --summary=\"...\" [--status=success|warning|error|running] [--source=antigravity|n8n|script] [--items=0] [--metrics='{}'] [--artifacts='[]']"
    );
    process.exit(1);
  }

  const allowedStatus = new Set(["running", "success", "warning", "error"]);
  const allowedSources = new Set(["antigravity", "n8n", "script"]);

  const status = allowedStatus.has(args.status) ? args.status : "success";
  const agentSource = allowedSources.has(args.source) ? args.source : "antigravity";
  const itemsProcessed = Number.isFinite(Number(args.items))
    ? Math.max(0, Math.round(Number(args.items)))
    : 0;
  const metrics = parseJsonArg(args.metrics, {});
  const artifacts = parseJsonArg(args.artifacts, []);

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase
    .from("seo_agent_runs")
    .insert({
      agent_slug: agentSlug.slice(0, 80),
      agent_source: agentSource,
      status,
      summary: summary.slice(0, 500),
      items_processed: itemsProcessed,
      metrics,
      artifacts,
    })
    .select("id, agent_slug, status, created_at")
    .single();

  if (error) {
    console.error("Erreur insertion seo_agent_runs :", error.message);
    process.exit(1);
  }

  console.log("Run enregistré :", JSON.stringify(data));
}

main().catch((err) => {
  console.error("Erreur fatale log-run.mjs :", err);
  process.exit(1);
});
