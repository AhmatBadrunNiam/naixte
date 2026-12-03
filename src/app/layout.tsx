import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

/**
 * v0.23.3 (SEO/social): the site was invisible to link previews and barely
 * indexed — no og:image, twitter:card "summary" (text-only card), no
 * canonical, no sitemap. This block fixes all four. metadataBase makes
 * every generated URL (canonical, og:image, sitemap) absolute and correct
 * in production; SITE_URL is the deployed origin.
 */
const SITE_URL =
  process.env.SITE_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "NAIXTE — Design anything, free forever",
    template: "%s — NAIXTE",
  },
  description:
    "NAIXTE is a free & open-source graphic design tool. Create social posts, presentations, posters, logos and more with a drag-and-drop editor that works on desktop, tablet and mobile.",
  applicationName: "NAIXTE",
  keywords: [
    "naixte",
    "design tool",
    "open source",
    "canva alternative",
    "free canva alternative",
    "graphic design",
    "templates",
    "drag and drop editor",
    "free design tool",
    "self hosted design tool",
  ],
  authors: [{ name: "AhmatBadrunNiam" }],
  alternates: { canonical: "/" },
  icons: { icon: "/naixte.svg" },
  openGraph: {
    title: "NAIXTE — Design anything, free forever",
    description:
      "Free & open-source graphic design tool. A community-built Canva alternative.",
    siteName: "NAIXTE",
    type: "website",
    url: "/",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "NAIXTE — design anything, free for everyone",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "NAIXTE — Design anything, free forever",
    description:
      "Free & open-source graphic design tool. A community-built Canva alternative.",
    images: ["/og.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#00C4CC",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* shortcut: carries browser data saved under the old key prefix; delete once every browser in use has opened the app */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{Object.keys(localStorage).forEach(function(k){if(k.indexOf('canvix')===0){var n='naixte'+k.slice(6);if(localStorage.getItem(n)===null)localStorage.setItem(n,localStorage.getItem(k));localStorage.removeItem(k)}})}catch(e){}",
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* 60-family design font library (Google Fonts) — subset weights for performance */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- App Router root layout applies to all pages */}
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Poppins:wght@400;600;700;800&family=Montserrat:wght@600;700;800;900&family=Space+Grotesk:wght@500;700&family=Oswald:wght@500;700&family=Raleway:wght@400;700&family=Lato:wght@400;700&family=Open+Sans:wght@400;700&family=Nunito:wght@400;700&family=Quicksand:wght@400;700&family=Rubik:wght@400;700&family=Work+Sans:wght@400;700&family=DM+Sans:wght@400;700&family=Josefin+Sans:wght@400;700&family=Barlow:wght@400;700&family=Manrope:wght@400;700&family=Outfit:wght@400;700&family=Figtree:wght@400;700&family=Playfair+Display:wght@400;700;800&family=Abril+Fatface&family=Roboto+Slab:wght@400;700&family=Lora:wght@400;700&family=Merriweather:wght@400;700&family=Libre+Baskerville:wght@400;700&family=EB+Garamond:wght@400;700&family=Cormorant+Garamond:wght@400;700&family=DM+Serif+Display&family=Prata&family=Bitter:wght@400;700&family=Fraunces:wght@400;700&family=Bodoni+Moda:wght@400;700&family=Cinzel:wght@400;700&family=Bebas+Neue&family=Anton&family=Archivo+Black&family=Lobster&family=Alfa+Slab+One&family=Bungee&family=Righteous&family=Ultra&family=Passion+One:wght@400;700&family=Monoton&family=Rye&family=Titan+One&family=Luckiest+Guy&family=Permanent+Marker&family=Pacifico&family=Caveat:wght@400;700&family=Dancing+Script:wght@400;700&family=Great+Vibes&family=Sacramento&family=Satisfy&family=Kaushan+Script&family=Alex+Brush&family=Allura&family=Parisienne&family=Amatic+SC:wght@400;700&family=Shadows+Into+Light&family=Indie+Flower&family=Kalam:wght@400;700&family=DM+Mono:wght@400;500&family=JetBrains+Mono:wght@400;700&family=Space+Mono:wght@400;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased bg-background text-foreground">
        {/* v0.23.3 (SEO): WebApplication structured data — gives Google a
            machine-readable identity for the app (name, URL, logo, license,
            features) so it can build rich results and entity association.
            Rendered server-side in the layout so every page carries it. */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebApplication",
              name: "NAIXTE",
              url: SITE_URL,
              applicationCategory: "DesignApplication",
              operatingSystem: "Web",
              description:
                "Free & open-source graphic design tool. Create social posts, presentations, posters, logos and more with a drag-and-drop editor that works on desktop, tablet and mobile.",
              image: `${SITE_URL}/og.png`,
              logo: `${SITE_URL}/naixte.svg`,
              offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
              isAccessibleForFree: true,
              featureList:
                "Drag-and-drop editor; 366 free templates; PNG, JPG, WebP, SVG, PDF, PPTX, video and GIF export; AI magic edit, magic write, background removal and translate with your own API keys; real-time collaboration; MCP server for AI agents; self-hosting with Docker",
              author: { "@type": "Person", name: "AhmatBadrunNiam" },
              license: "https://opensource.org/licenses/MIT",
              sameAs: ["https://github.com/AhmatBadrunNiam/naixte"],
            }),
          }}
        />
        {children}
        <Toaster />
      </body>
    </html>
  );
}
