"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { mediaUrl, type ApiError, type Product } from "../lib/api";
import { useStore, type Resource } from "../lib/store";
import { isWearable, sizeVariants } from "../lib/wear";
import { MiniTag, useMiniLabel } from "./mini-tag";

export const pad = (value: number) => String(value).padStart(2, "0");

// Dates: use the store's `date()` (useStore), which formats in the shopper's language.

/** "Made for the face you have." -> "Made for the face you <em>have.</em>", the kit's display-type signature. */
export function Emph({ text }: { text: string }) {
  const words = text.trim().split(/\s+/);
  if (words.length < 2) return <>{text}</>;
  const last = words.pop();
  return (
    <>
      {words.join(" ")} <em>{last}</em>
    </>
  );
}

export function shadeName(product: Pick<Product, "shades" | "shade_names">, shade: string): string {
  if (!shade || shade === "Default") return "";
  const index = product.shades.indexOf(shade);
  if (index < 0) return shade;
  return product.shade_names?.[index] ?? `Shade ${pad(index + 1)}`;
}

/**
 * The name printed on drawn packaging: KALI for the own label, otherwise the stocked brand's name (its first
 * word when the whole name is too long for the label).
 */
export function artLabel(brand: Product["brand"]): string {
  if (!brand || brand.is_own) return "KALI";
  const name = brand.name.trim().toUpperCase();
  return name.length > 10 ? name.split(/\s+/)[0] : name;
}

/** A product photo from the resizer: 480 px on phones (two cards a row), 828 px elsewhere. */
const CARD_SIZES = "(max-width: 760px) 46vw, 25vw";
const cardSrcSet = (image: string) => `${mediaUrl(image, 480)} 480w, ${mediaUrl(image, 828)} 828w`;

export function ProductArt({ product, large = false }: { product: Pick<Product, "tone" | "shape" | "category" | "image_url" | "name"> & Pick<Partial<Product>, "brand">; large?: boolean }) {
  if (product.image_url) {
    return (
      <div className={`product-art product-art--photo ${large ? "product-art--large" : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- media is served by the API host */}
        <img src={mediaUrl(product.image_url, 828)} srcSet={cardSrcSet(product.image_url)} sizes={CARD_SIZES} alt={product.name} loading="lazy" />
      </div>
    );
  }
  return (
    <div className={`product-art tone-${product.tone} ${large ? "product-art--large" : ""}`} aria-hidden="true">
      <span className="art-shadow" />
      <span className={`cosmetic cosmetic--${product.shape}`}>
        <span className="cosmetic-cap" />
        <span className="cosmetic-label">
          <b>{artLabel(product.brand)}</b>
          <i>{product.category}</i>
        </span>
      </span>
    </div>
  );
}

export function WishToggle({ product, className = "" }: { product: Product; className?: string }) {
  const { wishlistIds, toggleWishlist, config, t } = useStore();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (config && config.flags?.wishlist_enabled === false) return null;
  const saved = wishlistIds.has(product.id);
  const toggle = async () => {
    setBusy(true);
    const result = await toggleWishlist(product);
    setBusy(false);
    if (result === "signin") router.push(`/account/login?next=${encodeURIComponent(window.location.pathname)}`);
  };
  return (
    <button
      type="button"
      className={`wish-toggle ${saved ? "wish-toggle--saved" : ""} ${className}`}
      onClick={toggle}
      disabled={busy}
      aria-pressed={saved}
      aria-label={saved ? t("wish_remove", { name: product.name }) : t("wish_add", { name: product.name })}
    >
      {saved ? "♥" : "♡"}
    </button>
  );
}

/** Five-point star row. Decorative glyphs; the label carries the value for screen readers. */
export function Stars({ value, className = "" }: { value: number; className?: string }) {
  const filled = Math.max(0, Math.min(5, Math.round(value)));
  return (
    <span className={`stars ${className}`} role="img" aria-label={`Rated ${value.toFixed(1)} out of 5`}>
      <span aria-hidden="true">{"★".repeat(filled)}</span>
      <span aria-hidden="true" className="stars__empty">
        {"★".repeat(5 - filled)}
      </span>
    </span>
  );
}

/** Stars are shown only once a product has real, approved reviews, and never when reviews are switched off. */
export function useShowRatings(): boolean {
  const { config } = useStore();
  return config?.flags?.reviews_enabled !== false;
}

const SWATCHES_SHOWN = 7;
const MAX_QUANTITY = 10;

/**
 * The catalog card. Hovering the picture shows the product's second gallery photo; the shade swatches under it
 * choose the shade that is shown and added: the picture switches to that shade's photo (or, without one, the
 * shade appears as a smear of colour over the picture), and its name becomes the card's second line. A sold-out
 * shade is struck through. On devices that hover, the quantity and add button slide in on hover.
 *
 * Bags and jewellery call their swatches colours. A product sold in sizes never adds from the card (a size is
 * not something to guess): its button reads "Choose size" and opens the product page.
 */
export function ProductCard({ product }: { product: Product }) {
  const { addToCart, money, t, matchFor } = useStore();
  const showRatings = useShowRatings();
  // "Mini" or "Set", for a mini of something or a discovery set.
  const miniLabel = useMiniLabel(product);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [previewing, setPreviewing] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(1);
  const variants = product.variants ?? [];
  const shadeVariants = variants.filter((variant) => variant.shade_hex);
  const wearable = isWearable(product);
  const sizes = sizeVariants(product);
  const sized = sizes.length > 0;
  const sizePrices = sizes.filter((variant) => variant.available).map((variant) => variant.price);
  // Complexion products carry the shopper's Shade Passport match, which the card starts on (when in stock).
  const match = wearable ? undefined : matchFor(product.id);
  const complexionMatch = match?.kind === "complexion" ? match : undefined;
  const initial =
    shadeVariants.find((variant) => complexionMatch?.available && variant.shade_hex === complexionMatch.shade_hex) ??
    shadeVariants.find((variant) => variant.available) ??
    shadeVariants[0] ??
    variants[0];
  const selected = variants.find((variant) => variant.id === picked) ?? initial;
  const shown = variants.find((variant) => variant.id === previewing) ?? selected;
  const interacted = picked !== null || previewing !== null;
  const soldOut = sized ? sizePrices.length === 0 : selected ? !selected.available : product.stock <= 0;
  // A sized product shows its lowest in-stock price ("From" when the sizes are priced differently).
  const unit = sized ? (sizePrices.length ? Math.min(...sizePrices) : Math.min(...sizes.map((variant) => variant.price))) : (selected?.price ?? product.price);
  const priceVaries = sized && new Set(sizePrices.length ? sizePrices : sizes.map((variant) => variant.price)).size > 1;
  const gallery = product.gallery ?? [];
  const shadePhoto = shown?.image_url ?? null;
  const hoverPhoto = !shadePhoto && gallery.length > 1 ? gallery[1] : null;
  const shadeLabel = shown?.shade_hex ? shown.name : null;
  const badge = product.badge ?? (product.is_new ? t("badge_new_card") : product.is_bestseller ? t("badge_bestseller_card") : null);
  const extraShades = Math.max(0, shadeVariants.length - SWATCHES_SHOWN);
  const maxQuantity = Math.max(1, Math.min(MAX_QUANTITY, selected?.stock ?? MAX_QUANTITY));
  // Phones show the swatches as dots too small to aim at, so a product in several shades opens its page to choose.
  const chooseOnPhone = !sized && shadeVariants.length > 1;

  const add = async () => {
    if (!selected || soldOut || sized) return;
    setAdding(true);
    const ok = await addToCart(product, selected.shade_hex ?? "Default", quantity, { variantId: selected.id });
    setAdding(false);
    if (ok) setQuantity(1);
  };

  return (
    <article className={`product-card${hoverPhoto ? " product-card--gallery" : ""}`}>
      <Link className="product-card__visual" href={`/product/${product.slug}`} aria-label={`${t("view_product", { name: product.name })}${miniLabel ? ` (${miniLabel})` : ""}`}>
        {shadeVariants.length > 1 && <span className="product-card__shades">{t(wearable ? "card_colours" : "card_shades", { count: shadeVariants.length })}</span>}
        {sized && <span className="product-card__shades">{t("card_sizes", { count: sizes.length })}</span>}
        {badge && <span className="product-badge">{badge}</span>}
        <MiniTag product={product} />
        {shadePhoto ? (
          <div className="product-art product-art--photo">
            {/* eslint-disable-next-line @next/next/no-img-element -- media is served by the API host */}
            <img src={mediaUrl(shadePhoto, 828)} srcSet={cardSrcSet(shadePhoto)} sizes={CARD_SIZES} alt={`${product.name}, ${shown?.name ?? ""}`} loading="lazy" />
          </div>
        ) : (
          <ProductArt product={product} />
        )}
        {hoverPhoto && (
          // eslint-disable-next-line @next/next/no-img-element -- media is served by the API host
          <img className="product-card__hover" src={mediaUrl(hoverPhoto, 828)} srcSet={cardSrcSet(hoverPhoto)} sizes={CARD_SIZES} alt="" loading="lazy" aria-hidden="true" />
        )}
        {!shadePhoto && interacted && shown?.shade_hex && <span className="product-card__smear" style={{ background: shown.shade_hex }} aria-hidden="true" />}
      </Link>
      <WishToggle product={product} />
      <div className="product-card__body">
        {shadeVariants.length > 1 && (
          <div className="card-swatches" role="radiogroup" aria-label={t(wearable ? "card_colours_label" : "card_shades_label", { name: product.name })} onMouseLeave={() => setPreviewing(null)}>
            {shadeVariants.slice(0, SWATCHES_SHOWN).map((variant) => (
              <button
                key={variant.id}
                type="button"
                role="radio"
                aria-checked={variant.id === selected?.id}
                aria-label={variant.available ? variant.name : t("card_shade_sold_out", { shade: variant.name })}
                title={variant.available ? variant.name : t("card_shade_sold_out", { shade: variant.name })}
                className={`card-swatch${variant.id === selected?.id ? " card-swatch--on" : ""}${variant.available ? "" : " card-swatch--sold"}`}
                style={{ ["--swatch" as string]: variant.shade_hex ?? "#ccc" }}
                onMouseEnter={() => setPreviewing(variant.id)}
                onFocus={() => setPreviewing(variant.id)}
                onBlur={() => setPreviewing(null)}
                onClick={() => {
                  setPicked(variant.id);
                  setQuantity(1);
                }}
              />
            ))}
            {extraShades > 0 && (
              <Link className="card-swatches__more" href={`/product/${product.slug}`} aria-label={t(wearable ? "card_more_colours" : "card_more_shades", { count: extraShades })}>
                +{extraShades}
              </Link>
            )}
          </div>
        )}
        {showRatings && product.review_count > 0 && (
          <p className="card-rating">
            <Stars value={product.rating} /> <span>({product.review_count})</span>
          </p>
        )}
        {product.brand && (
          <Link className="product-card__brand" href={`/brands/${product.brand.slug}`}>
            {product.brand.name}
          </Link>
        )}
        <div className="product-card__title">
          <Link href={`/product/${product.slug}`}>
            <h3>{product.name}</h3>
          </Link>
          <span className="product-card__price">
            {product.old_price ? <s className="old-price">{money(product.old_price)}</s> : null}
            {priceVaries ? t("card_from", { price: money(unit) }) : money(unit)}
          </span>
        </div>
        <p className="product-card__sub" aria-live="polite">
          {shadeLabel ?? product.product_type}
          {shadeLabel && shown && !shown.available && <em> · {t("sold_out")}</em>}
        </p>
        {complexionMatch && (
          <p className="card-match">
            <span className="card-match__swatch" style={{ background: complexionMatch.shade_hex }} aria-hidden="true" />
            {t("your_match", { shade: complexionMatch.shade_name })}
          </p>
        )}
        {sized ? (
          <div className="product-card__actions product-card__actions--link">
            <Link className="card-add" href={`/product/${product.slug}`} aria-label={`${soldOut ? t("sold_out") : t("card_choose_size")}: ${product.name}`}>
              {soldOut ? t("sold_out") : t("card_choose_size")}
            </Link>
          </div>
        ) : (
        <>
        {chooseOnPhone && (
          <div className="product-card__actions product-card__actions--link product-card__actions--phone">
            <Link className="card-add" href={`/product/${product.slug}`} aria-label={`${t(wearable ? "card_choose_colour" : "search_choose_shade")}: ${product.name}`}>
              {t(wearable ? "card_choose_colour" : "search_choose_shade")}
            </Link>
          </div>
        )}
        <div className={chooseOnPhone ? "product-card__actions product-card__actions--desk" : "product-card__actions"}>
          <div className="card-qty" role="group" aria-label={t("card_quantity")}>
            <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} disabled={quantity <= 1 || soldOut} aria-label={t("qty_decrease", { name: product.name })}>
              −
            </button>
            <span aria-live="polite">{quantity}</span>
            <button type="button" onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))} disabled={quantity >= maxQuantity || soldOut} aria-label={t("qty_increase", { name: product.name })}>
              +
            </button>
          </div>
          <button type="button" className="card-add" onClick={add} disabled={adding || soldOut || !selected}>
            {soldOut ? t("sold_out") : adding ? t("adding") : (
              <>
                <span className="card-add__long">{t("card_add", { price: money(unit * quantity) })}</span>
                <span className="card-add__short">{t("add_to_bag", "Add to bag")}</span>
              </>
            )}
          </button>
        </div>
        </>
        )}
      </div>
    </article>
  );
}

export function ProductGrid({ products, className = "product-grid" }: { products: Product[]; className?: string }) {
  return (
    <div className={className}>
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}

/** Category shortcuts in one row that scrolls sideways on phones; `active` is the current page's route. */
export function CategoryChips({ categories, active, className = "category-chips" }: { categories: { name: string; slug: string; route: string | null }[]; active?: string; className?: string }) {
  const { t } = useStore();
  if (!categories.length) return null;
  const chip = (href: string, label: string) => (
    <Link key={href} href={href} className={active === href ? "category-chip category-chip--on" : "category-chip"} aria-current={active === href ? "page" : undefined}>
      {label}
    </Link>
  );
  return (
    <nav className={className} aria-label={t("category_chips_label")}>
      {chip("/shop", t("chips_all"))}
      {categories.map((category) => chip(category.route ?? `/collections/${category.slug}`, category.name))}
    </nav>
  );
}

export function SectionHead({ eyebrow, title, link, href = "/shop" }: { eyebrow: string; title: string; link?: string; href?: string }) {
  return (
    <div className="section-head">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
      </div>
      {link && <Link href={href}>{link} ↗</Link>}
    </div>
  );
}

export function Loading({ label }: { label?: string }) {
  const { t } = useStore();
  return (
    <div className="state-block" role="status" aria-live="polite" aria-busy="true">
      <span className="state-spinner" aria-hidden="true" />
      <p>{label ?? t("loading")}…</p>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: ApiError | Error; onRetry?: () => void }) {
  const { t } = useStore();
  return (
    <div className="state-block state-block--error" role="alert">
      <p className="eyebrow">{t("error_title", "Something went wrong")}</p>
      <p>{error.message || t("error_body", "We could not load this. Try again.")}</p>
      {onRetry && (
        <button className="text-link" onClick={onRetry}>
          {t("retry", "Try again")}
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, body, cta, href }: { title: string; body?: string; cta?: string; href?: string }) {
  return (
    <div className="state-block">
      <h2>{title}</h2>
      {body && <p>{body}</p>}
      {cta && href && (
        <Link className="button button--dark" href={href}>
          {cta} <span>↗</span>
        </Link>
      )}
    </div>
  );
}

/** Renders loading and error states for a resource, then hands the data to `children`. */
export function Async<T>({ resource, children, loadingLabel }: { resource: Resource<T>; children: (data: T) => ReactNode; loadingLabel?: string }) {
  if (resource.data !== undefined) return <>{children(resource.data)}</>;
  if (resource.error) return <ErrorState error={resource.error} onRetry={resource.reload} />;
  return <Loading label={loadingLabel} />;
}

export function FormMessage({ message, tone }: { message: string | null; tone: "error" | "success" }) {
  if (!message) return null;
  return (
    <p className={`form-message form-message--${tone}`} role={tone === "error" ? "alert" : "status"}>
      {message}
    </p>
  );
}

const noopSubscribe = () => () => undefined;
/** False during the server render and hydration, true after: gates effects that must see device preferences. */
/** The lotus mark that sits beside the KALI wordmark. Decorative: the link around it carries the name. */
export function BrandMark({ size = 50, className = "brand-mark" }: { size?: number; className?: string }) {
  // The -ui cut has widened petal gaps so it stays legible at header size; size is its height.
  // eslint-disable-next-line @next/next/no-img-element -- a small static mark; next/image adds nothing here
  return <img src="/logo-mark-ui.png" alt="" width={Math.round((size * 227) / 256)} height={size} className={className} />;
}

export function useHydrated(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

/**
 * "Charged in USD ($75.60)" under totals when the shopper browses in another currency. Payment always
 * uses the server's base-currency amounts.
 */
export function ChargedNote({ amount, className = "summary-note charged-note" }: { amount: number; className?: string }) {
  const { currency, baseCurrency, usd, t } = useStore();
  if (currency.code === baseCurrency) return null;
  return <p className={className}>{t("charged_in", { base: baseCurrency, amount: usd(amount) })}</p>;
}
