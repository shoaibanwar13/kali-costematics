"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { adminFetch, formatDate, timeAgo, useAction, useAdminQuery } from "../lib/adminApi";
import { useUrlQuery } from "../ui/a-util";
import type { AdminPageProps } from "../ui/AdminApp";
import { Badge, Button, EmptyState, ErrorBanner, FormError, Loading, PageHeader, SearchInput, Tabs, Toolbar, useToast } from "../ui/kit";

type Message = { id: number; name: string; email: string; subject: string; message: string; status: string; created_at: string };
type Status = "new" | "open" | "resolved" | "spam";
type TabKey = Status | "all";

// The API's statuses (backend/app/admin.py ContactMessagePatch): new, open (read), resolved (replied/done), spam.
const STATUS: Record<Status, { label: string; tone: "warn" | "info" | "good" | "bad" }> = {
  new: { label: "New", tone: "warn" },
  open: { label: "Open", tone: "info" },
  resolved: { label: "Resolved", tone: "good" },
  spam: { label: "Spam", tone: "bad" },
};
const TABS: { key: TabKey; label: string }[] = [
  { key: "new", label: "New" },
  { key: "open", label: "Open" },
  { key: "resolved", label: "Resolved" },
  { key: "spam", label: "Spam" },
  { key: "all", label: "All" },
];
const LIMIT = 200;

function StatusBadge({ status }: { status: string }) {
  const known = STATUS[status as Status];
  return <Badge tone={known?.tone ?? "neutral"}>{known?.label ?? status}</Badge>;
}

function replyLink(message: Message): string {
  const quoted = message.message
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  const subject = /^re:/i.test(message.subject) ? message.subject : `Re: ${message.subject}`;
  const body = `Hi ${message.name.split(" ")[0] || "there"},\n\n\n\nOn ${formatDate(message.created_at, true)}, ${message.name} wrote:\n${quoted}`;
  return `mailto:${message.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function Detail({ message, onStatus }: { message: Message; onStatus: (next: Message) => void }) {
  const toast = useToast();
  const { busy, error, run } = useAction();
  const move = async (status: Status, note: string) => {
    const next = await run(() => adminFetch<Message>(`/admin/messages/${message.id}`, { method: "PATCH", json: { status } }));
    if (next) {
      onStatus(next);
      toast(note);
    }
  };
  return (
    <article className="a-message" aria-labelledby="a-message-subject">
      <header className="a-message-head">
        <div>
          <h2 id="a-message-subject">{message.subject || "(no subject)"}</h2>
          <p className="adm-muted">
            <strong className="a-ink">{message.name}</strong> &lt;<a href={`mailto:${message.email}`}>{message.email}</a>&gt; · {formatDate(message.created_at, true)}
          </p>
        </div>
        <StatusBadge status={message.status} />
      </header>
      <div className="a-message-body">{message.message}</div>
      <div className="a-message-actions">
        <a className="adm-btn adm-btn--primary adm-btn--md" href={replyLink(message)}>
          Reply by email
        </a>
        {message.status !== "resolved" && (
          <Button onClick={() => move("resolved", "Marked resolved")} busy={busy}>
            Mark replied
          </Button>
        )}
        {(message.status === "resolved" || message.status === "spam") && (
          <Button onClick={() => move("open", "Moved back to open")} busy={busy}>
            Reopen
          </Button>
        )}
        {message.status !== "spam" && (
          <Button variant="ghost" onClick={() => move("spam", "Moved to spam")} busy={busy}>
            Mark as spam
          </Button>
        )}
      </div>
      <p className="adm-muted a-note">Replies are sent from your own email app. Mark the message replied afterwards so the team knows it is handled.</p>
      <FormError message={error} />
    </article>
  );
}

/** /admin/inbox and /admin/inbox/{id}: the contact form inbox as a list with a reading pane. */
export default function InboxPage({ segments }: AdminPageProps) {
  const url = useUrlQuery();
  const raw = url.get("status");
  const tab: TabKey = TABS.some((t) => t.key === raw) ? (raw as TabKey) : "new";
  const q = url.get("q").trim().toLowerCase();
  const selectedId = segments[1] ? Number(segments[1]) : null;
  const list = useAdminQuery(`messages:${tab}`, () => adminFetch<Message[]>("/admin/messages", { query: { status: tab === "all" ? undefined : tab, limit: LIMIT } }));
  // Status changes made here, layered over the loaded list so a message stays visible until the next reload.
  const [changed, setChanged] = useState<Record<number, Message>>({});
  const marked = useRef(new Set<number>());

  const rows = useMemo(() => {
    const merged = (list.data ?? []).map((m) => changed[m.id] ?? m);
    if (!q) return merged;
    return merged.filter((m) => `${m.name} ${m.email} ${m.subject} ${m.message}`.toLowerCase().includes(q));
  }, [list.data, changed, q]);
  const selected = selectedId !== null ? ((list.data ?? []).map((m) => changed[m.id] ?? m).find((m) => m.id === selectedId) ?? null) : null;

  // Opening a new message marks it read (status "open").
  useEffect(() => {
    if (!selected || selected.status !== "new" || marked.current.has(selected.id)) return;
    const id = selected.id;
    marked.current.add(id);
    adminFetch<Message>(`/admin/messages/${id}`, { method: "PATCH", json: { status: "open" } })
      .then((next) => setChanged((current) => ({ ...current, [id]: next })))
      .catch(() => marked.current.delete(id));
  }, [selected]);

  const query = (extra: Record<string, string> = {}) => {
    const params = new URLSearchParams(url.text);
    for (const [key, value] of Object.entries(extra)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const text = params.toString();
    return text ? `?${text}` : "";
  };
  const count = list.data ? rows.length : undefined;

  return (
    <>
      <PageHeader eyebrow="Care" title="Inbox" />
      <Tabs
        label="Message status"
        tabs={TABS.map((t) => ({ key: t.key, label: t.label, count: t.key === tab ? count : undefined }))}
        value={tab}
        onChange={(key) => url.set({ status: key === "new" ? null : key })}
      />
      <Toolbar>
        <SearchInput value={url.get("q")} onChange={(value) => url.set({ q: value.trim() })} placeholder="Name, email or text" label="Search messages" />
        {list.data && list.data.length >= LIMIT && <span className="adm-muted a-note">Showing the latest {LIMIT}.</span>}
      </Toolbar>
      <ErrorBanner error={list.error} onRetry={list.reload} />
      <div className={`a-inbox ${selectedId !== null ? "has-selection" : ""}`}>
        <section className="a-inbox-list" aria-label="Messages">
          {!list.data ? (
            list.loading ? <Loading label="Loading messages" /> : null
          ) : rows.length ? (
            <ul>
              {rows.map((m) => (
                <li key={m.id}>
                  <Link href={`/admin/inbox/${m.id}${query()}`} className={`a-inbox-item ${m.id === selectedId ? "is-active" : ""} ${m.status === "new" ? "is-unread" : ""}`} aria-current={m.id === selectedId ? "true" : undefined}>
                    <span className="a-inbox-top">
                      <strong>{m.name}</strong>
                      <span className="adm-muted">{timeAgo(m.created_at)}</span>
                    </span>
                    <span className="a-inbox-subject">
                      {m.status === "new" && <span className="sr-only">Unread: </span>}
                      {m.subject || "(no subject)"}
                    </span>
                    <span className="a-inbox-snippet adm-muted">{m.message}</span>
                    {(tab === "all" || m.status !== tab) && (
                      <span>
                        <StatusBadge status={m.status} />
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={q ? "No matching messages" : tab === "new" ? "Inbox zero" : "Nothing here"} body={q ? "Try a different search." : tab === "new" ? "No new messages from the contact form." : undefined} />
          )}
        </section>
        <div className="a-inbox-pane">
          {selectedId !== null && (
            <Link href={`/admin/inbox${query()}`} className="adm-back a-inbox-back">
              ← All messages
            </Link>
          )}
          {selected ? (
            <Detail key={selected.id} message={selected} onStatus={(next) => setChanged((current) => ({ ...current, [next.id]: next }))} />
          ) : selectedId !== null && list.data ? (
            <EmptyState
              title="Message not in this view"
              body="It may have a different status. Look in All."
              action={
                <Link className="adm-btn adm-btn--secondary adm-btn--md" href={`/admin/inbox/${selectedId}${query({ status: "all" })}`}>
                  Show all messages
                </Link>
              }
            />
          ) : (
            <EmptyState title="Select a message" body="Pick a message on the left to read and reply." />
          )}
        </div>
      </div>
    </>
  );
}
