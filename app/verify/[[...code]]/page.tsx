import type { Metadata } from "next";
import VerifyPage from "../../ui/verify";

/**
 * /verify and /verify/{code}: the authenticity check. /verify/{code} is the address inside every printed QR code.
 *
 * Nothing here asks the API about the code: every check is counted, so the one request is made by the browser
 * (app/lib/verify.ts), never by this server render and never for metadata. The page is the same for every code,
 * and is kept out of search results (robots.ts also keeps crawlers, which run scripts, away from /verify).
 */
export const metadata: Metadata = {
  title: "Check a product is genuine",
  description: "Scan the QR code on a Kali product, or type the code printed beside it, to check that it is genuine.",
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ code?: string[] }> }) {
  const { code } = await params;
  return <VerifyPage code={(code ?? []).join("-")} />;
}
