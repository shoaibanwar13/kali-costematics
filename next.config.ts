import type { NextConfig } from "next";

// `next dev` rejects requests from other hosts by default. The mobile app opens the Shade Passport
// and try-on pages in a WebView from your LAN address (e.g. 192.168.1.20), so list those hosts in
// NEXT_ALLOWED_DEV_ORIGINS (comma-separated) in `.env.local`. Has no effect on production builds.
const allowedDevOrigins = (process.env.NEXT_ALLOWED_DEV_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Where this server forwards /api/v1 and /media. With it, one public origin (a tunnel, or a single domain in
// production) serves the site and the API together, which is what the Kali app's WebView needs: the try-on
// page and its API calls come from the same HTTPS host. See lib/api.ts for the browser side.
const apiOrigin = (process.env.API_PROXY_ORIGIN ?? "http://127.0.0.1:8000").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  output: "standalone",
  ...(allowedDevOrigins.length ? { allowedDevOrigins } : {}),
  async rewrites() {
    return [
      { source: "/api/v1/:path*", destination: `${apiOrigin}/api/v1/:path*` },
      { source: "/media/:path*", destination: `${apiOrigin}/media/:path*` },
    ];
  },
};

export default nextConfig;
