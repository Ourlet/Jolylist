import { isPrivateOrBlockedHostname, parseSafePublicUrl } from "@/lib/security";

export type AffiliateNetwork = "amazon" | "awin" | "skimlinks" | "curated" | "direct";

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

const AMAZON_FR_HOST_RE = /(?:^|\.)amazon\.fr$/i;

const AWIN_MERCHANT_ENV_BY_DOMAIN: ReadonlyArray<{
  domains: readonly string[];
  envKey: string;
}> = [
  { domains: ["fnac.com", "fnac.ch"], envKey: "AWIN_MERCHANT_ID_FNAC" },
  { domains: ["cultura.com"], envKey: "AWIN_MERCHANT_ID_CULTURA" },
  {
    domains: ["natureetdecouvertes.com", "natureetdecouvertes.ch"],
    envKey: "AWIN_MERCHANT_ID_NATURE_DECOUVERTES",
  },
  {
    domains: ["orellfuessli.ch", "orellfussli.ch"],
    envKey: "AWIN_MERCHANT_ID_ORELL_FUSSLI",
  },
  { domains: ["oxybul.com", "idkids.com"], envKey: "AWIN_MERCHANT_ID_OXYBUL" },
  { domains: ["vertbaudet.fr"], envKey: "AWIN_MERCHANT_ID_VERTBAUDET" },
  { domains: ["joueclub.fr"], envKey: "AWIN_MERCHANT_ID_JOUECLUB" },
  { domains: ["decathlon.fr"], envKey: "AWIN_MERCHANT_ID_DECATHLON" },
  { domains: ["king-jouet.com"], envKey: "AWIN_MERCHANT_ID_KING_JOUET" },
  { domains: ["boulanger.com"], envKey: "AWIN_MERCHANT_ID_BOULANGER" },
  {
    domains: ["galerieslafayette.com"],
    envKey: "AWIN_MERCHANT_ID_GALERIES_LAFAYETTE",
  },
  {
    domains: ["shop-orchestra.com", "fr.shop-orchestra.com"],
    envKey: "AWIN_MERCHANT_ID_ORCHESTRA",
  },
  {
    domains: ["lagranderecre.fr", "la-grande-recre.fr"],
    envKey: "AWIN_MERCHANT_ID_LA_GRANDE_RECRE",
  },
];

function matchesDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function readAffiliateEnv(key: string): string | null {
  const raw = process.env[key]?.trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (
    lower.startsWith("votre") ||
    lower.includes("votre_id") ||
    lower.startsWith("your")
  ) {
    return null;
  }
  return raw;
}

function readNumericEnv(key: string): string | null {
  const val = readAffiliateEnv(key);
  if (!val || !/^\d+$/.test(val)) return null;
  return val;
}

function resolveAwinMerchantId(host: string): string | null {
  for (const entry of AWIN_MERCHANT_ENV_BY_DOMAIN) {
    if (entry.domains.some((domain) => matchesDomain(host, domain))) {
      return readNumericEnv(entry.envKey);
    }
  }
  return null;
}

function isKnownAwinMerchantDomain(host: string): boolean {
  const cleanHost = host.toLowerCase().replace(/^www\./, "");
  return AWIN_MERCHANT_ENV_BY_DOMAIN.some((entry) =>
    entry.domains.some((domain) => matchesDomain(cleanHost, domain))
  );
}

function isAlreadyAffiliatedUrl(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase();
  if (
    host === "go.skimresources.com" ||
    host.endsWith(".skimresources.com") ||
    host === "www.awin1.com" ||
    host === "awin1.com" ||
    host.endsWith(".awin1.com") ||
    host === "track.effiliation.com"
  ) {
    return true;
  }

  const utm = parsed.searchParams.get("utm_source")?.toLowerCase();
  return (
    (parsed.searchParams.has("awc") && isKnownAwinMerchantDomain(host)) ||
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

  // 1. Liens Amazon : ajout/remplacement du tag Partenaire sur amazon.fr
  if (AMAZON_HOST_RE.test(host)) {
    if (AMAZON_FR_HOST_RE.test(host)) {
      const amazonTag =
        readAffiliateEnv("AMAZON_PARTNER_TAG") ??
        readAffiliateEnv("AFFILIATE_AMAZON_FR_TAG");
      if (amazonTag) {
        parsed.searchParams.set("tag", amazonTag);
        return { url: parsed.toString(), network: "amazon" };
      }
    }
    return {
      url: parsed.toString(),
      network: parsed.searchParams.has("tag") ? "curated" : "direct",
    };
  }

  // 2. Liens déjà affiliés (catalogue éditorial ou réseau partenaire explicite)
  if (
    host === "awin1.com" ||
    host.endsWith(".awin1.com") ||
    (parsed.searchParams.has("awc") && isKnownAwinMerchantDomain(host))
  ) {
    return { url: parsed.toString(), network: "awin" };
  }
  if (isAlreadyAffiliatedUrl(parsed)) {
    return { url: parsed.toString(), network: "curated" };
  }

  // 3. Deep links Awin si AWIN_PUBLISHER_ID et l'ID marchand correspondant sont configurés
  const publisherId = readNumericEnv("AWIN_PUBLISHER_ID");
  const merchantId = resolveAwinMerchantId(host);
  if (publisherId && merchantId) {
    const cleanUrl = parsed.toString();
    const awinUrl = `https://www.awin1.com/cread.php?awinmid=${encodeURIComponent(merchantId)}&awinaffid=${encodeURIComponent(publisherId)}&ued=${encodeURIComponent(cleanUrl)}`;
    return { url: awinUrl, network: "awin" };
  }

  // 4. Marchands tiers via Skimlinks si configuré
  const skimId = readAffiliateEnv("AFFILIATE_SKIMLINKS_ID");
  if (skimId) {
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
