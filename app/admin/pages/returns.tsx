"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { adminFetch, money, useAction, useAdminQuery } from "../lib/adminApi";
import type { AdminPageProps } from "../ui/AdminApp";
import { ago, fmtDate, Note, numberOrNull, useQueryState } from "../ui/b-util";
import {
  Badge, Button, Card, DataTable, DefinitionList, EmptyState, ErrorBanner, FormError, Grid, Loading, PageHeader, SearchInput, Tabs, TextArea, TextInput,
  Toggle, Toolbar, useToast,
} from "../ui/kit";

type ReturnStatus = "requested" | "approved" | "rejected" | "received" | "refunded" | "cancelled";
type ReturnItem = { order_item_id: number; product_name: string; shade: string; quantity: number; reason: string };
type ReturnRow = {
  number: string; order_number: string; email: string; status: ReturnStatus; notes: string | null; resolution_note: string | null;
  refund: number | null; created_at: string; items: ReturnItem[];
};
type OrderItem = { id: number; product_name: string; shade: string; quantity: number; unit_price: number };
type Order = {
  number: string; status: string; payment_method: string; payment_status: string; subtotal: number; tax: number; total: number; discount: number;
  gift_card_amount: number; items: OrderItem[];
};

const OPEN: ReturnStatus[] = ["requested", "approved", "received"];
const TABS = ["open", "requested", "approved", "received", "refunded", "rejected", "cancelled", "all"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = {
  open: "Open", requested: "Requested", approved: "Approved", received: "Received", refunded: "Refunded", rejected: "Rejected", cancelled: "Cancelled", all: "All",
};
const FLOW: Partial<Record<ReturnStatus, ReturnStatus[]>> = {
  requested: ["approved", "rejected", "cancelled"],
  approved: ["received", "refunded", "cancelled"],
  received: ["refunded"],
};
const ACTION_LABEL: Record<ReturnStatus, string> = {
  requested: "Requested", approved: "Approve", rejected: "Reject", received: "Mark received", refunded: "Refund", cancelled: "Cancel return",
};
const ACTION_HELP: Partial<Record<ReturnStatus, string>> = {
  approved: "The customer is told to send the items back.",
  rejected: "The return is closed without a refund. Explain why in the note.",
  received: "The parcel has arrived. You can refund now or later.",
  refunded: "Money goes back to the customer and the return is closed.",
  cancelled: "Closes the return without a refund, for example when the customer changes their mind.",
};
const REASONS: Record<string, string> = {
  wrong_shade: "Wrong shade", damaged: "Damaged", not_as_described: "Not as described", reaction: "Skin reaction", changed_mind: "Changed mind", other: "Other",
};

const loadReturns = () => adminFetch<ReturnRow[]>("/admin/returns");
const inTab = (row: ReturnRow, key: Tab) => (key === "all" ? true : key === "open" ? OPEN.includes(row.status) : row.status === key);
const itemCount = (row: ReturnRow) => row.items.reduce((sum, item) => sum + item.quantity, 0);

function ReturnsList() {
  const url = useQueryState();
  const tabParam = url.get("status", "open");
  const tab: Tab = (TABS as readonly string[]).includes(tabParam) ? (tabParam as Tab) : "open";
  const q = url.get("q").trim().toLowerCase();
  const query = useAdminQuery("returns:all", loadReturns);
  const all = query.data;

  const rows = useMemo(
    () => all?.filter((row) => inTab(row, tab) && (!q || `${row.number} ${row.order_number} ${row.email}`.toLowerCase().includes(q))),
    [all, tab, q],
  );

  return (
    <>
      <PageHeader eyebrow="Care" title="Returns" />
      <Tabs
        label="Return status"
        value={tab}
        onChange={(key) => url.set({ status: key === "open" ? null : key })}
        tabs={TABS.map((key) => ({ key, label: TAB_LABEL[key], count: all ? all.filter((row) => inTab(row, key)).length : undefined }))}
      />
      <Toolbar>
        <SearchInput value={url.get("q")} onChange={(value) => url.set({ q: value })} placeholder="Search RMA, order or email" label="Search returns" />
      </Toolbar>
      <ErrorBanner error={query.error} onRetry={query.reload} />
      <DataTable
        caption="Return requests"
        loading={query.loading}
        rows={rows}
        rowKey={(row) => row.number}
        rowHref={(row) => `/admin/returns/${row.number}`}
        empty={q ? "No returns match your search." : tab === "open" ? "No open returns. Nice." : "No returns here."}
        columns={[
          { key: "number", header: "RMA", render: (row) => <span className="adm-mono">{row.number}</span> },
          {
            key: "order", header: "Order", render: (row) => (
              <Link href={`/admin/orders/${row.order_number}`} className="adm-mono" onClick={(event) => event.stopPropagation()}>{row.order_number}</Link>
            ),
          },
          { key: "email", header: "Email", secondary: true, render: (row) => row.email },
          { key: "items", header: "Items", align: "right", render: (row) => <span className="adm-num">{itemCount(row)}</span> },
          { key: "status", header: "Status", render: (row) => <Badge>{row.status}</Badge> },
          { key: "created", header: "Created", secondary: true, render: (row) => <span title={fmtDate(row.created_at, true)}>{ago(row.created_at)}</span> },
        ]}
      />
    </>
  );
}

/** The returned items' share of what was paid for goods (after discount) plus tax, mirroring the API default. */
function defaultRefund(order: Order | undefined, ret: ReturnRow): number | null {
  if (!order || !order.subtotal) return null;
  const prices = new Map(order.items.map((item) => [item.id, item.unit_price]));
  let value = 0;
  for (const item of ret.items) {
    const price = prices.get(item.order_item_id);
    if (price === undefined) return null;
    value += price * item.quantity;
  }
  const paidForGoods = order.subtotal - (order.discount || 0) + order.tax;
  return Math.round(((paidForGoods * value) / order.subtotal) * 100) / 100;
}

function paymentNote(order: Order | undefined): string {
  if (!order) return "Card payments are refunded through Stripe, any gift card portion is re-credited to that gift card, and cash on delivery is paid out by the team manually.";
  const parts: string[] = [];
  if (order.payment_method === "cod") parts.push("This order was paid cash on delivery, so pay the refund out manually. The system records the amount.");
  else if (order.payment_method === "card" || order.payment_method === "paypal") parts.push("The card part is refunded through Stripe automatically.");
  else parts.push(`Paid by ${order.payment_method}.`);
  if (order.gift_card_amount > 0) parts.push(`${money(order.gift_card_amount)} was paid by gift card; that portion is re-credited to the gift card.`);
  return parts.join(" ");
}

function ActionForm({ ret, status, order, onDone, onCancel }: { ret: ReturnRow; status: ReturnStatus; order: Order | undefined; onDone: (next: ReturnRow) => void; onCancel: () => void }) {
  const [note, setNote] = useState(ret.resolution_note ?? "");
  const [restock, setRestock] = useState(status === "received");
  const [amount, setAmount] = useState("");
  const [amountError, setAmountError] = useState<string | null>(null);
  const action = useAction();
  const toast = useToast();
  const estimate = defaultRefund(order, ret);
  const canRestock = status === "received" || status === "refunded";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    let refund_amount: number | undefined;
    if (status === "refunded" && amount.trim()) {
      const n = numberOrNull(amount);
      if (n === null || Number.isNaN(n) || n < 0) return setAmountError("Enter an amount of 0 or more, or leave it empty for the default.");
      if (order && n > order.total) return setAmountError(`The order total is ${money(order.total)}.`);
      refund_amount = n;
    }
    setAmountError(null);
    const saved = await action.run(() =>
      adminFetch<ReturnRow>(`/admin/returns/${ret.number}`, {
        method: "PATCH",
        json: { status, resolution_note: note.trim() || null, restock: canRestock ? restock : false, ...(refund_amount !== undefined ? { refund_amount } : {}) },
      }),
    );
    if (saved) {
      toast(status === "refunded" ? `Refunded ${money(saved.refund)}. The customer has been emailed.` : `Return ${saved.status}. The customer has been emailed.`);
      onDone(saved);
    }
  };

  return (
    <form className="adm-form adm-b-action-form" onSubmit={submit} aria-label={ACTION_LABEL[status]}>
      <p className="adm-muted" style={{ margin: 0 }}>{ACTION_HELP[status]}</p>
      <TextArea label="Resolution note" hint="Included in the email to the customer." value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} rows={3} />
      {canRestock && (
        <Toggle label="Put items back in stock" hint={`Adds ${itemCount(ret)} unit${itemCount(ret) === 1 ? "" : "s"} back to sellable stock. Only happens once per return.`} checked={restock} onChange={setRestock} />
      )}
      {status === "refunded" && (
        <>
          <TextInput
            label="Refund amount (USD)"
            inputMode="decimal"
            placeholder={estimate !== null ? estimate.toFixed(2) : "Default"}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            error={amountError}
            hint={`Leave empty to refund the items' share of the goods plus tax${estimate !== null ? ` (${money(estimate)})` : ""}. Shipping is not refunded.`}
          />
          <Note>{paymentNote(order)}</Note>
        </>
      )}
      <FormError message={action.error} />
      <div className="adm-form-actions">
        <Button variant="ghost" onClick={onCancel}>Back</Button>
        <Button type="submit" variant={status === "rejected" || status === "cancelled" ? "danger" : "primary"} busy={action.busy}>{ACTION_LABEL[status]}</Button>
      </div>
    </form>
  );
}

function ReturnDetail({ number }: { number: string }) {
  const query = useAdminQuery("returns:all", loadReturns);
  const ret = query.data?.find((row) => row.number.toUpperCase() === number.toUpperCase());
  const orderNumber = ret?.order_number;
  const orderQuery = useAdminQuery(orderNumber ? `order:${orderNumber}` : null, () => adminFetch<Order>(`/admin/orders/${orderNumber}`));
  const [picked, setPicked] = useState<ReturnStatus | null>(null);
  const order = orderQuery.data;
  const next = ret ? FLOW[ret.status] ?? [] : [];

  const header = <PageHeader eyebrow="Return" title={number} back={{ href: "/admin/returns", label: "Returns" }} />;
  if (!query.data) {
    return (
      <>
        {header}
        <ErrorBanner error={query.error} onRetry={query.reload} />
        {query.loading && <Loading label="Loading the return" />}
      </>
    );
  }
  if (!ret) {
    return (
      <>
        {header}
        <EmptyState title="Return not found" body={`There is no return numbered ${number}.`} />
      </>
    );
  }

  return (
    <>
      <PageHeader eyebrow="Return" title={ret.number} back={{ href: "/admin/returns", label: "Returns" }} actions={<Badge>{ret.status}</Badge>} />
      <ErrorBanner error={query.error} onRetry={query.reload} />
      <Grid columns={3}>
        <div className="adm-span-2 adm-b-stack">
          <Card title="Items" padded={false}>
            <DataTable
              caption="Returned items"
              rows={ret.items}
              rowKey={(item) => item.order_item_id}
              columns={[
                { key: "product", header: "Product", render: (item) => <>{item.product_name}{item.shade ? <span className="adm-muted"> — {item.shade}</span> : null}</> },
                { key: "qty", header: "Qty", align: "right", render: (item) => <span className="adm-num">{item.quantity}</span> },
                { key: "reason", header: "Reason", render: (item) => REASONS[item.reason] ?? item.reason },
              ]}
            />
          </Card>
          <Card title="Customer notes">
            {ret.notes ? <p className="adm-b-prewrap">{ret.notes}</p> : <p className="adm-muted" style={{ margin: 0 }}>The customer did not add a note.</p>}
          </Card>
        </div>
        <div className="adm-b-stack">
          <Card title="Details">
            <DefinitionList
              items={[
                ["Order", <Link key="o" href={`/admin/orders/${ret.order_number}`} className="adm-mono">{ret.order_number}</Link>],
                ["Email", <a key="e" href={`mailto:${ret.email}`}>{ret.email}</a>],
                ["Requested", fmtDate(ret.created_at, true)],
                ["Payment", order ? `${order.payment_method === "cod" ? "Cash on delivery" : order.payment_method}${order.gift_card_amount ? ` + gift card ${money(order.gift_card_amount)}` : ""}` : orderQuery.loading ? "Loading…" : "—"],
                ["Order total", order ? <span className="adm-num">{money(order.total)}</span> : "—"],
                ["Resolution note", ret.resolution_note ? <span className="adm-b-prewrap">{ret.resolution_note}</span> : "—"],
                ...(ret.refund !== null && ret.refund !== undefined ? ([["Refunded", <strong key="r" className="adm-num">{money(ret.refund)}</strong>]] as [string, ReactNode][]) : []),
              ]}
            />
          </Card>
          <Card title="Next step">
            {next.length === 0 ? (
              <p className="adm-muted" style={{ margin: 0 }}>This return is {ret.status}. There are no further steps.</p>
            ) : picked ? (
              <ActionForm key={picked} ret={ret} status={picked} order={order} onCancel={() => setPicked(null)} onDone={(saved) => {
                query.setData((query.data ?? []).map((row) => (row.number === saved.number ? saved : row)));
                setPicked(null);
                orderQuery.reload();
              }} />
            ) : (
              <div className="adm-b-stack adm-b-stack--tight">
                {next.map((status) => (
                  <Button key={status} variant={status === "rejected" || status === "cancelled" ? "ghost" : "secondary"} onClick={() => setPicked(status)} className="adm-btn--block">
                    {ACTION_LABEL[status]}
                  </Button>
                ))}
                <p className="adm-muted adm-b-small">The customer is emailed each time the status changes.</p>
              </div>
            )}
          </Card>
        </div>
      </Grid>
    </>
  );
}

export default function ReturnsPage({ segments }: AdminPageProps) {
  return segments[1] ? <ReturnDetail key={segments[1]} number={segments[1]} /> : <ReturnsList />;
}
