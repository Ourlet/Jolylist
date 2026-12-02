import type { MetadataRoute } from "next";
import { LEGAL_CONFIG } from "@/lib/legal-config";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date("2026-12-01T00:00:00.000Z");

  return [
    {
      url: `${LEGAL_CONFIG.appUrl}/`,
      lastModified,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${LEGAL_CONFIG.appUrl}/liste/demo`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.7,
    },
  ];
}
