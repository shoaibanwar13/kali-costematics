import { ImageResponse } from "next/og";
import { BRAND } from "../lib/seo";

// The default 1200x630 share card, used by any page that has no image of its own.
export const dynamic = "force-static";

export function GET() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#41152f", color: "#f4efe9", padding: "72px 80px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 26, letterSpacing: 6, color: "#f1b7c4" }}>
          <div style={{ width: 18, height: 18, borderRadius: 9, background: "#e53255" }} />
          KALI COSMETICS
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 112, lineHeight: 1, fontWeight: 700, letterSpacing: -3 }}>Make your own rules.</div>
          <div style={{ fontSize: 34, color: "#f1b7c4", maxWidth: 900 }}>{BRAND.tagline}</div>
        </div>
        <div style={{ display: "flex", gap: 14 }}>
          {["#f3c9a9", "#d99d74", "#b9744e", "#7d452f", "#8f183d", "#e53255", "#f1b7c4"].map((color) => (
            <div key={color} style={{ width: 56, height: 56, borderRadius: 28, background: color, border: "2px solid rgba(244,239,233,0.35)" }} />
          ))}
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
