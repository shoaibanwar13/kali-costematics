"use client";

import Link from "next/link";
import { useMemo } from "react";
import { adminFetch, money, useAdminQuery } from "../lib/adminApi";
import type { AdminPageProps } from "../ui/AdminApp";
import { ago, fmtDate, useQueryState } from "../ui/b-util";
import { Badge, Button, Card, DataTable, EmptyState, ErrorBanner, Grid, Loading, PageHeader, SearchInput, Select, StatTile, Toolbar } from "../ui/kit";

type AuditRow = { id: number; method: string; path: string; status: number; source: string | null; user: string | null; created_at: string };
type TopProduct = { product_id: number; count: number };
type Summary = {
  days: number; counts: Record<string, number>; orders: number; revenue: number;
  funnel: { step: string; visitors: number; events: number; rate_from_previous: number | null }[];
  top_viewed: TopProduct[]; top_added: TopProduct[]; top_searches: { query: string; count: number }[];
};
type ProductSummary = { id: number; name: string };

const RANGES = [7, 30, 90] as const;
const LIMITS = [100, 250, 500];
const EVENT_LABELS: Record<string, string> = {
  page_view: "Page views", product_view: "Product views", select_shade: "Shade selected", add_to_cart: "Added to bag", remove_from_cart: "Removed from bag",
  view_cart: "Bag opened", begin_checkout: "Checkout started", add_payment_info: "Payment entered", purchase: "Purchases", search: "Searches",
  wishlist_add: "Wishlist adds", wishlist_remove: "Wishlist removals", sign_up: "Sign-ups", login: "Sign-ins", shade_finder_complete: "Shade quiz completed",
  newsletter_signup: "Newsletter sign-ups", share: "Shares", apply_code: "Codes applied", remove_code: "Codes removed", review_submit: "Reviews written",
  review_helpful: "Helpful votes", stock_alert_subscribe: "Back-in-stock sign-ups", filter_apply: "Filters used", search_suggest_click: "Suggestion clicks",
  return_request: "Return requests",
};
const STEP_LABELS: Record<string, string> = { product_view: "Viewed a product", add_to_cart: "Added to bag", begin_checkout: "Started checkout", purchase: "Purchased" };

function sourceOf(row: AuditRow): "dashboard" | "mcp" | "other" {
  const source = (row.source ?? "").toLowerCase();
  if (source === "dashboard") return "dashboard";
  if (source.includes("mcp")) return "mcp";
  return "other";
}

function StatusBadge({ status }: { status: number }) {
  if (status >= 500) return <Badge tone="bad">{`${status} error`}</Badge>;
  if (status >= 400) return <Badge tone="warn">{`${status} refused`}</Badge>;
  return <Badge tone="good">{String(status)}</Badge>;
}

function TopList({ title, items, names }: { title: string; items: TopProduct[]; names: Map<number, string> }) {
  return (
    <div>
      <h3 className="adm-b-subhead">{title}</h3>
      {items.length === 0 ? (
        <p className="adm-muted adm-b-small">Nothing yet.</p>
      ) : (
        <ol className="adm-b-ranked">
          {items.map((item) => (
            <li key={item.product_id}>
              <Link href={`/admin/products/${item.product_id}`}>{names.get(item.product_id) ?? `Product #${item.product_id}`}</Link>
              <span className="adm-num adm-muted">{item.count}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Analytics({ days, onDays }: { days: number; onDays: (days: number) => void }) {
  const summary = useAdminQuery(`analytics:${days}`, () => adminFetch<Summary>("/admin/analytics/summary", { query: { days } }));
  const products = useAdminQuery("activity:product-names", () => adminFetch<ProductSummary[]>("/admin/product-summaries"));
  const names = useMemo(() => new Map((products.data ?? []).map((p) => [p.id, p.name])), [products.data]);
  const data = summary.data;
  const counts = useMemo(() => Object.entries(data?.counts ?? {}).sort((a, b) => b[1] - a[1]), [data]);

  return (
    <Card
      title={`Analytics, last ${days} days`}
      actions={
        <div className="adm-range" role="group" aria-label="Analytics range">
          {RANGES.map((range) => (
            <button key={range} type="button" aria-pressed={days === range} onClick={() => onDays(range)}>{range} days</button>
          ))}
        </div>
      }
    >
      <ErrorBanner error={summary.error} onRetry={summary.reload} />
      {!data ? (
        summary.loading ? <Loading label="Loading analytics" /> : null
      ) : counts.length === 0 ? (
        <EmptyState title="No events recorded yet" body="The storefront and app send events automatically while analytics is switched on in Settings." />
      ) : (
        <>
          <Grid columns={4}>
            <StatTile label="Events" value={String(counts.reduce((sum, [, n]) => sum + n, 0))} />
            <StatTile label="Product views" value={String(data.counts.product_view ?? 0)} />
            <StatTile label="Purchases" value={String(data.orders)} />
            <StatTile label="Tracked revenue" value={money(data.revenue)} />
          </Grid>
          <div className="adm-b-analytics">
            <div>
              <h3 className="adm-b-subhead">Events</h3>
              <DataTable
                caption="Event counts"
                rows={counts}
                rowKey={([name]) => name}
                columns={[
                  { key: "name", header: "Event", render: ([name]) => <span title={name}>{EVENT_LABELS[name] ?? name}</span> },
                  { key: "count", header: "Count", align: "right", render: ([, n]) => <span className="adm-num">{n}</span> },
                ]}
              />
              <h3 className="adm-b-subhead">Funnel (unique visitors)</h3>
              <ol className="adm-b-ranked">
                {data.funnel.map((step) => (
                  <li key={step.step}>
                    <span>{STEP_LABELS[step.step] ?? step.step}</span>
                    <span className="adm-num adm-muted">
                      {step.visitors}
                      {step.rate_from_previous !== null ? ` · ${(step.rate_from_previous * 100).toFixed(0)}%` : ""}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <h3 className="adm-b-subhead">Top searches</h3>
              {data.top_searches.length === 0 ? (
                <p className="adm-muted adm-b-small">No searches yet.</p>
              ) : (
                <ol className="adm-b-ranked">
                  {data.top_searches.map((item) => (
                    <li key={item.query}>
                      <span>“{item.query}”</span>
                      <span className="adm-num adm-muted">{item.count}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div>
              <TopList title="Most viewed products" items={data.top_viewed} names={names} />
              <TopList title="Most added to bag" items={data.top_added} names={names} />
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

export default function ActivityPage({ segments }: AdminPageProps) {
  void segments;
  const url = useQueryState();
  const path = url.get("path");
  const source = url.get("source", "all");
  const status = url.get("status", "all");
  const limitParam = Number(url.get("limit", "100"));
  const limit = LIMITS.includes(limitParam) ? limitParam : 100;
  const daysParam = Number(url.get("days", "30"));
  const days = (RANGES as readonly number[]).includes(daysParam) ? daysParam : 30;
  const audit = useAdminQuery(`audit:${path}:${limit}`, () => adminFetch<AuditRow[]>("/admin/audit", { query: { limit, path: path || undefined } }));

  const rows = useMemo(
    () =>
      audit.data?.filter((row) => {
        if (source !== "all" && sourceOf(row) !== source) return false;
        if (status === "failed" && row.status < 400) return false;
        return true;
      }),
    [audit.data, source, status],
  );

  return (
    <>
      <PageHeader eyebrow="Storefront" title="Activity" />
      <Analytics days={days} onDays={(next) => url.set({ days: next === 30 ? null : next })} />
      <Card title="Admin changes" padded={false} className="adm-b-audit">
        <div className="adm-b-card-toolbar">
          <Toolbar>
            <SearchInput value={path} onChange={(value) => url.set({ path: value })} placeholder="Filter by path, e.g. /admin/orders" label="Filter by path" />
            <Select
              label="Source"
              value={source}
              onChange={(event) => url.set({ source: event.target.value === "all" ? null : event.target.value })}
              options={[{ value: "all", label: "All sources" }, { value: "dashboard", label: "Dashboard" }, { value: "mcp", label: "MCP (AI assistant)" }, { value: "other", label: "Other" }]}
            />
            <Select
              label="Result"
              value={status}
              onChange={(event) => url.set({ status: event.target.value === "all" ? null : event.target.value })}
              options={[{ value: "all", label: "All results" }, { value: "failed", label: "Refused or failed" }]}
            />
            <Button size="sm" variant="ghost" onClick={audit.reload} busy={audit.loading && Boolean(audit.data)}>Refresh</Button>
          </Toolbar>
        </div>
        <ErrorBanner error={audit.error} onRetry={audit.reload} />
        <DataTable
          caption="Admin audit log"
          loading={audit.loading}
          rows={rows}
          rowKey={(row) => row.id}
          empty={path || source !== "all" || status !== "all" ? "No changes match these filters." : "No admin changes recorded yet."}
          columns={[
            { key: "time", header: "Time", render: (row) => <time dateTime={row.created_at} title={fmtDate(row.created_at, true)}>{ago(row.created_at)}</time> },
            { key: "who", header: "Who", secondary: true, render: (row) => row.user ?? <span className="adm-muted">Unknown</span> },
            {
              key: "source", header: "Source", render: (row) => {
                const kind = sourceOf(row);
                return <Badge tone={kind === "dashboard" ? "info" : kind === "mcp" ? "warn" : "neutral"}>{kind === "other" ? row.source || "other" : kind === "mcp" ? "MCP" : "dashboard"}</Badge>;
              },
            },
            { key: "method", header: "Method", render: (row) => <span className="adm-mono">{row.method}</span> },
            { key: "path", header: "Path", render: (row) => <span className="adm-mono adm-b-path">{row.path}</span> },
            { key: "status", header: "Status", align: "right", render: (row) => <StatusBadge status={row.status} /> },
          ]}
        />
        {audit.data && audit.data.length >= limit && (
          <div className="adm-b-card-foot">
            {limit < LIMITS[LIMITS.length - 1] ? (
              <Button size="sm" onClick={() => url.set({ limit: LIMITS[LIMITS.indexOf(limit) + 1] })}>Show more</Button>
            ) : (
              <span className="adm-muted adm-b-small">Showing the latest {limit} changes. Narrow the path filter to find older ones.</span>
            )}
          </div>
        )}
      </Card>
    </>
  );
}
