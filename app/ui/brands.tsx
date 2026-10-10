"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { api, mediaUrl, type Brand } from "../lib/api";
import { useApi, useStore } from "../lib/store";
import { CatalogBrowser, SHOP_SORTS, useCatalog } from "./filters";
import { ErrorState, Loading, pad, SectionHead } from "./shared";

/**
 * Brands: Kali's own label and the other brands the store stocks (Content > Brands in the admin). Each has
 * a tile (its own palette and logo), a page with its story and a catalog pinned to it, and a home strip
 * that appears once there is more than one brand to shop.
 */

/** The brand's logo, or its initial on its accent colour when it has none. */
function BrandLogo({ brand, className }: { brand: Brand; className: string }) {
  return brand.logo_url ? (
    // eslint-disable-next-line @next/next/no-img-element -- brand media is served by the API host
    <img className={className} src={mediaUrl(brand.logo_url)} alt="" loading="lazy" />
  ) : (
    <span className={`${className} ${className}--initial`} style={{ color: brand.accent_hex }} aria-hidden="true">
      {brand.name.charAt(0)}
    </span>
  );
}

function productCount(t: ReturnType<typeof useStore>["t"], count: number) {
  return t(count === 1 ? "product_count_one" : "product_count", { count });
}

export function BrandTile({ brand, index }: { brand: Brand; index: number }) {
  const { t } = useStore();
  return (
    <Link href={`/brands/${brand.slug}`} className="brand-tile" style={{ background: brand.bg_hex, color: brand.text_hex }}>
      <span className="brand-tile__no">{pad(index + 1)}</span>
      <BrandLogo brand={brand} className="brand-tile__logo" />
      <div className="brand-tile__copy">
        {brand.is_own && (
          <p className="brand-tile__own" style={{ color: brand.accent_hex }}>
            {t("brand_own_label")}
          </p>
        )}
        <h3>{brand.name}</h3>
        {brand.tagline && <p>{brand.tagline}</p>}
        <span>
          {productCount(t, brand.product_count)} ↗
        </span>
      </div>
    </Link>
  );
}

/** Home: "Shop by brand". A single brand has nothing to choose between, so the strip waits for a second. */
export function BrandStrip({ brands }: { brands: Brand[] }) {
  const { t } = useStore();
  if (brands.length < 2) return null;
  return (
    <section className="section brand-strip">
      <SectionHead eyebrow={t("home_brands_eyebrow")} title={t("home_brands_title")} link={t("brands_all")} href="/brands" />
      <div className="brand-grid">
        {brands.slice(0, 4).map((brand, index) => (
          <BrandTile key={brand.id} brand={brand} index={index} />
        ))}
      </div>
    </section>
  );
}

/** /brands: every brand, own label first. */
export function BrandsIndex() {
  const { t } = useStore();
  const brands = useApi("brands", () => api.brands());
  return (
    <main className="brands-page">
      <section className="page-hero page-hero--split">
        <div>
          <p className="eyebrow">{t("brands_eyebrow")}</p>
          <h1>{t("brands_title")}</h1>
        </div>
        <p>{t("brands_intro")}</p>
      </section>
      {!brands.data ? (
        brands.error ? <ErrorState error={brands.error} onRetry={brands.reload} /> : <Loading label={t("brands_loading")} />
      ) : brands.data.length ? (
        <div className="brand-grid brand-grid--index">
          {brands.data.map((brand, index) => (
            <BrandTile key={brand.id} brand={brand} index={index} />
          ))}
        </div>
      ) : (
        <div className="state-block">
          <p>{t("brands_empty")}</p>
        </div>
      )}
    </main>
  );
}

/** /brands/{slug}: the brand's story over its catalog, which filters and sorts like the shop with the brand pinned. */
export function BrandStore({ slug, notFound }: { slug: string; notFound: ReactNode }) {
  const { t } = useStore();
  const brand = useApi(`brand:${slug}`, () => api.brand(slug));
  const catalog = useCatalog({ fixed: { brand: slug }, defaultSort: "featured" });
  if (brand.error?.status === 404) return <>{notFound}</>;
  if (!brand.data) return <main className="brand-page">{brand.error ? <ErrorState error={brand.error} onRetry={brand.reload} /> : <Loading label={t("brands_loading")} />}</main>;
  const item = brand.data;
  const eyebrow = item.is_own ? t("brand_own_label") : item.origin ? t("brand_origin", { origin: item.origin }) : t("brands_eyebrow");
  return (
    <main className="brand-page">
      <section className={item.image_url ? "brandpage-hero brandpage-hero--image" : "brandpage-hero"} style={{ background: item.bg_hex, color: item.text_hex }}>
        <div className="brandpage-hero__copy">
          <nav className="brandpage-hero__crumbs" aria-label={t("brands_breadcrumb")}>
            <Link href="/brands">{t("brands_all")}</Link> <span aria-hidden="true">/</span> <span>{item.name}</span>
          </nav>
          <BrandLogo brand={item} className="brandpage-hero__logo" />
          <p className="eyebrow" style={{ color: item.accent_hex }}>
            {eyebrow}
          </p>
          <h1>{item.name}</h1>
          {item.tagline && <p className="brandpage-hero__tagline">{item.tagline}</p>}
          {item.story && (
            <div className="brandpage-hero__story">
              {item.story.split(/\n{2,}/).map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          )}
          {item.website && (
            <a className="text-link brandpage-hero__site" href={item.website} target="_blank" rel="noopener noreferrer">
              {t("brand_visit_site")} ↗
            </a>
          )}
        </div>
        {item.image_url && (
          // eslint-disable-next-line @next/next/no-img-element -- brand media is served by the API host
          <img className="brandpage-hero__image" src={mediaUrl(item.image_url)} alt="" />
        )}
      </section>
      <section className="catalog-page brand-page__catalog">
        <div className="catalog-head">
          <p className="eyebrow">{t("shop_eyebrow", { count: pad(catalog.data?.total ?? 0) })}</p>
          <h2>{t("brand_shop", { brand: item.name })}</h2>
        </div>
        <CatalogBrowser
          catalog={catalog}
          sorts={SHOP_SORTS}
          empty={{ title: t("brand_empty_title"), body: t("products_empty_body", "Clear your filters to see everything.") }}
        />
      </section>
    </main>
  );
}
