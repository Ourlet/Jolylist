#!/usr/bin/env node
/**
 * Jolylist — Ingestion streaming des flux produits Awin (.csv / .csv.gz)
 * vers `public.merchant_offers` (Supabase).
 *
 * Exemples :
 *   node scripts/awin-sync/sync-awin.mjs --file=scripts/awin-sync/sample-awin.csv --dry-run
 *   AWIN_FEED_URL="https://productdata.awin.com/..." SUPABASE_URL="..." SUPABASE_SERVICE_ROLE_KEY="..." node sync-awin.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import zlib from "node:zlib";

const IN_STOCK_VALUES = new Set(["1", "true", "yes", "in stock", "in_stock", "oui"]);

const EXCLUDED_PRODUCT_RE =
  /\b(?:occasion|d['’]occasion|reconditionn[ée]s?|seconde\s+main|second\s+hand|refurbished|pi[èe]ces?\s+d[ée]tach[ée]es?|recharges?(?:\s+seules?)?|bo[îi]te\s+vide|notice\s+seule|emballage\s+vide)\b/i;

function parseCliArgs(argv) {
  const args = {
    file: "",
    url: "",
    dryRun: false,
    batchSize: 500,
    staleHours: 48,
  };

  for (const raw of argv) {
    if (raw === "--dry-run") {
      args.dryRun = true;
    } else if (raw.startsWith("--file=")) {
      args.file = raw.slice("--file=".length).trim();
    } else if (raw.startsWith("--url=")) {
      args.url = raw.slice("--url=".length).trim();
    } else if (raw.startsWith("--batch-size=")) {
      const parsed = Number.parseInt(raw.slice("--batch-size=".length), 10);
      if (Number.isInteger(parsed) && parsed >= 10 && parsed <= 1000) {
        args.batchSize = parsed;
      }
    } else if (raw.startsWith("--stale-hours=")) {
      const parsed = Number.parseInt(raw.slice("--stale-hours=".length), 10);
      if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 720) {
        args.staleHours = parsed;
      }
    }
  }

  return args;
}

function normalizeSearchText(...parts) {
  return parts
    .filter((p) => typeof p === "string" && p.trim().length > 0)
    .join(" ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

function parsePriceEuros(raw) {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw)
    .trim()
    .replace(/[\s\u00A0€]/g, "")
    .replace(",", ".");
  if (!cleaned) return null;
  const val = Number.parseFloat(cleaned);
  if (!Number.isFinite(val) || val < 0) return null;
  return val;
}

function isSafeHttpsUrl(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeEan(raw) {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 14) return null;
  return digits;
}

/**
 * Parseur CSV streaming RFC-4180 (gère guillemets, guillemets échappés `""`, virgules et retours à la ligne internes).
 */
async function* parseCsvRecords(stream) {
  let currentField = "";
  let currentRow = [];
  let inQuotes = false;
  let pendingQuote = false;
  let isFirstChunk = true;

  for await (const chunk of stream) {
    let text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
    if (isFirstChunk) {
      isFirstChunk = false;
      if (text.charCodeAt(0) === 0xfeff) {
        text = text.slice(1);
      }
    }

    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];

      if (inQuotes) {
        if (pendingQuote) {
          if (ch === '"') {
            currentField += '"';
            pendingQuote = false;
            continue;
          }
          inQuotes = false;
          pendingQuote = false;
          // Continuer le traitement hors guillemets pour `ch`
        } else {
          if (ch === '"') {
            pendingQuote = true;
          } else {
            currentField += ch;
          }
          continue;
        }
      }

      if (ch === '"') {
        if (currentField.length === 0) {
          inQuotes = true;
        } else {
          currentField += ch;
        }
      } else if (ch === ",") {
        currentRow.push(currentField);
        currentField = "";
      } else if (ch === "\r") {
        // Ignorer CR (suivi normalement par LF)
      } else if (ch === "\n") {
        currentRow.push(currentField);
        currentField = "";
        if (currentRow.length > 1 || currentRow[0] !== "") {
          yield currentRow;
        }
        currentRow = [];
      } else {
        currentField += ch;
      }
    }
  }

  if (inQuotes && pendingQuote) {
    inQuotes = false;
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.length > 1 || currentRow[0] !== "") {
      yield currentRow;
    }
  }
}

function mapAndFilterAwinRow(rowMap, nowIso) {
  const awProductId = (rowMap.aw_product_id ?? "").trim();
  const merchantId = (rowMap.merchant_id ?? "").trim();
  const merchantName = (rowMap.merchant_name ?? "").trim();
  const title = (rowMap.product_name ?? rowMap.title ?? "").trim();
  const brand = (rowMap.brand_name ?? rowMap.brand ?? "").trim();
  const category = (
    rowMap.merchant_category ??
    rowMap.category_name ??
    rowMap.category ??
    ""
  ).trim();
  const description = (rowMap.description ?? "").trim();

  if (!awProductId || !merchantId || !merchantName || !title) {
    return { ok: false, reason: "missing_identity" };
  }

  const rawStock = (rowMap.in_stock ?? "").trim().toLowerCase();
  if (!IN_STOCK_VALUES.has(rawStock)) {
    return { ok: false, reason: "out_of_stock" };
  }

  const currency = ((rowMap.currency ?? "EUR").trim() || "EUR").toUpperCase();
  if (currency !== "EUR") {
    return { ok: false, reason: "non_eur_currency" };
  }

  const priceEuros = parsePriceEuros(rowMap.search_price ?? rowMap.price);
  if (priceEuros === null || priceEuros < 5 || priceEuros > 300) {
    return { ok: false, reason: "price_out_of_range" };
  }

  const affiliateUrl = isSafeHttpsUrl(rowMap.aw_deep_link ?? rowMap.affiliate_url);
  const imageUrl = isSafeHttpsUrl(rowMap.merchant_image_url ?? rowMap.aw_image_url);
  if (!affiliateUrl || !imageUrl) {
    return { ok: false, reason: "missing_urls" };
  }

  if (
    EXCLUDED_PRODUCT_RE.test(title) ||
    (description && EXCLUDED_PRODUCT_RE.test(description))
  ) {
    return { ok: false, reason: "excluded_keyword" };
  }

  const priceCents = Math.round(priceEuros * 100);
  const rrpEuros = parsePriceEuros(rowMap.rrp_price);
  const rrpCents =
    rrpEuros !== null && Math.round(rrpEuros * 100) > priceCents
      ? Math.round(rrpEuros * 100)
      : null;
  const deliveryEuros = parsePriceEuros(rowMap.delivery_cost);
  const deliveryCents =
    deliveryEuros !== null && deliveryEuros >= 0
      ? Math.round(deliveryEuros * 100)
      : 0;

  const searchText = normalizeSearchText(title, brand, category);
  if (searchText.length < 2) {
    return { ok: false, reason: "empty_search_text" };
  }

  return {
    ok: true,
    record: {
      id: `awin:${merchantId}:${awProductId}`,
      source: "awin",
      merchant_id: merchantId,
      merchant_name: merchantName.slice(0, 120),
      ean: normalizeEan(rowMap.ean),
      title: title.slice(0, 240),
      brand: brand ? brand.slice(0, 120) : null,
      category: category ? category.slice(0, 160) : null,
      description: description ? description.slice(0, 1200) : null,
      price_cents: priceCents,
      rrp_cents: rrpCents,
      delivery_cents: deliveryCents,
      currency: "EUR",
      in_stock: true,
      image_url: imageUrl,
      affiliate_url: affiliateUrl,
      search_text: searchText,
      last_seen_at: nowIso,
      updated_at: nowIso,
    },
  };
}

async function openInputStream(args) {
  if (args.file) {
    const resolvedPath = path.resolve(process.cwd(), args.file);
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`Fichier introuvable : ${resolvedPath}`);
    }
    const fileStream = fs.createReadStream(resolvedPath);
    if (resolvedPath.toLowerCase().endsWith(".gz")) {
      return fileStream.pipe(zlib.createGunzip());
    }
    return fileStream;
  }

  const feedUrl = args.url || process.env.AWIN_FEED_URL?.trim() || "";
  if (!feedUrl) {
    throw new Error(
      "Aucune source fournie. Passez --file=./chemin.csv(.gz) ou définissez AWIN_FEED_URL."
    );
  }

  const res = await fetch(feedUrl, {
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok || !res.body) {
    throw new Error(`Téléchargement flux Awin impossible (HTTP ${res.status}).`);
  }

  const nodeStream = Readable.fromWeb(res.body);
  const contentEncoding = (res.headers.get("content-encoding") ?? "").toLowerCase();
  const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
  const looksGzip =
    feedUrl.toLowerCase().includes(".gz") ||
    feedUrl.toLowerCase().includes("compression/gzip") ||
    contentEncoding.includes("gzip") ||
    contentType.includes("gzip");

  if (looksGzip && !contentEncoding.includes("gzip")) {
    return nodeStream.pipe(zlib.createGunzip());
  }
  return nodeStream;
}

async function createSupabaseAdminIfNeeded(dryRun) {
  if (dryRun) return null;
  const supabaseUrl = (
    process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
  ).trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Variables SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY requises hors mode --dry-run."
    );
  }

  const { createClient } = await import("@supabase/supabase-js");
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function flushBatch(supabase, batch, dryRun) {
  if (batch.length === 0 || dryRun) return;
  const deduped = Array.from(new Map(batch.map((r) => [r.id, r])).values());
  const { error } = await supabase
    .from("merchant_offers")
    .upsert(deduped, { onConflict: "id" });

  if (error) {
    throw new Error(`Erreur upsert merchant_offers : ${error.message}`);
  }
}

async function main() {
  const startedAt = Date.now();
  const args = parseCliArgs(process.argv.slice(2));
  const supabase = await createSupabaseAdminIfNeeded(args.dryRun);
  const inputStream = await openInputStream(args);

  const nowIso = new Date().toISOString();
  let headers = null;
  let totalRead = 0;
  let validCount = 0;
  let batchCount = 0;
  const rejected = {};
  const sampleRecords = [];
  let batch = [];

  for await (const row of parseCsvRecords(inputStream)) {
    if (!headers) {
      headers = row.map((h) => h.trim().toLowerCase());
      continue;
    }

    totalRead += 1;
    const rowMap = {};
    for (let i = 0; i < headers.length; i += 1) {
      rowMap[headers[i]] = row[i] ?? "";
    }

    const mapped = mapAndFilterAwinRow(rowMap, nowIso);
    if (!mapped.ok) {
      rejected[mapped.reason] = (rejected[mapped.reason] ?? 0) + 1;
      continue;
    }

    validCount += 1;
    if (args.dryRun && sampleRecords.length < 3) {
      sampleRecords.push(mapped.record);
    }

    batch.push(mapped.record);
    if (batch.length >= args.batchSize) {
      await flushBatch(supabase, batch, args.dryRun);
      batchCount += 1;
      batch = [];
    }
  }

  if (batch.length > 0) {
    await flushBatch(supabase, batch, args.dryRun);
    batchCount += 1;
    batch = [];
  }

  let staleMarkedCount = 0;
  if (!args.dryRun && validCount > 0 && supabase) {
    const { data: staleData, error: staleErr } = await supabase.rpc(
      "mark_stale_merchant_offers",
      { older_than_hours: args.staleHours }
    );
    if (staleErr) {
      throw new Error(`Erreur mark_stale_merchant_offers : ${staleErr.message}`);
    }
    staleMarkedCount = Number(staleData ?? 0);
  }

  const memMb = Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10;
  console.log(
    JSON.stringify(
      {
        mode: args.dryRun ? "dry-run" : "live",
        durationMs: Date.now() - startedAt,
        totalRowsRead: totalRead,
        validRowsAccepted: validCount,
        batchesProcessed: batchCount,
        staleMarkedOutOfStock: staleMarkedCount,
        rejectedByReason: rejected,
        rssMemoryMb: memMb,
        ...(args.dryRun ? { sampleRecords } : {}),
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(
    "[sync-awin] Échec :",
    err instanceof Error ? err.message : String(err)
  );
  process.exit(1);
});
