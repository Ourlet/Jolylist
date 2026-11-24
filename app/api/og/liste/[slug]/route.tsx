import { ImageResponse } from "next/og";
import { DEMO_LIST_SLUGS } from "@/lib/auth-helpers";
import { getDemoListById, type GiftList } from "@/lib/mock-data";
import { fetchPublicGiftListBySlug } from "@/lib/supabase";

const IMAGE_WIDTH = 1200;
const IMAGE_HEIGHT = 630;

function truncateLabel(value: string, maxLen: number): string {
  const clean = value.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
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
    : "Liste CadeauBot";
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
      ? `${giftsCount} cadeau${giftsCount > 1 ? "x" : ""} choisis avec soin • ${reservedCount}/${giftsCount} réservé${reservedCount > 1 ? "s" : ""} (zéro doublon)`
      : "Liste gratuite • Zéro doublon • Comparateur de prix IA"
    : "Réservez un cadeau sans créer de compte et profitez du comparateur de prix IA.";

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
              fontFamily: "Georgia, serif",
              fontSize: 34,
              fontWeight: 700,
              color: "#1F4D36",
            }}
          >
            CadeauBot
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
            Comparateur de prix IA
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
