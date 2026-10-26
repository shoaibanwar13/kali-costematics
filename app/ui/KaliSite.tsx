"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { track } from "../lib/analytics";
import { api, type NavLink } from "../lib/api";
import { useEmbedded } from "../lib/embed";
import { applyTheme } from "../lib/prefs";
import { labelledOption, optionLine } from "../lib/wear";
import { useApi, useStore } from "../lib/store";
import { useAuthenticityEnabled, VERIFY_ROUTE } from "./authenticity";
import { BrandsIndex, BrandStore } from "./brands";
import { GiftCardsPage, LineArt, lineDetail, lineHref, VipPage } from "./gifting";
import { AccountIcon, BagIcon, HeartIcon, HomeIcon, SearchIcon, ShopIcon } from "./icons";
import { InboxBell } from "./inbox";
import { Advisor } from "./advisor";
import { CartPage, Checkout, Confirmation, ProductPage, SearchPage, Shop, Wishlist } from "./commerce";
import { CodeBox, GiftCardPage } from "./promo";
import { MegaMenu, withDiscoverNav, withRewardsNav } from "./mega-menu";
import { SearchPanel } from "./search";
import {
  ArticlePage,
  BrandPage,
  Contact,
  FAQ,
  Home,
  Ingredients,
  Journal,
  Lookbook,
  NotFound,
  PolicyPage,
  ShadeFinder,
  Stores,
  StyleGuide,
  Sustainability,
} from "./content";
import { CreditPrompt } from "./minis";
import { ShadePassport } from "./passport";
import { CurrencySelect, LanguageSelect, PrefsPanel } from "./prefs";
import { BrandMark, ChargedNote, FormMessage, Loading, shadeName, useHydrated } from "./shared";
import { WhatsAppFooterLink } from "./whatsapp";
import { ConsentBanner } from "./consent";

// The Skin Check (its page, the reading maths and its styles) loads only when someone opens /skin-check.
const SkinCheckPage = dynamic(() => import("./skin-check"), { loading: () => <Loading /> });
// Likewise the account area, rewards and the try-on page: most visitors never open them, so their code
// stays out of the first download.
const AccountPage = dynamic(() => import("./account").then((module) => module.AccountPage), { loading: () => <Loading /> });
const RewardsPage = dynamic(() => import("./rewards").then((module) => module.RewardsPage), { loading: () => <Loading /> });
const TryOnPage = dynamic(() => import("./tryon-page").then((module) => module.TryOnPage), { loading: () => <Loading /> });

const PASSPORT_LINK: NavLink = { label: "Shade Passport", route: "/shade-passport" };

// Structural navigation used until /app/config answers (or if it cannot), so the site stays navigable.
const DEFAULT_NAV: NavLink[] = [
  { label: "Shop", route: "/shop" },
  { label: "New", route: "/collections/new" },
  { label: "Bestsellers", route: "/collections/bestsellers" },
  PASSPORT_LINK,
  { label: "Our story", route: "/our-story" },
  { label: "Journal", route: "/journal" },
];
const DEFAULT_FOOTER = [
  { title: "Shop", links: [{ label: "All products", route: "/shop" }, { label: "Face", route: "/collections/face" }, { label: "Lips", route: "/collections/lips" }, { label: "Eyes", route: "/collections/eyes" }, { label: "Skin", route: "/collections/skin" }] },
  { title: "Discover", links: [PASSPORT_LINK, { label: "Our story", route: "/our-story" }, { label: "Ingredients", route: "/ingredients" }, { label: "Responsibility", route: "/sustainability" }, { label: "Journal", route: "/journal" }, { label: "Stockists", route: "/stores" }] },
  { title: "Help", links: [{ label: "Contact", route: "/contact" }, { label: "FAQs", route: "/faq" }, { label: "Shipping", route: "/shipping" }, { label: "Returns", route: "/returns" }, { label: "Track order", route: "/account/orders" }, { label: "Gift card balance", route: "/gift-card" }] },
  { title: "Legal", links: [{ label: "Privacy", route: "/privacy" }, { label: "Terms", route: "/terms" }, { label: "Accessibility", route: "/accessibility" }] },
];

/**
 * The Shade Passport supersedes the Phase 1 shade finder in navigation. Config-driven menus that still
 * point at /shade-finder are relabelled (the quiz page itself keeps working and links onward).
 */
function withPassportNav(links: NavLink[]): NavLink[] {
  if (links.some((link) => link.route === PASSPORT_LINK.route)) return links;
  const index = links.findIndex((link) => link.route === "/shade-finder");
  return index >= 0 ? links.map((link, i) => (i === index ? PASSPORT_LINK : link)) : links;
}
const BRANDS_LINK: NavLink = { label: "Brands", route: "/brands" };

/**
 * Once the store sells more than one brand, "Brands" joins the menu (after the shop links) and the footer's
 * Shop column, unless the merchant's configured menus already link to /brands. `useBrandsLink` says when.
 */
function useBrandsLink() {
  const brands = useApi("brands", () => api.brands());
  return (brands.data?.length ?? 0) > 1;
}
function withBrandsNav(links: NavLink[], show: boolean): NavLink[] {
  if (!show || links.some((link) => link.route === BRANDS_LINK.route)) return links;
  const after = links.map((link) => link.route).findLastIndex((route) => route === "/shop" || route.startsWith("/collections/"));
  return [...links.slice(0, after + 1), BRANDS_LINK, ...links.slice(after + 1)];
}
function withBrandsFooter(groups: { title: string; links: NavLink[] }[], show: boolean) {
  if (!show || groups.some((group) => group.links.some((link) => link.route === BRANDS_LINK.route))) return groups;
  const shop = groups.find((group) => group.title.toLowerCase() === "shop") ?? groups[0];
  return groups.map((group) => (group === shop ? { ...group, links: [...group.links, BRANDS_LINK] } : group));
}

function withPassportFooter(groups: { title: string; links: NavLink[] }[]) {
  if (groups.some((group) => group.links.some((link) => link.route === PASSPORT_LINK.route))) return groups;
  const target = groups.find((group) => group.title.toLowerCase() === "discover") ?? groups.find((group) => group.title.toLowerCase() !== "legal");
  return groups.map((group) => (group === target ? { ...group, links: [PASSPORT_LINK, ...group.links.filter((link) => link.route !== "/shade-finder")] } : group));
}

/** "Check a product is genuine" joins the footer's Help column while the store has authenticity codes switched on. */
const VERIFY_LINK: NavLink = { label: "Check a product is genuine", route: VERIFY_ROUTE };
const isHelp = (group: { title: string }) => group.title.toLowerCase() === "help";
function withVerifyFooter(groups: { title: string; links: NavLink[] }[], show: boolean) {
  if (!show || groups.some((group) => group.links.some((link) => link.route === VERIFY_LINK.route))) return groups;
  const target = groups.find(isHelp) ?? groups.findLast((group) => group.title.toLowerCase() !== "legal");
  return groups.map((group) => (group === target ? { ...group, links: [...group.links, VERIFY_LINK] } : group));
}

const SEARCH_PANEL_ID = "site-search";
/** The bottom bar's Search button opens the header's search panel. */
const OPEN_SEARCH_EVENT = "kali:open-search";
/** Where the header turns into the phone layout (as in globals.css and ui/mega-menu). */
const PHONE = "(max-width: 760px)";

function Header() {
  const { cartCount, setDrawerOpen, config, announcements, announcementsLoaded, user, t } = useStore();
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  const header = useRef<HTMLElement>(null);
  // The header stays at the top; once the page has moved it slims down and casts a shadow.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  // The phone menu opens under the header, wherever the header is at that moment; the page underneath stays
  // still while it is open, and Escape closes it.
  useEffect(() => {
    if (!menu || !window.matchMedia(PHONE).matches) return;
    const node = header.current;
    node?.style.setProperty("--menu-top", `${Math.max(0, Math.round(node.getBoundingClientRect().bottom))}px`);
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = before;
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);
  // The search panel belongs to the page it was opened on, so navigating anywhere closes it.
  const [searchAt, setSearchAt] = useState<string | null>(null);
  const search = searchAt === pathname;
  const searchButton = useRef<HTMLButtonElement>(null);
  const brandsLink = useBrandsLink();
  const nav = withRewardsNav(withDiscoverNav(withBrandsNav(withPassportNav(config?.nav.primary ?? DEFAULT_NAV), brandsLink)));
  const [primary, secondary] = announcements;
  const closeSearch = (restoreFocus: boolean) => {
    setSearchAt(null);
    if (restoreFocus) searchButton.current?.focus();
  };
  useEffect(() => {
    const open = () => {
      setMenu(false);
      setSearchAt(pathname);
    };
    window.addEventListener(OPEN_SEARCH_EVENT, open);
    return () => window.removeEventListener(OPEN_SEARCH_EVENT, open);
  }, [pathname]);
  const toggleSearch = () => {
    if (search) {
      closeSearch(false);
    } else {
      setMenu(false);
      setSearchAt(pathname);
    }
  };
  return (
    <>
      {/* The bar's place is held while its text is on the way, so the page does not jump down when it arrives. */}
      {!announcementsLoaded && <div className="announcement announcement--pending" aria-hidden="true" />}
      {primary && (
        <div className="announcement" style={{ background: primary.bg_hex, color: primary.text_hex }}>
          {primary.route ? <Link href={primary.route}>{primary.text}</Link> : <span>{primary.text}</span>}
          {secondary && <span className="announcement__alt">{secondary.route ? <Link href={secondary.route}>{secondary.text}</Link> : secondary.text}</span>}
        </div>
      )}
      <header ref={header} className={["site-header", scrolled && "site-header--scrolled", menu && "site-header--menu-open"].filter(Boolean).join(" ")}>
        <button
          className="menu-toggle icon-btn"
          onClick={() => {
            setMenu(!menu);
            setSearchAt(null);
          }}
          aria-label={menu ? t("nav_close") : t("nav_toggle_label")}
          aria-expanded={menu}
        >
          <span className={menu ? "burger burger--open" : "burger"} aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        </button>
        <Link href="/" className="wordmark with-mark" aria-label={t("home_label")}>
          <BrandMark />
          <b className="wordmark-text">
            {config?.strings.wordmark ?? "KALI"}
            <span>{config?.strings.wordmark_sub ?? "COSMETICS"}</span>
          </b>
        </Link>
        <MegaMenu links={nav} open={menu} suspended={search} showBrands={brandsLink} onNavigate={() => setMenu(false)}>
          <PrefsPanel className="prefs-panel--menu" />
        </MegaMenu>
        {/* Phones only (CSS): dims the page under the open menu; a tap on it closes the menu. */}
        <div className={menu ? "menu-backdrop menu-backdrop--open" : "menu-backdrop"} aria-hidden="true" onClick={() => setMenu(false)} />
        <div className="header-actions">
          <span className="header-prefs">
            <CurrencySelect compact />
            <LanguageSelect compact />
          </span>
          {/* Icons, not words: shoppers scan for a magnifier and a bag, and icons keep their width in every language. */}
          <button
            ref={searchButton}
            type="button"
            className="icon-btn"
            onClick={toggleSearch}
            aria-label={t("header_search")}
            title={t("header_search")}
            aria-haspopup="dialog"
            aria-expanded={search}
            aria-controls={search ? SEARCH_PANEL_ID : undefined}
          >
            <SearchIcon />
          </button>
          <Link
            href={user ? "/account" : "/account/login"}
            className="icon-btn icon-btn--account"
            aria-label={user ? `${t("header_account")}: ${user.name.split(" ")[0]}` : t("header_account")}
            title={user ? user.name.split(" ")[0] : t("header_account")}
          >
            <AccountIcon />
          </Link>
          <InboxBell />
          <button type="button" className="icon-btn" onClick={() => setDrawerOpen(true)} aria-label={t("header_bag_label", { count: cartCount })} title={t("header_bag")}>
            <BagIcon />
            {cartCount > 0 && (
              <span className="icon-badge" aria-hidden="true">
                {cartCount > 99 ? "99+" : cartCount}
              </span>
            )}
          </button>
        </div>
        {search && <SearchPanel id={SEARCH_PANEL_ID} toggle={searchButton} onClose={closeSearch} />}
      </header>
    </>
  );
}

/** Phones only (CSS): the five places shoppers go most, within reach of a thumb. */
function BottomNav({ route }: { route: string }) {
  const { cartCount, setDrawerOpen, wishlistIds, t } = useStore();
  const shop = route === "/shop" || route.startsWith("/collections/");
  const badge = (count: number) =>
    count > 0 && (
      <span className="icon-badge" aria-hidden="true">
        {count > 99 ? "99+" : count}
      </span>
    );
  return (
    <nav className="bottom-nav" aria-label={t("bottom_nav_label")}>
      <Link href="/" className="bottom-nav__item" aria-current={route === "/" ? "page" : undefined}>
        <HomeIcon />
        <span>{t("bottom_home")}</span>
      </Link>
      <Link href="/shop" className="bottom-nav__item" aria-current={shop ? "page" : undefined}>
        <ShopIcon />
        <span>{t("bottom_shop")}</span>
      </Link>
      <button type="button" className="bottom-nav__item" onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH_EVENT))} aria-haspopup="dialog">
        <SearchIcon />
        <span>{t("header_search")}</span>
      </button>
      <Link href="/wishlist" className="bottom-nav__item" aria-current={route === "/wishlist" ? "page" : undefined} aria-label={t("bottom_saved_label", { count: wishlistIds.size })}>
        <HeartIcon />
        {badge(wishlistIds.size)}
        <span>{t("bottom_saved")}</span>
      </Link>
      <button type="button" className="bottom-nav__item" onClick={() => setDrawerOpen(true)} aria-label={t("header_bag_label", { count: cartCount })}>
        <BagIcon />
        {badge(cartCount)}
        <span>{t("header_bag")}</span>
      </button>
    </nav>
  );
}

function NewsletterForm() {
  const { config, t } = useStore();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (config && config.flags.newsletter_enabled === false) return null;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await api.newsletter(email.trim());
      track("newsletter_signup", { source: "footer" });
      setStatus({ tone: "success", message: result.message });
      setEmail("");
    } catch (err) {
      setStatus({ tone: "error", message: err instanceof Error ? err.message : t("newsletter_error") });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="footer-callout">
      <p>{t("newsletter_title")}</p>
      <form onSubmit={submit}>
        <label className="sr-only" htmlFor="footer-email">
          {t("newsletter_email")}
        </label>
        <input id="footer-email" type="email" placeholder={t("newsletter_email")} value={email} onChange={(e) => setEmail(e.target.value)} required />
        <button aria-label={t("newsletter_join_label")} disabled={busy}>
          {busy ? "…" : `${t("newsletter_join")} ↗`}
        </button>
      </form>
      <FormMessage message={status?.message ?? null} tone={status?.tone ?? "success"} />
    </div>
  );
}

function Footer() {
  const { config, t, label } = useStore();
  const groups = withVerifyFooter(withBrandsFooter(withPassportFooter(config?.nav.footer ?? DEFAULT_FOOTER), useBrandsLink()), useAuthenticityEnabled());
  const legal = groups.find((group) => group.title.toLowerCase() === "legal");
  const columns = groups.filter((group) => group !== legal);
  // "Chat on WhatsApp" goes under Help (the last column when the merchant's footer has no Help).
  const chatColumn = columns.find(isHelp) ?? columns[columns.length - 1];
  const social = config?.links.social ?? [];
  return (
    <footer className="site-footer">
      <NewsletterForm />
      <div className="footer-grid">
        <div>
          <Link href="/" className="footer-mark">
            <BrandMark size={96} />
            {config?.strings.wordmark ?? "KALI"}
          </Link>
          <p>
            {t("footer_tagline_1")}
            <br />
            {t("footer_tagline_2")}
            <br />
            {t("footer_tagline_3")}
          </p>
        </div>
        {columns.map((group) => (
          <div key={group.title}>
            <h3>{label(group.title)}</h3>
            {group.links.map((link) => (
              <Link key={link.route} href={link.route}>
                {label(link.label)}
              </Link>
            ))}
            {group === chatColumn && <WhatsAppFooterLink />}
          </div>
        ))}
      </div>
      <PrefsPanel className="prefs-panel--footer" />
      <div className="footer-base">
        <span>{(config?.links.copyright ?? "© 2026 Kali Cosmetics").replace("(c)", "©")}</span>
        <div>
          {legal?.links.map((link) => (
            <Link key={link.route} href={link.route}>
              {label(link.label)}
            </Link>
          ))}
          {config?.flags.show_style_guide !== false && <Link href="/style-guide">{t("footer_ui_kit")}</Link>}
        </div>
        <span>
          {social.length
            ? social.map((link, index) => (
                <span key={link.label}>
                  <a href={link.url} target="_blank" rel="noreferrer">
                    {link.label}
                  </a>
                  {index < social.length - 1 ? " · " : ""}
                </span>
              ))
            : "Instagram · TikTok · Pinterest"}
        </span>
      </div>
    </footer>
  );
}

function CartDrawer() {
  const { drawerOpen, setDrawerOpen, cart, cartCount, updateQuantity, removeLine, cartBusy, money, t, config } = useStore();
  const close = () => setDrawerOpen(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setDrawerOpen(false);
    window.addEventListener("keydown", onKey);
    // The page behind stays still while the bag is open, and focus moves into the bag (and back after).
    const root = document.documentElement;
    const before = root.style.overflow;
    const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    root.style.overflow = "hidden";
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      root.style.overflow = before;
      returnTo?.focus({ preventScroll: true });
    };
  }, [drawerOpen, setDrawerOpen]);
  // No made-up threshold while the store's settings load (it would be in the wrong currency).
  const threshold = config?.commerce.free_shipping_threshold ?? 0;
  const subtotal = cart?.subtotal ?? 0;
  const progress = Math.min(100, threshold > 0 ? (subtotal / threshold) * 100 : 100);
  const remaining = cart?.free_shipping_remaining ?? threshold;
  return (
    <>
      <button className={drawerOpen ? "drawer-scrim drawer-scrim--open" : "drawer-scrim"} onClick={close} aria-label={t("drawer_close_label")} tabIndex={drawerOpen ? 0 : -1} />
      <aside className={drawerOpen ? "cart-drawer cart-drawer--open" : "cart-drawer"} aria-hidden={!drawerOpen} aria-label={t("drawer_label")} inert={!drawerOpen}>
        <div className="drawer-head">
          <h2>
            {t("cart_title", "Your bag")} <span>{cartCount}</span>
          </h2>
          <button ref={closeButton} onClick={close}>{t("close")} ×</button>
        </div>
        {!cart || cart.items.length === 0 ? (
          <div className="drawer-empty">
            <p>{t("cart_empty_title", "Your bag is empty")}</p>
            <Link className="button button--dark" href="/shop" onClick={close}>
              {t("cart_empty_cta", "Start shopping")} <span>↗</span>
            </Link>
          </div>
        ) : (
          <>
            {threshold > 0 && (
              <div className="drawer-progress">
                <span style={{ width: `${progress}%` }} />
                <p>
                  {remaining <= 0
                    ? t("cart_free_shipping_unlocked", "You unlocked complimentary shipping.")
                    : t("cart_free_shipping_remaining", "{amount} away from complimentary shipping.", { amount: money(remaining) })}
                </p>
              </div>
            )}
            <div className="drawer-items" aria-busy={cartBusy}>
              {cart.items.map((line) => (
                <div className="drawer-item" key={line.id}>
                  <LineArt line={line} />
                  <div>
                    <h3>
                      <Link href={lineHref(line)} onClick={close}>
                        {line.kind === "gift_card" ? t("gift_line_title", { amount: money(line.unit_price ?? 0) }) : line.product.name}
                      </Link>
                    </h3>
                    {line.kind && line.kind !== "product"
                      ? <p>{lineDetail(line, t)}</p>
                      : labelledOption(line.product, line.shade)
                        ? <p>{optionLine(line.product, line.shade, t)}</p>
                        : shadeName(line.product, line.shade) && <p>{t("shade_line", { shade: shadeName(line.product, line.shade) })}</p>}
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
            </div>
            <div className="drawer-total">
              {/* Only while the drawer is open, so a closed drawer asks for nothing. */}
              {drawerOpen && <CreditPrompt />}
              <details className="drawer-codes" open={Boolean(cart.discount_code || cart.gift_card_code || cart.notices?.length) || undefined}>
                <summary>
                  {t("code_label", "Promo code or gift card")} <span aria-hidden="true">+</span>
                </summary>
                <CodeBox showApplied />
              </details>
              <div>
                <span>{t("summary_subtotal")}</span>
                <b>{money(cart.subtotal)}</b>
              </div>
              {(cart.discount ?? 0) > 0 && (
                <div className="drawer-total__line">
                  <span>{t("summary_discount")}</span>
                  <b>−{money(cart.discount ?? 0)}</b>
                </div>
              )}
              {(cart.points_discount ?? 0) > 0 && (
                <div className="drawer-total__line">
                  <span>
                    {t("summary_points")} <small>{t("summary_points_detail", { points: cart.points_redeemed ?? 0 })}</small>
                  </span>
                  <b>−{money(cart.points_discount ?? 0)}</b>
                </div>
              )}
              {(cart.gift_card ?? 0) > 0 && (
                <div className="drawer-total__line">
                  <span>{t("summary_gift_card")}</span>
                  <b>−{money(cart.gift_card ?? 0)}</b>
                </div>
              )}
              <p>{t("drawer_note")}</p>
              <ChargedNote amount={cart.amount_due ?? cart.total} className="charged-note" />
              <Link className="button button--dark" href="/checkout" onClick={close}>
                {t("checkout_cta", "Checkout securely")} <span>↗</span>
              </Link>
              <Link className="text-link" href="/cart" onClick={close}>
                {t("view_full_bag", "View full bag")}
              </Link>
            </div>
          </>
        )}
      </aside>
    </>
  );
}

function Toast() {
  const { notice, noticeAction, setNotice, t } = useStore();
  if (!notice) return null;
  return (
    <div className="toast" role="status" aria-live="polite">
      <span>
        {notice}
        {noticeAction && (
          <>
            {" "}
            <Link className="toast__action" href={noticeAction.href} onClick={() => setNotice(null)}>
              {noticeAction.label} ↗
            </Link>
          </>
        )}
      </span>
      <button onClick={() => setNotice(null)} aria-label={t("toast_dismiss")}>
        ×
      </button>
    </div>
  );
}

const STANDALONE = ["/checkout", "/order-confirmation", "/account/login", "/account/register", "/account/forgot-password", "/account/reset-password", "/account/delete", "/shade-finder"];

/** Routes the mobile app opens in its WebView with `?embed=app` (see lib/embed). */
const embeddable = (route: string) => route === "/shade-passport" || route === "/skin-check" || route === "/try-on" || route.startsWith("/try-on/");

function Page({ route, embed }: { route: string; embed: boolean }) {
  const notFound = <NotFound />;
  if (route === "/") return <Home />;
  if (route === "/shop" || route.startsWith("/collections/")) return <Shop route={route} />;
  if (route.startsWith("/product/")) return <ProductPage key={route} route={route} notFound={notFound} />;
  if (route === "/brands") return <BrandsIndex />;
  if (route === "/gift-cards") return <GiftCardsPage />;
  if (route === "/vip") return <VipPage />;
  if (route === "/rewards") return <RewardsPage />;
  if (/^\/brands\/[^/]+$/.test(route)) return <BrandStore key={route} slug={route.slice("/brands/".length)} notFound={notFound} />;
  if (route === "/search") return <SearchPage />;
  if (route === "/cart") return <CartPage />;
  if (route === "/checkout") return <Checkout />;
  if (route === "/order-confirmation") return <Confirmation />;
  if (route === "/wishlist") return <Wishlist />;
  if (route === "/account" || route.startsWith("/account/")) return <AccountPage route={route} />;
  if (route === "/about" || route === "/our-story") return <BrandPage slug={route === "/about" ? "about" : "our-story"} notFound={notFound} />;
  if (route === "/ingredients") return <Ingredients notFound={notFound} />;
  if (route === "/sustainability") return <Sustainability notFound={notFound} />;
  if (route === "/contact") return <Contact notFound={notFound} />;
  if (route === "/faq") return <FAQ notFound={notFound} />;
  if (route === "/journal") return <Journal notFound={notFound} />;
  if (route.startsWith("/journal/")) return <ArticlePage route={route} notFound={notFound} />;
  if (route === "/lookbook") return <Lookbook notFound={notFound} />;
  if (route === "/shade-finder") return <ShadeFinder />;
  if (route === "/shade-passport") return <ShadePassport embed={embed} />;
  if (route === "/skin-check") return <SkinCheckPage embed={embed} />;
  if (route === "/try-on") return <TryOnPage key={route} slug={null} embed={embed} />;
  if (/^\/try-on\/[^/]+$/.test(route)) return <TryOnPage key={route} slug={route.slice("/try-on/".length)} embed={embed} />;
  if (route === "/stores") return <Stores notFound={notFound} />;
  if (route === "/style-guide") return <StyleGuide />;
  if (route === "/gift-card") return <GiftCardPage />;
  // Any other single-segment route is looked up as a CMS page (shipping, returns, privacy, terms,
  // accessibility, and anything an admin publishes later). Unknown slugs render the 404.
  if (/^\/[a-z0-9-]+$/.test(route)) return <PolicyPage slug={route.slice(1)} notFound={notFound} />;
  return notFound;
}

/**
 * Applies the shopper's theme and language to <html> once device preferences are known (the pre-paint
 * script already did so for the first paint; this keeps <html> in sync when they change).
 */
function DocumentPrefs() {
  const { theme, locale, dir } = useStore();
  const hydrated = useHydrated();
  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.removeAttribute("data-admin");
    applyTheme(theme);
  }, [hydrated, theme]);
  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.setAttribute("lang", locale);
    document.documentElement.setAttribute("dir", dir);
  }, [hydrated, locale, dir]);
  return null;
}

/** `embed` comes from the server (`?embed=app`) so the first paint is already chrome-free; the hook covers client-only cases. */
export default function KaliSite({ route, embed: embedParam = false }: { route: string; embed?: boolean }) {
  const normalizedRoute = route.length > 1 ? route.replace(/\/$/, "") : route;
  useEffect(() => {
    track("page_view", { title: document.title });
  }, [normalizedRoute]);
  const embedQuery = useEmbedded();
  const embed = (embedParam || embedQuery) && embeddable(normalizedRoute);
  // The try-on page is full-screen even outside the app; embedded pages drop every piece of site chrome.
  const standalone = embed || STANDALONE.includes(normalizedRoute) || normalizedRoute === "/try-on" || normalizedRoute.startsWith("/try-on/");
  return (
    <div className={embed ? "site-shell site-shell--embed" : "site-shell"}>
      <DocumentPrefs />
      {!standalone && <Header />}
      {/* At least a screen tall, so while a page loads the footer waits below the fold instead of jumping away. */}
      <div className={standalone ? "site-page site-page--bare" : "site-page"}>
        <Suspense fallback={<Loading />}>
          <Page route={normalizedRoute} embed={embed} />
        </Suspense>
      </div>
      {!standalone && <Footer />}
      {!standalone && <BottomNav route={normalizedRoute} />}
      {!standalone && <Advisor route={normalizedRoute} />}
      {!embed && <CartDrawer />}
      {!embed && <ConsentBanner />}
      <Toast />
    </div>
  );
}
