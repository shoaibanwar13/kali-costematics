"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { track } from "../lib/analytics";
import { api, type ReturnOut, type ReturnReason } from "../lib/api";
import { useApi, useStore, type Translate } from "../lib/store";
import { Async, EmptyState, FormMessage, Loading } from "./shared";

export const RETURN_REASONS: { value: ReturnReason; label: string }[] = [
  { value: "wrong_shade", label: "Wrong shade" },
  { value: "damaged", label: "Arrived damaged" },
  { value: "not_as_described", label: "Not as described" },
  { value: "reaction", label: "Skin reaction" },
  { value: "changed_mind", label: "Changed my mind" },
  { value: "other", label: "Other" },
];
/** The reason in the shopper's language (unknown values from the API are shown as sent). */
const reasonLabel = (t: Translate, value: string) => {
  const known = RETURN_REASONS.find((reason) => reason.value === value);
  return known ? t(`return_reason_${known.value}`, known.label) : value;
};

const STATUSES: ReturnOut["status"][] = ["requested", "approved", "rejected", "received", "refunded", "cancelled"];
const statusLabel = (t: Translate, status: string) => (STATUSES.includes(status as ReturnOut["status"]) ? t(`return_status_${status}`) : status);

function detailHref(number: string, email?: string | null) {
  return `/account/returns?number=${encodeURIComponent(number)}${email ? `&email=${encodeURIComponent(email)}` : ""}`;
}

export function startReturnHref(orderNumber: string, email?: string | null) {
  return `/account/returns/new?order=${encodeURIComponent(orderNumber)}${email ? `&email=${encodeURIComponent(email)}` : ""}`;
}

/** Order line shade: hex values render as a swatch, "Default" is hidden. */
function Shade({ value }: { value: string }) {
  const { t } = useStore();
  if (!value || value === "Default") return null;
  if (value.startsWith("#"))
    return (
      <span className="shade-chip">
        <span style={{ background: value }} aria-hidden="true" /> {t("ret_shade_hex", { hex: value.toUpperCase() })}
      </span>
    );
  return <span className="shade-chip">{value}</span>;
}

/** Signed-in list of returns. */
export function ReturnsList() {
  const { user, t, date } = useStore();
  const returns = useApi(user ? `returns:${user.id}` : null, () => api.returns());
  return (
    <>
      <div className="account-title">
        <p className="eyebrow">{t("ret_eyebrow")}</p>
        <h2>{t("nav_returns")}</h2>
      </div>
      <Async resource={returns} loadingLabel={t("ret_loading_list")}>
        {(list) =>
          list.length ? (
            <div className="orders-table">
              <div className="orders-head">
                <span>{t("ret_col_return")}</span>
                <span>{t("col_date")}</span>
                <span>{t("col_status")}</span>
                <span>{t("col_order")}</span>
                <span />
              </div>
              {list.map((item) => (
                <Link href={detailHref(item.number)} key={item.number}>
                  <b>{item.number}</b>
                  <span>{date(item.created_at, { month: "short", day: "2-digit", year: "numeric" })}</span>
                  <i className={item.status === "refunded" ? "delivered" : ""}>{statusLabel(t, item.status)}</i>
                  <span>{item.order_number}</span>
                  <span>{t("view_link")}</span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState title={t("returns_empty_title", "No returns")} body={t("returns_empty_body", "Start a return from any shipped order within 30 days.")} cta={t("ret_view_orders")} href="/account/orders" />
          )
        }
      </Async>
    </>
  );
}

/** Guests: start a return from an order number + email, or look up an existing return. */
export function GuestReturns() {
  const { t } = useStore();
  const router = useRouter();
  const [order, setOrder] = useState("");
  const [email, setEmail] = useState("");
  const [rma, setRma] = useState("");
  const [rmaEmail, setRmaEmail] = useState("");
  return (
    <>
      <div className="account-title">
        <p className="eyebrow">{t("ret_eyebrow")}</p>
        <h2>{t("ret_start")}</h2>
      </div>
      <form
        className="contact-form lookup-form"
        onSubmit={(event) => {
          event.preventDefault();
          router.push(startReturnHref(order.trim().toUpperCase(), email.trim()));
        }}
      >
        <label>
          {t("field_order_number")}
          <input placeholder="KALI-12345" value={order} onChange={(e) => setOrder(e.target.value)} required minLength={4} />
        </label>
        <label>
          {t("field_checkout_contact")}
          <input placeholder={t("ph_contact")} dir="ltr" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} required minLength={3} />
        </label>
        <button className="button button--dark">
          {t("ret_continue")} <span>↗</span>
        </button>
      </form>
      <div className="account-title account-title--sub">
        <p className="eyebrow">{t("ret_already")}</p>
      </div>
      <form
        className="contact-form lookup-form"
        onSubmit={(event) => {
          event.preventDefault();
          router.push(detailHref(rma.trim().toUpperCase(), rmaEmail.trim()));
        }}
      >
        <label>
          {t("ret_field_number")}
          <input placeholder="RMA-XXXXXXXX" value={rma} onChange={(e) => setRma(e.target.value)} required minLength={4} />
        </label>
        <label>
          {t("ret_field_email")}
          <input type="email" autoComplete="email" placeholder="you@example.com" value={rmaEmail} onChange={(e) => setRmaEmail(e.target.value)} required />
        </label>
        <button className="button button--dark">
          {t("ret_check_status")} <span>↗</span>
        </button>
      </form>
      <p className="lookup-note">
        {t("lookup_have_account")} <Link href="/account/login?next=/account/returns">{t("sign_in")}</Link> {t("ret_every_return")}
      </p>
    </>
  );
}

export function ReturnForm({ orderNumber, email }: { orderNumber: string; email?: string | null }) {
  const { money, t, date } = useStore();
  const eligibility = useApi(`eligibility:${orderNumber}:${email ?? ""}`, () => api.returnEligibility(orderNumber, email));
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [reasons, setReasons] = useState<Record<number, ReturnReason | "">>({});
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<ReturnOut | null>(null);
  const back = email ? `/account/orders/${encodeURIComponent(orderNumber)}?email=${encodeURIComponent(email)}` : `/account/orders/${encodeURIComponent(orderNumber)}`;

  if (created)
    return (
      <>
        <div className="account-title">
          <p className="eyebrow">{t("ret_eyebrow_number", { number: created.number })}</p>
          <h2>{t("ret_requested_title")}</h2>
        </div>
        <div className="return-done">
          <p>{t("ret_number_is", { number: created.number, email: created.email })}</p>
          <ol>
            <li>{t("ret_step_1")}</li>
            <li>{t("ret_step_2")}</li>
            <li>{t("ret_step_3")}</li>
          </ol>
          <div className="button-row">
            <Link className="button button--dark" href={detailHref(created.number, email ? created.email : null)}>
              {t("ret_view_return")} <span>↗</span>
            </Link>
            <Link className="text-link" href={back}>
              {t("ret_back_to_order")}
            </Link>
          </div>
        </div>
      </>
    );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const data = eligibility.data;
    if (!data) return;
    const items = data.items
      .filter((item) => (quantities[item.order_item_id] ?? 0) > 0)
      .map((item) => ({ order_item_id: item.order_item_id, quantity: quantities[item.order_item_id], reason: reasons[item.order_item_id] }));
    if (!items.length) return setError(t("ret_err_choose_item"));
    if (items.some((item) => !item.reason)) return setError(t("ret_err_choose_reason"));
    setBusy(true);
    setError(null);
    try {
      const result = await api.createReturn({
        order_number: data.order_number,
        email: email || null,
        items: items.map((item) => ({ ...item, reason: item.reason as ReturnReason })),
        notes: notes.trim() || null,
      });
      track("return_request", { items: items.length, units: items.reduce((sum, item) => sum + item.quantity, 0) });
      setCreated(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("ret_err_start"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Link className="back-link" href={back}>
        {t("ret_back_to_order_link")}
      </Link>
      <div className="account-title">
        <p className="eyebrow">{t("ret_order_eyebrow", { number: orderNumber })}</p>
        <h2>{t("ret_start")}</h2>
      </div>
      {eligibility.error?.status === 404 ? (
        <EmptyState title={t("order_not_found")} body={t("order_not_found_guest")} cta={t("retry")} href="/account/returns" />
      ) : (
        <Async resource={eligibility} loadingLabel={t("ret_checking")}>
          {(data) =>
            !data.eligible ? (
              <div className="state-block">
                <h2>{t("ret_not_returnable")}</h2>
                <p>{data.reason ?? t("ret_opens_on_ship")}</p>
                <Link className="text-link" href="/returns">
                  {t("ret_read_policy")}
                </Link>
              </div>
            ) : (
              <form className="return-form" onSubmit={submit} noValidate>
                <p className="secure-note">
                  {data.deadline
                    ? t("ret_window_until", { days: data.window_days, date: date(data.deadline, { month: "long", day: "numeric", year: "numeric" }) })
                    : t("ret_window", { days: data.window_days })}
                </p>
                <fieldset>
                  <legend>{t("ret_items")}</legend>
                  {data.items.map((item) => {
                    const quantity = quantities[item.order_item_id] ?? 0;
                    const disabled = item.returnable <= 0;
                    return (
                      <div className={disabled ? "return-item return-item--disabled" : "return-item"} key={item.order_item_id}>
                        <div>
                          <h3>{item.product_name}</h3>
                          <p>
                            <Shade value={item.shade} /> {money(item.unit_price)} · {t("ret_bought", { count: item.purchased })}
                            {disabled ? ` · ${t("ret_already_returned")}` : ""}
                          </p>
                        </div>
                        <label>
                          {t("qty_label")}
                          <select
                            value={quantity}
                            disabled={disabled}
                            onChange={(e) => setQuantities((current) => ({ ...current, [item.order_item_id]: Number(e.target.value) }))}
                          >
                            {Array.from({ length: item.returnable + 1 }, (_, n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          {t("ret_reason")}
                          <select
                            value={reasons[item.order_item_id] ?? ""}
                            disabled={disabled || quantity === 0}
                            onChange={(e) => setReasons((current) => ({ ...current, [item.order_item_id]: e.target.value as ReturnReason }))}
                            required={quantity > 0}
                          >
                            <option value="">{t("ret_choose_reason")}</option>
                            {RETURN_REASONS.map((reason) => (
                              <option key={reason.value} value={reason.value}>
                                {reasonLabel(t, reason.value)}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    );
                  })}
                </fieldset>
                <label className="return-notes">
                  {t("ret_notes")}
                  <textarea rows={4} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("ret_notes_placeholder")} />
                </label>
                <FormMessage message={error} tone="error" />
                <button className="button button--dark" disabled={busy}>
                  {busy ? t("sending") : t("ret_request")} <span>↗</span>
                </button>
              </form>
            )
          }
        </Async>
      )}
    </>
  );
}

export function ReturnDetail({ number, email }: { number: string; email?: string | null }) {
  const { user, money, t, date } = useStore();
  const item = useApi(`return:${number}:${email ?? ""}`, () => api.getReturn(number, email));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.cancelReturn(number, email);
      item.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("ret_err_cancel"));
    } finally {
      setBusy(false);
    }
  };
  const back = "/account/returns";
  if (item.error?.status === 404 || item.error?.status === 403)
    return (
      <>
        <Link className="back-link" href={back}>
          {t("ret_returns_link")}
        </Link>
        <EmptyState title={t("ret_not_found")} body={t("ret_not_found_body")} cta={t("retry")} href="/account/returns" />
      </>
    );
  return (
    <>
      <Link className="back-link" href={back}>
        {t(user ? "ret_all_returns" : "ret_returns_link")}
      </Link>
      <Async resource={item} loadingLabel={t("ret_loading")}>
        {(data) => (
          <>
            <div className="account-title">
              <p className="eyebrow">{t("ret_detail_eyebrow", { number: data.number, order: data.order_number, date: date(data.created_at, { month: "short", day: "2-digit", year: "numeric" }) })}</p>
              <h2>{statusLabel(t, data.status)}.</h2>
            </div>
            <div className="order-products">
              {data.items.map((line) => (
                <div className="mini-product" key={line.order_item_id}>
                  <div>
                    <h3>{line.product_name}</h3>
                    <p>
                      <Shade value={line.shade} /> {t("qty", { count: line.quantity })} · {reasonLabel(t, line.reason)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <div className="order-meta">
              <div>
                <span>{t("col_status")}</span>
                <p>{statusLabel(t, data.status)}</p>
              </div>
              {data.notes && (
                <div>
                  <span>{t("ret_your_notes")}</span>
                  <p>{data.notes}</p>
                </div>
              )}
              {(data.resolution_note || data.refund !== null) && (
                <div>
                  <span>{t("ret_resolution")}</span>
                  <p>
                    {data.resolution_note}
                    {data.refund !== null && (
                      <>
                        {data.resolution_note ? <br /> : null}
                        {t("ret_refund", { amount: money(data.refund) })}
                      </>
                    )}
                  </p>
                </div>
              )}
            </div>
            <FormMessage message={error} tone="error" />
            {data.status === "requested" && (
              <div className="button-row return-actions">
                <button className="text-link" onClick={cancel} disabled={busy}>
                  {busy ? t("ret_cancelling") : t("ret_cancel")}
                </button>
              </div>
            )}
          </>
        )}
      </Async>
    </>
  );
}

/** "Start a return" on an order page, shown only when the order is inside its return window. */
export function ReturnCta({ number, email }: { number: string; email?: string | null }) {
  const { t, date } = useStore();
  const eligibility = useApi(`eligibility:${number}:${email ?? ""}`, () => api.returnEligibility(number, email));
  if (eligibility.loading && !eligibility.data) return <Loading label={t("ret_checking_returns")} />;
  const data = eligibility.data;
  if (!data) return null;
  if (!data.eligible) return data.reason ? <p className="return-note">{data.reason}</p> : null;
  return (
    <div className="return-cta">
      <p>{data.deadline ? t("ret_cta_until", { date: date(data.deadline, { month: "long", day: "numeric" }) }) : t("ret_cta")}</p>
      <Link className="button button--dark" href={startReturnHref(number, email)}>
        {t("ret_start")} <span>↗</span>
      </Link>
    </div>
  );
}
