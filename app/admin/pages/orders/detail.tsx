"use client";

import Link from "next/link";
import { useState } from "react";
import { adminFetch, formatDate, money, useAction, useAdminQuery } from "../../lib/adminApi";
import { humanize, itemCount, loadConfig, PAYMENT_LABELS, type Order, type OrderItem } from "../../ui/a-util";
import { CopyButton } from "../../ui/b-util";
import { Badge, Card, ConfirmButton, DataTable, DefinitionList, ErrorBanner, FormError, Grid, Loading, PageHeader, Select, useToast } from "../../ui/kit";
import ShippingLabel from "./shipping";

type Customer = { id: number; name: string; email: string; is_admin: boolean; is_active: boolean };
type ReturnRow = { number: string; order_number: string; status: string; refund: number | null; created_at: string; items: { quantity: number }[] };

/** Sensible next steps from each status. The API accepts any move, so the UI keeps them to the ones that make sense. */
const NEXT_STATUS: Record<string, string[]> = {
  confirmed: ["processing", "shipped", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: ["refunded"],
  cancelled: ["confirmed"],
  refunded: [],
};

const STATUS_NOTES: Record<string, string> = {
  processing: "The customer is told their order is being prepared.",
  shipped: "Marks the order shipped without tracking. Buy a label below to send tracking with the email.",
  delivered: "The customer is told the order has arrived.",
  cancelled: "Only changes the status. It does not refund the payment or put items back in stock.",
  refunded: "Only changes the status. It does not move money. Issue refunds through a return or the payment provider.",
  confirmed: "Re-opens the order so it can be fulfilled again.",
};

function addressLines(address: Order["shipping_address"]): string[] {
  const name = [address.first_name, address.last_name].filter(Boolean).join(" ");
  const place = [address.city, address.region, address.postal_code].filter(Boolean).join(", ");
  return [name, address.address, address.apartment, place, address.country].filter((line): line is string => Boolean(line && String(line).trim()));
}

function StatusControl({ order, onChange }: { order: Order; onChange: (next: Order) => void }) {
  const toast = useToast();
  const options = NEXT_STATUS[order.status] ?? ["confirmed", "processing", "shipped", "delivered", "cancelled", "refunded"].filter((s) => s !== order.status);
  const [picked, setPicked] = useState(options[0] ?? "");
  const choice = options.includes(picked) ? picked : (options[0] ?? "");
  const { busy, error, run } = useAction();

  if (!options.length) {
    return <p className="adm-muted a-note">This order is {order.status}. There are no further status changes.</p>;
  }
  const save = async () => {
    const next = await run(() => adminFetch<Order>(`/admin/orders/${encodeURIComponent(order.number)}`, { method: "PATCH", json: { status: choice } }));
    if (next) {
      onChange(next);
      toast(`Order marked ${next.status}. The customer has been emailed.`);
    }
  };
  return (
    <div className="adm-form">
      <Select label="Change status to" value={choice} onChange={(e) => setPicked(e.target.value)} options={options.map((s) => ({ value: s, label: humanize(s) }))} hint={STATUS_NOTES[choice]} />
      <p className="a-note a-warn" role="note">
        The customer is emailed about every status change.
      </p>
      <FormError message={error} />
      <div className="adm-form-actions">
        <ConfirmButton variant={choice === "cancelled" || choice === "refunded" ? "danger" : "primary"} confirmLabel={`Email customer and mark ${choice}`} onConfirm={save} busy={busy}>
          Update status
        </ConfirmButton>
      </div>
    </div>
  );
}

function CustomerLink({ email, phone = null, whatsapp = false }: { email: string; phone?: string | null; whatsapp?: boolean }) {
  const lookup = useAdminQuery(`order-customer:${email.toLowerCase()}`, () => adminFetch<Customer[]>("/admin/customers", { query: { q: email, limit: 20 } }));
  const match = lookup.data?.find((customer) => customer.email.toLowerCase() === email.toLowerCase());
  return (
    <DefinitionList
      items={[
        ["Email", <a key="email" href={`mailto:${email}`}>{email}</a>],
        ["Phone", phone ? <span key="phone"><a href={`tel:${phone.replace(/[^\d+]/g, "")}`}>{phone}</a>{whatsapp ? " · wants WhatsApp updates" : ""}</span> : <span key="phone" className="adm-muted">Not given</span>],
        [
          "Account",
          lookup.loading && !lookup.data ? (
            <span className="adm-muted">Checking…</span>
          ) : match ? (
            <Link href={`/admin/customers/${match.id}`}>{match.name || "View customer"} →</Link>
          ) : (
            <span className="adm-muted">Guest checkout (no account)</span>
          ),
        ],
      ]}
    />
  );
}

type OrderGiftCard = {
  id: number; code: string; format: string; amount: number; balance: number; active: boolean; delivered_at: string | null;
  recipient_name: string | null; recipient_email: string | null; sender_name: string | null; message: string | null;
};

/** The gift cards this order bought. Printed cards need their code and message on the card that ships. */
function OrderGiftCards({ order }: { order: Order }) {
  const bought = order.items.some((item) => item.kind === "gift_card");
  const cards = useAdminQuery(bought ? `order-gift-cards:${order.number}:${order.status}:${order.payment_status}` : null,
    () => adminFetch<OrderGiftCard[]>(`/admin/orders/${encodeURIComponent(order.number)}/gift-cards`));
  if (!bought) return null;
  const printed = cards.data?.some((card) => card.format === "physical");
  return (
    <Card title="Gift cards on this order" padded={false}>
      <ErrorBanner error={cards.error} onRetry={cards.reload} />
      {printed && <p className="adm-muted a-pad">Print each printed card&apos;s code and message on the card you ship. Cards go live when the order is paid (cash on delivery: when you mark it delivered).</p>}
      <DataTable<OrderGiftCard>
        caption="Gift cards bought on this order"
        loading={cards.loading}
        rows={cards.data}
        rowKey={(card) => card.id}
        empty={order.status === "cancelled" || order.status === "refunded" ? "The order was cancelled before its cards went live." : "No cards."}
        columns={[
          { key: "type", header: "Type", render: (card) => (card.format === "physical" ? "Printed" : "E-gift") },
          { key: "code", header: "Code", render: (card) => <span className="adm-b-code-cell"><span className="adm-mono">{card.code}</span><CopyButton text={card.code} /></span> },
          { key: "amount", header: "Amount", align: "right", render: (card) => <span className="adm-num">{money(card.amount)}</span> },
          {
            key: "for", header: "For", render: (card) => (
              <span className="a-cell-stack">
                <span>{card.recipient_name ?? "—"}</span>
                {card.recipient_email && <span className="adm-muted">{card.recipient_email}</span>}
                {card.sender_name && <span className="adm-muted">From {card.sender_name}</span>}
              </span>
            ),
          },
          { key: "message", header: "Message", secondary: true, render: (card) => card.message ?? <span className="adm-muted">—</span> },
          {
            key: "state", header: "Status", render: (card) => (
              <Badge tone={card.active ? "good" : card.delivered_at ? "neutral" : "warn"}>
                {card.active ? (card.format === "digital" ? "Live, emailed" : "Live") : card.delivered_at ? "Switched off" : "Waiting for payment"}
              </Badge>
            ),
          },
        ]}
      />
    </Card>
  );
}

function OrderReturns({ number }: { number: string }) {
  const returns = useAdminQuery("returns:all", () => adminFetch<ReturnRow[]>("/admin/returns"));
  const rows = returns.data?.filter((row) => row.order_number.toUpperCase() === number.toUpperCase());
  return (
    <Card title="Returns" padded={false}>
      <ErrorBanner error={returns.error} onRetry={returns.reload} />
      <DataTable
        caption="Returns for this order"
        rows={rows}
        loading={returns.loading}
        rowKey={(row) => row.number}
        rowHref={(row) => `/admin/returns/${encodeURIComponent(row.number)}`}
        empty="No returns requested for this order."
        columns={[
          { key: "number", header: "Return", render: (row) => <span className="adm-mono">{row.number}</span> },
          { key: "date", header: "Requested", render: (row) => formatDate(row.created_at) },
          { key: "items", header: "Items", align: "right", secondary: true, render: (row) => <span className="adm-num">{row.items.reduce((sum, item) => sum + item.quantity, 0)}</span> },
          { key: "refund", header: "Refund", align: "right", secondary: true, render: (row) => <span className="adm-num">{row.refund !== null ? money(row.refund) : "—"}</span> },
          { key: "status", header: "Status", render: (row) => <Badge>{row.status}</Badge> },
        ]}
      />
    </Card>
  );
}

function Totals({ order }: { order: Order }) {
  const rows: [string, string, boolean?][] = [["Subtotal", money(order.subtotal)]];
  if (order.discount > 0) rows.push([`Discount${order.discount_code ? ` (${order.discount_code})` : ""}`, `−${money(order.discount)}`]);
  if ((order.member_discount ?? 0) > 0) rows.push(["VIP member discount", `−${money(order.member_discount ?? 0)}`]);
  if ((order.points_discount ?? 0) > 0) rows.push(["Points", `−${money(order.points_discount ?? 0)}`]);
  rows.push(["Shipping", order.shipping > 0 ? money(order.shipping) : "Free"]);
  rows.push(["Tax", money(order.tax)]);
  rows.push(["Total", money(order.total), true]);
  if (order.gift_card_amount > 0) {
    rows.push(["Gift card", `−${money(order.gift_card_amount)}`]);
    rows.push(["Amount due", money(order.amount_due), true]);
  }
  return (
    <table className="a-totals">
      <caption className="sr-only">Order totals</caption>
      <tbody>
        {rows.map(([label, value, strong]) => (
          <tr key={label} className={strong ? "is-strong" : ""}>
            <th scope="row">{label}</th>
            <td className="adm-num">{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function OrderDetail({ number }: { number: string }) {
  const query = useAdminQuery(`order:${number}`, () => adminFetch<Order>(`/admin/orders/${encodeURIComponent(number)}`));
  const config = useAdminQuery("app-config", loadConfig);
  const order = query.data;

  if (!order) {
    return (
      <>
        <PageHeader eyebrow="Order" title={number} back={{ href: "/admin/orders", label: "Orders" }} />
        <ErrorBanner error={query.error} onRetry={query.reload} />
        {query.loading && <Loading label="Loading the order" />}
      </>
    );
  }

  const address = addressLines(order.shipping_address);
  return (
    <>
      <PageHeader
        eyebrow={`Order · ${formatDate(order.created_at, true)}`}
        title={order.number}
        back={{ href: "/admin/orders", label: "Orders" }}
        actions={<Badge>{order.status}</Badge>}
      />
      <ErrorBanner error={query.error} onRetry={query.reload} />
      <Grid columns={3}>
        <div className="adm-span-2 a-stack">
          <Card title={`Items (${itemCount(order)})`} padded={false}>
            <DataTable<OrderItem>
              caption="Items in this order"
              rows={order.items}
              rowKey={(item) => item.id}
              columns={[
                {
                  key: "product",
                  header: "Product",
                  render: (item) => (
                    <span className="a-cell-stack">
                      <Link href={`/admin/products/${item.product_id}`}>{item.product_name}</Link>
                      {item.shade && <span className="adm-muted">{item.shade}</span>}
                    </span>
                  ),
                },
                { key: "sku", header: "SKU", secondary: true, render: (item) => <span className="adm-mono">{item.sku ?? "—"}</span> },
                { key: "qty", header: "Qty", align: "right", render: (item) => <span className="adm-num">{item.quantity}</span> },
                { key: "price", header: "Price", align: "right", secondary: true, render: (item) => <span className="adm-num">{money(item.unit_price)}</span> },
                { key: "line", header: "Line total", align: "right", render: (item) => <span className="adm-num">{money(item.unit_price * item.quantity)}</span> },
              ]}
            />
            <Totals order={order} />
          </Card>
          <OrderGiftCards order={order} />
          <ShippingLabel order={order} config={config.data} configError={config.error} onReload={config.reload} onChange={query.setData} />
          <OrderReturns number={order.number} />
        </div>
        <div className="a-stack">
          <Card title="Status">
            <StatusControl key={order.status} order={order} onChange={query.setData} />
          </Card>
          <Card title="Customer">
            <CustomerLink email={order.email} phone={order.phone} whatsapp={order.whatsapp_opt_in} />
          </Card>
          <Card title="Ship to">
            {address.length ? (
              <address className="a-address">
                {address.map((line, index) => (
                  <span key={index}>{line}</span>
                ))}
              </address>
            ) : (
              <p className="adm-muted a-note">No shipping address on this order.</p>
            )}
          </Card>
          <Card title="Payment">
            <DefinitionList
              items={[
                ["Method", PAYMENT_LABELS[order.payment_method] ?? humanize(order.payment_method)],
                ["Status", <Badge key="s">{order.payment_status}</Badge>],
                ["Reference", order.payment_intent_id ? <span key="r" className="adm-mono">{order.payment_intent_id}</span> : null],
                ["Placed", formatDate(order.created_at, true)],
              ]}
            />
          </Card>
          <Card title="Tracking">
            {order.tracking_code || order.tracking_url || order.label_url ? (
              <DefinitionList
                items={[
                  ["Tracking code", order.tracking_code ? <span key="c" className="adm-mono">{order.tracking_code}</span> : null],
                  ["Tracking page", order.tracking_url ? <a key="u" href={order.tracking_url} target="_blank" rel="noreferrer">Open tracking ↗</a> : null],
                  ["Label", order.label_url ? <a key="l" href={order.label_url} target="_blank" rel="noreferrer">Download label ↗</a> : null],
                ]}
              />
            ) : (
              <p className="adm-muted a-note">No tracking yet. It is added when a shipping label is bought.</p>
            )}
          </Card>
        </div>
      </Grid>
    </>
  );
}
