import type { Metadata, Viewport } from "next";
import "./globals.css";
import { KaliProvider } from "./lib/store";
import { PREFS_SCRIPT } from "./lib/prefs-script";
import { BRAND, SITE_URL } from "./lib/seo";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${BRAND.name} — ${BRAND.tagline}`,
    template: `%s — ${BRAND.name}`,
  },
  description: BRAND.description,
  applicationName: BRAND.name,
  // Canonical URLs are set per page (see page.tsx and [...slug]/page.tsx). Setting one here would
  // make every route inherit it and point search engines at the home page.
  openGraph: {
    type: "website",
    siteName: BRAND.name,
    title: BRAND.name,
    description: BRAND.description,
    locale: "en_US",
    images: [{ url: "/og-image", width: 1200, height: 630, alt: BRAND.name }],
  },
  twitter: { card: "summary_large_image", title: BRAND.name, description: BRAND.description, images: ["/og-image"] },
  // app/icon.png, app/apple-icon.png and app/favicon.ico (the lotus mark) and app/manifest.ts are picked up by Next.js.
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#41152f" },
    { media: "(prefers-color-scheme: dark)", color: "#120d10" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // data-scroll-behavior lets Next.js suspend smooth scrolling during route transitions.
    // lang/dir/data-theme are rendered with the defaults and corrected before paint by PREFS_SCRIPT from the
    // shopper's saved language and theme (kept on the device), hence suppressHydrationWarning on <html>.
    <html lang="en" dir="ltr" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFS_SCRIPT }} />
      </head>
      <body>
        <KaliProvider>{children}</KaliProvider>
      </body>
    </html>
  );
}
