/**
 * Server-side helpers for search and social metadata: the site origin, API reads with a short
 * revalidation window, and schema.org JSON-LD builders. Nothing here ships to the browser.
 */
import type { JournalArticle, ProductDetail } from "./api";

// Server-side requests may use a private address (e.g. http://backend:8000 inside Docker).
export const SERVER_API = (process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1").replace(/\/+$/, "");

/** Canonical public origin of the storefront. SITE_URL is convenient for container runtime config. */
export const SITE_URL = (process.env.SITE_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");

export const BRAND = {
  name: "Kali Cosmetics",
  tagline: "High-performance colour and skin-first formulas.",
  description:
    "Kali makes expressive, high-performance makeup and skin-first formulas: foundation, lip colour, eyes and skincare, with a shade for every version of you.",
  currency: "USD",
};

export async function fetchJson<T>(path: string, revalidate = 60): Promise<T | null> {
  try {
    const response = await fetch(`${SERVER_API}${path}`, { signal: AbortSignal.timeout(2500), next: { revalidate } });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Media paths from the API (`/media/...`) resolved against the API host, as absolute URLs. */
export function absoluteMedia(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  if (/^https?:\/\//i.test(value)) return value;
  try {
    return new URL(value, `${new URL(SERVER_API).origin}/`).toString();
  } catch {
    return undefined;
  }
}

export const absolute = (path: string) => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;

type JsonLd = Record<string, unknown>;

export function organizationLd(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: BRAND.name,
    url: SITE_URL,
    logo: absolute("/logo-mark.png"),
  };
}

export function websiteLd(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: BRAND.name,
    url: SITE_URL,
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/search?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

/**
 * Product with one Offer per purchasable variant, so search results can show price and per-shade
 * availability. `aggregateRating` is included only when the product has approved customer reviews:
 * `rating` and `review_count` are computed from those reviews, and empty or placeholder rating markup
 * is treated as spam by search engines.
 */
export function productLd(product: ProductDetail): JsonLd {
  const url = absolute(`/product/${product.slug}`);
  const images = [product.image_url, ...(product.images ?? []).map((image) => image.url)].map(absoluteMedia).filter(Boolean);
  const variants = product.variants?.length ? product.variants : [];
  const offers = variants.map((variant) => ({
    "@type": "Offer",
    sku: variant.sku,
    name: variant.shade_hex ? `${product.name} — ${variant.name}` : product.name,
    price: variant.price.toFixed(2),
    priceCurrency: BRAND.currency,
    availability: variant.available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    itemCondition: "https://schema.org/NewCondition",
    url,
  }));
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description,
    category: product.category,
    // The maker: Kali's own label or the stocked brand the product belongs to.
    brand: { "@type": "Brand", name: product.brand?.name ?? BRAND.name },
    ...(images.length ? { image: images } : {}),
    ...(variants.length === 1 ? { sku: variants[0].sku } : {}),
    ...(product.review_count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(product.rating.toFixed(2)),
            reviewCount: product.review_count,
            bestRating: 5,
          },
        }
      : {}),
    offers: offers.length
      ? offers
      : {
          "@type": "Offer",
          price: product.price.toFixed(2),
          priceCurrency: BRAND.currency,
          availability: product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
          url,
        },
  };
}

export function articleLd(article: JournalArticle): JsonLd {
  const image = absoluteMedia(article.image_url);
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.excerpt ?? undefined,
    ...(image ? { image: [image] } : {}),
    ...(article.published_at ? { datePublished: article.published_at } : {}),
    author: article.author ? { "@type": "Person", name: article.author } : { "@type": "Organization", name: BRAND.name },
    publisher: { "@type": "Organization", name: BRAND.name, logo: { "@type": "ImageObject", url: absolute("/logo-mark.png") } },
    mainEntityOfPage: absolute(`/journal/${article.slug}`),
  };
}

export function breadcrumbLd(items: { name: string; path: string }[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, item: absolute(item.path) })),
  };
}

/** Serialises JSON-LD for a <script> tag, escaping `<` so page content cannot close the tag. */
export function ldJson(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
