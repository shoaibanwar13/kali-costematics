import type { MetadataRoute } from "next";
import { BRAND } from "./lib/seo";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.name,
    short_name: "Kali",
    description: BRAND.description,
    start_url: "/",
    display: "standalone",
    background_color: "#faf5f0",
    theme_color: "#41152f",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/logo-mark.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
