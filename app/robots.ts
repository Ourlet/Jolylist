import type { MetadataRoute } from "next";
import { LEGAL_CONFIG } from "@/lib/legal-config";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/liste/demo", "/idees-cadeaux"],
        disallow: [
          "/dashboard/",
          "/admin/",
          "/api/",
          "/login",
          "/auth/",
          "/liste/",
        ],
      },
    ],
    sitemap: `${LEGAL_CONFIG.appUrl}/sitemap.xml`,
    host: LEGAL_CONFIG.appUrl,
  };
}
