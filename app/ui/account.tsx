"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError, mediaUrl, type Order, type Product, type SavedAddress, type SavedAddressIn } from "../lib/api";
import { cap, hasContent } from "../lib/passport";
import { useApi, useStore } from "../lib/store";
import type { Translate } from "../lib/store";
import { labelledOption, optionLine, sizeVariants } from "../lib/wear";
import { MY_PRODUCTS_ROUTE, MyProductsPage, useAuthenticityEnabled } from "./authenticity";
import { useAvoidLabels } from "./avoid";
import { COUNTRIES } from "./commerce";
import { InboxPage } from "./inbox";
import { GoogleSignInButton } from "./google-signin";
import { CREDITS_ROUTE, CreditsCard, CreditsPage } from "./minis";
import { CircleTeaser, LoyaltyPage, RitualsPage } from "./retention";
import { GuestReturns, ReturnCta, ReturnDetail, ReturnForm, ReturnsList } from "./returns";
import { Async, BrandMark, ChargedNote, EmptyState, ErrorState, FormMessage, Loading, pad, ProductArt, SectionHead, shadeName } from "./shared";
import { SKIN_CHECK_ROUTE, SkinDiaryCard, useSkinCheckEnabled } from "./skin-check-links";
import { OrderPhone, WhatsAppOrderLink } from "./whatsapp";

/** Only same-site relative paths are honoured, so `?next=` cannot bounce a user off-site. */
function safeNext(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/account";
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

const catalogKey = "catalog:all";
const loadCatalog = () => api.products({ limit: 100 }).then((page) => page.items);

function useCatalog() {
  return useApi(catalogKey, loadCatalog);
}

function productFor(catalog: Product[] | undefined, productId: number): Product | undefined {
  return catalog?.find((product) => product.id === productId);
}

export function AccountPage({ route }: { route: string }) {
  if (route === "/account/login" || route === "/account/register") return <AuthPage register={route.endsWith("register")} />;
  if (route === "/account/forgot-password") return <ForgotPasswordPage />;
  if (route === "/account/reset-password") return <ResetPasswordPage />;
  if (route === "/account/delete") return <DeleteAccountPage />;
  return <AccountArea route={route} />;
}

function AuthShell({ children }: { children: ReactNode }) {
  const { t } = useStore();
  return (
    <main className="auth-page">
      <section className="auth-art">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={mediaUrl("/media/pages/auth-membership.png")} alt={t("auth_image_alt")} />
        <div className="auth-art__veil" />
        <span className="pre-line">{t("auth_art_label")}</span>
        <blockquote className="pre-line">“{t("account_guest_title")}”</blockquote>
        <p>{t("account_guest_body", "Members receive early access, faster checkout and personal shade notes.")}</p>
      </section>
      <section className="auth-form">
        <Link href="/" className="wordmark with-mark">
          <BrandMark />
          <b className="wordmark-text">
            KALI<span>COSMETICS</span>
          </b>
        </Link>
        <div>{children}</div>
      </section>
    </main>
  );
}

function AuthPage({ register }: { register: boolean }) {
  const { login, loginWithGoogle, register: signUp, user, ready, t, setNotice, config, passport } = useStore();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  // A friend's referral link: /account/register?ref=CODE shows their offer and sends the code with sign-up.
  const refCode = register ? (params.get("ref") ?? "").trim().toUpperCase().slice(0, 20) : "";
  const offer = useApi(refCode ? `referral:${refCode}` : null, () => api.referral(refCode));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ready && user) router.replace(next);
  }, [ready, user, next, router]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (register && name.trim().length < 2) return setError(t("err_name"));
    if (password.length < 8 && register) return setError(t("err_password_len"));
    setBusy(true);
    try {
      if (register) {
        // Read before signing up: the guest Passport on this device syncs to the new account.
        const nudge = !hasContent(passport);
        const welcome = await signUp(name.trim(), email.trim(), password, offer.data?.code ?? (refCode || null));
        const percent = offer.data?.discount_percent ?? config?.loyalty?.referee_discount_percent;
        const gift = welcome ? (percent ? t("welcome_applied", { percent }) : t("welcome_applied_code", { code: welcome })) : "";
        setNotice([t("welcome_new", { name: firstName(name) }), gift, nudge ? t("welcome_new_nudge") : ""].filter(Boolean).join(" "), {
          duration: 9000,
          action: nudge ? { label: t("welcome_new_cta"), href: "/shade-passport" } : undefined,
        });
      } else {
        const account = await login(email.trim(), password);
        setNotice(t("welcome_back", { name: firstName(account.name) }));
      }
      router.replace(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("err_generic"));
      setBusy(false);
    }
  };

  // Google: signs in, or creates the account (with the referral code) on first use.
  const google = async (credential: string) => {
    setError(null);
    setBusy(true);
    try {
      const nudge = !hasContent(passport);
      const { user: account, welcomeCode, isNew } = await loginWithGoogle(credential, offer.data?.code ?? (refCode || null));
      if (isNew) {
        // The same welcome as email sign-up.
        const percent = offer.data?.discount_percent ?? config?.loyalty?.referee_discount_percent;
        const gift = welcomeCode ? (percent ? t("welcome_applied", { percent }) : t("welcome_applied_code", { code: welcomeCode })) : "";
        setNotice([t("welcome_new", { name: firstName(account.name) }), gift, nudge ? t("welcome_new_nudge") : ""].filter(Boolean).join(" "), {
          duration: 9000,
          action: nudge ? { label: t("welcome_new_cta"), href: "/shade-passport" } : undefined,
        });
      } else setNotice(t("welcome_back", { name: firstName(account.name) }));
      router.replace(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("google_failed"));
      setBusy(false);
    }
  };

  const switchQuery = new URLSearchParams();
  if (next !== "/account") switchQuery.set("next", next);
  const switchHref = `${register ? "/account/login" : "/account/register"}${switchQuery.toString() ? `?${switchQuery.toString()}` : ""}`;
  return (
    <AuthShell>
      <p className="eyebrow">{register ? t("join_eyebrow") : t("welcome_eyebrow")}</p>
      <h1>{register ? t("create_account", "Create an account") : t("sign_in", "Sign in")}</h1>
      <p>{register ? t("register_intro") : t("login_intro")}</p>
      {register && offer.data && (
        <div className="referral-offer" role="status">
          <b>{t("referral_offer", { name: offer.data.referrer_first_name, percent: offer.data.discount_percent })}</b>
          <span>{t("referral_offer_hint")}</span>
        </div>
      )}
      {register && offer.error && <p className="secure-note">{t("referral_invalid")}</p>}
      <GoogleSignInButton mode={register ? "signup" : "signin"} onCredential={google} />
      <form onSubmit={submit}>
        {register && (
          <label>
            {t("field_full_name")}
            <input autoComplete="name" placeholder={t("ph_name")} value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
        )}
        <label>
          {t("field_email_address")}
          <input type="email" autoComplete="email" placeholder="you@example.com" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>
          {t("field_password")}
          <input
            type="password"
            autoComplete={register ? "new-password" : "current-password"}
            placeholder={t("ph_password")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {!register && (
          <Link className="forgot" href="/account/forgot-password">
            {t("forgot_password", "Forgot password?")}
          </Link>
        )}
        <FormMessage message={error} tone="error" />
        <button className="button button--dark button--full" disabled={busy}>
          {busy ? t("please_wait") : register ? t("create_my_account") : t("sign_in", "Sign in")} <span>↗</span>
        </button>
      </form>
      <p className="auth-switch">
        {register ? t("already_member") : t("new_to_kali")} <Link href={switchHref}>{register ? t("sign_in", "Sign in") : t("create_account", "Create an account")}</Link>
      </p>
    </AuthShell>
  );
}

function ForgotPasswordPage() {
  const { t } = useStore();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setMessage((await api.forgotPassword(email.trim())).message);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("err_generic"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell>
      <p className="eyebrow">{t("recovery_eyebrow")}</p>
      <h1>{t("reset_title")}</h1>
      <p>{t("reset_intro")}</p>
      <form onSubmit={submit}>
        <label>
          {t("field_email_address")}
          <input type="email" autoComplete="email" placeholder="you@example.com" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <FormMessage message={message} tone="success" />
        <FormMessage message={error} tone="error" />
        <button className="button button--dark button--full" disabled={busy}>
          {busy ? t("sending") : t("send_reset")} <span>↗</span>
        </button>
      </form>
      <p className="auth-switch">
        {t("remembered")} <Link href="/account/login">{t("sign_in")}</Link>
      </p>
    </AuthShell>
  );
}

function ResetPasswordPage() {
  const { t } = useStore();
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password.length < 8) return setError(t("err_password_short"));
    if (password !== confirm) return setError(t("err_password_match"));
    setBusy(true);
    try {
      setMessage((await api.resetPassword(token, password)).message);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("err_generic"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell>
      <p className="eyebrow">{t("recovery_eyebrow")}</p>
      <h1>{t("new_password_title")}</h1>
      {!token ? (
        <p>
          {t("reset_incomplete")} <Link href="/account/forgot-password">{t("request_new")}</Link>.
        </p>
      ) : message ? (
        <>
          <FormMessage message={message} tone="success" />
          <Link className="button button--dark button--full" href="/account/login">
            {t("sign_in")} <span>↗</span>
          </Link>
        </>
      ) : (
        <form onSubmit={submit}>
          <label>
            {t("field_new_password")}
            <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <label>
            {t("field_confirm_password")}
            <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </label>
          <FormMessage message={error} tone="error" />
          <button className="button button--dark button--full" disabled={busy}>
            {busy ? t("saving") : t("update_password")} <span>↗</span>
          </button>
        </form>
      )}
    </AuthShell>
  );
}

/**
 * Deleting an account from the web, signed in or not (Google Play lists this page as where to ask). Step one
 * emails a link to the account's own address; step two, opened from that link, confirms and erases. No password
 * is asked for, so it also works for accounts made with Google sign-in.
 */
function DeleteAccountPage() {
  const { t, user, logout, config } = useStore();
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [email, setEmail] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const address = email || user?.email || "";
  const support = typeof config?.links.support_email === "string" ? config.links.support_email : "";
  const request = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.requestAccountDeletion(address.trim());
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("err_generic"));
    } finally {
      setBusy(false);
    }
  };
  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.confirmAccountDeletion(token);
      setDone(true);
      if (user) logout();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 400 ? t("del_link_bad") : err instanceof Error ? err.message : t("err_generic"));
    } finally {
      setBusy(false);
    }
  };
  const kept = (
    <>
      <p>{t("del_what")}</p>
      <p>{t("del_kept")}</p>
    </>
  );
  return (
    <AuthShell>
      <p className="eyebrow">{t("del_eyebrow")}</p>
      {done ? (
        <>
          <h1>{t("del_done_title")}</h1>
          <p>{t("del_done_body")}</p>
          <Link className="button button--dark button--full" href="/">
            {t("del_home")} <span>↗</span>
          </Link>
        </>
      ) : token ? (
        <>
          <h1>{t("del_confirm_title")}</h1>
          {kept}
          <label className="check">
            <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} /> {t("del_confirm_check")}
          </label>
          <FormMessage message={error} tone="error" />
          <button className="button button--dark button--full" disabled={busy || !understood} onClick={confirm}>
            {busy ? t("del_deleting") : t("del_confirm_action")} <span>↗</span>
          </button>
          <p className="auth-switch">
            <Link href={user ? "/account" : "/"}>{t("del_keep")}</Link>
            {error && (
              <>
                {" · "}
                <Link href="/account/delete">{t("request_new")}</Link>
              </>
            )}
          </p>
        </>
      ) : (
        <>
          <h1>{t("del_title")}</h1>
          {kept}
          {sent ? (
            <FormMessage message={t("del_sent")} tone="success" />
          ) : (
            <form onSubmit={request}>
              <p>{t("del_how")}</p>
              <label>
                {t("field_email_address")}
                <input type="email" autoComplete="email" placeholder="you@example.com" dir="ltr" value={address} onChange={(e) => setEmail(e.target.value)} required />
              </label>
              <FormMessage message={error} tone="error" />
              <button className="button button--dark button--full" disabled={busy}>
                {busy ? t("sending") : t("del_send")} <span>↗</span>
              </button>
            </form>
          )}
          <p className="auth-switch">
            <Link href={user ? "/account" : "/"}>{t("del_keep")}</Link>
            {support && (
              <>
                {" · "}
                {t("del_help")} <a href={`mailto:${support}`}>{support}</a>
              </>
            )}
          </p>
        </>
      )}
    </AuthShell>
  );
}

function AccountArea({ route }: { route: string }) {
  const { user, ready, logout, t, config, locale, inboxUnread } = useStore();
  const router = useRouter();
  const params = useSearchParams();
  const orderNumber = route.startsWith("/account/orders/") ? decodeURIComponent(route.split("/").pop() ?? "").toUpperCase() : null;
  const lookupEmail = params.get("email");
  const ordersRoute = route === "/account/orders" || Boolean(orderNumber);
  const returnsRoute = route === "/account/returns" || route === "/account/returns/new";
  const returnNumber = route === "/account/returns" ? (params.get("number") ?? "").trim().toUpperCase() : "";
  const returnOrder = (params.get("order") ?? "").trim().toUpperCase();
  const [signingOut, setSigningOut] = useState(false);
  const skinCheck = useSkinCheckEnabled();
  const authenticity = useAuthenticityEnabled();

  useEffect(() => {
    // Guests may track an order or a return by number + email; everything else in the account needs a session.
    // Skipped while signing out, so the redirect home is not overtaken by a redirect to sign-in.
    if (ready && !user && !ordersRoute && !returnsRoute && !signingOut) router.replace(`/account/login?next=${encodeURIComponent(route)}`);
  }, [ready, user, ordersRoute, returnsRoute, route, router, signingOut]);

  if (!ready) return <main className="account-page"><Loading /></main>;

  if (!user) {
    const guest = (content: ReactNode) => (
      <main className="account-page account-page--guest">
        <section className="account-content">{content}</section>
      </main>
    );
    if (signingOut) return <main className="account-page"><Loading label={t("signing_out")} /></main>;
    if (orderNumber && lookupEmail) return guest(<OrderDetail number={orderNumber} email={lookupEmail} />);
    if (ordersRoute) return guest(<GuestLookup initialNumber={orderNumber ?? ""} />);
    if (route === "/account/returns/new" && returnOrder && lookupEmail) return guest(<ReturnForm orderNumber={returnOrder} email={lookupEmail} />);
    if (route === "/account/returns" && returnNumber && lookupEmail) return guest(<ReturnDetail number={returnNumber} email={lookupEmail} />);
    if (returnsRoute) return guest(<GuestReturns />);
    return <main className="account-page"><Loading label={t("redirecting_signin")} /></main>;
  }

  let content: ReactNode;
  if (orderNumber) content = <OrderDetail number={orderNumber} />;
  else if (route === "/account/orders") content = <Orders />;
  else if (route === "/account/returns/new") content = returnOrder ? <ReturnForm orderNumber={returnOrder} email={lookupEmail} /> : <ReturnsList />;
  else if (route === "/account/returns") content = returnNumber ? <ReturnDetail number={returnNumber} email={lookupEmail} /> : <ReturnsList />;
  else if (route === "/account/profile") content = <Profile />;
  else if (route === "/account/addresses") content = <Addresses />;
  else if (route === "/account/loyalty") content = <LoyaltyPage />;
  else if (route === "/account/rituals") content = <RitualsPage />;
  else if (route === "/account/inbox") content = <InboxPage />;
  else if (route === MY_PRODUCTS_ROUTE) content = <MyProductsPage />;
  else if (route === CREDITS_ROUTE) content = <CreditsPage />;
  else content = <Dashboard />;

  const signOut = () => {
    setSigningOut(true);
    router.push("/");
    logout();
  };
  return (
    <main className="account-page">
      <aside className="account-nav">
        <p className="eyebrow">{t("account_greeting")}</p>
        <h1>{user.name.split(" ")[0]}</h1>
        <nav>
          <Link className={route === "/account" ? "active" : ""} href="/account">
            {t("nav_overview")}
          </Link>
          <Link className={route === "/account/inbox" ? "active" : ""} href="/account/inbox">
            {t("nav_inbox")}
            {inboxUnread > 0 && (
              <span className="account-nav__count">
                <span aria-hidden="true">{inboxUnread > 99 ? "99+" : inboxUnread}</span>
                <span className="sr-only">{t("inbox_unread_count", { count: inboxUnread })}</span>
              </span>
            )}
          </Link>
          <Link className={ordersRoute ? "active" : ""} href="/account/orders">
            {t("nav_orders")}
          </Link>
          {config?.loyalty?.enabled !== false && (
            <Link className={route === "/account/loyalty" ? "active" : ""} href="/account/loyalty">
              {config?.loyalty?.program_name && locale === "en" ? config.loyalty.program_name : t("nav_loyalty")}
            </Link>
          )}
          <Link className={route === "/account/rituals" ? "active" : ""} href="/account/rituals">
            {t("nav_rituals")}
          </Link>
          {authenticity && (
            <Link className={route === MY_PRODUCTS_ROUTE ? "active" : ""} href={MY_PRODUCTS_ROUTE}>
              {t("nav_my_products")}
            </Link>
          )}
          <Link className={route === CREDITS_ROUTE ? "active" : ""} href={CREDITS_ROUTE}>
            {t("nav_credits")}
          </Link>
          <Link className={returnsRoute ? "active" : ""} href="/account/returns">
            {t("nav_returns")}
          </Link>
          <Link className={route === "/account/addresses" ? "active" : ""} href="/account/addresses">
            {t("nav_addresses")}
          </Link>
          <Link className={route === "/account/profile" ? "active" : ""} href="/account/profile">
            {t("nav_profile")}
          </Link>
          <Link href="/wishlist">{t("nav_wishlist")}</Link>
          <Link href="/shade-passport">{t("nav_passport")}</Link>
          {skinCheck && <Link href={`${SKIN_CHECK_ROUTE}#diary`}>{t("nav_skin_diary")}</Link>}
          <button className="account-nav__signout" onClick={signOut}>
            {t("sign_out", "Sign out")}
          </button>
        </nav>
      </aside>
      <section className="account-content">{content}</section>
    </main>
  );
}

const KNOWN_STATUSES = ["confirmed", "processing", "shipped", "delivered", "cancelled", "refunded"];

function statusLabel(status: string, t: Translate) {
  return KNOWN_STATUSES.includes(status) ? t(`status_${status}`) : status.replace(/^\w/, (c) => c.toUpperCase());
}

function Dashboard() {
  const { user, wishlistIds, addToCart, money, t, date } = useStore();
  const orders = useApi(user ? `orders:${user.id}` : null, () => api.orders());
  const catalog = useCatalog();
  const last: Order | undefined = orders.data?.[0];
  const reorderItem = last?.items[0];
  const reorderProduct = reorderItem ? productFor(catalog.data, reorderItem.product_id) : undefined;
  // Bought in a size: the same size goes back in the bag (never another one).
  const reorderSize = reorderItem && reorderProduct ? sizeVariants(reorderProduct).find((variant) => variant.name === reorderItem.shade) : undefined;
  return (
    <>
      <div className="account-title">
        <p className="eyebrow">{t("overview_eyebrow")}</p>
        <h2>{t("overview_title")}</h2>
      </div>
      <div className="account-cards">
        <Link href={last ? `/account/orders/${last.number}` : "/account/orders"}>
          <span>{t("last_order")}</span>
          <b>{orders.loading && !orders.data ? "…" : last ? last.number : t("none_yet")}</b>
          <small>{last ? `${statusLabel(last.status, t)} · ${t("track_link")}` : t("start_shopping_link")}</small>
        </Link>
        <Link href="/wishlist">
          <span>{t("wishlist_card")}</span>
          <b>{t("saved_count", { count: pad(wishlistIds.size) })}</b>
          <small>{t("view_edit")}</small>
        </Link>
        <Link href="/account/returns">
          <span>{t("returns_card")}</span>
          <b>{t("easy_returns")}</b>
          <small>{t("returns_card_hint")}</small>
        </Link>
      </div>
      <CircleTeaser />
      <CreditsCard />
      <PassportCard />
      <SkinDiaryCard />
      {orders.error && <ErrorState error={orders.error} onRetry={orders.reload} />}
      {reorderItem && reorderProduct && last && (
        <section className="account-reorder">
          <SectionHead eyebrow={t("reorder_eyebrow")} title={t("reorder_title")} />
          <div className="mini-product">
            <ProductArt product={reorderProduct} />
            <div>
              <h3>{reorderProduct.name}</h3>
              <p>{[labelledOption(reorderProduct, reorderItem.shade) ? optionLine(reorderProduct, reorderItem.shade, t) : shadeName(reorderProduct, reorderItem.shade), t("last_ordered", { date: date(last.created_at, { month: "long", day: "numeric" }) })].filter(Boolean).join(" · ")}</p>
            </div>
            <button className="button button--dark" onClick={() => (reorderSize ? addToCart(reorderProduct, reorderSize.name, 1, { variantId: reorderSize.id }) : addToCart(reorderProduct, reorderProduct.shades.includes(reorderItem.shade) ? reorderItem.shade : "Default"))} disabled={reorderSize ? !reorderSize.available : reorderProduct.stock <= 0}>
              {t("add_again", { amount: money(reorderSize?.price ?? reorderProduct.price) })}
            </button>
          </div>
        </section>
      )}
    </>
  );
}

/** The Shade Passport on the account overview: a summary with view, retake and delete. */
function PassportCard() {
  const { passport, matches, passportLoaded, deletePassport, setNotice, t, date } = useStore();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const avoidLabels = useAvoidLabels(passport?.avoid ?? []);
  const topMatch = matches.find((match) => match.kind === "complexion");
  const remove = async () => {
    setBusy(true);
    try {
      await deletePassport();
      setNotice(t("pp_notice_deleted"));
      setConfirming(false);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : t("pp_err_delete"));
    } finally {
      setBusy(false);
    }
  };
  if (!passportLoaded) return null;
  if (!hasContent(passport)) {
    return (
      <section className="account-passport account-passport--empty" aria-labelledby="account-passport-title">
        <div>
          <p className="eyebrow">{t("acc_pp_eyebrow")}</p>
          <h3 id="account-passport-title">{t("acc_pp_empty_title")}</h3>
          <p>{t("acc_pp_empty_body")}</p>
        </div>
        <Link className="button button--dark" href="/shade-passport">
          {t("acc_pp_create")} <span>↗</span>
        </Link>
      </section>
    );
  }
  const details = [
    passport.depth && passport.undertone ? `${cap(t(`depth_${passport.depth}`))} · ${cap(t(`undertone_${passport.undertone}`))}` : null,
    passport.skin_type ? t("acc_pp_skin", { type: t(`skin_type_${passport.skin_type}`) }) : null,
    passport.finish ? t("acc_pp_prefers", { finish: t(`finish_${passport.finish}`) }) : null,
  ].filter(Boolean);
  return (
    <section className="account-passport" aria-labelledby="account-passport-title">
      {passport.skin_hex && <span className="account-passport__swatch" style={{ background: passport.skin_hex }} aria-hidden="true" />}
      <div className="account-passport__copy">
        <p className="eyebrow">
          {t("acc_pp_eyebrow")}
          {passport.updated_at ? ` · ${t("acc_pp_updated", { date: date(passport.updated_at, { month: "short", day: "2-digit", year: "numeric" }) }).toLocaleUpperCase()}` : ""}
        </p>
        <h3 id="account-passport-title">{details.length ? details.join(" · ") : t("acc_pp_prefs_only")}</h3>
        {topMatch && (
          <p>
            {t("acc_pp_match")} <Link href={`/product/${topMatch.slug}`}>{topMatch.name}</Link> · {topMatch.shade_name} ({t(`quality_${topMatch.quality.replace(/\s+/g, "_")}`)})
          </p>
        )}
        <p>{avoidLabels.length ? t("acc_pp_avoiding", { items: avoidLabels.join(", ") }) : t("acc_pp_no_avoid")}</p>
      </div>
      <div className="account-passport__actions">
        <Link className="text-link" href="/shade-passport">
          {t("acc_pp_view")}
        </Link>
        <Link className="text-link" href="/shade-passport?retake=1">
          {t("pp_retake")}
        </Link>
        {confirming ? (
          <span className="passport-confirm">
            {t("acc_pp_delete_q")}{" "}
            <button className="text-link text-link--danger" onClick={remove} disabled={busy}>
              {t("pp_yes_delete")}
            </button>{" "}
            <button className="text-link" onClick={() => setConfirming(false)}>
              {t("cancel")}
            </button>
          </span>
        ) : (
          <button className="text-link text-link--danger" onClick={() => setConfirming(true)}>
            {t("delete")}
          </button>
        )}
      </div>
    </section>
  );
}

function Orders() {
  const { user, money, t, date } = useStore();
  const orders = useApi(user ? `orders:${user.id}` : null, () => api.orders());
  return (
    <>
      <div className="account-title">
        <p className="eyebrow">{t("orders_eyebrow")}</p>
        <h2>{t("orders_title")}</h2>
      </div>
      <Async resource={orders}>
        {(list) =>
          list.length ? (
            <div className="orders-table">
              <div className="orders-head">
                <span>{t("col_order")}</span>
                <span>{t("col_date")}</span>
                <span>{t("col_status")}</span>
                <span>{t("col_total")}</span>
                <span />
              </div>
              {list.map((order) => (
                <Link href={`/account/orders/${order.number}`} key={order.number}>
                  <b>{order.number}</b>
                  <span>{date(order.created_at, { month: "short", day: "2-digit", year: "numeric" })}</span>
                  <i className={order.status === "delivered" ? "delivered" : ""}>{statusLabel(order.status, t)}</i>
                  <span>{money(order.total)}</span>
                  <span>{t("view_link")}</span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState title={t("orders_empty_title", "No orders yet")} body={t("orders_empty_body", "When you order, it will appear here.")} cta={t("cart_empty_cta")} href="/shop" />
          )
        }
      </Async>
    </>
  );
}

function GuestLookup({ initialNumber }: { initialNumber: string }) {
  const { t } = useStore();
  const router = useRouter();
  const [number, setNumber] = useState(initialNumber);
  const [email, setEmail] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    router.push(`/account/orders/${encodeURIComponent(number.trim().toUpperCase())}?email=${encodeURIComponent(email.trim())}`);
  };
  return (
    <>
      <div className="account-title">
        <p className="eyebrow">{t("track_eyebrow")}</p>
        <h2>{t("track_title")}</h2>
      </div>
      <form className="contact-form lookup-form" onSubmit={submit}>
        <label>
          {t("field_order_number")}
          <input placeholder="KALI-12345" dir="ltr" value={number} onChange={(e) => setNumber(e.target.value)} required minLength={4} />
        </label>
        <label>
          {t("field_checkout_contact")}
          <input placeholder={t("ph_contact")} dir="ltr" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} required minLength={3} />
        </label>
        <button className="button button--dark">
          {t("track_submit")} <span>↗</span>
        </button>
      </form>
      <p className="lookup-note">
        {t("lookup_have_account")} <Link href="/account/login?next=/account/orders">{t("sign_in")}</Link> {t("lookup_every_order")}
      </p>
    </>
  );
}

const STEPS = ["confirmed", "processing", "shipped", "delivered"];

function OrderDetail({ number, email }: { number: string; email?: string }) {
  const { money, t, date } = useStore();
  const order = useApi(`order:${number}:${email ?? ""}`, () => (email ? api.lookupOrder(number, email) : api.order(number)));
  const catalog = useCatalog();
  const back = email ? "/account/orders" : "/account/orders";
  if (order.error?.status === 404)
    return (
      <>
        <Link className="back-link" href={back}>
          {t("all_orders")}
        </Link>
        <EmptyState title={t("order_not_found")} body={email ? t("order_not_found_guest") : t("order_not_found_user")} cta={t("retry")} href="/account/orders" />
      </>
    );
  return (
    <>
      <Link className="back-link" href={back}>
        {email ? t("track_another") : t("all_orders")}
      </Link>
      <Async resource={order} loadingLabel={t("loading_order")}>
        {(data) => {
          const stepIndex = STEPS.indexOf(data.status);
          const stopped = stepIndex < 0;
          const headline = KNOWN_STATUSES.includes(data.status) ? t(`headline_${data.status}`) : statusLabel(data.status, t);
          const address = data.shipping_address;
          return (
            <>
              <div className="account-title">
                <p className="eyebrow">{t("order_eyebrow_date", { number: data.number, date: date(data.created_at, { month: "short", day: "2-digit", year: "numeric" }) })}</p>
                <h2>{headline}</h2>
              </div>
              {!stopped && (
                <div className="tracking">
                  <div className="tracking-line">
                    {STEPS.map((step, index) => (
                      <span key={step} className={index < stepIndex || data.status === "delivered" ? "done" : index === stepIndex ? "active" : ""} />
                    ))}
                  </div>
                  <div>
                    {STEPS.map((step) => (
                      <span key={step}>
                        {statusLabel(step, t)}
                        <small>{step === "confirmed" ? date(data.created_at, { month: "short", day: "2-digit" }) : step === data.status ? t("now") : ""}</small>
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {(data.tracking_url || data.tracking_code) && (
                <p className="tracking-link">
                  {t("carrier_tracking")}{" "}
                  {data.tracking_url ? (
                    <a href={data.tracking_url} target="_blank" rel="noreferrer">
                      {data.tracking_code ?? t("open_tracking")} ↗
                    </a>
                  ) : (
                    data.tracking_code
                  )}
                </p>
              )}
              <div className="order-products">
                {data.items.map((item, index) => {
                  const product = productFor(catalog.data, item.product_id);
                  return (
                    <div className="mini-product" key={`${item.product_id}-${item.shade}-${index}`}>
                      {product ? <ProductArt product={product} /> : <div className="product-art" aria-hidden="true" />}
                      <div>
                        <h3>{product ? <Link href={`/product/${product.slug}`}>{item.product_name}</Link> : item.product_name}</h3>
                        <p>{[product ? (labelledOption(product, item.shade) ? optionLine(product, item.shade, t) : shadeName(product, item.shade)) : "", t("qty", { count: item.quantity })].filter(Boolean).join(" · ")}</p>
                      </div>
                      <b>{money(item.unit_price * item.quantity)}</b>
                    </div>
                  );
                })}
              </div>
              <div className="order-meta">
                <div>
                  <span>{t("delivering_to")}</span>
                  <p>
                    {address.first_name} {address.last_name}
                    <br />
                    {address.address}
                    {address.apartment ? `, ${address.apartment}` : ""}
                    <br />
                    {address.city}, {address.region} {address.postal_code} · {address.country}
                  </p>
                </div>
                <div>
                  <span>{t("payment_label")}</span>
                  <p>
                    {data.payment_method === "cod" ? t("pay_cod") : data.payment_method === "card" ? t("pay_card") : data.payment_method === "gift_card" ? t("pay_gift_card") : data.payment_method} ·{" "}
                    {data.payment_status}
                  </p>
                </div>
                <div className="order-meta__totals">
                  <span>{t("summary_label")}</span>
                  <p>
                    {t("summary_subtotal")} {money(data.subtotal)}
                    <br />
                    {data.discount ? (
                      <>
                        {t("summary_discount")}
                        {data.discount_code ? ` (${data.discount_code})` : ""} −{money(data.discount)}
                        <br />
                      </>
                    ) : null}
                    {data.points_discount ? (
                      <>
                        {t("summary_points")} ({t("summary_points_detail", { points: data.points_redeemed ?? 0 })}) −{money(data.points_discount)}
                        <br />
                      </>
                    ) : null}
                    {t("summary_shipping")} {data.shipping === 0 ? t("shipping_free") : money(data.shipping)}
                    <br />
                    {t("tax")} {money(data.tax)}
                    <br />
                    <b>
                      {t("summary_total")} {money(data.total)}
                    </b>
                    {data.gift_card_amount ? (
                      <>
                        <br />
                        {t("summary_gift_card")} −{money(data.gift_card_amount)}
                        <br />
                        <b>
                          {t("paid")} {money(data.amount_due ?? data.total - data.gift_card_amount)}
                        </b>
                      </>
                    ) : null}
                  </p>
                  <ChargedNote amount={data.amount_due ?? data.total} className="charged-note" />
                </div>
              </div>
              <OrderPhone order={data} className="wac-order wac-order--detail" />
              <WhatsAppOrderLink number={data.number} />
              {(data.status === "shipped" || data.status === "delivered") && <ReturnCta number={data.number} email={email} />}
            </>
          );
        }}
      </Async>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Profile and password
// ---------------------------------------------------------------------------------------------

function Profile() {
  const { user, updateUser, t } = useStore();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [status, setStatus] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const emailChanged = email.trim().toLowerCase() !== user.email.toLowerCase();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setStatus(null);
    if (name.trim().length < 2) return setStatus({ tone: "error", message: t("err_name") });
    if (emailChanged && !currentPassword) return setStatus({ tone: "error", message: t("err_current_password_needed") });
    setBusy(true);
    try {
      const next = await api.updateMe({ name: name.trim(), ...(emailChanged ? { email: email.trim(), current_password: currentPassword } : {}) });
      updateUser(next);
      setEmail(next.email);
      setCurrentPassword("");
      setStatus({ tone: "success", message: t("details_saved") });
    } catch (err) {
      const message =
        err instanceof ApiError && err.status === 403
          ? t("err_password_wrong")
          : err instanceof ApiError && err.status === 409
            ? t("err_email_in_use")
            : err instanceof Error
              ? err.message
              : t("err_save_details");
      setStatus({ tone: "error", message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="account-title">
        <p className="eyebrow">{t("profile_eyebrow")}</p>
        <h2>{t("profile_title")}</h2>
      </div>
      <div className="account-forms">
        <form className="contact-form" onSubmit={submit} noValidate>
          <h3>{t("personal_details")}</h3>
          <label>
            {t("field_full_name")}
            <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label>
            {t("field_email_address")}
            <input type="email" autoComplete="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          {emailChanged && (
            <label>
              {t("current_password")}
              <input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} aria-describedby="email-change-hint" required />
              <small id="email-change-hint" className="field-hint">
                {t("email_change_hint")}
              </small>
            </label>
          )}
          <FormMessage message={status?.message ?? null} tone={status?.tone ?? "success"} />
          <button className="button button--dark" disabled={busy}>
            {busy ? t("saving") : t("save_details")} <span>↗</span>
          </button>
        </form>
        <ChangePassword />
      </div>
      <div className="account-delete">
        <h3>{t("del_profile_title")}</h3>
        <p>{t("del_profile_body")}</p>
        <Link href="/account/delete">{t("del_profile_link")}</Link>
      </div>
    </>
  );
}

function ChangePassword() {
  const { t } = useStore();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [status, setStatus] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setStatus(null);
    if (next.length < 8) return setStatus({ tone: "error", message: t("err_new_password_len") });
    if (next !== confirm) return setStatus({ tone: "error", message: t("err_new_password_match") });
    setBusy(true);
    try {
      const result = await api.changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      setStatus({ tone: "success", message: result.message || t("password_updated") });
    } catch (err) {
      setStatus({ tone: "error", message: err instanceof ApiError && err.status === 403 ? t("err_current_wrong") : err instanceof Error ? err.message : t("err_update_password") });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="contact-form" onSubmit={submit} noValidate>
      <h3>{t("change_password")}</h3>
      <label>
        {t("current_password")}
        <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      </label>
      <label>
        {t("field_new_password")}
        <input type="password" autoComplete="new-password" placeholder={t("ph_password")} value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} />
      </label>
      <label>
        {t("confirm_new_password")}
        <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      </label>
      <FormMessage message={status?.message ?? null} tone={status?.tone ?? "success"} />
      <button className="button button--dark" disabled={busy}>
        {busy ? t("saving") : t("update_password")} <span>↗</span>
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------
// Address book
// ---------------------------------------------------------------------------------------------

const BLANK_ADDRESS: SavedAddressIn = {
  label: "",
  first_name: "",
  last_name: "",
  address: "",
  apartment: "",
  city: "",
  region: "",
  postal_code: "",
  country: "US",
  phone: "",
  is_default: false,
};

function addressBody(address: SavedAddress | SavedAddressIn): SavedAddressIn {
  return {
    label: address.label || null,
    first_name: address.first_name,
    last_name: address.last_name,
    address: address.address,
    apartment: address.apartment || null,
    city: address.city,
    region: address.region,
    postal_code: address.postal_code,
    country: address.country,
    phone: address.phone || null,
    is_default: Boolean(address.is_default),
  };
}

function Addresses() {
  const { user, t } = useStore();
  const list = useApi(user ? `addresses:${user.id}` : null, () => api.addresses());
  const [editing, setEditing] = useState<SavedAddress | "new" | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      list.reload();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : t("err_addresses"));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const save = async (body: SavedAddressIn) => {
    const target = editing;
    const ok = await run(() => (target && target !== "new" ? api.updateAddress(target.id, body) : api.createAddress(body)));
    if (ok) setEditing(null);
  };

  return (
    <>
      <div className="account-title">
        <p className="eyebrow">{t("addresses_eyebrow")}</p>
        <h2>{t("addresses_title")}</h2>
      </div>
      {editing ? (
        <AddressForm
          key={editing === "new" ? "new" : editing.id}
          initial={editing === "new" ? { ...BLANK_ADDRESS, first_name: user?.name.split(" ")[0] ?? "", last_name: user?.name.split(" ").slice(1).join(" ") ?? "" } : addressBody(editing)}
          title={editing === "new" ? t("new_address") : t("edit_address")}
          busy={busy}
          error={error}
          onSave={save}
          onCancel={() => {
            setEditing(null);
            setError(null);
          }}
        />
      ) : (
        <>
          <FormMessage message={error} tone="error" />
          <Async resource={list} loadingLabel={t("loading_addresses")}>
            {(addresses) => (
              <>
                {addresses.length ? (
                  <div className="address-grid">
                    {addresses.map((address) => (
                      <article key={address.id} className={address.is_default ? "address-card address-card--default" : "address-card"}>
                        <p className="eyebrow">
                          {address.label || t("address_fallback")}
                          {address.is_default ? ` · ${t("default_tag")}` : ""}
                        </p>
                        <p>
                          {address.first_name} {address.last_name}
                          <br />
                          {address.address}
                          {address.apartment ? `, ${address.apartment}` : ""}
                          <br />
                          {address.city}, {address.region} {address.postal_code} · {address.country}
                          {address.phone ? (
                            <>
                              <br />
                              {address.phone}
                            </>
                          ) : null}
                        </p>
                        <div className="address-card__actions">
                          <button className="text-link" onClick={() => setEditing(address)} disabled={busy}>
                            {t("edit")}
                          </button>
                          {!address.is_default && (
                            <button className="text-link" onClick={() => run(() => api.updateAddress(address.id, { ...addressBody(address), is_default: true }))} disabled={busy}>
                              {t("make_default")}
                            </button>
                          )}
                          {confirming === address.id ? (
                            <>
                              <button
                                className="text-link text-link--danger"
                                onClick={async () => {
                                  await run(() => api.deleteAddress(address.id));
                                  setConfirming(null);
                                }}
                                disabled={busy}
                              >
                                {t("confirm_delete")}
                              </button>
                              <button className="text-link" onClick={() => setConfirming(null)}>
                                {t("keep")}
                              </button>
                            </>
                          ) : (
                            <button className="text-link" onClick={() => setConfirming(address.id)} disabled={busy}>
                              {t("delete")}
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="secure-note">{t("no_addresses")}</p>
                )}
                {addresses.length < 20 && (
                  <button className="button button--dark" onClick={() => setEditing("new")}>
                    {t("add_address")} <span>+</span>
                  </button>
                )}
              </>
            )}
          </Async>
        </>
      )}
    </>
  );
}

function AddressForm({
  initial,
  title,
  busy,
  error,
  onSave,
  onCancel,
}: {
  initial: SavedAddressIn;
  title: string;
  busy: boolean;
  error: string | null;
  onSave: (body: SavedAddressIn) => void;
  onCancel: () => void;
}) {
  const { t } = useStore();
  const [form, setForm] = useState<SavedAddressIn>(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, []);
  const field = (name: keyof SavedAddressIn) => ({
    value: String(form[name] ?? ""),
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((current) => ({ ...current, [name]: event.target.value })),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const required: (keyof SavedAddressIn)[] = ["first_name", "last_name", "address", "city", "region", "postal_code", "country"];
    if (required.some((key) => !String(form[key] ?? "").trim())) return setProblem(t("err_required"));
    setProblem(null);
    onSave(addressBody(form));
  };
  return (
    <form ref={ref} className="address-form" onSubmit={submit} noValidate aria-labelledby="address-form-title">
      <h3 id="address-form-title">{title}</h3>
      <div className="form-grid">
        <label className="span-2">
          {t("field_label")}
          <input placeholder={t("ph_label")} {...field("label")} />
        </label>
        <label>
          {t("field_first_name")}
          <input autoComplete="given-name" required {...field("first_name")} />
        </label>
        <label>
          {t("field_last_name")}
          <input autoComplete="family-name" required {...field("last_name")} />
        </label>
        <label className="span-2">
          {t("field_address")}
          <input autoComplete="address-line1" required {...field("address")} />
        </label>
        <label className="span-2">
          {t("field_apartment")}
          <input autoComplete="address-line2" {...field("apartment")} />
        </label>
        <label>
          {t("field_city")}
          <input autoComplete="address-level2" required {...field("city")} />
        </label>
        <label>
          {t("field_region")}
          <input autoComplete="address-level1" required {...field("region")} />
        </label>
        <label>
          {t("field_postal")}
          <input autoComplete="postal-code" required {...field("postal_code")} />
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
        </label>
        <label className="span-2">
          {t("field_phone")}
          <input type="tel" autoComplete="tel" dir="ltr" {...field("phone")} />
        </label>
        <label className="span-2 check">
          <input type="checkbox" checked={Boolean(form.is_default)} onChange={(e) => setForm((current) => ({ ...current, is_default: e.target.checked }))} /> {t("use_default")}
        </label>
      </div>
      <FormMessage message={problem ?? error} tone="error" />
      <div className="button-row">
        <button className="button button--dark" disabled={busy}>
          {busy ? t("saving") : t("save_address")} <span>↗</span>
        </button>
        <button type="button" className="text-link" onClick={onCancel}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
