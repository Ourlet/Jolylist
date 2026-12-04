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

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().split("%")[0] ?? "";
  if (!ip) return true;

  if (!ip.includes(":")) {
    const parts = ip.split(".");
    if (parts.length !== 4 || !parts.every((p) => /^\d+$/.test(p))) {
      return true;
    }
    return isPrivateIpv4Tuple(parts.map((p) => Number(p)));
  }

  if (ip === "::" || ip === "::1") return true;

  const mappedIpv4Match = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mappedIpv4Match) {
    return isPrivateIpv4Tuple(mappedIpv4Match[1].split(".").map((p) => Number(p)));
  }

  const mappedHexMatch = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (mappedHexMatch) {
    const hi = Number.parseInt(mappedHexMatch[1], 16);
    const lo = Number.parseInt(mappedHexMatch[2], 16);
    return isPrivateIpv4Tuple([(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff]);
  }

  // Bloquer ULA (fc00::/7), link-local (fe80::/10) et multicast (ff00::/8)
  const firstSegment = ip.split(":")[0] ?? "";
  if (firstSegment) {
    const val = Number.parseInt(firstSegment, 16);
    if (!Number.isFinite(val)) return true;
    if ((val & 0xfe00) === 0xfc00) return true;
    if ((val & 0xffc0) === 0xfe80) return true;
    if ((val & 0xff00) === 0xff00) return true;
  }

  return false;
}

async function resolveAndVerifyPublicHost(hostname: string): Promise<boolean> {
  if (isPrivateOrBlockedHostname(hostname)) return false;
  try {
    const { lookup } = await import("node:dns/promises");
    const records = await lookup(hostname, { all: true });
    if (!Array.isArray(records) || records.length === 0) return false;
    return records.every((rec) => !isPrivateOrReservedIp(rec.address));
  } catch {
    return false;
  }
}

async function readResponseTextCapped(
  res: Response,
  maxBytes: number
): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (totalBytes < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - totalBytes;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        totalBytes += remaining;
        break;
      }
      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8").decode(combined);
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
 * Récupère du HTML public en validant manuellement chaque redirection 3xx contre le SSRF.
 */
export async function safeFetchPublicHtml(
  rawUrl: string,
  timeoutMs: number,
  maxBytes = 220_000,
  maxRedirects = 3
): Promise<{ ok: boolean; status: number; html?: string; finalUrl?: string }> {
  let current = parseSafePublicUrl(rawUrl);
  if (!current) {
    return { ok: false, status: 400 };
  }

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    if (!(await resolveAndVerifyPublicHost(current.hostname))) {
      return { ok: false, status: 400 };
    }

    const res = await fetch(current.toString(), {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: FETCH_HEADERS,
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location || hop === maxRedirects) {
        return { ok: false, status: res.status };
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, current.origin);
      } catch {
        return { ok: false, status: 400 };
      }
      const verified = parseSafePublicUrl(nextUrl.toString());
      if (!verified) {
        return { ok: false, status: 400 };
      }
      current = verified;
      continue;
    }

    if (!res.ok) {
      return { ok: false, status: res.status, finalUrl: current.toString() };
    }

    const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
    if (
      contentType &&
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml") &&
      !contentType.includes("text/plain")
    ) {
      return { ok: false, status: 415, finalUrl: current.toString() };
    }

    const html = await readResponseTextCapped(res, maxBytes);
    return {
      ok: true,
      status: res.status,
      html,
      finalUrl: current.toString(),
    };
  }

  return { ok: false, status: 400 };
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
