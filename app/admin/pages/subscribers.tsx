"use client";

import { useMemo } from "react";
import { adminFetch, formatDate, useAdminQuery } from "../lib/adminApi";
import { downloadCsv, pageFrom, todayStamp, useUrlQuery } from "../ui/a-util";
import type { AdminPageProps } from "../ui/AdminApp";
import { Badge, Button, DataTable, EmptyState, ErrorBanner, PageHeader, Pagination, SearchInput, Select, Toolbar, useToast } from "../ui/kit";

type Subscriber = { id: number; email: string; active: boolean; created_at: string };
const PAGE_SIZE = 50;
const LIMIT = 5000;

/** Newsletter sign-ups: filter, search and export. The API returns up to 5,000 rows; search and paging run in the browser. */
export default function SubscribersPage({ segments }: AdminPageProps) {
  void segments;
  const url = useUrlQuery();
  const toast = useToast();
  const show = url.get("show") === "all" || url.get("show") === "inactive" ? url.get("show") : "active";
  const q = url.get("q").trim().toLowerCase();
  const page = pageFrom(url.get("page"));
  const list = useAdminQuery(`subscribers:${show}`, () =>
    adminFetch<Subscriber[]>("/admin/subscribers", { query: { active: show === "all" ? undefined : show === "active", limit: LIMIT } }),
  );
  const rows = useMemo(() => (q ? (list.data ?? []).filter((s) => s.email.toLowerCase().includes(q)) : (list.data ?? [])), [list.data, q]);
  const visible = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const exportCsv = () => {
    downloadCsv(
      `kali-subscribers-${show}-${todayStamp()}.csv`,
      ["email", "status", "subscribed_at"],
      rows.map((s) => [s.email, s.active ? "active" : "unsubscribed", s.created_at]),
    );
    toast(`Exported ${rows.length} subscriber${rows.length === 1 ? "" : "s"}`);
  };

  const noun = show === "active" ? ["active subscriber", "active subscribers"] : show === "inactive" ? ["unsubscribed address", "unsubscribed addresses"] : ["address", "addresses"];
  return (
    <>
      <PageHeader
        eyebrow="Marketing"
        title="Subscribers"
        actions={
          <Button onClick={exportCsv} disabled={!rows.length}>
            Export CSV
          </Button>
        }
      />
      <Toolbar>
        <SearchInput value={url.get("q")} onChange={(value) => url.set({ q: value.trim(), page: null })} placeholder="Email" label="Search subscribers" />
        <Select
          label="Show"
          value={show}
          onChange={(e) => url.set({ show: e.target.value === "active" ? null : e.target.value, page: null })}
          options={[
            { value: "active", label: "Active" },
            { value: "inactive", label: "Unsubscribed" },
            { value: "all", label: "All" },
          ]}
        />
        {list.data && (
          <span className="adm-muted a-note" role="status">
            <strong className="adm-num a-ink">{rows.length.toLocaleString("en-US")}</strong> {noun[rows.length === 1 ? 0 : 1]}
            {q ? " matching" : ""}
          </span>
        )}
      </Toolbar>
      {list.data && list.data.length >= LIMIT && <ErrorBanner error={`Only the latest ${LIMIT.toLocaleString("en-US")} are loaded, so counts and exports may be incomplete.`} />}
      <ErrorBanner error={list.error} onRetry={list.reload} />
      <DataTable
        caption="Newsletter subscribers"
        rows={visible}
        rowKey={(s) => s.id}
        loading={list.loading}
        empty={
          q ? (
            <EmptyState title="No matching subscribers" body="Search matches any part of the email address." />
          ) : (
            <EmptyState title="No subscribers yet" body="Addresses from the newsletter sign-up form appear here." />
          )
        }
        columns={[
          { key: "email", header: "Email", render: (s) => s.email },
          { key: "status", header: "Status", render: (s) => <Badge>{s.active ? "Active" : "Inactive"}</Badge> },
          { key: "joined", header: "Subscribed", secondary: true, render: (s) => formatDate(s.created_at) },
        ]}
      />
      <Pagination page={page} pageSize={PAGE_SIZE} count={visible.length} total={rows.length} onPage={(next) => url.set({ page: next > 1 ? next : null })} />
    </>
  );
}
