"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminFetch, useAdminQuery } from "../lib/adminApi";
import type { AdminPageProps } from "../ui/AdminApp";
import { fmtDate, ScheduleBadge, scheduleState, Swatch } from "../ui/b-util";
import { Button, ButtonLink, ConfirmButton, DataTable, EmptyState, ErrorBanner, Grid, Loading, PageHeader, StatTile, useToast } from "../ui/kit";
import { ContentForm, type Row } from "./content/form";
import { TYPE_MAP, TYPES, type ContentType, type TypeSpec } from "./content/spec";

const listKey = (type: ContentType) => `content:${type}`;
const loadList = (type: ContentType) => () => adminFetch<Row[]>(`/admin/${type}`);
const sorted = (rows: Row[]) => [...rows].sort((a, b) => a.sort - b.sort || a.id - b.id);
const titleOf = (spec: TypeSpec, row: Row) => String(row[spec.titleKey] ?? "") || row.slug;

function Overview() {
  const query = useAdminQuery("content:overview", async () => {
    const lists = await Promise.all(TYPES.map((spec) => adminFetch<Row[]>(`/admin/${spec.key}`)));
    return Object.fromEntries(TYPES.map((spec, index) => [spec.key, lists[index]])) as Record<ContentType, Row[]>;
  });
  return (
    <>
      <PageHeader eyebrow="Storefront" title="Content" />
      <p className="adm-muted" style={{ marginTop: -8 }}>Everything the storefront and app show besides products. Changes go live within a minute.</p>
      <ErrorBanner error={query.error} onRetry={query.reload} />
      {!query.data && query.loading ? (
        <Loading label="Counting content" />
      ) : (
        <Grid columns={4}>
          {TYPES.map((spec) => {
            const rows = query.data?.[spec.key] ?? [];
            const live = rows.filter((row) => scheduleState(row) === "Live").length;
            return (
              <StatTile
                key={spec.key}
                label={spec.label}
                value={query.data ? String(rows.length) : "—"}
                hint={query.data ? `${live} live · ${spec.description}` : spec.description}
                href={`/admin/content/${spec.key}`}
              />
            );
          })}
        </Grid>
      )}
    </>
  );
}

function TypeList({ spec }: { spec: TypeSpec }) {
  const query = useAdminQuery(listKey(spec.key), loadList(spec.key));
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const rows = query.data ? sorted(query.data) : undefined;

  const move = async (index: number, delta: number) => {
    if (!rows) return;
    const next = [...rows];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    const optimistic = next.map((row, i) => ({ ...row, sort: i }));
    query.setData(optimistic);
    setBusy(true);
    try {
      const saved = await adminFetch<Row[]>(`/admin/${spec.key}/reorder`, { method: "POST", json: { ids: next.map((row) => row.id) } });
      query.setData(saved);
      toast("Order saved");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save the order", "bad");
      query.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Content"
        title={spec.label}
        back={{ href: "/admin/content", label: "Content" }}
        actions={<ButtonLink variant="primary" href={`/admin/content/${spec.key}/new`}>New {spec.singular}</ButtonLink>}
      />
      <p className="adm-muted" style={{ marginTop: -8 }}>{spec.description} Shown in this order on the storefront.</p>
      <ErrorBanner error={query.error} onRetry={query.reload} />
      <DataTable
        caption={spec.label}
        loading={query.loading}
        rows={rows}
        rowKey={(row) => row.id}
        rowHref={(row) => `/admin/content/${spec.key}/${row.id}`}
        empty={<EmptyState title={`No ${spec.label.toLowerCase()} yet`} action={<ButtonLink href={`/admin/content/${spec.key}/new`}>Create the first {spec.singular}</ButtonLink>} />}
        columns={[
          {
            key: "title", header: spec.singular.replace(/^./, (c) => c.toUpperCase()), render: (row) => (
              <span className="adm-b-title-cell">
                {spec.palette && <Swatch hex={row.bg_hex as string} />}
                <span>{titleOf(spec, row)}</span>
              </span>
            ),
          },
          { key: "sub", header: "Details", secondary: true, render: (row) => spec.subtitle?.(row) ?? <span className="adm-muted">{row.slug}</span> },
          ...(spec.schedule
            ? [{
                key: "window", header: "Schedule", secondary: true, render: (row: Row) =>
                  row.starts_at || row.ends_at ? (
                    <span className="adm-b-small">{row.starts_at ? fmtDate(row.starts_at as string, true) : "Now"} → {row.ends_at ? fmtDate(row.ends_at as string, true) : "No end"}</span>
                  ) : (
                    <span className="adm-muted">Always</span>
                  ),
              }]
            : []),
          { key: "status", header: "Status", render: (row) => <ScheduleBadge row={row as Row & { starts_at?: string | null; ends_at?: string | null }} /> },
          {
            key: "order", header: "Order", align: "right", render: (row) => {
              const index = rows?.findIndex((r) => r.id === row.id) ?? 0;
              return (
                <span className="adm-b-row-actions">
                  <Button size="sm" variant="ghost" disabled={busy || index === 0} onClick={() => move(index, -1)} aria-label={`Move ${titleOf(spec, row)} up`}>↑</Button>
                  <Button size="sm" variant="ghost" disabled={busy || index === (rows?.length ?? 0) - 1} onClick={() => move(index, 1)} aria-label={`Move ${titleOf(spec, row)} down`}>↓</Button>
                </span>
              );
            },
          },
        ]}
      />
      {!spec.schedule && <p className="adm-muted adm-b-small">FAQ entries have no schedule: use Visible to show or hide them.</p>}
    </>
  );
}

function Editor({ spec, id }: { spec: TypeSpec; id: string }) {
  const router = useRouter();
  const toast = useToast();
  const isNew = id === "new";
  const query = useAdminQuery(listKey(spec.key), loadList(spec.key));
  const row = isNew ? null : query.data?.find((r) => String(r.id) === id) ?? null;
  const nextSort = query.data?.length ? Math.max(...query.data.map((r) => r.sort)) + 1 : 0;
  const back = { href: `/admin/content/${spec.key}`, label: spec.label };

  if (!query.data) {
    return (
      <>
        <PageHeader eyebrow={spec.label} title={isNew ? `New ${spec.singular}` : "Edit"} back={back} />
        <ErrorBanner error={query.error} onRetry={query.reload} />
        {query.loading && <Loading />}
      </>
    );
  }
  if (!isNew && !row) {
    return (
      <>
        <PageHeader eyebrow={spec.label} title="Not found" back={back} />
        <EmptyState title={`This ${spec.singular} no longer exists`} action={<ButtonLink href={back.href}>Back to {spec.label.toLowerCase()}</ButtonLink>} />
      </>
    );
  }

  const remove = async () => {
    if (!row) return;
    try {
      await adminFetch(`/admin/${spec.key}/${row.id}`, { method: "DELETE" });
      toast(`${spec.singular.replace(/^./, (c) => c.toUpperCase())} deleted`);
      query.setData(query.data!.filter((r) => r.id !== row.id));
      router.push(back.href);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete", "bad");
    }
  };

  return (
    <>
      <PageHeader
        eyebrow={spec.label}
        title={row ? titleOf(spec, row) : `New ${spec.singular}`}
        back={back}
        actions={row ? (
          <>
            <ScheduleBadge row={row as Row & { starts_at?: string | null; ends_at?: string | null }} />
            <ConfirmButton confirmLabel={`Delete ${spec.singular}`} onConfirm={remove}>Delete</ConfirmButton>
          </>
        ) : undefined}
      />
      {row && <p className="adm-muted adm-b-small" style={{ marginTop: -12 }}>Tip: to take it down temporarily, switch Visible off instead of deleting.</p>}
      <ContentForm
        key={row ? `${row.id}` : "new"}
        spec={spec}
        row={row}
        nextSort={nextSort}
        onCancel={() => router.push(back.href)}
        onSubmit={async (body) => {
          const saved = row
            ? await adminFetch<Row>(`/admin/${spec.key}/${row.id}`, { method: "PUT", json: body })
            : await adminFetch<Row>(`/admin/${spec.key}`, { method: "POST", json: body });
          const list = query.data ?? [];
          query.setData(row ? list.map((r) => (r.id === saved.id ? saved : r)) : [...list, saved]);
          toast(row ? "Saved. It is live on the storefront." : `${spec.singular.replace(/^./, (c) => c.toUpperCase())} created`);
          if (!row) router.replace(`/admin/content/${spec.key}/${saved.id}`);
        }}
      />
    </>
  );
}

export default function ContentPage({ segments }: AdminPageProps) {
  const [, type, id] = segments;
  if (!type) return <Overview />;
  const spec = TYPE_MAP[type as ContentType];
  if (!spec) {
    return (
      <>
        <PageHeader title="Unknown content type" back={{ href: "/admin/content", label: "Content" }} />
        <EmptyState title={`There is no "${type}" content`} action={<Link href="/admin/content">See all content types</Link>} />
      </>
    );
  }
  return id ? <Editor key={`${type}:${id}`} spec={spec} id={id} /> : <TypeList key={type} spec={spec} />;
}
