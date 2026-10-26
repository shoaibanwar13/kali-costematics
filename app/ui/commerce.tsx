"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { anonymousId, track } from "../lib/analytics";
import { pixelContext, pixelEvent, pixelPurchase } from "../lib/pixels";
import { api, ApiError, mediaUrl, type Address, type Cart, type Order, type Product, type SavedAddress, type Variant } from "../lib/api";
import { usePhone } from "../lib/media";
import { isTryOnProduct } from "../lib/virtual-tryon/ProductMapper";
import { rememberViewed } from "../lib/recent";
import { readGuestWishlist, useApi, useStore } from "../lib/store";
import { loadStripe, stripeAppearance, type StripeClient, type StripeElements, type StripePaymentElement } from "../lib/stripe";
import { defaultSize, isWearable, labelledOption, optionLine, sizeVariants } from "../lib/wear";
import { AvoidWarning } from "./avoid";
import { LineArt, lineDetail, lineHref } from "./gifting";
import { CatalogBrowser, SEARCH_SORTS, SHOP_SORTS, useCatalog } from "./filters";
import { CreditPrompt, MINI_COLLECTIONS, MiniBlocks, useMinisIntro, useMinisTitle } from "./minis";
import { CodeBox } from "./promo";
import { RecentlyViewed } from "./rails";
import { Reviews } from "./reviews";
import { SearchCombobox } from "./search";
import { SkinCheckProductLink } from "./skin-check-links";
import { CheckoutPhone, OrderPhone, phoneProblem, useWhatsAppUpdates, WhatsAppFloat, WhatsAppOrderLink, WhatsAppProductLine } from "./whatsapp";
import {
  Async,
  ChargedNote,
  EmptyState,
  ErrorState,
  FormMessage,
  Loading,
  BrandMark,
  CategoryChips,
  pad,
  ProductArt,
  ProductGrid,
  SectionHead,
  shadeName,
  Stars,
  useShowRatings,
  WishToggle,
} from "./shared";

// Virtual try-on (camera, canvas and MediaPipe) loads only when a shopper opens it.
// The try-on studio (MediaPipe + the WebGL makeup engine) loads only when a shopper opens it.
const TryOnStudio = dynamic(() => import("./virtual-tryon/TryOnStudio"), { ssr: false, loading: () => <Loading label="Opening try-on" /> });
// The AI try-on for bags and jewellery (a photo, sent to the store's AI partner) also loads on demand.
const AiTryOn = dynamic(() => import("./ai-tryon"), { ssr: false, loading: () => null });

// ---------------------------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------------------------

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Same rule as the server's slugify: lowercase words joined by single dashes. */
const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** "lip-care" -> "Lip care", for a category the API has not named (yet). */
const titleFromSlug = (slug: string) => {
  const words = slug.replace(/[-_]+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : slug;
};

export function Shop({ route }: { route: string }) {
  const { t } = useStore();
  const segment = safeDecode(route.split("/").pop() ?? "").toLowerCase();
  // "new" and "bestsellers", and the minis and discovery-sets shelves, are collections; anything else is a category.
  const collection = route.startsWith("/collections/") && ["new", "bestsellers", ...MINI_COLLECTIONS].includes(segment) ? segment : undefined;
  const minisTitle = useMinisTitle(collection);
  const minisIntro = useMinisIntro();
  // Category collections (/collections/lips, or any category a merchant adds) keep their category fixed;
  // the panel filters within it. The server matches a category by name or slug, so the slug goes as is.
  const routeCategory = route.startsWith("/collections/") && !collection && segment ? segment : undefined;
  const categories = useApi("categories", () => api.categories());
  const routeCategoryName = routeCategory
    ? (categories.data?.find((item) => item.slug.toLowerCase() === routeCategory || slugify(item.name) === routeCategory)?.name ?? titleFromSlug(routeCategory))
    : undefined;
  const catalog = useCatalog({ fixed: { collection, category: routeCategory }, defaultSort: "featured" });
  const banner = useApi("banners:shop_banner", () => api.banners("shop_banner"));
  // The shop banner sends people to the shade finder, so it is not shown on a page of only bags or jewellery.
  const items = catalog.data?.items ?? [];
  const shopBanner = items.length > 0 && items.every(isWearable) ? undefined : banner.data?.[0];

  const picked = catalog.filters.category.length === 1 ? catalog.filters.category[0] : undefined;
  const category = routeCategoryName ?? picked;
  const title =
    minisTitle ?? (collection === "bestsellers" ? t("shop_title_best") : collection === "new" ? t("shop_title_new") : category ? t("shop_title_category", { category }) : t("shop_title_all"));
  return (
    <main className="catalog-page">
      <div className="catalog-head">
        <p className="eyebrow">{t("shop_eyebrow", { count: pad(catalog.data?.total ?? 0) })}</p>
        <h1>{title}</h1>
        <p>{minisTitle ? minisIntro : t("shop_intro")}</p>
      </div>
      {/* The row's place is held while the categories load, so the products do not jump down. */}
      {categories.data ? <CategoryChips categories={categories.data} active={route} /> : !categories.error && <div className="category-chips category-chips--pending" aria-hidden="true" />}
      <CatalogBrowser
        catalog={catalog}
        sorts={SHOP_SORTS}
        empty={{ title: t("products_empty_title", "No products in this edit yet"), body: t("products_empty_body", "Clear your filters to see everything.") }}
      />
      {shopBanner && (
        <section className="catalog-banner" style={{ background: shopBanner.bg_hex, color: shopBanner.text_hex }}>
          {shopBanner.eyebrow && <p className="eyebrow">{shopBanner.eyebrow}</p>}
          <h2>{shopBanner.headline}</h2>
          {shopBanner.cta_label && shopBanner.cta_route && (
            <Link className="button button--light" href={shopBanner.cta_route}>
              {shopBanner.cta_label} <span>↗</span>
            </Link>
          )}
        </section>
      )}
      <WhatsAppFloat />
    </main>
  );
}

export function ProductPage({ route, notFound }: { route: string; notFound: React.ReactNode }) {
  const slug = route.split("/").pop() ?? "";
  const { addToCart, money, t, config, matchFor, avoidList } = useStore();
  const showRatings = useShowRatings();
  const product = useApi(`product:${slug}`, () => api.product(slug));
  const related = useApi(product.data ? `recommendations:${slug}` : null, () => api.recommendations(slug, 4));
  // With an avoid list, ask the API which avoided groups this product contains. The full list applies
  // here even while the catalog filter is paused: the warning is about this product.
  const avoidKey = [...avoidList].sort().join(",");
  const avoidCheck = useApi(avoidKey ? `product-avoid:${slug}:${avoidKey}` : null, () => api.product(slug, avoidList));
  const [pickedShade, setShade] = useState<number | null>(null);
  const [added, setAdded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [tryingOn, setTryingOn] = useState(false);
  // Bags and jewellery: the chosen size (a variant id), the gallery photo being looked at, the AI try-on.
  const [pickedSize, setPickedSize] = useState<number | null>(null);
  const [photo, setPhoto] = useState<number | null>(null);
  const [aiTryingOn, setAiTryingOn] = useState(false);
  // Phones: details start folded, and a buy bar follows the shopper while the page's own button is off screen.
  const phone = usePhone();
  const [addNode, setAddNode] = useState<HTMLButtonElement | null>(null);
  const [buttonOffScreen, setButtonOffScreen] = useState(false);
  useEffect(() => {
    if (!addNode || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setButtonOffScreen(!entry.isIntersecting));
    observer.observe(addNode);
    return () => observer.disconnect();
  }, [addNode]);
  const viewedId = product.data?.id;
  useEffect(() => {
    if (viewedId === undefined || !product.data) return;
    track("product_view", { product_id: viewedId, category: product.data.category, value: product.data.price });
    rememberViewed(product.data.slug);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per product, not per refetch
  }, [viewedId]);

  if (product.error?.status === 404) return <>{notFound}</>;
  if (!product.data) return <main className="pdp">{product.error ? <ErrorState error={product.error} onRetry={product.reload} /> : <Loading label={t("loading_product")} />}</main>;

  const item = product.data;
  // A bag or a piece of jewellery: colours instead of shades, a details table, no formula talk, no Passport.
  const wearable = isWearable(item);
  // The shade panel (a swatch, "Texture / Payoff") and the formula claim belong to makeup sold in shades. A
  // product without shades (perfume, a bag) gets the plain gallery instead of a made-up dark "shade".
  const plainGallery = wearable || item.shades.length === 0;
  // "Vegan formula" and the "Kali performance formula" caption describe Kali's own formulas, not a stocked
  // brand's perfume or a bag.
  const ownFormula = !wearable && (!item.brand || item.brand.is_own);
  // Each shade is its own variant with its own stock. Open on the first shade that is in stock.
  const shadeVariants = (item.variants ?? []).filter((variant) => variant.shade_hex);
  const firstAvailable = Math.max(0, shadeVariants.findIndex((variant) => variant.available));
  // Sold in sizes instead: each size is a variant too, and the page opens on the first one in stock.
  const sizes = sizeVariants(item);
  const size = sizes.find((variant) => variant.id === pickedSize) ?? defaultSize(sizes);
  // A Shade Passport match opens preselected (when it is in stock) and is labelled "Your match".
  const match = wearable ? undefined : matchFor(item.id);
  const matchIndex = match ? shadeVariants.findIndex((variant) => variant.id === match.variant_id) : -1;
  const shade = pickedShade ?? (matchIndex >= 0 && shadeVariants[matchIndex].available ? matchIndex : firstAvailable);
  const isMatch = match !== undefined && matchIndex >= 0 && shade === matchIndex;
  // The live (camera) try-on is for makeup only; bags and jewellery get the AI try-on below.
  const tryOn = !wearable && isTryOnProduct(item);
  const conflicts = avoidCheck.data?.avoid_conflicts ?? [];
  const selected = size ?? shadeVariants[shade] ?? (item.variants ?? []).find((variant) => !variant.shade_hex);
  const unitsLeft = selected ? selected.stock : item.stock;
  const soldOut = unitsLeft <= 0;
  const unitPrice = selected?.price ?? item.price;
  const maxQuantity = Math.max(1, Math.min(unitsLeft, config?.commerce.max_quantity ?? 20));
  const pickShade = (index: number) => {
    setShade(index);
    setQuantity(1);
    setPhoto(null);
    const variant = shadeVariants[index];
    if (variant) track("select_shade", { product_id: item.id, sku: variant.sku, shade: variant.shade_hex, available: variant.available });
  };
  const pickSize = (variant: Variant) => {
    setPickedSize(variant.id);
    setQuantity(1);
    setPhoto(null);
    track("select_shade", { product_id: item.id, sku: variant.sku, size: variant.name, available: variant.available });
  };
  /** Adds the chosen colour or size. A size goes by its name (what the bag line then shows) and its variant. */
  const addSelected = (count: number, openDrawer = true) =>
    size ? addToCart(item, size.name, count, { variantId: size.id, openDrawer }) : addToCart(item, item.shades[shade] ?? "Default", count, { openDrawer });
  const add = async () => {
    setAdding(true);
    const ok = await addSelected(quantity);
    setAdding(false);
    if (ok) {
      setAdded(true);
      setTimeout(() => setAdded(false), 1800);
    }
  };
  const gallery = item.images ?? [];
  // Bags and jewellery are looked at from every side: their other photos sit beside the main one.
  const thumbs = wearable && gallery.length > 1 ? gallery.slice(0, 6) : [];
  const shownPhoto = photo !== null ? thumbs[photo] : undefined;
  const activeThumb = photo ?? (selected?.image_url ? -1 : 0);
  const recommendations = (related.data?.items ?? []).filter((p) => p.id !== item.id).slice(0, 4);
  // "Vegan formula" and the like are about makeup, not about a handbag.
  const perks = (config?.product.perks ?? ["Free shipping $60+", "30-day returns", "Vegan formula"]).filter((perk) => ownFormula || !/formula/i.test(perk));
  const specs = (item.specs ?? []).filter((spec) => spec.label && spec.value);
  // The AI try-on needs the store's switch, something worn and a photo of it to work from.
  const aiTryOn = Boolean(config?.flags?.ai_tryon_enabled) && wearable && Boolean(selected?.image_url || gallery[0] || item.image_url);
  const optionText = size ? t("size_line", { size: size.name }) : item.shades.length ? optionLine(item, item.shades[shade], t) : null;
  const aiButton = aiTryOn && (
    <button
      className="try-on-button try-on-button--ai"
      onClick={() => {
        setAiTryingOn(true);
        track("try_on_open", { product_id: item.id, category: item.category, sku: selected?.sku ?? null, mode: "ai" });
      }}
      aria-haspopup="dialog"
    >
      <span aria-hidden="true">✦</span> {t("ai_tryon_cta")}
    </button>
  );

  return (
    <main className="pdp">
      <div className="breadcrumbs">
        <Link href="/">{t("breadcrumb_home")}</Link>
        <span>/</span>
        <Link href={`/collections/${slugify(item.category)}`}>{item.category}</Link>
        <span>/</span>
        <b>{item.name}</b>
      </div>
      <section className="pdp-grid">
        <div className={plainGallery ? (thumbs.length ? "pdp-gallery pdp-gallery--wear" : "pdp-gallery pdp-gallery--wear pdp-gallery--solo") : "pdp-gallery"}>
          <div className="pdp-gallery__main">
            <span className="pdp-index">{pad(Math.max(activeThumb, 0) + 1)} / {pad(Math.max(gallery.length, 1))}</span>
            {shownPhoto ? (
              <div className="product-art product-art--photo product-art--large">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img key={shownPhoto.id} src={mediaUrl(shownPhoto.url)} alt={shownPhoto.alt ?? item.name} />
              </div>
            ) : selected?.image_url ? (
              // The selected shade's own photo (set per shade in the admin) takes over from the main photo.
              <div className="product-art product-art--photo product-art--large">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img key={selected.id} src={mediaUrl(selected.image_url)} alt={`${item.name}, ${selected.name}`} />
              </div>
            ) : gallery[0] ? (
              <div className="product-art product-art--photo product-art--large">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(gallery[0].url)} alt={gallery[0].alt ?? item.name} />
              </div>
            ) : (
              <ProductArt product={item} large />
            )}
            {!plainGallery && ownFormula && <span className="pdp-claim">{t("pdp_claim")}</span>}
          </div>
          {thumbs.length > 0 && (
            <div className="pdp-thumbs" role="group" aria-label={t("pdp_photos_label")}>
              {thumbs.map((image, index) => (
                <button key={image.id} type="button" className={activeThumb === index ? "pdp-thumb pdp-thumb--on" : "pdp-thumb"} aria-pressed={activeThumb === index} aria-label={t("pdp_photo_n", { n: index + 1 })} onClick={() => setPhoto(index)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={mediaUrl(image.url)} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          {!plainGallery && <div className="pdp-gallery__detail">
            <div className="detail-swatch" style={{ background: item.shades[shade] ?? "#27151f" }} />
            <p>
              {t("pdp_texture")}
              <br />
              <b>
                {t("pdp_texture_1")}
                <br />
                {t("pdp_texture_2")}
              </b>
            </p>
          </div>}
        </div>
        <div className="pdp-info">
          <p className="eyebrow">{item.badge ?? t("badge_default")}</p>
          {item.brand && (
            <Link className="pdp-brand" href={`/brands/${item.brand.slug}`}>
              {item.brand.name}
              {item.brand.is_own && <small>{t("brand_own_label")}</small>}
            </Link>
          )}
          <h1>{item.name}</h1>
          {showRatings && item.review_count > 0 && (
            <a className="rating" href="#reviews">
              <Stars value={item.rating} /> {item.rating.toFixed(1)} · {t(item.review_count === 1 ? "review_count_one" : "review_count", { count: item.review_count })}
            </a>
          )}
          <p className="pdp-price">
            {item.old_price ? <s className="old-price">{money(item.old_price)}</s> : null}
            {money(unitPrice)}
          </p>
          <AvoidWarning conflicts={conflicts} />
          {item.shades.length > 0 && (
            <div className="shade-select">
              <div>
                <b>{t(wearable ? "colour_label" : "shade_label")}</b>
                <span>
                  {shadeName(item, item.shades[shade])}
                  {isMatch && match && <span className="match-tag">{match.kind === "complexion" || match.kind === "contour" ? t("match_tag_quality", { quality: t(`quality_${match.quality.replace(/\s+/g, "_")}`) }) : t("match_tag")}</span>}
                  {soldOut ? ` · ${t("sold_out")}` : unitsLeft <= 5 ? ` · ${t("only_left", { count: unitsLeft })}` : ""}
                </span>
              </div>
              <div className="swatches">
                {item.shades.map((color, index) => {
                  const unavailable = shadeVariants[index] ? !shadeVariants[index].available : false;
                  const matched = index === matchIndex;
                  return (
                    <button
                      key={color}
                      className={[shade === index ? "active" : "", unavailable ? "swatch--sold-out" : "", matched ? "swatch--match" : ""].filter(Boolean).join(" ")}
                      style={{ background: color }}
                      onClick={() => pickShade(index)}
                      aria-label={`${t(wearable ? "select_colour" : "select_shade", { shade: shadeName(item, color) })}${matched ? t("your_match_suffix") : ""}${unavailable ? t("sold_out_suffix") : ""}`}
                      aria-pressed={shade === index}
                    />
                  );
                })}
              </div>
              {match && matchIndex >= 0 && (
                <p className="match-note">
                  {isMatch ? (
                    <>
                      {match.reason}. {t("match_estimate")} <Link href="/shade-passport">{t("match_adjust")}</Link> {t("match_if_off")}
                    </>
                  ) : (
                    <button className="text-link" onClick={() => pickShade(matchIndex)}>
                      {t("your_match", { shade: match.shade_name })}
                      {match.available ? "" : t("sold_out_suffix")}
                    </button>
                  )}
                </p>
              )}
              {(!wearable || aiTryOn) && <div className="shade-select__actions">
                {!wearable && <Link href="/shade-passport">{match ? t("passport_link") : t("find_shade")}</Link>}
                {aiButton}
                {tryOn && (
                  <button
                    className="try-on-button"
                    onClick={() => {
                      setTryingOn(true);
                      track("try_on_open", { product_id: item.id, category: item.category, sku: selected?.sku ?? null });
                    }}
                    aria-haspopup="dialog"
                  >
                    {t("try_on")}
                  </button>
                )}
              </div>}
            </div>
          )}
          {size && (
            <div className="shade-select size-select">
              <div>
                <b>{t("size_label")}</b>
                <span>
                  {size.name}
                  {soldOut ? ` · ${t("sold_out")}` : unitsLeft <= 5 ? ` · ${t("only_left", { count: unitsLeft })}` : ""}
                </span>
              </div>
              <div className="size-options" role="group" aria-label={t("size_label")}>
                {sizes.map((variant) => (
                  <button
                    key={variant.id}
                    type="button"
                    className={`size-option${variant.id === size.id ? " size-option--on" : ""}${variant.available ? "" : " size-option--sold"}`}
                    aria-pressed={variant.id === size.id}
                    aria-label={`${t("select_size", { size: variant.name })}${variant.available ? "" : t("sold_out_suffix")}`}
                    onClick={() => pickSize(variant)}
                  >
                    {variant.name}
                  </button>
                ))}
              </div>
              {aiTryOn && <div className="shade-select__actions">{aiButton}</div>}
            </div>
          )}
          {aiTryOn && !item.shades.length && !size && <div className="pdp-tryon-row">{aiButton}</div>}
          {aiTryingOn && aiTryOn && (
            <AiTryOn
              product={item}
              variant={selected}
              option={optionText}
              soldOut={soldOut}
              price={money(unitPrice)}
              onAdd={() => addSelected(1, false)}
              onClose={() => setAiTryingOn(false)}
            />
          )}
          {tryOn && !item.shades.length && (
            // Shadeless makeup (mascara, liner) has no shade picker to host the button.
            <button className="try-on-button" onClick={() => { setTryingOn(true); track("try_on_open", { product_id: item.id, category: item.category, sku: selected?.sku ?? null }); }} aria-haspopup="dialog">
              {t("try_on")}
            </button>
          )}
          {tryingOn && tryOn && (
            <TryOnStudio layout="dialog" initialSlug={item.slug} initialShade={item.shades[shade] ?? null} onClose={() => setTryingOn(false)} />
          )}
          {soldOut && selected ? (
            <StockAlert key={selected.id} variant={selected} productId={item.id} productName={item.name} named={Boolean(size)} />
          ) : (
            <>
              <div className="pdp-buy">
                <div className="quantity" aria-label={t("qty_label")}>
                  <button onClick={() => setQuantity((q) => Math.max(1, q - 1))} aria-label={t("qty_decrease_short")} disabled={quantity <= 1 || soldOut}>
                    −
                  </button>
                  <span>{quantity}</span>
                  <button onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))} aria-label={t("qty_increase_short")} disabled={quantity >= maxQuantity || soldOut}>
                    +
                  </button>
                </div>
                <WishToggle product={item} className="wish-toggle--inline" />
              </div>
              <button ref={setAddNode} className="button button--dark button--full" onClick={add} disabled={soldOut || adding}>
                {soldOut ? (
                  t("sold_out")
                ) : added ? (
                  `${t("added_to_bag", "Added to your bag")} ✓`
                ) : adding ? (
                  t("adding")
                ) : (
                  <>
                    {t("add_to_bag", "Add to bag")} <span>{money(unitPrice * quantity)}</span>
                  </>
                )}
              </button>
            </>
          )}
          <p className="pdp-lead">{item.description}</p>
          <MiniBlocks product={item} />
          <SkinCheckProductLink product={item} />
          <WhatsAppProductLine product={item} />
          <div className="pdp-perks">
            {perks.map((perk) => (
              <span key={perk}>{perk}</span>
            ))}
          </div>
          <div className="pdp-accordions">
            {specs.length > 0 && (
              <details open={!phone}>
                <summary>
                  {t("acc_details")} <span>+</span>
                </summary>
                <dl className="pdp-specs">
                  {specs.map((spec, index) => (
                    <div key={`${spec.label}-${index}`}>
                      <dt>{spec.label}</dt>
                      <dd>{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
            {item.what_it_does && (
              <details open={!phone && specs.length === 0}>
                <summary>
                  {t(wearable ? "acc_about" : "acc_what")} <span>+</span>
                </summary>
                <p>{item.what_it_does}</p>
              </details>
            )}
            {item.how_to_use && (
              <details>
                <summary>
                  {t(wearable ? "acc_wear" : "acc_how")} <span>+</span>
                </summary>
                <p>{item.how_to_use}</p>
              </details>
            )}
            {item.ingredients.length > 0 && (
              <details>
                <summary>
                  {t(wearable ? "acc_materials" : "acc_ingredients")} <span>+</span>
                </summary>
                <p>{wearable ? `${item.ingredients.join(", ")}.` : `${item.ingredients.join(", ")}. ${t("ingredients_note")}`}</p>
              </details>
            )}
          </div>
        </div>
      </section>
      <Reviews product={item} />
      {recommendations.length > 0 && (
        <section className="section related">
          <SectionHead eyebrow={t("related_eyebrow")} title={t("related_title")} />
          <ProductGrid products={recommendations} />
        </section>
      )}
      <RecentlyViewed exclude={item.slug} />
      <WhatsAppFloat product={item} />
      {/* Phones only (CSS): the price and "Add to bag" stay at hand while the page's own button is off screen. */}
      {addNode && !soldOut && (
        <div className={buttonOffScreen ? "pdp-sticky-buy pdp-sticky-buy--on" : "pdp-sticky-buy"} aria-hidden={!buttonOffScreen} inert={!buttonOffScreen}>
          <div className="pdp-sticky-buy__text">
            <b>{item.name}</b>
            <span>
              {optionText ? `${optionText} · ` : ""}
              {money(unitPrice * quantity)}
            </span>
          </div>
          <button type="button" className="button button--dark" onClick={add} disabled={adding}>
            {added ? `${t("added_short")} ✓` : adding ? t("adding") : t("add_to_bag", "Add to bag")}
          </button>
        </div>
      )}
    </main>
  );
}

/** Replaces the add-to-bag controls when the chosen shade is sold out. */
function StockAlert({ variant, productId, productName, named = false }: { variant: Variant; productId: number; productName: string; named?: boolean }) {
  const { user, t } = useStore();
  const [draft, setDraft] = useState<string | null>(null);
  const email = draft ?? user?.email ?? "";
  const [status, setStatus] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      const result = await api.stockAlert(variant.id, email.trim());
      track("stock_alert_subscribe", { product_id: productId, sku: variant.sku });
      setStatus({ tone: "success", message: result.message });
    } catch (err) {
      setStatus({ tone: "error", message: err instanceof Error ? err.message : t("stock_alert_error") });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="stock-alert" onSubmit={submit}>
      <p className="stock-alert__title">
        <b>{t("sold_out", "Sold out")}</b> · {t("stock_alert_body", "We’ll email you once it’s back.")}
      </p>
      {status?.tone === "success" ? (
        <FormMessage message={status.message} tone="success" />
      ) : (
        <>
          <label htmlFor="stock-alert-email" className="sr-only">
            {t("stock_alert_label", { name: productName })}
            {variant.shade_hex || named ? `, ${variant.name}` : ""}
          </label>
          <div>
            <input id="stock-alert-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setDraft(e.target.value)} required />
            <button className="button button--dark" disabled={busy}>
              {busy ? t("saving") : t("stock_alert_cta", "Notify me")} <span>↗</span>
            </button>
          </div>
          <FormMessage message={status?.message ?? null} tone="error" />
        </>
      )}
    </form>
  );
}

export function SearchPage() {
  const params = useSearchParams();
  const router = useRouter();
  const { config, t } = useStore();
  const initial = (params.get("q") ?? "").trim();
  const [draft, setDraft] = useState({ for: initial, value: initial });
  const query = draft.for === initial ? draft.value : initial;
  const setQuery = (value: string) => setDraft({ for: initial, value });
  const catalog = useCatalog({ q: initial, defaultSort: "relevance" });
  const resultCount = catalog.products.data?.total;
  useEffect(() => {
    if (initial && resultCount !== undefined) track("search", { query: initial.slice(0, 100), results: resultCount });
  }, [initial, resultCount]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // A new search starts from a clean set of filters.
    router.push(`/search?q=${encodeURIComponent(query.trim())}`);
  };
  const corrected = catalog.data?.corrected_query;
  return (
    <main className="search-page">
      <div className="page-hero page-hero--compact">
        <p className="eyebrow">{t("search_eyebrow")}</p>
        <h1>{t("search_title")}</h1>
      </div>
      <form className="large-search" onSubmit={submit} role="search">
        <label htmlFor="catalog-search">{t("search_label")}</label>
        <div>
          <SearchCombobox id="catalog-search" value={query} onChange={setQuery} placeholder={config?.search.placeholder ?? "Start typing…"} autoFocus={!initial} />
          <button>{t("search_submit")} ↗</button>
        </div>
      </form>
      {initial && (
        <p className="result-count" aria-live="polite">
          {corrected ? (
            <>
              {t("search_showing", { query: corrected })} <span className="result-count__note">{t("search_no_matches", { query: initial })}</span>
            </>
          ) : (
            <>{t("search_results_for", { query: initial })}</>
          )}
        </p>
      )}
      <CatalogBrowser
        catalog={catalog}
        sorts={SEARCH_SORTS}
        empty={{ title: t("search_empty_title", config?.search.empty_title ?? "No results"), body: t("search_empty_body", config?.search.empty_body ?? "Try a different word, or browse the full edit.") }}
      />
    </main>
  );
}

// ---------------------------------------------------------------------------------------------
// Bag
// ---------------------------------------------------------------------------------------------

/**
 * Links from bag-recovery emails: `/cart?restore=<token>` brings an abandoned bag back into this one;
 * `/cart?stop-reminders=<token>` opts that bag out of further reminders. The query is removed after.
 */
function useBagRecoveryLinks() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { ready, replaceCart, t } = useStore();
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const handled = useRef<string | null>(null);
  const restore = params.get("restore");
  const stop = params.get("stop-reminders");
  useEffect(() => {
    const token = restore ?? stop;
    // Wait for the session so the restored lines land in the right bag (guest or account).
    if (!ready || !token || handled.current === token) return;
    handled.current = token;
    (async () => {
      try {
        if (restore) {
          const next = await api.restoreCart(restore);
          replaceCart(next);
          setMessage({ tone: "success", text: t("bag_restored") });
          track("bag_restored", { lines: next.items.length, value: next.subtotal });
        } else if (stop) {
          await api.stopCartReminders(stop);
          setMessage({ tone: "success", text: t("reminders_stopped") });
        }
      } catch (err) {
        const expired = err instanceof ApiError && err.status === 404;
        setMessage({ tone: "error", text: restore ? t(expired ? "bag_restore_expired" : "bag_restore_failed") : t(expired ? "reminders_stop_failed" : "error_body") });
      } finally {
        router.replace(pathname, { scroll: false });
      }
    })();
  }, [ready, restore, stop, replaceCart, router, pathname, t]);
  return message;
}

export function CartPage() {
  const { cart, ready, updateQuantity, removeLine, cartBusy, money, t, cartCount } = useStore();
  const recovery = useBagRecoveryLinks();
  if (!ready && !cart) return <main className="cart-page"><Loading label={t("cart_loading")} /></main>;
  if (!cart) return <main className="cart-page"><ErrorState error={new Error(t("cart_load_error"))} /></main>;
  return (
    <main className="cart-page">
      <div className="page-hero page-hero--compact">
        <p className="eyebrow">{t("cart_eyebrow")}</p>
        <h1>
          {t("cart_heading")} <sup>{pad(cartCount)}</sup>
        </h1>
      </div>
      {recovery && (
        <div className="cart-recovery">
          <FormMessage message={recovery.text} tone={recovery.tone} />
        </div>
      )}
      {cart.items.length === 0 ? (
        <EmptyState title={t("cart_empty_title", "Your bag is empty")} body={t("cart_empty_body", "Nothing saved yet. Start with the edit.")} cta={t("cart_empty_cta", "Start shopping")} href="/shop" />
      ) : (
        <div className="cart-layout">
          <section className="cart-list" aria-busy={cartBusy}>
            {cart.items.map((line) => (
              <div className="cart-row" key={line.id}>
                <LineArt line={line} />
                <div>
                  <p className="eyebrow">{line.kind === "gift_card" ? t("gift_eyebrow") : line.kind === "membership" ? t("vip_eyebrow") : line.product.category}</p>
                  <h2>
                    <Link href={lineHref(line)}>{line.kind === "gift_card" ? t("gift_line_title", { amount: money(line.unit_price ?? 0) }) : line.product.name}</Link>
                  </h2>
                  {line.kind && line.kind !== "product" ? (
                    <p>
                      {lineDetail(line, t)}
                      {line.gift_card?.message && <em className="cart-row__message"> “{line.gift_card.message}”</em>}
                    </p>
                  ) : (
                    <p>{[labelledOption(line.product, line.shade) ? optionLine(line.product, line.shade, t) : shadeName(line.product, line.shade), line.product.product_type].filter(Boolean).join(" · ")}</p>
                  )}
                  {line.kind !== "membership" && <div className="quantity">
                    <button onClick={() => updateQuantity(line.id, line.quantity - 1)} disabled={cartBusy} aria-label={t("qty_decrease", { name: line.product.name })}>
                      −
                    </button>
                    <span>{line.quantity}</span>
                    <button onClick={() => updateQuantity(line.id, line.quantity + 1)} disabled={cartBusy} aria-label={t("qty_increase", { name: line.product.name })}>
                      +
                    </button>
                  </div>}
                  <button className="remove" onClick={() => removeLine(line.id)} disabled={cartBusy}>
                    {t("remove")}
                  </button>
                </div>
                <b>{money(line.line_total)}</b>
              </div>
            ))}
          </section>
          <OrderSummary cart={cart} showCheckout />
        </div>
      )}
      <WhatsAppFloat />
    </main>
  );
}

/**
 * Kali Circle points in the order summary (signed-in shoppers with at least one redeem step). The server
 * applies whole steps, at most the balance and at most max_redeem_ratio of the merchandise.
 */
function PointsControl({ cart }: { cart: Cart }) {
  const { user, config, money, t, applyPoints, cartBusy } = useStore();
  const loyalty = useApi(user ? `loyalty:${user.id}` : null, () => api.loyalty());
  const [draft, setDraft] = useState<number | null>(null);
  const [requested, setRequested] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const data = loyalty.data;
  const settings = config?.loyalty;
  if (!user || !data || !data.enabled || settings?.enabled === false) return null;
  const step = Math.max(1, data.redeem_step || settings?.redeem_step || 100);
  const stepValue = data.redeem_value || settings?.redeem_value || 5;
  const applied = cart.points_redeemed ?? 0;
  if (data.points < step && applied === 0) return null;
  const merchandise = Math.max(0, cart.subtotal - (cart.discount ?? 0));
  const ratioCap = Math.floor((merchandise * (settings?.max_redeem_ratio ?? 0.5)) / stepValue) * step;
  const max = Math.max(applied, Math.min(Math.floor(data.points / step) * step, ratioCap));
  const chosen = Math.max(0, Math.min(draft ?? (applied || Math.min(step, max)), max));
  const worth = (points: number) => money((points / step) * stepValue);
  const apply = async (points: number) => {
    setError(null);
    setRequested(points);
    const problem = await applyPoints(points);
    if (problem) setError(problem);
    else setDraft(null);
  };
  return (
    <div className="points-box">
      <p className="points-box__title">
        <b>{data.program_name}</b> <span>{t("points_balance", { points: data.points, value: money(data.points_value) })}</span>
      </p>
      {max >= step ? (
        <div className="points-box__row">
          <div className="quantity" role="group" aria-label={t("points_title")}>
            <button type="button" onClick={() => setDraft(Math.max(0, chosen - step))} disabled={cartBusy || chosen <= 0} aria-label={t("points_fewer_label")}>
              −
            </button>
            <span>{chosen}</span>
            <button type="button" onClick={() => setDraft(Math.min(max, chosen + step))} disabled={cartBusy || chosen >= max} aria-label={t("points_more_label")}>
              +
            </button>
          </div>
          <button type="button" className="points-box__apply" onClick={() => apply(chosen)} disabled={cartBusy || chosen === applied}>
            {chosen === 0 && applied > 0 ? t("remove") : applied > 0 ? t("points_update") : chosen > 0 ? t("points_use", { points: chosen, amount: worth(chosen) }) : t("points_apply")}
          </button>
        </div>
      ) : (
        <p className="points-box__note">{t("points_fewer", { points: 0 })}</p>
      )}
      {applied > 0 && (
        <p className="points-box__applied">
          {t("points_using", { points: applied, amount: money(cart.points_discount ?? 0) })}{" "}
          <button type="button" className="remove" onClick={() => apply(0)} disabled={cartBusy}>
            {t("remove")}
          </button>
        </p>
      )}
      {requested !== null && requested > applied && applied > 0 && <p className="points-box__note">{t("points_fewer", { points: applied })}</p>}
      <FormMessage message={error} tone="error" />
    </div>
  );
}

export function OrderSummary({ cart, showCheckout = false, codes = true }: { cart: Cart; showCheckout?: boolean; codes?: boolean }) {
  const { money, t, removeCode, applyPoints, cartBusy } = useStore();
  const discount = cart.discount ?? 0;
  const giftCard = cart.gift_card ?? 0;
  const points = cart.points_discount ?? 0;
  const amountDue = cart.amount_due ?? cart.total;
  return (
    <aside className="order-summary">
      <h2>{t("summary_title")}</h2>
      <div>
        <span>{t("summary_subtotal")}</span>
        <b>{money(cart.subtotal)}</b>
      </div>
      {cart.discount_code && (
        <div className="summary-line--code">
          <span>
            {t("summary_discount")} <small>{cart.discount_code}</small>{" "}
            <button className="remove" onClick={() => removeCode("discount")} disabled={cartBusy} aria-label={t("remove_code_label", { code: cart.discount_code })}>
              {t("remove")}
            </button>
          </span>
          <b>{discount > 0 ? `−${money(discount)}` : "—"}</b>
        </div>
      )}
      {(cart.member_discount ?? 0) > 0 && (
        <div className="summary-line--vip">
          <span>{t("summary_vip")}</span>
          <b>−{money(cart.member_discount ?? 0)}</b>
        </div>
      )}
      {points > 0 && (
        <div className="summary-line--code">
          <span>
            {t("summary_points")} <small>{t("summary_points_detail", { points: cart.points_redeemed ?? 0 })}</small>{" "}
            {codes && (
              <button className="remove" onClick={() => applyPoints(0)} disabled={cartBusy}>
                {t("remove")}
              </button>
            )}
          </span>
          <b>−{money(points)}</b>
        </div>
      )}
      <div>
        <span>{t("summary_shipping")}</span>
        <b>{cart.shipping === 0 ? t("shipping_free", "Free") : money(cart.shipping)}</b>
      </div>
      <div>
        <span>{t("summary_tax")}</span>
        <b>{money(cart.estimated_tax)}</b>
      </div>
      {cart.free_shipping_remaining > 0 && !cart.free_shipping && (
        <p className="summary-note">{t("cart_free_shipping_remaining", "{amount} away from complimentary shipping.", { amount: money(cart.free_shipping_remaining) })}</p>
      )}
      {cart.gift_card_code ? (
        <>
          <div>
            <span>{t("summary_total")}</span>
            <b>{money(cart.total)}</b>
          </div>
          <div className="summary-line--code">
            <span>
              {t("summary_gift_card")} <small>{cart.gift_card_code}</small>{" "}
              <button className="remove" onClick={() => removeCode("gift_card")} disabled={cartBusy} aria-label={t("remove_gift_card_label")}>
                {t("remove")}
              </button>
            </span>
            <b>−{money(giftCard)}</b>
          </div>
          <div className="summary-total">
            <span>{t("summary_amount_due")}</span>
            <b>{money(amountDue)}</b>
          </div>
        </>
      ) : (
        <div className="summary-total">
          <span>{t("summary_total")}</span>
          <b>{money(amountDue)}</b>
        </div>
      )}
      <ChargedNote amount={amountDue} />
      {codes && <CreditPrompt />}
      {codes && <PointsControl cart={cart} />}
      {codes && <CodeBox />}
      {showCheckout && (
        <Link className="button button--dark button--full" href="/checkout">
          {t("continue_checkout")} <span>↗</span>
        </Link>
      )}
      <p>{t("summary_secure")}</p>
    </aside>
  );
}

// ---------------------------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------------------------

type CheckoutForm = Address & { email: string; newsletter: boolean };
const LAST_ORDER_KEY = "kali.lastOrder";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EMPTY_FORM: CheckoutForm = {
  email: "",
  first_name: "",
  last_name: "",
  address: "",
  apartment: "",
  city: "",
  region: "",
  postal_code: "",
  country: "PK",
  newsletter: false,
};

/** Pakistan first: the store delivers there, cash on delivery. */
export const COUNTRIES = [
  ["PK", "Pakistan"],
  ["AE", "United Arab Emirates"],
  ["GB", "United Kingdom"],
  ["US", "United States"],
  ["CA", "Canada"],
  ["DE", "Germany"],
  ["FR", "France"],
];
/** Where a guest's last order number and contact are kept, so the confirmation can be reopened in a new tab. */
const LAST_CONTACT_KEY = "kali.lastOrderContact";
/** Required at checkout besides the phone (cash on delivery in Pakistan needs no email, province or postal code). */
const REQUIRED_FIELDS = ["first_name", "last_name", "address", "city", "country"] as const;

export function Checkout() {
  const { cart, ready, user, config, money, t, clearCartAfterOrder, refreshCart } = useStore();
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<CheckoutForm>(EMPTY_FORM);
  const [delivery, setDelivery] = useState("standard");
  const [error, setError] = useState<string | null>(null);
  // One message per field, shown under it; the first one gets the focus.
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const formRef = useRef<HTMLFormElement>(null);
  // Phones: the order summary starts folded into one line, so the form is the first thing on screen.
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  // For the courier, and where order updates go on WhatsApp when the shopper asks for them (never pre-ticked).
  const [phone, setPhone] = useState("");
  const [whatsappUpdates, setWhatsappUpdates] = useState(false);
  const updatesOffered = useWhatsAppUpdates();

  const flags = config?.flags ?? {};
  const cardAvailable = Boolean(flags.stripe_enabled && config?.payments.stripe_publishable_key);
  // Cash on delivery needs something to deliver: not for a bag of only e-gift cards and a membership.
  const nothingShips = cart?.requires_shipping === false;
  const codAvailable = flags.cod_enabled !== false && !nothingShips;
  const [chosenMethod, setMethod] = useState<"card" | "cod" | null>(null);
  const method = chosenMethod ?? (cardAvailable ? "card" : "cod");
  const [prefilledFor, setPrefilledFor] = useState<number | null>(null);
  if (user && prefilledFor !== user.id) {
    setPrefilledFor(user.id);
    setForm((current) => ({
      ...current,
      email: current.email || user.email,
      first_name: current.first_name || user.name.split(" ")[0],
      last_name: current.last_name || user.name.split(" ").slice(1).join(" "),
    }));
  }

  // Address book: signed-in shoppers start from their default address.
  const saved = useApi(user ? `addresses:${user.id}` : null, () => api.addresses());
  const addresses = user ? (saved.data ?? []) : [];
  const [pickedAddress, setPickedAddress] = useState<number | "new" | null>(null);
  const [saveAddress, setSaveAddress] = useState(false);
  /** `chosen`: the shopper picked this address, so its phone number replaces whatever is in the field. */
  const fillFrom = (address: SavedAddress, chosen = false) => {
    if (address.phone) setPhone((current) => (chosen || !current.trim() ? (address.phone ?? "") : current));
    setForm((current) => ({
      ...current,
      first_name: address.first_name,
      last_name: address.last_name,
      address: address.address,
      apartment: address.apartment ?? "",
      city: address.city,
      region: address.region,
      postal_code: address.postal_code,
      country: address.country,
    }));
  };
  if (pickedAddress === null && addresses.length) {
    const initial = addresses.find((address) => address.is_default) ?? addresses[0];
    setPickedAddress(initial.id);
    fillFrom(initial);
  }
  const pickAddress = (value: string) => {
    if (value === "new") {
      setPickedAddress("new");
      setForm((current) => ({ ...EMPTY_FORM, email: current.email, newsletter: current.newsletter, first_name: current.first_name, last_name: current.last_name }));
      return;
    }
    const address = addresses.find((item) => item.id === Number(value));
    if (address) {
      setPickedAddress(address.id);
      fillFrom(address, true);
    }
  };
  const offerSave = Boolean(user) && typeof pickedAddress !== "number";
  const amountDue = cart ? (cart.amount_due ?? cart.total) : 0;
  const coveredByGiftCard = Boolean(cart && cart.items.length && amountDue <= 0);

  const stripeRef = useRef<{ stripe: StripeClient; elements: StripeElements; intentId: string } | null>(null);
  const checkoutTracked = useRef(false);
  useEffect(() => {
    if (checkoutTracked.current || !cart?.items.length) return;
    checkoutTracked.current = true;
    track("begin_checkout", { value: cart.total, items: cart.items.reduce((sum, line) => sum + line.quantity, 0) });
    pixelEvent("InitiateCheckout", {
      value: cart.total,
      items: cart.items
        .filter((line) => (line.kind ?? "product") === "product")
        .map((line) => ({ id: line.sku || String(line.product.id), quantity: line.quantity, price: line.unit_price ?? line.line_total / Math.max(line.quantity, 1), name: line.product.name })),
    });
  }, [cart]);

  // Bag recovery: once step one has a valid email, tell the server whose bag this is (debounced, once per
  // distinct address) so an unfinished checkout can be followed up by email.
  const emailSent = useRef<string | null>(null);
  const hasItems = Boolean(cart?.items.length);
  useEffect(() => {
    const email = form.email.trim().toLowerCase();
    if (step !== 1 || !hasItems || !EMAIL_RE.test(email) || emailSent.current === email) return;
    const timer = setTimeout(() => {
      emailSent.current = email;
      api.cartEmail(email).catch(() => {
        emailSent.current = null;
      });
    }, 900);
    return () => clearTimeout(timer);
  }, [form.email, step, hasItems]);

  const field = (name: keyof CheckoutForm) => ({
    name,
    value: String(form[name] ?? ""),
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `err-${name}` : undefined,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      setForm((current) => ({ ...current, [name]: event.target.value }));
      if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
      // Editing a saved address turns it into a new one (which can then be saved).
      if (name !== "email" && typeof pickedAddress === "number") setPickedAddress("new");
    },
  });
  const fieldError = (name: string) =>
    errors[name] ? (
      <small className="field-error" id={`err-${name}`}>
        {errors[name]}
      </small>
    ) : null;

  const methods = config?.commerce.shipping.methods ?? [{ key: "standard", label: "Standard delivery", detail: "3-5 business days", available: true }];
  // With one way to deliver there is nothing to choose: the delivery step is skipped.
  const skipDelivery = methods.filter((option) => option.available).length <= 1;

  // A new step starts at its top, wherever the shopper had scrolled to.
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  const validateInformation = (event?: FormEvent) => {
    event?.preventDefault();
    const found: Record<string, string> = {};
    const phoneError = phoneProblem(phone, updatesOffered && whatsappUpdates, t, true);
    if (phoneError) found.phone = phoneError;
    for (const key of REQUIRED_FIELDS) if (!String(form[key] ?? "").trim()) found[key] = t("err_field_required");
    if (form.email.trim() && !EMAIL_RE.test(form.email.trim())) found.email = t("err_email");
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      setError(t("err_required"));
      const target = formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`);
      target?.focus();
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    setError(null);
    setStep(skipDelivery ? 3 : 2);
  };

  /** Creates the order once any card payment has succeeded (card form, or a wallet from Express Checkout). */
  const submitOrder = async (paymentIntentId: string | null) => {
    if (!cart) return;
    const { email, newsletter, ...address } = form;
    const contactPhone = phone.trim();
    const contactEmail = email.trim();
    const marketing = pixelContext();
    const order = await api.checkout({
      cart_key: cart.key,
      ...(contactEmail ? { email: contactEmail } : {}),
      shipping_address: { ...address, apartment: address.apartment || null },
      // A bag fully covered by a gift card never touches Stripe.
      payment_method: coveredByGiftCard ? "gift_card" : method,
      payment_intent_id: coveredByGiftCard ? null : paymentIntentId,
      anonymous_id: anonymousId(),
      save_address: offerSave && saveAddress,
      // Sent only when given; updates on WhatsApp only when offered, asked for and there is a number to send them to.
      ...(contactPhone ? { phone: contactPhone } : {}),
      ...(contactPhone && updatesOffered && whatsappUpdates ? { whatsapp_updates: true } : {}),
      // Only while an ad pixel is running here; without it the server reports nothing for this shopper either.
      ...(marketing ? { marketing } : {}),
    });
    void pixelPurchase(order);
    if (newsletter && contactEmail) api.newsletter(contactEmail).catch(() => undefined);
    try {
      window.sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order));
      // Only the number and the contact, so a guest who reopens the confirmation in a new tab still sees it.
      window.localStorage.setItem(LAST_CONTACT_KEY, JSON.stringify({ number: order.number, contact: contactEmail || contactPhone, at: Date.now() }));
    } catch {
      /* confirmation falls back to the API */
    }
    clearCartAfterOrder();
    router.push(`/order-confirmation?number=${encodeURIComponent(order.number)}`);
  };

  const orderFailed = (err: unknown) => {
    setError(err instanceof Error ? err.message : t("order_error"));
    // 409: the bag changed (a code stopped applying, stock moved). Refresh so the summary is accurate.
    if (err instanceof ApiError && err.status === 409) refreshCart();
    setPlacing(false);
  };

  const placeOrder = async () => {
    if (!cart) return;
    setPlacing(true);
    setError(null);
    try {
      let paymentIntentId: string | null = null;
      if (method === "card" && !coveredByGiftCard) {
        const handle = stripeRef.current;
        if (!handle) throw new Error(t("card_still_loading"));
        const result = await handle.stripe.confirmPayment({
          elements: handle.elements,
          confirmParams: { return_url: `${window.location.origin}/checkout`, receipt_email: form.email },
          redirect: "if_required",
        });
        if (result.error) throw new Error(result.error.message ?? t("card_not_charged"));
        if (result.paymentIntent?.status !== "succeeded") throw new Error(t("payment_processing"));
        paymentIntentId = result.paymentIntent.id;
      }
      await submitOrder(paymentIntentId);
    } catch (err) {
      orderFailed(err);
    }
  };

  /** Apple Pay / Google Pay / Link from the Express Checkout Element: the same PaymentIntent, already confirmed. */
  const walletPaid = async (paymentIntentId: string) => {
    setPlacing(true);
    setError(null);
    try {
      await submitOrder(paymentIntentId);
    } catch (err) {
      orderFailed(err);
    }
  };

  const header = (
    <header className="checkout-head">
      <Link href="/" className="wordmark with-mark">
        <BrandMark />
        <b className="wordmark-text">
          KALI<span>COSMETICS</span>
        </b>
      </Link>
      <Link href="/cart">{t("checkout_back")}</Link>
    </header>
  );

  if (!ready && !cart) return <main className="checkout">{header}<Loading label={t("checkout_loading")} /></main>;
  if (!cart || cart.items.length === 0)
    return (
      <main className="checkout">
        {header}
        <EmptyState title={t("cart_empty_title", "Your bag is empty")} body={t("cart_empty_body", "Nothing saved yet. Start with the edit.")} cta={t("cart_empty_cta", "Start shopping")} href="/shop" />
      </main>
    );
  if (!user && flags.guest_checkout === false)
    return (
      <main className="checkout">
        {header}
        <EmptyState title={t("checkout_signin_title")} body={t("checkout_signin_body")} cta={t("sign_in", "Sign in")} href="/account/login?next=/checkout" />
      </main>
    );

  return (
    <main className="checkout">
      {header}
      <div className="checkout-shell">
        <section className="checkout-form">
          <div className="checkout-steps">
            <button className={step === 1 ? "active" : "done"} onClick={() => setStep(1)}>
              {t("step_information")}
            </button>
            {!skipDelivery && (
              <button className={step === 2 ? "active" : step > 2 ? "done" : ""} onClick={() => step > 1 && setStep(2)} disabled={step < 2}>
                {t("step_delivery")}
              </button>
            )}
            <button className={step === 3 ? "active" : ""} disabled={step < 3}>
              {skipDelivery ? t("step_payment_second") : t("step_payment")}
            </button>
          </div>
          {step === 1 && (
            <form ref={formRef} onSubmit={validateInformation} noValidate>
              <h1>{t("checkout_where")}</h1>
              {!user && (
                <p className="secure-note">
                  {t("checkout_have_account")} <Link href="/account/login?next=/checkout">{t("sign_in")}</Link> {t("checkout_faster")}
                </p>
              )}
              {addresses.length > 0 && (
                <label className="address-picker">
                  {t("saved_addresses")}
                  <select value={pickedAddress === null ? "" : String(pickedAddress)} onChange={(e) => pickAddress(e.target.value)}>
                    {addresses.map((address) => (
                      <option key={address.id} value={address.id}>
                        {[address.label, `${address.first_name} ${address.last_name}`, address.address, address.city].filter(Boolean).join(" · ")}
                        {address.is_default ? ` ${t("address_default_suffix")}` : ""}
                      </option>
                    ))}
                    <option value="new">{t("use_new_address")}</option>
                  </select>
                </label>
              )}
              <div className="form-grid">
                {/* The courier calls this number: it comes first and is the one contact detail that is required. */}
                <CheckoutPhone
                  phone={phone}
                  onPhone={(value) => {
                    setPhone(value);
                    if (errors.phone) setErrors((current) => ({ ...current, phone: undefined }));
                  }}
                  updates={whatsappUpdates}
                  onUpdates={setWhatsappUpdates}
                  required
                  error={errors.phone}
                />
                <label>
                  {t("field_first_name")}
                  <input autoComplete="given-name" enterKeyHint="next" required placeholder={t("ph_first_name")} {...field("first_name")} />
                  {fieldError("first_name")}
                </label>
                <label>
                  {t("field_last_name")}
                  <input autoComplete="family-name" enterKeyHint="next" required placeholder={t("ph_last_name")} {...field("last_name")} />
                  {fieldError("last_name")}
                </label>
                <label className="span-2">
                  {t("field_address")}
                  <input autoComplete="address-line1" enterKeyHint="next" required placeholder={t("ph_street")} {...field("address")} />
                  {fieldError("address")}
                </label>
                <label className="span-2">
                  {t("field_apartment")}
                  <input autoComplete="address-line2" enterKeyHint="next" placeholder={t("ph_apartment")} {...field("apartment")} />
                </label>
                <label>
                  {t("field_city")}
                  <input autoComplete="address-level2" enterKeyHint="next" required placeholder={t("ph_city")} {...field("city")} />
                  {fieldError("city")}
                </label>
                <label>
                  {t("field_region_optional")}
                  <input autoComplete="address-level1" enterKeyHint="next" placeholder={t("ph_region")} {...field("region")} />
                </label>
                <label>
                  {t("field_postal_optional")}
                  <input autoComplete="postal-code" inputMode="numeric" enterKeyHint="next" placeholder={t("ph_postal")} {...field("postal_code")} />
                </label>
                <label>
                  {t("field_country")}
                  <select autoComplete="country" {...field("country")}>
                    {COUNTRIES.map(([code, name]) => (
                      <option key={code} value={code}>
                        {name}
                      </option>
                    ))}
                  </select>
                  {fieldError("country")}
                </label>
                <label className="span-2">
                  {t("field_email_optional")}
                  <input type="email" inputMode="email" autoComplete="email" enterKeyHint="done" placeholder="you@example.com" dir="ltr" {...field("email")} />
                  <small className="field-hint">{t("email_optional_hint")}</small>
                  {fieldError("email")}
                </label>
                {config?.flags.newsletter_enabled !== false && form.email.trim() !== "" && (
                  <label className="span-2 check">
                    <input type="checkbox" checked={form.newsletter} onChange={(e) => setForm((c) => ({ ...c, newsletter: e.target.checked }))} /> {t("newsletter_opt")}
                  </label>
                )}
                {offerSave && (
                  <label className="span-2 check">
                    <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} /> {t("save_address_opt")}
                  </label>
                )}
              </div>
              <FormMessage message={error} tone="error" />
              <button className="button button--dark">
                {t("continue_delivery")} <span>↗</span>
              </button>
            </form>
          )}
          {step === 2 && (
            <>
              <h1>{t("choose_delivery")}</h1>
              {methods.map((option) => (
                <label className={`delivery-option ${option.available ? "" : "delivery-option--disabled"}`} key={option.key}>
                  <input type="radio" name="delivery" value={option.key} checked={delivery === option.key} disabled={!option.available} onChange={() => setDelivery(option.key)} />
                  <span>
                    <b>{option.label}</b>
                    <small>{option.available ? option.detail : option.unavailable_note ?? t("unavailable")}</small>
                  </span>
                  <b>{option.key === "standard" ? (cart.shipping === 0 ? t("shipping_free", "Free") : money(cart.shipping)) : "—"}</b>
                </label>
              ))}
              <button className="button button--dark" onClick={() => setStep(3)}>
                {t("continue_payment")} <span>↗</span>
              </button>
            </>
          )}
          {step === 3 && (
            <>
              <h1>{t("payment_title")}</h1>
              {coveredByGiftCard ? (
                <p className="secure-note">{t("gift_card_covers", "Your gift card covers this order. Nothing more to pay.")}</p>
              ) : (
                <>
              {cardAvailable && <p className="secure-note">{t("payment_secure")}</p>}
              {cardAvailable && (
                <label className="delivery-option">
                  <input type="radio" name="payment" checked={method === "card"} onChange={() => setMethod("card")} />
                  <span>
                    <b>{t("card_label", "Card")}</b>
                    <small>{t("card_detail", "Visa, Mastercard, Amex.")}</small>
                  </span>
                </label>
              )}
              {codAvailable && (
                <label className="delivery-option">
                  <input type="radio" name="payment" checked={method === "cod"} onChange={() => setMethod("cod")} />
                  <span>
                    <b>{t("cod_label", "Cash on delivery")}</b>
                    <small>{t("cod_detail", "Pay when your order arrives.")}</small>
                  </span>
                </label>
              )}
              {!cardAvailable && codAvailable && <p className="secure-note">{t("cod_only_note")}</p>}
              {nothingShips && flags.cod_enabled !== false && <p className="secure-note">{t("cod_digital_note")}</p>}
              {!cardAvailable && !codAvailable && <p className="secure-note">{t("card_unavailable_backend", "Card payment is temporarily unavailable.")}</p>}
              {method === "card" && cardAvailable && config?.payments.stripe_publishable_key && (
                <StripeCardForm publishableKey={config.payments.stripe_publishable_key} cart={cart} email={form.email} handleRef={stripeRef} onWalletPaid={walletPaid} />
              )}
                </>
              )}
              <FormMessage message={error} tone="error" />
              <button className="button button--dark" onClick={placeOrder} disabled={placing || (!coveredByGiftCard && !codAvailable && !cardAvailable)}>
                {placing ? t("confirming_payment", "Placing your order…") : t("place_order", { amount: money(amountDue) })} <span>↗</span>
              </button>
              <ChargedNote amount={amountDue} className="secure-note charged-note" />
            </>
          )}
        </section>
        {/* Phones only (CSS): the summary folded into one line above the form. */}
        <button type="button" className="checkout-summary-toggle" aria-expanded={summaryOpen} aria-controls="checkout-summary" onClick={() => setSummaryOpen((open) => !open)}>
          <span>
            {summaryOpen ? t("summary_hide") : t("summary_show")} <span aria-hidden="true">{summaryOpen ? "▴" : "▾"}</span>
          </span>
          <b>{money(amountDue)}</b>
        </button>
        <div id="checkout-summary" className={summaryOpen ? "checkout-summary checkout-summary--open" : "checkout-summary"}>
          <OrderSummary cart={cart} />
        </div>
      </div>
    </main>
  );
}

function StripeCardForm({
  publishableKey,
  cart,
  email,
  handleRef,
  onWalletPaid,
}: {
  publishableKey: string;
  cart: Cart;
  email: string;
  handleRef: React.MutableRefObject<{ stripe: StripeClient; elements: StripeElements; intentId: string } | null>;
  /** Called with the PaymentIntent id once Apple Pay, Google Pay or Link has confirmed the payment. */
  onWalletPaid: (paymentIntentId: string) => Promise<void>;
}) {
  const { t } = useStore();
  const mountRef = useRef<HTMLDivElement>(null);
  const expressRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [walletsReady, setWalletsReady] = useState(false);
  // Latest callbacks without re-creating the Stripe elements on every render.
  const walletPaid = useRef(onWalletPaid);
  const translate = useRef(t);
  useEffect(() => {
    walletPaid.current = onWalletPaid;
    translate.current = t;
  });
  useEffect(() => {
    let element: StripePaymentElement | null = null;
    let express: StripePaymentElement | null = null;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setWalletsReady(false);
        const [stripe, intent] = await Promise.all([loadStripe(publishableKey), api.paymentIntent({ cart_key: cart.key, email })]);
        if (cancelled || !mountRef.current) return;
        const elements = stripe.elements({ clientSecret: intent.client_secret, appearance: stripeAppearance() });
        element = elements.create("payment");
        element.mount(mountRef.current);
        handleRef.current = { stripe, elements, intentId: intent.payment_intent_id };
        setError(null);
        // Express Checkout: Apple Pay / Google Pay / Link buttons on the same PaymentIntent. It shows only the
        // wallets Stripe says are available (enabled in the Dashboard, verified domain, supported browser).
        if (expressRef.current) {
          try {
            express = elements.create("expressCheckout", { buttonHeight: 48, buttonType: { applePay: "buy", googlePay: "buy" } });
            express.on?.("ready", (event) => {
              if (!cancelled) setWalletsReady(Boolean(event.availablePaymentMethods && Object.values(event.availablePaymentMethods).some(Boolean)));
            });
            express.on?.("confirm", async (event) => {
              const result = await stripe.confirmPayment({
                elements,
                confirmParams: { return_url: `${window.location.origin}/checkout`, receipt_email: email },
                redirect: "if_required",
              });
              if (result.error) {
                event.paymentFailed?.({ reason: "fail" });
                setError(result.error.message ?? translate.current("card_not_charged"));
                return;
              }
              if (result.paymentIntent?.status !== "succeeded") {
                setError(translate.current("payment_processing"));
                return;
              }
              await walletPaid.current(result.paymentIntent.id);
            });
            express.mount(expressRef.current);
          } catch {
            express = null; // wallets unavailable; the card form still works
          }
        }
      } catch (err) {
        setError(err instanceof ApiError || err instanceof Error ? err.message : translate.current("card_unavailable"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      express?.destroy();
      element?.destroy();
      handleRef.current = null;
    };
    // The intent charges amount_due, so a code, points or gift card change needs a fresh one.
  }, [publishableKey, cart.key, cart.amount_due, cart.total, email, handleRef]);
  return (
    <div className="stripe-field">
      {loading && <Loading label={t("card_form_loading")} />}
      <div className={walletsReady ? "express-checkout" : "express-checkout express-checkout--empty"}>
        <div ref={expressRef} />
        {walletsReady && <p className="express-checkout__or">{t("express_or")}</p>}
      </div>
      <div ref={mountRef} />
      <FormMessage message={error} tone="error" />
    </div>
  );
}

const noopSubscribe = () => () => undefined;
function readLastOrder(): string | null {
  try {
    return window.sessionStorage.getItem(LAST_ORDER_KEY);
  } catch {
    return null;
  }
}

/** The guest's last order number and contact, while it is less than 30 days old. */
function readLastContact(): string | null {
  try {
    const value = window.localStorage.getItem(LAST_CONTACT_KEY);
    const at = value ? Number((JSON.parse(value) as { at?: number }).at) : 0;
    return value && Date.now() - at < 30 * 86400000 ? value : null;
  } catch {
    return null;
  }
}

/** The days a delivery takes, read from the shipping method's own text ("3-5 business days"); 3-5 otherwise. */
function deliveryDays(detail: string | null | undefined): [number, number] {
  const match = /(\d+)\s*[-–]\s*(\d+)/.exec(detail ?? "");
  return match ? [Number(match[1]), Number(match[2])] : [3, 5];
}

export function Confirmation() {
  const params = useSearchParams();
  const number = params.get("number") ?? "";
  const { user, ready, t, money, date, config } = useStore();
  const raw = useSyncExternalStore(noopSubscribe, readLastOrder, () => null);
  const rawContact = useSyncExternalStore(noopSubscribe, readLastContact, () => null);
  const stored = useMemo(() => {
    try {
      const parsed = raw ? (JSON.parse(raw) as Order) : null;
      return parsed && parsed.number === number ? parsed : null;
    } catch {
      return null;
    }
  }, [raw, number]);
  // A guest who reopens the confirmation in a new tab: found again with the contact given at checkout.
  const guestContact = useMemo(() => {
    try {
      const saved = rawContact ? (JSON.parse(rawContact) as { number: string; contact: string; at: number }) : null;
      return saved && saved.number === number ? saved.contact : null;
    } catch {
      return null;
    }
  }, [rawContact, number]);
  const remote = useApi(ready && user && number && !stored ? `order:${number}` : null, () => api.order(number));
  const guest = useApi(ready && !user && number && !stored && guestContact ? `order:${number}:${guestContact}` : null, () => api.lookupOrder(number, guestContact ?? ""));
  const order = stored ?? remote.data ?? guest.data;

  if (!number)
    return (
      <main className="confirmation">
        <EmptyState title={t("confirm_none_title")} body={t("confirm_none_body")} cta={t("keep_browsing")} href="/shop" />
      </main>
    );

  const address = order?.shipping_address;
  const created = order ? new Date(order.created_at) : new Date();
  const eta = (days: number) => date(new Date(created.getTime() + days * 86400000).toISOString(), { month: "long", day: "numeric" });
  const orderContact = order ? order.email || order.phone || "" : "";
  const trackHref = user ? `/account/orders/${number}` : orderContact ? `/account/orders/${number}?email=${encodeURIComponent(orderContact)}` : "/account/orders";
  const [fromDays, toDays] = deliveryDays(config?.commerce.shipping.methods.find((option) => option.available)?.detail);
  const sentence = [
    address ? t("confirm_thanks_name", { name: address.first_name }) : t("confirm_thanks"),
    t("confirm_body"),
    order?.email ? t("confirm_sent", { email: order.email }) : order?.phone ? t("confirm_phone", { phone: order.phone }) : "",
    order?.payment_method === "cod" ? t("confirm_cod") : order?.payment_method === "gift_card" ? t("confirm_gift") : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <main className="confirmation">
      <div className="confirmation-mark">✓</div>
      <p className="eyebrow">{t("order_eyebrow", { number })}</p>
      <h1>{t("order_placed", "It’s yours.")}</h1>
      <p>{sentence}</p>
      {order && address && (
        <div className="confirmation-card">
          <div>
            <span>{t("eta_label")}</span>
            <b>
              {eta(fromDays)}–{eta(toDays)}
            </b>
          </div>
          <div>
            <span>{t("delivering_to")}</span>
            <b>
              {address.first_name} {address.last_name}
              <br />
              {address.address}
              {address.apartment ? `, ${address.apartment}` : ""}
              <br />
              {[address.city, [address.region, address.postal_code].filter(Boolean).join(" ")].filter(Boolean).join(", ")}
            </b>
          </div>
        </div>
      )}
      {order && <OrderPhone order={order} />}
      {order && (
        <dl className="confirmation-totals">
          <div>
            <dt>{t("summary_subtotal")}</dt>
            <dd>{money(order.subtotal)}</dd>
          </div>
          {order.discount ? (
            <div>
              <dt>
                {t("summary_discount")}
                {order.discount_code ? ` (${order.discount_code})` : ""}
              </dt>
              <dd>−{money(order.discount)}</dd>
            </div>
          ) : null}
          {order.points_discount ? (
            <div>
              <dt>
                {t("summary_points")} <small>{t("summary_points_detail", { points: order.points_redeemed ?? 0 })}</small>
              </dt>
              <dd>−{money(order.points_discount)}</dd>
            </div>
          ) : null}
          <div>
            <dt>{t("summary_shipping")}</dt>
            <dd>{order.shipping === 0 ? t("shipping_free") : money(order.shipping)}</dd>
          </div>
          <div>
            <dt>{t("tax")}</dt>
            <dd>{money(order.tax)}</dd>
          </div>
          {order.gift_card_amount ? (
            <div>
              <dt>{t("summary_gift_card")}</dt>
              <dd>−{money(order.gift_card_amount)}</dd>
            </div>
          ) : null}
          <div className="confirmation-totals__total">
            <dt>{order.gift_card_amount ? t("paid") : t("summary_total")}</dt>
            <dd>{money(order.amount_due ?? order.total)}</dd>
          </div>
        </dl>
      )}
      {order && <ChargedNote amount={order.amount_due ?? order.total} className="charged-note" />}
      <div className="button-row">
        <Link className="button button--dark" href={trackHref}>
          {t("track_order")} <span>↗</span>
        </Link>
        <Link className="text-link" href="/shop">
          {t("keep_browsing")}
        </Link>
        <WhatsAppOrderLink number={number} />
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------------------------
// Wishlist
// ---------------------------------------------------------------------------------------------

export function Wishlist() {
  const { user, ready, wishlistIds, t } = useStore();
  const savedKey = [...wishlistIds].sort().join(",");
  const items = useApi(user ? `wishlist:${user.id}:${savedKey}` : null, () => api.wishlist());
  // Guests: the hearts kept on this device, each looked up by its page address.
  const deviceItems = useApi(ready && !user ? `wishlist:device:${savedKey}` : null, async () => {
    const found = await Promise.allSettled(readGuestWishlist().map((item) => api.product(item.slug)));
    return found.flatMap((result): Product[] => (result.status === "fulfilled" ? [result.value] : []));
  });
  const head = (count?: number, intro: ReactNode = t("wishlist_intro")) => (
    <div className="catalog-head">
      <p className="eyebrow">{t("wishlist_eyebrow")}</p>
      <h1>
        {t("wishlist_title", "Your wishlist")} {count !== undefined && <sup>{pad(count)}</sup>}
      </h1>
      <p>{intro}</p>
    </div>
  );
  if (!ready) return <main className="catalog-page">{head()}<Loading /></main>;
  if (!user)
    return (
      <main className="catalog-page">
        {head(
          deviceItems.data?.length,
          <>
            {t("wishlist_device_note")}{" "}
            <Link className="text-link" href="/account/login?next=/wishlist">
              {t("sign_in", "Sign in")}
            </Link>
          </>,
        )}
        <Async resource={deviceItems}>
          {(products: Product[]) =>
            products.length ? (
              <ProductGrid products={products} className="product-grid product-grid--catalog" />
            ) : (
              <EmptyState title={t("wishlist_empty_title", "Nothing saved yet")} body={t("wishlist_empty_body", "Tap the heart on anything you want to come back to.")} cta={t("shop_all")} href="/shop" />
            )
          }
        </Async>
      </main>
    );
  return (
    <main className="catalog-page">
      {head(items.data?.length)}
      <Async resource={items}>
        {(products: Product[]) =>
          products.length ? (
            <ProductGrid products={products} className="product-grid product-grid--catalog" />
          ) : (
            <EmptyState title={t("wishlist_empty_title", "Nothing saved yet")} body={t("wishlist_empty_body", "Tap the heart on anything you want to come back to.")} cta={t("shop_all")} href="/shop" />
          )
        }
      </Async>
    </main>
  );
}
