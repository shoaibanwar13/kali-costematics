"use client";

import { useMemo, useState, type FormEvent } from "react";
import { adminFetch, money, useAction, useAdminQuery } from "../lib/adminApi";
import { categoryOptions, useCategories } from "../lib/categories";
import type { AdminPageProps } from "../ui/AdminApp";
import { epoch, fmtDate, fromLocalInput, Note, numberOrNull, toLocalInput, useQueryState } from "../ui/b-util";
import {
  Badge, Button, ConfirmButton, DataTable, ErrorBanner, FormError, Modal, PageHeader, SearchInput, Select, TextInput, Toggle, Toolbar, useToast,
} from "../ui/kit";

type Kind = "percent" | "amount" | "free_shipping";
type Discount = {
  id: number; code: string; description: string | null; kind: Kind; value: number; min_subtotal: number; category: string | null;
  starts_at: string | null; ends_at: string | null; usage_limit: number | null; per_customer_limit: number | null; used_count: number; active: boolean;
};
type DiscountIn = Omit<Discount, "id" | "used_count">;

const CODE_RE = /^[A-Z0-9-]+$/;

function describeDiscount(row: Pick<Discount, "kind" | "value">): string {
  if (row.kind === "percent") return `${row.value}% off`;
  if (row.kind === "amount") return `${money(row.value)} off`;
  return "Free shipping";
}

function schedule(row: Discount): string {
  if (!row.starts_at && !row.ends_at) return "Always";
  if (row.starts_at && row.ends_at) return `${fmtDate(row.starts_at)} – ${fmtDate(row.ends_at)}`;
  return row.starts_at ? `From ${fmtDate(row.starts_at)}` : `Until ${fmtDate(row.ends_at)}`;
}

function state(row: Discount): { label: string; tone: "good" | "neutral" | "info" | "warn" } {
  if (!row.active) return { label: "Inactive", tone: "neutral" };
  const now = Date.now();
  if (row.starts_at && epoch(row.starts_at) > now) return { label: "Scheduled", tone: "info" };
  if (row.ends_at && epoch(row.ends_at) <= now) return { label: "Expired", tone: "warn" };
  if (row.usage_limit !== null && row.used_count >= row.usage_limit) return { label: "Used up", tone: "warn" };
  return { label: "Active", tone: "good" };
}

function randomCode(prefix = "KALI"): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint32Array(6);
  crypto.getRandomValues(bytes);
  return `${prefix}${Array.from(bytes, (n) => alphabet[n % alphabet.length]).join("")}`;
}

function toBody(row: Discount): DiscountIn {
  const { id, used_count, ...rest } = row;
  void id;
  void used_count;
  return rest;
}

type Draft = {
  code: string; description: string; kind: Kind; value: string; min_subtotal: string; category: string; starts_at: string; ends_at: string;
  usage_limit: string; per_customer_limit: string; active: boolean;
};

function draftFrom(row: Discount | null): Draft {
  return {
    code: row?.code ?? "", description: row?.description ?? "", kind: row?.kind ?? "percent", value: row ? String(row.value) : "15",
    min_subtotal: row && row.min_subtotal ? String(row.min_subtotal) : "", category: row?.category ?? "", starts_at: toLocalInput(row?.starts_at),
    ends_at: toLocalInput(row?.ends_at), usage_limit: row?.usage_limit ? String(row.usage_limit) : "",
    per_customer_limit: row?.per_customer_limit ? String(row.per_customer_limit) : "", active: row?.active ?? true,
  };
}

function DiscountForm({ row, onSaved, onCancel }: { row: Discount | null; onSaved: (saved: Discount) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(row));
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>({});
  const action = useAction();
  const categories = useCategories();
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: Partial<Record<keyof Draft, string>> = {};
    const code = draft.code.trim().toUpperCase();
    if (code.length < 3 || code.length > 40) found.code = "Use 3 to 40 characters.";
    else if (!CODE_RE.test(code)) found.code = "Letters, numbers and dashes only.";
    else if (code.replace(/-/g, "").length < 3) found.code = "Use at least 3 letters or numbers.";
    const value = numberOrNull(draft.value);
    if (draft.kind === "percent" && (value === null || Number.isNaN(value) || value < 1 || value > 100)) found.value = "Enter a percentage from 1 to 100.";
    if (draft.kind === "percent" && value !== null && !Number.isInteger(value)) found.value = "Use a whole percentage.";
    if (draft.kind === "amount" && (value === null || Number.isNaN(value) || value <= 0)) found.value = "Enter an amount above 0.";
    const min = numberOrNull(draft.min_subtotal);
    if (min !== null && (Number.isNaN(min) || min < 0)) found.min_subtotal = "Enter 0 or more.";
    const limit = numberOrNull(draft.usage_limit);
    if (limit !== null && (!Number.isInteger(limit) || limit < 1)) found.usage_limit = "A whole number of 1 or more, or empty for unlimited.";
    const perCustomer = numberOrNull(draft.per_customer_limit);
    if (perCustomer !== null && (!Number.isInteger(perCustomer) || perCustomer < 1)) found.per_customer_limit = "A whole number of 1 or more, or empty for unlimited.";
    const starts = fromLocalInput(draft.starts_at);
    const ends = fromLocalInput(draft.ends_at);
    if (starts && ends && new Date(ends) <= new Date(starts)) found.ends_at = "The end must be after the start.";
    setErrors(found);
    if (Object.keys(found).length) return;
    const body: DiscountIn = {
      code, description: draft.description.trim() || null, kind: draft.kind, value: draft.kind === "free_shipping" ? 0 : (value as number),
      min_subtotal: min ?? 0, category: draft.category || null, starts_at: starts, ends_at: ends, usage_limit: limit, per_customer_limit: perCustomer, active: draft.active,
    };
    const saved = await action.run(() =>
      row ? adminFetch<Discount>(`/admin/discounts/${row.id}`, { method: "PUT", json: body }) : adminFetch<Discount>("/admin/discounts", { method: "POST", json: body }),
    );
    if (saved) onSaved(saved);
  };

  return (
    <form className="adm-form" onSubmit={submit} noValidate>
      <div className="adm-b-inline-field">
        <TextInput
          label="Code"
          required
          value={draft.code}
          maxLength={40}
          onChange={(event) => set("code", event.target.value.toUpperCase().replace(/\s+/g, "-"))}
          error={errors.code}
          hint="Letters and numbers. Dashes are allowed while typing but are removed when saved, and customers can type the code with or without them."
          className="adm-b-mono-input"
        />
        <Button onClick={() => set("code", randomCode())}>Generate</Button>
      </div>
      <TextInput label="Description" value={draft.description} maxLength={200} onChange={(event) => set("description", event.target.value)} hint="For your team; shown in reports." />
      <div className="adm-form-row">
        <Select
          label="Type"
          value={draft.kind}
          onChange={(event) => set("kind", event.target.value as Kind)}
          options={[{ value: "percent", label: "Percentage off" }, { value: "amount", label: "Fixed amount off" }, { value: "free_shipping", label: "Free shipping" }]}
        />
        {draft.kind !== "free_shipping" && (
          <TextInput
            label={draft.kind === "percent" ? "Percent off" : "Amount off (USD)"}
            inputMode="decimal"
            value={draft.value}
            onChange={(event) => set("value", event.target.value)}
            error={errors.value}
            hint={draft.kind === "percent" ? "1 to 100" : undefined}
          />
        )}
      </div>
      <div className="adm-form-row">
        <TextInput label="Minimum spend (USD)" inputMode="decimal" placeholder="No minimum" value={draft.min_subtotal} onChange={(event) => set("min_subtotal", event.target.value)} error={errors.min_subtotal} />
        <Select
          label="Category"
          value={draft.category}
          onChange={(event) => set("category", event.target.value)}
          options={[{ value: "", label: "Whole order" }, ...categoryOptions(categories.rows, draft.category, Boolean(categories.error), (name) => `${name} only`)]}
          hint={categories.error ? "Could not load your categories; showing the built-in four." : "Limit the discount to one category's items."}
        />
      </div>
      <div className="adm-form-row">
        <TextInput label="Starts" type="datetime-local" value={draft.starts_at} onChange={(event) => set("starts_at", event.target.value)} hint="Empty starts immediately. Your local time." />
        <TextInput label="Ends" type="datetime-local" value={draft.ends_at} onChange={(event) => set("ends_at", event.target.value)} error={errors.ends_at} hint="Empty never ends." />
      </div>
      <div className="adm-form-row">
        <TextInput label="Total uses" inputMode="numeric" placeholder="Unlimited" value={draft.usage_limit} onChange={(event) => set("usage_limit", event.target.value)} error={errors.usage_limit} />
        <TextInput label="Uses per customer" inputMode="numeric" placeholder="Unlimited" value={draft.per_customer_limit} onChange={(event) => set("per_customer_limit", event.target.value)} error={errors.per_customer_limit} />
      </div>
      <Toggle label="Active" hint="Inactive codes are rejected at checkout." checked={draft.active} onChange={(next) => set("active", next)} />
      <FormError message={action.error} />
      <div className="adm-form-actions">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" busy={action.busy}>{row ? "Save changes" : "Create code"}</Button>
      </div>
    </form>
  );
}

export default function DiscountsPage({ segments }: AdminPageProps) {
  void segments;
  const url = useQueryState();
  const toast = useToast();
  const q = url.get("q").trim().toUpperCase();
  const show = url.get("show", "all");
  const query = useAdminQuery("discounts", () => adminFetch<Discount[]>("/admin/discounts"));
  const [editing, setEditing] = useState<Discount | "new" | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const rows = useMemo(
    () =>
      query.data?.filter((row) => {
        if (show === "active" && !row.active) return false;
        if (show === "inactive" && row.active) return false;
        return !q || row.code.includes(q) || (row.description ?? "").toUpperCase().includes(q);
      }),
    [query.data, q, show],
  );

  const setActive = async (row: Discount, active: boolean) => {
    setBusyId(row.id);
    try {
      await adminFetch<Discount>(`/admin/discounts/${row.id}`, { method: "PUT", json: { ...toBody(row), active } });
      toast(active ? `${row.code} is active` : `${row.code} deactivated`);
      query.reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update the code", "bad");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (row: Discount) => {
    setBusyId(row.id);
    try {
      await adminFetch(`/admin/discounts/${row.id}`, { method: "DELETE" });
      toast(row.used_count ? `${row.code} has been used, so it was deactivated instead` : `${row.code} deleted`);
      query.reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete the code", "bad");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Marketing" title="Discounts" actions={<Button variant="primary" onClick={() => setEditing("new")}>New discount</Button>} />
      <Toolbar>
        <SearchInput value={url.get("q")} onChange={(value) => url.set({ q: value })} placeholder="Search codes" label="Search discount codes" />
        <Select
          label="Show"
          value={show}
          onChange={(event) => url.set({ show: event.target.value === "all" ? null : event.target.value })}
          options={[{ value: "all", label: "All codes" }, { value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]}
        />
      </Toolbar>
      <ErrorBanner error={query.error} onRetry={query.reload} />
      <DataTable
        caption="Discount codes"
        loading={query.loading}
        rows={rows}
        rowKey={(row) => row.id}
        empty={q || show !== "all" ? "No codes match." : "No discount codes yet. Create one to run a promotion."}
        columns={[
          {
            key: "code", header: "Code", render: (row) => (
              <button type="button" className="adm-b-linkbtn adm-mono" onClick={() => setEditing(row)} aria-label={`Edit ${row.code}`}>{row.code}</button>
            ),
          },
          { key: "description", header: "Description", secondary: true, render: (row) => row.description ?? <span className="adm-muted">—</span> },
          { key: "value", header: "Discount", render: (row) => describeDiscount(row) },
          { key: "min", header: "Min. spend", align: "right", secondary: true, render: (row) => <span className="adm-num">{row.min_subtotal ? money(row.min_subtotal) : "—"}</span> },
          { key: "category", header: "Category", secondary: true, render: (row) => row.category ?? "All" },
          { key: "schedule", header: "Schedule", secondary: true, render: (row) => schedule(row) },
          { key: "uses", header: "Uses", align: "right", render: (row) => <span className="adm-num">{row.used_count}{row.usage_limit ? ` / ${row.usage_limit}` : ""}</span> },
          { key: "state", header: "Status", render: (row) => { const s = state(row); return <Badge tone={s.tone}>{s.label}</Badge>; } },
          {
            key: "actions", header: "Actions", align: "right", render: (row) => (
              <span className="adm-b-row-actions">
                <Button size="sm" variant="ghost" onClick={() => setEditing(row)}>Edit</Button>
                {row.active ? (
                  <ConfirmButton size="sm" confirmLabel="Deactivate" busy={busyId === row.id} onConfirm={() => setActive(row, false)}>Deactivate</ConfirmButton>
                ) : (
                  <Button size="sm" variant="ghost" busy={busyId === row.id} onClick={() => setActive(row, true)}>Activate</Button>
                )}
                {row.used_count === 0 && (
                  <ConfirmButton size="sm" confirmLabel="Delete" busy={busyId === row.id} onConfirm={() => remove(row)}>Delete</ConfirmButton>
                )}
              </span>
            ),
          },
        ]}
      />
      <Note>Codes that have been redeemed can only be deactivated, not deleted, so past orders keep their reference.</Note>
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing && editing !== "new" ? `Edit ${editing.code}` : "New discount"}>
        {editing !== null && (
          <DiscountForm
            key={editing === "new" ? "new" : editing.id}
            row={editing === "new" ? null : editing}
            onCancel={() => setEditing(null)}
            onSaved={(saved) => {
              toast(editing === "new" ? `${saved.code} created` : `${saved.code} saved`);
              setEditing(null);
              query.reload();
            }}
          />
        )}
      </Modal>
    </>
  );
}
