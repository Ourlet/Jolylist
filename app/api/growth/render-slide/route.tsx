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
  format?: string;
  slideIndex?: number;
  totalSlides?: number;
  bgImageUrl?: string;
  productImageUrl?: string;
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
    .normalize("NFC")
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
      format: readString("format")?.trim(),
      slideIndex: readInt("slideIndex"),
      totalSlides: readInt("totalSlides"),
      bgImageUrl: bgImageUrl?.trim(),
      productImageUrl: readString("productImageUrl")?.trim(),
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

  const isFacebook4x5 =
    String(input.format ?? "")
      .trim()
      .toLowerCase() === "facebook_4x5";

  const isLegacyPinterest =
    !isFacebook4x5 &&
    String(creativeRow?.format ?? "")
      .trim()
      .toLowerCase() === "pinterest_pin" &&
    !hasExplicitBgParam &&
    input.slideIndex === undefined;

  const width = isFacebook4x5 ? 1080 : isLegacyPinterest ? 1000 : 1080;
  const height = isFacebook4x5 ? 1350 : isLegacyPinterest ? 1500 : 1920;

  if (isFacebook4x5) {
    const illustrationKind = pickFacebookIllustrationKind(badge, title);
    const fbTitleSize = title.length > 36 ? 62 : 72;
    const fbFooterLabel = pillCta || "Lien en 1er commentaire";

    const fbImage = new ImageResponse(
      (
        <div
          style={{
            width,
            height,
            position: "relative",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            backgroundImage:
              "linear-gradient(155deg, #1B4332 0%, #143627 55%, #0F291E 100%)",
            color: "#FFFFFF",
            fontFamily: "sans-serif",
            paddingTop: 88,
            paddingLeft: 80,
            paddingRight: 80,
            paddingBottom: 72,
            overflow: "hidden",
          }}
        >
          {/* Accents graphiques discrets aux couleurs Jolylist */}
          <div
            style={{
              position: "absolute",
              top: -120,
              right: -120,
              width: 420,
              height: 420,
              borderRadius: 999,
              backgroundColor: "rgba(250, 247, 242, 0.06)",
              display: "flex",
            }}
          />
          <div
            style={{
              position: "absolute",
              bottom: -140,
              left: -100,
              width: 380,
              height: 380,
              borderRadius: 999,
              backgroundColor: "rgba(200, 109, 81, 0.14)",
              display: "flex",
            }}
          />

          {/* Bloc supérieur : en-tête + titre + sous-titre */}
          <div
            style={{
              position: "relative",
              display: "flex",
              flexDirection: "column",
              width: "100%",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                marginBottom: 44,
              }}
            >
              <span
                style={{
                  fontSize: 38,
                  fontWeight: 700,
                  color: "#FAF7F2",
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
                  backgroundColor: "#F9EAE6",
                  color: "#A64B3A",
                  borderRadius: 999,
                  padding: "12px 26px",
                  fontSize: 22,
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                }}
              >
                {badge}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                width: 96,
                height: 6,
                borderRadius: 999,
                backgroundColor: "#C86D51",
                marginBottom: 30,
              }}
            />

            <div
              style={{
                display: "flex",
                fontSize: fbTitleSize,
                fontWeight: 800,
                lineHeight: 1.1,
                color: "#FFFFFF",
                textAlign: "left",
                letterSpacing: "-0.02em",
              }}
            >
              {title}
            </div>

            {subtitle && (
              <div
                style={{
                  display: "flex",
                  marginTop: 26,
                  fontSize: 32,
                  fontWeight: 400,
                  lineHeight: 1.38,
                  color: "rgba(250, 247, 242, 0.90)",
                  textAlign: "left",
                }}
              >
                {subtitle}
              </div>
            )}
          </div>

          {/* Carte illustration éditoriale SVG systématique (100 % fiable Satori) */}
          <div
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "100%",
              height: 390,
              backgroundColor: "#FAF7F2",
              borderRadius: 28,
              border: "2px solid rgba(255, 255, 255, 0.16)",
              marginTop: 32,
              marginBottom: 24,
              boxShadow: "0 18px 40px rgba(0, 0, 0, 0.22)",
            }}
          >
            {renderFacebookIllustration(illustrationKind)}
          </div>

          {/* Pied éditorial sobre (zéro faux bouton non cliquable) */}
          <div
            style={{
              position: "relative",
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
              paddingTop: 28,
              borderTop: "1px solid rgba(250, 247, 242, 0.22)",
            }}
          >
            <span
              style={{
                fontSize: 28,
                fontWeight: 500,
                color: "rgba(250, 247, 242, 0.85)",
              }}
            >
              {fbFooterLabel}
            </span>
            <span
              style={{
                fontSize: 26,
                fontWeight: 600,
                color: "rgba(250, 247, 242, 0.65)",
              }}
            >
              jolylist.com
            </span>
          </div>
        </div>
      ),
      {
        width,
        height,
      }
    );

    fbImage.headers.set("Cache-Control", "no-store");
    fbImage.headers.set("X-Robots-Tag", "noindex, nofollow");
    return fbImage;
  }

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

type FacebookIllustrationKind = "guide" | "creatif" | "actu" | "audit";

function normalizeForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Sélectionne une illustration éditoriale SVG selon le pilier/sujet du post Facebook.
 */
function pickFacebookIllustrationKind(
  badge: string,
  title: string
): FacebookIllustrationKind {
  const haystack = normalizeForMatch(`${badge} ${title}`);
  if (/(actu|news|tendance|sortie)/.test(haystack)) {
    return "actu";
  }
  if (/(audit|decryptage|avis|test|verdict)/.test(haystack)) {
    return "audit";
  }
  if (
    /(sans ecran|creatif|creativ|livre|lecture|montessori|bois|dessin|imaginaire)/.test(
      haystack
    )
  ) {
    return "creatif";
  }
  return "guide";
}

/**
 * Illustrations vectorielles plates 100 % compatibles Satori (primitives SVG uniquement,
 * zéro dépendance externe, zéro filtre ni dégradé SVG).
 */
function renderFacebookIllustration(kind: FacebookIllustrationKind) {
  if (kind === "creatif") {
    return (
      <svg width="780" height="320" viewBox="0 0 780 320" fill="none">
        {/* Halos pastel */}
        <circle cx="220" cy="164" r="118" fill="#E8F0EC" />
        <circle cx="565" cy="158" r="112" fill="#F9EAE6" />

        {/* Étagère / sol */}
        <rect x="86" y="264" width="608" height="10" rx="5" fill="#D8E2DC" />

        {/* Pile de cubes en bois */}
        <rect x="128" y="182" width="84" height="82" rx="14" fill="#1B4332" />
        <circle cx="170" cy="223" r="18" fill="#FAF7F2" opacity="0.22" />
        <rect x="218" y="200" width="66" height="64" rx="12" fill="#E9B44C" />
        <polygon points="251,216 266,244 236,244" fill="#FAF7F2" opacity="0.8" />
        <rect
          x="156"
          y="112"
          width="70"
          height="70"
          rx="12"
          fill="#C86D51"
          transform="rotate(-7 156 112)"
        />
        <rect
          x="179"
          y="133"
          width="24"
          height="24"
          rx="5"
          fill="#FAF7F2"
          opacity="0.85"
          transform="rotate(-7 179 133)"
        />

        {/* Livre ouvert au centre */}
        <rect x="308" y="138" width="210" height="126" rx="14" fill="#1B4332" />
        <path
          d="M320 148 Q366 130 413 148 L413 250 Q366 234 320 250 Z"
          fill="#FFFFFF"
        />
        <path
          d="M506 148 Q460 130 413 148 L413 250 Q460 234 506 250 Z"
          fill="#F4EDE3"
        />
        <line x1="413" y1="148" x2="413" y2="250" stroke="#D2C7B8" strokeWidth="3" />
        <line x1="338" y1="174" x2="394" y2="174" stroke="#B6C6BE" strokeWidth="5" strokeLinecap="round" />
        <line x1="338" y1="194" x2="388" y2="194" stroke="#D4DDD8" strokeWidth="5" strokeLinecap="round" />
        <line x1="338" y1="214" x2="380" y2="214" stroke="#D4DDD8" strokeWidth="5" strokeLinecap="round" />
        <circle cx="460" cy="186" r="20" fill="#F4DDD5" />
        <circle cx="460" cy="186" r="9" fill="#C86D51" />
        <line x1="436" y1="224" x2="486" y2="224" stroke="#D2C7B8" strokeWidth="5" strokeLinecap="round" />

        {/* Crayon créatif incliné */}
        <g transform="rotate(24 585 162)">
          <rect x="562" y="88" width="38" height="132" rx="8" fill="#E9B44C" />
          <rect x="562" y="88" width="38" height="24" rx="6" fill="#C86D51" />
          <rect x="562" y="108" width="38" height="10" fill="#FAF7F2" />
          <polygon points="562,220 600,220 581,256" fill="#F4DFC8" />
          <polygon points="574,242 588,242 581,256" fill="#241E1A" />
        </g>

        {/* Étincelles et petits détails */}
        <path
          d="M358 68 L363 82 L377 87 L363 92 L358 106 L353 92 L339 87 L353 82 Z"
          fill="#E9B44C"
        />
        <path
          d="M642 96 L646 106 L656 110 L646 114 L642 124 L638 114 L628 110 L638 106 Z"
          fill="#2D6A4F"
        />
        <circle cx="132" cy="88" r="8" fill="#C86D51" opacity="0.7" />
        <circle cx="654" cy="212" r="10" fill="#1B4332" opacity="0.22" />
      </svg>
    );
  }

  if (kind === "actu") {
    return (
      <svg width="780" height="320" viewBox="0 0 780 320" fill="none">
        <circle cx="255" cy="160" r="118" fill="#E8F0EC" />
        <circle cx="535" cy="160" r="112" fill="#F9EAE6" />
        <rect x="96" y="264" width="588" height="10" rx="5" fill="#D8E2DC" />

        {/* Carte journal éditoriale */}
        <rect
          x="154"
          y="74"
          width="244"
          height="190"
          rx="18"
          fill="#FFFFFF"
          stroke="#1B4332"
          strokeWidth="5"
        />
        <rect x="178" y="98" width="96" height="16" rx="8" fill="#C86D51" />
        <rect x="286" y="98" width="86" height="16" rx="8" fill="#E8F0EC" />
        <rect x="178" y="132" width="110" height="68" rx="10" fill="#D8E8E0" />
        <circle cx="233" cy="166" r="18" fill="#2D6A4F" opacity="0.7" />
        <line x1="306" y1="142" x2="372" y2="142" stroke="#1B4332" strokeWidth="7" strokeLinecap="round" />
        <line x1="306" y1="164" x2="366" y2="164" stroke="#B6C6BE" strokeWidth="6" strokeLinecap="round" />
        <line x1="306" y1="186" x2="358" y2="186" stroke="#D4DDD8" strokeWidth="6" strokeLinecap="round" />
        <line x1="178" y1="224" x2="372" y2="224" stroke="#D4DDD8" strokeWidth="6" strokeLinecap="round" />
        <line x1="178" y1="242" x2="328" y2="242" stroke="#D4DDD8" strokeWidth="6" strokeLinecap="round" />

        {/* Mégaphone terracotta */}
        <g transform="rotate(-12 520 162)">
          <rect x="444" y="148" width="46" height="36" rx="8" fill="#1B4332" />
          <polygon points="490,146 588,104 588,226 490,186" fill="#C86D51" />
          <ellipse cx="588" cy="165" rx="14" ry="61" fill="#A64B3A" />
          <rect x="468" y="182" width="22" height="58" rx="9" fill="#241E1A" />
        </g>

        {/* Ondes sonores */}
        <path
          d="M618 122 Q644 150 618 178"
          stroke="#2D6A4F"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <path
          d="M644 102 Q682 150 644 198"
          stroke="#E9B44C"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <circle cx="428" cy="86" r="9" fill="#E9B44C" />
        <path
          d="M126 112 L130 124 L142 128 L130 132 L126 144 L122 132 L110 128 L122 124 Z"
          fill="#C86D51"
        />
      </svg>
    );
  }

  if (kind === "audit") {
    return (
      <svg width="780" height="320" viewBox="0 0 780 320" fill="none">
        <circle cx="260" cy="160" r="118" fill="#E8F0EC" />
        <circle cx="530" cy="160" r="112" fill="#F9EAE6" />
        <rect x="96" y="264" width="588" height="10" rx="5" fill="#D8E2DC" />

        {/* Bloc jouet / dé stylisé */}
        <rect x="164" y="118" width="136" height="136" rx="22" fill="#E9B44C" />
        <rect x="164" y="118" width="136" height="34" rx="16" fill="#C86D51" opacity="0.25" />
        <circle cx="204" cy="160" r="13" fill="#FAF7F2" />
        <circle cx="260" cy="216" r="13" fill="#FAF7F2" />
        <circle cx="232" cy="188" r="13" fill="#FAF7F2" />

        {/* Loupe d'analyse */}
        <circle cx="298" cy="162" r="56" fill="#FFFFFF" opacity="0.55" />
        <circle cx="298" cy="162" r="56" stroke="#1B4332" strokeWidth="14" />
        <circle cx="282" cy="144" r="12" fill="#FFFFFF" opacity="0.7" />
        <line
          x1="340"
          y1="204"
          x2="386"
          y2="250"
          stroke="#C86D51"
          strokeWidth="18"
          strokeLinecap="round"
        />

        {/* Carte critères / verdict */}
        <rect
          x="426"
          y="78"
          width="218"
          height="186"
          rx="20"
          fill="#FFFFFF"
          stroke="#1B4332"
          strokeWidth="5"
        />
        <rect x="454" y="106" width="84" height="14" rx="7" fill="#1B4332" />

        <circle cx="464" cy="152" r="10" fill="#2D6A4F" />
        <rect x="486" y="146" width="130" height="12" rx="6" fill="#D8E8E0" />
        <rect x="486" y="146" width="106" height="12" rx="6" fill="#2D6A4F" />

        <circle cx="464" cy="190" r="10" fill="#C86D51" />
        <rect x="486" y="184" width="130" height="12" rx="6" fill="#F4DDD5" />
        <rect x="486" y="184" width="76" height="12" rx="6" fill="#C86D51" />

        <circle cx="464" cy="228" r="10" fill="#E9B44C" />
        <rect x="486" y="222" width="130" height="12" rx="6" fill="#F5E9CB" />
        <rect x="486" y="222" width="114" height="12" rx="6" fill="#E9B44C" />

        <path
          d="M128 84 L133 96 L145 101 L133 106 L128 118 L123 106 L111 101 L123 96 Z"
          fill="#2D6A4F"
        />
        <circle cx="654" cy="78" r="9" fill="#C86D51" opacity="0.8" />
      </svg>
    );
  }

  // Défaut : "guide" — Boîte cadeau terracotta + carte liste cochée
  return (
    <svg width="780" height="320" viewBox="0 0 780 320" fill="none">
      <circle cx="268" cy="164" r="118" fill="#F9EAE6" />
      <circle cx="520" cy="158" r="116" fill="#E8F0EC" />
      <rect x="96" y="264" width="588" height="10" rx="5" fill="#D8E2DC" />

      {/* Boîte cadeau Jolylist */}
      <rect x="174" y="142" width="186" height="122" rx="16" fill="#C86D51" />
      <rect x="160" y="114" width="214" height="36" rx="10" fill="#A64B3A" />
      <rect x="252" y="114" width="30" height="150" fill="#FAF7F2" />
      <path
        d="M267 114 C228 114 214 68 242 66 C260 65 266 94 267 114 Z"
        fill="#E9B44C"
      />
      <path
        d="M267 114 C306 114 320 68 292 66 C274 65 268 94 267 114 Z"
        fill="#E9B44C"
      />
      <circle cx="267" cy="112" r="11" fill="#1B4332" />

      {/* Carte liste de cadeaux */}
      <rect
        x="412"
        y="74"
        width="224"
        height="190"
        rx="20"
        fill="#FFFFFF"
        stroke="#1B4332"
        strokeWidth="5"
        transform="rotate(3 412 74)"
      />
      <g transform="rotate(3 412 74)">
        <rect x="442" y="102" width="98" height="14" rx="7" fill="#1B4332" />

        <circle cx="454" cy="146" r="13" fill="#D8E8E0" />
        <path
          d="M448 146 L452 150 L461 141"
          stroke="#1B4332"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line x1="480" y1="146" x2="598" y2="146" stroke="#2D6A4F" strokeWidth="8" strokeLinecap="round" />

        <circle cx="454" cy="188" r="13" fill="#F4DDD5" />
        <path
          d="M448 188 L452 192 L461 183"
          stroke="#A64B3A"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line x1="480" y1="188" x2="582" y2="188" stroke="#C86D51" strokeWidth="8" strokeLinecap="round" />

        <circle cx="454" cy="230" r="13" fill="#D8E8E0" />
        <path
          d="M448 230 L452 234 L461 225"
          stroke="#1B4332"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line x1="480" y1="230" x2="564" y2="230" stroke="#B6C6BE" strokeWidth="8" strokeLinecap="round" />
      </g>

      {/* Étincelles */}
      <path
        d="M144 92 L149 106 L163 111 L149 116 L144 130 L139 116 L125 111 L139 106 Z"
        fill="#E9B44C"
      />
      <path
        d="M652 104 L656 114 L666 118 L656 122 L652 132 L648 122 L638 118 L648 114 Z"
        fill="#2D6A4F"
      />
      <circle cx="378" cy="76" r="8" fill="#C86D51" opacity="0.75" />
    </svg>
  );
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
