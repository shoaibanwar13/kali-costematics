import type { MetadataRoute } from "next";
import type { Brand, Category, ContentPageCard, JournalPage, ProductPage } from "./lib/api";
import { absolute, fetchJson } from "./lib/seo";

// Rebuilt at most hourly, so new products and articles appear without a redeploy.
export const revalidate = 3600;

const STATIC_ROUTES: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/shop", priority: 0.9, changeFrequency: "daily" },
  ...["new", "bestsellers", "face", "lips", "eyes", "skin"].map((c) => ({ path: `/collections/${c}`, priority: 0.8, changeFrequency: "daily" as const })),
  { path: "/shade-passport", priority: 0.7, changeFrequency: "monthly" },
  { path: "/skin-check", priority: 0.7, changeFrequency: "monthly" },
  { path: "/shade-finder", priority: 0.5, changeFrequency: "monthly" },
  { path: "/journal", priority: 0.6, changeFrequency: "weekly" },
  { path: "/stores", priority: 0.5, changeFrequency: "monthly" },
  { path: "/faq", priority: 0.4, changeFrequency: "monthly" },
  { path: "/lookbook", priority: 0.5, changeFrequency: "monthly" },
  { path: "/gift-card", priority: 0.3, changeFrequency: "yearly" },
  { path: "/gift-cards", priority: 0.6, changeFrequency: "monthly" },
  { path: "/rewards", priority: 0.6, changeFrequency: "monthly" },
  { path: "/vip", priority: 0.5, changeFrequency: "monthly" },
];
// CMS slugs that the app renders itself, or that are private, are not listed a second time.
const SKIP_PAGES = new Set(["shop", "search", "cart", "checkout", "order-confirmation", "wishlist", "account", "shade-finder", "shade-passport", "skin-check", "style-guide", "gift-card", "home", "brands", "gift-cards", "rewards", "vip", "verify"]);
// The minis-and-sets shelf is listed only while it holds something. (/verify is never listed.)
const MINIS_PATH = "/collections/minis-and-sets";

async function allProducts() {
  const slugs: string[] = [];
  for (let page = 1, pages = 1; page <= pages && page <= 50; page += 1) {
    const result = await fetchJson<ProductPage>(`/products?limit=100&page=${page}`, revalidate);
    if (!result) break;
    slugs.push(...result.items.map((item) => item.slug));
    pages = result.pages;
  }
  return slugs;
}

async function allArticles() {
  const items: { slug: string; published_at: string | null }[] = [];
  for (let page = 1, pages = 1; page <= pages && page <= 50; page += 1) {
    const result = await fetchJson<JournalPage>(`/app/journal?limit=50&page=${page}`, revalidate);
    if (!result) break;
    items.push(...result.items);
    pages = result.pages;
  }
  return items;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, articles, pages, categories, brands, minis] = await Promise.all([
    allProducts(),
    allArticles(),
    fetchJson<ContentPageCard[]>("/app/pages", revalidate),
    fetchJson<Category[]>("/app/categories", revalidate),
    fetchJson<Brand[]>("/app/brands", revalidate),
    fetchJson<ProductPage>("/products?collection=minis-and-sets&limit=1", revalidate),
  ]);
  const listed = new Set([...STATIC_ROUTES.map((route) => route.path), MINIS_PATH]);
  // Categories the merchant added under Content > Categories (the four built-ins are listed above).
  const categoryRoutes = [...new Set((categories ?? []).map((category) => `/collections/${category.slug}`))].filter((path) => !listed.has(path));
  return [
    ...STATIC_ROUTES.map(({ path, priority, changeFrequency }) => ({ url: absolute(path), priority, changeFrequency })),
    ...categoryRoutes.map((path) => ({ url: absolute(path), priority: 0.8, changeFrequency: "daily" as const })),
    ...((minis?.total ?? 0) > 0 ? [{ url: absolute(MINIS_PATH), priority: 0.7, changeFrequency: "weekly" as const }] : []),
    // Brands with something to sell, and their index once there is more than one.
    ...((brands ?? []).filter((brand) => brand.product_count > 0).length > 1 ? [{ url: absolute("/brands"), priority: 0.7, changeFrequency: "weekly" as const }] : []),
    ...(brands ?? []).filter((brand) => brand.product_count > 0).map((brand) => ({ url: absolute(`/brands/${brand.slug}`), priority: 0.7, changeFrequency: "weekly" as const })),
    ...products.map((slug) => ({ url: absolute(`/product/${slug}`), priority: 0.8, changeFrequency: "weekly" as const })),
    ...articles.map((article) => ({
      url: absolute(`/journal/${article.slug}`),
      priority: 0.6,
      changeFrequency: "monthly" as const,
      ...(article.published_at ? { lastModified: article.published_at } : {}),
    })),
    ...(pages ?? [])
      .filter((page) => !SKIP_PAGES.has(page.slug) && !listed.has(`/${page.slug}`))
      .map((page) => ({ url: absolute(`/${page.slug}`), priority: 0.4, changeFrequency: "monthly" as const })),
  ];
}
