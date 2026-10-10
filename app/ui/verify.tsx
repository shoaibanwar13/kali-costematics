"use client";

/**
 * The authenticity check: /verify/{code} (the address inside every printed QR code) and /verify (type the code).
 *
 * This is usually the first page a shopper ever opens, on a phone, straight from the box, so it is its own route
 * (app/verify/[[...code]]/page.tsx) and not part of the storefront shell: no header, menu, footer or advisor, and
 * none of their code to download. A slim bar with the wordmark and the language, then the answer.
 *
 * The check itself is `checkOnce` (app/lib/verify.ts): ONE request per visit to a code, whatever the page does
 * afterwards (re-renders, a change of language, signing in and coming back). It is made in the browser only, once
 * the session is known, so a signed-in shopper is counted as herself. Nothing on the server render or in the
 * page's metadata asks about the code.
 *
 * The answer: genuine (what it is, its batch and best-before, and whether anyone checked this code before),
 * suspicious (checked by many different people: probably printed on copies), void (withdrawn by the store) or
 * unknown (never issued). A genuine unit can be kept in "My products"; anything doubtful can be reported.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { track } from "../lib/analytics";
import { api, ApiError, type AuthUnit, type VerifyKnown, type VerifyResult } from "../lib/api";
import { applyTheme } from "../lib/prefs";
import { useApi, useStore } from "../lib/store";
import { amendStoredCheck, checkOnce, cleanCode, CODE_LENGTH, displayCode, forgetFailedCheck, formatTyped, lookalikes, MY_PRODUCTS_ROUTE, todayForInput, VERIFY_ROUTE, verifyHref } from "../lib/verify";
import { DAY, daysText, FreshChip, UnitArt } from "./authenticity";
import { LanguageSelect } from "./prefs";
import { BrandMark, FormMessage, useHydrated } from "./shared";
import "./verify.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * A link out of this page that is not prefetched: the storefront's code is fetched when the shopper goes there,
 * not while she is reading the answer on mobile data.
 */
function Go(props: ComponentProps<typeof Link>) {
  return <Link prefetch={false} {...props} />;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Keeps <html> in step with the shopper's language and theme (the storefront shell does this on its own pages). */
function PagePrefs() {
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

type Tone = "ok" | "warn" | "bad" | "quiet";

/** Line-art marks for the answer: a tick, a warning triangle, a cross, a question mark. */
function Mark({ tone }: { tone: Tone }) {
  return (
    <svg className="vfy-mark" width="44" height="44" viewBox="0 0 44 44" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {tone === "warn" ? <path d="M22 5.5 40 37H4L22 5.5z" /> : <circle cx="22" cy="22" r="18.5" />}
      {tone === "ok" && <path d="m13.5 22.5 6 6 11-12.5" />}
      {tone === "warn" && <path d="M22 17v9M22 31.2v.1" />}
      {tone === "bad" && <path d="m15.5 15.5 13 13M28.5 15.5l-13 13" />}
      {tone === "quiet" && <path d="M17.5 17.5a4.6 4.6 0 1 1 6.8 4c-1.5.9-2.3 1.8-2.3 3.5M22 30.4v.1" />}
    </svg>
  );
}

/** The answer itself: the first thing on the page, announced to screen readers when it arrives. */
function Answer({ tone, eyebrow, title, children }: { tone: Tone; eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <section className={`vfy-answer vfy-answer--${tone}`} role="status" aria-live="polite">
      <Mark tone={tone} />
      <div>
        <p className="vfy-answer__eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {children}
      </div>
    </section>
  );
}

/** What the code was issued for: the product, its shade or size, its batch and best-before date. */
function UnitCard({ unit, heading }: { unit: AuthUnit; heading?: string }) {
  const { t, date } = useStore();
  const product = unit.product;
  return (
    <section className="vfy-unit" aria-label={heading ?? t("vfy_unit_label")}>
      {heading && <p className="vfy-label">{heading}</p>}
      <div className="vfy-unit__product">
        <UnitArt unit={unit} className="vfy-unit__art" />
        <div>
          <h2>{product?.name ?? t("aut_product_unnamed")}</h2>
          {(unit.variant?.name || product?.product_type) && (
            <p>
              {unit.variant?.shade_hex && <span className="vfy-unit__swatch" style={{ background: unit.variant.shade_hex }} aria-hidden="true" />}
              {[unit.variant?.name, product?.product_type].filter(Boolean).join(" · ")}
            </p>
          )}
          {product && (
            <Go className="vfy-link" href={`/product/${product.slug}`}>
              {t("vfy_view_product")} ↗
            </Go>
          )}
        </div>
      </div>
      <dl className="vfy-facts">
        <div>
          <dt>{t("vfy_batch")}</dt>
          <dd>
            <bdi dir="ltr">{unit.batch.code}</bdi>
          </dd>
        </div>
        <div>
          <dt>{t("vfy_best_before")}</dt>
          <dd className={unit.batch.expired ? "vfy-facts__late" : undefined}>{unit.batch.expires_on ? date(unit.batch.expires_on, DAY) : t("vfy_best_before_none")}</dd>
        </div>
        {unit.batch.manufactured_on && (
          <div>
            <dt>{t("vfy_made")}</dt>
            <dd>{date(unit.batch.manufactured_on, DAY)}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

/** The part a copy cannot fake: whether, and since when, this code has been checked before. */
function Checks({ result, onReport }: { result: VerifyKnown; onReport: () => void }) {
  const { t, date } = useStore();
  const since = Math.max(0, result.checked_before - 1);
  const when = result.first_checked_at ? date(result.first_checked_at) : "";
  return (
    <section className={result.first_check ? "vfy-checks vfy-checks--first" : "vfy-checks"} aria-labelledby="vfy-checks-title">
      <p className="vfy-label" id="vfy-checks-title">
        {t("vfy_checks_title")}
      </p>
      {result.first_check ? (
        <>
          <p className="vfy-checks__lead">{t("vfy_first_check")}</p>
          <p>{t("vfy_first_check_note")}</p>
        </>
      ) : (
        <>
          <p className="vfy-checks__lead">
            {when
              ? since === 0
                ? t("vfy_checked_once", { date: when })
                : t(since === 1 ? "vfy_checked_since_one" : "vfy_checked_since", { date: when, count: since })
              : t(result.checked_before === 1 ? "vfy_checked_plain_one" : "vfy_checked_plain", { count: result.checked_before })}
          </p>
          <p>
            {t("vfy_checked_note")}{" "}
            <button type="button" className="vfy-link" onClick={onReport}>
              {t("vfy_report_cta")}
            </button>
          </p>
        </>
      )}
    </section>
  );
}

/** What a registered unit looks like on this page: its state, days left and use-by date. */
function Freshness({ unit }: { unit: Pick<AuthUnit, "state" | "days_left" | "use_by"> }) {
  const { t, date } = useStore();
  if (!unit.use_by) return null;
  return (
    <p className="vfy-fresh">
      {unit.state && <FreshChip state={unit.state} />}
      <span>
        {t("aut_use_by", { date: date(unit.use_by, DAY) })}
        {unit.days_left !== null ? ` · ${daysText(unit.days_left, t)}` : ""}
      </span>
    </p>
  );
}

/**
 * "Add to my products", for a genuine unit. Signed in: an optional opened date and the button. Guests: a way to
 * sign in that comes back here; the answer above is kept for the round trip, so the code is not checked again.
 */
function Keep({ result, code, onReport }: { result: VerifyKnown; code: string; onReport: () => void }) {
  const { user, ready, t } = useStore();
  const mine = useApi(user ? `my-products:${user.id}` : null, () => api.myProducts());
  const [opened, setOpened] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<AuthUnit | null>(null);
  const dateId = useId();
  const here = verifyHref(code);
  const listed = mine.data?.items.find((item) => cleanCode(item.code) === code);
  const owned = added ?? listed ?? null;
  const months = result.pao_months;

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (opened && opened > todayForInput()) return setError(t("aut_opened_invalid"));
    setBusy(true);
    setError(null);
    try {
      const unit = await api.registerUnit(displayCode(code), opened || null);
      setAdded(unit);
      amendStoredCheck(code, { ...unit, registered: true, registered_by_you: true });
      mine.reload();
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      setError(status === 409 ? t("vfy_keep_taken") : status === 404 ? t("vfy_keep_gone") : status === 422 && err instanceof Error ? err.message : t("vfy_keep_failed"));
    } finally {
      setBusy(false);
    }
  };

  let body: ReactNode;
  if (!ready || (user && mine.loading && !mine.data && !added)) {
    body = <p className="vfy-muted">{t("loading")}…</p>;
  } else if (!user) {
    body = (
      <>
        <p>{t("vfy_keep_guest")}</p>
        <div className="vfy-actions">
          <Go className="button button--dark" href={`/account/login?next=${encodeURIComponent(here)}`}>
            {t("sign_in")} <span>↗</span>
          </Go>
          <Go className="vfy-link" href={`/account/register?next=${encodeURIComponent(here)}`}>
            {t("create_account")}
          </Go>
        </div>
      </>
    );
  } else if (owned) {
    body = (
      <>
        <p className="vfy-keep__done">{t(added ? "vfy_keep_added" : "vfy_keep_done")}</p>
        <Freshness unit={owned} />
        <Go className="vfy-link" href={MY_PRODUCTS_ROUTE}>
          {t("aut_title")} ↗
        </Go>
      </>
    );
  } else if (result.registered && !result.registered_by_you) {
    // Registered, and not in this shopper's list: it belongs to someone else's account.
    body = (
      <p>
        {t("vfy_keep_taken")}{" "}
        <button type="button" className="vfy-link" onClick={onReport}>
          {t("vfy_report_cta")}
        </button>
      </p>
    );
  } else {
    body = (
      <form onSubmit={add} noValidate>
        <p>{months ? t("vfy_keep_body_pao", { months }) : t("vfy_keep_body")}</p>
        <label className="vfy-field" htmlFor={dateId}>
          {t("vfy_opened_label")}
          <input id={dateId} type="date" value={opened} max={todayForInput()} onChange={(event) => setOpened(event.target.value)} />
        </label>
        <FormMessage message={error} tone="error" />
        <button className="button button--dark" disabled={busy}>
          {busy ? t("saving") : t("vfy_keep_cta")} <span>+</span>
        </button>
      </form>
    );
  }
  return (
    <section className="vfy-keep" aria-labelledby="vfy-keep-title">
      <h2 id="vfy-keep-title">{t("vfy_keep_title")}</h2>
      {body}
    </section>
  );
}

/** "Report it": where it was bought and what looks wrong, straight to the store's inbox. */
function Report({ code, open, onOpen, focusKey }: { code: string; open: boolean; onOpen: () => void; focusKey: number }) {
  const { user, t } = useStore();
  const [form, setForm] = useState({ code: displayCode(code), where_bought: "", details: "", name: "", email: "" });
  const [prefilledFor, setPrefilledFor] = useState<number | null>(null);
  const [status, setStatus] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  if (user && prefilledFor !== user.id) {
    setPrefilledFor(user.id);
    setForm((current) => ({ ...current, name: current.name || user.name, email: current.email || user.email }));
  }
  // "Report it" elsewhere on the page opens the form and brings it into view.
  useEffect(() => {
    if (!open || focusKey === 0) return;
    first.current?.scrollIntoView({ block: "center" });
    first.current?.focus({ preventScroll: true });
  }, [open, focusKey]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const body = { code: form.code.trim().slice(0, 40), where_bought: form.where_bought.trim(), details: form.details.trim(), name: form.name.trim(), email: form.email.trim() };
    if (body.where_bought.length < 2) return setStatus({ tone: "error", message: t("vfy_report_err_where") });
    if (!body.name) return setStatus({ tone: "error", message: t("err_name") });
    if (!EMAIL_RE.test(body.email)) return setStatus({ tone: "error", message: t("err_email") });
    setBusy(true);
    setStatus(null);
    try {
      await api.reportCounterfeit(body);
      setStatus({ tone: "success", message: `${t("vfy_report_sent_title")} ${t("vfy_report_sent_body")}` });
    } catch (err) {
      setStatus({ tone: "error", message: err instanceof ApiError && err.status === 422 && err.message ? err.message : t("vfy_report_failed") });
    } finally {
      setBusy(false);
    }
  };
  const set = (name: keyof typeof form) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [name]: event.target.value }));

  return (
    <section className="vfy-report" id="vfy-report" aria-labelledby="vfy-report-title">
      <h2 id="vfy-report-title">
        {open ? (
          t("vfy_report_title")
        ) : (
          <button type="button" className="vfy-report__toggle" aria-expanded={false} onClick={onOpen}>
            {t("vfy_report_link")} <span aria-hidden="true">+</span>
          </button>
        )}
      </h2>
      {open &&
        (status?.tone === "success" ? (
          <FormMessage message={status.message} tone="success" />
        ) : (
          <form onSubmit={submit} noValidate>
            <p>{t("vfy_report_intro")}</p>
            <label className="vfy-field">
              {t("vfy_report_where")}
              <input ref={first} value={form.where_bought} onChange={set("where_bought")} placeholder={t("vfy_report_where_ph")} maxLength={200} required />
            </label>
            <label className="vfy-field">
              {t("vfy_report_details")}
              <textarea value={form.details} onChange={set("details")} placeholder={t("vfy_report_details_ph")} maxLength={2000} rows={4} />
            </label>
            <label className="vfy-field">
              {t("vfy_report_code")}
              <input value={form.code} onChange={set("code")} dir="ltr" maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
            </label>
            <div className="vfy-report__who">
              <label className="vfy-field">
                {t("field_full_name")}
                <input value={form.name} onChange={set("name")} autoComplete="name" maxLength={120} required />
              </label>
              <label className="vfy-field">
                {t("field_email_address")}
                <input type="email" value={form.email} onChange={set("email")} autoComplete="email" dir="ltr" placeholder="you@example.com" required />
              </label>
            </div>
            <FormMessage message={status?.message ?? null} tone="error" />
            <button className="button button--dark" disabled={busy}>
              {busy ? t("sending") : t("vfy_report_send")} <span>↗</span>
            </button>
          </form>
        ))}
    </section>
  );
}

function Unavailable() {
  const { t } = useStore();
  return (
    <Answer tone="quiet" eyebrow={t("vfy_eyebrow")} title={t("vfy_off_title")}>
      <p>{t("vfy_off_body")}</p>
      <div className="vfy-actions">
        <Go className="button button--dark" href="/contact">
          {t("vfy_contact")} <span>↗</span>
        </Go>
        <Go className="vfy-link" href="/shop">
          {t("keep_browsing")}
        </Go>
      </div>
    </Answer>
  );
}

type Check = { kind: "checking" } | { kind: "done"; result: VerifyResult } | { kind: "off" } | { kind: "error"; message: string };

/** One code's page: asks once, then shows the answer. */
function Result({ code }: { code: string }) {
  const { ready, config, configFailed, t } = useStore();
  // The store's switch: known from the config; if the config cannot be read, the API itself answers (503 when off).
  const enabled = config ? config.flags.authenticity_enabled !== false : configFailed ? true : null;
  const [check, setCheck] = useState<Check>({ kind: "checking" });
  const [attempt, setAttempt] = useState(0);
  const [report, setReport] = useState({ open: false, focus: 0 });
  const shown = displayCode(code);

  useEffect(() => {
    // Waits for the session (so a signed-in shopper is counted as herself) and for the store's switch.
    if (!ready || enabled !== true) return;
    let live = true;
    // `checkOnce` asks the server at most once per code however often this effect runs.
    checkOnce(code).then(
      (result) => {
        if (live) setCheck({ kind: "done", result });
      },
      (error: unknown) => {
        if (!live) return;
        if (error instanceof ApiError && error.status === 503) setCheck({ kind: "off" });
        else setCheck({ kind: "error", message: error instanceof ApiError && error.status !== 0 && error.message ? error.message : "" });
      },
    );
    return () => {
      live = false;
    };
  }, [code, ready, enabled, attempt]);

  const openReport = () => setReport((current) => ({ open: true, focus: current.focus + 1 }));
  const retry = () => {
    forgetFailedCheck(code);
    setCheck({ kind: "checking" });
    setAttempt((value) => value + 1);
  };

  if (enabled === false || check.kind === "off") return <Unavailable />;
  if (check.kind === "error") {
    return (
      <Answer tone="quiet" eyebrow={`${t("vfy_eyebrow")} · ${shown}`} title={t("vfy_error_title")}>
        <p>{check.message || t("vfy_error_body")}</p>
        <div className="vfy-actions">
          <button type="button" className="button button--dark" onClick={retry}>
            {t("retry")} <span>↻</span>
          </button>
        </div>
      </Answer>
    );
  }
  if (check.kind === "checking") {
    return (
      <section className="vfy-answer vfy-answer--checking" role="status" aria-live="polite" aria-busy="true">
        <span className="vfy-spinner" aria-hidden="true" />
        <div>
          <p className="vfy-answer__eyebrow">
            {t("vfy_eyebrow")} · <bdi dir="ltr">{shown}</bdi>
          </p>
          <h1>{t("vfy_checking")}</h1>
        </div>
      </section>
    );
  }

  const result = check.result;
  const eyebrow = (label: string) => `${label} · ${displayCode(cleanCode(result.code)) || shown}`;
  const again = (
    <Go className="vfy-link" href={VERIFY_ROUTE}>
      {t("vfy_check_another")} ↗
    </Go>
  );

  if (result.status === "unknown") {
    const odd = lookalikes(code);
    return (
      <>
        <Answer tone="bad" eyebrow={eyebrow(t("vfy_unknown_eyebrow"))} title={t("vfy_unknown_title")}>
          <p>{t("vfy_unknown_body")}</p>
          {odd.length > 0 && <p>{t("vfy_code_lookalike", { characters: odd.join(", ") })}</p>}
          <div className="vfy-actions">
            <Go className="button button--dark" href={`${VERIFY_ROUTE}?code=${encodeURIComponent(shown)}`}>
              {t("retry")} <span>↗</span>
            </Go>
            <button type="button" className="vfy-link" onClick={openReport}>
              {t("vfy_report_cta")}
            </button>
          </div>
        </Answer>
        <Report code={code} open={report.open} onOpen={openReport} focusKey={report.focus} />
      </>
    );
  }

  if (result.status === "void") {
    return (
      <>
        <Answer tone="bad" eyebrow={eyebrow(t("vfy_void_eyebrow"))} title={t("vfy_void_title")}>
          <p>{t("vfy_void_body")}</p>
          <div className="vfy-actions">
            <Go className="button button--dark" href="/contact">
              {t("vfy_contact")} <span>↗</span>
            </Go>
            <button type="button" className="vfy-link" onClick={openReport}>
              {t("vfy_report_cta")}
            </button>
          </div>
        </Answer>
        <UnitCard unit={result} heading={t("vfy_issued_for")} />
        <Report code={code} open={report.open} onOpen={openReport} focusKey={report.focus} />
        <p className="vfy-more">{again}</p>
      </>
    );
  }

  if (result.status === "suspicious") {
    return (
      <>
        <Answer tone="warn" eyebrow={eyebrow(t("vfy_suspicious_eyebrow"))} title={t("vfy_suspicious_title")}>
          <p>{t("vfy_suspicious_body", { people: result.people })}</p>
          <p>
            <b>{t("vfy_suspicious_advice")}</b>
          </p>
          <div className="vfy-actions">
            <button type="button" className="button button--dark" onClick={openReport}>
              {t("vfy_report_cta")} <span>↓</span>
            </button>
          </div>
        </Answer>
        <Report code={code} open onOpen={openReport} focusKey={report.focus} />
        <UnitCard unit={result} heading={t("vfy_issued_for")} />
        <p className="vfy-more">{again}</p>
      </>
    );
  }

  const expired = result.batch.expired;
  return (
    <>
      <Answer tone="ok" eyebrow={eyebrow(t("vfy_genuine_eyebrow"))} title={t("vfy_genuine_title")}>
        <p>{t("vfy_genuine_body")}</p>
      </Answer>
      {expired && (
        <section className="vfy-expired" role="note">
          <b>{t("vfy_expired_title")}</b>
          <ExpiredBody unit={result} />
        </section>
      )}
      <UnitCard unit={result} />
      <Checks result={result} onReport={openReport} />
      <Keep result={result} code={code} onReport={openReport} />
      <Report code={code} open={report.open} onOpen={openReport} focusKey={report.focus} />
      <p className="vfy-more">{again}</p>
    </>
  );
}

function ExpiredBody({ unit }: { unit: AuthUnit }) {
  const { t, date } = useStore();
  return <span>{unit.batch.expires_on ? t("vfy_expired_body", { date: date(unit.batch.expires_on, DAY) }) : t("vfy_expired_body_plain")}</span>;
}

/** /verify: type the code printed beside the QR code. Nothing is checked until the form is sent. */
function Entry() {
  const { config, t } = useStore();
  const router = useRouter();
  const params = useSearchParams();
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState({ open: false, focus: 0 });
  // "Try again" from a code that was not recognised brings it back here to be corrected.
  const value = typed ?? formatTyped(params.get("code") ?? "");
  const inputId = useId();
  const off = config ? config.flags.authenticity_enabled === false : false;
  if (off) return <Unavailable />;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const clean = cleanCode(value);
    if (clean.length !== CODE_LENGTH) return setError(t("vfy_code_incomplete", { count: CODE_LENGTH }));
    setError(null);
    router.push(verifyHref(clean));
  };
  const openReport = () => setReport((current) => ({ open: true, focus: current.focus + 1 }));
  return (
    <>
      <section className="vfy-entry">
        <p className="vfy-answer__eyebrow">{t("vfy_eyebrow")}</p>
        <h1>{t("vfy_entry_title")}</h1>
        <p>{t("vfy_entry_intro")}</p>
        <form onSubmit={submit} noValidate>
          <label className="vfy-field" htmlFor={inputId}>
            {t("vfy_code_field")}
          </label>
          <div className="vfy-entry__row">
            <input
              id={inputId}
              className="vfy-code"
              value={value}
              onChange={(event) => {
                setTyped(formatTyped(event.target.value));
                setError(null);
              }}
              placeholder="XXXX-XXXX-XXXX"
              dir="ltr"
              inputMode="text"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={CODE_LENGTH + 6}
              aria-describedby={`${inputId}-note`}
              aria-invalid={error ? true : undefined}
              required
            />
            <button className="button button--dark">
              {t("vfy_check_cta")} <span>↗</span>
            </button>
          </div>
          <FormMessage message={error} tone="error" />
          <p className="vfy-muted" id={`${inputId}-note`}>
            {t("vfy_counted")}
          </p>
        </form>
      </section>
      <section className="vfy-what" aria-labelledby="vfy-what-title">
        <h2 id="vfy-what-title">{t("vfy_what_title")}</h2>
        <ul>
          <li>{t("vfy_what_1")}</li>
          <li>{t("vfy_what_2")}</li>
        </ul>
      </section>
      <Report code="" open={report.open} onOpen={openReport} focusKey={report.focus} />
    </>
  );
}

export default function VerifyPage({ code = "" }: { code?: string }) {
  const { config, t } = useStore();
  const clean = cleanCode(safeDecode(code));
  useEffect(() => {
    track("page_view", { title: document.title });
  }, [clean]);
  return (
    <div className="vfy-shell">
      <PagePrefs />
      <header className="vfy-head">
        <Go href="/" className="wordmark with-mark" aria-label={t("home_label")}>
          <BrandMark size={38} />
          <b className="wordmark-text">
            {config?.strings.wordmark ?? "KALI"}
            <span>{config?.strings.wordmark_sub ?? "COSMETICS"}</span>
          </b>
        </Go>
        <LanguageSelect compact />
      </header>
      <main className="vfy-page">
        {clean ? (
          <Result key={clean} code={clean} />
        ) : (
          <Suspense fallback={null}>
            <Entry />
          </Suspense>
        )}
      </main>
      <footer className="vfy-foot">
        {clean && <p>{t("vfy_counted")}</p>}
        <nav aria-label={t("vfy_foot_label")}>
          <Go href="/shop">{t("shop_all")}</Go>
          <Go href="/contact">{t("vfy_contact")}</Go>
          <Go href="/privacy">{t("vfy_privacy")}</Go>
        </nav>
      </footer>
    </div>
  );
}
