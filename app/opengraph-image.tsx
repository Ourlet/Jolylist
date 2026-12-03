import { ImageResponse } from "next/og";

export const alt =
  "Jolylist — La liste de cadeaux enfant sans doublon (et au meilleur prix)";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#FAF6F0",
          padding: "56px 64px",
          border: "14px solid #1F4E3D",
          color: "#241E1A",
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
              backgroundColor: "#E6F0EC",
              color: "#1F4E3D",
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            La liste de cadeaux enfant anti-doublon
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

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div
            style={{
              display: "flex",
              fontFamily: "Georgia, serif",
              fontSize: 64,
              lineHeight: 1.12,
              fontWeight: 700,
              color: "#241E1A",
            }}
          >
            Des cadeaux qui font vraiment mouche, réservés sans doublon.
          </div>

          <div
            style={{
              display: "flex",
              fontSize: 28,
              lineHeight: 1.4,
              color: "#665D55",
            }}
          >
            Idées cadeaux sur mesure • Réservation sans compte • Meilleurs prix
            vérifiés
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: "24px",
            borderTop: "2px solid #EFE8DC",
            fontSize: 22,
            color: "#665D55",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              color: "#A34326",
              fontWeight: 700,
            }}
          >
            Gratuit pour démarrer • 0 % de frais sur les participations
          </div>
          <div style={{ display: "flex" }}>jolylist.com</div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
