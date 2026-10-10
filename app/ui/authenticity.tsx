"use client";

/**
 * Authenticity outside the check itself (the check is app/ui/verify.tsx): whether the store has it switched on,
 * how a unit's freshness reads, and "My products" in the account (/account/products), where a signed-in shopper
 * keeps the units she registered, notes the day she opened each and sees when to finish it by.
 *
 * Nothing here checks a code: GET /account/products and its PATCH / DELETE are not counted as checks.
 */
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, mediaUrl, type AuthUnit, type FreshState } from "../lib/api";
import { useApi, useStore, type Translate } from "../lib/store";
import { MY_PRODUCTS_ROUTE, todayForInput, VERIFY_ROUTE } from "../lib/verify";
import { Async, EmptyState, FormMessage } from "./shared";
import "./authenticity.css";

export { MY_PRODUCTS_ROUTE, VERIFY_ROUTE };

/** true / false once the config says, null while it is not known yet. */
export function useAuthenticityState(): boolean | null {
  const { config } = useStore();
  return config ? config.flags.authenticity_enabled !== false : null;
}
/** True once the config says product verification is on (entry points stay hidden until then). */
export const useAuthenticityEnabled = () => useAuthenticityState() === true;

/** Batch and opened dates are calendar days (YYYY-MM-DD): shown as that day wherever the shopper is. */
export const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" };

/** "42 days left", "1 day left", "Use it by today", "3 days past its date". */
export function daysText(days: number, t: Translate): string {
  if (days < 0) return t(days === -1 ? "aut_days_past_one" : "aut_days_past", { count: -days });
  if (days === 0) return t("aut_days_today");
  return t(days === 1 ? "aut_days_left_one" : "aut_days_left", { count: days });
}

/** Fresh / Use soon / Past its date. */
export function FreshChip({ state }: { state: FreshState }) {
  const { t } = useStore();
  return <span className={`aut-chip aut-chip--${state}`}>{t(`aut_state_${state}`)}</span>;
}

/** The unit's picture: its shade's photo, else the product's, else the product's initial. */
export function UnitArt({ unit, className = "aut-art" }: { unit: Pick<AuthUnit, "product" | "variant">; className?: string }) {
  const image = unit.variant?.image_url ?? unit.product?.image_url ?? null;
  return (
    <span className={className} aria-hidden="true">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- media is served by the API host
        <img src={mediaUrl(image)} alt="" loading="lazy" />
      ) : (
        <span>{Array.from((unit.product?.name ?? "K").trim())[0]}</span>
      )}
    </span>
  );
}

/** The earliest day the server accepts as "opened" (six years back). */
const earliestOpened = () => new Date(Date.now() - 365 * 6 * 86400000).toISOString().slice(0, 10);

function UnitRow({ unit, busy, onSave, onRemove }: { unit: AuthUnit; busy: boolean; onSave: (opened: string | null) => Promise<string | null>; onRemove: () => Promise<string | null> }) {
  const { t, date } = useStore();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(unit.opened_on ?? "");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = unit.product?.name ?? t("aut_product_unnamed");
  const inputId = `aut-opened-${unit.code}`;
  const save = async (value: string | null) => {
    setError(null);
    const problem = await onSave(value);
    if (problem) setError(problem);
    else setEditing(false);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft || draft > todayForInput()) return setError(t("aut_opened_invalid"));
    void save(draft);
  };
  const remove = async () => {
    setError(null);
    const problem = await onRemove();
    if (problem) {
      setError(problem);
      setConfirming(false);
    }
  };
  return (
    <li className={unit.state ? `aut-unit aut-unit--${unit.state}` : "aut-unit"}>
      <UnitArt unit={unit} />
      <div className="aut-unit__main">
        <p className="aut-unit__status">
          {unit.state && <FreshChip state={unit.state} />}
          {unit.days_left !== null && <span>{daysText(unit.days_left, t)}</span>}
        </p>
        <h3>{unit.product ? <Link href={`/product/${unit.product.slug}`}>{name}</Link> : name}</h3>
        <p className="aut-unit__meta">
          {[unit.variant?.name, t("aut_batch", { batch: unit.batch.code })].filter(Boolean).join(" · ")} · <bdi dir="ltr">{unit.code}</bdi>
        </p>
        <p className="aut-unit__useby">{unit.use_by ? t("aut_use_by", { date: date(unit.use_by, DAY) }) : t("aut_no_date")}</p>
        <p className="aut-unit__opened">
          <span>{unit.opened_on ? t("aut_opened", { date: date(unit.opened_on, DAY) }) : t("aut_opened_none")}</span>
          {unit.pao_months ? <small>{t("aut_pao", { months: unit.pao_months })}</small> : null}
        </p>
        {editing ? (
          <form className="aut-edit" onSubmit={submit} noValidate>
            <label htmlFor={inputId}>{t("aut_opened_label")}</label>
            <input id={inputId} type="date" value={draft} min={earliestOpened()} max={todayForInput()} onChange={(event) => setDraft(event.target.value)} required />
            <div className="aut-edit__actions">
              <button className="aut-button" disabled={busy}>
                {busy ? t("saving") : t("aut_save")}
              </button>
              {unit.opened_on && (
                <button type="button" className="text-link" onClick={() => save(null)} disabled={busy}>
                  {t("aut_opened_clear")}
                </button>
              )}
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  setEditing(false);
                  setError(null);
                  setDraft(unit.opened_on ?? "");
                }}
              >
                {t("cancel")}
              </button>
            </div>
          </form>
        ) : (
          <div className="aut-unit__actions">
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setDraft(unit.opened_on ?? "");
                setEditing(true);
              }}
              disabled={busy}
            >
              {t(unit.opened_on ? "aut_change_opened" : "aut_set_opened")}
            </button>
            {confirming ? (
              <span className="aut-confirm" role="group" aria-label={t("aut_remove_title")}>
                <span>{t("aut_remove_title")}</span>
                <button type="button" className="text-link text-link--danger" onClick={remove} disabled={busy}>
                  {t("aut_remove_yes")}
                </button>
                <button type="button" className="text-link" onClick={() => setConfirming(false)}>
                  {t("keep")}
                </button>
              </span>
            ) : (
              <button type="button" className="text-link" onClick={() => setConfirming(true)} disabled={busy} aria-label={t("aut_remove_label", { name })}>
                {t("remove")}
              </button>
            )}
          </div>
        )}
        <FormMessage message={error} tone="error" />
      </div>
    </li>
  );
}

/** "My products" in the account area. */
export function MyProductsPage() {
  const { user, t, configFailed, retryConfig } = useStore();
  const enabled = useAuthenticityState();
  const list = useApi(user && enabled ? `my-products:${user.id}` : null, () => api.myProducts());
  const [busy, setBusy] = useState<string | null>(null);
  const off = enabled === false || list.error?.status === 503;

  /** Runs one change to a unit; resolves to what went wrong (in words), or null. */
  const run = async (code: string, action: () => Promise<unknown>, fallback: string) => {
    setBusy(code);
    try {
      await action();
      list.reload();
      return null;
    } catch (err) {
      return err instanceof Error && err.message ? err.message : fallback;
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="account-title">
        <p className="eyebrow">{t("aut_eyebrow")}</p>
        <h2>{t("aut_title")}</h2>
      </div>
      {off ? (
        <div className="state-block aut-off">
          <h2>{t("vfy_off_title")}</h2>
          <p>{t("vfy_off_body")}</p>
        </div>
      ) : enabled === null && configFailed ? (
        <div className="state-block state-block--error" role="alert">
          <p>{t("error_body")}</p>
          <button className="text-link" onClick={retryConfig}>
            {t("retry")}
          </button>
        </div>
      ) : (
        <Async resource={list}>
          {(data) =>
            data.items.length ? (
              <>
                <p className="aut-intro">{t("aut_intro")}</p>
                <ul className="aut-units">
                  {data.items.map((unit) => (
                    <UnitRow
                      key={unit.code}
                      unit={unit}
                      busy={busy === unit.code}
                      onSave={(opened) => run(unit.code, () => api.updateMyProduct(unit.code, opened), t("aut_save_failed"))}
                      onRemove={() => run(unit.code, () => api.removeMyProduct(unit.code), t("aut_remove_failed"))}
                    />
                  ))}
                </ul>
                <Link className="text-link" href={VERIFY_ROUTE}>
                  {t("aut_check_another")} ↗
                </Link>
              </>
            ) : (
              <EmptyState title={t("aut_empty_title")} body={t("aut_empty_body")} cta={t("aut_check")} href={VERIFY_ROUTE} />
            )
          }
        </Async>
      )}
    </>
  );
}
