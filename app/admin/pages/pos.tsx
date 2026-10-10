"use client";

import JsBarcode from "jsbarcode";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AdminApiError, adminFetch, money, parseApiDate, useAction, useAdminQuery } from "../lib/adminApi";
import { printPosReceipt, sharePosReceipt } from "../lib/posReceipt";
import type { AdminPageProps } from "../ui/AdminApp";
import { Button, Card, EmptyState, ErrorBanner, FormError, PageHeader, Select } from "../ui/kit";
import PosOperations from "./pos/operations";

type Branch = { id: number; name: string; active: boolean; pos_operations_enabled: boolean };
type Item = { variant_id: number; product_name: string; variant_name: string; sku: string; barcode: string | null; price: number; branch_stock: number; image_url: string | null };
type Line = { item: Item; quantity: number };
type Quote = { branch_id: number; branch_name: string; subtotal: number; discount: number; total: number; total_cents: number; items: { variant_id: number; product_name: string; variant_name: string; quantity: number; unit_price: number; line_total: number }[] };
type Receipt = { number: string; branch_id: number; branch_name: string; branch_address: string | null; payment_method: string; payment_reference: string | null; subtotal: number; discount: number; total: number; tendered: number; change: number; created_at: string; items: { id: number; product_name: string; variant_name: string; sku: string; quantity: number; unit_price: number; line_total: number }[] };
type ScannerSession = { session_id: string; branch_id: number; code?: string; scanner_name: string | null; paired: boolean; web_online: boolean; pair_expires_at: number; expires_at: number };
type ScannerEvents = ScannerSession & { events: { id: number; item: Item; scanned_at: number }[]; next_cursor: number };

function paymentLabel(method: string) { return method === "card_terminal" ? "Card terminal" : method === "transfer" ? "Bank transfer" : "Cash"; }

async function shareReceipt(receipt: Receipt) { await sharePosReceipt(receipt); }

function printWindow(title: string): Window | null {
  const popup = window.open("", "_blank", "width=520,height=740");
  if (!popup) return null;
  popup.document.write('<!doctype html><html><head><meta charset="utf-8"><title></title><style>body{font:14px Arial,sans-serif;color:#191316;margin:24px}h1{font:30px Georgia,serif;margin:0}small{color:#655}svg{max-width:100%}table{width:100%;border-collapse:collapse;margin:20px 0}td{padding:8px 0;border-bottom:1px solid #ddd}td:last-child{text-align:right}.total{font-size:18px;font-weight:bold}@media print{body{margin:8mm}}</style></head><body><main id="print-root"></main></body></html>');
  popup.document.close();
  popup.document.title = title;
  return popup;
}

function addText(parent: HTMLElement, tag: string, value: string, className?: string) {
  const node = parent.ownerDocument.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  parent.appendChild(node);
  return node;
}

function printLabel(item: Item) {
  if (!item.barcode) return;
  const popup = printWindow(`${item.product_name} — ${item.variant_name}`);
  if (!popup) return;
  const root = popup.document.getElementById("print-root") as HTMLElement;
  addText(root, "h1", "KALI");
  addText(root, "p", `${item.product_name} · ${item.variant_name}`);
  const svg = popup.document.createElementNS("http://www.w3.org/2000/svg", "svg");
  root.appendChild(svg);
  JsBarcode(svg, item.barcode, { format: "CODE128", width: 2, height: 65, margin: 8, displayValue: true });
  addText(root, "p", `${item.sku} · ${money(item.price)}`);
  popup.focus();
  setTimeout(() => popup.print(), 250);
}

function printReceipt(receipt: Receipt) {
  printPosReceipt(receipt);
}

export default function PosPage({ access }: AdminPageProps) {
  const branches = useAdminQuery("pos-branches", () => adminFetch<Branch[]>("/admin/branches"));
  const [branchId, setBranchId] = useState<number | null>(null);
  const branch = branchId ?? branches.data?.find((entry) => entry.active)?.id ?? null;
  const [code, setCode] = useState("");
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [payment, setPayment] = useState<"cash" | "card_terminal" | "transfer">("cash");
  const [tendered, setTendered] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [discount, setDiscount] = useState("0");
  const [quote, setQuote] = useState<{ signature: string; data: Quote } | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID().replaceAll("-", ""));
  const input = useRef<HTMLInputElement>(null);
  const saleLock = useRef(false);
  const [scanner, setScanner] = useState<ScannerSession | null>(null);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [scannerBusy, setScannerBusy] = useState(false);
  const scannerCursor = useRef(0);
  const addFromPhone = useRef<(item: Item) => void>(() => undefined);
  const lookup = useAction();
  const review = useAction();
  const sale = useAction();
  const results = useAdminQuery(branch && search.trim() ? `pos-search:${branch}:${search.trim()}` : null,
    () => adminFetch<Item[]>("/admin/pos/search", { query: { branch_id: branch, q: search.trim() } }));
  const recent = useAdminQuery(branch ? `pos-recent:${branch}` : null,
    () => adminFetch<Receipt[]>("/admin/pos/sales", { query: { branch_id: branch, limit: 10 } }));

  useEffect(() => { input.current?.focus(); }, [branch]);
  const discountCents = Math.round(Number(discount) * 100);
  const signature = JSON.stringify([branch, discountCents, lines.map((line) => [line.item.variant_id, line.quantity]).sort((a, b) => Number(a[0]) - Number(b[0]))]);
  const currentQuote = quote?.signature === signature ? quote.data : null;
  const changeLines = (update: (current: Line[]) => Line[]) => {
    if (saleLock.current) return;
    setQuote(null);
    setRequestKey(crypto.randomUUID().replaceAll("-", ""));
    setLines(update);
  };
  const add = (item: Item) => {
    if (saleLock.current) return;
    lookup.setError(null);
    if (!item.branch_stock) return lookup.setError(`${item.product_name} · ${item.variant_name} is out of stock at this branch.`);
    changeLines((current) => {
      const existing = current.find((line) => line.item.variant_id === item.variant_id);
      if (existing && existing.quantity >= item.branch_stock) {
        lookup.setError(`Only ${item.branch_stock} available at this branch.`);
        return current;
      }
      return existing ? current.map((line) => line.item.variant_id === item.variant_id ? { ...line, quantity: line.quantity + 1 } : line)
        : [...current, { item, quantity: 1 }];
    });
    setCode("");
    input.current?.focus();
  };
  addFromPhone.current = add;
  useEffect(() => {
    if (!scanner || scanner.branch_id !== branch) return;
    let stopped = false;
    let inFlight = false;
    let ticks = 0;
    const poll = async () => {
      if (inFlight || stopped) return;
      inFlight = true;
      try {
        if (++ticks % 10 === 1) {
          const status = await adminFetch<ScannerSession>(`/admin/pos/scanner/sessions/${scanner.session_id}/heartbeat`, { method: "POST" });
          if (!stopped) setScanner((current) => current?.session_id === scanner.session_id ? { ...current, ...status } : current);
        }
        // Leave events queued on the server while a payment is being committed.
        if (!saleLock.current) {
          const data = await adminFetch<ScannerEvents>(`/admin/pos/scanner/sessions/${scanner.session_id}/events`, { query: { after: scannerCursor.current } });
          if (!stopped) {
            for (const event of data.events) addFromPhone.current(event.item);
            scannerCursor.current = data.next_cursor;
            setScanner((current) => current?.session_id === scanner.session_id ? { ...current, ...data } : current);
            setScannerError(null);
          }
        }
      } catch (error) {
        if (!stopped) {
          if (error instanceof AdminApiError && error.status === 410) { setScanner(null); scannerCursor.current = 0; }
          setScannerError(error instanceof Error ? error.message : "The phone scanner could not connect.");
        }
      } finally { inFlight = false; }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 1000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [scanner?.session_id, branch]);
  const startScanner = async () => {
    if (!branch || scannerBusy) return;
    setScannerBusy(true); setScannerError(null);
    try {
      const session = await adminFetch<ScannerSession>("/admin/pos/scanner/sessions", { method: "POST", json: { branch_id: branch } });
      scannerCursor.current = 0;
      setScanner(session);
    } catch (error) { setScannerError(error instanceof Error ? error.message : "Could not start phone scanner."); }
    finally { setScannerBusy(false); }
  };
  const stopScanner = async () => {
    if (!scanner || scannerBusy) return;
    setScannerBusy(true); setScannerError(null);
    try {
      await adminFetch(`/admin/pos/scanner/sessions/${scanner.session_id}/close`, { method: "POST" });
      setScanner(null); scannerCursor.current = 0;
    } catch (error) { setScannerError(error instanceof Error ? error.message : "Could not end phone scanner."); }
    finally { setScannerBusy(false); }
  };
  const scan = async (event: FormEvent) => {
    event.preventDefault();
    if (!branch || !code.trim()) return;
    const found = await lookup.run(() => adminFetch<Item>("/admin/pos/lookup", { query: { branch_id: branch, code: code.trim() } }));
    if (found) add(found);
  };
  const subtotalEstimate = lines.reduce((sum, line) => sum + Math.round(line.item.price * 100) * line.quantity, 0) / 100;
  const estimate = subtotalEstimate - (Number.isFinite(discountCents) ? discountCents / 100 : 0);
  const reviewBill = async () => {
    if (!branch || !lines.length || saleLock.current || !Number.isFinite(discountCents) || discountCents < 0 || discountCents > Math.round(subtotalEstimate * 100)) return;
    const capturedSignature = signature;
    const result = await review.run(() => adminFetch<Quote>("/admin/pos/quote", { method: "POST", json: {
      branch_id: branch, discount_cents: discountCents, items: lines.map((line) => ({ variant_id: line.item.variant_id, quantity: line.quantity })),
    } }));
    if (result) setQuote({ signature: capturedSignature, data: result });
  };
  const complete = async () => {
    if (!branch || !lines.length || !currentQuote || saleLock.current) return;
    if (payment !== "cash" && !window.confirm(`Confirm ${money(currentQuote.total)} has been received by ${paymentLabel(payment).toLowerCase()}. Kali will only record this payment; it will not process it.`)) return;
    saleLock.current = true;
    const result = await sale.run(() => adminFetch<Receipt>("/admin/pos/sales", {
      method: "POST", json: { branch_id: branch, request_key: requestKey, payment_method: payment,
        discount_cents: discountCents,
        expected_total_cents: currentQuote.total_cents, payment_confirmed: payment !== "cash",
        payment_reference: payment === "cash" ? null : paymentReference.trim() || null,
        tendered: payment === "cash" ? Number(tendered) : null,
        items: lines.map((line) => ({ variant_id: line.item.variant_id, quantity: line.quantity })) },
    }));
    if (result) {
      setReceipt(result); setLines([]); setQuote(null); setTendered(""); setPaymentReference(""); setDiscount("0"); setRequestKey(crypto.randomUUID().replaceAll("-", ""));
      recent.reload(); results.reload(); input.current?.focus();
    }
    saleLock.current = false;
  };

  return <div className="adm-pos-page">
    <PageHeader eyebrow="Store · Counter" title="Point of sale" />
    <p className="adm-muted">This register creates in-store receipts. Website and app purchases appear in Admin → Orders. Scan a variant label with a USB/Bluetooth scanner, or enter its barcode/SKU and press Enter. Review the server-priced bill before taking payment.</p>
    <ErrorBanner error={branches.error} onRetry={branches.reload} />
    <div className="adm-pos-grid">
      <div className="adm-pos-column">
        <Card title="Find items">
          <Select label="Selling branch" disabled={sale.busy} value={String(branch ?? "")} onChange={(event) => { if (saleLock.current) return; if (scanner) void adminFetch(`/admin/pos/scanner/sessions/${scanner.session_id}/close`, { method: "POST" }).catch(() => undefined); setScanner(null); scannerCursor.current = 0; setBranchId(Number(event.target.value)); setLines([]); setQuote(null); setReceipt(null); setRequestKey(crypto.randomUUID().replaceAll("-", "")); }} options={(branches.data ?? []).filter((entry) => entry.active).map((entry) => ({ value: String(entry.id), label: entry.name }))} />
          <form onSubmit={scan} className="adm-pos-scan">
            <label htmlFor="pos-code">Barcode or SKU</label>
            <div className="adm-pos-inline"><input ref={input} id="pos-code" className="adm-input" autoComplete="off" disabled={sale.busy} value={code} onChange={(event) => setCode(event.target.value)} placeholder="Scan, then Enter" /><Button variant="primary" type="submit" busy={lookup.busy} disabled={!branch || sale.busy}>Add</Button></div>
          </form>
          <FormError message={lookup.error} />
          <label htmlFor="pos-search" className="adm-pos-label">Damaged label? Search name, shade, SKU or barcode</label>
          <input id="pos-search" className="adm-input" disabled={sale.busy} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Start typing a product or shade" />
          <ErrorBanner error={results.error} onRetry={results.reload} />
          {search.trim() && <div className="adm-pos-results">{(results.data ?? []).map((item) => <div key={item.variant_id} className="adm-pos-result">
            <div><strong>{item.product_name}</strong><br /><span className="adm-muted">{item.variant_name} · {item.sku} · {item.branch_stock} in stock · {money(item.price)}</span></div>
            <span className="adm-page-actions"><Button size="sm" onClick={() => printLabel(item)} disabled={!item.barcode}>Label</Button><Button size="sm" variant="primary" onClick={() => add(item)} disabled={!item.branch_stock}>Add</Button></span>
          </div>)}{!results.loading && !results.data?.length && <p className="adm-muted">No matching active variants.</p>}</div>}
        </Card>
        <PosOperations branch={branches.data?.find((row) => row.id === branch) ?? null} access={access} lastSaleNumber={receipt?.number ?? null} />
        <Card title="Phone scanner for this register">
          <p className="adm-muted">Use a cashier’s phone camera as a live barcode reader. On the phone, open Account → Scan for web register and enter this code. Scans add to this bill; only this register can complete the sale.</p>
          {!scanner ? <Button onClick={() => void startScanner()} busy={scannerBusy} disabled={!branch}>Pair a phone</Button> : <div className="adm-pos-pairing">
            {scanner.code && !scanner.paired && <><span className="adm-muted">One-time pairing code · expires {new Date(scanner.pair_expires_at * 1000).toLocaleTimeString()}</span><strong className="adm-pos-pair-code">{scanner.code}</strong></>}
            <p>{scanner.paired ? `Connected: ${scanner.scanner_name || "cashier phone"}` : "Waiting for a cashier phone to pair…"}</p>
            <p className="adm-muted">{scanner.paired ? "Scan product barcodes on the phone. They will appear in the current bill automatically." : "The cashier needs POS selling permission at this branch."}</p>
            {!scanner.paired && <Button onClick={() => void startScanner()} busy={scannerBusy}>New code</Button>}
            <Button onClick={() => void stopScanner()} busy={scannerBusy}>End pairing</Button>
          </div>}
          <FormError message={scannerError} />
        </Card>
        <Card title="Recent counter receipts"><div className="adm-pos-results">{(recent.data ?? []).map((row) => <div key={row.number} className="adm-pos-result"><div><strong>{row.number}</strong><br /><span className="adm-muted">{parseApiDate(row.created_at).toLocaleString()} · {money(row.total)}</span></div><span className="adm-page-actions"><Button size="sm" onClick={() => printReceipt(row)}>Print</Button><Button size="sm" onClick={() => void shareReceipt(row)}>Share</Button></span></div>)}{!recent.loading && !recent.data?.length && <p className="adm-muted">No counter sales at this branch yet.</p>}</div></Card>
      </div>
      <div className="adm-pos-column">
        <Card title="Current bill">
          {!lines.length ? <EmptyState title="Ready to scan" body="Scan an item or find it by name or SKU." /> : <div className="adm-pos-results">{lines.map((line) => <div key={line.item.variant_id} className="adm-pos-result"><div><strong>{line.item.product_name}</strong><br /><span className="adm-muted">{line.item.variant_name} · {money(line.item.price)} estimated each</span></div><span className="adm-page-actions"><Button size="sm" onClick={() => changeLines((current) => current.map((row) => row.item.variant_id === line.item.variant_id ? { ...row, quantity: row.quantity - 1 } : row).filter((row) => row.quantity > 0))}>−</Button><strong>{line.quantity}</strong><Button size="sm" onClick={() => add(line.item)} disabled={line.quantity >= line.item.branch_stock}>+</Button><Button size="sm" variant="ghost" onClick={() => changeLines((current) => current.filter((row) => row.item.variant_id !== line.item.variant_id))}>Remove</Button></span></div>)}</div>}
          <div className="adm-pos-total"><span>{currentQuote ? "Server total" : "Estimated total"}</span><strong>{money(currentQuote?.total ?? estimate)}</strong></div>
          {(access.is_admin || access.permissions.includes("pos.discount")) && <div className="adm-field"><label htmlFor="pos-discount">Fixed discount (requires discount permission)</label><input id="pos-discount" className="adm-input" type="number" min="0" max={subtotalEstimate} step="0.01" value={discount} onChange={(event) => { setDiscount(event.target.value); setQuote(null); setRequestKey(crypto.randomUUID().replaceAll("-", "")); }} /></div>}
          <Button onClick={() => void reviewBill()} busy={review.busy} disabled={!lines.length || !branch || !Number.isFinite(discountCents) || discountCents < 0 || discountCents > Math.round(subtotalEstimate * 100)}>Review server total and stock</Button>
          <FormError message={review.error} />
          {currentQuote && <div className="adm-pos-results"><p className="adm-muted">Confirmed bill for {currentQuote.branch_name}. Check quantities and prices before collecting payment.</p>{currentQuote.items.map((item) => <div key={item.variant_id} className="adm-pos-result"><span>{item.product_name} / {item.variant_name} x {item.quantity}</span><strong>{money(item.line_total)}</strong></div>)}{currentQuote.discount > 0 && <p>Fixed discount: −{money(currentQuote.discount)}</p>}</div>}
          <Select label="Payment recorded" value={payment} onChange={(event) => setPayment(event.target.value as typeof payment)} options={[{ value: "cash", label: "Cash" }, { value: "card_terminal", label: "Card (external terminal)" }, { value: "transfer", label: "Bank transfer" }]} />
          {payment === "cash" ? <div className="adm-field"><label htmlFor="pos-tendered">Cash received</label><input id="pos-tendered" className="adm-input" type="number" min={0} step="0.01" inputMode="decimal" value={tendered} onChange={(event) => setTendered(event.target.value)} />{currentQuote && Number(tendered) >= currentQuote.total && <span className="adm-field-hint">Change: {money(Number(tendered) - currentQuote.total)}</span>}</div> : <div className="adm-field"><label htmlFor="pos-reference">Terminal or transfer reference (optional)</label><input id="pos-reference" className="adm-input" maxLength={120} value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} /><span className="adm-field-hint">Confirm receipt outside Kali before recording this sale.</span></div>}
          <p className="adm-muted">No tax is added. Discounted receipts record the cashier and discount amount. Kali does not process terminal or transfer payments.</p>
          <FormError message={sale.error} />
          <Button variant="primary" onClick={complete} busy={sale.busy} disabled={!currentQuote || !branch || (payment === "cash" && !(Number(tendered) >= currentQuote.total))}>Complete sale</Button>
        </Card>
        {receipt && <Card title="Sale saved"><p><strong>{receipt.number}</strong> · {receipt.branch_name} · {money(receipt.total)}</p><span className="adm-page-actions"><Button variant="primary" onClick={() => printReceipt(receipt)}>Print receipt</Button><Button onClick={() => void shareReceipt(receipt)}>Share receipt</Button></span></Card>}
      </div>
    </div>
    {!access.is_admin && <p className="adm-muted">Your branch access and counter permissions are set by the owner.</p>}
  </div>;
}
