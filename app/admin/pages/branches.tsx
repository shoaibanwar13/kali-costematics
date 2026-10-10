"use client";

import { useState } from "react";
import { adminFetch, useAction, useAdminQuery } from "../lib/adminApi";
import type { AdminPageProps } from "../ui/AdminApp";
import { Badge, Button, Card, DataTable, EmptyState, ErrorBanner, FormError, Modal, PageHeader, Pagination, SearchInput, Select, Tabs, TextArea, TextInput, Toolbar, useToast, type Column } from "../ui/kit";

type Branch = { id: number; code: string; name: string; address: string | null; active: boolean; is_online_source: boolean; pos_operations_enabled: boolean; stock_units: number };
type StockRow = { variant_id: number; product_id: number; product_name: string; variant_name: string; sku: string; active: boolean; branch_stock: number; online_stock: number | null; total_stock: number };
type Inventory = { total: number; items: StockRow[] };
type Movement = { id: number; variant_id: number; branch_id: number; delta: number; quantity_after: number; reason: string; reference: string | null; note: string | null; created_at: string };
type Tab = "branches" | "inventory";

export default function BranchesPage({ access }: AdminPageProps) {
  const toast = useToast();
  const canAdjust = access.permissions.includes("inventory.adjust");
  const canTransfer = access.permissions.includes("inventory.transfer");
  const [tab, setTab] = useState<Tab>("branches");
  const [selected, setSelected] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [branchOpen, setBranchOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [stockRow, setStockRow] = useState<StockRow | null>(null);
  const [transferRow, setTransferRow] = useState<StockRow | null>(null);
  const branches = useAdminQuery("branches", () => adminFetch<Branch[]>("/admin/branches"));
  const branchId = selected ?? branches.data?.[0]?.id ?? null;
  const inventory = useAdminQuery(branchId && tab === "inventory" ? `inventory:${branchId}:${search}:${page}` : null,
    () => adminFetch<Inventory>("/admin/inventory", { query: { branch_id: branchId, q: search, limit: 50, offset: (page - 1) * 50 } }));
  const movements = useAdminQuery(branchId && tab === "inventory" ? `movements:${branchId}` : null,
    () => adminFetch<Movement[]>("/admin/inventory/movements", { query: { branch_id: branchId, limit: 12 } }));
  const refresh = () => { branches.reload(); inventory.reload(); movements.reload(); };

  const branchColumns: Column<Branch>[] = [
    { key: "name", header: "Branch", render: (row) => <><strong>{row.name}</strong>{row.is_online_source && <span className="adm-muted"> · Online stock source</span>}</> },
    { key: "address", header: "Address", secondary: true, render: (row) => row.address || <span className="adm-muted">Not set</span> },
    { key: "units", header: "Stock units", align: "right", render: (row) => <span className="adm-num">{row.stock_units}</span> },
    { key: "status", header: "Status", render: (row) => <><Badge>{row.active ? "Active" : "Inactive"}</Badge>{row.pos_operations_enabled && <span className="adm-muted"> · Till shifts on</span>}</> },
    { key: "actions", header: "Actions", align: "right", render: (row) => <span className="adm-page-actions"><Button size="sm" variant="ghost" onClick={() => { setSelected(row.id); setTab("inventory"); setPage(1); }}>View stock</Button>{access.is_admin && <Button size="sm" onClick={() => setEditing(row)}>Edit</Button>}</span> },
  ];
  const stockColumns: Column<StockRow>[] = [
    { key: "product", header: "Product / variant", render: (row) => <><strong>{row.product_name}</strong><br /><span className="adm-muted">{row.variant_name}</span></> },
    { key: "sku", header: "SKU", secondary: true, render: (row) => <span className="adm-mono">{row.sku}</span> },
    { key: "branch", header: "This branch", align: "right", render: (row) => <strong className="adm-num">{row.branch_stock}</strong> },
    { key: "online", header: "Online", align: "right", secondary: true, render: (row) => <span className="adm-num">{row.online_stock ?? "—"}</span> },
    { key: "all", header: access.is_admin ? "All branches" : "Assigned branches", align: "right", secondary: true, render: (row) => <span className="adm-num">{row.total_stock}</span> },
    { key: "actions", header: "Actions", align: "right", render: (row) => <span className="adm-page-actions">{canAdjust && <Button size="sm" onClick={() => setStockRow(row)}>Adjust</Button>}{canTransfer && <Button size="sm" variant="ghost" disabled={branches.data?.filter((b) => b.active).length === 1} onClick={() => setTransferRow(row)}>Transfer</Button>}</span> },
  ];
  const movementColumns: Column<Movement>[] = [
    { key: "when", header: "When", render: (row) => new Date(row.created_at).toLocaleString() },
    { key: "variant", header: "Variant ID", secondary: true, render: (row) => row.variant_id },
    { key: "reason", header: "Reason", render: (row) => row.reason.replaceAll("_", " ") },
    { key: "change", header: "Change", align: "right", render: (row) => <span className="adm-num">{row.delta > 0 ? "+" : ""}{row.delta}</span> },
    { key: "balance", header: "After", align: "right", render: (row) => <span className="adm-num">{row.quantity_after}</span> },
  ];

  return <>
    <PageHeader eyebrow="Store · Operations" title="Branches & inventory" actions={access.is_admin ? <Button variant="primary" onClick={() => setBranchOpen(true)}>Add branch</Button> : undefined} />
    <Tabs<Tab> tabs={[{ key: "branches", label: "Branches", count: branches.data?.length }, { key: "inventory", label: "Inventory" }]} value={tab} onChange={setTab} label="Branch management" />
    <p className="adm-muted">Existing catalog stock starts at Main location. Only Main location stock is offered at online checkout; other branches keep separate counts.</p>
    <ErrorBanner error={branches.error} onRetry={branches.reload} />
    {tab === "branches" ? <>
      <DataTable columns={branchColumns} rows={branches.data} rowKey={(row) => row.id} loading={branches.loading} empty="No branches yet." caption="Kali branches" />
      <div style={{ marginTop: 20 }}><Card title="How stock works"><p className="adm-muted">Create a branch, transfer units from Main location, or record received stock at that branch. Every change is recorded in inventory history. Main location remains the online fulfillment source for this phase.</p></Card></div>
    </> : branchId ? <>
      <Toolbar>
        <Select label="Branch" value={String(branchId)} onChange={(event) => { setSelected(Number(event.target.value)); setPage(1); }} options={(branches.data ?? []).map((row) => ({ value: String(row.id), label: row.name }))} />
        <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Product, shade, or SKU" label="Search inventory" />
      </Toolbar>
      <ErrorBanner error={inventory.error} onRetry={inventory.reload} />
      <DataTable columns={stockColumns} rows={inventory.data?.items} rowKey={(row) => row.variant_id} loading={inventory.loading} empty="No matching variants." caption="Branch stock by product variant" />
      <Pagination page={page} pageSize={50} count={inventory.data?.items.length ?? 0} total={inventory.data?.total} onPage={setPage} />
      <div style={{ marginTop: 20 }}><Card title="Recent stock movements"><ErrorBanner error={movements.error} onRetry={movements.reload} /><DataTable columns={movementColumns} rows={movements.data} rowKey={(row) => row.id} loading={movements.loading} empty="No stock movements yet." caption="Recent branch inventory history" /></Card></div>
    </> : <EmptyState title="No branch selected" body="Add a branch to start tracking its stock." />}

    {(branchOpen || editing !== null) && <BranchModal key={editing?.id ?? "new"} branch={editing} onClose={() => { setBranchOpen(false); setEditing(null); }} onSaved={(row) => { setSelected(row.id); refresh(); toast(editing ? "Branch updated" : "Branch added"); setBranchOpen(false); setEditing(null); }} />}
    {stockRow && branchId && <AdjustModal row={stockRow} branchId={branchId} onClose={() => setStockRow(null)} onSaved={() => { refresh(); toast("Stock updated"); setStockRow(null); }} />}
    {transferRow && branchId && <TransferModal row={transferRow} branchId={branchId} branches={branches.data ?? []} onClose={() => setTransferRow(null)} onSaved={() => { refresh(); toast("Stock transferred"); setTransferRow(null); }} />}
  </>;
}

function BranchModal({ branch, onClose, onSaved }: { branch: Branch | null; onClose: () => void; onSaved: (row: Branch) => void }) {
  const [name, setName] = useState(branch?.name ?? "");
  const [address, setAddress] = useState(branch?.address ?? "");
  const [active, setActive] = useState(branch?.active ?? true);
  const [posEnabled, setPosEnabled] = useState(branch?.pos_operations_enabled ?? false);
  const action = useAction();
  const save = async () => {
    if (branch && posEnabled && !branch.pos_operations_enabled && !window.confirm(`Enable till-shift rules for ${branch.name}? Staff must open a shift before recording sales or refunds. Verify their app is updated first.`)) return;
    const result = await action.run(() => adminFetch<Branch>(branch ? `/admin/branches/${branch.id}` : "/admin/branches", {
      method: branch ? "PATCH" : "POST", json: branch ? { name, address, active, pos_operations_enabled: posEnabled } : { name, address },
    }));
    if (result) onSaved(result);
  };
  return <Modal open onClose={onClose} title={branch ? "Edit branch" : "Add branch"} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={action.busy} disabled={name.trim().length < 2} onClick={save}>Save branch</Button></>}>
    <div className="adm-form"><TextInput label="Branch name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} /><TextArea label="Address (optional)" value={address} maxLength={300} onChange={(event) => setAddress(event.target.value)} />
      {branch && !branch.is_online_source && <label className="adm-toggle-row"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> Active branch</label>}
      {branch?.is_online_source && <p className="adm-muted">The online/main location cannot be deactivated.</p>}
      {branch && <label className="adm-toggle-row"><input type="checkbox" checked={posEnabled} onChange={(event) => setPosEnabled(event.target.checked)} /> Enable daily POS till shifts, returns, and reconciliation</label>}
      {branch && <p className="adm-muted">Roll out one branch at a time. Enabling this requires an open shift before POS sales, including sales from the mobile app. Online checkout is unaffected.</p>}
      <FormError message={action.error} /></div>
  </Modal>;
}

function AdjustModal({ row, branchId, onClose, onSaved }: { row: StockRow; branchId: number; onClose: () => void; onSaved: () => void }) {
  const [count, setCount] = useState(String(row.branch_stock));
  const [reason, setReason] = useState("recount");
  const [note, setNote] = useState("");
  const action = useAction();
  const value = Number(count);
  const save = async () => {
    const result = await action.run(() => adminFetch<{ stock: number }>("/admin/inventory/adjust", { method: "POST", json: { variant_id: row.variant_id, branch_id: branchId, stock: value, reason, note } }));
    if (result) onSaved();
  };
  return <Modal open onClose={onClose} title={`Adjust ${row.product_name} · ${row.variant_name}`} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={action.busy} disabled={!Number.isInteger(value) || value < 0 || value === row.branch_stock} onClick={save}>Save count</Button></>}>
    <div className="adm-form"><p className="adm-muted">Current stock at this branch: {row.branch_stock}. Set the verified new count and record why it changed.</p>
      <TextInput label="New stock count" type="number" min={0} step={1} value={count} onChange={(event) => setCount(event.target.value)} />
      <Select label="Reason" value={reason} onChange={(event) => setReason(event.target.value)} options={["recount", "received", "correction", "damaged", "loss", "other"].map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }))} />
      <TextArea label="Note (optional)" value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} /><FormError message={action.error} />
    </div>
  </Modal>;
}

function TransferModal({ row, branchId, branches, onClose, onSaved }: { row: StockRow; branchId: number; branches: Branch[]; onClose: () => void; onSaved: () => void }) {
  const targets = branches.filter((branch) => branch.active && branch.id !== branchId);
  const [destination, setDestination] = useState(targets[0]?.id ?? 0);
  const [quantity, setQuantity] = useState("1");
  const [note, setNote] = useState("");
  const action = useAction();
  const amount = Number(quantity);
  const save = async () => {
    const result = await action.run(() => adminFetch<{ reference: string }>("/admin/inventory/transfers", { method: "POST", json: { variant_id: row.variant_id, source_branch_id: branchId, destination_branch_id: destination, quantity: amount, note } }));
    if (result) onSaved();
  };
  return <Modal open onClose={onClose} title={`Transfer ${row.product_name} · ${row.variant_name}`} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={action.busy} disabled={!destination || !Number.isInteger(amount) || amount < 1 || amount > row.branch_stock} onClick={save}>Transfer stock</Button></>}>
    <div className="adm-form"><p className="adm-muted">Available at this branch: {row.branch_stock}. A transfer deducts here and adds the same quantity at the destination.</p>
      <Select label="Destination branch" value={String(destination)} onChange={(event) => setDestination(Number(event.target.value))} options={targets.map((branch) => ({ value: String(branch.id), label: branch.name }))} />
      <TextInput label="Quantity" type="number" min={1} max={row.branch_stock} step={1} value={quantity} onChange={(event) => setQuantity(event.target.value)} />
      <TextArea label="Note (optional)" value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} /><FormError message={action.error} />
    </div>
  </Modal>;
}
