import { ImageResponse } from "next/og";
import { DEMO_LIST_SLUGS } from "@/lib/auth-helpers";
import { getDemoListById, type GiftList } from "@/lib/mock-data";
import { checkRateLimit, getClientIp } from "@/lib/security";
import { fetchPublicGiftListBySlug } from "@/lib/supabase";

const SAFE_SLUG_RE = /^[a-z0-9-]{2,120}$/i;

const IMAGE_WIDTH = 1200;
const IMAGE_HEIGHT = 630;

function truncateLabel(value: string, maxLen: number): string {
  const clean = value.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const rate = checkRateLimit(
    `og-liste:${getClientIp(request)}`,
    60,
    5 * 60_000
  );
  if (!rate.allowed) {
    return new Response("Too many requests", {
      status: 429,
      headers: { "Retry-After": String(rate.retryAfterSeconds) },
    });
  }

  const { slug } = await context.params;
  if (!SAFE_SLUG_RE.test(slug)) {
    return new Response("Not found", { status: 404 });
  }
  let list: GiftList | null = null;

  if (DEMO_LIST_SLUGS.has(slug.toLowerCase())) {
    list = getDemoListById(slug);
  } else {
    try {
      list = await fetchPublicGiftListBySlug(slug);
    } catch {
      list = null;
    }
  }

  const badgeText = list
    ? `${list.occasion}${list.eventDateLabel ? ` • ${list.eventDateLabel}` : ""}`
    : "Liste Jolylist";
  const titleText = list
    ? truncateLabel(list.title, 58)
    : "Liste de cadeaux partagée";

  const giftsCount = list?.gifts.length ?? 0;
  const reservedCount = list
    ? list.gifts.filter(
        (g) =>
          g.status === "reserved" ||
          g.status === "purchased" ||
          g.status === "funded"
      ).length
    : 0;
  const pct =
    list && giftsCount > 0
      ? Math.min(100, Math.round((reservedCount / giftsCount) * 100))
      : 0;

  const subtitleText = list
    ? giftsCount > 0
      ? `${giftsCount} cadeau${giftsCount > 1 ? "x" : ""} choisi${giftsCount > 1 ? "s" : ""} avec soin • ${reservedCount}/${giftsCount} déjà réservé${reservedCount > 1 ? "s" : ""}`
      : "Liste gratuite • Zéro doublon • Meilleurs prix vérifiés"
    : "Réserve un cadeau sans créer de compte et trouve le meilleur prix en un clic.";

  const progressWidthPct = list ? Math.max(pct, 6) : 35;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#FAF8F5",
          padding: "56px 64px",
          border: "14px solid #1F4D36",
          color: "#1C241E",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "10px 22px",
              borderRadius: "999px",
              backgroundColor: "#FCECE6",
              color: "#9B4124",
              fontSize: 22,
              fontWeight: 700,
            }}
          >
            {truncateLabel(badgeText, 46)}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              backgroundColor: "#1F4E3D",
              padding: "10px 20px",
              borderRadius: "14px",
            }}
          >
            <svg width="38" height="38" viewBox="0 0 64 64" fill="none">
              <rect
                x="1.5"
                y="1.5"
                width="61"
                height="61"
                rx="12"
                stroke="#FAF6F0"
                strokeOpacity="0.35"
                strokeWidth="2"
              />
              <path
                d="M35.5 21.2C29.5 21.2 23.5 19.6 24.4 15.2C25.2 11.6 30.5 12.8 35.2 20M35.8 21.2C42 20.4 47.8 16.5 46.2 11.8C44.8 8.2 38.8 10.6 35.6 20"
                stroke="#FFFFFF"
                strokeWidth="3.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M33.5 25.8C37.5 25.4 41.5 24.6 44.5 23.4C43.2 25.2 42.5 26.8 42.5 30.2V43.5C42.5 50.4 37.8 54.8 30.8 54.8C25.2 54.8 21.8 51.7 21.8 47.9C21.8 45.2 23.8 43.2 26.3 43.2C28.4 43.2 30 44.7 30 46.8C30 48.2 29.2 49.3 28.2 50C28.9 51 30 51.6 31.4 51.6C34.6 51.6 36.2 49.1 36.2 43.8V29.8C36.2 27.3 35.3 26.3 33.5 25.8Z"
                fill="#FFFFFF"
              />
              <path
                d="M22.5 28L23.5 31.7L26.7 29.8L24.8 33L28.5 34L24.8 35L26.7 38.2L23.5 36.3L22.5 40L21.5 36.3L18.3 38.2L20.2 35L16.5 34L20.2 33L18.3 29.8L21.5 31.7Z"
                fill="#FBECE7"
              />
            </svg>
            <div
              style={{
                display: "flex",
                fontFamily: "Georgia, serif",
                fontSize: 32,
                fontWeight: 700,
                color: "#FFFFFF",
              }}
            >
              Jolylist
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          <div
            style={{
              display: "flex",
              fontFamily: "Georgia, serif",
              fontSize: 60,
              lineHeight: 1.12,
              fontWeight: 700,
              color: "#1C241E",
            }}
          >
            {titleText}
          </div>

          <div
            style={{
              display: "flex",
              fontSize: 28,
              color: "#3F4A41",
              fontWeight: 500,
            }}
          >
            {subtitleText}
          </div>

          <div
            style={{
              display: "flex",
              width: "100%",
              height: "20px",
              borderRadius: "999px",
              backgroundColor: "#EAE4DC",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                display: "flex",
                width: `${progressWidthPct}%`,
                height: "100%",
                borderRadius: "999px",
                backgroundColor: "#1F4D36",
              }}
            />
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: "22px",
            borderTop: "2px solid #EAE4DC",
            fontSize: 22,
            color: "#4F5A51",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              color: "#1F4D36",
              fontWeight: 700,
            }}
          >
            Liste gratuite • Zéro doublon sans compte
          </div>
          <div style={{ display: "flex", color: "#C65D3B", fontWeight: 700 }}>
            Meilleurs prix vérifiés
          </div>
        </div>
      </div>
    ),
    {
      width: IMAGE_WIDTH,
      height: IMAGE_HEIGHT,
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=300",
      },
    }
  );
}
