import { EDITORIAL_IMAGES } from "@/lib/mock-data";
import {
  checkRateLimit,
  getClientIp,
  isSafeHttpsProductUrl,
  parseSafePublicUrl,
  safeFetchPublicHtml,
} from "@/lib/security";
import { jsonUtf8, readJsonUtf8 } from "@/lib/utils";

const KNOWN_MERCHANTS: Record<string, string> = {
  fnac: "Fnac",
  oxybul: "Oxybul",
  joueclub: "JouéClub",
  natureetdecouvertes: "Nature & Découvertes",
  cultura: "Cultura",
  decathlon: "Decathlon",
  amazon: "Amazon",
  boulanger: "Boulanger",
  "king-jouet": "King Jouet",
  vertbaudet: "Vertbaudet",
  lego: "LEGO",
  laredoute: "La Redoute",
  cdiscount: "Cdiscount",
};

const SUBDOMAIN_PREFIXES = new Set([
  "www",
  "fr",
  "en",
  "de",
  "ch",
  "be",
  "es",
  "it",
  "uk",
  "m",
  "shop",
  "store",
]);

function formatMerchantName(hostname: string): string {
  const parts = hostname.toLowerCase().split(".").filter(Boolean);
  while (parts.length > 2 && SUBDOMAIN_PREFIXES.has(parts[0])) {
    parts.shift();
  }
  const core = parts[0] ?? "boutique";
  if (KNOWN_MERCHANTS[core]) {
    return KNOWN_MERCHANTS[core];
  }
  return core.charAt(0).toUpperCase() + core.slice(1);
}

function isProductCodeSegment(segment: string): boolean {
  return (
    /^\d+$/.test(segment) ||
    /^[a-z]{1,3}\d{4,}$/i.test(segment) ||
    /^(?=[a-z0-9]*\d)[a-z0-9]{6,}$/i.test(segment)
  );
}

function toTitleCase(text: string): string {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function deriveTitleFromUrl(parsed: URL): string {
  const segments = parsed.pathname
    .split("/")
    .map((s) => decodeURIComponent(s.trim()))
    .filter(
      (s) =>
        s &&
        !/^(p|dp|product|produit|produits|fr|shop|item|articles|jouets|jeux)$/i.test(
          s
        ) &&
        !isProductCodeSegment(s)
    );

  const rawSlug =
    segments
      .slice()
      .sort((a, b) => b.length - a.length)[0] ?? "";

  const cleaned = rawSlug
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b(?=[a-z0-9]*\d)[a-z0-9]{6,}\b/gi, "")
    .trim();

  if (cleaned.length >= 3) {
    return toTitleCase(cleaned);
  }
  return `Article sélectionné chez ${formatMerchantName(parsed.hostname)}`;
}

function pickThematicFallbackImage(title: string): string {
  const lower = title.toLowerCase();
  if (/fus[eé]e|espace|plan[eè]te|apollo|astron/.test(lower)) {
    return EDITORIAL_IMAGES.spaceKit;
  }
  if (/dino|rex|fossile|pal[eé]ont/.test(lower)) {
    return EDITORIAL_IMAGES.dinoKit;
  }
  if (/t[eé]lescope|[eé]toile|lune|ciel/.test(lower)) {
    return EDITORIAL_IMAGES.telescope;
  }
  return EDITORIAL_IMAGES.heroGiftBox;
}

function extractMeta(html: string, pattern: RegExp): string | null {
  const match = html.match(pattern);
  return match?.[1]?.trim() || null;
}

function resolveHttpsUrl(candidate: string | null, origin: string): string | null {
  if (!candidate) return null;
  try {
    const resolved = new URL(candidate, origin);
    return isSafeHttpsProductUrl(resolved.toString()) ?? null;
  } catch {
    return null;
  }
}

function extractJsonLdProduct(html: string): {
  title?: string;
  image?: string;
  price?: number;
} {
  const matches = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );

  for (const m of matches) {
    try {
      const raw = JSON.parse(m[1]) as unknown;
      const queue: unknown[] = Array.isArray(raw) ? [...raw] : [raw];
      while (queue.length > 0) {
        const node = queue.shift();
        if (!node || typeof node !== "object") continue;
        const obj = node as Record<string, unknown>;
        if (Array.isArray(obj["@graph"])) {
          queue.push(...(obj["@graph"] as unknown[]));
        }
        const typeVal = obj["@type"];
        const isProduct =
          typeVal === "Product" ||
          (Array.isArray(typeVal) && typeVal.includes("Product"));
        if (!isProduct) continue;

        const title = typeof obj.name === "string" ? obj.name.trim() : undefined;

        let image: string | undefined;
        if (typeof obj.image === "string") {
          image = obj.image;
        } else if (Array.isArray(obj.image) && typeof obj.image[0] === "string") {
          image = obj.image[0];
        } else if (
          obj.image &&
          typeof obj.image === "object" &&
          typeof (obj.image as Record<string, unknown>).url === "string"
        ) {
          image = (obj.image as Record<string, unknown>).url as string;
        }

        let price: number | undefined;
        const offers = Array.isArray(obj.offers) ? obj.offers[0] : obj.offers;
        if (offers && typeof offers === "object") {
          const rawPrice = (offers as Record<string, unknown>).price;
          const num = Number(String(rawPrice ?? "").replace(",", "."));
          if (Number.isFinite(num) && num > 0 && num < 5000) {
            price = Math.round(num * 100) / 100;
          }
        }

        return { title, image, price };
      }
    } catch {
      // Ignorer un bloc JSON-LD invalide
    }
  }
  return {};
}

const EXTRACT_URL_RATE_LIMIT = 25;
const EXTRACT_URL_WINDOW_MS = 5 * 60_000;

/**
 * Extrait les métadonnées produit (titre, marchand, prix, image) depuis une URL e-commerce
 * via HTML/JSON-LD puis Microlink en secours, avec protection anti-SSRF et rate-limiting.
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(
      `extract-url:${getClientIp(request)}`,
      EXTRACT_URL_RATE_LIMIT,
      EXTRACT_URL_WINDOW_MS
    );
    if (!rate.allowed) {
      return Response.json(
        { ok: false, error: "Trop de demandes d'un coup. Réessaie dans quelques instants." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await readJsonUtf8<{ url?: string }>(request);
    const rawUrl = body.url?.trim() ?? "";

    const parsed = parseSafePublicUrl(rawUrl);
    if (!parsed) {
      let syntaxValid = false;
      try {
        new URL(rawUrl);
        syntaxValid = true;
      } catch {
        syntaxValid = false;
      }
      return jsonUtf8(
        {
          ok: false,
          error: syntaxValid
            ? "Cette adresse URL n'est pas autorisée."
            : "Indique un lien valide commençant par https://",
        },
        400
      );
    }

    const merchant = formatMerchantName(parsed.hostname);
    let title = deriveTitleFromUrl(parsed);
    let imageUrl: string | null = null;
    let price = 45;
    let extractedFromPage = false;
    let imageBlockedByMerchant = false;

    try {
      const fetched = await safeFetchPublicHtml(parsed.toString(), 3000, 220_000);

      if (fetched.ok && fetched.html) {
        const html = fetched.html;
        const origin = fetched.finalUrl
          ? new URL(fetched.finalUrl).origin
          : parsed.origin;
        const ld = extractJsonLdProduct(html);

        const ogTitle =
          ld.title ??
          extractMeta(
            html,
            /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i
          ) ??
          extractMeta(
            html,
            /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i
          ) ??
          extractMeta(
            html,
            /<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)["']/i
          ) ??
          extractMeta(html, /<title[^>]*>([^<]+)<\/title>/i);

        const rawImage =
          ld.image ??
          extractMeta(
            html,
            /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i
          ) ??
          extractMeta(
            html,
            /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i
          ) ??
          extractMeta(
            html,
            /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i
          ) ??
          extractMeta(
            html,
            /<meta[^>]+itemprop=["']image["'][^>]+content=["']([^"']+)["']/i
          ) ??
          extractMeta(
            html,
            /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i
          );

        const metaPrice =
          extractMeta(
            html,
            /<meta[^>]+property=["']product:price:amount["'][^>]+content=["']([\d.,]+)["']/i
          ) ??
          extractMeta(
            html,
            /<meta[^>]+itemprop=["']price["'][^>]+content=["']([\d.,]+)["']/i
          );

        if (ogTitle) {
          title = ogTitle.replace(/\s*[|\-–]\s*[^|\-–]+$/, "").trim() || ogTitle;
          extractedFromPage = true;
        }
        const resolvedImg = resolveHttpsUrl(rawImage, origin);
        if (resolvedImg) {
          imageUrl = resolvedImg;
        }
        if (ld.price) {
          price = ld.price;
        } else if (metaPrice) {
          const parsedPrice = Number(metaPrice.replace(",", "."));
          if (Number.isFinite(parsedPrice) && parsedPrice > 0 && parsedPrice < 5000) {
            price = Math.round(parsedPrice * 100) / 100;
          }
        }
      } else if (
        fetched.status === 401 ||
        fetched.status === 403 ||
        fetched.status === 429
      ) {
        imageBlockedByMerchant = true;
      }
    } catch {
      imageBlockedByMerchant = true;
    }

    // Secours Microlink si aucune image n'a encore été récupérée
    if (!imageUrl) {
      try {
        const mlRes = await fetch(
          `https://api.microlink.io/?url=${encodeURIComponent(parsed.toString())}`,
          { signal: AbortSignal.timeout(2500) }
        );
        if (mlRes.ok) {
          const mlData = (await mlRes.json()) as {
            status?: string;
            data?: { title?: string; image?: { url?: string } };
          };
          if (mlData.status === "success") {
            const mlImg = resolveHttpsUrl(
              mlData.data?.image?.url ?? null,
              parsed.origin
            );
            if (mlImg) {
              imageUrl = mlImg;
              imageBlockedByMerchant = false;
              extractedFromPage = true;
            }
            if (mlData.data?.title && !extractedFromPage) {
              title = mlData.data.title;
              extractedFromPage = true;
            }
          }
        }
      } catch {
        // Repli propre vers l'illustration thématique
      }
    }

    const finalImageUrl = imageUrl ?? pickThematicFallbackImage(title);

    return jsonUtf8({
      ok: true,
      extractedFromPage,
      imageBlockedByMerchant: !imageUrl && imageBlockedByMerchant,
      gift: {
        title,
        merchant,
        price,
        imageUrl: finalImageUrl,
        externalUrl: parsed.toString(),
      },
    });
  } catch {
    return jsonUtf8(
      { ok: false, error: "Impossible d'analyser ce lien pour le moment." },
      400
    );
  }
}
