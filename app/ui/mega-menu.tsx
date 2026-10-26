"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { api, mediaUrl, type Category, type ContentPage, type Home, type JournalCard, type MegaColumn, type MegaConfig, type MegaLink, type MegaPromo, type NavLink, type Product } from "../lib/api";
import { useApi, useStore, type Translate } from "../lib/store";
import { VERIFY_ROUTE } from "../lib/verify";

/**
 * Header mega menus, after Kylie Cosmetics' desktop header. "Shop" opens one column per category (image tile,
 * name, then sub-links that are searches known to return products), a Featured column and the lead home banner
 * as a promo; "Discover" opens image tiles for the editorial pages plus two promos (try-on, current offers).
 *
 * Desktop: a panel opens on hover after a short intent delay, on keyboard focus of its trigger, and on Enter or
 * ArrowDown (Enter on an open trigger follows its link). It closes when the pointer leaves (after a grace
 * period), on Escape (focus returns to the trigger), on a click on one of its links and on navigation. One panel
 * is open at a time. In the mobile menu each panel becomes an expandable section with the same links.
 * `nav.mega` in the app config replaces any part of the data-driven content (see MegaConfig in lib/api).
 */

type PanelId = "shop" | "discover";
type Swatch = { bg: string; fg: string };
type Column = Swatch & { key: string; title: string; route: string | null; image: string | null; links: NavLink[] };
type Tile = Swatch & { label: string; route: string; image: string | null };
type Promo = Swatch & { title: string; route: string; image: string | null; eyebrow?: string | null; note?: string | null; cta?: string | null };
/** `columns` is null until the categories have loaded. */
type ShopModel = { columns: Column[] | null; featured: NavLink[]; promo: Promo | null };
type DiscoverModel = { tiles: Tile[]; promos: Promo[] };
/** `minis`: the minis-and-sets shelf holds something (its Featured entry shows only then). */
type MegaData = { categories?: Category[]; products?: Product[]; home?: Home; story?: ContentPage; journal?: JournalCard[]; minis?: boolean };
/** What the store has switched on that the Discover panel links to. */
type DiscoverFlags = { skinCheck: boolean; authenticity: boolean };

/** Where `.main-nav` becomes the mobile menu (globals.css): no hover panels at or below it. */
const MOBILE_QUERY = "(max-width: 760px)";
const OPEN_DELAY = 120;
const CLOSE_DELAY = 220;

/** Brand swatches for tiles without an image, which show a big serif initial instead. */
const PLUM: Swatch = { bg: "#41152f", fg: "#f1b7c4" };
const POWDER: Swatch = { bg: "#f1b7c4", fg: "#41152f" };
const LACQUER: Swatch = { bg: "#e53255", fg: "#ffffff" };
const STORY: Swatch = { bg: "#d6aa94", fg: "#171214" };
const NOIR: Swatch = { bg: "#171214", fg: "#f1b7c4" };
const SWATCHES = [PLUM, POWDER, LACQUER, STORY, NOIR];

// ---------------------------------------------------------------------------------------------
// Menu items
// ---------------------------------------------------------------------------------------------

const DISCOVER_LINK: NavLink = { label: "Discover", route: "/our-story" };
const REWARDS_LINK: NavLink = { label: "Rewards", route: "/rewards" };
/** Top-level links the Discover panel already carries. They fold into Discover when it is added. */
const DISCOVER_FOLDS = new Set(["/our-story", "/journal", "/stores", "/gift-cards"]);

const pathOf = (route: string) => route.split(/[?#]/)[0].replace(/(.)\/+$/, "$1");
const isDiscover = (link: NavLink) => pathOf(link.route) === "/discover" || link.label.trim().toLowerCase() === "discover";
const panelFor = (link: NavLink): PanelId | null => (pathOf(link.route) === "/shop" ? "shop" : isDiscover(link) ? "discover" : null);

/**
 * Adds "Discover", the Discover panel's trigger (it links to /our-story for touch and keyboard users), unless the
 * configured menu already has a Discover item, which then carries the panel. Top-level links the panel already
 * holds (Our story, Journal, Stores, Gift cards) fold into it: Discover takes the first one's place.
 */
export function withDiscoverNav(links: NavLink[]): NavLink[] {
  if (links.some(isDiscover)) return links;
  const index = links.findIndex((link) => DISCOVER_FOLDS.has(pathOf(link.route)));
  if (index < 0) return [...links, DISCOVER_LINK];
  return links.flatMap((link, i) => (i === index ? [DISCOVER_LINK] : DISCOVER_FOLDS.has(pathOf(link.route)) ? [] : [link]));
}

/** "Rewards" (the loyalty programme) ends the menu unless the configured menu already links to /rewards. */
export function withRewardsNav(links: NavLink[]): NavLink[] {
  return links.some((link) => pathOf(link.route) === REWARDS_LINK.route) ? links : [...links, REWARDS_LINK];
}

// ---------------------------------------------------------------------------------------------
// Shop sub-links: derived from the live catalog so every one of them returns products
// ---------------------------------------------------------------------------------------------

type Group = "lips" | "face" | "eyes" | "skin" | "bags" | "jewellery";

/**
 * The product words shoppers search for, by kind of category. A term becomes a sub-link of a category when one
 * of the category's products matches its first query that finds any; the link is that search within the
 * category. Labels are English and go through label() (fr/ar labels in lib/i18n); the query stays English, like
 * the catalog.
 */
const TERMS: { label: string; q: string[]; group: Group }[] = [
  { label: "Lipstick", q: ["lipstick"], group: "lips" },
  { label: "Lip gloss", q: ["lip gloss", "gloss"], group: "lips" },
  { label: "Lip oil", q: ["lip oil"], group: "lips" },
  { label: "Lip liner", q: ["lip liner", "lip pencil"], group: "lips" },
  { label: "Lip balm", q: ["lip balm", "balm"], group: "lips" },
  { label: "Lip mask", q: ["lip mask"], group: "lips" },
  { label: "Lip stain", q: ["lip stain"], group: "lips" },
  { label: "Lip tint", q: ["lip tint"], group: "lips" },
  { label: "Foundation", q: ["foundation"], group: "face" },
  { label: "Skin tint", q: ["skin tint"], group: "face" },
  { label: "Concealer", q: ["concealer"], group: "face" },
  { label: "Powder", q: ["powder"], group: "face" },
  { label: "Blush", q: ["blush"], group: "face" },
  { label: "Bronzer", q: ["bronzer"], group: "face" },
  { label: "Contour", q: ["contour", "sculpt"], group: "face" },
  { label: "Highlighter", q: ["highlighter", "highlight"], group: "face" },
  { label: "Primer", q: ["primer"], group: "face" },
  { label: "Setting spray", q: ["setting spray"], group: "face" },
  { label: "Mascara", q: ["mascara"], group: "eyes" },
  { label: "Eyeliner", q: ["eyeliner", "liner"], group: "eyes" },
  { label: "Eyeshadow", q: ["eyeshadow"], group: "eyes" },
  { label: "Eye palette", q: ["eye palette", "palette"], group: "eyes" },
  { label: "Brows", q: ["brow"], group: "eyes" },
  { label: "Eye pencil", q: ["eye pencil"], group: "eyes" },
  { label: "False lashes", q: ["false lashes"], group: "eyes" },
  { label: "Cleanser", q: ["cleanser"], group: "skin" },
  { label: "Toner", q: ["toner"], group: "skin" },
  { label: "Essence", q: ["essence"], group: "skin" },
  { label: "Serum", q: ["serum"], group: "skin" },
  { label: "Moisturiser", q: ["moisturiser", "moisturizer", "cream"], group: "skin" },
  { label: "SPF", q: ["spf", "sunscreen"], group: "skin" },
  { label: "Face mask", q: ["face mask", "mask"], group: "skin" },
  { label: "Face oil", q: ["face oil"], group: "skin" },
  { label: "Eye cream", q: ["eye cream"], group: "skin" },
  { label: "Tote bags", q: ["tote"], group: "bags" },
  { label: "Shoulder bags", q: ["shoulder"], group: "bags" },
  { label: "Crossbody bags", q: ["crossbody", "cross body"], group: "bags" },
  { label: "Clutches", q: ["clutch"], group: "bags" },
  { label: "Handbags", q: ["handbag", "hand bag"], group: "bags" },
  { label: "Backpacks", q: ["backpack"], group: "bags" },
  { label: "Wallets", q: ["wallet", "purse"], group: "bags" },
  { label: "Necklaces", q: ["necklace", "pendant", "choker"], group: "jewellery" },
  { label: "Earrings", q: ["earring", "studs", "hoops"], group: "jewellery" },
  { label: "Rings", q: ["ring"], group: "jewellery" },
  { label: "Bracelets", q: ["bracelet"], group: "jewellery" },
  { label: "Bangles", q: ["bangle"], group: "jewellery" },
  { label: "Anklets", q: ["anklet"], group: "jewellery" },
  { label: "Sets", q: ["jewellery set", "set"], group: "jewellery" },
  { label: "Hair jewellery", q: ["tikka", "headpiece", "hair"], group: "jewellery" },
];
/** Which terms suit a category, from its slug and name. A category none of these fit tries every term. */
const GROUP_HINTS: [RegExp, Group][] = [
  [/lip/, "lips"],
  [/face|complexion|cheek/, "face"],
  [/eye|brow|lash/, "eyes"],
  [/skin|care/, "skin"],
  [/bag|purse|tote/, "bags"],
  [/jewel|accessor/, "jewellery"],
];
const MAX_SUB_LINKS = 8;
const MIN_SUB_LINKS = 4;

/** Same tokens as the API's search (lowercase letters and digits). */
const words = (text: string | null | undefined) => (text ?? "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
/** Same rule as the API's slugify, which is how it matches a `category` filter to a product's category. */
const slugify = (text: string) => words(text).join("-");
/** The fields the API's search weighs most: name, type, category, tags, finish and brand. */
const searchWords = (product: Product) => [product.name, product.product_type, product.category, ...(product.tags ?? []), product.finish, product.brand?.name].flatMap(words);
/** The API matches every word of a query against the start of a product's words (and more), so this never promises a result it cannot find. */
const matches = (productWords: string[], query: string) => words(query).every((token) => productWords.some((word) => word.startsWith(token)));

function subLinks(category: Category, catalog: Product[], label: (text: string) => string): NavLink[] {
  const slug = slugify(category.name);
  const items = catalog.filter((product) => slugify(product.category) === slug);
  if (!items.length) return [];
  const indexed = items.map(searchWords);
  const hint = `${category.slug} ${category.name}`.toLowerCase();
  const groups = GROUP_HINTS.filter(([pattern]) => pattern.test(hint)).map(([, group]) => group);
  const links: NavLink[] = [];
  for (const term of TERMS) {
    if (links.length >= MAX_SUB_LINKS) break;
    if (groups.length && !groups.includes(term.group)) continue;
    const query = term.q.find((candidate) => indexed.some((productWords) => matches(productWords, candidate)));
    const route = query && `/search?q=${encodeURIComponent(query)}&category=${encodeURIComponent(category.name)}`;
    if (route && !links.some((link) => link.route === route)) links.push({ label: label(term.label), route });
  }
  // A category the vocabulary barely knows: top up with its own products, bestsellers first.
  if (links.length < MIN_SUB_LINKS) {
    const picks = [...items].sort((a, b) => Number(b.is_bestseller) - Number(a.is_bestseller)).slice(0, MIN_SUB_LINKS - links.length);
    links.push(...picks.map((product) => ({ label: product.name, route: `/product/${product.slug}` })));
  }
  return links;
}

// ---------------------------------------------------------------------------------------------
// Panel content: the merchant's `nav.mega` where given, else the catalog and CMS
// ---------------------------------------------------------------------------------------------

/** The config is merchant-edited JSON: anything malformed falls back to the defaults. */
const record = <T extends object>(value: unknown): T | undefined => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as T) : undefined);
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);
const isLink = (value: unknown): value is MegaLink => Boolean(record<MegaLink>(value) && text((value as MegaLink).label) && text((value as MegaLink).route));
const isPromo = (value: unknown): value is MegaPromo => Boolean(record<MegaPromo>(value) && text((value as MegaPromo).title) && text((value as MegaPromo).route));
const isColumn = (value: unknown): value is MegaColumn => Boolean(record<MegaColumn>(value) && text((value as MegaColumn).title));
const linksOf = (value: unknown): MegaLink[] | undefined => (Array.isArray(value) ? value.filter(isLink) : undefined);

function customPromo(promo: MegaPromo, swatch: Swatch, label: (text: string) => string): Promo {
  return { ...swatch, title: label(promo.title), route: promo.route, image: text(promo.image_url), eyebrow: text(promo.eyebrow), cta: text(promo.cta_label) };
}

type ShopOverride = NonNullable<MegaConfig["shop"]>;
type DiscoverOverride = NonNullable<MegaConfig["discover"]>;

function shopModel(data: MegaData, override: ShopOverride | undefined, showBrands: boolean, t: Translate, label: (text: string) => string): ShopModel {
  const customColumns: unknown = override?.columns;
  const custom = Array.isArray(customColumns) ? customColumns.filter(isColumn) : null;
  const columns: Column[] | null = custom
    ? custom.map((column, index) => ({
        ...SWATCHES[index % SWATCHES.length],
        key: `custom-${index}`,
        title: label(column.title),
        route: text(column.route),
        image: text(column.image_url),
        links: (linksOf(column.links) ?? []).map((link) => ({ label: label(link.label), route: link.route })),
      }))
    : (data.categories?.map((category) => ({
        key: category.slug,
        title: label(category.name),
        route: category.route ?? `/collections/${category.slug}`,
        image: category.image_url,
        bg: category.bg_hex,
        fg: category.text_hex,
        links: data.products ? subLinks(category, data.products, label) : [],
      })) ?? null);
  const featured = linksOf(override?.featured)?.map((link) => ({ label: label(link.label), route: link.route })) ?? [
    { label: t("mega_new_arrivals"), route: "/collections/new" },
    { label: t("mega_bestsellers"), route: "/collections/bestsellers" },
    ...(data.minis ? [{ label: t("mega_minis"), route: "/collections/minis-and-sets" }] : []),
    ...(showBrands ? [{ label: t("nav_brands"), route: "/brands" }] : []),
    { label: t("mega_gift_cards"), route: "/gift-cards" },
    { label: t("mega_try_on"), route: "/try-on" },
    { label: t("nav_passport"), route: "/shade-passport" },
  ];
  // The lead home hero, headline over its image. A merchant's `promo: null` removes it.
  const banner = data.home?.banners.find((item) => item.placement === "home_hero") ?? data.home?.banners[0];
  const promo =
    override?.promo === null
      ? null
      : isPromo(override?.promo)
        ? customPromo(override.promo, PLUM, label)
        : banner
          ? { title: banner.headline, route: banner.cta_route ?? "/collections/new", image: banner.image_url, eyebrow: banner.eyebrow, cta: banner.cta_label ?? t("mega_shop_now"), bg: banner.bg_hex, fg: banner.text_hex }
          : null;
  return { columns, featured, promo };
}

function discoverModel(data: MegaData, override: DiscoverOverride | undefined, { skinCheck, authenticity }: DiscoverFlags, t: Translate, label: (text: string) => string): DiscoverModel {
  const banners = data.home?.banners ?? [];
  /** A campaign banner that already points at this page. */
  const bannerImage = (route: string) => banners.find((banner) => banner.image_url && banner.cta_route && pathOf(banner.cta_route).startsWith(route))?.image_url ?? null;
  const categoryImage = (slug: string) => data.categories?.find((category) => category.slug === slug)?.image_url ?? null;
  const story = data.journal?.find((card) => card.is_feature && card.image_url) ?? data.journal?.find((card) => card.image_url);
  const tiles = linksOf(override?.tiles)?.map((tile, index) => ({ ...SWATCHES[index % SWATCHES.length], label: label(tile.label), route: tile.route, image: text(tile.image_url) })) ?? [
    { ...PLUM, label: label("Our story"), route: "/our-story", image: data.story?.image_url ?? bannerImage("/our-story") },
    { ...NOIR, label: label("Journal"), route: "/journal", image: story?.image_url ?? bannerImage("/journal") },
    // Shade matching is about the complexion: the Face category's image.
    { ...STORY, label: t("nav_passport"), route: "/shade-passport", image: categoryImage("face") },
    // The Skin Check sits beside the Passport while the store has it switched on: the Skin category's image.
    ...(skinCheck ? [{ ...NOIR, label: t("nav_skin_check"), route: "/skin-check", image: categoryImage("skin") }] : []),
    // These four have no picture in the store's content, so they use the site's own photos (public/discover).
    { ...POWDER, label: t("mega_refer"), route: "/rewards#refer", image: "/discover/refer-a-friend.webp" },
    { ...PLUM, label: t("mega_gift_cards"), route: "/gift-cards", image: "/discover/gift-cards.webp" },
    { ...LACQUER, label: label("Stores"), route: "/stores", image: "/discover/stores.webp" },
    // The authenticity check, while the store prints codes on its products.
    ...(authenticity ? [{ ...STORY, label: t("mega_verify"), route: VERIFY_ROUTE, image: "/discover/genuine-check.webp" }] : []),
  ];
  const offer = data.home?.offers[0];
  const offerRoute = offer?.target_route ?? "/collections/new";
  const tryOnImage = categoryImage("lips") ?? banners.find((banner) => banner.image_url)?.image_url ?? null;
  const offerImage = offer?.image_url ?? bannerImage(pathOf(offerRoute)) ?? banners.find((banner) => banner.image_url && banner.image_url !== tryOnImage)?.image_url ?? null;
  const customPromos: unknown = override?.promos;
  const promos = Array.isArray(customPromos)
    ? customPromos.filter(isPromo).map((promo, index) => customPromo(promo, index % 2 ? LACQUER : PLUM, label))
    : [
        { ...PLUM, title: t("mega_try_on"), route: "/try-on", image: tryOnImage },
        { ...LACQUER, title: t("mega_offers"), route: offerRoute, image: offerImage, note: offer?.title ?? null },
      ];
  return { tiles, promos };
}

/** What the panels are built from, fetched once the shopper shows intent. The data cache keeps later opens instant. */
function useMegaData(live: boolean): MegaData {
  const categories = useApi(live ? "categories" : null, () => api.categories());
  const catalog = useApi(live ? "catalog:mega" : null, () => api.products({ limit: 100 }));
  const home = useApi(live ? "home" : null, () => api.home());
  const story = useApi(live ? "page:our-story" : null, () => api.page("our-story"));
  const journal = useApi(live ? "journal:index" : null, () => api.journal(1, 24));
  const minis = useApi(live ? "catalog:minis-and-sets:any" : null, () => api.products({ collection: "minis-and-sets", limit: 1 }));
  return { categories: categories.data, products: catalog.data?.items, home: home.data, story: story.data, journal: journal.data?.items, minis: (minis.data?.total ?? 0) > 0 };
}

// ---------------------------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------------------------

/** The letter a tile without an image shows: the first of its name, past the Arabic article "ال". */
function initial(name: string): string {
  const letters = Array.from(name.trim());
  return (letters[0] === "ا" && letters[1] === "ل" && letters.length > 2 ? letters[2] : letters[0]) ?? "";
}

/** A CMS image, or the name's initial on the tile's swatch. */
/** `width`: the widest the picture is shown at (the phone menu's thumbnails ask for a small copy). */
function Art({ image, name, width }: { image: string | null; name: string; width?: number }) {
  if (image) {
    // A site path outside /media is one of the site's own files (public/), served as is.
    const own = image.startsWith("/") && !image.startsWith("/media/");
    // eslint-disable-next-line @next/next/no-img-element -- CMS media is served by the API host
    return <img src={own ? image : mediaUrl(image, width)} alt="" loading="lazy" />;
  }
  return <span className="mega-art__initial">{initial(name)}</span>;
}

function PromoTile({ promo }: { promo: Promo }) {
  return (
    <Link href={promo.route} className={promo.image ? "mega-promo mega-promo--photo" : "mega-promo"} style={{ background: promo.bg, color: promo.image ? "#ffffff" : promo.fg }}>
      {promo.image && (
        // eslint-disable-next-line @next/next/no-img-element -- CMS media is served by the API host
        <img className="mega-promo__image" src={mediaUrl(promo.image)} alt="" loading="lazy" />
      )}
      {/* Campaign copy stays as entered (English): <bdi> keeps its punctuation in place on right-to-left pages. */}
      <span className="mega-promo__copy">
        {promo.eyebrow && (
          <span className="mega-promo__eyebrow">
            <bdi>{promo.eyebrow}</bdi>
          </span>
        )}
        <span className="mega-promo__title">
          <bdi>{promo.title}</bdi>
        </span>
        {promo.note && (
          <span className="mega-promo__note">
            <bdi>{promo.note}</bdi>
          </span>
        )}
        {promo.cta && (
          <span className="mega-promo__cta">
            <bdi>{promo.cta}</bdi> ↗
          </span>
        )}
      </span>
    </Link>
  );
}

function ShopPanel({ model }: { model: ShopModel }) {
  const { t } = useStore();
  // Five or six categories sit in one row of slimmer columns (the default grid would leave one or two orphaned
  // on a second row); more than that wrap as before.
  const count = model.columns?.length ?? 0;
  const oneRow = count === 5 || count === 6;
  return (
    <div className={oneRow ? "mega-shop mega-shop--row" : "mega-shop"}>
      <div className="mega-shop__columns" style={oneRow ? { ["--mega-cols" as string]: count } : undefined}>
        {model.columns === null ? (
          <p className="mega-loading">{t("loading")}…</p>
        ) : (
          model.columns.map((column) => (
            <div className="mega-col" key={column.key}>
              {/* The image repeats the heading link, so it stays out of the tab order. */}
              {column.route ? (
                <Link href={column.route} className="mega-art" style={{ background: column.bg, color: column.fg }} tabIndex={-1} aria-hidden="true">
                  <Art image={column.image} name={column.title} />
                </Link>
              ) : (
                <span className="mega-art" style={{ background: column.bg, color: column.fg }} aria-hidden="true">
                  <Art image={column.image} name={column.title} />
                </span>
              )}
              <h2 className="mega-col__title">{column.route ? <Link href={column.route}>{column.title}</Link> : column.title}</h2>
              {column.links.length > 0 && (
                <ul className="mega-col__links">
                  {column.links.map((link) => (
                    <li key={`${link.route}|${link.label}`}>
                      <Link href={link.route}>{link.label}</Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))
        )}
      </div>
      {model.featured.length > 0 && (
        <div className="mega-featured">
          <h2 className="mega-heading">{t("mega_featured")}</h2>
          <ul>
            {model.featured.map((link) => (
              <li key={`${link.route}|${link.label}`}>
                <Link href={link.route}>{link.label}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {model.promo && <PromoTile promo={model.promo} />}
    </div>
  );
}

function DiscoverPanel({ model }: { model: DiscoverModel }) {
  return (
    <div className="mega-discover">
      <ul className={model.tiles.length === 7 || model.tiles.length === 8 ? "mega-tiles mega-tiles--four" : "mega-tiles"}>
        {model.tiles.map((tile) => (
          <li key={`${tile.route}|${tile.label}`}>
            <Link href={tile.route} className="mega-tile">
              <span className="mega-art" style={{ background: tile.bg, color: tile.fg }}>
                <Art image={tile.image} name={tile.label} />
              </span>
              <span className="mega-tile__label">{tile.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      {model.promos.length > 0 && (
        <div className="mega-promos">
          {model.promos.map((promo) => (
            <PromoTile key={`${promo.route}|${promo.title}`} promo={promo} />
          ))}
        </div>
      )}
    </div>
  );
}

/** The Shop panel as an expandable section of the mobile menu: the same links, each category with a small picture. */
function ShopList({ model, onNavigate }: { model: ShopModel; onNavigate: () => void }) {
  const { t } = useStore();
  return (
    <>
      {model.columns === null && <p className="mega-list__note">{t("loading")}…</p>}
      {model.columns?.map((column) => (
        <div className="mega-list__group" key={column.key}>
          {column.route ? (
            <Link className="mega-list__head" href={column.route} onClick={onNavigate}>
              <ListThumb image={column.image} name={column.title} swatch={column} />
              {column.title}
            </Link>
          ) : (
            <p className="mega-list__head">
              <ListThumb image={column.image} name={column.title} swatch={column} />
              {column.title}
            </p>
          )}
          {column.links.length > 0 && (
            <ul>
              {column.links.map((link) => (
                <li key={`${link.route}|${link.label}`}>
                  <Link href={link.route} onClick={onNavigate}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      {model.featured.length > 0 && (
        <div className="mega-list__group">
          <p className="mega-list__eyebrow">{t("mega_featured")}</p>
          <ul>
            {model.featured.map((link) => (
              <li key={`${link.route}|${link.label}`}>
                <Link href={link.route} onClick={onNavigate}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** A small square picture (or the brand initial) beside a name in the mobile menu. */
function ListThumb({ image, name, swatch }: { image: string | null; name: string; swatch: Swatch }) {
  return (
    <span className="mega-list__thumb" style={{ background: swatch.bg, color: swatch.fg }} aria-hidden="true">
      <Art image={image} name={name} width={320} />
    </span>
  );
}

/** The Discover panel in the mobile menu: its tiles and promos as a two-column grid of pictures. */
function DiscoverList({ model, onNavigate }: { model: DiscoverModel; onNavigate: () => void }) {
  const links = [
    ...model.tiles.map((tile) => ({ label: tile.label, route: tile.route, image: tile.image, bg: tile.bg, fg: tile.fg })),
    ...model.promos.map((promo) => ({ label: promo.title, route: promo.route, image: promo.image, bg: promo.bg, fg: promo.fg })),
  ];
  return (
    <ul className="mega-list__plain mega-list__tiles">
      {links.map((link) => (
        <li key={`${link.route}|${link.label}`}>
          <Link className="mega-list__tile" href={link.route} onClick={onNavigate}>
            <span className="mega-list__tile-art" style={{ background: link.bg, color: link.fg }} aria-hidden="true">
              <Art image={link.image} name={link.label} width={480} />
            </span>
            <span>{link.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------------------------
// The menu
// ---------------------------------------------------------------------------------------------

function subscribeMobile(notify: () => void) {
  const query = window.matchMedia(MOBILE_QUERY);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}
/** True at mobile-menu widths (false while server rendering). */
function useMobile(): boolean {
  return useSyncExternalStore(subscribeMobile, () => window.matchMedia(MOBILE_QUERY).matches, () => false);
}

/** Visible links and buttons in a container, in tab order. */
function focusable(root: HTMLElement | null | undefined): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")).filter((node) => node.tabIndex >= 0 && node.getClientRects().length > 0);
}
/** The top-level menu item after `trigger`, if any. */
function nextItem(trigger: HTMLElement | null | undefined): HTMLElement | undefined {
  const items = focusable(trigger?.closest("nav"));
  return trigger ? items[items.indexOf(trigger) + 1] : undefined;
}
/** Keyboard focus (Tab, or focus moved after a key press), as opposed to a click. */
function keyboardFocus(element: Element): boolean {
  try {
    return element.matches(":focus-visible");
  } catch {
    return false;
  }
}

/**
 * The header's primary navigation: `links` in order, the Shop and Discover items carrying their panels. `open` is
 * the mobile menu; `suspended` keeps the panels shut while the search panel is open; `showBrands` adds Brands to
 * Featured (the store sells more than one). `children` (the display preferences) end the mobile menu.
 */
export function MegaMenu({
  links,
  open,
  suspended = false,
  showBrands = false,
  onNavigate,
  children,
}: {
  links: NavLink[];
  open: boolean;
  suspended?: boolean;
  showBrands?: boolean;
  onNavigate: () => void;
  children?: ReactNode;
}) {
  const { t, label, config } = useStore();
  const pathname = usePathname();
  const mobile = useMobile();
  const uid = useId();
  const [armed, setArmed] = useState(false);
  // The open panel (desktop) and the open section (mobile menu), each tied to the page it was opened on so
  // that navigating closes it.
  const [panel, setPanel] = useState<{ id: PanelId | null; path: string }>({ id: null, path: "" });
  const [section, setSection] = useState<{ id: PanelId | null; path: string }>({ id: null, path: "" });
  const current = !suspended && !mobile && panel.path === pathname ? panel.id : null;
  const expanded = section.path === pathname ? section.id : null;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const triggers = useRef<Partial<Record<PanelId, HTMLAnchorElement | null>>>({});
  const panels = useRef<Partial<Record<PanelId, HTMLDivElement | null>>>({});
  // Focus moved back to a trigger by Escape must not reopen the panel it just closed.
  const quiet = useRef(false);
  // ArrowDown on a closed trigger: focus the panel's first link once it shows.
  const focusFirst = useRef<PanelId | null>(null);

  const data = useMegaData(armed || open);
  const mega = record<MegaConfig>(config?.nav.mega);
  const shop = shopModel(data, record<ShopOverride>(mega?.shop), showBrands, t, label);
  const discover = discoverModel(
    data,
    record<DiscoverOverride>(mega?.discover),
    { skinCheck: Boolean(config) && config?.flags.skin_check_enabled !== false, authenticity: Boolean(config) && config?.flags.authenticity_enabled !== false },
    t,
    label,
  );

  // The first /shop item carries the Shop panel and the first Discover item the Discover panel. Of the other
  // items, the last two give way on narrower desktops (they are reachable from the panels).
  const owners = new Map<PanelId, number>();
  for (let index = 0; index < links.length; index += 1) {
    const id = panelFor(links[index]);
    if (id && !owners.has(id)) owners.set(id, index);
  }
  const panelAt = (index: number): PanelId | null => (owners.get("shop") === index ? "shop" : owners.get("discover") === index ? "discover" : null);
  const plain = links.map((_, index) => index).filter((index) => panelAt(index) === null);
  const wide = new Set(plain.slice(-2));

  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const show = (id: PanelId | null) => {
    stop();
    setPanel({ id, path: pathname });
  };
  const showLater = (id: PanelId | null, delay: number) => {
    stop();
    timer.current = setTimeout(() => show(id), delay);
  };
  const navigate = () => {
    show(null);
    onNavigate();
  };

  useEffect(() => {
    const pending = timer;
    return () => {
      if (pending.current) clearTimeout(pending.current);
    };
  }, []);

  useEffect(() => {
    if (!current || focusFirst.current !== current) return;
    focusFirst.current = null;
    focusable(panels.current[current])[0]?.focus();
  }, [current]);

  // Escape also closes a panel opened by hover while focus is elsewhere on the page.
  useEffect(() => {
    if (!current) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (timer.current) clearTimeout(timer.current);
      setPanel((state) => ({ ...state, id: null }));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current]);

  const hover = (event: PointerEvent, id: PanelId) => {
    if (event.pointerType === "touch" || mobile || suspended) return;
    setArmed(true);
    // Moving from one open panel's trigger to another switches at once.
    showLater(id, current ? 0 : OPEN_DELAY);
  };
  const leave = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    if (current || timer.current) showLater(null, CLOSE_DELAY);
  };
  const focusTrigger = (event: FocusEvent<HTMLAnchorElement>, id: PanelId) => {
    setArmed(true);
    if (quiet.current) {
      quiet.current = false;
      return;
    }
    if (!mobile && !suspended && keyboardFocus(event.currentTarget)) show(id);
  };
  const blurItem = (event: FocusEvent, id: PanelId) => {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || current !== id) return;
    if (triggers.current[id]?.contains(next) || panels.current[id]?.contains(next)) return;
    show(null);
  };
  const triggerKey = (event: KeyboardEvent<HTMLAnchorElement>, id: PanelId) => {
    if (mobile || suspended || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setArmed(true);
      if (current === id) {
        focusable(panels.current[id])[0]?.focus();
      } else {
        focusFirst.current = id;
        show(id);
      }
    } else if (event.key === "Enter" && current !== id) {
      // Enter on a closed trigger opens its panel; on an open one it follows the link.
      event.preventDefault();
      setArmed(true);
      show(id);
    } else if (event.key === "Escape" && current === id) {
      event.preventDefault();
      show(null);
    }
  };
  const panelKey = (event: KeyboardEvent<HTMLDivElement>, id: PanelId) => {
    const trigger = triggers.current[id];
    const items = focusable(event.currentTarget);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const move = (target: HTMLElement | null | undefined) => {
      if (!target) return;
      event.preventDefault();
      target.focus();
    };
    if (event.key === "Escape") {
      event.preventDefault();
      quiet.current = true;
      trigger?.focus();
      show(null);
    } else if (event.key === "ArrowDown") move(items[Math.min(index + 1, items.length - 1)]);
    else if (event.key === "ArrowUp") move(index > 0 ? items[index - 1] : trigger);
    else if (event.key === "Home") move(items[0]);
    else if (event.key === "End") move(items[items.length - 1]);
    else if (event.key === "Tab" && event.shiftKey && index === 0) move(trigger);
    // Tab past the last link carries on along the menu instead of dropping into the page.
    else if (event.key === "Tab" && !event.shiftKey && index === items.length - 1) move(nextItem(trigger));
  };
  const clickPanel = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest("a")) navigate();
  };
  const toggleSection = (id: PanelId) => {
    setArmed(true);
    setSection({ id: expanded === id ? null : id, path: pathname });
  };
  const panelId = (id: PanelId) => `${uid}-${id}`;
  const listId = (id: PanelId) => `${uid}-${id}-list`;

  return (
    <>
      <nav className={open ? "main-nav main-nav--open" : "main-nav"} aria-label={t("main_nav_label")} onPointerEnter={() => setArmed(true)} onFocus={() => setArmed(true)}>
        {links.map((link, index) => {
          const id = panelAt(index);
          const name = label(link.label);
          if (!id) {
            return (
              <Link key={`${link.route}|${link.label}`} href={link.route} className={wide.has(index) ? "main-nav__link main-nav__link--wide" : "main-nav__link"} onClick={navigate}>
                {name}
              </Link>
            );
          }
          return (
            <div key={`${link.route}|${link.label}`} className="mega-item">
              <Link
                ref={(node) => {
                  triggers.current[id] = node;
                }}
                href={link.route}
                className="main-nav__link mega-trigger"
                aria-expanded={mobile ? expanded === id : current === id}
                aria-controls={mobile ? listId(id) : panelId(id)}
                onPointerEnter={(event) => hover(event, id)}
                onPointerLeave={leave}
                onFocus={(event) => focusTrigger(event, id)}
                onBlur={(event) => blurItem(event, id)}
                onKeyDown={(event) => triggerKey(event, id)}
                onClick={(event) => {
                  // On a phone the name opens its section (with "See all" at the top) instead of leaving the menu.
                  if (!mobile) return navigate();
                  event.preventDefault();
                  toggleSection(id);
                }}
              >
                {name}
              </Link>
              <button type="button" className="mega-toggle" aria-expanded={expanded === id} aria-controls={listId(id)} onClick={() => toggleSection(id)}>
                <span className="sr-only">{t("mega_more", { name })}</span>
              </button>
              <div id={listId(id)} className="mega-list" hidden={expanded !== id}>
                <Link className="mega-list__all" href={link.route} onClick={navigate}>
                  {t("mega_see_all", { name })} <span aria-hidden="true">↗</span>
                </Link>
                {id === "shop" ? <ShopList model={shop} onNavigate={navigate} /> : <DiscoverList model={discover} onNavigate={navigate} />}
              </div>
            </div>
          );
        })}
        {children}
      </nav>
      {(["shop", "discover"] as const)
        .filter((id) => owners.has(id))
        .map((id) => (
          <div
            key={id}
            id={panelId(id)}
            ref={(node) => {
              panels.current[id] = node;
            }}
            className={`mega-panel mega-panel--${id}`}
            hidden={current !== id}
            onPointerEnter={(event) => event.pointerType !== "touch" && stop()}
            onPointerLeave={(event) => event.pointerType !== "touch" && showLater(null, CLOSE_DELAY)}
            onKeyDown={(event) => panelKey(event, id)}
            onBlur={(event) => blurItem(event, id)}
            onClick={clickPanel}
          >
            {id === "shop" ? <ShopPanel model={shop} /> : <DiscoverPanel model={discover} />}
          </div>
        ))}
      {current && <div className="header-backdrop header-backdrop--menu" aria-hidden="true" onClick={() => show(null)} />}
    </>
  );
}
