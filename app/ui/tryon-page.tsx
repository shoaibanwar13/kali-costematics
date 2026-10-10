"use client";

/**
 * /try-on (the whole-look studio) and /try-on/{slug} (the studio opened on one product). Shareable on the
 * web, and the Kali app opens both in a WebView with `?embed=app` (optionally `&shade=%23b9744e` to preselect
 * a shade). Embedded, "Add to bag" and "Add all to bag" go to the app's own bag as `add-to-bag` /
 * `add-many-to-bag` messages instead of the web bag.
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api } from "../lib/api";
import { postToApp } from "../lib/embed";
import { useApi, useStore } from "../lib/store";
import { isTryOnProduct } from "../lib/virtual-tryon/ProductMapper";
import { NotFound } from "./content";
import { EmbedBar } from "./embed";
import { ErrorState, Loading } from "./shared";

// The studio (and MediaPipe, and the WebGL engine) load only when a try-on page is opened.
const TryOnStudio = dynamic(() => import("./virtual-tryon/TryOnStudio"), { ssr: false, loading: () => <Loading /> });

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function TryOnPage({ slug: rawSlug, embed }: { slug?: string | null; embed: boolean }) {
  const slug = rawSlug ? safeDecode(rawSlug) : null;
  const { t } = useStore();
  const params = useSearchParams();
  const product = useApi(slug ? `product:${slug}` : null, () => api.product(slug ?? ""));
  const productHref = slug ? `/product/${encodeURIComponent(slug)}` : "/shop";
  const shade = (params.get("shade") ?? "").trim().toLowerCase() || null;

  if (slug && product.error?.status === 404) {
    if (!embed) return <NotFound />;
    return (
      <main className="tryon-page">
        <EmbedBar title={t("tryon_product_unavailable")} eyebrow={t("tryon_eyebrow")} embed />
        <div className="state-block">
          <p>{t("tryon_not_found_body")}</p>
        </div>
      </main>
    );
  }
  if (slug && !product.data) {
    return (
      <main className="tryon-page">
        <EmbedBar title={t("tryon_eyebrow")} embed={embed} closeHref="/shop" />
        {product.error ? <ErrorState error={product.error} onRetry={product.reload} /> : <Loading label={t("loading_product")} />}
      </main>
    );
  }
  if (slug && product.data && !isTryOnProduct(product.data)) {
    return (
      <main className="tryon-page">
        <EmbedBar title={product.data.name} eyebrow={t("tryon_eyebrow")} embed={embed} closeHref={productHref} />
        <div className="state-block">
          <h2>{t("tryon_unavailable_title")}</h2>
          <p>{t("vto_unavailable_body", "Virtual try-on works with makeup: lips, complexion, cheeks, eyes and brows.")}</p>
          {!embed && (
            <Link className="text-link" href={productHref}>
              {t("tryon_view_product")}
            </Link>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="tryon-page vto-page">
      <EmbedBar title={product.data?.name ?? t("vto_studio_title", "Virtual try-on")} eyebrow={t("tryon_eyebrow")} embed={embed} closeHref={productHref} />
      <TryOnStudio initialSlug={slug} initialShade={shade} embed={embed} layout="page" onClose={() => (embed ? postToApp({ type: "close" }) : undefined)} />
    </main>
  );
}
