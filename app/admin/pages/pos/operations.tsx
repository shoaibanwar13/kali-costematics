"use client";

import Link from "next/link";
import { useState } from "react";
import { adminFetch, money, parseApiDate, useAction, useAdminQuery } from "../../lib/adminApi";
import { Button, Card, ErrorBanner, FormError } from "../../ui/kit";

type Branch = { id: number; name: string; pos_operations_enabled: boolean };
type Access = { id: number; is_admin: boolean; permissions: string[] };
type Shift = { id: number; opened_by: number; closed_at: string | null; opening_cash: number; expected_cash: number; counted_cash: number | null; difference: number | null; sale_count: number; sales: number; cash_sales: number; refund_count: number; refunds: number; cash_refunds: number };
type Receipt = { number: string; branch_id: number; branch_name: string; total: number; discount: number; items: { id: number; product_name: string; variant_name: string; quantity: number; unit_price: number }[] };
type ReturnRow = { number: string; sale_number: string; product_name: string; variant_name: string; quantity: number; refund: number; refund_method: string; restocked: boolean; actor_id: number; created_at: string };
type RefundQuote = { refund: number; remaining: number; quantity: number };
type Report = { branches: { branch_id: number; branch_name: string; sale_count: number; gross: number; discounts: number; return_count: number; refunded: number; net: number; cash: number; card_terminal: number; transfer: number }[]; total: { sale_count: number; gross: number; refunded: number; net: number }; online: { placed_orders: number; placed_value: number; note: string } | null };

function localDate() { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; }
function nextDay(value: string) { const date = new Date(`${value}T00:00:00`); date.setDate(date.getDate() + 1); return date.toISOString(); }

export default function PosOperations({ branch, access, lastSaleNumber }: { branch: Branch | null; access: Access; lastSaleNumber: string | null }) {
  const branchId = branch?.id ?? null;
  const [opening, setOpening] = useState("0");
  const [counted, setCounted] = useState("");
  const [closeNote, setCloseNote] = useState("");
  const [receiptNumber, setReceiptNumber] = useState("");
  const [returnReceipt, setReturnReceipt] = useState<Receipt | null>(null);
  const [returnItemId, setReturnItemId] = useState(0);
  const [returnQuantity, setReturnQuantity] = useState("1");
  const [returnMethod, setReturnMethod] = useState<"cash" | "card_terminal" | "transfer">("cash");
  const [returnReason, setReturnReason] = useState("");
  const [restock, setRestock] = useState(false);
  const [refundConfirmed, setRefundConfirmed] = useState(false);
  const [returnKey, setReturnKey] = useState(() => crypto.randomUUID().replaceAll("-", ""));
  const [since, setSince] = useState(localDate);
  const [until, setUntil] = useState(localDate);
  const [allBranches, setAllBranches] = useState(false);
  const shiftAction = useAction();
  const returnAction = useAction();
  const receiptAction = useAction();
  const shifts = useAdminQuery(branchId && branch?.pos_operations_enabled ? `pos-shifts:${branchId}:${lastSaleNumber ?? ""}` : null,
    () => adminFetch<Shift[]>("/admin/pos/operations/shifts", { query: { branch_id: branchId } }));
  const returns = useAdminQuery(branchId && branch?.pos_operations_enabled ? `pos-returns:${branchId}:${lastSaleNumber ?? ""}` : null,
    () => adminFetch<ReturnRow[]>("/admin/pos/operations/returns", { query: { branch_id: branchId } }));
  const canReport = access.is_admin || access.permissions.includes("pos.report");
  const report = useAdminQuery(canReport && branchId && since <= until ? `pos-report:${allBranches && access.is_admin ? "all" : branchId}:${since}:${until}:${lastSaleNumber ?? ""}` : null,
    () => adminFetch<Report>("/admin/pos/operations/report", { query: {
      branch_id: allBranches && access.is_admin ? null : branchId,
      since: new Date(`${since}T00:00:00`).toISOString(), until: nextDay(until),
    } }));
  const current = shifts.data?.find((row) => !row.closed_at);
  const chosen = returnReceipt?.items.find((item) => item.id === returnItemId);
  const refundQuote = useAdminQuery(returnReceipt && chosen && Number.isInteger(Number(returnQuantity)) && Number(returnQuantity) > 0
    ? `pos-refund-quote:${returnReceipt.number}:${chosen.id}:${returnQuantity}` : null,
  () => adminFetch<RefundQuote>("/admin/pos/operations/returns/quote", { query: {
    sale_number: returnReceipt?.number, sale_item_id: chosen?.id, quantity: Number(returnQuantity),
  } }));

  const startShift = async () => {
    if (!branchId) return;
    const done = await shiftAction.run(() => adminFetch<Shift>("/admin/pos/operations/shifts", { method: "POST", json: { branch_id: branchId, opening_cash: Number(opening) } }));
    if (done) { shifts.reload(); setOpening("0"); }
  };
  const closeShift = async () => {
    if (!current) return;
    const done = await shiftAction.run(() => adminFetch<Shift>(`/admin/pos/operations/shifts/${current.id}/close`, { method: "POST", json: { counted_cash: Number(counted), note: closeNote } }));
    if (done) { shifts.reload(); setCounted(""); setCloseNote(""); }
  };
  const loadReceipt = async () => {
    if (!receiptNumber.trim()) return;
    const found = await receiptAction.run(() => adminFetch<Receipt>(`/admin/pos/sales/${encodeURIComponent(receiptNumber.trim())}`));
    if (found) {
      if (found.branch_id !== branchId) { receiptAction.setError("This receipt belongs to another branch."); return; }
      setReturnReceipt(found); setReturnItemId(found.items[0]?.id ?? 0);
      setReturnKey(crypto.randomUUID().replaceAll("-", ""));
    }
  };
  const saveReturn = async () => {
    if (!returnReceipt || !chosen || !refundQuote.data) return;
    const done = await returnAction.run(() => adminFetch<ReturnRow>("/admin/pos/operations/returns", { method: "POST", json: {
      sale_number: returnReceipt.number, sale_item_id: chosen.id, quantity: Number(returnQuantity), request_key: returnKey,
      refund_method: returnMethod, refund_confirmed: refundConfirmed, restock, reason: returnReason,
    } }));
    if (done) {
      returns.reload(); shifts.reload(); report.reload(); setReturnReceipt(null); setReceiptNumber("");
      setRefundConfirmed(false); setReturnReason(""); setRestock(false); setReturnKey(crypto.randomUUID().replaceAll("-", ""));
    }
  };

  return <>
    <Card title="Daily till shift">
      {!branch?.pos_operations_enabled ? <p className="adm-muted">Daily till operations are not enabled at this branch. The owner is piloting them at one location first; existing counter sales still work here.</p> : <>
        <p className="adm-muted">An open shift is required for counter sales and refunds at this pilot branch. The expected cash is opening float + cash sales − cash refunds.</p>
        <ErrorBanner error={shifts.error} onRetry={shifts.reload} />
        <Button size="sm" onClick={shifts.reload}>Refresh till status</Button>
        {current ? <div className="adm-pos-operations">
          <p><strong>Shift #{current.id} open</strong> · {current.sale_count} sales · {current.refund_count} refunds</p>
          <p>Opening {money(current.opening_cash)} · cash sales {money(current.cash_sales)} · cash refunds {money(current.cash_refunds)}</p>
          <p><strong>Expected in till: {money(current.expected_cash)}</strong></p>
          <label htmlFor="pos-counted">Counted cash</label><input id="pos-counted" className="adm-input" type="number" min="0" step="0.01" value={counted} onChange={(event) => setCounted(event.target.value)} />
          <label htmlFor="pos-close-note">Reconciliation note (optional)</label><input id="pos-close-note" className="adm-input" maxLength={300} value={closeNote} onChange={(event) => setCloseNote(event.target.value)} />
          <Button onClick={() => void closeShift()} busy={shiftAction.busy} disabled={(!access.is_admin && current.opened_by !== access.id) || !counted || Number(counted) < 0}>Close and reconcile shift</Button>
          {!access.is_admin && current.opened_by !== access.id && <p className="adm-muted">Only the opening cashier or owner can close this shift.</p>}
        </div> : <div className="adm-pos-operations"><label htmlFor="pos-opening">Opening cash float</label><input id="pos-opening" className="adm-input" type="number" min="0" step="0.01" value={opening} onChange={(event) => setOpening(event.target.value)} /><Button onClick={() => void startShift()} busy={shiftAction.busy} disabled={opening === "" || Number(opening) < 0}>Open till shift</Button></div>}
        <FormError message={shiftAction.error} />
        {shifts.data?.filter((row) => row.closed_at).slice(0, 3).map((row) => <p key={row.id} className="adm-muted">Closed #{row.id}: expected {money(row.expected_cash)}, counted {money(row.counted_cash ?? 0)}, difference {money(row.difference ?? 0)}</p>)}
      </>}
    </Card>
    {branch?.pos_operations_enabled && (access.is_admin || access.permissions.includes("pos.refund")) && <Card title="Counter returns">
      <p className="adm-muted">Use the original POS receipt. Refunds are recorded only after cash is handed back or an external reversal is confirmed. Choose restock only for sellable items.</p>
      <div className="adm-pos-inline"><input className="adm-input" aria-label="POS receipt number" placeholder="POS receipt number" value={receiptNumber} onChange={(event) => setReceiptNumber(event.target.value)} /><Button onClick={() => void loadReceipt()} busy={receiptAction.busy}>Find</Button></div>
      <FormError message={receiptAction.error} />
      {returnReceipt && <div className="adm-pos-operations">
        <p><strong>{returnReceipt.number}</strong> · {returnReceipt.branch_name}</p>
        <label htmlFor="pos-return-item">Item / shade</label><select id="pos-return-item" className="adm-input" value={returnItemId} onChange={(event) => setReturnItemId(Number(event.target.value))}>{returnReceipt.items.map((item) => <option key={item.id} value={item.id}>{item.product_name} · {item.variant_name} ({item.quantity} sold)</option>)}</select>
        <label htmlFor="pos-return-qty">Quantity to return</label><input id="pos-return-qty" className="adm-input" type="number" min="1" max={chosen?.quantity ?? 1} value={returnQuantity} onChange={(event) => setReturnQuantity(event.target.value)} />
        {refundQuote.data && <p>Remaining on receipt: {refundQuote.data.remaining} · refund to give: <strong>{money(refundQuote.data.refund)}</strong>{returnReceipt.discount > 0 ? " (after original discount)" : ""}</p>}
        <ErrorBanner error={refundQuote.error} onRetry={refundQuote.reload} />
        <label htmlFor="pos-return-method">Refund method</label><select id="pos-return-method" className="adm-input" value={returnMethod} onChange={(event) => setReturnMethod(event.target.value as typeof returnMethod)}><option value="cash">Cash handed back</option><option value="card_terminal">External card-terminal reversal</option><option value="transfer">Bank transfer</option></select>
        <label htmlFor="pos-return-reason">Reason</label><input id="pos-return-reason" className="adm-input" maxLength={300} value={returnReason} onChange={(event) => setReturnReason(event.target.value)} placeholder="Why is this item returned?" />
        <label><input type="checkbox" checked={restock} onChange={(event) => setRestock(event.target.checked)} /> Return sellable unit to this branch’s stock</label>
        <label><input type="checkbox" checked={refundConfirmed} onChange={(event) => setRefundConfirmed(event.target.checked)} /> I confirm the refund has actually been given</label>
        <Button variant="primary" onClick={() => void saveReturn()} busy={returnAction.busy} disabled={!current || !chosen || !refundQuote.data || !Number.isInteger(Number(returnQuantity)) || Number(returnQuantity) < 1 || Number(returnQuantity) > refundQuote.data.remaining || returnReason.trim().length < 3 || !refundConfirmed}>Record refund</Button>
        <FormError message={returnAction.error} />
      </div>}
      <ErrorBanner error={returns.error} onRetry={returns.reload} />
      {(returns.data ?? []).slice(0, 5).map((row) => <p key={row.number} className="adm-muted">{row.number} · {row.product_name} / {row.variant_name} × {row.quantity} · {money(row.refund)} · {row.restocked ? "restocked" : "not restocked"}</p>)}
    </Card>}
    {canReport && <Card title="Counter sales report">
      <p className="adm-muted">POS receipts are separate from <Link href="/admin/orders">website and app orders</Link>, which share the online order queue.</p>
      <div className="adm-pos-inline"><label>From <input className="adm-input" type="date" value={since} onChange={(event) => setSince(event.target.value)} /></label><label>Through <input className="adm-input" type="date" value={until} onChange={(event) => setUntil(event.target.value)} /></label></div>
      {access.is_admin && <label><input type="checkbox" checked={allBranches} onChange={(event) => setAllBranches(event.target.checked)} /> All branches</label>}
      {since > until && <p className="adm-muted">Choose an end date on or after the start date.</p>}
      <ErrorBanner error={report.error} onRetry={report.reload} />
      {report.data && <div className="adm-pos-results"><p><strong>{report.data.total.sale_count} counter sales · {money(report.data.total.net)} net</strong></p>{report.data.branches.map((row) => <div className="adm-pos-result" key={row.branch_id}><span>{row.branch_name}<br /><small>{row.sale_count} sales · {row.return_count} returns</small><br /><small>Cash {money(row.cash)} · terminal {money(row.card_terminal)} · transfer {money(row.transfer)}</small></span><span>Receipts {money(row.gross)}<br />Discounts {money(row.discounts)}<br />Refunds {money(row.refunded)}<br /><strong>Net {money(row.net)}</strong></span></div>)}{report.data.online && <p className="adm-muted">Online queue: {report.data.online.placed_orders} orders · {money(report.data.online.placed_value)} placed. {report.data.online.note}</p>}</div>}
    </Card>}
  </>;
}
