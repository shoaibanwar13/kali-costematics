"use client";

import { adminDownload, adminFetch, formatDate, money, useAction, useAdminQuery } from "../../lib/adminApi";
import { humanize, itemCount, pageFrom, PAYMENT_LABELS, todayStamp, useUrlQuery, type Order } from "../../ui/a-util";
import { Badge, Button, DataTable, EmptyState, ErrorBanner, PageHeader, Pagination, SearchInput, Tabs, TextInput, Toolbar, useToast, type Column } from "../../ui/kit";

const PAGE_SIZE = 25;

const TABS = [
  { key: "all", label: "All", statuses: [] as string[] },
  { key: "fulfil", label: "To fulfil", statuses: ["confirmed", "processing"] },
  { key: "shipped", label: "Shipped", statuses: ["shipped"] },
  { key: "delivered", label: "Delivered", statuses: ["delivered"] },
  { key: "closed", label: "Cancelled / refunded", statuses: ["cancelled", "refunded"] },
] as const;

const normalise = (value: string) =>
  value
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join(",");

/** A local calendar date (YYYY-MM-DD) as the UTC instant of its local midnight, optionally a day later. */
function localMidnight(date: string, addDays = 0): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const value = new Date(`${date}T00:00:00`);
  if (Number.isNaN(value.getTime())) return undefined;
  value.setDate(value.getDate() + addDays);
  return value.toISOString();
}

const COLUMNS: Column<Order>[] = [
  { key: "number", header: "Order", render: (o) => <span className="adm-mono">{o.number}</span> },
  { key: "date", header: "Date", render: (o) => formatDate(o.created_at) },
  { key: "email", header: "Customer", secondary: true, render: (o) => o.email },
  { key: "items", header: "Items", align: "right", secondary: true, render: (o) => <span className="adm-num">{itemCount(o)}</span> },
  { key: "total", header: "Total", align: "right", render: (o) => <span className="adm-num">{money(o.total)}</span> },
  {
    key: "payment",
    header: "Payment",
    secondary: true,
    render: (o) => (
      <span className="a-inline">
        <span>{PAYMENT_LABELS[o.payment_method] ?? humanize(o.payment_method)}</span>
        <Badge>{o.payment_status}</Badge>
      </span>
    ),
  },
  { key: "status", header: "Status", render: (o) => <Badge>{o.status}</Badge> },
];

export default function OrderList() {
  const url = useUrlQuery();
  const toast = useToast();
  const exporter = useAction();
  const status = normalise(url.get("status"));
  const q = url.get("q").trim();
  const since = url.get("since");
  const until = url.get("until");
  const page = pageFrom(url.get("page"));
  const badRange = Boolean(since && until && since > until);

  const filters = {
    q: q || undefined,
    since: badRange ? undefined : localMidnight(since),
    until: badRange ? undefined : localMidnight(until, 1),
  };
  const filterKey = `${q}|${filters.since ?? ""}|${filters.until ?? ""}`;

  const list = useAdminQuery(`orders:${status}|${filterKey}|${page}`, () =>
    adminFetch<Order[]>("/admin/orders", { query: { ...filters, status: status || undefined, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE } }),
  );
  // Tab counts come from a grouped count on the server, with the same search and dates (not status).
  const summary = useAdminQuery(`orders-counts:${filterKey}`, () =>
    adminFetch<{ total: number; by_status: Record<string, number> }>("/admin/orders/counts", { query: { q: filters.q, since: filters.since, until: filters.until } }),
  );
  const counts = summary.data?.by_status ?? {};
  const countFor = (statuses: readonly string[]) =>
    summary.data ? (statuses.length ? statuses.reduce((sum, key) => sum + (counts[key] ?? 0), 0) : summary.data.total) : undefined;

  const matched = TABS.find((tab) => normalise(tab.statuses.join(",")) === status);
  const tabs: { key: string; label: string; count?: number }[] = TABS.map((tab) => ({ key: tab.key, label: tab.label, count: countFor(tab.statuses) }));
  if (!matched) tabs.push({ key: "custom", label: `Status: ${status.split(",").map(humanize).join(", ")}`, count: countFor(status.split(",")) });
  const activeTab = matched?.key ?? "custom";
  const total = matched ? countFor(matched.statuses) : countFor(status.split(","));
  const filtered = Boolean(q || since || until || status);

  const exportCsv = async () => {
    const done = await exporter.run(async () => {
      await adminDownload("/admin/orders/export.csv", `kali-orders-${todayStamp()}.csv`, { ...filters, status: status || undefined });
      return true;
    });
    if (done) toast("Orders exported");
  };

  return (
    <>
      <PageHeader
        eyebrow="Store"
        title="Orders"
        actions={
          <Button onClick={exportCsv} busy={exporter.busy}>
            Export CSV
          </Button>
        }
      />
      <ErrorBanner error={exporter.error} />
      <Tabs
        label="Order status"
        tabs={tabs}
        value={activeTab}
        onChange={(key) => {
          const tab = TABS.find((item) => item.key === key);
          if (tab) url.set({ status: tab.statuses.join(","), page: null });
        }}
      />
      <Toolbar>
        <SearchInput value={q} onChange={(value) => url.set({ q: value.trim(), page: null })} placeholder="Order number or email" label="Search orders" />
        <TextInput label="Placed from" type="date" value={since} max={until || undefined} onChange={(e) => url.set({ since: e.target.value, page: null })} />
        <span className="adm-muted" aria-hidden="true">
          to
        </span>
        <TextInput label="Placed until" type="date" value={until} min={since || undefined} onChange={(e) => url.set({ until: e.target.value, page: null })} />
        {filtered && (
          <Button variant="ghost" size="sm" onClick={() => url.set({ q: null, since: null, until: null, status: null, page: null })}>
            Clear filters
          </Button>
        )}
      </Toolbar>
      {badRange && <ErrorBanner error="The start date is after the end date, so the date range is ignored." />}
      <ErrorBanner error={list.error} onRetry={list.reload} />
      <DataTable
        caption="Orders"
        columns={COLUMNS}
        rows={list.data}
        rowKey={(o) => o.number}
        rowHref={(o) => `/admin/orders/${encodeURIComponent(o.number)}`}
        loading={list.loading}
        empty={
          filtered ? (
            <EmptyState title="No matching orders" body="Try another status, search or date range." />
          ) : (
            <EmptyState title="No orders yet" body="Orders appear here as soon as shoppers check out." />
          )
        }
      />
      <Pagination page={page} pageSize={PAGE_SIZE} count={list.data?.length ?? 0} total={total} onPage={(next) => url.set({ page: next > 1 ? next : null })} />
    </>
  );
}
