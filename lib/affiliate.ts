import { isPrivateOrBlockedHostname, parseSafePublicUrl } from "@/lib/security";

export type AffiliateNetwork = "amazon" | "skimlinks" | "curated" | "direct";

export interface AffiliateLinkResult {
  url: string;
  network: AffiliateNetwork;
}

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

const AMAZON_HOST_RE =
  /(?:^|\.)amazon\.(fr|de|es|it|co\.uk|com|nl|be|se|pl)$/i;

function isAlreadyAffiliatedUrl(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase();
  if (
    host === "go.skimresources.com" ||
    host.endsWith(".skimresources.com") ||
    host === "www.awin1.com" ||
    host === "awin1.com" ||
    host === "track.effiliation.com"
  ) {
    return true;
  }

  const utm = parsed.searchParams.get("utm_source")?.toLowerCase();
  return (
    parsed.searchParams.has("awc") ||
    parsed.searchParams.has("aff_id") ||
    parsed.searchParams.has("eff_cpt") ||
    utm === "cadeaubot" ||
    utm === "jolylist"
  );
}

/**
 * Réécrit de façon sécurisée une URL marchande en lien affilié Jolylist.
 * Refuse les URLs non publiques/SSRF ou les raccourcisseurs de liens.
 */
export function buildAffiliateUrl(
  rawUrl: string,
  merchant?: string | null
): AffiliateLinkResult | null {
  void merchant;
  const parsed = parseSafePublicUrl(rawUrl);
  if (!parsed) return null;

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (isPrivateOrBlockedHostname(host) || SHORTENER_HOSTS.has(host)) {
    return null;
  }

  // 1. Liens Amazon : injection ou préservation du tag Partenaire
  if (AMAZON_HOST_RE.test(host)) {
    const amazonTag = process.env.AFFILIATE_AMAZON_FR_TAG?.trim();
    if (amazonTag && !amazonTag.toLowerCase().startsWith("votre")) {
      parsed.searchParams.set("tag", amazonTag);
      return { url: parsed.toString(), network: "amazon" };
    }
    if (parsed.searchParams.has("tag")) {
      return { url: parsed.toString(), network: "curated" };
    }
    return { url: parsed.toString(), network: "direct" };
  }

  // 2. Liens déjà affiliés (catalogue éditorial ou réseau partenaire explicite)
  if (isAlreadyAffiliatedUrl(parsed)) {
    return { url: parsed.toString(), network: "curated" };
  }

  // 3. Marchands tiers via Skimlinks si configuré
  const skimId = process.env.AFFILIATE_SKIMLINKS_ID?.trim();
  if (skimId && !skimId.toLowerCase().includes("votre_id")) {
    const skimUrl = new URL("https://go.skimresources.com/");
    skimUrl.searchParams.set("id", skimId);
    skimUrl.searchParams.set("url", parsed.toString());

    const appOrigin = process.env.NEXT_PUBLIC_APP_URL?.trim();
    if (appOrigin) {
      const parsedApp = parseSafePublicUrl(appOrigin);
      if (parsedApp) {
        skimUrl.searchParams.set("sref", parsedApp.origin);
      }
    }

    return { url: skimUrl.toString(), network: "skimlinks" };
  }

  return { url: parsed.toString(), network: "direct" };
}
