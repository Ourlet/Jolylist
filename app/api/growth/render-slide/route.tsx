import { ImageResponse } from "next/og";
import { requireGrowthSecret } from "@/lib/growth-auth";
import { isUuid, sanitizePromptText } from "@/lib/security";
import { getSupabaseAdminClient } from "@/lib/stripe";
import { jsonNoStore } from "@/lib/utils";

interface CreativeSlideData {
  kicker?: unknown;
  badge?: unknown;
  headline?: unknown;
  title?: unknown;
  body?: unknown;
  text?: unknown;
  bullets?: unknown;
  highlight?: unknown;
  cta?: unknown;
  footer?: unknown;
}

function truncateText(input: string, maxLen: number): string {
  const clean = input.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function normalizeSlideData(
  rawSlides: unknown,
  slideIndex: number,
  fallbackTitle: string,
  fallbackCaption: string,
  fallbackAngle: string
): {
  kicker: string;
  headline: string;
  body: string;
  bullets: string[];
  cta: string;
  totalSlides: number;
} {
  const list = Array.isArray(rawSlides) ? rawSlides : [];
  const totalSlides = Math.max(1, list.length);
  const raw =
    list[slideIndex] && typeof list[slideIndex] === "object"
      ? (list[slideIndex] as CreativeSlideData)
      : null;

  const kicker =
    sanitizePromptText(raw?.badge ?? raw?.kicker, 48) ||
    fallbackAngle ||
    "Sélection Jolylist";
  const headline =
    sanitizePromptText(raw?.headline ?? raw?.title, 110) ||
    truncateText(fallbackTitle, 110);
  const body =
    sanitizePromptText(raw?.body ?? raw?.text, 240) ||
    truncateText(fallbackCaption, 220);

  const rawBullets = Array.isArray(raw?.bullets) ? raw.bullets : [];
  const bullets = rawBullets
    .map((b) => sanitizePromptText(b, 90))
    .filter(Boolean)
    .slice(0, 4);

  const highlightText = sanitizePromptText(raw?.highlight, 90);
  if (highlightText && bullets.length === 0) {
    bullets.push(highlightText);
  }

  const cta =
    sanitizePromptText(raw?.footer ?? raw?.cta, 60) ||
    "Crée ta liste gratuite sur jolylist.com";

  return { kicker, headline, body, bullets, cta, totalSlides };
}

/**
 * GET /api/growth/render-slide?creativeId=...&slide=0..4
 * Rend un visuel PNG Jolylist via `ImageResponse` pour Pinterest (`1000x1500`) ou TikTok/Reels (`1080x1920`).
 */
export async function GET(request: Request) {
  const auth = requireGrowthSecret(request);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const creativeId = searchParams.get("creativeId")?.trim() ?? "";
  const rawSlide = searchParams.get("slide")?.trim() ?? "0";
  const slideIndex = Number.parseInt(rawSlide, 10);

  if (!isUuid(creativeId)) {
    return jsonNoStore({ ok: false, error: "creativeId invalide." }, 400);
  }
  if (
    !Number.isInteger(slideIndex) ||
    slideIndex < 0 ||
    slideIndex > 4 ||
    String(slideIndex) !== rawSlide
  ) {
    return jsonNoStore(
      { ok: false, error: "Paramètre slide invalide (attendu 0..4)." },
      400
    );
  }

  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin) {
    return jsonNoStore(
      { ok: false, error: "Service Supabase Admin indisponible." },
      503
    );
  }

  const { data: creative, error } = await supabaseAdmin
    .from("growth_creatives")
    .select("id, format, angle, title, caption, slides")
    .eq("id", creativeId)
    .maybeSingle();

  if (error || !creative) {
    return jsonNoStore({ ok: false, error: "Création introuvable." }, 404);
  }

  const format = String(creative.format ?? "").trim().toLowerCase();
  const isPinterest = format === "pinterest_pin";
  const width = isPinterest ? 1000 : 1080;
  const height = isPinterest ? 1500 : 1920;

  // Marges de sécurité TikTok/Reels (top 210px, bottom 340px, droite 150px) vs Pinterest (72px)
  const padTop = isPinterest ? 72 : 210;
  const padBottom = isPinterest ? 72 : 340;
  const padLeft = isPinterest ? 72 : 76;
  const padRight = isPinterest ? 72 : 150;

  const slide = normalizeSlideData(
    creative.slides,
    slideIndex,
    sanitizePromptText(creative.title, 120) || "Idées cadeaux sans doublon",
    sanitizePromptText(creative.caption, 240) ||
      "Des idées vérifiées pour toute la famille, sans compte invité et 0 % de frais.",
    sanitizePromptText(creative.angle, 48)
  );

  const image = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#FAF6F0",
          color: "#241E1A",
          fontFamily: "sans-serif",
          paddingTop: padTop,
          paddingBottom: padBottom,
          paddingLeft: padLeft,
          paddingRight: padRight,
          border: "16px solid #1F4E3D",
        }}
      >
        {/* Barre marque & badge slide */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
            }}
          >
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 12,
                backgroundColor: "#1F4E3D",
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 28,
                fontWeight: 700,
              }}
            >
              J
            </div>
            <span
              style={{
                fontSize: 32,
                fontWeight: 700,
                color: "#1F4E3D",
              }}
            >
              Jolylist
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "10px 22px",
              borderRadius: 999,
              backgroundColor: "#FBECE7",
              color: "#7A2E17",
              fontSize: 24,
              fontWeight: 700,
            }}
          >
            {isPinterest
              ? truncateText(slide.kicker, 30)
              : `${slideIndex + 1} / ${slide.totalSlides} • ${truncateText(slide.kicker, 24)}`}
          </div>
        </div>

        {/* Carte éditoriale centrale */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 28,
            backgroundColor: "#FFFFFF",
            borderRadius: 36,
            border: "3px solid #DFD5C5",
            padding: isPinterest ? "52px 48px" : "48px 44px",
          }}
        >
          <span
            style={{
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#A34326",
            }}
          >
            {truncateText(slide.kicker, 42)}
          </span>

          <div
            style={{
              fontSize: isPinterest ? 56 : 52,
              fontWeight: 800,
              lineHeight: 1.15,
              color: "#241E1A",
              display: "flex",
            }}
          >
            {slide.headline}
          </div>

          {slide.body && (
            <div
              style={{
                fontSize: isPinterest ? 30 : 28,
                lineHeight: 1.45,
                color: "#665D55",
                display: "flex",
              }}
            >
              {slide.body}
            </div>
          )}

          {slide.bullets.length > 0 && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 16,
                marginTop: 8,
              }}
            >
              {slide.bullets.map((bullet, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                    backgroundColor: "#E6F0EC",
                    color: "#16382C",
                    borderRadius: 18,
                    padding: "16px 22px",
                    fontSize: 25,
                    fontWeight: 600,
                  }}
                >
                  <span style={{ color: "#1F4E3D", fontWeight: 800 }}>✓</span>
                  <span>{bullet}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Bandeau CTA bas */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: "#1F4E3D",
            color: "#FFFFFF",
            borderRadius: 24,
            padding: "24px 32px",
          }}
        >
          <span
            style={{
              fontSize: isPinterest ? 26 : 24,
              fontWeight: 700,
            }}
          >
            {truncateText(slide.cta, 48)}
          </span>
          <span
            style={{
              fontSize: 22,
              fontWeight: 600,
              color: "#E6F0EC",
            }}
          >
            Zéro doublon
          </span>
        </div>
      </div>
    ),
    {
      width,
      height,
    }
  );

  image.headers.set("Cache-Control", "no-store");
  image.headers.set("X-Robots-Tag", "noindex, nofollow");
  return image;
}
