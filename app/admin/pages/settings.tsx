"use client";

import { useMemo, useState, type FormEvent } from "react";
import { adminFetch, formatDate, money, useAction, useAdminQuery } from "../lib/adminApi";
import type { AdminPageProps } from "../ui/AdminApp";
import { fmtDate, Note, numberOrNull, useQueryState } from "../ui/b-util";
import { Badge, Button, Card, DefinitionList, ErrorBanner, FormError, Grid, Loading, PageHeader, SearchInput, Tabs, TextArea, TextInput, Toggle, useToast } from "../ui/kit";
import { SETTING_DEFAULTS } from "./settings/defaults";

type Setting = { key: string; value: unknown; group: string; updated_at: string };
type Settings = Record<string, Setting>;
type Save = (key: string, value: unknown) => Promise<boolean>;
type ServerConfig = { flags: Record<string, boolean> };

const STRUCTURED = new Set(["flags", "commerce", "returns", "product.perks", "strings", "loyalty", "cart_recovery", "marketing"]);
const SYSTEM = new Set(["content.version"]);

const FLAG_INFO: Record<string, { label: string; hint: string }> = {
  cod_enabled: { label: "Cash on delivery", hint: "Offer pay-on-arrival at checkout." },
  stripe_enabled: { label: "Card payments", hint: "Card checkout through Stripe. Only works when Stripe keys are set on the server." },
  guest_checkout: { label: "Guest checkout", hint: "Let shoppers order without an account." },
  wishlist_enabled: { label: "Wishlist", hint: "The heart button and saved items." },
  reviews_enabled: { label: "Reviews", hint: "Show reviews and let customers write them." },
  shade_finder_enabled: { label: "Shade finder", hint: "The shade quiz on the site and in the app." },
  stores_enabled: { label: "Store locator", hint: "The stockists page." },
  journal_enabled: { label: "Journal", hint: "Editorial articles." },
  newsletter_enabled: { label: "Newsletter sign-up", hint: "Sign-up forms in the footer and app." },
  analytics_enabled: { label: "Analytics", hint: "Both apps send first-party events. Off stops them sending." },
  haptics: { label: "Haptics", hint: "Vibration feedback in the mobile app." },
  show_style_guide: { label: "Style guide", hint: "Expose the internal style guide screen. Keep off in production." },
  announce_offers: { label: "Announce new offers", hint: "Tell shoppers (inbox and push) when an offer goes live. Also on Marketing > Notifications." },
  authenticity_enabled: { label: "Product verification", hint: "The page shoppers reach by scanning a unit's authenticity code. Codes are made under Authenticity codes." },
  skin_check_enabled: { label: "Skin Check", hint: "A selfie skin reading (measured on the shopper's device), a routine built from your skincare, and a skin diary." },
  announce_products: { label: "Announce new products", hint: "Tell shoppers (inbox and push) about newly added products, grouped into one message." },
};

const groupOf = (key: string, settings: Settings) => settings[key]?.group ?? key.split(".")[0];
const valueOf = <T,>(key: string, settings: Settings): T => (settings[key]?.value ?? SETTING_DEFAULTS[key]) as T;
const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

function SaveBar({ busy, error, dirty, onReset, label = "Save" }: { busy: boolean; error: string | null; dirty: boolean; onReset: () => void; label?: string }) {
  return (
    <>
      <FormError message={error} />
      <div className="adm-form-actions">
        {dirty && <Button variant="ghost" onClick={onReset}>Discard changes</Button>}
        <Button type="submit" variant="primary" busy={busy} disabled={!dirty}>{label}</Button>
      </div>
    </>
  );
}

function Stamp({ setting }: { setting?: Setting }) {
  return setting ? <span className="adm-muted adm-b-small">Saved {fmtDate(setting.updated_at, true)}</span> : <Badge tone="neutral">Default</Badge>;
}

// ------------------------------------------------------------------------------------------ flags

function FlagsEditor({ settings, save, server }: { settings: Settings; save: Save; server: ServerConfig | undefined }) {
  const initial = useMemo(() => ({ ...record(SETTING_DEFAULTS.flags), ...record(settings.flags?.value) }) as Record<string, boolean>, [settings]);
  const [draft, setDraft] = useState(initial);
  const action = useAction();
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const keys = [...Object.keys(FLAG_INFO).filter((key) => key in draft), ...Object.keys(draft).filter((key) => !(key in FLAG_INFO) && key !== "shipping_enabled")];
  const stripeLive = server?.flags.stripe_enabled;
  const shippingLive = server?.flags.shipping_enabled;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await action.run(async () => { await save("flags", draft); });
  };
  return (
    <Card title="Features" actions={<Stamp setting={settings.flags} />}>
      <form className="adm-form" onSubmit={submit}>
        <div className="adm-b-flag-grid">
          {keys.map((key) => (
            <Toggle
              key={key}
              label={FLAG_INFO[key]?.label ?? key}
              hint={key === "stripe_enabled" && server ? `${FLAG_INFO[key].hint} Right now card payments are ${stripeLive ? "on" : draft[key] ? "off because the server has no Stripe keys" : "off"}.` : FLAG_INFO[key]?.hint}
              checked={Boolean(draft[key])}
              onChange={(next) => setDraft((current) => ({ ...current, [key]: next }))}
            />
          ))}
        </div>
        <Note>
          Shipping labels (<code>shipping_enabled</code>) are not a switch: they turn on when an EasyPost API key is set on the server.
          {server ? ` Right now they are ${shippingLive ? "available" : "unavailable"}.` : ""}
        </Note>
        <SaveBar busy={action.busy} error={action.error} dirty={dirty} onReset={() => setDraft(initial)} />
      </form>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------ commerce and returns

function CommerceEditor({ settings, save }: { settings: Settings; save: Save }) {
  const current = { ...record(SETTING_DEFAULTS.commerce), ...record(settings.commerce?.value) };
  const initial = {
    free_shipping_threshold: String(current.free_shipping_threshold ?? ""), shipping_flat: String(current.shipping_flat ?? ""),
    tax_rate: current.tax_rate !== undefined ? String(Math.round(Number(current.tax_rate) * 100000) / 1000) : "", max_quantity: String(current.max_quantity ?? ""),
  };
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const action = useAction();
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const set = (key: keyof typeof initial, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    const threshold = numberOrNull(draft.free_shipping_threshold);
    const flat = numberOrNull(draft.shipping_flat);
    const tax = numberOrNull(draft.tax_rate);
    const max = numberOrNull(draft.max_quantity);
    if (threshold === null || Number.isNaN(threshold) || threshold < 0) found.free_shipping_threshold = "Enter 0 or more.";
    if (flat === null || Number.isNaN(flat) || flat < 0) found.shipping_flat = "Enter 0 or more.";
    if (tax === null || Number.isNaN(tax) || tax < 0 || tax > 50) found.tax_rate = "Enter a percentage from 0 to 50.";
    if (max === null || !Number.isInteger(max) || max < 1 || max > 999) found.max_quantity = "A whole number from 1 to 999.";
    setErrors(found);
    if (Object.keys(found).length) return;
    await action.run(async () => {
      await save("commerce", { ...current, free_shipping_threshold: threshold, shipping_flat: flat, tax_rate: Math.round((tax as number) * 1000) / 100000, max_quantity: max });
    });
  };
  return (
    <Card title="Shipping, tax and limits" actions={<Stamp setting={settings.commerce} />}>
      <form className="adm-form" onSubmit={submit} noValidate>
        <div className="adm-form-row">
          <TextInput label="Free shipping from (USD)" inputMode="decimal" value={draft.free_shipping_threshold} onChange={(e) => set("free_shipping_threshold", e.target.value)} error={errors.free_shipping_threshold} hint="Orders at or above this ship free." />
          <TextInput label="Flat shipping (USD)" inputMode="decimal" value={draft.shipping_flat} onChange={(e) => set("shipping_flat", e.target.value)} error={errors.shipping_flat} />
        </div>
        <div className="adm-form-row">
          <TextInput label="Tax rate (%)" inputMode="decimal" value={draft.tax_rate} onChange={(e) => set("tax_rate", e.target.value)} error={errors.tax_rate} hint="8 means 8%." />
          <TextInput label="Max quantity per item" inputMode="numeric" value={draft.max_quantity} onChange={(e) => set("max_quantity", e.target.value)} error={errors.max_quantity} />
        </div>
        <p className="adm-muted adm-b-small" style={{ margin: 0 }}>Currency {String(current.currency ?? "USD")} · edit currency and locale under Advanced (commerce).</p>
        <SaveBar busy={action.busy} error={action.error} dirty={dirty} onReset={() => setDraft(initial)} />
      </form>
    </Card>
  );
}

function ReturnsEditor({ settings, save }: { settings: Settings; save: Save }) {
  const current = { ...record(SETTING_DEFAULTS.returns), ...record(settings.returns?.value) };
  const initial = String(current.window_days ?? 30);
  const [days, setDays] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const action = useAction();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const n = numberOrNull(days);
    if (n === null || !Number.isInteger(n) || n < 1 || n > 365) return setError("A whole number of days from 1 to 365.");
    setError(null);
    await action.run(async () => { await save("returns", { ...current, window_days: n }); });
  };
  return (
    <Card title="Returns" actions={<Stamp setting={settings.returns} />}>
      <form className="adm-form" onSubmit={submit} noValidate>
        <TextInput label="Return window (days)" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} error={error} hint="How long after delivery customers can request a return." />
        <SaveBar busy={action.busy} error={action.error} dirty={days !== initial} onReset={() => setDays(initial)} />
      </form>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------ perks

function PerksEditor({ settings, save }: { settings: Settings; save: Save }) {
  const raw = valueOf<unknown>("product.perks", settings);
  const initial = Array.isArray(raw) ? raw.map(String) : [];
  const [perks, setPerks] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const action = useAction();
  const dirty = JSON.stringify(perks) !== JSON.stringify(initial);
  const move = (index: number, delta: number) => {
    const next = [...perks];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    setPerks(next);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const cleaned = perks.map((p) => p.trim()).filter(Boolean);
    if (cleaned.some((p) => p.length > 60)) return setError("Keep each perk to 60 characters so it fits on one line.");
    setError(null);
    await action.run(async () => { await save("product.perks", cleaned); });
  };
  return (
    <Card title="Product page perks" actions={<Stamp setting={settings["product.perks"]} />}>
      <form className="adm-form" onSubmit={submit}>
        <p className="adm-muted adm-b-small" style={{ margin: 0 }}>Short reassurance lines shown under the add-to-bag button.</p>
        <ol className="adm-b-list-editor">
          {perks.map((perk, index) => (
            <li key={index}>
              <input className="adm-input" value={perk} aria-label={`Perk ${index + 1}`} maxLength={80} onChange={(e) => setPerks(perks.map((p, i) => (i === index ? e.target.value : p)))} />
              <Button size="sm" variant="ghost" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move perk ${index + 1} up`}>↑</Button>
              <Button size="sm" variant="ghost" disabled={index === perks.length - 1} onClick={() => move(index, 1)} aria-label={`Move perk ${index + 1} down`}>↓</Button>
              <Button size="sm" variant="ghost" onClick={() => setPerks(perks.filter((_, i) => i !== index))} aria-label={`Remove perk ${index + 1}`}>Remove</Button>
            </li>
          ))}
        </ol>
        <div>
          <Button size="sm" onClick={() => setPerks([...perks, ""])}>+ Add perk</Button>
        </div>
        <FormError message={error} />
        <SaveBar busy={action.busy} error={action.error} dirty={dirty} onReset={() => setPerks(initial)} />
      </form>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------ strings

const STRING_DEFAULTS = record(SETTING_DEFAULTS.strings) as Record<string, string>;

function StringsEditor({ settings, save }: { settings: Settings; save: Save }) {
  const initial = useMemo(() => ({ ...STRING_DEFAULTS, ...(record(settings.strings?.value) as Record<string, string>) }), [settings]);
  const defaults = STRING_DEFAULTS;
  const [draft, setDraft] = useState<Record<string, string>>(initial);
  const [q, setQ] = useState("");
  const [newKey, setNewKey] = useState("");
  const [keyError, setKeyError] = useState<string | null>(null);
  const action = useAction();
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const needle = q.trim().toLowerCase();
  const keys = Object.keys(draft).filter((key) => !needle || key.toLowerCase().includes(needle) || String(draft[key]).toLowerCase().includes(needle));

  const add = () => {
    const key = newKey.trim();
    if (!/^[a-z][a-z0-9_]*$/.test(key)) return setKeyError("Lowercase letters, numbers and underscores, starting with a letter.");
    if (key in draft) return setKeyError("That key already exists.");
    setKeyError(null);
    setDraft({ ...draft, [key]: "" });
    setNewKey("");
    setQ(key);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await action.run(async () => { await save("strings", draft); });
  };

  return (
    <Card title="Storefront and app text" actions={<Stamp setting={settings.strings} />}>
      <form className="adm-form" onSubmit={submit}>
        <p className="adm-muted adm-b-small" style={{ margin: 0 }}>
          Every piece of copy the apps would otherwise hard-code. Placeholders like <code>{"{amount}"}</code> and <code>{"{email}"}</code> are filled in by the app; keep them.
        </p>
        <div className="adm-toolbar" style={{ marginBottom: 0 }}>
          <SearchInput value={q} onChange={setQ} placeholder="Search keys or text" label="Search strings" />
          <span className="adm-muted adm-b-small">{keys.length} of {Object.keys(draft).length}</span>
        </div>
        <div className="adm-table-wrap adm-b-strings">
          <table className="adm-table">
            <caption className="sr-only">Text strings</caption>
            <thead>
              <tr>
                <th scope="col" style={{ width: "32%" }}>Key</th>
                <th scope="col">Text</th>
                <th scope="col" style={{ width: 110 }}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {keys.length === 0 ? (
                <tr><td colSpan={3} className="adm-table-empty">No strings match.</td></tr>
              ) : (
                keys.map((key) => {
                  const isDefault = key in defaults;
                  const changed = isDefault && draft[key] !== defaults[key];
                  return (
                    <tr key={key}>
                      <th scope="row" className="adm-mono adm-b-string-key">
                        {key}
                        {changed && <Badge tone="info">Edited</Badge>}
                        {!isDefault && <Badge tone="neutral">Custom</Badge>}
                      </th>
                      <td>
                        <input className="adm-input" aria-label={key} value={String(draft[key] ?? "")} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
                      </td>
                      <td style={{ textAlign: "right" }}>
                        {changed && <Button size="sm" variant="ghost" onClick={() => setDraft({ ...draft, [key]: defaults[key] })}>Reset</Button>}
                        {!isDefault && (
                          <Button size="sm" variant="ghost" onClick={() => { const next = { ...draft }; delete next[key]; setDraft(next); }}>Remove</Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="adm-b-inline-field">
          <TextInput label="Add a key" value={newKey} onChange={(e) => setNewKey(e.target.value)} error={keyError} placeholder="e.g. holiday_banner" className="adm-b-mono-input" />
          <Button onClick={add}>Add</Button>
        </div>
        <SaveBar busy={action.busy} error={action.error} dirty={dirty} onReset={() => setDraft(initial)} label="Save text" />
      </form>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------ loyalty

type TierDraft = { key: string; name: string; min_spend: string; multiplier: string; perks: string; rest: Record<string, unknown> };
type TierErrors = Partial<Record<"key" | "name" | "min_spend" | "multiplier" | "perks", string>>;
const TIER_KEY_RE = /^[a-z0-9][a-z0-9_-]*$/;
const isInt = (n: number | null): n is number => n !== null && Number.isInteger(n);
const fmtNumber = (value: unknown) => (value === undefined || value === null ? "" : String(value));

function toTierDraft(value: unknown): TierDraft {
  const { key, name, min_spend, multiplier, perks, ...rest } = record(value);
  return {
    key: fmtNumber(key), name: fmtNumber(name), min_spend: fmtNumber(min_spend ?? 0), multiplier: fmtNumber(multiplier ?? 1),
    perks: Array.isArray(perks) ? perks.map(String).join("\n") : "", rest,
  };
}

type EarnAction = { key: string; points: number; label: string; icon?: string; kind?: string; url?: string | null; threshold?: number };
type EarnDraft = { key: string; label: string; points: string; threshold: string; url: string; social: boolean; rest: Record<string, unknown> };

/** Ways to earn beyond spending (the /rewards page lists them): points per action, labels, links and the big-order threshold. */
function EarnActionsEditor({ settings, save }: { settings: Settings; save: Save }) {
  const current = useMemo(() => ({ ...record(SETTING_DEFAULTS.loyalty), ...record(settings.loyalty?.value) }), [settings]);
  const initial = useMemo<EarnDraft[]>(() => {
    const rows = (Array.isArray(current.earn_actions) ? current.earn_actions : (record(SETTING_DEFAULTS.loyalty).earn_actions as unknown[]) ?? []) as EarnAction[];
    return rows.map(({ key, label, points, threshold, url, kind, ...rest }) => ({
      key, label: label ?? key, points: String(points ?? 0), threshold: threshold !== undefined ? String(threshold) : "", url: url ?? "",
      social: kind === "social", rest: { ...rest, ...(kind ? { kind } : {}) },
    }));
  }, [current]);
  const [draft, setDraft] = useState<EarnDraft[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const action = useAction();
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const set = (index: number, patch: Partial<EarnDraft>) => setDraft((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const bad = draft.find((row) => !/^\d+$/.test(row.points.trim()) || Number(row.points) > 100000 || !row.label.trim()
      || (row.key === "big_order" && !(Number(row.threshold) > 0)) || (row.social && row.url.trim() && !/^https?:\/\//.test(row.url.trim())));
    if (bad) return setError(`Check "${bad.label || bad.key}": points are a whole number (0 turns it off), every row needs a label, the big-order threshold is above 0, and links start with https://.`);
    const earn_actions = draft.map((row) => ({
      ...row.rest, key: row.key, label: row.label.trim(), points: Number(row.points),
      ...(row.key === "big_order" ? { threshold: Number(row.threshold) } : {}),
      ...(row.social && row.url.trim() ? { url: row.url.trim() } : {}),
    }));
    await action.run(async () => {
      await save("loyalty", { ...current, earn_actions });
    });
  };

  return (
    <Card title="Ways to earn points" actions={<Stamp setting={settings.loyalty} />}>
      <form className="adm-form" onSubmit={submit} noValidate>
        <p className="adm-muted adm-b-small" style={{ marginTop: 0 }}>
          Shown on the rewards page. Each is awarded once per customer (reviews once per approved review, the big-order bonus once per order, with that order&apos;s points).
          Social ones are claimed by the customer after following (honour system); an empty link uses the matching link under Advanced → links. Set points to 0 to switch one off.
        </p>
        <table className="a-earn-table">
          <thead>
            <tr><th scope="col">Action</th><th scope="col">Label on the rewards page</th><th scope="col">Points</th><th scope="col">Link / threshold</th></tr>
          </thead>
          <tbody>
            {draft.map((row, index) => (
              <tr key={row.key}>
                <th scope="row"><span className="adm-mono">{row.key}</span>{row.social && <Badge tone="info">social</Badge>}</th>
                <td><TextInput label={`${row.key} label`} className="a-sr-label" value={row.label} maxLength={80} onChange={(e) => set(index, { label: e.target.value })} /></td>
                <td><TextInput label={`${row.key} points`} className="a-sr-label" type="number" min={0} value={row.points} onChange={(e) => set(index, { points: e.target.value })} /></td>
                <td>
                  {row.key === "big_order" ? (
                    <TextInput label="Minimum order ($)" className="a-sr-label" type="number" min={1} value={row.threshold} onChange={(e) => set(index, { threshold: e.target.value })} />
                  ) : row.social ? (
                    <TextInput label={`${row.key} link`} className="a-sr-label" type="url" placeholder="https://" value={row.url} onChange={(e) => set(index, { url: e.target.value })} />
                  ) : <span className="adm-muted">Automatic</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <FormError message={error ?? action.error} />
        <div className="adm-actions">
          <Button type="button" variant="ghost" onClick={() => setDraft(initial)} disabled={!dirty || action.busy}>Discard</Button>
          <Button type="submit" variant="primary" busy={action.busy} disabled={!dirty}>Save ways to earn</Button>
        </div>
      </form>
    </Card>
  );
}

function LoyaltyEditor({ settings, save }: { settings: Settings; save: Save }) {
  const current = useMemo(() => ({ ...record(SETTING_DEFAULTS.loyalty), ...record(settings.loyalty?.value) }), [settings]);
  const initial = useMemo(() => {
    const tiers = Array.isArray(current.tiers) && current.tiers.length ? current.tiers : (record(SETTING_DEFAULTS.loyalty).tiers as unknown[]);
    return {
      enabled: current.enabled !== false,
      program_name: fmtNumber(current.program_name),
      points_per_dollar: fmtNumber(current.points_per_dollar),
      redeem_step: fmtNumber(current.redeem_step),
      redeem_value: fmtNumber(current.redeem_value),
      max_redeem_percent: current.max_redeem_ratio !== undefined ? String(Math.round(Number(current.max_redeem_ratio) * 10000) / 100) : "",
      referral_reward_points: fmtNumber(current.referral_reward_points),
      referee_discount_percent: fmtNumber(current.referee_discount_percent),
      tiers: tiers.map(toTierDraft),
    };
  }, [current]);
  type Draft = typeof initial;
  type Scalar = Exclude<keyof Draft, "tiers" | "enabled">;
  const [draft, setDraft] = useState<Draft>(initial);
  const [errors, setErrors] = useState<Partial<Record<Scalar | "tiers", string>>>({});
  const [tierErrors, setTierErrors] = useState<TierErrors[]>([]);
  const action = useAction();
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const set = (key: Scalar, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const setTier = (index: number, patch: Partial<TierDraft>) => setDraft((d) => ({ ...d, tiers: d.tiers.map((t, i) => (i === index ? { ...t, ...patch } : t)) }));
  const lowest = draft.tiers.reduce<number | null>((min, t) => {
    const n = numberOrNull(t.min_spend);
    return n === null || Number.isNaN(n) ? min : min === null ? n : Math.min(min, n);
  }, null);

  const reset = () => {
    setDraft(initial);
    setErrors({});
    setTierErrors([]);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: Partial<Record<Scalar | "tiers", string>> = {};
    const perDollar = numberOrNull(draft.points_per_dollar);
    const step = numberOrNull(draft.redeem_step);
    const value = numberOrNull(draft.redeem_value);
    const cap = numberOrNull(draft.max_redeem_percent);
    const reward = numberOrNull(draft.referral_reward_points);
    const welcome = numberOrNull(draft.referee_discount_percent);
    const programName = draft.program_name.trim();
    if (!programName) found.program_name = "Give the programme a name.";
    else if (programName.length > 60) found.program_name = "Keep the name under 60 characters.";
    if (perDollar === null || Number.isNaN(perDollar) || perDollar <= 0 || perDollar > 100) found.points_per_dollar = "A number above 0, up to 100.";
    if (!isInt(step) || step < 1 || step > 100000) found.redeem_step = "A whole number of points, 1 or more.";
    if (value === null || Number.isNaN(value) || value <= 0 || value > 1000) found.redeem_value = "An amount above $0.";
    if (cap === null || Number.isNaN(cap) || cap < 1 || cap > 100) found.max_redeem_percent = "A percentage from 1 to 100.";
    if (!isInt(reward) || reward < 0 || reward > 100000) found.referral_reward_points = "A whole number, 0 or more (0 turns the reward off).";
    if (!isInt(welcome) || welcome < 0 || welcome > 90) found.referee_discount_percent = "A whole percentage from 0 to 90 (0 means no welcome code).";

    const foundTiers: TierErrors[] = draft.tiers.map(() => ({}));
    const seen = new Map<string, number>();
    const spends = new Map<number, number>();
    draft.tiers.forEach((tier, index) => {
      const e = foundTiers[index];
      const key = tier.key.trim();
      if (!key) e.key = "Required.";
      else if (!TIER_KEY_RE.test(key)) e.key = "Lowercase letters, numbers, - or _.";
      else if (seen.has(key)) e.key = `Same key as tier ${(seen.get(key) as number) + 1}.`;
      else seen.set(key, index);
      if (!tier.name.trim()) e.name = "Required.";
      else if (tier.name.trim().length > 40) e.name = "Under 40 characters.";
      const spend = numberOrNull(tier.min_spend);
      if (spend === null || Number.isNaN(spend) || spend < 0) e.min_spend = "0 or more.";
      else if (spends.has(spend)) e.min_spend = `Same as tier ${(spends.get(spend) as number) + 1}.`;
      else spends.set(spend, index);
      const mult = numberOrNull(tier.multiplier);
      if (mult === null || Number.isNaN(mult) || mult <= 0 || mult > 10) e.multiplier = "Above 0, up to 10.";
      const perks = tier.perks.split("\n").map((p) => p.trim()).filter(Boolean);
      if (perks.length > 8) e.perks = "At most 8 perks.";
      else if (perks.some((p) => p.length > 80)) e.perks = "Keep each perk under 80 characters.";
    });
    if (!draft.tiers.length) found.tiers = "Add at least one tier.";
    const tiersBad = foundTiers.some((e) => Object.keys(e).length);
    setErrors(found);
    setTierErrors(foundTiers);
    if (Object.keys(found).length || tiersBad) return action.setError("Fix the highlighted fields before saving.");
    action.setError(null);

    const tiers = draft.tiers
      .map((tier) => ({
        ...tier.rest,
        key: tier.key.trim(), name: tier.name.trim(), min_spend: Number(tier.min_spend), multiplier: Number(tier.multiplier),
        perks: tier.perks.split("\n").map((p) => p.trim()).filter(Boolean),
      }))
      .sort((a, b) => a.min_spend - b.min_spend);
    await action.run(async () => {
      await save("loyalty", {
        ...current,
        enabled: draft.enabled, program_name: programName, points_per_dollar: perDollar, redeem_step: step, redeem_value: value,
        max_redeem_ratio: Math.round((cap as number) * 100) / 10000, referral_reward_points: reward, referee_discount_percent: welcome, tiers,
      });
    });
  };

  const stepN = numberOrNull(draft.redeem_step);
  const valueN = numberOrNull(draft.redeem_value);
  return (
    <Card title="Loyalty programme" actions={<Stamp setting={settings.loyalty} />}>
      <form className="adm-form" onSubmit={submit} noValidate>
        <Toggle
          label="Programme on"
          checked={draft.enabled}
          onChange={(next) => setDraft((d) => ({ ...d, enabled: next }))}
          hint={draft.enabled ? "Shoppers earn points on orders and referrals are rewarded." : "Nothing new is earned and referral links stop working. Existing balances are kept and can still be spent."}
        />
        <div className="adm-form-row">
          <TextInput label="Programme name" value={draft.program_name} maxLength={60} onChange={(e) => set("program_name", e.target.value)} error={errors.program_name} hint="Shown in the account area and emails." />
          <TextInput label="Points per $1" inputMode="decimal" value={draft.points_per_dollar} onChange={(e) => set("points_per_dollar", e.target.value)} error={errors.points_per_dollar} hint="On merchandise after discounts, before the tier multiplier." />
        </div>
        <h3 className="adm-b-subhead">Redeeming</h3>
        <div className="adm-form-row">
          <TextInput label="Redeem in steps of (points)" inputMode="numeric" value={draft.redeem_step} onChange={(e) => set("redeem_step", e.target.value)} error={errors.redeem_step} />
          <TextInput
            label="Each step is worth (USD)"
            inputMode="decimal"
            value={draft.redeem_value}
            onChange={(e) => set("redeem_value", e.target.value)}
            error={errors.redeem_value}
            hint={isInt(stepN) && stepN > 0 && valueN !== null && valueN > 0 ? `${stepN.toLocaleString("en-US")} points = ${money(valueN)}` : undefined}
          />
          <TextInput label="Points can cover up to (%)" inputMode="decimal" value={draft.max_redeem_percent} onChange={(e) => set("max_redeem_percent", e.target.value)} error={errors.max_redeem_percent} hint="Share of the merchandise total. 50 means half the bag." />
        </div>
        <h3 className="adm-b-subhead">Referrals</h3>
        <div className="adm-form-row">
          <TextInput label="Referrer reward (points)" inputMode="numeric" value={draft.referral_reward_points} onChange={(e) => set("referral_reward_points", e.target.value)} error={errors.referral_reward_points} hint="Given when the friend's first order is delivered." />
          <TextInput label="Friend's welcome discount (%)" inputMode="numeric" value={draft.referee_discount_percent} onChange={(e) => set("referee_discount_percent", e.target.value)} error={errors.referee_discount_percent} hint="A single-use code for the new customer. 0 means none." />
        </div>
        <h3 className="adm-b-subhead">Tiers</h3>
        <p className="adm-muted adm-b-small" style={{ margin: 0 }}>
          A shopper&apos;s tier comes from what they spent in the last 12 months. Tiers are saved in order of minimum spend.
        </p>
        {lowest !== null && lowest > 0 && (
          <Note tone="warn">The lowest tier starts at {money(lowest)}. Shoppers who spent less still land in it, so a first tier from $0 is clearer.</Note>
        )}
        <div className="adm-b-sections">
          {draft.tiers.map((tier, index) => {
            const e = tierErrors[index] ?? {};
            return (
              <fieldset key={index} className="adm-b-section">
                <legend>Tier {index + 1}{tier.name.trim() ? ` · ${tier.name.trim()}` : ""}</legend>
                <div className="adm-form-row">
                  <TextInput label="Key" value={tier.key} maxLength={30} onChange={(ev) => setTier(index, { key: ev.target.value })} error={e.key} className="adm-b-mono-input" hint="Stable id, e.g. icon." />
                  <TextInput label="Name" value={tier.name} maxLength={40} onChange={(ev) => setTier(index, { name: ev.target.value })} error={e.name} />
                  <TextInput label="Minimum 12-month spend (USD)" inputMode="decimal" value={tier.min_spend} onChange={(ev) => setTier(index, { min_spend: ev.target.value })} error={e.min_spend} />
                  <TextInput label="Points multiplier" inputMode="decimal" value={tier.multiplier} onChange={(ev) => setTier(index, { multiplier: ev.target.value })} error={e.multiplier} hint="1.25 earns 25% more." />
                </div>
                <TextArea label="Perks" rows={3} value={tier.perks} onChange={(ev) => setTier(index, { perks: ev.target.value })} error={e.perks} hint="One per line. Shown to shoppers on the loyalty page." />
                <div className="adm-form-actions">
                  <Button size="sm" variant="ghost" disabled={draft.tiers.length <= 1} onClick={() => {
                    setDraft((d) => ({ ...d, tiers: d.tiers.filter((_, i) => i !== index) }));
                    setTierErrors((list) => list.filter((_, i) => i !== index));
                  }}>
                    Remove tier
                  </Button>
                </div>
              </fieldset>
            );
          })}
        </div>
        <FormError message={errors.tiers} />
        <div>
          <Button size="sm" onClick={() => setDraft((d) => ({ ...d, tiers: [...d.tiers, { key: "", name: "", min_spend: "", multiplier: "1", perks: "", rest: {} }] }))}>+ Add tier</Button>
        </div>
        <SaveBar busy={action.busy} error={action.error} dirty={dirty} onReset={reset} label="Save loyalty" />
      </form>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------ cart recovery

function CartRecoveryEditor({ settings, save }: { settings: Settings; save: Save }) {
  const current = { ...record(SETTING_DEFAULTS.cart_recovery), ...record(settings.cart_recovery?.value) };
  const initial = {
    enabled: current.enabled !== false,
    first_delay_hours: fmtNumber(current.first_delay_hours), second_delay_hours: fmtNumber(current.second_delay_hours),
    max_reminders: fmtNumber(current.max_reminders), second_discount_percent: fmtNumber(current.second_discount_percent),
  };
  type Scalar = Exclude<keyof typeof initial, "enabled">;
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<Scalar, string>>>({});
  const action = useAction();
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const set = (key: Scalar, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const maxN = numberOrNull(draft.max_reminders);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: Partial<Record<Scalar, string>> = {};
    const first = numberOrNull(draft.first_delay_hours);
    const second = numberOrNull(draft.second_delay_hours);
    const max = numberOrNull(draft.max_reminders);
    const percent = numberOrNull(draft.second_discount_percent);
    if (first === null || Number.isNaN(first) || first <= 0 || first > 168) found.first_delay_hours = "Hours above 0, up to 168 (a week).";
    if (second === null || Number.isNaN(second) || second <= 0 || second > 720) found.second_delay_hours = "Hours above 0, up to 720 (30 days).";
    else if (first !== null && !Number.isNaN(first) && second <= first) found.second_delay_hours = "Must be later than the first reminder.";
    if (!isInt(max) || max < 0 || max > 2) found.max_reminders = "0, 1 or 2.";
    if (!isInt(percent) || percent < 0 || percent > 50) found.second_discount_percent = "A whole percentage from 0 to 50 (0 sends no code).";
    setErrors(found);
    if (Object.keys(found).length) return;
    await action.run(async () => {
      await save("cart_recovery", { ...current, enabled: draft.enabled, first_delay_hours: first, second_delay_hours: second, max_reminders: max, second_discount_percent: percent });
    });
  };
  return (
    <Card title="Abandoned-bag reminders" actions={<Stamp setting={settings.cart_recovery} />}>
      <form className="adm-form" onSubmit={submit} noValidate>
        <Toggle
          label="Send reminders"
          checked={draft.enabled}
          onChange={(next) => setDraft((d) => ({ ...d, enabled: next }))}
          hint="Emails (and a push, where allowed) to shoppers who left items in a bag we have an email for."
        />
        <div className="adm-form-row">
          <TextInput label="First reminder after (hours)" inputMode="decimal" value={draft.first_delay_hours} onChange={(e) => set("first_delay_hours", e.target.value)} error={errors.first_delay_hours} hint="Counted from the last change to the bag." />
          <TextInput label="Second reminder after (hours)" inputMode="decimal" value={draft.second_delay_hours} onChange={(e) => set("second_delay_hours", e.target.value)} error={errors.second_delay_hours} hint="Also counted from the last change to the bag." />
        </div>
        <div className="adm-form-row">
          <TextInput label="Reminders per bag" inputMode="numeric" value={draft.max_reminders} onChange={(e) => set("max_reminders", e.target.value)} error={errors.max_reminders} hint="0 to 2. 0 sends none." />
          <TextInput
            label="Second reminder discount (%)"
            inputMode="numeric"
            value={draft.second_discount_percent}
            onChange={(e) => set("second_discount_percent", e.target.value)}
            error={errors.second_discount_percent}
            hint={isInt(maxN) && maxN < 2 ? "Only used when 2 reminders are sent." : "A single-use code valid 7 days. 0 means no code."}
          />
        </div>
        <SaveBar busy={action.busy} error={action.error} dirty={dirty} onReset={() => { setDraft(initial); setErrors({}); }} label="Save reminders" />
      </form>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------ AI try-on

type AiTryOnWindow = { total: number; credits: number; by_status: Record<string, number> };
type AiTryOnUsage = { configured: boolean; enabled: boolean; today: AiTryOnWindow; last_7_days: AiTryOnWindow; products: number };

/** The AI try-on for bags and jewellery: who may use it and how often. Prompts and photo tips stay under Advanced. */
function AiTryOnEditor({ settings, save }: { settings: Settings; save: Save }) {
  const current = { ...record(SETTING_DEFAULTS.ai_tryon), ...record(settings.ai_tryon?.value) };
  const initial = {
    enabled: current.enabled !== false, require_login: current.require_login !== false,
    daily_limit: fmtNumber(current.daily_limit), guest_daily_limit: fmtNumber(current.guest_daily_limit), keep_days: fmtNumber(current.keep_days),
  };
  type Scalar = "daily_limit" | "guest_daily_limit" | "keep_days";
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<Scalar, string>>>({});
  const action = useAction();
  const usage = useAdminQuery("settings:ai-tryon", () => adminFetch<AiTryOnUsage>("/admin/ai-tryon"));
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const set = (key: Scalar, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: Partial<Record<Scalar, string>> = {};
    const daily = numberOrNull(draft.daily_limit);
    const guest = numberOrNull(draft.guest_daily_limit);
    const keep = numberOrNull(draft.keep_days);
    if (!isInt(daily) || daily < 1 || daily > 50) found.daily_limit = "A whole number from 1 to 50.";
    if (!isInt(guest) || guest < 0 || guest > 50) found.guest_daily_limit = "A whole number from 0 to 50.";
    if (!isInt(keep) || keep < 1 || keep > 90) found.keep_days = "A whole number of days from 1 to 90.";
    setErrors(found);
    if (Object.keys(found).length) return;
    await action.run(async () => {
      await save("ai_tryon", { ...current, enabled: draft.enabled, require_login: draft.require_login, daily_limit: daily, guest_daily_limit: guest, keep_days: keep });
      usage.reload();
    });
  };
  const data = usage.data;
  return (
    <Card title="AI try-on (bags and jewellery)" actions={<Stamp setting={settings.ai_tryon} />}>
      <form className="adm-form" onSubmit={submit} noValidate>
        {data && !data.configured && (
          <Note tone="warn">Not connected yet: add LEONARDO_API_KEY to the server&apos;s .env file and restart it. Until then shoppers do not see the AI try-on.</Note>
        )}
        {data && data.configured && (
          <DefinitionList
            items={[
              ["Status", <Badge key="s" tone={data.enabled ? "good" : "neutral"}>{data.enabled ? "On" : "Off"}</Badge>],
              ["Products it works on", `${data.products} (bags and jewellery that are visible)`],
              ["Today", `${data.today.total} try-ons · ${data.today.credits} Leonardo credits`],
              ["Last 7 days", `${data.last_7_days.total} try-ons · ${data.last_7_days.credits} Leonardo credits`],
            ]}
          />
        )}
        <Toggle
          label="Offer the AI try-on"
          checked={draft.enabled}
          onChange={(next) => setDraft((d) => ({ ...d, enabled: next }))}
          hint="A shopper uploads a photo and gets a picture of themselves with the bag or jewellery. Makeup keeps its own live try-on. Every picture spends credits on your Leonardo account."
        />
        <Toggle
          label="Only for signed-in customers"
          checked={draft.require_login}
          onChange={(next) => setDraft((d) => ({ ...d, require_login: next }))}
          hint="Recommended: it stops strangers spending your credits."
        />
        <div className="adm-form-row">
          <TextInput label="Try-ons per customer per day" inputMode="numeric" value={draft.daily_limit} onChange={(e) => set("daily_limit", e.target.value)} error={errors.daily_limit} />
          <TextInput
            label="Per guest per day"
            inputMode="numeric"
            value={draft.guest_daily_limit}
            onChange={(e) => set("guest_daily_limit", e.target.value)}
            error={errors.guest_daily_limit}
            hint={draft.require_login ? "Not used while only signed-in customers may try on." : "0 means guests must sign in."}
          />
        </div>
        <TextInput label="Keep results for (days)" inputMode="numeric" value={draft.keep_days} onChange={(e) => set("keep_days", e.target.value)} error={errors.keep_days} hint="Result pictures are deleted after this. The shopper's own photo is never kept." />
        <SaveBar busy={action.busy} error={action.error} dirty={dirty} onReset={() => { setDraft(initial); setErrors({}); }} label="Save AI try-on" />
      </form>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------ ad pixels

type PixelSide = { pixel_id: string | null; id_looks_wrong: boolean; server_token_set: boolean };
type MarketingState = { meta: PixelSide; tiktok: PixelSide; server_events: boolean; require_consent: boolean; feed_url: string; feed_items: number; address_is_public: boolean };
type PixelTest = Record<"meta" | "tiktok", { ok: boolean; detail: string }>;
const META_PIXEL_ID = /^\d{8,20}$/;
const TIKTOK_PIXEL_ID = /^[A-Za-z0-9]{10,40}$/;

/** Meta and TikTok pixels: the ids the website loads, purchases reported from the server, and the catalogue feed. */
function AdPixelsEditor({ settings, save }: { settings: Settings; save: Save }) {
  const current = { ...record(SETTING_DEFAULTS.marketing), ...record(settings.marketing?.value) };
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const initial = {
    meta_pixel_id: text(current.meta_pixel_id), tiktok_pixel_id: text(current.tiktok_pixel_id),
    require_consent: current.require_consent === true, server_events: current.server_events !== false,
    meta_test_event_code: text(current.meta_test_event_code), tiktok_test_event_code: text(current.tiktok_test_event_code),
  };
  type Field = "meta_pixel_id" | "tiktok_pixel_id" | "meta_test_event_code" | "tiktok_test_event_code";
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [result, setResult] = useState<PixelTest | null>(null);
  const action = useAction();
  const testing = useAction();
  const status = useAdminQuery("settings:marketing", () => adminFetch<MarketingState>("/admin/marketing"));
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const set = (key: Field, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const meta = draft.meta_pixel_id.trim();
    const tiktok = draft.tiktok_pixel_id.trim().toUpperCase();
    const found: Partial<Record<Field, string>> = {};
    if (meta && !META_PIXEL_ID.test(meta)) found.meta_pixel_id = "A Meta pixel ID is digits only, usually 15 or 16 of them.";
    if (tiktok && !TIKTOK_PIXEL_ID.test(tiktok)) found.tiktok_pixel_id = "A TikTok pixel ID is about 20 letters and digits, with no spaces.";
    setErrors(found);
    if (Object.keys(found).length) return;
    await action.run(async () => {
      await save("marketing", {
        ...current, meta_pixel_id: meta, tiktok_pixel_id: tiktok, require_consent: draft.require_consent, server_events: draft.server_events,
        meta_test_event_code: draft.meta_test_event_code.trim(), tiktok_test_event_code: draft.tiktok_test_event_code.trim(),
      });
      setResult(null);
      status.reload();
    });
  };
  const sendTest = () => testing.run(async () => setResult(await adminFetch<PixelTest>("/admin/marketing/test", { method: "POST" })));
  const data = status.data;
  const side = (name: string, part: PixelSide, variable: string) => {
    if (part.id_looks_wrong) return <span className="a-inline"><Badge tone="bad">Check the ID</Badge> <span className="adm-muted">The saved {name} pixel ID is not a valid one, so it is not loaded.</span></span>;
    if (!part.pixel_id) return <Badge tone="neutral">Not connected</Badge>;
    return (
      <span className="a-inline">
        <Badge tone="good">On the website</Badge>{" "}
        {part.server_token_set
          ? <Badge tone={data?.server_events ? "good" : "neutral"}>{data?.server_events ? "Purchases from the server too" : "Server reporting switched off"}</Badge>
          : <span className="adm-muted">Browser only. To also report purchases from the server, add {variable} to the server&apos;s .env.production and restart the backend.</span>}
      </span>
    );
  };
  const testing_codes = Boolean(initial.meta_test_event_code || initial.tiktok_test_event_code);
  return (
    <Card title="Ad pixels (Meta and TikTok)" actions={<Stamp setting={settings.marketing} />}>
      <form className="adm-form" onSubmit={submit} noValidate>
        <p className="adm-muted adm-b-small" style={{ margin: 0 }}>
          The pixels tell Meta (Facebook and Instagram) and TikTok what shoppers do here: pages and products viewed, add to bag, checkout started, purchases, searches and sign-ups.
          The platforms use it to find people likely to buy, to show shoppers the products they looked at, and to report which ads led to orders.
        </p>
        <ErrorBanner error={status.error} onRetry={status.reload} />
        {testing_codes && (
          <Note tone="warn">A test code is saved. While it is set, real purchases reported from the server are marked as tests and do not count. Clear it when you have finished testing.</Note>
        )}
        {data && (
          <DefinitionList
            items={[
              ["Meta", side("Meta", data.meta, "META_CAPI_TOKEN")],
              ["TikTok", side("TikTok", data.tiktok, "TIKTOK_EVENTS_TOKEN")],
              ["Catalogue feed", <span key="f"><span className="adm-mono" style={{ wordBreak: "break-all" }}>{data.feed_url}</span><br /><span className="adm-muted">{data.feed_items} items. Add this address as a data feed in Meta Commerce Manager and in TikTok Catalog Manager, set to refresh daily.</span></span>],
            ]}
          />
        )}
        {data && !data.address_is_public && (
          <Note tone="warn">The feed address above only works on this computer. On the live server it uses your website address.</Note>
        )}
        <div className="adm-form-row">
          <TextInput label="Meta pixel ID" inputMode="numeric" value={draft.meta_pixel_id} onChange={(e) => set("meta_pixel_id", e.target.value)} error={errors.meta_pixel_id} hint="Meta Events Manager > Data sources > your pixel. Digits only. Leave empty to switch Meta off." />
          <TextInput label="TikTok pixel ID" value={draft.tiktok_pixel_id} onChange={(e) => set("tiktok_pixel_id", e.target.value)} error={errors.tiktok_pixel_id} hint="TikTok Ads Manager > Tools > Events > Web events > your pixel. Leave empty to switch TikTok off." />
        </div>
        <Toggle
          label="Also report purchases from the server"
          checked={draft.server_events}
          onChange={(next) => setDraft((d) => ({ ...d, server_events: next }))}
          hint="Recommended. Ad blockers and some browsers stop the pixel; the server still reports the order, and the platform counts it once. Needs each platform's access token on the server."
        />
        <Toggle
          label="Ask shoppers before loading"
          checked={draft.require_consent}
          onChange={(next) => setDraft((d) => ({ ...d, require_consent: next }))}
          hint="Shows a short question first, and the pixels run only for shoppers who agree. Switch on if you sell to the EU or the UK, where this is required. Fewer shoppers are measured while it is on."
        />
        <div className="adm-form-row">
          <TextInput label="Meta test event code" value={draft.meta_test_event_code} onChange={(e) => set("meta_test_event_code", e.target.value)} hint="Only while testing: Events Manager > Test events shows a code like TEST12345." />
          <TextInput label="TikTok test event code" value={draft.tiktok_test_event_code} onChange={(e) => set("tiktok_test_event_code", e.target.value)} hint="Only while testing: Events Manager > Test events." />
        </div>
        {result && (
          <DefinitionList
            items={(["meta", "tiktok"] as const).map((key) => [
              key === "meta" ? "Meta answered" : "TikTok answered",
              <span key={key} className="a-inline"><Badge tone={result[key].ok ? "good" : "bad"}>{result[key].ok ? "Accepted" : "Not sent"}</Badge> <span className="adm-muted">{result[key].detail}</span></span>,
            ])}
          />
        )}
        <FormError message={testing.error} />
        <div className="adm-form-actions">
          <Button variant="secondary" busy={testing.busy} disabled={dirty} onClick={sendTest} title={dirty ? "Save your changes first" : undefined}>Send a test event from the server</Button>
        </div>
        <SaveBar busy={action.busy} error={action.error} dirty={dirty} onReset={() => { setDraft(initial); setErrors({}); }} label="Save ad pixels" />
      </form>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------ Skin Check

type SkinCheckSummary = {
  enabled: boolean; last_30_days: number; shoppers: number; total: number; concerns: Record<string, number>; skin_types: Record<string, number>;
  steps: Record<string, number>; missing_steps: string[]; uncovered_concerns: string[];
};
const pretty = (key: string) => key.replace(/_/g, " ");

/** What shoppers' skin checks say in aggregate, and where the skincare range leaves them without an answer. */
function SkinCheckCard() {
  const query = useAdminQuery("settings:skin-checks", () => adminFetch<SkinCheckSummary>("/admin/skin-checks"));
  const data = query.data;
  const top = data ? Object.entries(data.concerns).slice(0, 5) : [];
  return (
    <Card title="Skin Check" actions={data ? <Badge tone={data.enabled ? "good" : "neutral"}>{data.enabled ? "On" : "Off"}</Badge> : null}>
      <ErrorBanner error={query.error} onRetry={query.reload} />
      {!data ? (
        query.loading ? <Loading label="Loading skin checks" /> : null
      ) : (
        <div className="adm-form">
          <p className="adm-muted adm-b-small" style={{ margin: 0 }}>
            Shoppers take a selfie, which is measured on their own device (the photo is never uploaded), and get a routine from your skincare. Switch it on or off under Features above.
          </p>
          {(data.missing_steps.length > 0 || data.uncovered_concerns.length > 0) && (
            <Note tone="warn">
              {data.missing_steps.length > 0 && <>No product for these routine steps: <b>{data.missing_steps.map(pretty).join(", ")}</b>. </>}
              {data.uncovered_concerns.length > 0 && <>Nothing in the range addresses: <b>{data.uncovered_concerns.map(pretty).join(", ")}</b>. Shoppers with these concerns are told so.</>}
            </Note>
          )}
          <DefinitionList
            items={[
              ["Readings saved, last 30 days", `${data.last_30_days} from ${data.shoppers} ${data.shoppers === 1 ? "customer" : "customers"} (${data.total} in all)`],
              ["Concerns named most", top.length ? top.map(([key, count]) => `${pretty(key)} (${count})`).join(", ") : "None yet"],
              ["Skincare by routine step", Object.entries(data.steps).filter(([, count]) => count > 0).map(([step, count]) => `${pretty(step)} ${count}`).join(" · ") || "No skincare found"],
            ]}
          />
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------------------------------ background jobs

type JobResult = Record<string, unknown>;
const JOB_LABELS: Record<string, string> = { cart_recovery: "Abandoned-bag reminders", rituals: "Ritual replenish reminders" };

function jobLine(result: JobResult) {
  if (typeof result.error === "string") return <span className="a-inline"><Badge tone="bad">Failed</Badge> <span>{result.error}</span></span>;
  const sent = Number(result.sent ?? 0);
  if (result.skipped) return <span className="a-inline"><Badge tone="neutral">Skipped</Badge> <span className="adm-muted">{String(result.skipped) === "disabled" ? "Switched off in settings" : String(result.skipped)}</span></span>;
  return <span className="a-inline"><Badge tone={sent > 0 ? "good" : "neutral"}>{`${sent} sent`}</Badge></span>;
}

function JobsCard() {
  const toast = useToast();
  const action = useAction();
  const [last, setLast] = useState<{ at: string; results: Record<string, JobResult> } | null>(null);
  const runAll = async () => {
    const results = await action.run(() => adminFetch<Record<string, JobResult>>("/admin/jobs/all/run", { method: "POST" }));
    if (results) {
      setLast({ at: new Date().toISOString(), results });
      const failed = Object.values(results).some((r) => typeof record(r).error === "string");
      toast(failed ? "Jobs ran with an error. See the result below." : "Jobs ran", failed ? "bad" : "good");
    }
  };
  return (
    <Card title="Background jobs">
      <div className="adm-form">
        <p className="adm-muted adm-b-small" style={{ margin: 0 }}>
          Sends any abandoned-bag and Ritual replenish reminders that are due. The server also runs these automatically every 15 minutes, so this is only needed to test or catch up.
        </p>
        <div className="adm-form-actions">
          <Button variant="primary" onClick={runAll} busy={action.busy}>Run jobs now</Button>
        </div>
        <FormError message={action.error} />
        {last && (
          <>
            <h3 className="adm-b-subhead">Last run · {formatDate(last.at, true)}</h3>
            <DefinitionList items={Object.entries(last.results).map(([name, result]) => [JOB_LABELS[name] ?? name, jobLine(record(result))])} />
          </>
        )}
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------ advanced

function JsonEditor({ settingKey, settings, save }: { settingKey: string; settings: Settings; save: Save }) {
  const setting = settings[settingKey];
  const fallback = SETTING_DEFAULTS[settingKey];
  const initial = JSON.stringify(setting ? setting.value : fallback ?? null, null, 2);
  const [text, setText] = useState(initial);
  const action = useAction();
  let parseError: string | null = null;
  try {
    JSON.parse(text);
  } catch (error) {
    parseError = error instanceof Error ? `Invalid JSON: ${error.message}` : "Invalid JSON";
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (parseError) return;
    await action.run(async () => { await save(settingKey, JSON.parse(text)); });
  };
  return (
    <details className="adm-b-json">
      <summary>
        <span className="adm-mono">{settingKey}</span>
        <span className="adm-b-spacer" />
        <Stamp setting={setting} />
      </summary>
      <form className="adm-form" onSubmit={submit}>
        <TextArea label={`${settingKey} (JSON)`} value={text} onChange={(e) => setText(e.target.value)} rows={Math.min(24, Math.max(6, initial.split("\n").length + 1))} className="adm-b-markdown" spellCheck={false} error={parseError} hint={`Saved in the "${groupOf(settingKey, settings)}" group.`} />
        <div className="adm-form-actions">
          {fallback !== undefined && <Button variant="ghost" onClick={() => setText(JSON.stringify(fallback, null, 2))}>Load default</Button>}
          {text !== initial && <Button variant="ghost" onClick={() => setText(initial)}>Discard changes</Button>}
          <Button type="submit" variant="primary" busy={action.busy} disabled={Boolean(parseError) || text === initial}>Save {settingKey}</Button>
        </div>
        <FormError message={action.error} />
      </form>
    </details>
  );
}

// ------------------------------------------------------------------------------------------ page

const SECTIONS = [
  { key: "general", label: "Features and store" },
  { key: "retention", label: "Loyalty and reminders" },
  { key: "text", label: "Text" },
  { key: "advanced", label: "Advanced" },
] as const;
type Section = (typeof SECTIONS)[number]["key"];

export default function SettingsPage({ segments }: AdminPageProps) {
  void segments;
  const url = useQueryState();
  const toast = useToast();
  const tabParam = url.get("tab", "general");
  const tab: Section = SECTIONS.some((s) => s.key === tabParam) ? (tabParam as Section) : "general";
  const query = useAdminQuery("settings", async () => {
    const rows = await adminFetch<Setting[]>("/admin/settings");
    return Object.fromEntries(rows.map((row) => [row.key, row])) as Settings;
  });
  const server = useAdminQuery("settings:server-config", () => adminFetch<ServerConfig>("/app/config"));
  const settings = query.data;

  const save: Save = async (key, value) => {
    if (!settings) return false;
    const saved = await adminFetch<Setting>(`/admin/settings/${encodeURIComponent(key)}`, { method: "PUT", json: { value, group: groupOf(key, settings) } });
    query.setData({ ...settings, [key]: saved });
    toast(`Saved ${key}. It is live now.`);
    server.reload();
    return true;
  };

  const advancedKeys = useMemo(() => {
    if (!settings) return [];
    const all = new Set([...Object.keys(SETTING_DEFAULTS), ...Object.keys(settings)]);
    return [...all].filter((key) => !STRUCTURED.has(key) && !SYSTEM.has(key)).sort();
  }, [settings]);

  // Editors are keyed by the row's updated_at so a save resets their draft to the stored value.
  const k = (key: string) => `${key}:${settings?.[key]?.updated_at ?? "default"}`;

  return (
    <>
      <PageHeader eyebrow="Storefront" title="Settings" />
      <Note tone="warn">Changes go live on the storefront and in the app as soon as you save. The app picks them up within a few minutes.</Note>
      <Tabs label="Settings sections" value={tab} onChange={(key) => url.set({ tab: key === "general" ? null : key })} tabs={SECTIONS.map((s) => ({ key: s.key, label: s.label }))} />
      <ErrorBanner error={query.error} onRetry={query.reload} />
      {!settings ? (
        query.loading ? <Loading label="Loading settings" /> : null
      ) : tab === "general" ? (
        <>
          <FlagsEditor key={k("flags")} settings={settings} save={save} server={server.data} />
          <Grid columns={2}>
            <CommerceEditor key={k("commerce")} settings={settings} save={save} />
            <div className="adm-b-stack">
              <ReturnsEditor key={k("returns")} settings={settings} save={save} />
              <PerksEditor key={k("product.perks")} settings={settings} save={save} />
            </div>
          </Grid>
          <Grid columns={2}>
            <AiTryOnEditor key={k("ai_tryon")} settings={settings} save={save} />
            <SkinCheckCard />
          </Grid>
          <AdPixelsEditor key={k("marketing")} settings={settings} save={save} />
        </>
      ) : tab === "retention" ? (
        <>
          <LoyaltyEditor key={k("loyalty")} settings={settings} save={save} />
          <EarnActionsEditor key={`earn:${k("loyalty")}`} settings={settings} save={save} />
          <Grid columns={2}>
            <CartRecoveryEditor key={k("cart_recovery")} settings={settings} save={save} />
            <JobsCard />
          </Grid>
        </>
      ) : tab === "text" ? (
        <StringsEditor key={k("strings")} settings={settings} save={save} />
      ) : (
        <Card title="Advanced (JSON)">
          <p className="adm-muted adm-b-small" style={{ marginTop: 0 }}>
            Raw values for everything else: theme, navigation, links, search, payments, shipping methods, shade finder, home rails, languages (i18n), display currencies and app version.
            Keys marked Default are not stored yet and use the built-in value. Invalid shapes fall back to the default on the storefront.
          </p>
          <div className="adm-b-stack adm-b-stack--tight">
            {advancedKeys.map((key) => (
              <JsonEditor key={k(key)} settingKey={key} settings={settings} save={save} />
            ))}
          </div>
          {settings["content.version"] && (
            <p className="adm-muted adm-b-small">Content version {String(settings["content.version"].value)} (bumped automatically on every content or settings change).</p>
          )}
        </Card>
      )}
    </>
  );
}
