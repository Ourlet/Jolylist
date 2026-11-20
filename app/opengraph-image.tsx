import { ImageResponse } from "next/og";

export const alt =
  "CadeauBot — Des cadeaux choisis avec soin, financés ensemble";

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
              backgroundColor: "#D8EFE2",
              color: "#1F4D36",
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            Personal Shopper IA &amp; Cagnotte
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

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div
            style={{
              display: "flex",
              fontFamily: "Georgia, serif",
              fontSize: 64,
              lineHeight: 1.12,
              fontWeight: 700,
              color: "#1C241E",
            }}
          >
            Des cadeaux choisis avec soin, financés ensemble.
          </div>

          <div
            style={{
              display: "flex",
              fontSize: 28,
              lineHeight: 1.4,
              color: "#4F5A51",
            }}
          >
            Curation sur-mesure par IA • Cagnotte Stripe sans création de compte
            • Achat conciergerie au meilleur prix
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: "24px",
            borderTop: "2px solid #EAE4DC",
            fontSize: 22,
            color: "#4F5A51",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              color: "#C65D3B",
              fontWeight: 700,
            }}
          >
            Paiements 100 % sécurisés par Stripe
          </div>
          <div style={{ display: "flex" }}>cadeaubot.fr</div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
