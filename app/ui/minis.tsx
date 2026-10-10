"use client";

/**
 * Minis, discovery sets and the credit they earn toward the full size (backend/app/minis.py).
 *
 * A mini names its full size (`mini_of`), a full size names its mini (`mini`), a set lists what is inside it
 * (`set_items`), and a mini or a set may carry `credit`: once the order is paid the shopper is emailed a one-use
 * code worth that much off the full size, valid `product.minis.credit_days` days. The credit is an ordinary
 * discount code, so it is spent through the bag's existing code box (POST /cart/codes).
 *
 * Here: the blocks on the product page, the collection page's title and intro, "My credits" in the account, and
 * the bag's prompt to apply a credit that counts toward something in it. (The "Mini" / "Set" label on product
 * cards is app/ui/mini-tag.tsx.)
 */
import Link from "next/link";
import { useState } from "react";
import { api, mediaUrl, type Cart, type Credit, type Product, type ProductRef } from "../lib/api";
import { useApi, useStore } from "../lib/store";
import { Async, EmptyState, FormMessage } from "./shared";
import "./minis.css";

export const MINIS_ROUTE = "/collections/minis-and-sets";
export const CREDITS_ROUTE = "/account/credits";
/** The API's shelves for these products (GET /products?collection=...). */
export const MINI_COLLECTIONS = ["minis", "sets", "minis-and-sets"];

/** Whether buying minis and sets earns credit right now, and for how many days it lasts (unknown until the config loads). */
export function useMinis(): { credit: boolean; days: number | null } {
  const { config } = useStore();
  const settings = config?.product.minis;
  return { credit: Boolean(config) && settings?.enabled !== false, days: typeof settings?.credit_days === "number" && settings.credit_days > 0 ? settings.credit_days : null };
}

/** A product's photo in brief, or its initial on a tinted square. */
function RefArt({ item }: { item: Pick<ProductRef, "name" | "image_url"> }) {
  return (
    <span className="mns-art" aria-hidden="true">
      {item.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- media is served by the API host
        <img src={mediaUrl(item.image_url)} alt="" loading="lazy" />
      ) : (
        <span>{Array.from(item.name.trim())[0] ?? ""}</span>
      )}
    </span>
  );
}

/** "Buy this and get $X toward the full size", with how it arrives and how long it lasts. */
function CreditNote({ amount, kind }: { amount: number; kind: "mini" | "set" }) {
  const { money, t } = useStore();
  const { credit, days } = useMinis();
  if (!credit || !(amount > 0)) return null;
  return (
    <p className="mns-note">
      <b>{t("mns_credit_title")}</b>
      <span>
        {t(kind === "set" ? "mns_credit_set" : "mns_credit_mini", { credit: money(amount) })} {days ? t("mns_credit_how", { days }) : t("mns_credit_how_plain")}
      </span>
    </p>
  );
}

/**
 * The product page's blocks. On a full size with a mini: "Try the mini first". On a mini: "Mini of {full size}" and
 * what buying it earns. On a set: what is inside it, and what buying it earns.
 */
export function MiniBlocks({ product }: { product: Product }) {
  const { money, t } = useStore();
  const { credit } = useMinis();
  const mini = product.mini?.active !== false ? product.mini : null;
  const full = product.mini_of ?? null;
  const inside = product.set_items ?? [];
  if (!mini && !full && !inside.length) return null;
  // "Mini of {name}" with the name as a link: the sentence is split around its placeholder.
  const [before, after = ""] = t("mns_mini_of", { name: "\u0000" }).split("\u0000");
  return (
    <div className="mns-blocks">
      {full && (
        <div className="mns-block">
          <p className="mns-of">
            {before}
            {full.active ? <Link href={`/product/${full.slug}`}>{full.name}</Link> : <b>{full.name}</b>}
            {after}
            {full.active && <span className="mns-of__price"> · {money(full.price)}</span>}
          </p>
          <CreditNote amount={product.credit ?? 0} kind="mini" />
        </div>
      )}
      {inside.length > 0 && (
        <section className="mns-block" aria-labelledby="mns-inside-title">
          <h2 id="mns-inside-title" className="mns-heading">
            {t("mns_inside_title")}
          </h2>
          <ul className="mns-inside">
            {inside.map((item) => {
              const body = (
                <>
                  <RefArt item={item} />
                  <span className="mns-item__copy">
                    <b>{item.name}</b>
                    {item.product_type && <small>{item.product_type}</small>}
                  </span>
                </>
              );
              return (
                <li key={item.id}>
                  {item.active ? (
                    <Link className="mns-item" href={`/product/${item.slug}`}>
                      {body}
                      <span className="mns-item__go" aria-hidden="true">
                        ↗
                      </span>
                    </Link>
                  ) : (
                    <span className="mns-item">{body}</span>
                  )}
                </li>
              );
            })}
          </ul>
          <CreditNote amount={product.credit ?? 0} kind="set" />
        </section>
      )}
      {mini && (
        <Link className="mns-try" href={`/product/${mini.slug}`}>
          <RefArt item={mini} />
          <span className="mns-item__copy">
            <span className="mns-heading">{t("mns_try_title")}</span>
            <b>{mini.name}</b>
            <small>{credit && mini.credit > 0 ? t("mns_try_credit", { price: money(mini.price), credit: money(mini.credit) }) : money(mini.price)}</small>
          </span>
          <span className="mns-item__go" aria-hidden="true">
            ↗
          </span>
        </Link>
      )}
    </div>
  );
}

/** The collection page's title for one of the minis shelves, or null for any other collection. */
export function useMinisTitle(collection: string | undefined): string | null {
  const { t } = useStore();
  if (!collection || !MINI_COLLECTIONS.includes(collection)) return null;
  return t(collection === "minis" ? "mns_title_minis" : collection === "sets" ? "mns_title_sets" : "mns_title_both");
}

/** The collection page's short intro: what the credit is, while the store offers it. */
export function useMinisIntro(): string {
  const { t } = useStore();
  const { credit, days } = useMinis();
  return credit ? `${t("mns_intro_credit")} ${days ? t("mns_credit_how", { days }) : t("mns_credit_how_plain")}` : t("mns_intro");
}

// ---------------------------------------------------------------------------------------------
// The shopper's credit: the account page, the overview card and the bag's prompt
// ---------------------------------------------------------------------------------------------

/** Whole days until a timestamp (the API's UTC; a bare timestamp means UTC), or null when there is none. */
function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const value = new Date(/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso) || !iso.includes("T") ? iso : `${iso}Z`).getTime();
  return Number.isNaN(value) ? null : Math.max(0, Math.ceil((value - Date.now()) / 86400000));
}

function CreditCard({ credit }: { credit: Credit }) {
  const { money, t, date } = useStore();
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const days = daysUntil(credit.expires_at);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(credit.code);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied(null), 2500);
  };
  return (
    <li className="mns-credit">
      <div className="mns-credit__head">
        <p className="mns-credit__amount">
          <b>{money(credit.amount)}</b>
          <span>{t("crd_card_eyebrow")}</span>
        </p>
        <p className="mns-credit__when">
          {credit.expires_at ? t("crd_expires", { date: date(credit.expires_at) }) : t("crd_no_expiry")}
          {days !== null && <small>{t(days === 1 ? "crd_days_left_one" : "crd_days_left", { count: days })}</small>}
        </p>
      </div>
      <div className="mns-credit__code">
        <span className="mns-credit__label">{t("crd_code_label")}</span>
        <code dir="ltr">{credit.code}</code>
        <button type="button" className="mns-credit__copy" onClick={copy} aria-label={t("crd_copy_label", { code: credit.code })}>
          {copied === "yes" ? t("crd_copied") : t("crd_copy")}
        </button>
        <span className="sr-only" role="status">
          {copied === "yes" ? t("crd_copied") : copied === "failed" ? t("crd_copy_failed") : ""}
        </span>
      </div>
      {copied === "failed" && <p className="mns-credit__hint">{t("crd_copy_failed")}</p>}
      <div className="mns-credit__for">
        <span className="mns-credit__label">{t("crd_good_for")}</span>
        {credit.products.length ? (
          <ul>
            {credit.products.map((product) => (
              <li key={product.id}>
                <Link className="mns-item" href={`/product/${product.slug}`}>
                  <RefArt item={product} />
                  <span className="mns-item__copy">
                    <b>{product.name}</b>
                    <small>{money(product.price)}</small>
                  </span>
                  <span className="mns-item__go" aria-hidden="true">
                    ↗
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mns-credit__hint">{t("crd_good_for_none")}</p>
        )}
      </div>
      {credit.order_number && (
        <p className="mns-credit__from">
          <Link href={`/account/orders/${credit.order_number}`}>{t("crd_from_order", { number: credit.order_number })}</Link>
        </p>
      )}
    </li>
  );
}

/** "My credits" in the account area (/account/credits). */
export function CreditsPage() {
  const { user, t } = useStore();
  const { credit, days } = useMinis();
  const credits = useApi(user ? `credits:${user.id}` : null, () => api.credits());
  return (
    <>
      <div className="account-title">
        <p className="eyebrow">{t("crd_eyebrow")}</p>
        <h2>{t("crd_title")}</h2>
      </div>
      <Async resource={credits}>
        {(data) =>
          data.credits.length ? (
            <>
              <p className="mns-how">{t("crd_how")}</p>
              <ul className="mns-credits">
                {data.credits.map((item) => (
                  <CreditCard key={item.code} credit={item} />
                ))}
              </ul>
              <Link className="text-link" href={MINIS_ROUTE}>
                {t("crd_shop_minis")} ↗
              </Link>
            </>
          ) : (
            <EmptyState title={t("crd_empty_title")} body={credit && days ? t("crd_empty_body", { days }) : t("crd_empty_body_off")} cta={t("crd_shop_minis")} href={MINIS_ROUTE} />
          )
        }
      </Async>
    </>
  );
}

/** On the account overview, only while there is credit to spend: how much, and the way to it. */
export function CreditsCard() {
  const { user, money, t, date } = useStore();
  const credits = useApi(user ? `credits:${user.id}` : null, () => api.credits());
  const list = credits.data?.credits ?? [];
  if (!user || !list.length) return null;
  const total = list.reduce((sum, item) => sum + item.amount, 0);
  const soonest = list.find((item) => item.expires_at);
  return (
    <section className="mns-card" aria-labelledby="mns-card-title">
      <div>
        <p className="eyebrow">{t("crd_card_eyebrow")}</p>
        <h3 id="mns-card-title">{t("crd_card_title", { amount: money(total) })}</h3>
        <p>{soonest?.expires_at ? t("crd_card_body_date", { date: date(soonest.expires_at) }) : t("crd_card_body")}</p>
      </div>
      <Link className="button button--dark" href={CREDITS_ROUTE}>
        {t("crd_card_cta")} <span>↗</span>
      </Link>
    </section>
  );
}

/** The products (not gift cards or memberships) in a bag. */
const productIds = (cart: Cart | null) => [...new Set((cart?.items ?? []).filter((line) => !line.kind || line.kind === "product").map((line) => line.product.id))].sort((a, b) => a - b);

/**
 * In the bag (drawer, bag page and checkout summary): when the signed-in shopper has unspent credit that counts
 * toward something in the bag and no promo code is applied, "You have $14 credit toward Glow Serum" with Apply.
 * Apply posts the credit's code like any other; the server's own words are shown if it refuses.
 */
export function CreditPrompt() {
  const { user, cart, applyCode, cartBusy, money, t } = useStore();
  const ids = productIds(cart);
  const wanted = Boolean(user) && ids.length > 0 && !cart?.discount_code;
  // Keyed by what is in the bag, so the list is read again when the bag changes (a credit may have been spent).
  const credits = useApi(wanted && user ? `credits:${user.id}:${ids.join(",")}` : null, () => api.credits());
  const [problem, setProblem] = useState<{ code: string; message: string } | null>(null);
  if (!wanted || !cart) return null;
  const found = (credits.data?.credits ?? []).find((item) => item.products.some((product) => ids.includes(product.id)));
  const target = found?.products.find((product) => ids.includes(product.id));
  if (!found || !target) return null;
  const apply = async () => {
    setProblem(null);
    const message = await applyCode(found.code);
    if (message) setProblem({ code: found.code, message });
  };
  return (
    <section className="mns-prompt" aria-label={t("crd_bag_eyebrow")}>
      <p className="mns-prompt__eyebrow">{t("crd_bag_eyebrow")}</p>
      <div className="mns-prompt__row">
        <p className="mns-prompt__text">{t("crd_bag_prompt", { amount: money(found.amount), name: target.name })}</p>
        <button type="button" className="mns-prompt__apply" onClick={apply} disabled={cartBusy}>
          {t("code_apply")}
        </button>
      </div>
      <FormMessage message={problem?.code === found.code ? problem.message : null} tone="error" />
    </section>
  );
}
