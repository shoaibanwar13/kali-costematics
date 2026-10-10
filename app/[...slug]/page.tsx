import type { Metadata } from "next";
import { cache } from "react";
import type { Brand, Category, ContentPage, JournalArticle, ProductDetail } from "../lib/api";
import { absoluteMedia, articleLd, breadcrumbLd, fetchJson, ldJson, productLd } from "../lib/seo";
import KaliSite from "../ui/KaliSite";

type Params = { params: Promise<{ slug: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** `?embed=app`: the page is open inside the Kali app's WebView (see app/lib/embed.ts). */
const isEmbed = (query: Record<string, string | string[] | undefined>) => query.embed === "app";

// Single-segment routes rendered by the app itself rather than by a CMS page.
// ("verify" has its own route, app/verify; it is listed so that a CMS page can never be looked up under that name.)
const APP_ROUTES = new Set(["shop", "search", "cart", "checkout", "order-confirmation", "wishlist", "account", "shade-finder", "shade-passport", "skin-check", "style-guide", "gift-card", "try-on", "brands", "gift-cards", "vip", "rewards", "verify"]);
// Per-visitor pages: useful to people, useless (or leaky) in search results. Every /account/* route
// (orders, returns, addresses, profile) is covered by the "account" section.
const PRIVATE_ROUTES = new Set(["search", "cart", "checkout", "order-confirmation", "wishlist", "account", "style-guide"]);

const COLLECTIONS: Record<string, { title: string; description: string }> = {
  new: { title: "New arrivals", description: "The newest Kali colour and skincare launches." },
  bestsellers: { title: "Bestsellers", description: "The Kali formulas customers come back for." },
  face: { title: "Face makeup", description: "Foundation, skin tint, blush, powder and sculpt from Kali." },
  lips: { title: "Lip colour", description: "Lipstick, gloss, liner and lip care from Kali." },
  eyes: { title: "Eye makeup", description: "Mascara, liner, palettes and brow from Kali." },
  skin: { title: "Skincare", description: "Cleansers, serums, moisturisers and SPF from Kali." },
  "minis-and-sets": { title: "Minis and discovery sets", description: "Try Kali in a smaller size first: minis and discovery sets, many with credit toward the full size." },
  minis: { title: "Minis", description: "Kali favourites in a smaller size, many with credit toward the full size." },
  sets: { title: "Discovery sets", description: "Kali discovery sets: several formulas to try, many with credit toward a full size." },
};

const DEFAULT_IMAGE = { url: "/og-image", width: 1200, height: 630 };

// generateMetadata and the page both need the same record; cache() makes that one request.
const getProduct = cache((slug: string) => fetchJson<ProductDetail>(`/products/${encodeURIComponent(slug)}`));
const getArticle = cache((slug: string) => fetchJson<JournalArticle>(`/app/journal/${encodeURIComponent(slug)}`));
const getCategories = cache(() => fetchJson<Category[]>("/app/categories", 300));
const getBrand = cache((slug: string) => fetchJson<Brand>(`/app/brands/${encodeURIComponent(slug)}`, 300));
/** Same rule as the API's slugify (a category's collection lives at /collections/{slug}). */
const slugify = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Titles and descriptions come from the API so search results match what the page shows. */
export async function generateMetadata({ params, searchParams }: Params): Promise<Metadata> {
  const { slug } = await params;
  // App-embedded copies of a page are never indexed; the plain URL is the one search engines should see.
  const embedded = isEmbed(await searchParams);
  const [section, item] = slug;
  const path = `/${slug.join("/")}`;
  if (PRIVATE_ROUTES.has(section)) return { robots: { index: false, follow: true } };
  if (embedded && section === "shade-passport") return { title: "Shade Passport", robots: { index: false, follow: false } };
  if (embedded && section === "skin-check") return { title: "Skin Check", robots: { index: false, follow: false } };
  // /try-on/{slug}: a full-screen tool (also opened inside the Kali app). Shareable, but never indexed.
  if (section === "try-on") {
    const product = item ? await getProduct(item) : null;
    return {
      title: product ? `Try on ${product.name}` : "Virtual try-on",
      robots: { index: false, follow: false },
    };
  }
  if (section === "product" && item) {
    const product = await getProduct(item);
    if (product) {
      const image = absoluteMedia(product.images?.[0]?.url ?? product.image_url);
      return {
        title: product.name,
        description: product.description,
        alternates: { canonical: path },
        openGraph: { type: "website", title: product.name, description: product.description, url: path, images: [image ? { url: image, alt: product.name } : DEFAULT_IMAGE] },
        twitter: { card: "summary_large_image", title: product.name, description: product.description, images: [image ?? DEFAULT_IMAGE.url] },
      };
    }
  }
  if (section === "journal" && item) {
    const article = await getArticle(item);
    if (article) {
      const image = absoluteMedia(article.image_url);
      return {
        title: article.title,
        description: article.excerpt ?? undefined,
        alternates: { canonical: path },
        openGraph: {
          type: "article",
          title: article.title,
          description: article.excerpt ?? undefined,
          url: path,
          publishedTime: article.published_at ?? undefined,
          authors: article.author ? [article.author] : undefined,
          images: [image ? { url: image, alt: article.title } : DEFAULT_IMAGE],
        },
      };
    }
  }
  if (section === "collections" && item && COLLECTIONS[item]) {
    const { title, description } = COLLECTIONS[item];
    return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path, images: [DEFAULT_IMAGE] } };
  }
  // Any other category a merchant added under Content > Categories.
  if (section === "collections" && item) {
    const category = (await getCategories())?.find((row) => row.slug === item || slugify(row.name) === item);
    if (category) {
      const title = category.name;
      const description = category.tagline ? `${category.tagline} Shop ${category.name} from Kali.` : `Shop ${category.name} from Kali.`;
      const image = absoluteMedia(category.image_url);
      return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path, images: [image ? { url: image, alt: category.name } : DEFAULT_IMAGE] } };
    }
  }
  if (section === "gift-cards" && slug.length === 1) {
    const title = "Gift cards";
    const description = "Give a Kali gift card: an e-gift card by email in minutes, or a printed card in the post. Any amount, with your message.";
    return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path, images: [DEFAULT_IMAGE] } };
  }
  if (section === "vip" && slug.length === 1) {
    const title = "Kali Circle VIP";
    const description = "Join Kali Circle VIP: member prices on every order, free shipping and double points, all year.";
    return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path, images: [DEFAULT_IMAGE] } };
  }
  if (section === "rewards" && slug.length === 1) {
    const title = "Kali Circle rewards";
    const description = "Earn points every time you shop, for reviews and for following us, and redeem them for money off. Free to join.";
    return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path, images: [DEFAULT_IMAGE] } };
  }
  if (section === "brands" && slug.length === 1) {
    const title = "Our brands";
    const description = "Kali's own label, plus the beauty brands Kali stocks and stands behind.";
    return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path, images: [DEFAULT_IMAGE] } };
  }
  if (section === "brands" && item && slug.length === 2) {
    const brand = await getBrand(item);
    if (brand) {
      const description = brand.tagline ?? `Shop ${brand.name} at Kali.`;
      const image = absoluteMedia(brand.image_url);
      return {
        title: brand.name,
        description,
        alternates: { canonical: path },
        openGraph: { title: brand.name, description, url: path, images: [image ? { url: image, alt: brand.name } : DEFAULT_IMAGE] },
      };
    }
  }
  if (section === "shop" && slug.length === 1) {
    return { title: "Shop all", description: "Every Kali product: face, lips, eyes and skin.", alternates: { canonical: "/shop" } };
  }
  if (section === "gift-card" && slug.length === 1)
    return { title: "Gift card balance", description: "Check the balance and expiry of your Kali gift card.", alternates: { canonical: path } };
  if (section === "shade-finder") return { title: "Shade finder", description: "Find your Kali foundation shade in three questions.", alternates: { canonical: path } };
  if (section === "shade-passport" && slug.length === 1) {
    const title = "Shade Passport";
    const description = "Find your Kali foundation shade from a selfie analysed on your device, or three quick questions. Save your undertone, finish and ingredients to avoid.";
    return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path, images: [DEFAULT_IMAGE] } };
  }
  if (section === "skin-check" && slug.length === 1) {
    const title = "Skin Check";
    const description = "A selfie measured on your device (the photo is never uploaded), two short questions, and a morning and evening skincare routine from Kali with the reason for every pick.";
    return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path, images: [DEFAULT_IMAGE] } };
  }
  if (section === "journal" && slug.length === 1) return { title: "Journal", alternates: { canonical: path } };
  if (slug.length === 1 && /^[a-z0-9-]+$/.test(section) && !APP_ROUTES.has(section)) {
    const page = await fetchJson<ContentPage>(`/app/pages/${section}`);
    if (page) return { title: page.title, description: page.intro ?? undefined, alternates: { canonical: path } };
  }
  return {};
}

async function structuredData(slug: string[]): Promise<object[] | null> {
  const [section, item] = slug;
  if (section === "product" && item) {
    const product = await getProduct(item);
    if (!product) return null;
    return [
      productLd(product),
      breadcrumbLd([
        { name: "Home", path: "/" },
        { name: product.category, path: `/collections/${slugify(product.category)}` },
        { name: product.name, path: `/product/${product.slug}` },
      ]),
    ];
  }
  if (section === "journal" && item) {
    const article = await getArticle(item);
    if (!article) return null;
    return [articleLd(article), breadcrumbLd([{ name: "Home", path: "/" }, { name: "Journal", path: "/journal" }, { name: article.title, path: `/journal/${article.slug}` }])];
  }
  return null;
}

export default async function RoutedPage({ params, searchParams }: Params) {
  const { slug } = await params;
  const embed = isEmbed(await searchParams);
  const data = await structuredData(slug);
  return (
    <>
      {data && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(data as Record<string, unknown>[]) }} />}
      <KaliSite route={`/${slug.join("/")}`} embed={embed} />
    </>
  );
}
