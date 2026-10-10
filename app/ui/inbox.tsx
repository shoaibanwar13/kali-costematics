"use client";

/**
 * The shopper's notification inbox: the header bell with its unread badge and dropdown preview, and the
 * full list at /account/inbox. Every push a shopper gets is also stored here (backend/app/notifications.py),
 * so the website shows the same history as the app. The unread count lives in the store, which polls it.
 */
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, mediaUrl, type InboxItem } from "../lib/api";
import { INTL_LOCALE } from "../lib/i18n";
import type { Locale } from "../lib/prefs";
import { useApi, useStore, type Translate } from "../lib/store";
import { Loading } from "./shared";

const KINDS = ["welcome", "orders", "back_in_stock", "rituals", "offers", "new_products", "announcement", "loyalty"];

function kindLabel(kind: string, t: Translate): string {
  return t(KINDS.includes(kind) ? `inbox_kind_${kind}` : "inbox_kind_other");
}

/** "Just now", "5 minutes ago", "yesterday", then a short date after a week. */
function relativeTime(iso: string, locale: Locale, t: Translate, date: (iso: string, options?: Intl.DateTimeFormatOptions) => string): string {
  // The API stores UTC and SQLite drops the offset; a bare timestamp means UTC.
  const value = new Date(/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso) || !iso.includes("T") ? iso : `${iso}Z`);
  if (Number.isNaN(value.getTime())) return "";
  const seconds = Math.round((Date.now() - value.getTime()) / 1000);
  if (seconds < 60) return t("inbox_just_now");
  const format = new Intl.RelativeTimeFormat(INTL_LOCALE[locale], { numeric: "auto" });
  if (seconds < 3600) return format.format(-Math.floor(seconds / 60), "minute");
  if (seconds < 86400) return format.format(-Math.floor(seconds / 3600), "hour");
  if (seconds < 604800) return format.format(-Math.floor(seconds / 86400), "day");
  return date(iso, { month: "short", day: "numeric", year: value.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

/** Line icons by kind (used when the notification has no image). */
function KindIcon({ kind }: { kind: string }) {
  const paths: Record<string, ReactNode> = {
    welcome: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />,
    orders: (
      <>
        <path d="M5 8h14l-1 12H6L5 8Z" />
        <path d="M9 8V6a3 3 0 0 1 6 0v2" />
      </>
    ),
    back_in_stock: (
      <>
        <path d="M4 12a8 8 0 0 1 14-5.3L20 9" />
        <path d="M20 4v5h-5" />
        <path d="M20 12a8 8 0 0 1-14 5.3L4 15" />
        <path d="M4 20v-5h5" />
      </>
    ),
    rituals: <path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11Z" />,
    offers: (
      <>
        <path d="M3 12V4h8l10 10-8 8L3 12Z" />
        <circle cx="7.5" cy="8.5" r="1.3" />
      </>
    ),
    new_products: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" />,
    announcement: (
      <>
        <path d="M4 10v4h3l7 4V6L7 10H4Z" />
        <path d="M17.5 9a4 4 0 0 1 0 6" />
      </>
    ),
    loyalty: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" />,
  };
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[kind] ?? <BellPath />}
    </svg>
  );
}

function BellPath() {
  return (
    <>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </>
  );
}

/**
 * One page of the inbox plus the actions on it. Reads are applied locally at once (the badge updates
 * immediately) and then confirmed by the server, whose unread count wins.
 */
function useInbox(limit: number) {
  const { user, inboxUnread, setInboxUnread } = useStore();
  const resource = useApi(user ? `inbox:${user.id}:${limit}` : null, () =>
    api.inbox(limit).then((body) => {
      setInboxUnread(body.unread);
      return body;
    }),
  );
  const [readIds, setReadIds] = useState<ReadonlySet<number>>(() => new Set());
  const items = resource.data?.items.map((item) => (!item.read && readIds.has(item.id) ? { ...item, read: true } : item));

  const markRead = (item: InboxItem) => {
    if (item.read) return;
    setReadIds((current) => new Set(current).add(item.id));
    setInboxUnread(inboxUnread - 1);
    api
      .markInboxRead({ ids: [item.id] })
      .then((body) => setInboxUnread(body.unread))
      .catch(() => undefined);
  };
  const markAll = () => {
    const ids = (items ?? []).map((item) => item.id);
    setReadIds((current) => new Set([...current, ...ids]));
    setInboxUnread(0);
    api
      .markInboxRead({ all: true })
      .then((body) => setInboxUnread(body.unread))
      .catch(() => resource.reload());
  };
  return { resource, items, unread: inboxUnread, markRead, markAll };
}

function InboxEntry({ item, onOpen }: { item: InboxItem; onOpen: (item: InboxItem) => void }) {
  const { t, locale, date } = useStore();
  const className = item.read ? "inbox-item" : "inbox-item inbox-item--unread";
  const content = (
    <>
      <span className={item.image_url ? "inbox-item__thumb" : "inbox-item__thumb inbox-item__thumb--icon"} aria-hidden="true">
        {item.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- media is served by the API host
          <img src={mediaUrl(item.image_url)} alt="" loading="lazy" />
        ) : (
          <KindIcon kind={item.kind} />
        )}
      </span>
      <span className="inbox-item__copy">
        <span className="inbox-item__meta">
          {!item.read && <span className="inbox-item__dot" aria-hidden="true" />}
          {!item.read && <span className="sr-only">{t("inbox_unread")}: </span>}
          <span>{kindLabel(item.kind, t)}</span>
          <span aria-hidden="true"> · </span>
          <time dateTime={item.created_at}>{relativeTime(item.created_at, locale, t, date)}</time>
        </span>
        <span className="inbox-item__title">{item.title}</span>
        <span className="inbox-item__body">{item.body}</span>
      </span>
    </>
  );
  const open = () => onOpen(item);
  if (item.route?.startsWith("https://")) {
    return (
      <a className={className} href={item.route} target="_blank" rel="noreferrer" onClick={open}>
        {content}
      </a>
    );
  }
  if (item.route) {
    return (
      <Link className={className} href={item.route} onClick={open}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" className={className} onClick={open}>
      {content}
    </button>
  );
}

function InboxList({ items, onOpen }: { items: InboxItem[]; onOpen: (item: InboxItem) => void }) {
  return (
    <ul className="inbox-list">
      {items.map((item) => (
        <li key={item.id}>
          <InboxEntry item={item} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );
}

function InboxEmpty() {
  const { t } = useStore();
  return (
    <div className="inbox-empty">
      <span className="inbox-empty__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
          <BellPath />
        </svg>
      </span>
      <p className="inbox-empty__title">{t("inbox_empty_title")}</p>
      <p>{t("inbox_empty_body")}</p>
    </div>
  );
}

function InboxFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useStore();
  return (
    <div className="inbox-empty" role="alert">
      <p>{t("inbox_error")}</p>
      <button type="button" className="text-link" onClick={onRetry}>
        {t("inbox_retry")}
      </button>
    </div>
  );
}

/** /account/inbox */
export function InboxPage() {
  const { t } = useStore();
  const { resource, items, unread, markRead, markAll } = useInbox(50);
  return (
    <>
      <div className="account-title">
        <p className="eyebrow">{t("inbox_eyebrow")}</p>
        <h2>{t("inbox_title")}</h2>
      </div>
      <div className="inbox-toolbar">
        <p aria-live="polite">{items?.length ? (unread > 0 ? t("inbox_unread_count", { count: unread }) : t("inbox_caught_up")) : t("inbox_intro")}</p>
        {unread > 0 && Boolean(items?.length) && (
          <button type="button" className="text-link" onClick={markAll}>
            {t("inbox_mark_all")}
          </button>
        )}
      </div>
      {items ? items.length ? <InboxList items={items} onOpen={markRead} /> : <InboxEmpty /> : resource.error ? <InboxFailed onRetry={resource.reload} /> : <Loading label={t("inbox_loading")} />}
    </>
  );
}

/** The dropdown under the bell: the latest few notifications, "Mark all as read" and a link to the page. */
function InboxPanel({ onClose }: { onClose: () => void }) {
  const { t } = useStore();
  const { resource, items, unread, markRead, markAll } = useInbox(6);
  const open = (item: InboxItem) => {
    markRead(item);
    onClose();
  };
  return (
    <div className="inbox-panel" id="inbox-panel" role="region" aria-label={t("inbox_title")}>
      <div className="inbox-panel__head">
        <p>
          {t("inbox_title")}
          {unread > 0 && <span> · {t("inbox_unread_count", { count: unread })}</span>}
        </p>
        {unread > 0 && Boolean(items?.length) && (
          <button type="button" className="inbox-panel__action" onClick={markAll}>
            {t("inbox_mark_all")}
          </button>
        )}
      </div>
      <div className="inbox-panel__body">
        {items ? items.length ? <InboxList items={items} onOpen={open} /> : <InboxEmpty /> : resource.error ? <InboxFailed onRetry={resource.reload} /> : <Loading label={t("inbox_loading")} />}
      </div>
      <Link className="inbox-panel__all" href="/account/inbox" onClick={onClose}>
        {t("inbox_view_all")} <span aria-hidden="true">↗</span>
      </Link>
    </div>
  );
}

/** Header bell for signed-in shoppers (guests see nothing). */
export function InboxBell() {
  const { user, t, inboxUnread } = useStore();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", escape);
    };
  }, [open]);
  if (!user) return null;
  return (
    <div className="inbox-bell" ref={wrapper}>
      <button
        ref={button}
        type="button"
        className="inbox-bell__button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls={open ? "inbox-panel" : undefined}
        aria-label={inboxUnread > 0 ? t("header_inbox_label", { count: inboxUnread }) : t("header_inbox_label_none")}
      >
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <BellPath />
        </svg>
        {inboxUnread > 0 && (
          <span className="inbox-bell__badge" aria-hidden="true">
            {inboxUnread > 9 ? "9+" : inboxUnread}
          </span>
        )}
      </button>
      {open && <InboxPanel onClose={() => setOpen(false)} />}
    </div>
  );
}
