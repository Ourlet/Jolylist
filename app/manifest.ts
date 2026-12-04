import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Jolylist — Listes de cadeaux enfant",
    short_name: "Jolylist",
    description:
      "La liste de cadeaux enfant sans doublon, sans compte et au meilleur prix.",
    start_url: "/",
    display: "standalone",
    background_color: "#FAF6F0",
    theme_color: "#1F4E3D",
    icons: [
      {
        src: "/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
