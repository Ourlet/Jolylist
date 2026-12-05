import { isIP } from "node:net";
import type { LookupAddress } from "node:dns";
import type { IncomingMessage } from "node:http";

const RATE_LIMIT_MAP_CAP = 2000;

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitBucket>();

const SHORTENER_HOSTS = new Set([
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "rb.gy",
  "is.gd",
  "ow.ly",
  "cutt.ly",
  "shorturl.at",
]);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FETCH_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "fr-FR,fr;q=0.9",
  "Accept-Encoding": "identity",
};

/**
 * Extrait l'adresse IP client depuis les en-têtes proxy standards.
 */
export function getClientIp(request: Request): string {
  const vercelXff = request.headers.get("x-vercel-forwarded-for");
  if (vercelXff) {
    const first = vercelXff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return "local";
}

/**
 * Applique un rate-limit fixe en mémoire par clé (avec purge bornée anti-OOM).
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();

  if (rateLimitStore.size >= RATE_LIMIT_MAP_CAP) {
    for (const [k, bucket] of rateLimitStore.entries()) {
      if (bucket.resetAt <= now) {
        rateLimitStore.delete(k);
      }
    }
    if (rateLimitStore.size >= RATE_LIMIT_MAP_CAP) {
      const oldestKey = rateLimitStore.keys().next().value;
      if (oldestKey) rateLimitStore.delete(oldestKey);
    }
  }

  const existing = rateLimitStore.get(key);
  if (!existing || existing.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: Math.ceil(windowMs / 1000) };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

/**
 * Vérifie qu'un nom d'hôte ne cible ni un réseau local/privé ni une IP obfusquée (anti-SSRF).
 */
export function isPrivateOrBlockedHostname(hostname: string): boolean {
  const cleaned = hostname.trim().toLowerCase().replace(/\.+$/, "");
  if (!cleaned) return true;

  if (
    cleaned === "localhost" ||
    cleaned.endsWith(".localhost") ||
    cleaned.endsWith(".local") ||
    cleaned.endsWith(".internal") ||
    cleaned === "0.0.0.0" ||
    cleaned === "::" ||
    cleaned === "::1"
  ) {
    return true;
  }

  // Bloquer tout littéral IPv6 (ex: [::1], [::ffff:127.0.0.1], fc00::/7, fe80::/10)
  if (cleaned.startsWith("[") || cleaned.endsWith("]") || cleaned.includes(":")) {
    return true;
  }

  // Bloquer les entiers décimaux ou hexadécimaux purs (ex: 2130706433, 0x7f000001)
  if (/^\d+$/.test(cleaned) || /^0x[0-9a-f]+$/i.test(cleaned)) {
    return true;
  }

  const octets = cleaned.split(".");
  if (octets.length === 4 && octets.every((part) => /^(0x[0-9a-f]+|\d+)$/i.test(part))) {
    // Bloquer toute notation octale (zéro en tête type 0177.0.0.1) ou hexadécimale
    if (octets.some((part) => /^0x/i.test(part) || (part.length > 1 && part.startsWith("0")))) {
      return true;
    }

    const nums = octets.map((part) => Number(part));
    if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }

    const [a, b] = nums;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }

  return false;
}

/**
 * Valide une URL HTTP/HTTPS publique sûre (sans identifiants ni hôte privé/SSRF).
 */
export function parseSafePublicUrl(rawUrl: string): URL | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }
  if (parsed.port !== "" && parsed.port !== "80" && parsed.port !== "443") {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }
  if (isPrivateOrBlockedHostname(parsed.hostname)) {
    return null;
  }

  return parsed;
}

function isPrivateIpv4Tuple(nums: number[]): boolean {
  if (nums.length !== 4 || nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = nums;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function expandIpv6ToWords(rawIp: string): number[] | null {
  let ip = rawIp.trim().toLowerCase().split("%")[0] ?? "";
  if (ip.startsWith("[") && ip.endsWith("]")) {
    ip = ip.slice(1, -1);
  }
  if (!ip || !ip.includes(":")) return null;

  const lastColon = ip.lastIndexOf(":");
  const tail = ip.slice(lastColon + 1);
  if (tail.includes(".")) {
    const octets = tail.split(".");
    if (octets.length !== 4 || !octets.every((o) => /^\d{1,3}$/.test(o))) {
      return null;
    }
    const nums = octets.map((o) => Number(o));
    if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return null;
    }
    const hi = ((nums[0] << 8) | nums[1]).toString(16);
    const lo = ((nums[2] << 8) | nums[3]).toString(16);
    ip = `${ip.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = ip.split("::");
  if (halves.length > 2) return null;

  let parts: string[];
  if (halves.length === 2) {
    const left = halves[0] ? halves[0].split(":") : [];
    const right = halves[1] ? halves[1].split(":") : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    parts = [...left, ...Array<string>(missing).fill("0"), ...right];
  } else {
    parts = ip.split(":");
    if (parts.length !== 8) return null;
  }

  if (parts.length !== 8 || parts.some((p) => !/^[0-9a-f]{1,4}$/.test(p))) {
    return null;
  }

  return parts.map((p) => Number.parseInt(p, 16));
}

/**
 * Normalise une adresse IP client pour le rate-limit et le hashing (IPv6 regroupée en /64).
 */
export function normalizeIpForRateLimit(rawIp: string): string {
  const cleaned = rawIp.trim().toLowerCase().split("%")[0] ?? "";
  if (!cleaned) return "local";

  const words = expandIpv6ToWords(cleaned);
  if (words) {
    const isIpv4Mapped =
      words[0] === 0 &&
      words[1] === 0 &&
      words[2] === 0 &&
      words[3] === 0 &&
      words[4] === 0 &&
      words[5] === 0xffff;
    if (isIpv4Mapped) {
      const a = (words[6] >> 8) & 0xff;
      const b = words[6] & 0xff;
      const c = (words[7] >> 8) & 0xff;
      const d = words[7] & 0xff;
      return `${a}.${b}.${c}.${d}`;
    }
    return `${words[0].toString(16)}:${words[1].toString(16)}:${words[2].toString(16)}:${words[3].toString(16)}::/64`;
  }

  return cleaned;
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  let ip = rawIp.trim().toLowerCase().split("%")[0] ?? "";
  if (ip.startsWith("[") && ip.endsWith("]")) {
    ip = ip.slice(1, -1);
  }
  if (!ip) return true;

  const ipVersion = isIP(ip);
  if (ipVersion === 0) return true;

  if (ipVersion === 4) {
    const parts = ip.split(".");
    if (parts.length !== 4 || !parts.every((p) => /^\d+$/.test(p))) {
      return true;
    }
    return isPrivateIpv4Tuple(parts.map((p) => Number(p)));
  }

  const words = expandIpv6ToWords(ip);
  if (!words) return true;

  const [w0, w1, w2, w3, w4, w5, w6, w7] = words;

  // Unspecified :: et loopback ::1
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0) {
    if (w6 === 0 && (w7 === 0 || w7 === 1)) return true;
    // IPv4-compatible IPv6 obsolète (::/96)
    return true;
  }

  // IPv4-mapped ::ffff:0:0/96
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0xffff) {
    return isPrivateIpv4Tuple([
      (w6 >> 8) & 0xff,
      w6 & 0xff,
      (w7 >> 8) & 0xff,
      w7 & 0xff,
    ]);
  }

  // IPv4-translated ::ffff:0:0:0/96
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0xffff && w5 === 0) {
    return true;
  }

  // NAT64 64:ff9b::/96 et 64:ff9b:1::/48
  if (w0 === 0x0064 && w1 === 0xff9b) {
    if (w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0) {
      return isPrivateIpv4Tuple([
        (w6 >> 8) & 0xff,
        w6 & 0xff,
        (w7 >> 8) & 0xff,
        w7 & 0xff,
      ]);
    }
    if (w2 === 0x0001) return true;
  }

  // 6to4 2002::/16 (vérifie l'IPv4 embarquée)
  if (w0 === 0x2002) {
    return isPrivateIpv4Tuple([
      (w1 >> 8) & 0xff,
      w1 & 0xff,
      (w2 >> 8) & 0xff,
      w2 & 0xff,
    ]);
  }

  // Discard 100::/64
  if (w0 === 0x0100 && w1 === 0 && w2 === 0 && w3 === 0) return true;

  // Teredo 2001:0000::/32 et Documentation 2001:0db8::/32
  if (w0 === 0x2001 && (w1 === 0 || w1 === 0x0db8)) return true;

  // ULA (fc00::/7), link-local (fe80::/10), site-local (fec0::/10), multicast (ff00::/8)
  if ((w0 & 0xfe00) === 0xfc00) return true;
  if ((w0 & 0xffc0) === 0xfe80) return true;
  if ((w0 & 0xffc0) === 0xfec0) return true;
  if ((w0 & 0xff00) === 0xff00) return true;

  return false;
}

async function resolvePublicAddresses(hostname: string): Promise<LookupAddress[] | null> {
  if (isPrivateOrBlockedHostname(hostname)) return null;
  try {
    const { lookup } = await import("node:dns/promises");
    const records = await lookup(hostname, { all: true });
    if (!Array.isArray(records) || records.length === 0) return null;
    if (!records.every((rec) => !isPrivateOrReservedIp(rec.address))) {
      return null;
    }
    return records;
  } catch {
    return null;
  }
}

async function decodeIncomingHtmlCapped(
  res: IncomingMessage,
  maxBytes: number
): Promise<string> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    res.on("data", (chunk: Buffer) => {
      if (settled) return;
      const remaining = maxBytes - totalBytes;
      if (remaining <= 0) {
        res.destroy();
        finish();
        return;
      }
      if (chunk.byteLength > remaining) {
        chunks.push(chunk.subarray(0, remaining));
        totalBytes += remaining;
        res.destroy();
        finish();
        return;
      }
      chunks.push(chunk);
      totalBytes += chunk.byteLength;
    });

    res.on("end", finish);
    res.on("close", finish);
    res.on("error", (err) => {
      if (settled) return;
      if (totalBytes > 0) {
        finish();
        return;
      }
      settled = true;
      reject(err);
    });
  });

  const combined = Buffer.concat(chunks, totalBytes);
  const encoding = String(res.headers["content-encoding"] ?? "")
    .trim()
    .toLowerCase();

  try {
    if (encoding === "gzip" || encoding === "x-gzip") {
      const { gunzipSync } = await import("node:zlib");
      return gunzipSync(combined, { maxOutputLength: maxBytes * 4 })
        .subarray(0, maxBytes * 2)
        .toString("utf8");
    }
    if (encoding === "deflate") {
      const { inflateSync } = await import("node:zlib");
      return inflateSync(combined, { maxOutputLength: maxBytes * 4 })
        .subarray(0, maxBytes * 2)
        .toString("utf8");
    }
    if (encoding === "br") {
      const { brotliDecompressSync } = await import("node:zlib");
      return brotliDecompressSync(combined, { maxOutputLength: maxBytes * 4 })
        .subarray(0, maxBytes * 2)
        .toString("utf8");
    }
  } catch {
    return "";
  }

  return combined.toString("utf8");
}

function createPinnedLookup() {
  return (
    hostname: string,
    options: unknown,
    callback: (
      err: NodeJS.ErrnoException | null,
      address: string | LookupAddress[],
      family?: number
    ) => void
  ) => {
    void resolvePublicAddresses(hostname).then((records) => {
      const wantsAll =
        Boolean(options && typeof options === "object" && (options as { all?: unknown }).all);
      if (!records || records.length === 0) {
        const err = Object.assign(
          new Error("Blocked or unresolvable private host"),
          { code: "ERR_SSRF_BLOCKED" }
        );
        if (wantsAll) {
          callback(err, []);
        } else {
          callback(err, "", 4);
        }
        return;
      }
      if (wantsAll) {
        callback(null, records);
        return;
      }
      callback(null, records[0].address, records[0].family);
    });
  };
}

async function requestWithPinnedDns(
  targetUrl: URL,
  timeoutMs: number,
  maxBytes: number,
  probeMode: "html" | "head" | "range_get" = "html"
): Promise<{
  status: number;
  locationHeader: string | null;
  contentType: string;
  html: string;
}> {
  const isHttps = targetUrl.protocol === "https:";
  const mod = isHttps ? await import("node:https") : await import("node:http");
  const method = probeMode === "head" ? "HEAD" : "GET";
  const headers: Record<string, string> =
    probeMode === "html"
      ? FETCH_HEADERS
      : {
          ...FETCH_HEADERS,
          Accept: "image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8",
          ...(probeMode === "range_get" ? { Range: "bytes=0-64" } : {}),
        };

  return new Promise((resolve, reject) => {
    let settled = false;
    const req = mod.request(
      targetUrl,
      {
        method,
        headers,
        timeout: timeoutMs,
        lookup: createPinnedLookup() as unknown as NonNullable<
          Parameters<typeof mod.request>[1]
        >["lookup"],
      },
      (res) => {
        const status = res.statusCode ?? 500;
        const rawLoc = res.headers.location;
        const locationHeader = Array.isArray(rawLoc)
          ? rawLoc[0] ?? null
          : rawLoc ?? null;
        const contentType = String(res.headers["content-type"] ?? "")
          .trim()
          .toLowerCase();

        if (probeMode !== "html") {
          res.destroy();
          if (!settled) {
            settled = true;
            resolve({ status, locationHeader, contentType, html: "" });
          }
          return;
        }

        if (status >= 300 && status < 400) {
          res.resume();
          if (!settled) {
            settled = true;
            resolve({ status, locationHeader, contentType, html: "" });
          }
          return;
        }

        const isReadableHtml =
          !contentType ||
          contentType.includes("text/html") ||
          contentType.includes("application/xhtml") ||
          contentType.includes("text/plain");

        if (status < 200 || status >= 300 || !isReadableHtml) {
          res.resume();
          if (!settled) {
            settled = true;
            resolve({ status, locationHeader, contentType, html: "" });
          }
          return;
        }

        void decodeIncomingHtmlCapped(res, maxBytes)
          .then((html) => {
            if (!settled) {
              settled = true;
              resolve({ status, locationHeader, contentType, html });
            }
          })
          .catch((err) => {
            if (!settled) {
              settled = true;
              reject(err);
            }
          });
      }
    );

    const timer = setTimeout(() => {
      req.destroy(new Error("Request timeout"));
    }, Math.max(250, timeoutMs));

    req.on("close", () => clearTimeout(timer));
    req.on("error", (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    req.end();
  });
}

/**
 * Valide qu'une URL produit/image est strictement HTTPS, publique et hors raccourcisseurs de liens.
 */
export function isSafeHttpsProductUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== "string") return undefined;
  const parsed = parseSafePublicUrl(rawUrl);
  if (!parsed || parsed.protocol !== "https:") return undefined;

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (SHORTENER_HOSTS.has(host)) {
    return undefined;
  }

  return parsed.toString();
}

/**
 * Récupère du HTML public avec validation DNS épinglée à la connexion TCP,
 * timeout global partagé et contrôle anti-downgrade sur chaque redirection.
 */
export async function safeFetchPublicHtml(
  rawUrl: string,
  timeoutMs: number,
  maxBytes = 220_000,
  maxRedirects = 3,
  options?: { requireHttpsOnly?: boolean }
): Promise<{ ok: boolean; status: number; html?: string; finalUrl?: string }> {
  let current = parseSafePublicUrl(rawUrl);
  if (!current) {
    return { ok: false, status: 400 };
  }

  const requireHttpsOnly = Boolean(options?.requireHttpsOnly);
  if (requireHttpsOnly && current.protocol !== "https:") {
    return { ok: false, status: 400 };
  }
  const initialWasHttps = current.protocol === "https:";
  const deadline = Date.now() + Math.max(500, timeoutMs);

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 100) {
      return { ok: false, status: 408 };
    }

    let res: Awaited<ReturnType<typeof requestWithPinnedDns>>;
    try {
      res = await requestWithPinnedDns(current, remainingMs, maxBytes);
    } catch {
      return { ok: false, status: 400 };
    }

    if (res.status >= 300 && res.status < 400) {
      if (!res.locationHeader || hop === maxRedirects) {
        return { ok: false, status: res.status };
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(res.locationHeader, current.origin);
      } catch {
        return { ok: false, status: 400 };
      }
      const verified = parseSafePublicUrl(nextUrl.toString());
      if (!verified) {
        return { ok: false, status: 400 };
      }
      if ((requireHttpsOnly || initialWasHttps) && verified.protocol !== "https:") {
        return { ok: false, status: 400 };
      }
      current = verified;
      continue;
    }

    if (res.status < 200 || res.status >= 300) {
      return { ok: false, status: res.status, finalUrl: current.toString() };
    }

    if (
      res.contentType &&
      !res.contentType.includes("text/html") &&
      !res.contentType.includes("application/xhtml") &&
      !res.contentType.includes("text/plain")
    ) {
      return { ok: false, status: 415, finalUrl: current.toString() };
    }

    return {
      ok: true,
      status: res.status,
      html: res.html,
      finalUrl: current.toString(),
    };
  }

  return { ok: false, status: 400 };
}

/**
 * Vérifie qu'une URL d'image HTTPS est joignable (2xx et Content-Type image/*),
 * avec protection SSRF + DNS épinglé.
 */
export async function safeCheckPublicImageUrl(
  rawUrl: string,
  timeoutMs = 2500
): Promise<boolean> {
  let current = parseSafePublicUrl(rawUrl);
  if (!current || current.protocol !== "https:") return false;

  const deadline = Date.now() + Math.max(500, timeoutMs);
  for (let hop = 0; hop <= 2; hop += 1) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 100) return false;

    let res: Awaited<ReturnType<typeof requestWithPinnedDns>>;
    try {
      res = await requestWithPinnedDns(current, remainingMs, 0, "head");
      const headIsRedirect = res.status >= 300 && res.status < 400;
      const headConfirmedImage =
        res.status >= 200 &&
        res.status < 300 &&
        res.contentType.startsWith("image/");
      if (!headIsRedirect && !headConfirmedImage) {
        const rangeRemaining = deadline - Date.now();
        if (rangeRemaining <= 100) return false;
        res = await requestWithPinnedDns(current, rangeRemaining, 0, "range_get");
      }
    } catch {
      return false;
    }

    if (res.status >= 300 && res.status < 400) {
      if (!res.locationHeader || hop === 2) return false;
      try {
        const nextUrl = new URL(res.locationHeader, current.origin);
        const verified = parseSafePublicUrl(nextUrl.toString());
        if (!verified || verified.protocol !== "https:") return false;
        current = verified;
        continue;
      } catch {
        return false;
      }
    }

    return (
      res.status >= 200 &&
      res.status < 300 &&
      res.contentType.startsWith("image/") &&
      !res.contentType.includes("text/html")
    );
  }

  return false;
}

const SOFT_404_TITLE_RE =
  /\b404\b|page\s+(?:introuvable|non\s+trouv[ée]e|inexistante)|not\s+found|produit\s+introuvable|oops.*introuvable/i;

function detectOutOfStockHtml(html: string): boolean {
  const availMatches = html.matchAll(/"availability"\s*:\s*"([^"]{1,100})"/gi);
  let sawInStock = false;
  let sawOutOfStock = false;
  for (const m of availMatches) {
    const val = (m[1] ?? "").toLowerCase();
    if (val.includes("instock")) sawInStock = true;
    else if (
      val.includes("outofstock") ||
      val.includes("discontinued") ||
      val.includes("soldout")
    ) {
      sawOutOfStock = true;
    }
  }
  if (sawOutOfStock && !sawInStock) return true;

  const amzAvail = html.match(/id=["'](?:availability|outOfStock)["'][^>]*>([\s\S]{0,1200}?)<\/div>/i);
  if (
    amzAvail?.[1] &&
    /\b(?:actuellement indisponible|currently unavailable|temporarily out of stock)\b/i.test(
      amzAvail[1]
    )
  ) {
    return true;
  }

  const visibleText = html
    .slice(0, 150_000)
    .replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, " ")
    .replace(/<[^>]+>/g, " ");

  if (
    /\b(?:ce produit n['’]est plus disponible|victime de son succ[èe]s|temporairement indisponible|actuellement indisponible|rupture de stock|en rupture|produit indisponible|indisponible en ligne|plus en stock|bient[ôo]t de retour|article [ée]puis[ée]|stock [ée]puis[ée]|non disponible|currently unavailable|out of stock)\b/i.test(
      visibleText
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Vérifie si une URL produit HTTPS est vivante, en stock, ou s'il s'agit d'un 404 (strict ou soft-404),
 * tout en distinguant les blocages WAF anti-bot (403/429/503).
 */
export async function safeVerifyPublicProductUrl(
  rawUrl: string,
  timeoutMs = 3500
): Promise<{
  alive: boolean;
  definitive404: boolean;
  outOfStock: boolean;
  html?: string;
  finalUrl?: string;
}> {
  const fetched = await safeFetchPublicHtml(rawUrl, timeoutMs, 350_000, 3, {
    requireHttpsOnly: true,
  });

  if (fetched.status === 404 || fetched.status === 410 || fetched.status === 400) {
    return { alive: false, definitive404: true, outOfStock: false };
  }

  if (fetched.ok && fetched.html) {
    const titleMatch = fetched.html.match(/<title\b[^>]{0,200}>([\s\S]{0,400}?)<\/title>/i);
    const titleText = sanitizePromptText(
      (titleMatch?.[1] ?? "").replace(/<[^>]{0,200}>/g, " "),
      200
    );
    if (titleText && SOFT_404_TITLE_RE.test(titleText)) {
      return { alive: false, definitive404: true, outOfStock: false };
    }
    const outOfStock = detectOutOfStockHtml(fetched.html);
    return {
      alive: !outOfStock,
      definitive404: false,
      outOfStock,
      html: fetched.html,
      finalUrl: fetched.finalUrl,
    };
  }

  return { alive: false, definitive404: false, outOfStock: false };
}

const NON_PRODUCT_AGGREGATORS = [
  "idealo.",
  "ledenicheur.",
  "123comparer.",
  "listy.fr",
  "kelkoo.",
  "touslesprix.",
  "comparateur.",
  "shopalike.",
  "shopping.google.",
  "twenga.",
  "amazon.ca",
  "amazon.com",
  "amazon.de",
  "amazon.co.uk",
  "amazon.es",
  "amazon.it",
  "be.shop-orchestra.com",
  "pokemon.com",
  "lsa-conso.fr",
  "dealabs.com",
  "jeuxvideo.com",
  "numerama.com",
  "journaldugeek.com",
  "hothbricks.com",
  "avenuedelabrique.com",
  "king-jouet.lu",
  "king-jouet.ch",
  "king-jouet.be",
  "decathlon.be",
  "fnac.be",
  "fnac.ch",
  "hornbach.lu",
  "inno.be",
  "planethappy.be",
  "monjouet.ma",
];

/**
 * Détecte les pages de recherche, catégories, comparateurs ou pages d'accueil nues
 * qui ne sont pas des fiches produits directes.
 */
export function isNonProductListingUrl(rawUrl: string): boolean {
  const parsed = parseSafePublicUrl(rawUrl);
  if (!parsed) return true;

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const path = parsed.pathname || "/";
  const search = parsed.search || "";

  if (NON_PRODUCT_AGGREGATORS.some((agg) => host === agg || host.includes(agg))) {
    return true;
  }
  if (path === "/" || path === "") return true;
  if (/^\/(fr|fr-fr|search|recherche|rechercher)\/?$/i.test(path)) return true;
  if (/\/q$/i.test(path)) return true;
  if (
    /\/(search|recherche|rechercher|categorie|category|cat|collection|brand|marque|univers|nos-univers|tag)\b/i.test(
      path
    )
  ) {
    return true;
  }
  if (/\/c-[a-z0-9-]+/i.test(path)) return true;

  if (host === "fnac.com" || host.endsWith(".fnac.com")) {
    return !/\/(a\d+|mp\d+)\b/i.test(path);
  }
  if (host === "amazon.fr" || host.endsWith(".amazon.fr")) {
    return !/\/(?:dp|gp\/product)\/[A-Z0-9]{10}\b/i.test(path);
  }
  if (host === "joueclub.fr" || host.endsWith(".joueclub.fr")) {
    return !/-\d{5,}\.html$/i.test(path);
  }
  if (host === "king-jouet.com" || host.endsWith(".king-jouet.com")) {
    return !/(\/jeu-jouet\/|-ref-)/i.test(path);
  }
  if (host === "cultura.com" || host.endsWith(".cultura.com")) {
    return !(/\/p-/i.test(path) && /\.html$/i.test(path));
  }
  if (host === "oxybul.com" || host.endsWith(".oxybul.com") || host === "idkids.com" || host.endsWith(".idkids.com")) {
    return !/(-\d{4,}|\/p\/)/i.test(path);
  }
  if (host === "decathlon.fr" || host.endsWith(".decathlon.fr")) {
    return !/\/p\//i.test(path);
  }
  if (host === "lego.com" || host.endsWith(".lego.com")) {
    return !/^\/fr-fr\/product\//i.test(path);
  }
  if (host === "smythstoys.com" || host.endsWith(".smythstoys.com")) {
    return !(/^\/fr\/fr-fr\//i.test(path) && /\/p\//i.test(path));
  }
  if (
    host === "lagranderecre.fr" ||
    host.endsWith(".lagranderecre.fr") ||
    host === "la-grande-recre.fr"
  ) {
    return !/\d{4,}/.test(path);
  }

  if (/[?&](q|s|k|search|query)=/i.test(search)) return true;

  return false;
}

/**
 * Nettoie un texte saisi par l'utilisateur avant injection dans un prompt IA.
 */
export function sanitizePromptText(input: unknown, maxLen: number): string {
  if (typeof input !== "string") return "";
  return input
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

/**
 * Valide un identifiant UUID standard.
 */
export function isUuid(value: string): boolean {
  return UUID_RE.test(value.trim());
}
