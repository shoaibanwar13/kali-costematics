"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { adminFetch, money, useAction, useAdminQuery } from "../lib/adminApi";
import type { AdminPageProps } from "../ui/AdminApp";
import { CopyButton, epoch, fmtDate, numberOrNull, useQueryState } from "../ui/b-util";
import { Badge, Button, ConfirmButton, DataTable, ErrorBanner, FormError, Modal, PageHeader, SearchInput, Select, TextArea, TextInput, Toggle, Toolbar, useToast } from "../ui/kit";

type GiftCard = {
  id: number; code: string; initial: number; balance: number; recipient_email: string | null; note: string | null;
  expires_at: string | null; active: boolean; created_at: string;
  /** "admin" (issued here), or bought in the store: "digital" / "physical". */
  format?: string; order_number?: string | null; purchaser_email?: string | null; recipient_name?: string | null;
  sender_name?: string | null; message?: string | null; delivered_at?: string | null;
};

const FORMAT_LABEL: Record<string, string> = { admin: "Issued", digital: "E-gift (bought)", physical: "Printed (bought)" };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const masked = (code: string) => `•••• ${code.replace(/-/g, "").slice(-4)}`;

function cardState(card: GiftCard): { label: string; tone: "good" | "neutral" | "warn" } {
  if (!card.active && card.format && card.format !== "admin" && !card.delivered_at) return { label: "Awaiting payment", tone: "warn" };
  if (!card.active) return { label: "Inactive", tone: "neutral" };
  if (card.expires_at && epoch(card.expires_at) <= Date.now()) return { label: "Expired", tone: "warn" };
  if (card.balance <= 0) return { label: "Spent", tone: "neutral" };
  return { label: "Active", tone: "good" };
}

/** A date input's "YYYY-MM-DD" → the end of that day in local time, as ISO UTC. */
const endOfDay = (value: string) => (value ? new Date(`${value}T23:59:59`).toISOString() : null);

function IssueForm({ onIssued, onCancel }: { onIssued: (card: GiftCard) => void; onCancel: () => void }) {
  const [amount, setAmount] = useState("50");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [expires, setExpires] = useState("");
  const [send, setSend] = useState(true);
  const [errors, setErrors] = useState<{ amount?: string; email?: string; expires?: string }>({});
  const action = useAction();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: typeof errors = {};
    const value = numberOrNull(amount);
    if (value === null || Number.isNaN(value) || value <= 0 || value > 5000) found.amount = "Enter an amount above $0 and up to $5,000.";
    if (email.trim() && !EMAIL_RE.test(email.trim())) found.email = "Enter a valid email address.";
    if (expires && new Date(`${expires}T23:59:59`).getTime() <= Date.now()) found.expires = "Pick a date in the future.";
    setErrors(found);
    if (Object.keys(found).length) return;
    const card = await action.run(() =>
      adminFetch<GiftCard>("/admin/gift-cards", {
        method: "POST",
        json: { amount: Math.round((value as number) * 100) / 100, recipient_email: email.trim() || null, note: note.trim() || null, expires_at: endOfDay(expires), send_email: Boolean(email.trim()) && send },
      }),
    );
    if (card) onIssued(card);
  };

  return (
    <form className="adm-form" onSubmit={submit} noValidate>
      <div className="adm-form-row">
        <TextInput label="Amount (USD)" inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} error={errors.amount} />
        <TextInput label="Expires" type="date" value={expires} onChange={(event) => setExpires(event.target.value)} error={errors.expires} hint="Empty never expires." />
      </div>
      <TextInput label="Recipient email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} error={errors.email} hint="Optional. Leave empty to hand the code over yourself." />
      <TextArea label="Note" value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} rows={2} hint="Included in the email, and kept for your records." />
      <Toggle label="Email the code to the recipient" hint={email.trim() ? `Sends the code to ${email.trim()}.` : "Add a recipient email to send it."} checked={send && Boolean(email.trim())} disabled={!email.trim()} onChange={setSend} />
      <FormError message={action.error} />
      <div className="adm-form-actions">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" busy={action.busy}>Issue gift card</Button>
      </div>
    </form>
  );
}

function Issued({ card, onClose }: { card: GiftCard; onClose: () => void }) {
  return (
    <div className="adm-form">
      <p style={{ margin: 0 }}>
        A <strong>{money(card.initial)}</strong> gift card is ready{card.recipient_email ? ` for ${card.recipient_email}` : ""}. Copy the code now.
      </p>
      <div className="adm-b-inline-field">
        <TextInput label="Gift card code" readOnly value={card.code} className="adm-b-mono-input adm-b-code-field" onFocus={(event) => event.currentTarget.select()} />
        <CopyButton text={card.code} label="Copy code" size="md" />
      </div>
      <div className="adm-form-actions">
        <Button variant="primary" onClick={onClose}>Done</Button>
      </div>
    </div>
  );
}

export default function GiftCardsPage({ segments }: AdminPageProps) {
  void segments;
  const url = useQueryState();
  const toast = useToast();
  const q = url.get("q").trim().toLowerCase();
  const show = url.get("show", "all");
  const query = useAdminQuery("gift-cards", () => adminFetch<GiftCard[]>("/admin/gift-cards"));
  const [modal, setModal] = useState<"issue" | GiftCard | null>(null);
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());
  const [busyId, setBusyId] = useState<number | null>(null);

  const rows = useMemo(
    () =>
      query.data?.filter((card) => {
        if (show === "active" && !card.active) return false;
        if (show === "inactive" && card.active) return false;
        if (!q) return true;
        const code = card.code.toLowerCase();
        return code.includes(q) || code.replace(/-/g, "").includes(q.replace(/-/g, "")) || (card.recipient_email ?? "").toLowerCase().includes(q) || (card.note ?? "").toLowerCase().includes(q)
          || (card.recipient_name ?? "").toLowerCase().includes(q) || (card.order_number ?? "").toLowerCase().includes(q) || (card.purchaser_email ?? "").toLowerCase().includes(q);
      }),
    [query.data, q, show],
  );

  const setActive = async (card: GiftCard, active: boolean) => {
    setBusyId(card.id);
    try {
      await adminFetch<GiftCard>(`/admin/gift-cards/${card.id}`, { method: "PATCH", query: { active } });
      toast(active ? "Gift card reactivated" : "Gift card deactivated. It can no longer be redeemed.");
      query.reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update the gift card", "bad");
    } finally {
      setBusyId(null);
    }
  };

  const toggleReveal = (id: number) =>
    setRevealed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <>
      <PageHeader eyebrow="Marketing" title="Gift cards" actions={<Button variant="primary" onClick={() => setModal("issue")}>Issue gift card</Button>} />
      <Toolbar>
        <SearchInput value={url.get("q")} onChange={(value) => url.set({ q: value })} placeholder="Search code, recipient, order or note" label="Search gift cards" />
        <Select
          label="Show"
          value={show}
          onChange={(event) => url.set({ show: event.target.value === "all" ? null : event.target.value })}
          options={[{ value: "all", label: "All cards" }, { value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]}
        />
      </Toolbar>
      <ErrorBanner error={query.error} onRetry={query.reload} />
      <DataTable
        caption="Gift cards"
        loading={query.loading}
        rows={rows}
        rowKey={(card) => card.id}
        empty={q || show !== "all" ? "No gift cards match." : "No gift cards issued yet."}
        columns={[
          {
            key: "code", header: "Code", render: (card) => (
              <span className="adm-b-code-cell">
                <span className="adm-mono">{revealed.has(card.id) ? card.code : masked(card.code)}</span>
                <Button size="sm" variant="ghost" onClick={() => toggleReveal(card.id)} aria-label={revealed.has(card.id) ? "Hide code" : "Show full code"}>
                  {revealed.has(card.id) ? "Hide" : "Show"}
                </Button>
                {revealed.has(card.id) && <CopyButton text={card.code} />}
              </span>
            ),
          },
          { key: "initial", header: "Initial", align: "right", secondary: true, render: (card) => <span className="adm-num">{money(card.initial)}</span> },
          { key: "balance", header: "Balance", align: "right", render: (card) => <span className="adm-num">{money(card.balance)}</span> },
          { key: "type", header: "Type", secondary: true, render: (card) => FORMAT_LABEL[card.format ?? "admin"] ?? card.format },
          {
            key: "order", header: "Order", secondary: true, render: (card) =>
              card.order_number ? <Link href={`/admin/orders/${encodeURIComponent(card.order_number)}`}>{card.order_number}</Link> : <span className="adm-muted">—</span>,
          },
          {
            key: "recipient", header: "Recipient", secondary: true, render: (card) =>
              card.recipient_name || card.recipient_email ? (
                <span className="a-cell-stack">
                  {card.recipient_name && <span>{card.recipient_name}</span>}
                  {card.recipient_email && <span className="adm-muted">{card.recipient_email}</span>}
                </span>
              ) : <span className="adm-muted">—</span>,
          },
          { key: "expires", header: "Expires", secondary: true, render: (card) => (card.expires_at ? fmtDate(card.expires_at) : "Never") },
          { key: "state", header: "Status", render: (card) => { const s = cardState(card); return <Badge tone={s.tone}>{s.label}</Badge>; } },
          { key: "created", header: "Created", secondary: true, render: (card) => fmtDate(card.created_at) },
          {
            key: "actions", header: "Actions", align: "right", render: (card) =>
              card.active ? (
                <ConfirmButton size="sm" confirmLabel="Deactivate" busy={busyId === card.id} onConfirm={() => setActive(card, false)}>Deactivate</ConfirmButton>
              ) : (
                <ConfirmButton size="sm" variant="secondary" confirmLabel="Reactivate" busy={busyId === card.id} onConfirm={() => setActive(card, true)}>Activate</ConfirmButton>
              ),
          },
        ]}
      />
      <Modal open={modal !== null} onClose={() => setModal(null)} title={modal && modal !== "issue" ? "Gift card issued" : "Issue gift card"}>
        {modal === "issue" && (
          <IssueForm
            onCancel={() => setModal(null)}
            onIssued={(card) => {
              toast(card.recipient_email ? "Gift card issued" : "Gift card issued. Copy the code to share it.");
              setModal(card);
              query.reload();
            }}
          />
        )}
        {modal && modal !== "issue" && <Issued card={modal} onClose={() => setModal(null)} />}
      </Modal>
    </>
  );
}
