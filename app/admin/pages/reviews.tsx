"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AdminApiError, adminFetch, adminFetchWithTotal, mediaSrc, useAdminQuery } from "../lib/adminApi";
import type { AdminPageProps } from "../ui/AdminApp";
import { ago, fmtDate, pageNumber, Stars, Swatch, Thumb, useQueryState } from "../ui/b-util";
import { Badge, Button, ConfirmButton, EmptyState, ErrorBanner, Loading, PageHeader, Pagination, SearchInput, Tabs, TextArea, Toolbar, useToast } from "../ui/kit";

type Status = "pending" | "approved" | "rejected";
type Review = {
  id: number; author_name: string; rating: number; title: string; body: string; shade_hex: string | null; shade_name: string | null;
  skin_tone: string | null; skin_type: string | null; verified_purchase: boolean; helpful_count: number; reply: string | null;
  created_at: string; photos: string[]; status: Status; product_id: number; product_name: string; user_id: number;
};
type Counts = Record<Status, number>;
/** One page of one tab. `total` is the tab's X-Total-Count (null when the API does not send it). */
type ReviewPage = { tab: Status; rows: Review[]; total: number | null };

const STATUSES: Status[] = ["pending", "approved", "rejected"];
const PAGE_SIZE = 50;
// A search runs over the newest reviews of the open tab (the API has no text search), filtered here.
const SEARCH_LIMIT = 500;
const LABEL: Record<Status, string> = { pending: "Pending", approved: "Approved", rejected: "Rejected" };

/** Tab counts from GET /admin/reviews/counts, or null when the endpoint is missing (an older backend). */
async function loadCounts(): Promise<Counts | null> {
  try {
    const counts = await adminFetch<Partial<Counts> | undefined>("/admin/reviews/counts");
    return counts && STATUSES.every((status) => typeof counts[status] === "number") ? (counts as Counts) : null;
  } catch (error) {
    if (error instanceof AdminApiError && error.status === 401) throw error;
    return null;
  }
}

const shift = (value: number | null, by: number) => (value === null ? null : Math.max(0, value + by));

function matches(review: Review, q: string) {
  if (!q) return true;
  const text = `${review.product_name} ${review.author_name} ${review.title} ${review.body}`.toLowerCase();
  return text.includes(q.toLowerCase());
}

function ReviewCard({ review, tab, onMove, onDelete, onKey }: {
  review: Review; tab: Status; onMove: (review: Review, status: Status, reply?: string) => Promise<boolean>; onDelete: (review: Review) => Promise<void>;
  onKey: (event: KeyboardEvent<HTMLElement>, review: Review) => void;
}) {
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState(review.reply ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (key: string, status: Status, withReply?: boolean) => {
    setBusy(key);
    const ok = await onMove(review, status, withReply ? reply : undefined);
    setBusy(null);
    if (ok && withReply) setReplying(false);
  };
  const details = [review.skin_tone && `Skin tone: ${review.skin_tone}`, review.skin_type && `Skin type: ${review.skin_type}`].filter(Boolean);
  return (
    <article className="adm-b-review" tabIndex={0} data-review-card aria-label={`Review by ${review.author_name} of ${review.product_name}`} onKeyDown={(event) => onKey(event, review)}>
      <header className="adm-b-review-head">
        <div>
          <Link href={`/admin/products/${review.product_id}`} className="adm-b-review-product">{review.product_name}</Link>
          <div className="adm-b-review-meta">
            <Stars rating={review.rating} />
            <span>{review.author_name}</span>
            {review.verified_purchase ? <Badge tone="good">Verified buyer</Badge> : <Badge tone="neutral">Unverified</Badge>}
            <span className="adm-muted" title={fmtDate(review.created_at, true)}>{ago(review.created_at)}</span>
            <span className="adm-muted adm-num">{review.helpful_count} found helpful</span>
          </div>
        </div>
        {tab !== "pending" && <Badge>{LABEL[review.status]}</Badge>}
      </header>
      <h3 className="adm-b-review-title">{review.title}</h3>
      <p className="adm-b-review-body">{review.body}</p>
      {(review.shade_hex || review.shade_name || details.length > 0) && (
        <p className="adm-b-review-facts">
          {(review.shade_hex || review.shade_name) && (
            <span>
              <Swatch hex={review.shade_hex} /> Shade: {review.shade_name ?? review.shade_hex}
            </span>
          )}
          {details.map((item) => (
            <span key={item as string}>{item}</span>
          ))}
        </p>
      )}
      {review.photos.length > 0 && (
        <ul className="adm-b-review-photos" aria-label="Photos">
          {review.photos.map((photo, index) => (
            <li key={photo}>
              <a href={mediaSrc(photo)} target="_blank" rel="noreferrer" aria-label={`Open photo ${index + 1} in a new tab`}>
                <Thumb src={photo} alt={`Customer photo ${index + 1}`} size={72} />
              </a>
            </li>
          ))}
        </ul>
      )}
      {review.reply && !replying && (
        <blockquote className="adm-b-review-reply">
          <strong>Kali replied</strong>
          {review.reply}
        </blockquote>
      )}
      {replying && (
        <div className="adm-b-review-replybox">
          <TextArea label="Public reply" hint="Shown under the review on the storefront. Leave empty to remove the reply." value={reply} maxLength={2000} onChange={(event) => setReply(event.target.value)} rows={3} />
          <div className="adm-form-actions">
            <Button size="sm" variant="ghost" onClick={() => { setReplying(false); setReply(review.reply ?? ""); }}>Cancel</Button>
            <Button size="sm" busy={busy === "reply"} onClick={() => act("reply", review.status, true)}>Save reply</Button>
            {review.status !== "approved" && (
              <Button size="sm" variant="primary" busy={busy === "reply-approve"} onClick={() => act("reply-approve", "approved", true)}>Save and approve</Button>
            )}
          </div>
        </div>
      )}
      <footer className="adm-b-review-actions">
        {review.status !== "approved" && (
          <Button size="sm" variant="primary" busy={busy === "approve"} onClick={() => act("approve", "approved")} aria-keyshortcuts="a">Approve</Button>
        )}
        {review.status !== "rejected" && (
          <Button size="sm" busy={busy === "reject"} onClick={() => act("reject", "rejected")} aria-keyshortcuts="r">Reject</Button>
        )}
        {review.status !== "pending" && (
          <Button size="sm" variant="ghost" busy={busy === "pending"} onClick={() => act("pending", "pending")}>Back to pending</Button>
        )}
        {!replying && <Button size="sm" variant="ghost" onClick={() => setReplying(true)}>{review.reply ? "Edit reply" : "Reply"}</Button>}
        <span className="adm-b-spacer" />
        <ConfirmButton size="sm" confirmLabel="Delete review" onConfirm={() => onDelete(review)}>Delete</ConfirmButton>
      </footer>
    </article>
  );
}

export default function ReviewsPage({ segments }: AdminPageProps) {
  void segments;
  const url = useQueryState();
  const tabParam = url.get("status", "pending");
  const tab: Status = (STATUSES as string[]).includes(tabParam) ? (tabParam as Status) : "pending";
  const q = url.get("q");
  const searching = q.trim().length > 0;
  const page = pageNumber(url.get("page"));
  const toast = useToast();
  const query = useAdminQuery(`reviews:${tab}:${searching ? "search" : page}`, async (): Promise<ReviewPage> => {
    const { data: rows, total } = await adminFetchWithTotal<Review[]>("/admin/reviews", {
      query: { status: tab, limit: searching ? SEARCH_LIMIT : PAGE_SIZE, offset: searching ? 0 : (page - 1) * PAGE_SIZE },
    });
    return { tab, rows: rows ?? [], total };
  });
  const countsQuery = useAdminQuery("reviews:counts", loadCounts);
  const listRef = useRef<HTMLDivElement>(null);
  // The previous tab's page stays in the query while the next one loads; never show it under the wrong tab.
  const data = query.data?.tab === tab ? query.data : undefined;
  const counts = countsQuery.data ?? null;

  const rows = useMemo(() => (data ? data.rows.filter((review) => matches(review, q)) : []), [data, q]);

  const focusCard = (index: number) => {
    requestAnimationFrame(() => {
      const cards = listRef.current?.querySelectorAll<HTMLElement>("[data-review-card]");
      if (!cards?.length) return;
      cards[Math.min(Math.max(index, 0), cards.length - 1)].focus();
    });
  };

  // The latest page and counts, so quick successive moderations never work from a stale snapshot.
  const latest = useRef<ReviewPage | undefined>(data);
  const latestCounts = useRef<Counts | null>(counts);
  useEffect(() => {
    latest.current = data;
  }, [data]);
  useEffect(() => {
    latestCounts.current = counts;
  }, [counts]);
  const commit = (next: ReviewPage) => {
    latest.current = next;
    query.setData(next);
  };
  const adjustCounts = (patch: Partial<Record<Status, number>>) => {
    const current = latestCounts.current;
    if (!current) return;
    const next = { ...current };
    for (const status of STATUSES) next[status] = Math.max(0, next[status] + (patch[status] ?? 0));
    latestCounts.current = next;
    countsQuery.setData(next);
  };
  /** A page emptied by moderation refills from the server (the next reviews move up). */
  const refillIfEmpty = () => {
    if (latest.current && latest.current.rows.length === 0 && (latest.current.total ?? 0) > 0) query.reload();
  };

  const move = async (review: Review, status: Status, reply?: string): Promise<boolean> => {
    const current = latest.current;
    if (!current) return false;
    const index = rows.findIndex((row) => row.id === review.id);
    const moved = status !== review.status;
    const updated: Review = { ...review, status, reply: reply !== undefined ? reply.trim() || null : review.reply };
    // Optimistic: a status change takes it off this tab's page; a reply-only save updates it in place.
    if (moved) {
      commit({ ...current, rows: current.rows.filter((r) => r.id !== review.id), total: shift(current.total, -1) });
      adjustCounts({ [review.status]: -1, [status]: 1 });
      focusCard(index);
    } else {
      commit({ ...current, rows: current.rows.map((r) => (r.id === review.id ? updated : r)) });
    }
    try {
      const saved = await adminFetch<Review>(`/admin/reviews/${review.id}`, { method: "PATCH", json: reply !== undefined ? { status, reply } : { status } });
      const now = latest.current;
      if (!moved && now) commit({ ...now, rows: now.rows.map((r) => (r.id === saved.id ? saved : r)) });
      toast(!moved ? "Reply saved" : status === "approved" ? "Review approved and published" : status === "rejected" ? "Review rejected" : "Moved back to pending");
      if (moved) refillIfEmpty();
      return true;
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update the review", "bad");
      query.reload();
      countsQuery.reload();
      return false;
    }
  };

  const remove = async (review: Review) => {
    const index = rows.findIndex((row) => row.id === review.id);
    try {
      await adminFetch(`/admin/reviews/${review.id}`, { method: "DELETE" });
      const now = latest.current;
      if (now) commit({ ...now, rows: now.rows.filter((r) => r.id !== review.id), total: shift(now.total, -1) });
      adjustCounts({ [review.status]: -1 });
      toast("Review deleted");
      focusCard(index);
      refillIfEmpty();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete the review", "bad");
    }
  };

  const onKey = (event: KeyboardEvent<HTMLElement>, review: Review) => {
    if (event.target !== event.currentTarget || event.metaKey || event.ctrlKey || event.altKey) return;
    const index = rows.findIndex((row) => row.id === review.id);
    const key = event.key.toLowerCase();
    if (key === "a" && review.status !== "approved") { event.preventDefault(); void move(review, "approved"); }
    else if (key === "r" && review.status !== "rejected") { event.preventDefault(); void move(review, "rejected"); }
    else if (key === "j" || key === "arrowdown") { event.preventDefault(); focusCard(index + 1); }
    else if (key === "k" || key === "arrowup") { event.preventDefault(); focusCard(index - 1); }
  };

  // Every tab's count comes from /admin/reviews/counts; without it, only the open tab shows its total.
  const count = (status: Status) => (counts ? counts[status] : status === tab && data?.total !== null && data?.total !== undefined ? data.total : undefined);
  const total = data?.total ?? null;

  return (
    <>
      <PageHeader eyebrow="Care" title="Reviews" />
      <Tabs
        label="Review status"
        value={tab}
        onChange={(key) => url.set({ status: key === "pending" ? null : key, page: null })}
        tabs={STATUSES.map((status) => ({ key: status, label: LABEL[status], count: count(status) }))}
      />
      <Toolbar>
        <SearchInput value={q} onChange={(value) => url.set({ q: value, page: null })} placeholder="Search product, author or text" label="Search reviews" />
        <span className="adm-muted adm-b-hint">
          Keyboard: focus a review, then <kbd>A</kbd> approve, <kbd>R</kbd> reject, <kbd>J</kbd>/<kbd>K</kbd> next and previous.
        </span>
      </Toolbar>
      <ErrorBanner error={query.error} onRetry={query.reload} />
      {!data ? (
        query.loading ? <Loading label="Loading reviews" /> : null
      ) : rows.length === 0 ? (
        <EmptyState
          title={searching ? "No reviews match your search" : page > 1 ? "No more reviews" : tab === "pending" ? "Nothing to moderate" : `No ${LABEL[tab].toLowerCase()} reviews`}
          body={tab === "pending" && !searching && page === 1 ? "New reviews wait here until you approve them." : undefined}
        />
      ) : (
        <div ref={listRef} className="adm-b-review-list">
          {rows.map((review) => (
            <ReviewCard key={review.id} review={review} tab={tab} onMove={move} onDelete={remove} onKey={onKey} />
          ))}
        </div>
      )}
      {data && searching && (total !== null ? total > SEARCH_LIMIT : data.rows.length >= SEARCH_LIMIT) && (
        <p className="adm-muted">Search covers the newest {SEARCH_LIMIT} {LABEL[tab].toLowerCase()} reviews.</p>
      )}
      {data && !searching && rows.length > 0 && total !== null && (
        <p className="adm-muted adm-num">
          Showing {((page - 1) * PAGE_SIZE + 1).toLocaleString("en-US")}–{((page - 1) * PAGE_SIZE + rows.length).toLocaleString("en-US")} of {total.toLocaleString("en-US")}
        </p>
      )}
      {!searching && <Pagination page={page} pageSize={PAGE_SIZE} count={data?.rows.length ?? 0} total={total ?? undefined} onPage={(next) => url.set({ page: next > 1 ? next : null })} />}
    </>
  );
}
