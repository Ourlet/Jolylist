import type { MetadataRoute } from "next";
import { LEGAL_CONFIG } from "@/lib/legal-config";
import { fetchPublishedSeoGuideSlugs } from "@/lib/seo-guides";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticDate = new Date("2026-12-01T00:00:00.000Z");
  const guideSlugs = await fetchPublishedSeoGuideSlugs();

  let latestGuideDate = staticDate;
  const guideEntries: MetadataRoute.Sitemap = guideSlugs.map((item) => {
    const parsed = new Date(item.updatedAt);
    const validDate = Number.isNaN(parsed.getTime()) ? staticDate : parsed;
    if (validDate.getTime() > latestGuideDate.getTime()) {
      latestGuideDate = validDate;
    }
    return {
      url: `${LEGAL_CONFIG.appUrl}/idees-cadeaux/${encodeURIComponent(item.slug)}`,
      lastModified: validDate,
      changeFrequency: "weekly",
      priority: 0.8,
    };
  });

  return [
    {
      url: `${LEGAL_CONFIG.appUrl}/`,
      lastModified: staticDate,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${LEGAL_CONFIG.appUrl}/liste/demo`,
      lastModified: staticDate,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${LEGAL_CONFIG.appUrl}/idees-cadeaux`,
      lastModified: latestGuideDate,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${LEGAL_CONFIG.appUrl}/liste-naissance-minimaliste`,
      lastModified: new Date("2026-12-30T00:00:00.000Z"),
      changeFrequency: "monthly",
      priority: 0.85,
    },
    {
      url: `${LEGAL_CONFIG.appUrl}/modele-liste-cadeaux-noel-ado`,
      lastModified: new Date("2026-12-31T00:00:00.000Z"),
      changeFrequency: "monthly",
      priority: 0.85,
    },
    {
      url: `${LEGAL_CONFIG.appUrl}/comparatif-liste-cadeaux-universelle`,
      lastModified: new Date("2026-12-30T00:00:00.000Z"),
      changeFrequency: "monthly",
      priority: 0.9,
    },
    {
      url: `${LEGAL_CONFIG.appUrl}/liste-cadeaux-sans-frais-cagnotte`,
      lastModified: new Date("2026-12-30T00:00:00.000Z"),
      changeFrequency: "monthly",
      priority: 0.9,
    },
    ...guideEntries,
  ];
}
