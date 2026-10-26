"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { configureAnalytics, track } from "./analytics";
import { configurePixels, identifyPixels } from "./pixels";
import { api, ApiError, setSession, type Announcement, type AppConfig, type BeautyProfileIn, type Cart, type CurrencyOption, type GiftCardLineIn, type LocaleOption, type Match, type Passport, type Product, type User } from "./api";
import { DICTIONARIES, INTL_LOCALE, LABELS } from "./i18n";
import { isEmbeddedPage } from "./embed";
import { colourIn, emptyPassport, hasColour, hasContent, normalizePassport, readLocalPassport, toProfileIn, withColour, writeLocalPassport } from "./passport";
import { CURRENCY_KEY, isLocale, LOCALE_KEY, RTL_LOCALES, THEME_KEY, useCurrencyPref, useLocalePref, useThemePref, writePref, type Locale, type ThemePref } from "./prefs";

const TOKEN_KEY = "kali.token";
const GUEST_CART_KEY = "kali.cartKey";
const AVOID_PAUSED_KEY = "kali.avoidPaused";

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* private mode: the session simply won't survive a reload */
  }
}

/** Guests' saved products, kept on this device until they sign in (then moved onto the account). */
const GUEST_WISHLIST_KEY = "kali.guestWishlist";
export type SavedOnDevice = { id: number; slug: string };
export function readGuestWishlist(): SavedOnDevice[] {
  try {
    const parsed: unknown = JSON.parse(readStorage(GUEST_WISHLIST_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is SavedOnDevice => typeof item?.id === "number" && typeof item?.slug === "string") : [];
  } catch {
    return [];
  }
}
const guestWishlistIds = () => new Set(readGuestWishlist().map((item) => item.id));

function newGuestKey(): string {
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `guest-${random}`;
}

function guestKey(): string {
  let key = readStorage(GUEST_CART_KEY);
  if (!key || key.length < 8) {
    key = newGuestKey();
    writeStorage(GUEST_CART_KEY, key);
  }
  return key;
}

function readSession(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeSession(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

/**
 * What a Passport save changes. Colour fields (a selfie hex, or depth + undertone) replace the stored
 * colour when present; preference fields replace only themselves. Anything omitted is kept.
 */
export type Vars = Record<string, string | number>;
/** t(key), t(key, vars), t(key, fallback) or t(key, fallback, vars). */
export type Translate = (key: string, fallbackOrVars?: string | Vars, vars?: Vars) => string;

const USD: CurrencyOption = { code: "USD", symbol: "$", rate: 1, locale: "en-US" };
const DEFAULT_LOCALES: LocaleOption[] = [
  { code: "en", label: "English", dir: "ltr" },
  { code: "fr", label: "Français", dir: "ltr" },
  { code: "ar", label: "العربية", dir: "rtl" },
];

export type NoticeAction = { label: string; href: string };
/** `duration` in milliseconds (default 4.5 s). */
export type NoticeOptions = { duration?: number; action?: NoticeAction };

export type PassportPatch =Partial<Pick<Passport, "skin_hex" | "depth" | "undertone" | "source" | "confidence" | "skin_type" | "concerns" | "avoid" | "finish">>;

type StoreValue = {
  ready: boolean;
  config: AppConfig | null;
  configFailed: boolean;
  retryConfig: () => void;
  announcements: Announcement[];
  /** False until the bar's announcements have been asked for, so the header can hold their place meanwhile. */
  announcementsLoaded: boolean;
  user: User | null;
  cart: Cart | null;
  cartCount: number;
  cartBusy: boolean;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  notice: string | null;
  /** An optional link shown in the toast next to the message (e.g. the welcome toast's Passport nudge). */
  noticeAction: NoticeAction | null;
  setNotice: (message: string | null, options?: NoticeOptions) => void;
  wishlistIds: Set<number>;
  /** The shopper's Shade Passport: the account's when signed in, else the one kept on this device. */
  passport: Passport | null;
  /** Shade matches for the Passport, loaded once per session and cached here. */
  matches: Match[];
  passportLoaded: boolean;
  matchFor: (productId: number) => Match | undefined;
  savePassport: (patch: PassportPatch) => Promise<Passport>;
  deletePassport: () => Promise<void>;
  /** Reads the signed-in shopper's Passport again, after something else changed it on the server (a Skin Check). */
  refreshPassport: () => Promise<void>;
  /** The Passport's avoid list, and whether the shopper paused it for this session. */
  avoidList: string[];
  avoidPaused: boolean;
  setAvoidPaused: (paused: boolean) => void;
  /** The avoid list the catalog should apply right now (empty while paused). */
  activeAvoid: string[];
  /** Resolves to the signed-in account. */
  login: (email: string, password: string) => Promise<User>;
  /** Signs in with a Google ID token (creating the account on first use); resolves the user and any welcome code. */
  loginWithGoogle: (credential: string, referralCode?: string | null) => Promise<{ user: User; welcomeCode: string | null; isNew: boolean }>;
  /** Resolves to the referral welcome code when one was applied to the new bag. */
  register: (name: string, email: string, password: string, referralCode?: string | null) => Promise<string | null>;
  logout: () => void;
  refreshCart: () => Promise<void>;
  addToCart: (product: Product, shade?: string, quantity?: number, options?: { openDrawer?: boolean; variantId?: number | null }) => Promise<boolean>;
  /** A gift card line (each call its own recipient); resolves the API's error message, or null when added. */
  addGiftCard: (line: GiftCardLineIn) => Promise<string | null>;
  /** The VIP membership (signed-in shoppers); resolves the API's error message, or null when added. */
  joinVip: () => Promise<string | null>;
  /** Adopts a Cart the server returned from another endpoint (bag restore). */
  replaceCart: (next: Cart) => void;
  /** Spends loyalty points on the bag (0 removes them). Resolves to an error message, or null. */
  applyPoints: (points: number) => Promise<string | null>;
  updateQuantity: (lineId: number, quantity: number) => Promise<void>;
  removeLine: (lineId: number) => Promise<void>;
  clearCartAfterOrder: () => void;
  toggleWishlist: (product: Product) => Promise<"added" | "removed" | "signin">;
  /** Applies a promo code or gift card. Resolves to an error message, or null on success. */
  applyCode: (code: string) => Promise<string | null>;
  removeCode: (kind: "discount" | "gift_card") => Promise<void>;
  updateUser: (next: User) => void;
  /** Unread notifications in the signed-in shopper's inbox (0 for guests). Polled every minute while visible. */
  inboxUnread: number;
  /** Adopts the unread count a mark-as-read call returned. */
  setInboxUnread: (count: number) => void;
  /** A USD amount in the shopper's display currency. */
  money: (value: number) => string;
  /** A USD amount in USD (what is actually charged). */
  usd: (value: number) => string;
  /** The display currency; anything but the base currency means totals carry the "Charged in USD" note. */
  currency: CurrencyOption;
  baseCurrency: string;
  currencies: CurrencyOption[];
  setCurrency: (code: string) => void;
  locale: Locale;
  locales: LocaleOption[];
  dir: "ltr" | "rtl";
  setLocale: (code: string) => void;
  theme: ThemePref;
  setTheme: (pref: ThemePref) => void;
  t: Translate;
  /** Translates a navigation or footer label from the config when it is one of the known defaults. */
  label: (text: string) => string;
  /** A date in the shopper's language. */
  date: (iso: string | null | undefined, options?: Intl.DateTimeFormatOptions) => string;
};

const StoreContext = createContext<StoreValue | null>(null);

export function KaliProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [configFailed, setConfigFailed] = useState(false);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementsLoaded, setAnnouncementsLoaded] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [cartBusy, setCartBusy] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeAction, setNoticeAction] = useState<NoticeAction | null>(null);
  const [wishlistIds, setWishlistIds] = useState<Set<number>>(new Set());
  const [passport, setPassport] = useState<Passport | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [passportLoaded, setPassportLoaded] = useState(false);
  const [avoidPaused, setAvoidPausedState] = useState(false);
  const [localized, setLocalized] = useState<{ locale: string; strings: Record<string, string> } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const storedLocale = useLocalePref();
  const storedCurrency = useCurrencyPref();
  const theme = useThemePref();

  // Only languages both shipped here and enabled in the config are offered.
  const locales = useMemo(() => {
    const offered = config?.i18n?.locales?.length ? config.i18n.locales : DEFAULT_LOCALES;
    const usable = offered.filter((option) => isLocale(option.code));
    return usable.length ? usable : DEFAULT_LOCALES.slice(0, 1);
  }, [config]);
  const configDefault = config?.i18n?.default_locale;
  const locale: Locale = locales.some((option) => option.code === storedLocale)
    ? storedLocale
    : isLocale(configDefault) && locales.some((option) => option.code === configDefault)
      ? configDefault
      : (locales[0].code as Locale);
  const dir: "ltr" | "rtl" = locales.find((option) => option.code === locale)?.dir ?? (RTL_LOCALES.includes(locale) ? "rtl" : "ltr");

  const baseCurrency = config?.currency?.base ?? "USD";
  const currencies = useMemo(() => (config?.currency?.currencies?.length ? config.currency.currencies : [USD]), [config]);
  const currency = currencies.find((option) => option.code === storedCurrency) ?? currencies.find((option) => option.code === baseCurrency) ?? currencies[0] ?? USD;

  // Merchant overrides for this language: /app/config?locale=xx layers `strings.xx` over the base strings,
  // so the overrides are the keys whose text differs from the base (English) strings.
  useEffect(() => {
    if (locale === "en" || !config) return;
    let cancelled = false;
    api
      .config(locale)
      .then((value) => {
        if (cancelled) return;
        const base = config.strings ?? {};
        const overrides: Record<string, string> = {};
        for (const [key, text] of Object.entries(value.strings ?? {})) if (typeof text === "string" && text !== base[key]) overrides[key] = text;
        setLocalized({ locale, strings: overrides });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [locale, config]);

  const t: Translate = useCallback(
    (key, fallbackOrVars, maybeVars) => {
      const fallback = typeof fallbackOrVars === "string" ? fallbackOrVars : undefined;
      const vars = typeof fallbackOrVars === "object" ? fallbackOrVars : maybeVars;
      const english = DICTIONARIES.en as Record<string, string>;
      let text: string;
      if (locale === "en") {
        text = config?.strings?.[key] ?? english[key] ?? fallback ?? key;
      } else {
        const overrides = localized?.locale === locale ? localized.strings : {};
        const dictionary = DICTIONARIES[locale] as Record<string, string>;
        text = overrides[key] ?? dictionary[key] ?? config?.strings?.[key] ?? english[key] ?? fallback ?? key;
      }
      if (vars) for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value));
      return text;
    },
    [config, locale, localized],
  );
  const label = useCallback((text: string) => (locale === "en" ? text : (LABELS[locale][text] ?? text)), [locale]);
  const date = useCallback(
    (iso: string | null | undefined, options: Intl.DateTimeFormatOptions = { month: "long", day: "numeric", year: "numeric" }) => {
      if (!iso) return "";
      // The API stores UTC and SQLite drops the offset; a bare timestamp means UTC.
      const value = new Date(/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso) || !iso.includes("T") ? iso : `${iso}Z`);
      return Number.isNaN(value.getTime()) ? "" : value.toLocaleDateString(INTL_LOCALE[locale], options);
    },
    [locale],
  );

  const flash = useCallback((message: string | null, options: NoticeOptions = {}) => {
    setNotice(message);
    setNoticeAction(message ? (options.action ?? null) : null);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    if (message) noticeTimer.current = setTimeout(() => {
      setNotice(null);
      setNoticeAction(null);
    }, options.duration ?? 4500);
  }, []);

  const becomeGuest = useCallback(() => {
    writeStorage(TOKEN_KEY, null);
    setSession({ token: null, cartKey: guestKey() });
    setUser(null);
    setWishlistIds(guestWishlistIds());
  }, []);

  const loadWishlist = useCallback(async () => {
    try {
      const items = await api.wishlist();
      setWishlistIds(new Set(items.map((item) => item.id)));
    } catch {
      setWishlistIds(new Set());
    }
  }, []);

  // Every Passport load bumps this, so a slow response for an old session never overwrites a newer one.
  const passportGen = useRef(0);

  /** Guests: the Passport kept on this device, with matches from POST /beauty/match. */
  const loadLocalPassport = useCallback(async () => {
    const gen = ++passportGen.current;
    const local = readLocalPassport();
    setPassport(local);
    setMatches([]);
    // Known now (the avoid list can apply); matches follow.
    setPassportLoaded(true);
    if (hasColour(local)) {
      try {
        const result = await api.beautyMatch(colourIn(local));
        if (gen !== passportGen.current) return;
        const merged = withColour(local, result.profile);
        if (merged.skin_hex !== local.skin_hex) writeLocalPassport(merged);
        setPassport(merged);
        setMatches(result.matches);
      } catch {
        /* the Passport still shows; badges wait for the next visit */
      }
    }
  }, []);

  /** Signed in: the account's Passport. If it has none but this device does, the local one is synced up. */
  const loadAccountPassport = useCallback(async () => {
    const gen = ++passportGen.current;
    try {
      let result = await api.beautyProfile();
      const local = readLocalPassport();
      if (!result.profile && hasContent(local)) result = await api.saveBeautyProfile(toProfileIn(local));
      if (gen !== passportGen.current) return;
      setPassport(normalizePassport(result.profile));
      setMatches(result.matches);
    } catch {
      if (gen !== passportGen.current) return;
      setPassport(null);
      setMatches([]);
    }
    setPassportLoaded(true);
  }, []);

  const fetchConfig = useCallback(() => {
    api
      .config()
      .then((value) => {
        setConfig(value);
        setConfigFailed(false);
      })
      .catch(() => setConfigFailed(true));
  }, []);
  const retryConfig = useCallback(() => {
    setConfigFailed(false);
    fetchConfig();
  }, [fetchConfig]);

  const refreshCart = useCallback(async () => {
    try {
      setCart(await api.cart());
    } catch (error) {
      // A stale user cart key after token expiry answers 401/403: fall back to the guest bag.
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        becomeGuest();
        try {
          setCart(await api.cart());
        } catch {
          setCart(null);
        }
      } else {
        setCart(null);
      }
    }
  }, [becomeGuest]);

  // Hydrate the session once on mount. Layout-level, so it survives client-side navigation.
  useEffect(() => {
    let cancelled = false;
    // Inside the Kali app (?embed=app) the app owns the session, the bag and the Passport. The page
    // stays a guest with no cart and never reads or writes the website's session, bag key or Passport.
    const embedded = isEmbeddedPage();
    (async () => {
      if (embedded) {
        setSession({ token: null, cartKey: null });
        setPassport(null);
        setMatches([]);
        setPassportLoaded(true);
        setReady(true);
        return;
      }
      const token = readStorage(TOKEN_KEY);
      setSession({ token, cartKey: guestKey() });
      let signedIn = false;
      if (token) {
        try {
          const me = await api.me();
          if (cancelled) return;
          setUser(me);
          setSession({ cartKey: `user:${me.id}` });
          loadWishlist();
          signedIn = true;
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) becomeGuest();
          else setSession({ token: null });
        }
      }
      if (cancelled) return;
      setAvoidPausedState(readSession(AVOID_PAUSED_KEY) === "1");
      if (signedIn) loadAccountPassport();
      else {
        loadLocalPassport();
        setWishlistIds(guestWishlistIds());
      }
      await refreshCart();
      if (!cancelled) setReady(true);
    })();
    fetchConfig();
    if (!embedded)
      api
        .announcements("bar")
        .then(setAnnouncements)
        .catch(() => setAnnouncements([]))
        .finally(() => setAnnouncementsLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [becomeGuest, fetchConfig, loadWishlist, refreshCart, loadAccountPassport, loadLocalPassport]);

  const startSession = useCallback(
    async (token: string, signedIn: User) => {
      const guest = guestKey();
      writeStorage(TOKEN_KEY, token);
      setSession({ token });
      setUser(signedIn);
      // Move whatever the guest put in the bag onto the account, then use the account's cart key.
      try {
        const merged = await api.mergeCart(guest);
        setSession({ cartKey: merged.key });
        setCart(merged);
        writeStorage(GUEST_CART_KEY, newGuestKey());
      } catch {
        setSession({ cartKey: `user:${signedIn.id}` });
        await refreshCart();
      }
      // Hearts tapped as a guest move onto the account.
      const savedOnDevice = readGuestWishlist();
      if (savedOnDevice.length) {
        await Promise.allSettled(savedOnDevice.map((item) => api.addWishlist(item.id)));
        writeStorage(GUEST_WISHLIST_KEY, null);
      }
      loadWishlist();
      loadAccountPassport();
    },
    [loadWishlist, refreshCart, loadAccountPassport],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await api.login({ email, password });
      await startSession(result.access_token, result.user);
      track("login");
      return result.user;
    },
    [startSession],
  );

  const loginWithGoogle = useCallback(
    async (credential: string, referralCode?: string | null) => {
      const result = await api.googleLogin({ credential, referral_code: referralCode || undefined });
      await startSession(result.access_token, result.user);
      track(result.is_new ? "sign_up" : "login", { method: "google" });
      return { user: result.user, welcomeCode: result.welcome_code ?? null, isNew: Boolean(result.is_new) };
    },
    [startSession],
  );

  const register = useCallback(
    async (name: string, email: string, password: string, referralCode?: string | null) => {
      const result = await api.register({ name, email, password, referral_code: referralCode || undefined });
      await startSession(result.access_token, result.user);
      track("sign_up", { referred: Boolean(referralCode), welcome_code: Boolean(result.welcome_code) });
      return result.welcome_code ?? null;
    },
    [startSession],
  );

  const logout = useCallback(() => {
    becomeGuest();
    refreshCart();
    loadLocalPassport();
    flash(t("signed_out"));
  }, [becomeGuest, flash, refreshCart, loadLocalPassport, t]);

  const addGiftCard = useCallback(
    async (line: GiftCardLineIn) => {
      setCartBusy(true);
      try {
        setCart(await api.addGiftCard(line));
        setDrawerOpen(true);
        track("add_to_cart", { product_id: null, kind: "gift_card", format: line.format, quantity: line.quantity, value: line.amount * line.quantity });
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : t("add_error");
      } finally {
        setCartBusy(false);
      }
    },
    [t],
  );

  const joinVip = useCallback(async () => {
    setCartBusy(true);
    try {
      const next = await api.addMembership();
      setCart(next);
      setDrawerOpen(true);
      track("add_to_cart", { product_id: null, kind: "membership", value: next.items.find((line) => line.kind === "membership")?.unit_price ?? 0 });
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : t("add_error");
    } finally {
      setCartBusy(false);
    }
  }, [t]);

  const addToCart = useCallback(
    async (product: Product, shade = "Default", quantity = 1, options: { openDrawer?: boolean; variantId?: number | null } = {}) => {
      setCartBusy(true);
      try {
        const next = await api.addToCart({ product_id: product.id, quantity, shade, variant_id: options.variantId ?? undefined });
        setCart(next);
        if (options.openDrawer !== false) setDrawerOpen(true);
        const line = next.items.find((item) => item.product.id === product.id && (shade === "Default" || item.shade === shade));
        track("add_to_cart", { product_id: product.id, sku: line?.sku ?? null, shade: line?.shade ?? shade, quantity, value: product.price * quantity });
        return true;
      } catch (error) {
        flash(error instanceof Error ? error.message : t("add_error"));
        return false;
      } finally {
        setCartBusy(false);
      }
    },
    [flash, t],
  );

  const replaceCart = useCallback((next: Cart) => setCart(next), []);

  const applyPoints = useCallback(
    async (points: number): Promise<string | null> => {
      setCartBusy(true);
      try {
        const next = await (points > 0 ? api.applyPoints(points) : api.removePoints());
        setCart(next);
        track("points_apply", { requested: points, applied: next.points_redeemed ?? 0, value: next.points_discount ?? 0 });
        return null;
      } catch (error) {
        return error instanceof Error && error.message ? error.message : t("points_error");
      } finally {
        setCartBusy(false);
      }
    },
    [t],
  );

  const updateQuantity = useCallback(
    async (lineId: number, quantity: number) => {
      setCartBusy(true);
      try {
        setCart(await api.updateCartItem(lineId, quantity));
      } catch (error) {
        flash(error instanceof Error ? error.message : t("update_error"));
      } finally {
        setCartBusy(false);
      }
    },
    [flash, t],
  );

  const removeLine = useCallback(
    async (lineId: number) => {
      setCartBusy(true);
      try {
        const line = cart?.items.find((item) => item.id === lineId);
        setCart(await api.removeCartItem(lineId));
        if (line) track("remove_from_cart", { product_id: line.product.id, sku: line.sku ?? null, quantity: line.quantity, value: line.line_total });
      } catch (error) {
        flash(error instanceof Error ? error.message : t("update_error"));
      } finally {
        setCartBusy(false);
      }
    },
    [cart, flash, t],
  );

  const applyCode = useCallback(async (code: string): Promise<string | null> => {
    setCartBusy(true);
    const before = cart;
    try {
      const next = await api.applyCode(code);
      setCart(next);
      // The server decides whether the code was a promo code or a gift card; infer it from what changed.
      const kind = next.gift_card_code && next.gift_card_code !== before?.gift_card_code ? "gift_card" : "discount";
      track("apply_code", { kind, ok: true });
      return null;
    } catch (error) {
      track("apply_code", { kind: /^[A-Z0-9]{4}(-?[A-Z0-9]{4}){3}$/i.test(code.trim()) ? "gift_card" : "discount", ok: false });
      // 404 (unknown code) and 422 (not usable) both carry a customer-ready `detail`.
      return error instanceof Error && error.message ? error.message : "Could not apply that code.";
    } finally {
      setCartBusy(false);
    }
  }, [cart]);

  const removeCode = useCallback(
    async (kind: "discount" | "gift_card") => {
      setCartBusy(true);
      try {
        setCart(await (kind === "discount" ? api.removeDiscount() : api.removeGiftCard()));
        track("remove_code", { kind, ok: true });
      } catch (error) {
        track("remove_code", { kind, ok: false });
        flash(error instanceof Error ? error.message : t("update_error"));
      } finally {
        setCartBusy(false);
      }
    },
    [flash, t],
  );

  const updateUser = useCallback((next: User) => setUser(next), []);

  // Inbox badge. Kept per account, so a count never leaks across a sign-out or a change of account.
  const [unreadState, setUnreadState] = useState<{ userId: number; count: number } | null>(null);
  const userId = user?.id ?? null;
  const inboxUnread = userId !== null && unreadState?.userId === userId ? unreadState.count : 0;
  const setInboxUnread = useCallback(
    (count: number) => {
      if (userId !== null) setUnreadState({ userId, count: Math.max(0, count) });
    },
    [userId],
  );
  useEffect(() => {
    if (userId === null || isEmbeddedPage()) return;
    let alive = true;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      api
        .inboxUnread()
        .then((body) => alive && setUnreadState({ userId, count: body.unread }))
        // An older API without the inbox, or a blip: keep the last count.
        .catch(() => undefined);
    };
    load();
    const timer = setInterval(load, 60000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [userId]);

  const clearCartAfterOrder = useCallback(() => {
    setCart((current) =>
      current
        ? { ...current, items: [], subtotal: 0, shipping: 0, estimated_tax: 0, total: 0, discount: 0, gift_card: 0, amount_due: 0, points_redeemed: 0, points_discount: 0, discount_code: null, gift_card_code: null, notices: [] }
        : current,
    );
    refreshCart();
  }, [refreshCart]);

  const toggleWishlist = useCallback(
    async (product: Product): Promise<"added" | "removed" | "signin"> => {
      const saved = wishlistIds.has(product.id);
      if (!user) {
        // Guests: kept on this device, and moved onto the account when they sign in.
        const rest = readGuestWishlist().filter((item) => item.id !== product.id);
        const next = saved ? rest : [{ id: product.id, slug: product.slug }, ...rest];
        writeStorage(GUEST_WISHLIST_KEY, JSON.stringify(next));
        setWishlistIds(new Set(next.map((item) => item.id)));
        track(saved ? "wishlist_remove" : "wishlist_add", { product_id: product.id });
        return saved ? "removed" : "added";
      }
      try {
        if (saved) await api.removeWishlist(product.id);
        else await api.addWishlist(product.id);
        setWishlistIds((current) => {
          const next = new Set(current);
          if (saved) next.delete(product.id);
          else next.add(product.id);
          return next;
        });
        track(saved ? "wishlist_remove" : "wishlist_add", { product_id: product.id });
        return saved ? "removed" : "added";
      } catch (error) {
        flash(error instanceof Error ? error.message : "Could not update your wishlist.");
        return saved ? "added" : "removed";
      }
    },
    [flash, user, wishlistIds],
  );

  const savePassport = useCallback(
    async (patch: PassportPatch): Promise<Passport> => {
      const base = passport ?? emptyPassport();
      const colourChanged = "skin_hex" in patch || "depth" in patch || "undertone" in patch;
      const next: Passport = {
        ...base,
        ...patch,
        // A new colour replaces the old one entirely (a selfie hex, or a depth + undertone).
        ...(colourChanged ? { skin_hex: patch.skin_hex ?? null, depth: patch.depth ?? null, undertone: patch.undertone ?? null, lab: null } : {}),
        updated_at: new Date().toISOString(),
      };
      const gen = ++passportGen.current;
      let saved: Passport = next;
      let found: Match[] = matches;
      if (user) {
        const body: BeautyProfileIn = toProfileIn(next, colourChanged);
        const result = await api.saveBeautyProfile(body);
        saved = normalizePassport(result.profile) ?? next;
        found = result.matches;
      } else {
        if (hasColour(next) && (colourChanged || !base.lab)) {
          const result = await api.beautyMatch(colourIn(next));
          saved = withColour(next, result.profile);
          found = result.matches;
        } else if (!hasColour(next)) {
          found = [];
        }
        writeLocalPassport(saved);
      }
      if (gen === passportGen.current) {
        setPassport(saved);
        setMatches(found);
        setPassportLoaded(true);
      }
      track("passport_saved", { source: saved.source, signed_in: Boolean(user), has_colour: hasColour(saved), avoid_count: saved.avoid.length });
      return saved;
    },
    [passport, matches, user],
  );

  const deletePassport = useCallback(async () => {
    passportGen.current += 1;
    if (user) await api.deleteBeautyProfile();
    // The device copy goes too, or the next sign-in would sync it straight back up.
    writeLocalPassport(null);
    setPassport(null);
    setMatches([]);
  }, [user]);

  const refreshPassport = useCallback(async () => {
    if (user) await loadAccountPassport();
  }, [user, loadAccountPassport]);

  const setAvoidPaused = useCallback((paused: boolean) => {
    setAvoidPausedState(paused);
    writeSession(AVOID_PAUSED_KEY, paused ? "1" : null);
    track("avoid_list_update", { action: paused ? "pause" : "resume" });
  }, []);

  const matchIndex = useMemo(() => new Map(matches.map((match) => [match.product_id, match])), [matches]);
  const matchFor = useCallback((productId: number) => matchIndex.get(productId), [matchIndex]);
  const avoidList = useMemo(() => passport?.avoid ?? [], [passport]);
  const activeAvoid = useMemo(() => (avoidPaused ? [] : avoidList), [avoidPaused, avoidList]);

  // Base-currency amounts (what orders and payments use), formatted the way the store always has.
  const baseFormatter = useMemo(() => {
    const commerce = config?.commerce;
    const options = { style: "currency" as const, currency: commerce?.currency ?? "USD" };
    const whole = new Intl.NumberFormat(commerce?.locale ?? "en-US", { ...options, minimumFractionDigits: 0, maximumFractionDigits: 0 });
    const exact = new Intl.NumberFormat(commerce?.locale ?? "en-US", { ...options, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return { format: (value: number) => (Math.round(value * 100) % 100 === 0 ? whole : exact).format(value) };
  }, [config]);
  // Display amounts: converted at the admin-maintained rate and formatted for that currency.
  const displayFormatter = useMemo(() => {
    if (currency.code === baseCurrency) return baseFormatter;
    try {
      // Converted amounts are never round numbers, so they use the currency's own decimals.
      return new Intl.NumberFormat(currency.locale || "en-US", { style: "currency", currency: currency.code });
    } catch {
      return baseFormatter;
    }
  }, [baseFormatter, currency, baseCurrency]);

  // The exact charge, with cents ("Charged in USD ($75.60)").
  const exactFormatter = useMemo(() => {
    const commerce = config?.commerce;
    return new Intl.NumberFormat(commerce?.locale ?? "en-US", { style: "currency", currency: commerce?.currency ?? "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }, [config]);
  const usd = useCallback((value: number) => exactFormatter.format(value), [exactFormatter]);
  const money = useCallback(
    (value: number) => (currency.code === baseCurrency ? baseFormatter.format(value) : displayFormatter.format(value * (Number(currency.rate) || 1))),
    [baseFormatter, displayFormatter, currency, baseCurrency],
  );

  const setCurrency = useCallback(
    (code: string) => {
      if (code === currency.code) return;
      writePref(CURRENCY_KEY, code);
      track("currency_change", { from: currency.code, to: code });
    },
    [currency.code],
  );
  const setLocale = useCallback(
    (code: string) => {
      if (code === locale || !isLocale(code)) return;
      writePref(LOCALE_KEY, code);
      track("language_change", { from: locale, to: code });
    },
    [locale],
  );
  const setTheme = useCallback(
    (pref: ThemePref) => {
      if (pref === theme) return;
      writePref(THEME_KEY, pref === "system" ? null : pref);
      track("theme_change", { from: theme, to: pref });
    },
    [theme],
  );

  useEffect(() => {
    configureAnalytics({ token: user ? readStorage(TOKEN_KEY) : null });
  }, [user]);
  useEffect(() => {
    if (config) configureAnalytics({ enabled: config.flags?.analytics_enabled !== false });
  }, [config]);
  // Ad pixels: the store's ids, and who is signed in (hashed before a pixel sees it).
  useEffect(() => {
    if (config) configurePixels(config.marketing, config.commerce.currency);
  }, [config]);
  useEffect(() => {
    void identifyPixels(user ? { id: user.id, email: user.email } : null);
  }, [user]);

  const cartCount = cart?.items.reduce((sum, line) => sum + line.quantity, 0) ?? 0;

  const value: StoreValue = {
    ready,
    config,
    configFailed,
    retryConfig,
    announcements,
    announcementsLoaded,
    user,
    cart,
    cartCount,
    cartBusy,
    drawerOpen,
    setDrawerOpen,
    notice,
    noticeAction,
    setNotice: flash,
    wishlistIds,
    passport,
    matches,
    passportLoaded,
    matchFor,
    savePassport,
    deletePassport,
    refreshPassport,
    avoidList,
    avoidPaused,
    setAvoidPaused,
    activeAvoid,
    login,
    loginWithGoogle,
    addGiftCard,
    joinVip,
    register,
    logout,
    refreshCart,
    addToCart,
    replaceCart,
    applyPoints,
    updateQuantity,
    removeLine,
    clearCartAfterOrder,
    toggleWishlist,
    applyCode,
    removeCode,
    updateUser,
    inboxUnread,
    setInboxUnread,
    money,
    usd,
    currency,
    baseCurrency,
    currencies,
    setCurrency,
    locale,
    locales,
    dir,
    setLocale,
    theme,
    setTheme,
    t,
    label,
    date,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error("useStore must be used inside <KaliProvider>");
  return value;
}

// ---------------------------------------------------------------------------------------------
// Data hook: fetch on mount, keep a small in-memory cache so revisiting a page renders instantly
// while it revalidates in the background.
// ---------------------------------------------------------------------------------------------

const cache = new Map<string, unknown>();

export type Resource<T> = { data: T | undefined; error: ApiError | null; loading: boolean; reload: () => void };

export function useApi<T>(key: string | null, load: () => Promise<T>): Resource<T> {
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState<{ request: string; data?: T; error: ApiError | null } | null>(null);
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });

  const request = key ? `${key}#${nonce}` : null;

  useEffect(() => {
    if (!key || !request) return;
    let cancelled = false;
    loader
      .current()
      .then((data) => {
        cache.set(key, data);
        if (!cancelled) setResult({ request, data, error: null });
      })
      .catch((error: unknown) => {
        const apiError = error instanceof ApiError ? error : new ApiError(0, error instanceof Error ? error.message : "Unknown error");
        if (!cancelled) setResult({ request, error: apiError });
      });
    return () => {
      cancelled = true;
    };
  }, [key, request]);

  const settled = result !== null && result.request === request;
  // Serve the settled value for this exact request, else the last cached value for this key
  // (stale-while-revalidate), so revisiting a page renders immediately.
  const data = settled && result.data !== undefined ? result.data : key ? (cache.get(key) as T | undefined) : undefined;
  return {
    data,
    error: settled ? result.error : null,
    loading: Boolean(key) && !settled,
    reload: () => setNonce((n) => n + 1),
  };
}
