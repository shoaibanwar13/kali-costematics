"use client";

import { useState, type FormEvent } from "react";
import { AdminApiError, adminFetch, adminFetchWithTotal, formatDate, money, useAction, useAdminQuery } from "../lib/adminApi";
import { humanize, itemCount, pageFrom, useUrlQuery, type Order } from "../ui/a-util";
import type { AdminPageProps } from "../ui/AdminApp";
import { CopyButton, Note } from "../ui/b-util";
import { Badge, Button, Card, ConfirmButton, DataTable, DefinitionList, EmptyState, ErrorBanner, FormError, Grid, Loading, PageHeader, Pagination, SearchInput, StatTile, TextInput, Toolbar, useToast, type Column } from "../ui/kit";

type Customer = { id: number; name: string; email: string; is_active: boolean; is_admin: boolean; created_at: string; order_count: number; total_spent: number };
type CustomerDetail = Customer & { orders: Order[] };

type LoyaltyTier = { key: string; name: string; min_spend: number; multiplier: number; perks: string[] };
type PointsEntry = { id: number; delta: number; status: string; reason: string; note: string | null; created_at: string };
type Loyalty = {
  program_name: string; enabled: boolean; points: number; pending_points: number; points_value: number; redeem_step: number; redeem_value: number;
  tier: LoyaltyTier; next_tier: LoyaltyTier | null; yearly_spend: number; spend_to_next_tier: number | null; tiers: LoyaltyTier[];
  referral_code: string; referral_reward_points: number; referee_discount_percent: number; referrals: { total: number; rewarded: number };
  history: PointsEntry[];
};

const POINTS_LIMIT = 100000;
const POINT_TONES: Record<string, "neutral" | "good" | "warn" | "bad" | "info"> = { available: "good", pending: "warn", reversed: "neutral", reversed_after_use: "neutral" };
const points = (n: number) => n.toLocaleString("en-US");
const signed = (n: number) => (n > 0 ? `+${points(n)}` : n < 0 ? `−${points(Math.abs(n))}` : "0");

const PAGE_SIZE = 25;

function StatusBadges({ customer }: { customer: Customer }) {
  return (
    <span className="a-inline">
      <Badge>{customer.is_active ? "Active" : "Inactive"}</Badge>
      {customer.is_admin && <Badge tone="info">Admin</Badge>}
    </span>
  );
}

const COLUMNS: Column<Customer>[] = [
  { key: "name", header: "Name", render: (c) => c.name || "—" },
  { key: "email", header: "Email", render: (c) => c.email },
  { key: "orders", header: "Orders", align: "right", secondary: true, render: (c) => <span className="adm-num">{c.order_count}</span> },
  { key: "spent", header: "Total spent", align: "right", render: (c) => <span className="adm-num">{money(c.total_spent)}</span> },
  { key: "joined", header: "Joined", secondary: true, render: (c) => formatDate(c.created_at) },
  { key: "status", header: "Status", secondary: true, render: (c) => <StatusBadges customer={c} /> },
];

function CustomerList() {
  const url = useUrlQuery();
  const q = url.get("q").trim();
  const page = pageFrom(url.get("page"));
  const list = useAdminQuery(`customers:${q}|${page}`, () =>
    adminFetchWithTotal<Customer[]>("/admin/customers", { query: { q: q || undefined, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE } }),
  );
  const rows = list.data?.data;
  // Null when the API does not send X-Total-Count: Pagination then falls back to "a full page means more".
  const total = list.data?.total ?? null;
  return (
    <>
      <PageHeader eyebrow="Store" title="Customers" />
      <Toolbar>
        <SearchInput value={q} onChange={(value) => url.set({ q: value.trim(), page: null })} placeholder="Name or email" label="Search customers" />
      </Toolbar>
      <ErrorBanner error={list.error} onRetry={list.reload} />
      <DataTable
        caption="Customers"
        columns={COLUMNS}
        rows={rows}
        rowKey={(c) => c.id}
        rowHref={(c) => `/admin/customers/${c.id}`}
        loading={list.loading}
        empty={
          q ? (
            <EmptyState title="No matching customers" body="Search matches names and email addresses." />
          ) : (
            <EmptyState title="No customers yet" body="Shoppers appear here when they create an account." />
          )
        }
      />
      {rows && rows.length > 0 && total !== null && (
        <p className="adm-muted a-note adm-num">
          Showing {((page - 1) * PAGE_SIZE + 1).toLocaleString("en-US")}–{((page - 1) * PAGE_SIZE + rows.length).toLocaleString("en-US")} of {total.toLocaleString("en-US")} {q ? "matching " : ""}customer{total === 1 ? "" : "s"}
        </p>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} count={rows?.length ?? 0} total={total ?? undefined} onPage={(next) => url.set({ page: next > 1 ? next : null })} />
      <p className="adm-muted a-note a-foot">Order totals exclude cancelled and refunded orders, and include guest orders placed with the same email.</p>
    </>
  );
}

function AccessCard({ customer, onChange }: { customer: CustomerDetail; onChange: (next: CustomerDetail) => void }) {
  const toast = useToast();
  const { busy, error, run } = useAction();
  const setActive = async (is_active: boolean) => {
    const next = await run(() => adminFetch<Customer>(`/admin/customers/${customer.id}`, { method: "PATCH", json: { is_active } }));
    if (next) {
      onChange({ ...customer, ...next });
      toast(is_active ? `${customer.email} can sign in again` : `${customer.email} is deactivated`);
    }
  };
  return (
    <Card title="Account access">
      {customer.is_admin ? (
        <>
          <p className="a-note">
            <Badge tone="info">Admin</Badge>
          </p>
          <p className="adm-muted a-note">Admin accounts cannot be deactivated from the dashboard.</p>
        </>
      ) : customer.is_active ? (
        <>
          <p className="adm-muted a-note">Deactivating stops this customer signing in or checking out with their account. Their orders are kept.</p>
          <div className="adm-form-actions">
            <ConfirmButton confirmLabel="Deactivate account" onConfirm={() => setActive(false)} busy={busy}>
              Deactivate
            </ConfirmButton>
          </div>
        </>
      ) : (
        <>
          <p className="adm-muted a-note">This account is deactivated. The customer cannot sign in.</p>
          <div className="adm-form-actions">
            <ConfirmButton variant="primary" confirmLabel="Reactivate account" onConfirm={() => setActive(true)} busy={busy}>
              Reactivate
            </ConfirmButton>
          </div>
        </>
      )}
      <FormError message={error} />
    </Card>
  );
}

const HISTORY_COLUMNS: Column<PointsEntry>[] = [
  { key: "date", header: "Date", render: (e) => formatDate(e.created_at, true) },
  { key: "reason", header: "Reason", render: (e) => humanize(e.reason) },
  { key: "note", header: "Note", secondary: true, render: (e) => e.note || "—" },
  { key: "status", header: "Status", render: (e) => <Badge tone={POINT_TONES[e.status] ?? "neutral"}>{humanize(e.status)}</Badge> },
  { key: "delta", header: "Points", align: "right", render: (e) => <span className="adm-num">{signed(e.delta)}</span> },
];

function AdjustPointsCard({ customerId, balance, onDone }: { customerId: number; balance: number; onDone: () => void }) {
  const toast = useToast();
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ delta?: string; note?: string }>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: { delta?: string; note?: string } = {};
    const text = delta.trim().replace(/^\+/, "");
    const n = Number(text);
    if (!/^-?\d+$/.test(text)) found.delta = "A whole number of points, e.g. 250 or -100.";
    else if (n === 0) found.delta = "Enter a non-zero number.";
    else if (Math.abs(n) > POINTS_LIMIT) found.delta = `At most ${points(POINTS_LIMIT)} points either way.`;
    else if (balance + n < 0) found.delta = `The balance is ${points(balance)}, so you can remove at most that many.`;
    const reason = note.trim();
    if (reason.length < 2) found.note = "Say why, in at least 2 characters. The customer's history shows it.";
    else if (reason.length > 200) found.note = "Keep the note under 200 characters.";
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const result = await adminFetch<{ points: number }>(`/admin/customers/${customerId}/points`, { method: "POST", json: { delta: n, note: reason } });
      toast(`${n > 0 ? "Added" : "Removed"} ${points(Math.abs(n))} points. Balance ${points(result.points)}.`);
      setDelta("");
      setNote("");
      onDone();
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 409) setError(`${err.message}. The customer has ${points(balance)} points available.`);
      else setError(err instanceof Error ? err.message : "Could not adjust the points.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Adjust points">
      <form className="adm-form" onSubmit={submit} noValidate>
        <TextInput
          label="Points"
          inputMode="numeric"
          value={delta}
          onChange={(e) => setDelta(e.target.value)}
          error={errors.delta}
          placeholder="e.g. 250 or -100"
          hint="Positive adds, negative removes. Adjustments are available straight away."
        />
        <TextInput label="Note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} error={errors.note} placeholder="e.g. Goodwill for a late delivery" hint="Required. Shown in the points history." />
        <FormError message={error} />
        <div className="adm-form-actions">
          <Button type="submit" variant="primary" busy={busy} disabled={!delta.trim()}>
            Adjust points
          </Button>
        </div>
      </form>
    </Card>
  );
}

function LoyaltySection({ customerId }: { customerId: number }) {
  const query = useAdminQuery(`customer-loyalty:${customerId}`, () => adminFetch<Loyalty>(`/admin/customers/${customerId}/loyalty`));
  const data = query.data;
  const name = data?.program_name || "Kali Circle";
  if (!data) {
    return (
      <>
        <h2 className="adm-b-subhead">{name}</h2>
        <ErrorBanner error={query.error} onRetry={query.reload} />
        {query.loading && <Loading label="Loading points and tier" />}
      </>
    );
  }
  const next = data.next_tier;
  return (
    <>
      <h2 className="adm-b-subhead">{name}</h2>
      {!data.enabled && <Note tone="warn">{name} is switched off in Settings. Balances are kept, but nothing new is earned.</Note>}
      <ErrorBanner error={query.error} onRetry={query.reload} />
      <Grid columns={4}>
        <StatTile label="Points available" value={points(data.points)} hint={`Worth ${money(data.points_value)} · ${points(data.redeem_step)} = ${money(data.redeem_value)}`} />
        <StatTile label="Pending points" value={points(data.pending_points)} hint="Become available when orders are delivered" />
        <StatTile label="Tier" value={data.tier.name} hint={next && data.spend_to_next_tier !== null ? `${money(data.spend_to_next_tier)} to ${next.name}` : "Top tier"} />
        <StatTile label="Referrals" value={String(data.referrals.total)} hint={`${data.referrals.rewarded} rewarded`} />
      </Grid>
      <Grid columns={3}>
        <Card title="Points history" padded={false} className="adm-span-2">
          <DataTable caption="Points history" columns={HISTORY_COLUMNS} rows={data.history} rowKey={(e) => e.id} loading={query.loading} empty="No points activity yet." />
        </Card>
        <div className="a-stack">
          <Card title="Membership">
            <DefinitionList
              items={[
                ["Tier", `${data.tier.name} (${data.tier.multiplier}× points)`],
                ["12-month spend", money(data.yearly_spend)],
                ["Next tier", next && data.spend_to_next_tier !== null ? `${next.name} at ${money(next.min_spend)} (${money(data.spend_to_next_tier)} to go)` : "Already at the top tier"],
                [
                  "Referral code",
                  <span key="code" className="a-inline">
                    <span className="adm-mono">{data.referral_code}</span>
                    <CopyButton text={data.referral_code} />
                  </span>,
                ],
                ["Referrals", `${data.referrals.total} signed up · ${data.referrals.rewarded} rewarded`],
              ]}
            />
          </Card>
          <AdjustPointsCard customerId={customerId} balance={data.points} onDone={query.reload} />
        </div>
      </Grid>
    </>
  );
}

function CustomerView({ id }: { id: number }) {
  const query = useAdminQuery(`customer:${id}`, () => adminFetch<CustomerDetail>(`/admin/customers/${id}`));
  const customer = query.data;
  if (!customer) {
    return (
      <>
        <PageHeader eyebrow="Customer" title="Customer" back={{ href: "/admin/customers", label: "Customers" }} />
        <ErrorBanner error={query.error} onRetry={query.reload} />
        {query.loading && <Loading label="Loading the customer" />}
      </>
    );
  }
  const average = customer.order_count ? customer.total_spent / customer.order_count : 0;
  return (
    <>
      <PageHeader eyebrow="Customer" title={customer.name || customer.email} back={{ href: "/admin/customers", label: "Customers" }} actions={<StatusBadges customer={customer} />} />
      <ErrorBanner error={query.error} onRetry={query.reload} />
      <Grid columns={4}>
        <StatTile label="Lifetime value" value={money(customer.total_spent)} hint="Excludes cancelled and refunded" />
        <StatTile label="Orders" value={String(customer.order_count)} hint={`${customer.orders.length} including cancelled`} />
        <StatTile label="Average order" value={money(average)} />
        <StatTile label="Customer since" value={formatDate(customer.created_at)} />
      </Grid>
      <Grid columns={3}>
        <Card title="Orders" padded={false} className="adm-span-2">
          <DataTable<Order>
            caption="Orders by this customer"
            rows={customer.orders}
            rowKey={(o) => o.number}
            rowHref={(o) => `/admin/orders/${encodeURIComponent(o.number)}`}
            empty="No orders yet."
            columns={[
              { key: "number", header: "Order", render: (o) => <span className="adm-mono">{o.number}</span> },
              { key: "date", header: "Date", render: (o) => formatDate(o.created_at) },
              { key: "items", header: "Items", align: "right", secondary: true, render: (o) => <span className="adm-num">{itemCount(o)}</span> },
              { key: "total", header: "Total", align: "right", render: (o) => <span className="adm-num">{money(o.total)}</span> },
              { key: "status", header: "Status", render: (o) => <Badge>{o.status}</Badge> },
            ]}
          />
        </Card>
        <div className="a-stack">
          <Card title="Profile">
            <DefinitionList
              items={[
                ["Name", customer.name || null],
                ["Email", <a key="e" href={`mailto:${customer.email}`}>{customer.email}</a>],
                ["Joined", formatDate(customer.created_at, true)],
                ["Role", customer.is_admin ? "Admin" : "Customer"],
              ]}
            />
          </Card>
          <AccessCard customer={customer} onChange={query.setData} />
        </div>
      </Grid>
      <LoyaltySection customerId={customer.id} />
    </>
  );
}

/** /admin/customers (list) and /admin/customers/{id} (detail). */
export default function CustomersPage({ segments }: AdminPageProps) {
  const target = segments[1];
  if (!target) return <CustomerList />;
  const id = Number(target);
  if (!Number.isInteger(id) || id <= 0) {
    return (
      <>
        <PageHeader title="Customer not found" back={{ href: "/admin/customers", label: "Customers" }} />
        <EmptyState title="That customer link is not valid" />
      </>
    );
  }
  return <CustomerView key={id} id={id} />;
}
