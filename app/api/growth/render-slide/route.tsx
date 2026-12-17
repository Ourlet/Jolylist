import { ImageResponse } from "next/og";
import { requireGrowthSecret } from "@/lib/growth-auth";
import { isUuid, parseSafePublicUrl, sanitizePromptText } from "@/lib/security";
import { getSupabaseAdminClient } from "@/lib/stripe";
import { jsonNoStore } from "@/lib/utils";

interface CreativeSlideData {
  kicker?: unknown;
  badge?: unknown;
  headline?: unknown;
  title?: unknown;
  subtitle?: unknown;
  body?: unknown;
  text?: unknown;
  pillCta?: unknown;
  cta?: unknown;
  footer?: unknown;
  bgImageUrl?: unknown;
  imageUrl?: unknown;
}

interface SlideRenderInput {
  creativeId?: string;
  slideIndex?: number;
  totalSlides?: number;
  bgImageUrl?: string;
  badge?: string;
  title?: string;
  subtitle?: string;
  pillCta?: string;
}

const IMAGE_FETCH_TIMEOUT_MS = 4000;
const MAX_BG_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_RE = /^image\/(jpeg|jpg|png|webp)\b/i;

/**
 * Supprime les emojis et symboles Unicode non supportés par la police Satori
 * afin d'éviter tout carré vide (☐) dans les visuels générés.
 */
function cleanSatoriText(value: unknown, maxLen: number): string {
  const base = sanitizePromptText(value, maxLen * 2);
  if (!base) return "";

  const stripped = base
    .replace(
      /[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0E\uFE0F\u200D\u20E3\u200B-\u200F\u2600-\u27BF\u{1F000}-\u{1FAFF}]/gu,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();

  if (!stripped) return "";
  if (stripped.length <= maxLen) return stripped;
  return `${stripped.slice(0, maxLen - 1).trimEnd()}…`;
}

function parseOptionalInt(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);
  }
  return undefined;
}

function normalizeImageUrlForFetch(rawUrl: string): URL | null {
  const parsed = parseSafePublicUrl(rawUrl);
  if (!parsed || parsed.protocol !== "https:") return null;

  if (parsed.hostname.toLowerCase() === "images.unsplash.com") {
    if (!parsed.searchParams.has("fm")) {
      parsed.searchParams.set("fm", "jpg");
    }
    if (!parsed.searchParams.has("q")) {
      parsed.searchParams.set("q", "80");
    }
    if (!parsed.searchParams.has("w")) {
      parsed.searchParams.set("w", "1080");
    }
  }

  return parsed;
}

/**
 * Télécharge l'image de fond côté serveur avec timeout 4s et conversion Base64 Data URI
 * pour un rendu fiable dans Satori (`ImageResponse`), avec repli silencieux vers `null`.
 */
async function fetchBgImageAsDataUri(rawUrl: string): Promise<string | null> {
  const cleanUrl = rawUrl.trim();
  if (!cleanUrl) return null;

  const targetUrl = normalizeImageUrlForFetch(cleanUrl);
  if (!targetUrl) return null;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(targetUrl.toString(), {
      method: "GET",
      signal: controller.signal,
      redirect: "follow",
      headers: {
        Accept: "image/jpeg,image/png,image/webp,image/*;q=0.8",
        "User-Agent": "JolylistRenderSlide/2.0",
      },
    });

    if (!response.ok) return null;

    if (response.url) {
      const finalParsed = parseSafePublicUrl(response.url);
      if (!finalParsed || finalParsed.protocol !== "https:") {
        return null;
      }
    }

    const contentTypeHeader = response.headers.get("content-type") ?? "";
    const mimeMatch = ALLOWED_IMAGE_MIME_RE.exec(contentTypeHeader.trim());
    if (!mimeMatch) return null;

    const declaredLength = Number(response.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BG_IMAGE_BYTES) {
      return null;
    }

    const arrayBuffer = await response.arrayBuffer();
    if (
      arrayBuffer.byteLength === 0 ||
      arrayBuffer.byteLength > MAX_BG_IMAGE_BYTES
    ) {
      return null;
    }

    const mime =
      mimeMatch[1].toLowerCase() === "jpg"
        ? "image/jpeg"
        : `image/${mimeMatch[1].toLowerCase()}`;
    const base64 = Buffer.from(arrayBuffer).toString("base64");
    return `data:${mime};base64,${base64}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function parseSlideRequest(request: Request): Promise<{
  input: SlideRenderInput;
  legacyZeroBasedSlide?: number;
  hasExplicitBgParam: boolean;
}> {
  const { searchParams } = new URL(request.url);
  let body: Record<string, unknown> = {};

  if (request.method === "POST") {
    try {
      const parsed: unknown = await request.json();
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      body = {};
    }
  }

  const readString = (key: string): string | undefined => {
    const bodyVal = body[key];
    if (typeof bodyVal === "string") return bodyVal;
    const queryVal = searchParams.get(key);
    return queryVal !== null ? queryVal : undefined;
  };

  const readInt = (key: string): number | undefined =>
    parseOptionalInt(body[key]) ?? parseOptionalInt(searchParams.get(key));

  const bgImageUrl = readString("bgImageUrl");
  const legacySlide = readInt("slide");

  return {
    input: {
      creativeId: readString("creativeId")?.trim(),
      slideIndex: readInt("slideIndex"),
      totalSlides: readInt("totalSlides"),
      bgImageUrl: bgImageUrl?.trim(),
      badge: readString("badge"),
      title: readString("title"),
      subtitle: readString("subtitle"),
      pillCta: readString("pillCta"),
    },
    legacyZeroBasedSlide: legacySlide,
    hasExplicitBgParam: bgImageUrl !== undefined,
  };
}

async function handleRenderSlide(request: Request): Promise<Response> {
  const auth = requireGrowthSecret(request);
  if (!auth.ok) return auth.response;

  const { input, legacyZeroBasedSlide, hasExplicitBgParam } =
    await parseSlideRequest(request);

  let creativeRow: {
    id: string;
    format: string | null;
    angle: string | null;
    title: string | null;
    caption: string | null;
    slides: unknown;
  } | null = null;

  if (input.creativeId) {
    if (!isUuid(input.creativeId)) {
      return jsonNoStore({ ok: false, error: "creativeId invalide." }, 400);
    }

    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return jsonNoStore(
        { ok: false, error: "Service Supabase Admin indisponible." },
        503
      );
    }

    const { data, error } = await supabaseAdmin
      .from("growth_creatives")
      .select("id, format, angle, title, caption, slides")
      .eq("id", input.creativeId)
      .maybeSingle();

    if (error || !data) {
      if (!input.title) {
        return jsonNoStore({ ok: false, error: "Création introuvable." }, 404);
      }
    } else {
      creativeRow = data;
    }
  }

  const rawSlides = Array.isArray(creativeRow?.slides) ? creativeRow.slides : [];
  const totalSlides = Math.min(
    10,
    Math.max(1, input.totalSlides ?? (rawSlides.length > 0 ? rawSlides.length : 5))
  );

  let slideIndex = input.slideIndex;
  if (slideIndex === undefined && legacyZeroBasedSlide !== undefined) {
    slideIndex = legacyZeroBasedSlide + 1;
  }
  if (slideIndex === undefined) {
    slideIndex = 1;
  }
  if (slideIndex < 1 || slideIndex > totalSlides) {
    return jsonNoStore(
      {
        ok: false,
        error: `Paramètre slideIndex invalide (attendu 1..${totalSlides}).`,
      },
      400
    );
  }

  const slideItem =
    rawSlides[slideIndex - 1] && typeof rawSlides[slideIndex - 1] === "object"
      ? (rawSlides[slideIndex - 1] as CreativeSlideData)
      : null;

  const title =
    cleanSatoriText(input.title, 72) ||
    cleanSatoriText(slideItem?.title ?? slideItem?.headline, 72) ||
    cleanSatoriText(creativeRow?.title, 72);

  if (!title) {
    return jsonNoStore(
      { ok: false, error: "Paramètre title ou creativeId valide requis." },
      400
    );
  }

  const badge =
    cleanSatoriText(input.badge, 28) ||
    cleanSatoriText(slideItem?.badge ?? slideItem?.kicker, 28) ||
    `${slideIndex} / ${totalSlides}`;

  const subtitle =
    cleanSatoriText(input.subtitle, 120) ||
    cleanSatoriText(slideItem?.subtitle ?? slideItem?.body ?? slideItem?.text, 120);

  const pillCta =
    cleanSatoriText(input.pillCta, 52) ||
    cleanSatoriText(slideItem?.pillCta ?? slideItem?.cta ?? slideItem?.footer, 52);

  const candidateBgUrl =
    input.bgImageUrl ||
    (typeof slideItem?.bgImageUrl === "string" ? slideItem.bgImageUrl : "") ||
    (typeof slideItem?.imageUrl === "string" ? slideItem.imageUrl : "");

  const isLegacyPinterest =
    String(creativeRow?.format ?? "")
      .trim()
      .toLowerCase() === "pinterest_pin" &&
    !hasExplicitBgParam &&
    input.slideIndex === undefined;

  const width = isLegacyPinterest ? 1000 : 1080;
  const height = isLegacyPinterest ? 1500 : 1920;

  const bgDataUri = candidateBgUrl
    ? await fetchBgImageAsDataUri(candidateBgUrl)
    : null;

  const useTerracottaBadge = slideIndex === 1 || slideIndex === totalSlides;
  const badgeBg = useTerracottaBadge ? "#F9EAE6" : "#FAF7F2";
  const badgeColor = useTerracottaBadge ? "#A64B3A" : "#1B4332";
  const titleFontSize = title.length > 34 ? 76 : 84;

  const image = new ImageResponse(
    (
      <div
        style={{
          width,
          height,
          position: "relative",
          display: "flex",
          flexDirection: "column",
          backgroundImage: "linear-gradient(180deg, #1B4332 0%, #0F291E 100%)",
          color: "#FFFFFF",
          fontFamily: "sans-serif",
        }}
      >
        {bgDataUri && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={bgDataUri}
            alt=""
            width={width}
            height={height}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width,
              height,
              objectFit: "cover",
            }}
          />
        )}

        {/* Dégradé de lisibilité plein écran (scrim) */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width,
            height,
            display: "flex",
            backgroundImage:
              "linear-gradient(180deg, rgba(15, 28, 22, 0.86) 0%, rgba(15, 28, 22, 0.62) 42%, rgba(15, 28, 22, 0.10) 75%, rgba(15, 28, 22, 0.25) 100%)",
          }}
        />

        {/* Zone de sécurité TikTok / Reels : moitié supérieure uniquement */}
        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            width: "100%",
            paddingTop: isLegacyPinterest ? 90 : 150,
            paddingLeft: 72,
            paddingRight: isLegacyPinterest ? 72 : 130,
          }}
        >
          {/* En-tête discret sur une ligne */}
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
              marginBottom: 48,
            }}
          >
            <span
              style={{
                fontSize: 34,
                fontWeight: 600,
                color: "#FFFFFF",
                letterSpacing: "-0.02em",
              }}
            >
              Jolylist
            </span>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: badgeBg,
                color: badgeColor,
                borderRadius: 999,
                padding: "12px 24px",
                fontSize: 24,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
              }}
            >
              {badge}
            </div>
          </div>

          {/* Titre principal */}
          <div
            style={{
              display: "flex",
              fontSize: titleFontSize,
              fontWeight: 800,
              lineHeight: 1.08,
              color: "#FFFFFF",
              textAlign: "left",
              textShadow: "0 4px 18px rgba(0, 0, 0, 0.32)",
            }}
          >
            {title}
          </div>

          {/* Sous-titre court */}
          {subtitle && (
            <div
              style={{
                display: "flex",
                marginTop: 28,
                fontSize: 38,
                fontWeight: 500,
                lineHeight: 1.35,
                color: "rgba(255, 255, 255, 0.92)",
                textAlign: "left",
              }}
            >
              {subtitle}
            </div>
          )}

          {/* Pastille CTA optionnelle */}
          {pillCta && (
            <div
              style={{
                display: "flex",
                alignSelf: "flex-start",
                alignItems: "center",
                marginTop: 38,
                backgroundColor: "#1B4332",
                color: "#FFFFFF",
                borderRadius: 999,
                padding: "18px 34px",
                fontSize: 32,
                fontWeight: 600,
                border: "2px solid rgba(255, 255, 255, 0.24)",
              }}
            >
              {pillCta}
            </div>
          )}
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

/**
 * GET /api/growth/render-slide?creativeId=...&slide=0..4
 * ou GET /api/growth/render-slide?bgImageUrl=...&slideIndex=1..5&badge=...&title=...
 */
export async function GET(request: Request) {
  return handleRenderSlide(request);
}

/**
 * POST /api/growth/render-slide
 * Rend un visuel PNG 9:16 (1080x1920) avec photo plein écran, scrim et zones de sécurité TikTok/Reels.
 */
export async function POST(request: Request) {
  return handleRenderSlide(request);
}
