/**
 * Ad pixels: Meta (Facebook and Instagram) and TikTok (backend/app/marketing.py).
 *
 * The store's pixel ids arrive in `/app/config` (`marketing`); nothing loads until they are set in
 * Admin > Settings > Ad pixels. Each platform's own script is then loaded once and told about the shopping
 * steps that ad delivery learns from: page views, product views, add to bag, checkout started, purchase,
 * search, sign-up, wishlist and newsletter sign-up.
 *
 * - Ids match the catalogue feed (/api/v1/feeds/catalog.xml): a SKU for one shade or size ("product"), the
 *   product's id for the whole product ("product_group").
 * - A purchase carries the order number as its event id. The server reports the same purchase with the same
 *   id, so a platform counts the sale once even when it hears it twice, and still hears it when a browser
 *   blocks the script.
 * - Email, phone and account id are hashed (SHA-256) here before a platform's script sees them.
 * - Nothing loads with Do Not Track or Global Privacy Control on, in the admin, or inside the mobile app's
 *   embedded pages; and when the store asks first (`require_consent`), not until the shopper agrees.
 */
import type { Order } from "./api";

export type PixelName = "PageView" | "ViewContent" | "AddToCart" | "InitiateCheckout" | "Purchase" | "Search" | "CompleteRegistration" | "AddToWishlist" | "Lead";
export type PixelItem = { id: string; quantity?: number; price?: number; name?: string };
export type PixelData = { items?: PixelItem[]; /** True when the ids are product ids, not SKUs. */ group?: boolean; value?: number; query?: string; eventId?: string };
/** What checkout passes to the server so its copy of the purchase is matched to the same shopper and ad click. */
export type PixelContext = { fbp?: string; fbc?: string; ttp?: string; ttclid?: string; url: string };
type Settings = { meta: string | null; tiktok: string | null; requireConsent: boolean; currency: string };
type Identity = { id?: number | string | null; email?: string | null; phone?: string | null };
type Matching = { email?: string; phone?: string; phonePlus?: string; external?: string };
export type ConsentChoice = "granted" | "denied";

const CONSENT_KEY = "kali.adConsent";
const FBC_KEY = "kali.fbc";
const TTCLID_KEY = "kali.ttclid";
const META_ID = /^\d{8,20}$/;
const TIKTOK_ID = /^[A-Z0-9]{10,40}$/;
const META_SRC = "https://connect.facebook.net/en_US/fbevents.js";
const TIKTOK_SRC = "https://analytics.tiktok.com/i18n/pixel/events.js";
const TIKTOK_METHODS = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie", "holdConsent", "revokeConsent", "grantConsent"];
/** TikTok's names for the same steps. */
const TIKTOK_NAME: Record<Exclude<PixelName, "PageView">, string> = {
  ViewContent: "ViewContent", AddToCart: "AddToCart", InitiateCheckout: "InitiateCheckout", Purchase: "CompletePayment",
  Search: "Search", CompleteRegistration: "CompleteRegistration", AddToWishlist: "AddToWishlist", Lead: "Subscribe",
};

type Fbq = { (...args: unknown[]): void; callMethod?: (...args: unknown[]) => void; queue: unknown[]; push: Fbq; loaded: boolean; version: string; disablePushState?: boolean };
type TtqTarget = unknown[] & Record<string, unknown>;
type PixelWindow = { fbq?: Fbq; _fbq?: Fbq; ttq?: TtqTarget; TiktokAnalyticsObject?: string };

let settings: Settings | null = null;
let loaded = false;
let matching: Matching = {};
let identity: Identity = {};
/** Steps taken before the store's settings arrived (the first page view always is). */
const waiting: [PixelName, PixelData][] = [];
const listeners = new Set<() => void>();

const pixelWindow = () => window as unknown as PixelWindow;

function privacySignal(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.doNotTrack === "1" || nav.globalPrivacyControl === true;
}

/** The admin, the staff tools and the pages the mobile app embeds are not the shop: no ad pixel there. */
function excludedPage(): boolean {
  const path = window.location.pathname;
  if (path === "/admin" || path.startsWith("/admin/") || path === "/staff" || path.startsWith("/staff/")) return true;
  return new URLSearchParams(window.location.search).get("embed") === "app";
}

function read(storage: "localStorage" | "sessionStorage", key: string): string | null {
  try {
    return window[storage].getItem(key);
  } catch {
    return null;
  }
}

function write(storage: "localStorage" | "sessionStorage", key: string, value: string) {
  try {
    window[storage].setItem(key, value);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
}

function cookie(name: string): string | undefined {
  const found = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : undefined;
}

let sessionChoice: ConsentChoice | null = null;
function choice(): ConsentChoice | null {
  const saved = read("localStorage", CONSENT_KEY);
  return saved === "granted" || saved === "denied" ? saved : sessionChoice;
}

function configured(): boolean {
  return Boolean(settings && (settings.meta || settings.tiktok));
}

function allowed(): boolean {
  if (typeof window === "undefined" || !settings || !configured() || privacySignal() || excludedPage()) return false;
  return !settings.requireConsent || choice() === "granted";
}

/** True while the shopper should be asked: the store asks first, has a pixel, and there is no answer yet. */
export function consentNeeded(): boolean {
  if (typeof window === "undefined" || !settings || !configured() || !settings.requireConsent) return false;
  return !privacySignal() && !excludedPage() && choice() === null;
}

export function subscribeConsent(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The shopper's answer to the banner. Agreeing starts the pixels on this page; declining keeps them off. */
export function setConsent(next: ConsentChoice) {
  sessionChoice = next;
  write("localStorage", CONSENT_KEY, next);
  if (next === "granted") start();
  listeners.forEach((listener) => listener());
}

async function sha256(text: string): Promise<string | undefined> {
  // Only offered on https (and localhost). Without it nothing is sent rather than something readable.
  if (!text || typeof crypto === "undefined" || !crypto.subtle) return undefined;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function loadMeta(id: string) {
  const w = pixelWindow();
  if (!w.fbq) {
    const fbq = function (...args: unknown[]) {
      if (fbq.callMethod) fbq.callMethod(...args);
      else fbq.queue.push(args);
    } as Fbq;
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.queue = [];
    // Page views are reported by the site's own router (one per page), not guessed from the address bar.
    fbq.disablePushState = true;
    w.fbq = fbq;
    if (!w._fbq) w._fbq = fbq;
    const script = document.createElement("script");
    script.async = true;
    script.src = META_SRC;
    document.head.appendChild(script);
  }
  w.fbq("init", id, metaMatching());
}

function loadTikTok(id: string) {
  const w = pixelWindow();
  if (w.ttq) return;
  w.TiktokAnalyticsObject = "ttq";
  const ttq = [] as unknown as TtqTarget;
  w.ttq = ttq;
  const defer = (target: TtqTarget, method: string) => {
    target[method] = (...args: unknown[]) => {
      target.push([method, ...args]);
    };
  };
  TIKTOK_METHODS.forEach((method) => defer(ttq, method));
  const instances: Record<string, TtqTarget> = {};
  ttq.methods = TIKTOK_METHODS;
  ttq.setAndDefer = defer;
  ttq._i = instances;
  ttq.instance = (key: string) => {
    const target = instances[key] ?? ([] as unknown as TtqTarget);
    TIKTOK_METHODS.forEach((method) => defer(target, method));
    return target;
  };
  const instance = [] as unknown as TtqTarget;
  instance._u = TIKTOK_SRC;
  instances[id] = instance;
  ttq._t = { [id]: Date.now() };
  ttq._o = { [id]: {} };
  const script = document.createElement("script");
  script.async = true;
  script.src = `${TIKTOK_SRC}?sdkid=${encodeURIComponent(id)}&lib=ttq`;
  document.head.appendChild(script);
}

function metaMatching(): Record<string, string> {
  const data: Record<string, string> = {};
  if (matching.email) data.em = matching.email;
  if (matching.phone) data.ph = matching.phone;
  if (matching.external) data.external_id = matching.external;
  return data;
}

function ttq(method: string, ...args: unknown[]) {
  const target = pixelWindow().ttq;
  const call = target?.[method];
  if (typeof call === "function") (call as (...values: unknown[]) => void).apply(target, args);
}

/** Tells the running pixels who the shopper is. Meta takes it with `init`, which loading has just done itself. */
function applyMatching(metaToo = true) {
  if (!loaded || !settings) return;
  if (metaToo && settings.meta && Object.keys(metaMatching()).length) pixelWindow().fbq?.("init", settings.meta, metaMatching());
  if (settings.tiktok) {
    const data: Record<string, string> = {};
    if (matching.email) data.email = matching.email;
    if (matching.phonePlus) data.phone_number = matching.phonePlus;
    if (matching.external) data.external_id = matching.external;
    if (Object.keys(data).length) ttq("identify", data);
  }
}

/** Remembers the ad click that brought the shopper here, for the server's copy of a purchase. */
function keepClickIds() {
  const params = new URLSearchParams(window.location.search);
  const fbclid = params.get("fbclid");
  if (fbclid) write("sessionStorage", FBC_KEY, `fb.1.${Date.now()}.${fbclid}`.slice(0, 300));
  const ttclid = params.get("ttclid");
  if (ttclid) write("sessionStorage", TTCLID_KEY, ttclid.slice(0, 300));
}

function start() {
  if (loaded || !allowed() || !settings) return;
  loaded = true;
  keepClickIds();
  if (settings.meta) loadMeta(settings.meta);
  if (settings.tiktok) loadTikTok(settings.tiktok);
  applyMatching(false);
  // The page the shopper is on counts, whether the settings or their agreement arrived after it opened.
  const held = waiting.splice(0);
  if (!held.some(([name]) => name === "PageView")) send("PageView", {});
  held.forEach(([name, data]) => send(name, data));
}

const money = (value: number) => Math.round(value * 100) / 100;

function send(name: PixelName, data: PixelData) {
  if (!settings) return;
  const w = pixelWindow();
  const items = data.items ?? [];
  const type = data.group ? "product_group" : "product";
  const priced = data.value !== undefined && Number.isFinite(data.value) ? { value: money(data.value), currency: settings.currency } : {};
  if (settings.meta && w.fbq) {
    if (name === "PageView") w.fbq("track", "PageView");
    else {
      const body: Record<string, unknown> = { ...priced };
      if (items.length) {
        body.content_ids = items.map((item) => item.id);
        body.content_type = type;
        body.contents = items.map((item) => ({ id: item.id, quantity: item.quantity ?? 1, ...(item.price !== undefined ? { item_price: money(item.price) } : {}) }));
        if (items.length === 1 && items[0].name) body.content_name = items[0].name;
        if (name === "InitiateCheckout" || name === "Purchase") body.num_items = items.reduce((sum, item) => sum + (item.quantity ?? 1), 0);
      }
      if (data.query) body.search_string = data.query;
      if (data.eventId) w.fbq("track", name, body, { eventID: data.eventId });
      else w.fbq("track", name, body);
    }
  }
  if (settings.tiktok && w.ttq) {
    if (name === "PageView") ttq("page");
    else {
      const body: Record<string, unknown> = { ...priced };
      if (items.length) {
        body.contents = items.map((item) => ({
          content_id: item.id, content_type: type, quantity: item.quantity ?? 1,
          ...(item.name ? { content_name: item.name } : {}), ...(item.price !== undefined ? { price: money(item.price) } : {}),
        }));
      }
      if (data.query) body.search_string = data.query;
      if (data.eventId) ttq("track", TIKTOK_NAME[name], body, { event_id: data.eventId });
      else ttq("track", TIKTOK_NAME[name], body);
    }
  }
}

/** Reports one shopping step to every connected pixel. Safe to call anywhere: it does nothing when none is running. */
export function pixelEvent(name: PixelName, data: PixelData = {}) {
  if (typeof window === "undefined") return;
  try {
    if (!settings) {
      // The store's settings are still on their way: keep the step (the opening page view always lands here).
      if (waiting.length < 30) waiting.push([name, data]);
      return;
    }
    if (!loaded) {
      // Asked but not answered yet: remember only that this page was seen, to report if the shopper agrees.
      if (consentNeeded() && name === "PageView" && !waiting.length) waiting.push([name, data]);
      return;
    }
    send(name, data);
  } catch {
    /* an ad pixel must never break the store */
  }
}

/** The store's pixel settings from `/app/config`. Called whenever the config loads. */
export function configurePixels(marketing: { meta_pixel_id?: string | null; tiktok_pixel_id?: string | null; require_consent?: boolean } | null | undefined, currency: string) {
  if (typeof window === "undefined") return;
  const meta = typeof marketing?.meta_pixel_id === "string" && META_ID.test(marketing.meta_pixel_id) ? marketing.meta_pixel_id : null;
  const tiktok = typeof marketing?.tiktok_pixel_id === "string" && TIKTOK_ID.test(marketing.tiktok_pixel_id) ? marketing.tiktok_pixel_id : null;
  settings = { meta, tiktok, requireConsent: Boolean(marketing?.require_consent), currency: /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : "USD" };
  try {
    if (allowed()) start();
    else if (!consentNeeded()) waiting.length = 0;
    else if (waiting.length > 1) waiting.splice(1);
  } catch {
    /* an ad pixel must never break the store */
  }
  listeners.forEach((listener) => listener());
}

/**
 * Who the shopper is, so a platform can match what they do here to the person who saw the ad: the signed-in
 * account, and at checkout the email and phone on the order. Hashed before any pixel sees it. Pass null on sign-out.
 */
export async function identifyPixels(who: Identity | null): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    identity = who ? { ...identity, ...who } : {};
    const email = (identity.email ?? "").trim().toLowerCase();
    const digits = (identity.phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
    const id = identity.id === null || identity.id === undefined ? "" : String(identity.id);
    const [emailHash, phoneHash, phonePlusHash, externalHash] = await Promise.all([sha256(email), sha256(digits), sha256(digits ? `+${digits}` : ""), sha256(id)]);
    matching = { email: emailHash, phone: phoneHash, phonePlus: phonePlusHash, external: externalHash };
    applyMatching();
  } catch {
    /* an ad pixel must never break the store */
  }
}

/** For checkout: the pixels' own ids for this shopper, or null when no pixel is running here (then the server reports nothing either). */
export function pixelContext(): PixelContext | null {
  if (typeof window === "undefined" || !loaded) return null;
  try {
    const context: PixelContext = { url: `${window.location.origin}${window.location.pathname}`.slice(0, 500) };
    const fbp = cookie("_fbp");
    const fbc = cookie("_fbc") ?? read("sessionStorage", FBC_KEY) ?? undefined;
    const ttp = cookie("_ttp");
    const ttclid = cookie("ttclid") ?? read("sessionStorage", TTCLID_KEY) ?? undefined;
    if (fbp) context.fbp = fbp.slice(0, 200);
    if (fbc) context.fbc = fbc.slice(0, 300);
    if (ttp) context.ttp = ttp.slice(0, 200);
    if (ttclid) context.ttclid = ttclid.slice(0, 300);
    return context;
  } catch {
    return null;
  }
}

/** A placed order: tells the pixels who bought (hashed), then reports the purchase under the order's number. */
export async function pixelPurchase(order: Order): Promise<void> {
  if (typeof window === "undefined" || !loaded) return;
  await identifyPixels({ email: order.email, phone: order.phone ?? null });
  const items = order.items
    .filter((item) => (item.kind ?? "product") === "product")
    .map((item) => ({ id: item.sku || String(item.product_id), quantity: item.quantity, price: item.unit_price, name: item.product_name }));
  pixelEvent("Purchase", { items, value: order.total, eventId: order.number });
}

const number = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

/**
 * The store's own analytics events (lib/analytics `track`) that are also ad events. Checkout started and
 * purchase are reported where they happen (ui/commerce), with the bag's contents.
 */
export function pixelFromTrack(name: string, props: Record<string, unknown>) {
  switch (name) {
    case "page_view":
      return pixelEvent("PageView");
    case "product_view":
      if (number(props.product_id) === undefined) return;
      return pixelEvent("ViewContent", { items: [{ id: String(props.product_id), price: number(props.value) }], group: true, value: number(props.value) });
    case "add_to_cart": {
      const quantity = number(props.quantity) ?? 1;
      const value = number(props.value);
      const price = value !== undefined && quantity > 0 ? value / quantity : undefined;
      // Gift cards and memberships are not in the catalogue: the value alone is reported.
      if (typeof props.sku === "string" && props.sku) return pixelEvent("AddToCart", { items: [{ id: props.sku, quantity, price }], value });
      if (number(props.product_id) !== undefined) return pixelEvent("AddToCart", { items: [{ id: String(props.product_id), quantity, price }], group: true, value });
      return pixelEvent("AddToCart", { value });
    }
    case "search":
      return typeof props.query === "string" && props.query ? pixelEvent("Search", { query: props.query }) : undefined;
    case "sign_up":
      return pixelEvent("CompleteRegistration");
    case "wishlist_add":
      return number(props.product_id) === undefined ? undefined : pixelEvent("AddToWishlist", { items: [{ id: String(props.product_id) }], group: true });
    case "newsletter_signup":
      return pixelEvent("Lead");
    default:
      return undefined;
  }
}
