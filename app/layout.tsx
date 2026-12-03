import { Suspense } from "react";
import type { Metadata } from "next";
import { Playfair_Display, Plus_Jakarta_Sans } from "next/font/google";
import Script from "next/script";
import { Navbar } from "@/components/Navbar";
import { SiteFooter } from "@/components/SiteFooter";
import { LEGAL_CONFIG } from "@/lib/legal-config";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const playfairDisplay = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  weight: ["600", "700"],
  style: ["normal", "italic"],
});

const DEFAULT_TITLE =
  "Jolylist — La liste de cadeaux enfant sans doublon (et au meilleur prix)";
const DEFAULT_DESCRIPTION =
  "Indique l'âge et les passions de ton enfant : fais le plein d'idées cadeaux sur mesure, partage un joli lien et laisse tes proches réserver sans doublon ni compte.";

export const metadata: Metadata = {
  metadataBase: new URL(LEGAL_CONFIG.appUrl),
  title: DEFAULT_TITLE,
  description: DEFAULT_DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "fr_FR",
    siteName: "Jolylist",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const umamiScriptUrl = process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL?.trim();
  const umamiWebsiteId = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID?.trim();

  return (
    <html
      lang="fr"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${playfairDisplay.variable} h-full antialiased`}
    >
      <body
        suppressHydrationWarning
        className="flex min-h-full flex-col overflow-x-hidden bg-cream font-sans text-ink"
      >
        <Suspense fallback={null}>
          <Navbar />
        </Suspense>
        <main className="flex w-full min-w-0 flex-1 flex-col overflow-x-clip">
          {children}
        </main>
        <Suspense fallback={null}>
          <SiteFooter />
        </Suspense>
        {umamiScriptUrl && umamiWebsiteId && (
          <Script
            id="umami-analytics"
            src={umamiScriptUrl}
            data-website-id={umamiWebsiteId}
            data-domains="jolylist.com,www.jolylist.com"
            data-exclude-search="true"
            strategy="afterInteractive"
          />
        )}
      </body>
    </html>
  );
}
