import {
  isSafeHttpsProductUrl,
  parseSafePublicUrl,
  safeFetchPublicHtml,
} from "@/lib/security";

export function resolveHttpsUrl(
  candidate: string | null | undefined,
  origin: string
): string | null {
  if (!candidate) return null;
  try {
    const resolved = new URL(candidate.trim(), origin);
    return isSafeHttpsProductUrl(resolved.toString()) ?? null;
  } catch {
    return null;
  }
}

function extractMeta(html: string, pattern: RegExp): string | null {
  const match = html.match(pattern);
  return match?.[1]?.trim() || null;
}

function extractJsonLdImage(html: string): string | null {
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

        if (typeof obj.image === "string") return obj.image;
        if (Array.isArray(obj.image) && typeof obj.image[0] === "string") {
          return obj.image[0];
        }
        if (
          obj.image &&
          typeof obj.image === "object" &&
          typeof (obj.image as Record<string, unknown>).url === "string"
        ) {
          return (obj.image as Record<string, unknown>).url as string;
        }
      }
    } catch {
      // Ignorer un bloc JSON-LD invalide
    }
  }
  return null;
}

function isBareHomepageUrl(parsed: URL): boolean {
  return (
    (parsed.pathname === "/" ||
      parsed.pathname === "" ||
      /^\/(fr|en|fr-fr)\/?$/i.test(parsed.pathname)) &&
    parsed.search === ""
  );
}

function isRejectedNonProductImage(url: string): boolean {
  if (/\.svg(\?|$)/i.test(url)) return true;
  if (
    /akamai|datadome|cloudflare|captcha|access[-_]?denied|bot[-_]?block|share[-_]?icons|previewdoh|\/amazon\.png(\?|$)/i.test(
      url
    )
  ) {
    return true;
  }
  if (
    /(^|[\/_.-])(logo|favicon|apple-touch-icon|brand[-_]?icon|og[-_]?default|default[-_]?og|share[-_]?default|social[-_]?default|placeholder|no[-_]?image)([\/_.-]|$)/i.test(
      url
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Extrait la vraie photo produit HTTPS depuis un document HTML (JSON-LD, Amazon hiRes, OpenGraph).
 */
export function extractProductImageFromHtml(
  html: string,
  origin: string
): string | null {
  const hiResMatch =
    html.match(/"hiRes"\s*:\s*"(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/i) ??
    html.match(/data-old-hires="(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/i);

  const rawImage =
    extractJsonLdImage(html) ??
    hiResMatch?.[1] ??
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
    );

  const resolved = resolveHttpsUrl(rawImage, origin);
  if (resolved && !isRejectedNonProductImage(resolved)) {
    return resolved;
  }
  return null;
}

/**
 * Extrait la vraie photo produit HTTPS d'une page e-commerce via JSON-LD / OpenGraph,
 * puis via Microlink en secours (timeout court pour ne pas ralentir l'IA).
 */
export async function extractProductImageFromUrl(
  rawUrl: string
): Promise<string | null> {
  const parsed = parseSafePublicUrl(rawUrl);
  if (!parsed || parsed.protocol !== "https:" || isBareHomepageUrl(parsed)) {
    return null;
  }

  try {
    const fetched = await safeFetchPublicHtml(parsed.toString(), 2500, 180_000, 3, {
      requireHttpsOnly: true,
    });
    if (fetched.ok && fetched.html) {
      const origin = fetched.finalUrl
        ? new URL(fetched.finalUrl).origin
        : parsed.origin;
      const extracted = extractProductImageFromHtml(fetched.html, origin);
      if (extracted) return extracted;
    }
  } catch {
    // Repli vers Microlink ci-dessous
  }

  try {
    const mlRes = await fetch(
      `https://api.microlink.io/?url=${encodeURIComponent(parsed.toString())}`,
      { signal: AbortSignal.timeout(2500) }
    );
    if (mlRes.ok) {
      const mlData = (await mlRes.json()) as {
        status?: string;
        data?: { image?: { url?: string } };
      };
      if (mlData.status === "success") {
        const resolved = resolveHttpsUrl(
          mlData.data?.image?.url,
          parsed.origin
        );
        if (resolved && !isRejectedNonProductImage(resolved)) return resolved;
      }
    }
  } catch {
    // Aucun visuel externe récupérable
  }

  return null;
}

export interface ProductImageSearchResult {
  imageUrl: string;
  productUrl?: string;
}

function isUsableImageUrl(candidate: string | undefined | null): string | null {
  const safe = isSafeHttpsProductUrl(candidate);
  if (!safe) return null;
  if (isRejectedNonProductImage(safe)) return null;
  return safe;
}

/**
 * Recherche une vraie photo produit HTTPS via Google Images (Serper) ou Brave Images
 * lorsque l'agent ou le webhook n'a pas encore fourni de visuel réel.
 */
export async function searchProductImageByTitle(
  title: string,
  merchant?: string
): Promise<ProductImageSearchResult | null> {
  const query = `${title} ${merchant ?? ""}`.trim();
  if (!query) return null;

  const serperKey =
    process.env.SERPER_API_KEY?.trim() ||
    process.env.serper_API_key?.trim();
  if (serperKey && !serperKey.includes("votre-cle")) {
    try {
      const res = await fetch("https://google.serper.dev/images", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": serperKey,
        },
        body: JSON.stringify({ q: query, gl: "fr", hl: "fr", num: 4 }),
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          images?: { imageUrl?: string; link?: string }[];
        };
        for (const item of data.images ?? []) {
          const validImg = isUsableImageUrl(item.imageUrl);
          if (validImg) {
            const validLink = isSafeHttpsProductUrl(item.link);
            return { imageUrl: validImg, productUrl: validLink };
          }
        }
      }
    } catch {
      // Repli vers Brave Search si configuré
    }
  }

  const braveKey = process.env.BRAVE_API_KEY?.trim();
  if (braveKey && !braveKey.includes("votre-cle")) {
    try {
      const url = `https://api.search.brave.com/res/v1/images/search?q=${encodeURIComponent(query)}&country=FR&search_lang=fr&count=4`;
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
          "X-Subscription-Token": braveKey,
        },
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: {
            url?: string;
            thumbnail?: { src?: string };
            properties?: { url?: string };
          }[];
        };
        for (const item of data.results ?? []) {
          const validImg =
            isUsableImageUrl(item.thumbnail?.src) ??
            isUsableImageUrl(item.properties?.url);
          if (validImg) {
            const validLink = isSafeHttpsProductUrl(item.url);
            return { imageUrl: validImg, productUrl: validLink };
          }
        }
      }
    } catch {
      // Aucun résultat image externe disponible
    }
  }

  return null;
}
