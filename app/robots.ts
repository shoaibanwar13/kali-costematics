import type { MetadataRoute } from "next";
import { SITE_URL } from "./lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Per-visitor pages. They also carry a noindex tag; this saves crawl budget.
        // /verify: every visit to /verify/{code} counts as a check of that code, and crawlers run scripts.
        disallow: ["/cart", "/checkout", "/order-confirmation", "/account", "/wishlist", "/search", "/style-guide", "/admin", "/verify"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
