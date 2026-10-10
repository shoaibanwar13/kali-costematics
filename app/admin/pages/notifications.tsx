"use client";

import { useRef, useState, type FormEvent } from "react";
import { adminFetch, mediaSrc, useAction, useAdminQuery } from "../lib/adminApi";
import type { AdminPageProps } from "../ui/AdminApp";
import { humanize } from "../ui/a-util";
import { fmtDate, Note, ROUTE_RE, storedMediaPath, uploadMedia } from "../ui/b-util";
import { Badge, Button, Card, DataTable, ErrorBanner, FormError, Modal, PageHeader, TextArea, TextInput, Toggle, useToast } from "../ui/kit";

/** Mirrors backend/app/notifications.py (admin routes) and schemas.BroadcastIn. */
type Broadcast = {
  id: number; kind: string; title: string; body: string; route: string | null; image_url: string | null;
  source: "auto" | "admin"; created_at: string; pushed_at: string | null; recipients: number | null;
};
type BroadcastIn = { title: string; body: string; route?: string; image_url?: string; push: boolean };
type BroadcastOut = { id: number; recipients: number; pushed: boolean };
type Setting = { key: string; value: unknown; group: string; updated_at: string };

const TITLE_MAX = 120;
const BODY_MAX = 400;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** The two switches in the `flags` setting that control automatic announcements (both default on). */
const ANNOUNCE_FLAGS = [
  { key: "announce_offers", label: "Announce new offers", hint: "When an offer goes live, every shopper gets an inbox message and a push." },
  { key: "announce_products", label: "Announce new products", hint: "Newly added products go out as one \"New in\" message per run, not a push per product." },
] as const;
type AnnounceKey = (typeof ANNOUNCE_FLAGS)[number]["key"];

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const asRecord = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

async function loadFlags(): Promise<{ flags: Record<string, unknown>; group: string }> {
  const rows = await adminFetch<Setting[]>("/admin/settings");
  const row = rows.find((item) => item.key === "flags");
  return { flags: asRecord(row?.value), group: row?.group ?? "flags" };
}

// ------------------------------------------------------------------------------------------ preview

/** How the message looks as a push on a phone's lock screen, and as a row in the shopper's inbox. */
function PhonePreview({ title, body, route, image, push }: { title: string; body: string; route: string; image: string | null; push: boolean }) {
  const shownTitle = title.trim() || "Your title";
  const shownBody = body.trim() || "Your message to every customer.";
  return (
    <div className="adm-n-preview">
      <div className="adm-n-phone" role="img" aria-label={`Preview: ${push ? "push notification and inbox message" : "inbox message only"} titled ${shownTitle}`}>
        <div className="adm-n-phone-notch" aria-hidden="true" />
        <p className="adm-n-phone-clock" aria-hidden="true">9:41</p>
        {push ? (
          <div className="adm-n-push" aria-hidden="true">
            <span className="adm-n-app-icon">K</span>
            <div className="adm-n-push-copy">
              <p className="adm-n-push-meta">
                <span>KALI</span>
                <span>now</span>
              </p>
              <strong>{shownTitle}</strong>
              <p>{shownBody}</p>
            </div>
            {image && (
              // eslint-disable-next-line @next/next/no-img-element -- media is served by the API origin
              <img src={mediaSrc(image)} alt="" />
            )}
          </div>
        ) : (
          <p className="adm-n-push-off" aria-hidden="true">No push. Shoppers see it next time they open their inbox.</p>
        )}
        <div className="adm-n-inbox" aria-hidden="true">
          <p className="adm-n-inbox-head">Inbox</p>
          <div className="adm-n-inbox-row">
            <span className="adm-n-inbox-thumb">
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={mediaSrc(image)} alt="" />
              ) : (
                "K"
              )}
            </span>
            <div>
              <p className="adm-n-inbox-meta">
                <span className="adm-n-dot" /> News · just now
              </p>
              <strong>{shownTitle}</strong>
              <p>{shownBody}</p>
            </div>
          </div>
        </div>
      </div>
      <p className="adm-muted adm-b-small">
        {route.trim() ? (
          <>
            Tapping it opens <span className="adm-mono">{route.trim()}</span>.
          </>
        ) : (
          "No link: tapping it just marks it read."
        )}
      </p>
    </div>
  );
}

// ------------------------------------------------------------------------------------------ composer

type Draft = { title: string; body: string; route: string; image: string | null; push: boolean };
const EMPTY: Draft = { title: "", body: "", route: "", image: null, push: true };

function Composer({ onSent }: { onSent: () => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<"title" | "body" | "route" | "image", string>>>({});
  const [confirming, setConfirming] = useState(false);
  const upload = useAction();
  const send = useAction();
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));

  const pickImage = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setErrors((e) => ({ ...e, image: "Only image files can be used (JPEG, PNG, WebP, AVIF or GIF)." }));
    if (file.size > MAX_IMAGE_BYTES) return setErrors((e) => ({ ...e, image: "That image is larger than 10 MB. Resize it and try again." }));
    setErrors((e) => ({ ...e, image: undefined }));
    const media = await upload.run(() => uploadMedia(file, draft.title.trim() || "Notification image"));
    if (media) set("image", storedMediaPath(media.url));
    if (fileRef.current) fileRef.current.value = "";
  };

  const review = (event: FormEvent) => {
    event.preventDefault();
    const found: typeof errors = {};
    const title = draft.title.trim();
    const body = draft.body.trim();
    const route = draft.route.trim();
    if (title.length < 2) found.title = "Write a title of at least 2 characters.";
    else if (title.length > TITLE_MAX) found.title = `Keep the title to ${TITLE_MAX} characters.`;
    if (body.length < 2) found.body = "Write a message of at least 2 characters.";
    else if (body.length > BODY_MAX) found.body = `Keep the message to ${BODY_MAX} characters.`;
    if (route && !ROUTE_RE.test(route)) found.route = "Use a store path such as /collections/new, or a full https:// address.";
    setErrors(found);
    if (Object.keys(found).length === 0) setConfirming(true);
  };

  const confirm = async () => {
    const route = draft.route.trim();
    const payload: BroadcastIn = { title: draft.title.trim(), body: draft.body.trim(), push: draft.push, ...(route ? { route } : {}), ...(draft.image ? { image_url: draft.image } : {}) };
    const result = await send.run(() => adminFetch<BroadcastOut>("/admin/notifications/broadcast", { method: "POST", json: payload }));
    if (!result) return;
    setConfirming(false);
    setDraft(EMPTY);
    toast(result.pushed ? `Sent to every inbox and pushed to ${plural(result.recipients, "device")}.` : "Sent to every customer's inbox (no push).");
    onSent();
  };

  return (
    <div className="adm-n-layout">
      <Card title="New message">
        <form className="adm-form" onSubmit={review} noValidate>
          <TextInput
            label="Title"
            required
            value={draft.title}
            maxLength={TITLE_MAX}
            onChange={(e) => set("title", e.target.value)}
            error={errors.title}
            hint={`${draft.title.length}/${TITLE_MAX}. Short and specific works best on a lock screen.`}
          />
          <TextArea
            label="Message"
            required
            rows={4}
            value={draft.body}
            maxLength={BODY_MAX}
            onChange={(e) => set("body", e.target.value)}
            error={errors.body}
            hint={`${draft.body.length}/${BODY_MAX}. Phones show the first two lines of a push; the inbox shows it all.`}
          />
          <TextInput
            label="Link (optional)"
            value={draft.route}
            maxLength={300}
            placeholder="/collections/new"
            onChange={(e) => set("route", e.target.value)}
            error={errors.route}
            hint="Where a tap takes the shopper: a store path like /product/velvet-veil-foundation, or https://…"
            className="adm-b-mono-input"
          />
          <div className="adm-field">
            <label htmlFor="adm-n-image">Image (optional)</label>
            <div className="adm-n-image">
              {draft.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={mediaSrc(draft.image)} alt="Selected notification image" />
              ) : (
                <span className="adm-b-thumb adm-b-thumb--empty" aria-hidden="true" />
              )}
              <div>
                <input id="adm-n-image" ref={fileRef} type="file" accept="image/*" onChange={(e) => pickImage(e.target.files?.[0])} disabled={upload.busy} />
                {draft.image && (
                  <Button size="sm" variant="ghost" onClick={() => set("image", null)}>
                    Remove image
                  </Button>
                )}
              </div>
            </div>
            {errors.image || upload.error ? (
              <span className="adm-field-error" role="alert">{errors.image ?? upload.error}</span>
            ) : (
              <span className="adm-field-hint">{upload.busy ? "Uploading…" : "Shown beside the push on phones that support it, and as the inbox thumbnail. Saved to Media."}</span>
            )}
          </div>
          <Toggle
            label="Send push notification"
            hint={draft.push ? "Phones with notifications on get it now. It is also saved to every inbox." : "Inbox only: shoppers see it on the website and in the app, with no push."}
            checked={draft.push}
            onChange={(next) => set("push", next)}
          />
          <div className="adm-form-actions">
            {(draft.title || draft.body || draft.route || draft.image) && (
              <Button variant="ghost" onClick={() => { setDraft(EMPTY); setErrors({}); }}>
                Clear
              </Button>
            )}
            <Button type="submit" variant="primary" disabled={upload.busy}>
              Review and send
            </Button>
          </div>
        </form>
      </Card>
      <Card title="Preview">
        <PhonePreview title={draft.title} body={draft.body} route={draft.route} image={draft.image} push={draft.push} />
      </Card>
      <Modal
        open={confirming}
        onClose={() => !send.busy && setConfirming(false)}
        title="Send to all customers?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(false)} disabled={send.busy}>
              Keep editing
            </Button>
            <Button variant="primary" busy={send.busy} onClick={confirm}>
              {draft.push ? "Send and push to everyone" : "Send to every inbox"}
            </Button>
          </>
        }
      >
        <div className="adm-form">
          <Note tone="warn">
            This goes to <strong>all customers</strong>
            {draft.push ? ", including a push to every phone with notifications on" : " (inbox only, no push)"}. It cannot be unsent.
          </Note>
          <dl className="adm-n-summary">
            <dt>Title</dt>
            <dd>{draft.title.trim()}</dd>
            <dt>Message</dt>
            <dd>{draft.body.trim()}</dd>
            <dt>Link</dt>
            <dd>{draft.route.trim() ? <span className="adm-mono">{draft.route.trim()}</span> : "None"}</dd>
            <dt>Image</dt>
            <dd>{draft.image ? "Yes" : "None"}</dd>
          </dl>
          <FormError message={send.error} />
        </div>
      </Modal>
    </div>
  );
}

// ------------------------------------------------------------------------------------------ automatic announcements

function AutoAnnouncements({ onAnnounced }: { onAnnounced: () => void }) {
  const toast = useToast();
  const settings = useAdminQuery("notifications:flags", loadFlags);
  const [saving, setSaving] = useState<AnnounceKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const flags = settings.data?.flags;

  const change = async (key: AnnounceKey, next: boolean) => {
    setSaving(key);
    setError(null);
    try {
      // Re-read just before writing so a flag changed elsewhere (Settings, another admin) is kept.
      const fresh = await loadFlags();
      const value = { ...fresh.flags, [key]: next };
      const saved = await adminFetch<Setting>("/admin/settings/flags", { method: "PUT", json: { value, group: fresh.group } });
      settings.setData({ flags: asRecord(saved.value), group: saved.group });
      toast(`${ANNOUNCE_FLAGS.find((flag) => flag.key === key)?.label} ${next ? "on" : "off"}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the setting.");
    } finally {
      setSaving(null);
    }
  };

  const announce = useAction();
  const runNow = async () => {
    const result = await announce.run(() => adminFetch<{ offers: number; products: number }>("/admin/notifications/announce", { method: "POST" }));
    if (!result) return;
    const parts = [result.offers ? plural(result.offers, "offer") : "", result.products ? plural(result.products, "new product") : ""].filter(Boolean);
    toast(parts.length ? `Announced ${parts.join(" and ")}.` : "Nothing new to announce.");
    onAnnounced();
  };

  return (
    <Card
      title="Automatic announcements"
      actions={
        <Button size="sm" busy={announce.busy} onClick={runNow}>
          Announce now
        </Button>
      }
    >
      <div className="adm-form">
        <p className="adm-muted adm-b-small" style={{ margin: 0 }}>
          Kali announces each live offer and each new product once. It checks right after you create or publish one, and with the background jobs. Announce now runs
          the check immediately.
        </p>
        <ErrorBanner error={settings.error} onRetry={settings.reload} />
        <div className="adm-b-flag-grid">
          {ANNOUNCE_FLAGS.map((flag) => (
            <Toggle
              key={flag.key}
              label={flag.label}
              hint={flag.hint}
              checked={flags ? flags[flag.key] !== false : true}
              disabled={!flags || saving !== null}
              onChange={(next) => change(flag.key, next)}
            />
          ))}
        </div>
        <FormError message={error ?? announce.error} />
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------ history

function History({ query }: { query: ReturnType<typeof useHistory> }) {
  return (
    <Card title="Sent notifications" padded={false} actions={<Button size="sm" variant="ghost" onClick={query.reload} busy={query.loading}>Refresh</Button>}>
      <ErrorBanner error={query.error} onRetry={query.reload} />
      <DataTable
        caption="Broadcast notifications, newest first"
        loading={query.loading && !query.data}
        rows={query.data}
        rowKey={(row) => row.id}
        empty="Nothing sent yet. Messages you send, and automatic offer and new-product announcements, appear here."
        columns={[
          { key: "sent", header: "Sent", render: (row) => <span className="adm-num">{fmtDate(row.created_at, true)}</span> },
          {
            key: "message", header: "Message", render: (row) => (
              <span className="adm-n-history-msg">
                {row.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={mediaSrc(row.image_url)} alt="" />
                )}
                <span>
                  <strong>{row.title}</strong>
                  <span className="adm-muted">{row.body}</span>
                </span>
              </span>
            ),
          },
          { key: "source", header: "Source", render: (row) => <Badge tone={row.source === "admin" ? "info" : "neutral"}>{row.source === "admin" ? "Admin" : "Automatic"}</Badge> },
          { key: "kind", header: "Type", secondary: true, render: (row) => humanize(row.kind) },
          { key: "route", header: "Link", secondary: true, render: (row) => (row.route ? <span className="adm-mono">{row.route}</span> : <span className="adm-muted">—</span>) },
          {
            key: "push", header: "Push", align: "right", render: (row) =>
              row.pushed_at ? <span className="adm-num">{plural(row.recipients ?? 0, "device")}</span> : <span className="adm-muted">Inbox only</span>,
          },
        ]}
      />
    </Card>
  );
}

function useHistory() {
  return useAdminQuery("notifications:history", () => adminFetch<Broadcast[]>("/admin/notifications", { query: { limit: 50 } }));
}

export default function NotificationsPage({ segments }: AdminPageProps) {
  void segments;
  const history = useHistory();
  return (
    <>
      <PageHeader eyebrow="Marketing" title="Notifications" />
      <Note>
        Messages go to every customer&apos;s inbox on the website and in the app (for shoppers who joined before it was sent), and optionally as a push to their
        phones. Shoppers who turned off offer notifications still see it in their inbox but get no push.
      </Note>
      <Composer onSent={history.reload} />
      <AutoAnnouncements onAnnounced={history.reload} />
      <History query={history} />
    </>
  );
}
