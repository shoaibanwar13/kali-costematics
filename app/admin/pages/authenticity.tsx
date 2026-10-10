"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { adminDownload, adminFetch, useAction, useAdminQuery } from "../lib/adminApi";
import type { AdminPageProps } from "../ui/AdminApp";
import { fmtDate, Note } from "../ui/b-util";
import { Badge, Button, Card, ConfirmButton, DataTable, DefinitionList, ErrorBanner, FormError, Loading, Modal, PageHeader, Pagination, Select, TextInput, useToast } from "../ui/kit";
import type { ProductSummary } from "./products/types";

/**
 * Authenticity codes. The store issues one code per unit for a production batch, prints them as QR codes on the
 * box or seal, and shoppers scan them to check the unit is genuine (the website's /verify page). A code checked
 * by many different people is the sign of a copy; those and never-issued codes are listed here.
 */

type Batch = {
  id: number; product_id: number; product: string | null; variant: string | null; batch_code: string; manufactured_on: string | null; expires_on: string | null;
  note: string | null; status: string; created_at: string; codes: number; checked: number; registered: number;
};
type Summary = {
  enabled: boolean; suspicious_after: number; verify_base: string; address_is_public: boolean; codes: number; checked: number; registered: number; checks_30_days: number; unknown_30_days: number;
  suspicious: { code: string; people: number; checks: number; status: string; batch_id: number; product: string | null; batch_code: string; last_checked_at: string | null }[];
  unknown: { code: string; checks: number; last_checked_at: string | null }[];
};
type Labels = { batch: Batch; total: number; page: number; per_page: number; labels: { code: string; url: string; svg: string }[] };

const PER_PAGE = 40;

function NewBatch({ onDone, onCancel }: { onDone: (batch: Batch) => void; onCancel: () => void }) {
  const products = useAdminQuery("authenticity:products", () => adminFetch<ProductSummary[]>("/admin/product-summaries"));
  const [productId, setProductId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [batchCode, setBatchCode] = useState("");
  const [made, setMade] = useState("");
  const [expires, setExpires] = useState("");
  const [quantity, setQuantity] = useState("100");
  const [note, setNote] = useState("");
  const action = useAction();
  const rows = useMemo(() => (products.data ?? []).filter((row) => row.category !== "Gift cards" && row.category !== "Membership"), [products.data]);
  const product = rows.find((row) => String(row.id) === productId);
  const variants = (product?.all_variants ?? []).filter((variant) => variant.active);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const count = Number(quantity);
    if (!productId) return action.setError("Choose the product.");
    if (!batchCode.trim()) return action.setError("Enter the batch or lot number printed on the pack.");
    if (!Number.isInteger(count) || count < 1 || count > 5000) return action.setError("Quantity is a whole number from 1 to 5000. Make a second batch for more.");
    if (made && expires && expires <= made) return action.setError("The best-before date must be after the manufacture date.");
    const batch = await action.run(() =>
      adminFetch<Batch>("/admin/authenticity/batches", {
        method: "POST",
        json: { product_id: Number(productId), variant_id: variantId ? Number(variantId) : null, batch_code: batchCode.trim(), manufactured_on: made || null, expires_on: expires || null, quantity: count, note: note.trim() || null },
      }),
    );
    if (batch) onDone(batch);
  };
  return (
    <form className="adm-form" onSubmit={submit} noValidate>
      <ErrorBanner error={products.error} onRetry={products.reload} />
      <Select label="Product" value={productId} onChange={(e) => { setProductId(e.target.value); setVariantId(""); }}
        options={[{ value: "", label: products.loading ? "Loading…" : "Choose a product" }, ...rows.map((row) => ({ value: String(row.id), label: row.name }))]} />
      {variants.length > 1 && (
        <Select label="Shade, colour or size" value={variantId} onChange={(e) => setVariantId(e.target.value)}
          options={[{ value: "", label: "Not specific (any)" }, ...variants.map((variant) => ({ value: String(variant.id), label: variant.name }))]} hint="Choose one when the boxes are printed per shade." />
      )}
      <div className="adm-form-row">
        <TextInput label="Batch or lot number" value={batchCode} maxLength={40} onChange={(e) => setBatchCode(e.target.value)} hint="As printed on the pack, e.g. L2410A." />
        <TextInput label="How many units" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} hint="One code is made per unit." />
      </div>
      <div className="adm-form-row">
        <TextInput label="Made on" type="date" value={made} onChange={(e) => setMade(e.target.value)} />
        <TextInput label="Best before" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} hint="Shown to the shopper when they scan." />
      </div>
      <TextInput label="Note (internal)" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
      <FormError message={action.error} />
      <div className="adm-actions">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" busy={action.busy}>Make the codes</Button>
      </div>
    </form>
  );
}

/** /admin/authenticity/{id}: the batch's codes as QR labels, a page at a time, for the browser's Print. */
function LabelSheet({ batchId }: { batchId: number }) {
  const [page, setPage] = useState(1);
  const query = useAdminQuery(`authenticity:labels:${batchId}:${page}`, () => adminFetch<Labels>(`/admin/authenticity/batches/${batchId}/labels`, { query: { page, per_page: PER_PAGE } }));
  const data = query.data;
  return (
    <>
      <div className="a-auth-noprint">
        <PageHeader eyebrow="Authenticity" title={data ? `Labels: ${data.batch.product ?? "Product"}${data.batch.variant ? ` · ${data.batch.variant}` : ""}` : "Labels"} back={{ href: "/admin/authenticity", label: "Batches" }}
          actions={<><Button onClick={() => window.print()} disabled={!data}>Print this page</Button><Button variant="primary" onClick={() => adminDownload(`/admin/authenticity/batches/${batchId}/codes.csv`, `kali-codes-batch-${batchId}.csv`)}>Download all as CSV</Button></>} />
        <Note>
          Each square is one unit&apos;s code. Print on label paper and put one on each box or over its seal, or send the CSV to your packaging printer. Batch {data?.batch.batch_code ?? ""}: {data?.total ?? 0} codes.
        </Note>
        <ErrorBanner error={query.error} onRetry={query.reload} />
        {!data && query.loading && <Loading label="Loading labels" />}
      </div>
      {data && (
        <>
          <ul className="a-auth-labels">
            {data.labels.map((label) => (
              <li key={label.code}>
                {/* The SVG is drawn by our own API (authenticity.labels) from the code, not from anything a shopper typed. */}
                <span className="a-auth-qr" dangerouslySetInnerHTML={{ __html: label.svg }} />
                <b>{label.code}</b>
                <span>Scan to check it is genuine</span>
              </li>
            ))}
          </ul>
          <div className="a-auth-noprint">
            <Pagination page={page} pageSize={PER_PAGE} count={data.labels.length} total={data.total} onPage={setPage} />
          </div>
        </>
      )}
    </>
  );
}

export default function AuthenticityPage({ segments }: AdminPageProps) {
  const batchId = segments[1] && /^\d+$/.test(segments[1]) ? Number(segments[1]) : null;
  if (batchId) return <LabelSheet batchId={batchId} />;
  return <Batches />;
}

function Batches() {
  const toast = useToast();
  const summary = useAdminQuery("authenticity:summary", () => adminFetch<Summary>("/admin/authenticity"));
  const batches = useAdminQuery("authenticity:batches", () => adminFetch<Batch[]>("/admin/authenticity/batches"));
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = () => {
    batches.reload();
    summary.reload();
  };
  const act = async (batch: Batch, run: () => Promise<unknown>, done: string) => {
    setBusyId(batch.id);
    setError(null);
    try {
      await run();
      toast(done);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work. Please try again.");
    } finally {
      setBusyId(null);
    }
  };
  const data = summary.data;
  return (
    <>
      <PageHeader eyebrow="Store" title="Authenticity codes" actions={<Button variant="primary" onClick={() => setCreating(true)}>New batch of codes</Button>} />
      <ErrorBanner error={summary.error ?? batches.error} onRetry={reload} />
      {data && !data.address_is_public && (
        <Note tone="warn">
          Do not print codes yet. Each QR code carries the address <span className="adm-mono">{data.verify_base}</span>, which only works on this computer.
          Set PUBLIC_URL in the server&apos;s .env to your real website address (https) and restart it first: a printed code cannot be changed afterwards.
        </Note>
      )}
      {data && !data.enabled && <Note tone="warn">Product verification is switched off under Settings, so shoppers who scan a code see &quot;not available&quot;.</Note>}
      {data && (
        <Card>
          <DefinitionList
            items={[
              ["Codes issued", `${data.codes} (${data.checked} checked by a shopper, ${data.registered} registered to an account)`],
              ["Checks in the last 30 days", `${data.checks_30_days}, of which ${data.unknown_30_days} were for codes you never issued`],
              ["Flagged as a possible copy", `After ${data.suspicious_after} different people have checked the same code (change it under Settings > Advanced > authenticity)`],
            ]}
          />
        </Card>
      )}
      {data && data.suspicious.length > 0 && (
        <Card title="Codes checked by too many people">
          <Note tone="warn">One unit is checked by its buyer and perhaps a friend. These codes have been checked by many different people, which usually means the code was copied onto fake boxes.</Note>
          <DataTable
            rowKey={(row) => row.code}
            rows={data.suspicious}
            columns={[
              { key: "code", header: "Code", render: (row) => <span className="adm-mono">{row.code}</span> },
              { key: "product", header: "Product", render: (row) => `${row.product ?? ""} · batch ${row.batch_code}` },
              { key: "people", header: "People", render: (row) => String(row.people) },
              { key: "checks", header: "Checks", render: (row) => String(row.checks) },
              { key: "last", header: "Last checked", render: (row) => fmtDate(row.last_checked_at, true) },
              { key: "status", header: "", render: (row) => (row.status === "void" ? <Badge tone="bad">Withdrawn</Badge> : <Link href={`/admin/authenticity/${row.batch_id}`}>Batch</Link>) },
            ]}
          />
        </Card>
      )}
      {data && data.unknown.length > 0 && (
        <Card title="Codes that were never issued (last 30 days)">
          <p className="adm-muted adm-b-small" style={{ marginTop: 0 }}>Someone scanned or typed these. A mistyped code looks like this too, but the same unknown code checked many times points to fakes carrying an invented code.</p>
          <DataTable
            rowKey={(row) => row.code}
            rows={data.unknown}
            columns={[
              { key: "code", header: "Code", render: (row) => <span className="adm-mono">{row.code}</span> },
              { key: "checks", header: "Checks", render: (row) => String(row.checks) },
              { key: "last", header: "Last checked", render: (row) => fmtDate(row.last_checked_at, true) },
            ]}
          />
        </Card>
      )}
      <Card title="Batches">
        <FormError message={error} />
        <DataTable
          loading={batches.loading && !batches.data}
          rowKey={(row) => String(row.id)}
          rows={batches.data ?? []}
          empty="No codes yet. Make a batch for a product, then print the labels or send the file to your printer."
          columns={[
            { key: "product", header: "Product", render: (row) => <><b>{row.product ?? "Deleted product"}</b>{row.variant ? ` · ${row.variant}` : ""}</> },
            { key: "batch", header: "Batch", render: (row) => <span className="adm-mono">{row.batch_code}</span> },
            { key: "codes", header: "Codes", render: (row) => `${row.codes} (${row.checked} checked)` },
            { key: "expires", header: "Best before", render: (row) => (row.expires_on ? fmtDate(row.expires_on) : "Not set") },
            { key: "status", header: "Status", render: (row) => <Badge tone={row.status === "void" ? "bad" : "good"}>{row.status === "void" ? "Withdrawn" : "Active"}</Badge> },
            {
              key: "actions", header: "",
              render: (row) => (
                <span className="a-inline">
                  <Link href={`/admin/authenticity/${row.id}`}>Labels</Link>
                  <Button size="sm" variant="ghost" onClick={() => adminDownload(`/admin/authenticity/batches/${row.id}/codes.csv`, `kali-codes-batch-${row.id}.csv`)}>CSV</Button>
                  {row.status === "void" ? (
                    <Button size="sm" busy={busyId === row.id} onClick={() => act(row, () => adminFetch(`/admin/authenticity/batches/${row.id}/void`, { method: "POST", json: { void: false } }), "Batch restored")}>Restore</Button>
                  ) : (
                    <ConfirmButton size="sm" confirmLabel="Withdraw" busy={busyId === row.id} onConfirm={() => act(row, () => adminFetch(`/admin/authenticity/batches/${row.id}/void`, { method: "POST", json: { void: true } }), "Batch withdrawn: its codes now read as withdrawn")}>Withdraw</ConfirmButton>
                  )}
                  {row.checked === 0 && row.registered === 0 && (
                    <ConfirmButton size="sm" confirmLabel="Delete" busy={busyId === row.id} onConfirm={() => act(row, () => adminFetch(`/admin/authenticity/batches/${row.id}`, { method: "DELETE" }), "Batch deleted")}>Delete</ConfirmButton>
                  )}
                </span>
              ),
            },
          ]}
        />
      </Card>
      <Modal open={creating} onClose={() => setCreating(false)} title="New batch of codes">
        {creating && <NewBatch onCancel={() => setCreating(false)} onDone={(batch) => { setCreating(false); toast(`${batch.codes} codes made`); reload(); }} />}
      </Modal>
    </>
  );
}
