"use client";

/**
 * WhatsApp on the website (backend/app/whatsapp.py).
 *
 * Chat: once the store has set its WhatsApp number, `/app/config` carries `flags.whatsapp_chat_enabled` and
 * `links.whatsapp.link` (https://wa.me/<digits>). Every entry point here opens that link in a new tab with a
 * message already written, and renders nothing while the flag is off or the link is missing: the product page,
 * an order (confirmation and detail), the contact page, the footer and a small floating button on the shop,
 * product and bag pages.
 *
 * Order updates: checkout asks for an optional phone number (for the courier) and, when
 * `flags.whatsapp_updates_enabled`, offers updates on WhatsApp (never ticked for the shopper).
 */
import type { ReactNode } from "react";
import type { Order } from "../lib/api";
import { useStore, type Translate } from "../lib/store";
import "./whatsapp.css";

export type WhatsAppChat = { link: string; prefill: string; productPrefill: string };

/** The store's chat link and prefilled messages, or null while there is no chat to open. */
export function useWhatsAppChat(): WhatsAppChat | null {
  const { config } = useStore();
  const details = config?.links.whatsapp;
  const link = details?.link;
  if (!config?.flags.whatsapp_chat_enabled || typeof link !== "string" || !/^https:\/\/wa\.me\/\d+$/.test(link)) return null;
  return { link, prefill: typeof details?.prefill === "string" ? details.prefill : "", productPrefill: typeof details?.product_prefill === "string" ? details.product_prefill : "" };
}

/** True when checkout may offer order updates on WhatsApp (the store has connected the WhatsApp API). */
export function useWhatsAppUpdates(): boolean {
  const { config } = useStore();
  return Boolean(config?.flags.whatsapp_updates_enabled);
}

/** The link that opens the chat with `text` already written. */
export const chatHref = (link: string, text: string) => (text ? `${link}?text=${encodeURIComponent(text)}` : link);

/** The message about a product: the store's template with the product's name and this page's own address. */
export function productText(chat: WhatsAppChat, product: { name: string; slug: string }): string {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const template = chat.productPrefill || chat.prefill;
  return template.replaceAll("{product}", product.name).replaceAll("{url}", `${origin}/product/${product.slug}`);
}

/** A speech bubble in line art. Deliberately not WhatsApp's logo. */
export function ChatIcon({ size = 18 }: { size?: number }) {
  return (
    <svg className="wac-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M5 4.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7.2L7.5 20v-3.5H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z" />
      <path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" />
    </svg>
  );
}

/** One link to the chat. `text` is the message to start with (the store's general greeting when omitted). */
export function WhatsAppLink({ text, className = "wac-link", children, label }: { text?: string; className?: string; children?: ReactNode; label?: string }) {
  const { t } = useStore();
  const chat = useWhatsAppChat();
  if (!chat) return null;
  return (
    <a className={className} href={chatHref(chat.link, text ?? chat.prefill)} target="_blank" rel="noopener" aria-label={label} title={t("wa_opens")}>
      {children ?? (
        <>
          <ChatIcon /> <span>{t("wa_chat")}</span>
        </>
      )}
    </a>
  );
}

/** "Ask about this product", under the buy button on a product page. */
export function WhatsAppProductLine({ product }: { product: { name: string; slug: string } }) {
  const { t } = useStore();
  const chat = useWhatsAppChat();
  if (!chat) return null;
  return (
    <p className="wac-line">
      <ChatIcon size={16} /> {t("wa_product_q")}{" "}
      <WhatsAppLink className="wac-line__link" text={productText(chat, product)}>
        {t("wa_ask_product")} ↗
      </WhatsAppLink>
    </p>
  );
}

/** "Ask about this order", naming the order number in the message. */
export function WhatsAppOrderLink({ number, className = "wac-link wac-link--order" }: { number: string; className?: string }) {
  const { t } = useStore();
  if (!useWhatsAppChat() || !number) return null;
  return (
    <WhatsAppLink className={className} text={t("wa_order_text", { number })}>
      <ChatIcon /> <span>{t("wa_ask_order")}</span>
    </WhatsAppLink>
  );
}

/** The contact page's WhatsApp row, under the email / form / stores list. */
export function WhatsAppContact() {
  const { t } = useStore();
  if (!useWhatsAppChat()) return null;
  return (
    <WhatsAppLink className="wac-contact">
      <span className="wac-contact__eyebrow">{t("wa_contact_eyebrow")}</span>
      <b>
        <ChatIcon size={20} /> {t("wa_chat")}
      </b>
      <small>{t("wa_contact_note")} ↗</small>
    </WhatsAppLink>
  );
}

/** The footer's link, in the Help column. */
export function WhatsAppFooterLink() {
  return <WhatsAppLink className="wac-footer" />;
}

/**
 * The small floating chat button on the shop, product and bag pages. It sits in the bottom corner at the end of
 * the line (right; left in Arabic), and moves up to stand above the "Ask Kali" launcher when the advisor is on.
 * The bag drawer, the advisor panel and toasts open over it.
 */
export function WhatsAppFloat({ product }: { product?: { name: string; slug: string } }) {
  const { t, config } = useStore();
  const chat = useWhatsAppChat();
  if (!chat) return null;
  const stacked = Boolean(config?.flags?.advisor_enabled);
  return (
    <WhatsAppLink className={stacked ? "wac-float wac-float--stacked" : "wac-float"} text={product ? productText(chat, product) : undefined} label={t("wa_chat")}>
      <ChatIcon size={20} />
      <span className="wac-float__label">{t("wa_chat")}</span>
    </WhatsAppLink>
  );
}

// ---------------------------------------------------------------------------------------------
// Checkout: the phone number and the order-updates opt-in
// ---------------------------------------------------------------------------------------------

const digitsIn = (value: string) => value.replace(/\D/g, "").length;

/** Why the phone field cannot be accepted, or null. `required`: checkout, where the courier needs the number;
 * otherwise empty is fine unless updates on WhatsApp were asked for. */
export function phoneProblem(phone: string, updates: boolean, t: Translate, required = false): string | null {
  const value = phone.trim();
  if (!value) return required ? t("err_phone_required") : updates ? t("wa_updates_need_phone") : null;
  const count = digitsIn(value);
  return count < 7 || count > 15 ? t(required ? "err_phone_invalid" : "wa_phone_invalid") : null;
}

/** The two checkout fields, for the form grid: the courier's phone number and "Send me order updates on WhatsApp". */
export function CheckoutPhone({
  phone,
  onPhone,
  updates,
  onUpdates,
  required = false,
  error = null,
}: {
  phone: string;
  onPhone: (value: string) => void;
  updates: boolean;
  onUpdates: (value: boolean) => void;
  /** Checkout for cash on delivery: the courier calls this number, so it must be given. */
  required?: boolean;
  error?: string | null;
}) {
  const { t } = useStore();
  const offered = useWhatsAppUpdates();
  if (required) {
    const described = ["wac-phone-hint", error ? "err-phone" : null].filter(Boolean).join(" ");
    return (
      <>
        <label className="span-2">
          {t("wa_phone_label_required")}
          <input type="tel" name="phone" inputMode="tel" autoComplete="tel" enterKeyHint="next" dir="ltr" maxLength={40} placeholder="0300 1234567" value={phone} onChange={(event) => onPhone(event.target.value)} required aria-invalid={error ? true : undefined} aria-describedby={described} />
          <small id="wac-phone-hint" className="field-hint">
            {t("wa_phone_courier_hint")}
          </small>
          {error && (
            <small id="err-phone" className="field-error">
              {error}
            </small>
          )}
        </label>
        {offered && (
          <label className="span-2 check wac-optin">
            <input type="checkbox" checked={updates} onChange={(event) => onUpdates(event.target.checked)} /> {t("wa_updates_opt")}
          </label>
        )}
      </>
    );
  }
  return (
    <>
      <label className="span-2">
        {t("wa_phone_label")}
        <input type="tel" inputMode="tel" autoComplete="tel" dir="ltr" maxLength={40} placeholder="+1 555 010 0199" value={phone} onChange={(event) => onPhone(event.target.value)} aria-describedby={offered ? "wac-phone-hint" : undefined} />
        {offered && (
          <small id="wac-phone-hint" className="field-hint">
            {t("wa_phone_hint")}
          </small>
        )}
      </label>
      {offered && (
        <label className="span-2 check wac-optin">
          <input type="checkbox" checked={updates} onChange={(event) => onUpdates(event.target.checked)} /> {t("wa_updates_opt")}
        </label>
      )}
    </>
  );
}

/** The order's phone number and, when the shopper asked for them, where its updates will arrive. */
export function OrderPhone({ order, className = "wac-order" }: { order: Pick<Order, "phone" | "whatsapp_opt_in">; className?: string }) {
  const { t } = useStore();
  if (!order.phone) return null;
  return (
    <div className={className}>
      <span className="wac-order__label">{t("wa_order_phone")}</span> <bdi dir="ltr">{order.phone}</bdi>
      {order.whatsapp_opt_in && <span className="wac-order__note">{t("wa_order_updates")}</span>}
    </div>
  );
}
