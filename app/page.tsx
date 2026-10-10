import type { Metadata } from "next";
import { ldJson, organizationLd, websiteLd } from "./lib/seo";
import KaliSite from "./ui/KaliSite";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson([organizationLd(), websiteLd()]) }} />
      <KaliSite route="/" />
    </>
  );
}
