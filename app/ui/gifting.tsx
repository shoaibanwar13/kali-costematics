"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, type CartLine, type GiftCardOptions } from "../lib/api";
import { useApi, useStore, type Translate } from "../lib/store";
import { labelledOption, optionLine } from "../lib/wear";
import { ErrorState, FormMessage, Loading, ProductArt, shadeName } from "./shared";

/**
 * Gift cards (an e-gift card emailed to the recipient, or a printed card posted with the order) and the paid
 * VIP membership. Both are bought through the bag like anything else; the API creates each card when the
 * order is placed and switches it on (and emails it) once the order is paid. Bag lines for them are drawn by
 * LineArt / lineHref / lineDetail below, which every bag view uses.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MESSAGE_MAX = 300;

// ---------------------------------------------------------------------------------------------
// Bag lines
// ---------------------------------------------------------------------------------------------

/** The page a bag line links to: the product, or the gift card / membership page. */
export function lineHref(line: CartLine): string {
  if (line.kind === "gift_card") return "/gift-cards";
  if (line.kind === "membership") return "/vip";
  return `/product/${line.product.slug}`;
}

/**
 * The second line under a bag item's name: its shade (a size reads "Size: 2.6", a bag or jewellery colour
 * "Colour: Gold"), who a gift card is for, or the membership length.
 */
export function lineDetail(line: CartLine, t: Translate): string {
  if (line.kind === "gift_card" && line.gift_card) {
    const name = line.gift_card.recipient_name || t("gift_someone");
    return line.gift_card.format === "digital" ? t("gift_line_digital", { name }) : t("gift_line_physical", { name });
  }
  if (line.kind === "membership") return t("vip_line_year");
  if (labelledOption(line.product, line.shade)) return optionLine(line.product, line.shade, t);
  return shadeName(line.product, line.shade);
}

/** A bag line's picture: the product, a small gift card, or the VIP card. */
export function LineArt({ line }: { line: CartLine }) {
  const { money } = useStore();
  if (line.kind === "gift_card") return <CardFace className="card-face--line" amount={money(line.unit_price ?? line.line_total)} />;
  if (line.kind === "membership") return <CardFace className="card-face--line card-face--vip" label="VIP" />;
  return <ProductArt product={line.product} />;
}

/** The Kali card itself: plum, the wordmark, and the amount (or "VIP"). Decorative. */
function CardFace({ amount, label, to, className = "" }: { amount?: string; label?: string; to?: string; className?: string }) {
  return (
    <div className={`card-face ${className}`} aria-hidden="true">
      <span className="card-face__mark">KALI</span>
      <span className="card-face__sub">COSMETICS</span>
      {to && <span className="card-face__to">{to}</span>}
      <b className="card-face__value">{label ?? amount}</b>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Gift cards
// ---------------------------------------------------------------------------------------------

type Format = "digital" | "physical";

export function GiftCardsPage() {
  const { t } = useStore();
  const options = useApi("gift-card-options", () => api.giftCardOptions());
  if (!options.data) return <main className="gift-page">{options.error ? <ErrorState error={options.error} onRetry={options.reload} /> : <Loading label={t("gift_loading")} />}</main>;
  if (!options.data.enabled || (!options.data.digital && !options.data.physical)) {
    return (
      <main className="gift-page">
        <section className="page-hero page-hero--compact">
          <p className="eyebrow">{t("gift_eyebrow")}</p>
          <h1>{t("gift_unavailable_title")}</h1>
          <p>{t("gift_unavailable_body")}</p>
        </section>
      </main>
    );
  }
  return <GiftCardShop options={options.data} />;
}

function GiftCardShop({ options }: { options: GiftCardOptions }) {
  const { t, money, user, config, addGiftCard, cartBusy } = useStore();
  const digitalOk = options.digital;
  const physicalOk = options.physical && options.physical_in_stock;
  const [format, setFormat] = useState<Format>(digitalOk ? "digital" : "physical");
  const [preset, setPreset] = useState<number | null>(options.amounts[1] ?? options.amounts[0] ?? null);
  const [custom, setCustom] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [senderName, setSenderName] = useState(user?.name ?? "");
  const [message, setMessage] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  const customValue = custom.trim() ? Number(custom) : null;
  const amount = customValue ?? preset;
  const cardPayments = Boolean(config?.flags.stripe_enabled);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setAdded(false);
    if (amount === null || !Number.isFinite(amount)) return setError(t("gift_err_amount"));
    if (!Number.isInteger(amount)) return setError(t("gift_err_whole"));
    if (!options.amounts.includes(amount) && (amount < options.min || amount > options.max)) {
      return setError(t("gift_err_range", { min: money(options.min), max: money(options.max) }));
    }
    if (!recipientName.trim() || !senderName.trim()) return setError(t("gift_err_names"));
    if (format === "digital" && !EMAIL_RE.test(recipientEmail.trim())) return setError(t("gift_err_email"));
    const problem = await addGiftCard({
      format,
      amount,
      quantity,
      recipient_name: recipientName.trim(),
      recipient_email: format === "digital" ? recipientEmail.trim() : recipientEmail.trim() || null,
      sender_name: senderName.trim(),
      message: message.trim() || null,
    });
    if (problem) return setError(problem);
    setAdded(true);
    setRecipientName("");
    setRecipientEmail("");
    setMessage("");
    setQuantity(1);
  };

  return (
    <main className="gift-page">
      <section className="gift-hero">
        <div className="gift-hero__copy">
          <p className="eyebrow">{t("gift_eyebrow")}</p>
          <h1>{options.headline || t("gift_title")}</h1>
          <p>{options.description || t("gift_intro")}</p>
          <Link className="text-link" href="/gift-card">
            {t("gift_check_balance")}
          </Link>
        </div>
        <div className="gift-hero__card">
          <CardFace className="card-face--hero" amount={amount && Number.isFinite(amount) ? money(amount) : "—"} to={recipientName.trim() ? t("gift_card_to", { name: recipientName.trim() }) : undefined} />
        </div>
      </section>

      <form className="gift-form" onSubmit={submit} noValidate>
        <fieldset className="gift-formats">
          <legend>{t("gift_step_format")}</legend>
          {options.digital && (
            <label className={format === "digital" ? "gift-format gift-format--on" : "gift-format"}>
              <input type="radio" name="format" checked={format === "digital"} onChange={() => setFormat("digital")} />
              <b>{t("gift_format_digital")}</b>
              <small>{t("gift_format_digital_hint")}</small>
            </label>
          )}
          {options.physical && (
            <label className={`gift-format${format === "physical" ? " gift-format--on" : ""}${physicalOk ? "" : " gift-format--off"}`}>
              <input type="radio" name="format" checked={format === "physical"} onChange={() => setFormat("physical")} disabled={!physicalOk} />
              <b>{t("gift_format_physical")}</b>
              <small>{physicalOk ? (options.physical_ships_free ? t("gift_format_physical_hint_free") : t("gift_format_physical_hint")) : t("gift_format_sold_out")}</small>
            </label>
          )}
        </fieldset>

        <fieldset className="gift-amounts">
          <legend>{t("gift_step_amount")}</legend>
          <div className="gift-amounts__chips">
            {options.amounts.map((value) => (
              <button
                type="button"
                key={value}
                className={custom.trim() === "" && preset === value ? "gift-chip gift-chip--on" : "gift-chip"}
                aria-pressed={custom.trim() === "" && preset === value}
                onClick={() => {
                  setPreset(value);
                  setCustom("");
                }}
              >
                {money(value)}
              </button>
            ))}
          </div>
          {options.custom && (
            <label className="gift-custom">
              <span>{t("gift_custom_label", { min: money(options.min), max: money(options.max) })}</span>
              <input type="number" inputMode="numeric" min={options.min} max={options.max} step={1} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={t("gift_custom_placeholder")} />
            </label>
          )}
        </fieldset>

        <fieldset className="gift-people">
          <legend>{t("gift_step_details")}</legend>
          <label>
            {t("gift_recipient_name")}
            <input value={recipientName} onChange={(e) => setRecipientName(e.target.value)} maxLength={120} required autoComplete="off" />
          </label>
          <label>
            {format === "digital" ? t("gift_recipient_email") : t("gift_recipient_email_optional")}
            <input type="email" dir="ltr" value={recipientEmail} onChange={(e) => setRecipientEmail(e.target.value)} maxLength={255} required={format === "digital"} autoComplete="off" />
          </label>
          <label>
            {t("gift_sender_name")}
            <input value={senderName} onChange={(e) => setSenderName(e.target.value)} maxLength={120} required autoComplete="name" />
          </label>
          <label className="gift-message">
            {t("gift_message")}
            <textarea value={message} onChange={(e) => setMessage(e.target.value.slice(0, MESSAGE_MAX))} rows={3} maxLength={MESSAGE_MAX} placeholder={t("gift_message_placeholder")} />
            <small aria-live="polite">{t("gift_message_left", { count: MESSAGE_MAX - message.length })}</small>
          </label>
          <label className="gift-quantity">
            {t("gift_quantity")}
            <select value={quantity} onChange={(e) => setQuantity(Number(e.target.value))}>
              {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </fieldset>

        <p className="gift-note">
          {format === "digital" ? t("gift_note_digital") : t("gift_note_physical")}
          {format === "digital" && !cardPayments && ` ${t("gift_note_cod")}`}
        </p>
        <FormMessage message={error} tone="error" />
        {added && (
          <p className="form-message form-message--success" role="status">
            {t("gift_added")} <Link href="/cart">{t("gift_view_bag")}</Link>
          </p>
        )}
        <button className="button button--dark button--full" disabled={cartBusy}>
          {cartBusy ? t("adding") : t("gift_add", { amount: amount && Number.isFinite(amount) ? money(amount * quantity) : "" })} <span>↗</span>
        </button>
      </form>

      <section className="gift-how">
        <div>
          <h2>{t("gift_how_1_title")}</h2>
          <p>{t("gift_how_1_body")}</p>
        </div>
        <div>
          <h2>{t("gift_how_2_title")}</h2>
          <p>{t("gift_how_2_body")}</p>
        </div>
        <div>
          <h2>{t("gift_how_3_title")}</h2>
          <p>{options.expires_months ? t("gift_how_3_expires", { months: options.expires_months }) : t("gift_how_3_body")}</p>
        </div>
      </section>
    </main>
  );
}

// ---------------------------------------------------------------------------------------------
// VIP membership
// ---------------------------------------------------------------------------------------------

export function VipPage() {
  const { t, money, user, date, joinVip, cartBusy } = useStore();
  const router = useRouter();
  const plan = useApi("membership-plan", () => api.membership());
  const mine = useApi(user ? `membership:${user.id}` : null, () => api.myMembership());
  const [error, setError] = useState<string | null>(null);

  if (!plan.data) return <main className="vip-page">{plan.error ? <ErrorState error={plan.error} onRetry={plan.reload} /> : <Loading label={t("vip_loading")} />}</main>;
  const value = plan.data;
  const member = mine.data?.active ? mine.data : null;

  const join = async () => {
    setError(null);
    if (!user) return router.push("/account/login?next=/vip");
    const problem = await joinVip();
    if (problem) setError(problem);
  };

  return (
    <main className="vip-page">
      <section className="vip-hero">
        <div className="vip-hero__copy">
          <p className="eyebrow">{t("vip_eyebrow")}</p>
          <h1>{value.name}</h1>
          {value.tagline && <p className="vip-hero__tagline">{value.tagline}</p>}
          <p className="vip-hero__price">
            <b>{money(value.price)}</b> <span>{value.period_days === 365 ? t("vip_per_year") : t("vip_per_period", { days: value.period_days })}</span>
          </p>
          {!value.enabled ? (
            <p className="form-message">{t("vip_unavailable")}</p>
          ) : member ? (
            <div className="vip-status" role="status">
              <b>{t("vip_member_until", { date: date(member.ends_at ?? "") })}</b>
              <button className="button button--light" onClick={join} disabled={cartBusy}>
                {t("vip_extend")} <span>↗</span>
              </button>
            </div>
          ) : (
            <button className="button button--light" onClick={join} disabled={cartBusy}>
              {user ? t("vip_join", { price: money(value.price) }) : t("vip_join_signin")} <span>↗</span>
            </button>
          )}
          <FormMessage message={error} tone="error" />
        </div>
        <div className="vip-hero__card">
          <CardFace className="card-face--hero card-face--vip" label="VIP" to={member && user ? user.name : undefined} />
        </div>
      </section>

      <section className="vip-perks" aria-label={t("vip_perks_label")}>
        {value.perks.map((perk, index) => (
          <div key={perk} className="vip-perk">
            <span>{String(index + 1).padStart(2, "0")}</span>
            <p>{perk}</p>
          </div>
        ))}
      </section>

      <section className="vip-facts">
        <div>
          <h2>{t("vip_fact_1_title")}</h2>
          <p>{t("vip_fact_1_body", { percent: value.discount_percent })}</p>
        </div>
        <div>
          <h2>{t("vip_fact_2_title")}</h2>
          <p>{t("vip_fact_2_body", { multiplier: value.points_multiplier })}</p>
        </div>
        <div>
          <h2>{t("vip_fact_3_title")}</h2>
          <p>{value.period_days === 365 ? t("vip_fact_3_body_year") : t("vip_fact_3_body", { days: value.period_days })}</p>
        </div>
      </section>
      <p className="vip-more">
        <Link className="text-link" href="/rewards">
          {t("vip_rewards_link")}
        </Link>
      </p>
    </main>
  );
}
