import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  extractProductImageFromUrl,
  searchProductImageByTitle,
} from "../lib/extract-product-image";
import { isSafeHttpsProductUrl } from "../lib/security";

interface CuratedCatalogRow {
  id: string;
  slug: string;
  title: string;
  merchant: string;
  affiliate_url: string;
  image_url: string;
}

interface CliOptions {
  recheckAll: boolean;
  dryRun: boolean;
  limit: number | null;
}

type ImageCheckResult =
  | { ok: true; finalUrl: string; contentType: string; bytes: number }
  | { ok: false; reason: string };

const DELAY_BETWEEN_ITEMS_MS = 600;
const REQUEST_TIMEOUT_MS = 5_000;
const MIN_IMAGE_BYTES = 1_500;
const MAX_IMAGE_BYTES = 15_000_000;

const IMAGE_REQUEST_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
  "Accept-Language": "fr-FR,fr;q=0.9",
};

const PLACEHOLDER_TOKEN_RE =
  /(^|[\/_.-])(logo|favicon|sprite|placeholder|no[-_]?image|og[-_]?default|default[-_]?og|apple-touch-icon|spacer|blank|pixel)([\/_.-]|$)/i;
const PLACEHOLDER_SUBSTR_RE = /logo|favicon|sprite/i;

/**
 * Charge les variables de `.env.local` dans `process.env` sans écraser les variables déjà définies.
 */
function loadEnvLocal(): void {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;

  const raw = fs.readFileSync(envPath, "utf8");
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const cleanLine = line.startsWith("export ")
      ? line.slice("export ".length).trim()
      : line;
    const eqIdx = cleanLine.indexOf("=");
    if (eqIdx <= 0) continue;

    const key = cleanLine.slice(0, eqIdx).trim();
    let value = cleanLine.slice(eqIdx + 1).trim();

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

function parseCliOptions(argv: string[]): CliOptions {
  let recheckAll = false;
  let dryRun = false;
  let limit: number | null = null;

  for (const arg of argv) {
    if (arg === "--all") {
      recheckAll = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg.startsWith("--limit=")) {
      const parsed = Number.parseInt(arg.slice("--limit=".length), 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        limit = parsed;
      }
    }
  }

  return { recheckAll, dryRun, limit };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hasPlaceholderKeyword(urlString: string): boolean {
  if (/\.svg(\?|$)/i.test(urlString)) return true;
  try {
    const parsed = new URL(urlString);
    if (
      PLACEHOLDER_TOKEN_RE.test(parsed.pathname) ||
      PLACEHOLDER_TOKEN_RE.test(parsed.hostname)
    ) {
      return true;
    }
    if (PLACEHOLDER_SUBSTR_RE.test(parsed.pathname)) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

function validateInitialImageUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith("https://")) return null;
  const safe = isSafeHttpsProductUrl(trimmed);
  if (!safe || !safe.startsWith("https://")) return null;
  if (hasPlaceholderKeyword(safe)) return null;
  return safe;
}

function inspectImageHeaders(res: Response):
  | {
      ok: true;
      finalUrl: string;
      contentType: string;
      contentLength: number | null;
    }
  | { ok: false; reason: string } {
  if (!res.ok) {
    return { ok: false, reason: `HTTP ${res.status}` };
  }

  const finalUrl = validateInitialImageUrl(res.url);
  if (!finalUrl) {
    return { ok: false, reason: "URL finale invalide ou placeholder" };
  }

  const rawContentType = res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!rawContentType.startsWith("image/") || rawContentType === "image/svg+xml") {
    return {
      ok: false,
      reason: `content-type invalide (${rawContentType || "absent"})`,
    };
  }

  const rawLength = res.headers.get("content-length");
  let contentLength: number | null = null;
  if (rawLength !== null && rawLength.trim() !== "") {
    const parsed = Number.parseInt(rawLength, 10);
    if (Number.isFinite(parsed) && parsed >= 0) {
      contentLength = parsed;
    }
  }

  return { ok: true, finalUrl, contentType: rawContentType, contentLength };
}

function checkByteSizeBounds(bytes: number): string | null {
  if (bytes < MIN_IMAGE_BYTES) {
    return `image trop petite (${bytes} octets)`;
  }
  if (bytes > MAX_IMAGE_BYTES) {
    return `image trop volumineuse (${bytes} octets)`;
  }
  return null;
}

async function readStreamSizeBounded(res: Response): Promise<number> {
  if (!res.body) return 0;
  const reader = res.body.getReader();
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > MAX_IMAGE_BYTES) {
          await reader.cancel().catch(() => {});
          return total;
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  return total;
}

async function cancelBodySafely(res: Response): Promise<void> {
  try {
    await res.body?.cancel();
  } catch {
    // Ignorer les erreurs de fermeture de flux
  }
}

/**
 * Valide une URL d'image HTTPS via `HEAD`, avec repli `GET` (timeout 5 s),
 * en contrôlant `res.ok`, le `content-type` (`image/*`), la taille et les mots-clés placeholder.
 */
async function verifyHttpsImageUrl(rawUrl: string): Promise<ImageCheckResult> {
  const safeInitial = validateInitialImageUrl(rawUrl);
  if (!safeInitial) {
    return { ok: false, reason: "URL non HTTPS, bloquée ou placeholder" };
  }

  let headFailureReason = "HEAD indisponible";

  try {
    const headRes = await fetch(safeInitial, {
      method: "HEAD",
      headers: IMAGE_REQUEST_HEADERS,
      redirect: "follow",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const headMeta = inspectImageHeaders(headRes);
    await cancelBodySafely(headRes);

    if (headMeta.ok && headMeta.contentLength !== null) {
      const sizeError = checkByteSizeBounds(headMeta.contentLength);
      if (sizeError) return { ok: false, reason: sizeError };
      return {
        ok: true,
        finalUrl: headMeta.finalUrl,
        contentType: headMeta.contentType,
        bytes: headMeta.contentLength,
      };
    }

    headFailureReason = headMeta.ok
      ? "content-length absent en HEAD"
      : headMeta.reason;
  } catch (err) {
    headFailureReason =
      err instanceof Error ? err.message : "échec réseau HEAD";
  }

  try {
    const getRes = await fetch(safeInitial, {
      method: "GET",
      headers: IMAGE_REQUEST_HEADERS,
      redirect: "follow",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const getMeta = inspectImageHeaders(getRes);
    if (!getMeta.ok) {
      await cancelBodySafely(getRes);
      return { ok: false, reason: `${getMeta.reason} (après ${headFailureReason})` };
    }

    if (getMeta.contentLength !== null) {
      await cancelBodySafely(getRes);
      const sizeError = checkByteSizeBounds(getMeta.contentLength);
      if (sizeError) return { ok: false, reason: sizeError };
      return {
        ok: true,
        finalUrl: getMeta.finalUrl,
        contentType: getMeta.contentType,
        bytes: getMeta.contentLength,
      };
    }

    const totalBytes = await readStreamSizeBounded(getRes);
    const sizeError = checkByteSizeBounds(totalBytes);
    if (sizeError) return { ok: false, reason: sizeError };

    return {
      ok: true,
      finalUrl: getMeta.finalUrl,
      contentType: getMeta.contentType,
      bytes: totalBytes,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "échec réseau GET";
    return { ok: false, reason: `${message} (après ${headFailureReason})` };
  }
}

async function resolveVerifiedImageForRow(
  row: CuratedCatalogRow,
  recheckAll: boolean
): Promise<
  | { ok: true; imageUrl: string; source: string }
  | { ok: false; reason: string }
> {
  const attempts: Array<{
    source: string;
    getCandidate: () => Promise<string | null>;
  }> = [];

  if (recheckAll && row.image_url.startsWith("https://")) {
    attempts.push({
      source: "existant",
      getCandidate: async () => row.image_url,
    });
  }

  attempts.push({
    source: "url-produit",
    getCandidate: () => extractProductImageFromUrl(row.affiliate_url),
  });

  attempts.push({
    source: "recherche-marchand",
    getCandidate: async () =>
      (await searchProductImageByTitle(row.title, row.merchant))?.imageUrl ??
      null,
  });

  if (row.merchant.trim().length > 0) {
    attempts.push({
      source: "recherche-titre",
      getCandidate: async () =>
        (await searchProductImageByTitle(row.title))?.imageUrl ?? null,
    });
  }

  let lastReason = "aucun visuel trouvé";
  const checkedCandidates = new Set<string>();

  for (const attempt of attempts) {
    const candidate = await attempt.getCandidate();
    if (!candidate) continue;

    const normalizedCandidate = candidate.trim();
    if (checkedCandidates.has(normalizedCandidate)) continue;
    checkedCandidates.add(normalizedCandidate);

    const check = await verifyHttpsImageUrl(normalizedCandidate);
    if (check.ok) {
      return { ok: true, imageUrl: check.finalUrl, source: attempt.source };
    }
    lastReason = `${attempt.source}: ${check.reason}`;
  }

  return { ok: false, reason: lastReason };
}

async function main(): Promise<void> {
  loadEnvLocal();
  const options = parseCliOptions(process.argv.slice(2));

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      "Erreur : NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY doivent être définis dans .env.local."
    );
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let query = supabase
    .from("curated_catalog")
    .select("id, slug, title, merchant, affiliate_url, image_url")
    .eq("is_active", true);

  if (!options.recheckAll) {
    query = query.not("image_url", "like", "https://%");
  }

  query = query.order("slug", { ascending: true });

  if (options.limit !== null) {
    query = query.limit(options.limit);
  }

  const { data, error } = await query;
  if (error) {
    console.error(`Erreur lecture curated_catalog : ${error.message}`);
    process.exit(1);
  }

  const rows = (data ?? []) as CuratedCatalogRow[];
  const total = rows.length;

  console.log(
    `Hydratation curated_catalog (${total} ligne(s), mode=${options.recheckAll ? "all" : "manquantes"}${options.dryRun ? ", dry-run" : ""})`
  );

  if (total === 0) {
    console.log("0 / 0 photos HTTPS vérifiées et enregistrées");
    console.log("Aucun slug restant à compléter manuellement.");
    return;
  }

  let verifiedCount = 0;
  const missingSlugs: string[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    if (i > 0) {
      await sleep(DELAY_BETWEEN_ITEMS_MS);
    }

    const row = rows[i];
    const progress = `[${i + 1}/${total}]`;
    const result = await resolveVerifiedImageForRow(row, options.recheckAll);

    if (!result.ok) {
      missingSlugs.push(row.slug);
      console.log(`${progress} MANQUANT ${row.slug} (${result.reason})`);
      continue;
    }

    if (!options.dryRun) {
      const { error: updateError } = await supabase
        .from("curated_catalog")
        .update({
          image_url: result.imageUrl,
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);

      if (updateError) {
        missingSlugs.push(row.slug);
        console.log(
          `${progress} MANQUANT ${row.slug} (échec mise à jour Supabase: ${updateError.message})`
        );
        continue;
      }
    }

    verifiedCount += 1;
    console.log(
      `${progress} OK ${row.slug} (${result.source}) -> ${result.imageUrl}`
    );
  }

  console.log("");
  console.log(
    `${verifiedCount} / ${total} photos HTTPS vérifiées et enregistrées${options.dryRun ? " (dry-run)" : ""}`
  );

  if (missingSlugs.length === 0) {
    console.log("Aucun slug restant à compléter manuellement.");
  } else {
    console.log(
      `Slugs restants à compléter manuellement (${missingSlugs.length}) :`
    );
    for (const slug of missingSlugs) {
      console.log(`- ${slug}`);
    }
  }
}

main().catch((err) => {
  console.error(
    "Erreur inattendue :",
    err instanceof Error ? err.message : String(err)
  );
  process.exit(1);
});
