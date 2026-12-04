import type { NextConfig } from "next";

function extractOrigin(rawUrl: string | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed || trimmed.includes("votre")) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.origin;
    }
  } catch {
    return null;
  }
  return null;
}

const supabaseOrigin = extractOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL);
const supabaseWsOrigin = supabaseOrigin
  ? supabaseOrigin.replace(/^http/i, "ws")
  : null;
const umamiOrigin = extractOrigin(process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL);

const scriptSrcDirectives = [
  "'self'",
  "'unsafe-inline'",
  ...(process.env.NODE_ENV !== "production" ? ["'unsafe-eval'"] : []),
  "https://stats.jolylist.com",
  ...(umamiOrigin && umamiOrigin !== "https://stats.jolylist.com"
    ? [umamiOrigin]
    : []),
].join(" ");

const connectSrcDirectives = [
  "'self'",
  "https://*.supabase.co",
  "wss://*.supabase.co",
  ...(supabaseOrigin ? [supabaseOrigin] : []),
  ...(supabaseWsOrigin ? [supabaseWsOrigin] : []),
  "https://stats.jolylist.com",
  ...(umamiOrigin && umamiOrigin !== "https://stats.jolylist.com"
    ? [umamiOrigin]
    : []),
].join(" ");

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src ${scriptSrcDirectives}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data: blob:",
  "font-src 'self' data:",
  `connect-src ${connectSrcDirectives}`,
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
