"use client";

import { useEffect, useRef, useState } from "react";

import { adminFetch, money, parseApiDate, useAdminQuery } from "../lib/adminApi";
import { printPosReceipt, sharePosReceipt, type PosReceipt } from "../lib/posReceipt";
import type { AdminPageProps } from "../ui/AdminApp";
import { Button, Card, EmptyState, ErrorBanner, FormError, PageHeader, Select } from "../ui/kit";

type Branch = { id: number; name: string; active: boolean };
type Sale = PosReceipt & { id: number; branch_id: number; shift_id: number | null };
const PAGE_SIZE = 30;

export default function SalesPage({ access }: AdminPageProps) {
  const branches = useAdminQuery("counter-sales-branches", () => adminFetch<Branch[]>("/admin/branches"));
  const [branchId, setBranchId] = useState<number | null>(null);
  const [mine, setMine] = useState(true);
  const [older, setOlder] = useState<Sale[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const pageEpoch = useRef(0);
  const activeBranches = (branches.data ?? []).filter((branch) => branch.active &&
    (access.is_admin || access.branch_ids.includes(branch.id)));

  useEffect(() => {
    if (!activeBranches.length) return;
    if (!branchId || !activeBranches.some((branch) => branch.id === branchId)) setBranchId(activeBranches[0].id);
  }, [branches.data, branchId]);
  useEffect(() => {
    pageEpoch.current += 1;
    setOlder([]); setHasMore(true); setLoadingOlder(false); setOlderError(null); setExpanded(null);
  }, [branchId, mine]);

  const first = useAdminQuery(branchId ? `counter-sales:${branchId}:${mine}` : null,
    () => adminFetch<Sale[]>("/admin/pos/sales", { query: { branch_id: branchId, mine, limit: PAGE_SIZE } }));
  const sales = [...(first.data ?? []), ...older];
  const loadOlder = async () => {
    const last = sales.at(-1);
    if (!branchId || !last || loadingOlder) return;
    const epoch = pageEpoch.current;
    setLoadingOlder(true); setOlderError(null);
    try {
      const rows = await adminFetch<Sale[]>("/admin/pos/sales", { query: { branch_id: branchId, mine, before_id: last.id, limit: PAGE_SIZE } });
      if (epoch !== pageEpoch.current) return;
      setOlder((current) => [...current, ...rows]);
      setHasMore(rows.length === PAGE_SIZE);
    } catch (cause) { if (epoch === pageEpoch.current) setOlderError(cause instanceof Error ? cause.message : "Could not load older sales."); }
    finally { if (epoch === pageEpoch.current) setLoadingOlder(false); }
  };

  return <div className="adm-sales-page">
    <PageHeader eyebrow="Store · Counter" title="Sales" actions={<Button onClick={() => { setOlder([]); setHasMore(true); first.reload(); }}>Refresh</Button>} />
    <p className="adm-muted">In-store receipts are kept here. Website and app purchases remain in Orders.</p>
    <ErrorBanner error={branches.error || first.error} onRetry={() => { branches.reload(); first.reload(); }} />
    <Card title="Counter receipts">
      <div className="adm-sales-filters">
        <Select label="Branch" value={String(branchId ?? "")} onChange={(event) => setBranchId(Number(event.target.value))}
          options={activeBranches.map((branch) => ({ value: String(branch.id), label: branch.name }))} />
        <div className="adm-sales-scope" role="group" aria-label="Whose sales">
          <Button variant={mine ? "primary" : "secondary"} onClick={() => setMine(true)}>My sales</Button>
          <Button variant={!mine ? "primary" : "secondary"} onClick={() => setMine(false)}>Branch sales</Button>
        </div>
      </div>
      {!branchId ? <EmptyState title="No assigned branch" body="Ask an owner to assign this account to a branch." />
        : first.loading ? <p className="adm-muted">Loading receipts…</p>
        : !sales.length ? <EmptyState title="No counter sales yet" body="Completed in-store checkouts will appear here. Scanning into a bill does not create a sale." />
        : <div className="adm-pos-results">{sales.map((sale) => <div className="adm-sales-entry" key={sale.number}>
          <div className="adm-pos-result">
            <div><strong>{sale.number}</strong><br /><span className="adm-muted">{parseApiDate(sale.created_at).toLocaleString()} · {sale.branch_name} · {sale.items.reduce((sum, item) => sum + item.quantity, 0)} items</span></div>
            <div className="adm-sales-entry-actions"><strong>{money(sale.total)}</strong><Button size="sm" onClick={() => setExpanded(expanded === sale.number ? null : sale.number)}>{expanded === sale.number ? "Hide" : "View"}</Button></div>
          </div>
          {expanded === sale.number && <div className="adm-sales-detail">
            {sale.items.map((item, index) => <div className="adm-pos-result" key={`${sale.number}-${index}`}><span>{item.product_name} · {item.variant_name} × {item.quantity}</span><strong>{money(item.line_total)}</strong></div>)}
            {sale.discount > 0 && <p>Discount: −{money(sale.discount)}</p>}
            <p>{sale.payment_method === "card_terminal" ? "Card terminal" : sale.payment_method === "transfer" ? "Bank transfer" : "Cash"} · Total {money(sale.total)}{sale.shift_id ? ` · Till #${sale.shift_id}` : ""}</p>
            <div className="adm-page-actions"><Button size="sm" onClick={() => printPosReceipt(sale)}>Print branded receipt</Button><Button size="sm" onClick={() => void sharePosReceipt(sale)}>Share PDF</Button></div>
          </div>}
        </div>)}</div>}
      {!!olderError && <FormError message={olderError} />}
      {sales.length > 0 && hasMore && (older.length > 0 || (first.data?.length ?? 0) === PAGE_SIZE) && <Button busy={loadingOlder} onClick={() => void loadOlder()}>Load older sales</Button>}
    </Card>
  </div>;
}
