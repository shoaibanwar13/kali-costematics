"use client";

import { useId, useState, type FormEvent } from "react";
import { api, ApiError, type GiftCardBalance as Balance } from "../lib/api";
import { useStore } from "../lib/store";
import { FormMessage } from "./shared";

/**
 * One input for promo codes and gift cards. The server works out which it is. Notices (e.g. "Spend
 * $26.00 more to use GLOW15.") come back on the cart and are shown under the field.
 */
export function CodeBox({ showApplied = false }: { showApplied?: boolean }) {
  const { cart, applyCode, removeCode, cartBusy, money, t } = useStore();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  if (!cart) return null;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = code.trim();
    if (!value) return;
    setError(null);
    const problem = await applyCode(value);
    if (problem) setError(problem);
    else setCode("");
  };
  return (
    <div className="code-box">
      <form onSubmit={submit}>
        <label htmlFor={`${id}-code`}>{t("code_label", "Promo code or gift card")}</label>
        <div>
          <input
            id={`${id}-code`}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder={t("code_placeholder", "Enter code")}
            aria-describedby={cart.notices?.length ? `${id}-notices` : undefined}
          />
          <button disabled={cartBusy || !code.trim()}>{t("code_apply", "Apply")}</button>
        </div>
      </form>
      <FormMessage message={error} tone="error" />
      {cart.notices && cart.notices.length > 0 && (
        <ul className="code-notices" id={`${id}-notices`} aria-live="polite">
          {cart.notices.map((notice) => (
            <li key={notice}>{notice}</li>
          ))}
        </ul>
      )}
      {showApplied && (cart.discount_code || cart.gift_card_code) && (
        <ul className="code-applied">
          {cart.discount_code && (
            <li>
              <span>
                {cart.discount_code}
                {cart.discount ? ` · −${money(cart.discount)}` : ""}
              </span>
              <button className="remove" onClick={() => removeCode("discount")} disabled={cartBusy} aria-label={t("remove_code_label", { code: cart.discount_code })}>
                {t("remove")}
              </button>
            </li>
          )}
          {cart.gift_card_code && (
            <li>
              <span>
                {t("gift_card_masked", { code: cart.gift_card_code })}
                {cart.gift_card ? ` · −${money(cart.gift_card)}` : ""}
              </span>
              <button className="remove" onClick={() => removeCode("gift_card")} disabled={cartBusy} aria-label={t("remove_gift_card_label")}>
                {t("remove")}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

export function GiftCardPage() {
  const { money, t, date } = useStore();
  const [code, setCode] = useState("");
  const [result, setResult] = useState<Balance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.giftCardBalance(code.trim().toUpperCase()));
    } catch (err) {
      setError(err instanceof ApiError && err.status === 404 ? t("gift_card_not_found") : err instanceof Error ? err.message : t("err_generic"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="gift-card-page">
      <div className="page-hero page-hero--compact">
        <p className="eyebrow">{t("gift_card_eyebrow", "GIFT CARDS")}</p>
        <h1>{t("gift_card_title", "Check your balance")}</h1>
        <p>{t("gift_card_body", "Enter the code from your Kali gift card. You can spend it at checkout in the promo code field.")}</p>
      </div>
      <section className="gift-card-check">
        <form className="contact-form lookup-form" onSubmit={submit}>
          <label>
            {t("gift_card_code")}
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              required
              minLength={4}
            />
          </label>
          <button className="button button--dark" disabled={busy}>
            {busy ? t("gift_card_checking") : t("gift_card_check")} <span>↗</span>
          </button>
        </form>
        <FormMessage message={error} tone="error" />
        {result && (
          <div className="gift-card-result" role="status">
            <span>{t("gift_card_card", { code: result.code })}</span>
            <b>{money(result.balance)}</b>
            <small>
              {result.usable ? t("gift_card_ready") : t("gift_card_unusable")}
              {result.expires_at ? ` · ${t("gift_card_expires", { date: date(result.expires_at) })}` : ""}
            </small>
          </div>
        )}
      </section>
    </main>
  );
}
