import type { MetadataRoute } from "next";
import { getPublicSiteUrl } from "@/lib/legal-config";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getPublicSiteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/mentions-legales",
          "/cgv",
          "/confidentialite",
          "/dashboard",
          "/admin",
          "/api/",
        ],
      },
    ],
    host: siteUrl,
  };
}
