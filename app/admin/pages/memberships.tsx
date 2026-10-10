"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { adminFetch, money, useAction, useAdminQuery } from "../lib/adminApi";
import type { AdminPageProps } from "../ui/AdminApp";
import { fmtDate, useQueryState } from "../ui/b-util";
import { Badge, Button, ConfirmButton, DataTable, ErrorBanner, FormError, Modal, PageHeader, Select, TextInput, Toolbar, useToast } from "../ui/kit";

/**
 * VIP members: who has the paid membership and until when. Memberships are bought in the store (a membership
 * line in the bag, live when the order is paid); here the store can also give one (a gift, a goodwill gesture)
 * or end one. Price and perks are the `membership` setting (Settings > Advanced).
 */

type Member = {
  id: number; user_id: number; name: string | null; email: string | null; status: string; starts_at: string; ends_at: string;
  source: string; price: number; note: string | null; active: boolean;
};

function GrantForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [email, setEmail] = useState("");
  const [days, setDays] = useState("365");
  const [note, setNote] = useState("");
  const action = useAction();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const length = Number(days);
    if (!email.trim()) return action.setError("Enter the customer's email.");
    if (!Number.isInteger(length) || length < 1 || length > 3650) return action.setError("Days must be a whole number from 1 to 3650.");
    const done = await action.run(() => adminFetch("/admin/memberships", { method: "POST", json: { email: email.trim(), days: length, note: note.trim() || null } }));
    if (done) onDone();
  };
  return (
    <form className="adm-form" onSubmit={submit} noValidate>
      <TextInput label="Customer email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} hint="They need an account. A current membership is extended from its end date." />
      <TextInput label="Days" type="number" min={1} max={3650} value={days} onChange={(e) => setDays(e.target.value)} />
      <TextInput label="Note (internal)" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} hint="Why, e.g. 'Goodwill for delayed order'." />
      <FormError message={action.error} />
      <div className="adm-actions">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" busy={action.busy}>Give membership</Button>
      </div>
    </form>
  );
}

export default function MembershipsPage({ segments }: AdminPageProps) {
  void segments;
  const url = useQueryState();
  const toast = useToast();
  const show = url.get("show", "active");
  const query = useAdminQuery(`memberships:${show}`, () => adminFetch<Member[]>("/admin/memberships", { query: { active_only: show === "active" } }));
  const [granting, setGranting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const cancel = async (row: Member) => {
    setBusyId(row.id);
    try {
      await adminFetch(`/admin/memberships/${row.id}/cancel`, { method: "POST" });
      toast("Membership ended. Member prices stop on their next bag.");
      query.reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not end the membership", "bad");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Marketing" title="VIP members" actions={<Button variant="primary" onClick={() => setGranting(true)}>Give membership</Button>} />
      <p className="adm-muted">
        Price and perks are the <Link href="/admin/settings?tab=advanced">membership setting</Link>. Customers join on the website&apos;s /vip page or in the app.
      </p>
      <Toolbar>
        <Select
          label="Show"
          value={show}
          onChange={(event) => url.set({ show: event.target.value === "active" ? null : event.target.value })}
          options={[{ value: "active", label: "Current members" }, { value: "all", label: "All memberships" }]}
        />
      </Toolbar>
      <ErrorBanner error={query.error} onRetry={query.reload} />
      <DataTable
        caption="VIP memberships"
        loading={query.loading}
        rows={query.data}
        rowKey={(row) => row.id}
        empty={show === "active" ? "No current members yet." : "No memberships yet."}
        columns={[
          { key: "who", header: "Customer", render: (row) => <span className="a-cell-stack"><Link href={`/admin/customers/${row.user_id}`}>{row.name ?? "—"}</Link><span className="adm-muted">{row.email}</span></span> },
          { key: "from", header: "From", secondary: true, render: (row) => fmtDate(row.starts_at) },
          { key: "until", header: "Until", render: (row) => fmtDate(row.ends_at) },
          { key: "source", header: "How", secondary: true, render: (row) => (row.source === "admin" ? "Given by the store" : `Bought (${money(row.price)})`) },
          { key: "note", header: "Note", secondary: true, render: (row) => row.note ?? <span className="adm-muted">—</span> },
          { key: "status", header: "Status", render: (row) => <Badge tone={row.active ? "good" : "neutral"}>{row.active ? "Active" : row.status === "cancelled" ? "Ended" : "Expired"}</Badge> },
          {
            key: "actions", header: "Actions", align: "right", render: (row) =>
              row.active ? <ConfirmButton size="sm" confirmLabel="End membership" busy={busyId === row.id} onConfirm={() => cancel(row)}>End</ConfirmButton> : null,
          },
        ]}
      />
      {granting && (
        <Modal open title="Give a VIP membership" onClose={() => setGranting(false)}>
          <GrantForm
            onCancel={() => setGranting(false)}
            onDone={() => {
              setGranting(false);
              toast("Membership given. Their perks apply from their next bag.");
              query.reload();
            }}
          />
        </Modal>
      )}
    </>
  );
}
