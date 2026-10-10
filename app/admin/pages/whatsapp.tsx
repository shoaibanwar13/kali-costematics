"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { adminFetch, useAction, useAdminQuery } from "../lib/adminApi";
import type { AdminPageProps } from "../ui/AdminApp";
import { ago, CopyButton, fmtDate, Note } from "../ui/b-util";
import { Badge, Button, Card, DefinitionList, EmptyState, ErrorBanner, FormError, Grid, Loading, PageHeader, Tabs, TextArea, TextInput, Toggle, useToast } from "../ui/kit";
import { SETTING_DEFAULTS } from "./settings/defaults";

/**
 * WhatsApp: the store's chat number, the connection to Meta's WhatsApp Cloud API, and the conversations.
 * The "Chat on WhatsApp" buttons need only the number. Automatic replies and order updates need the four
 * WHATSAPP_* values in the server's .env (see the setup card), which this page never shows.
 */

type State = {
  connected: boolean; missing: string[]; number: string | null; link: string | null; webhook_url: string; webhook_is_https: boolean;
  advisor: "ai" | "search"; templates: Record<string, string>; country_code_set: boolean;
  contacts: number; waiting: number; messages_24h: number; failed_24h: number;
};
type Message = { id: number; direction: "in" | "out"; kind: string; body: string | null; status: string; error: string | null; order_number: string | null; created_at: string };
type Contact = { wa_id: string; name: string | null; needs_human: boolean; opted_out: boolean; last_inbound_at: string | null; can_reply: boolean; user_id: number | null; last_message?: Message | null };
type Setting = { key: string; value: unknown; group: string; updated_at: string };
type Config = {
  enabled: boolean; number: string; advisor: boolean; order_updates: boolean; default_country_code: string; template_language: string;
  templates: { confirmed: string; shipped: string; delivered: string }; welcome: string; handoff: string; prefill: string; product_prefill: string; daily_reply_limit: number;
};

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const digits = (value: string) => value.replace(/\D/g, "");

const TEMPLATE_TEXT: [keyof Config["templates"], string, string][] = [
  ["confirmed", "Order confirmed", "Hi {{1}}, thank you for your order {{2}} with Kali Cosmetics. We will message you here when it ships. Your order: {{3}}"],
  ["shipped", "Order shipped", "Good news {{1}}, your Kali order {{2}} is on its way. Track it here: {{3}}"],
  ["delivered", "Order delivered", "Hi {{1}}, your Kali order {{2}} has been delivered. We hope you love it. Order details: {{3}}"],
];

function SettingsCard({ onSaved }: { onSaved: () => void }) {
  const query = useAdminQuery("whatsapp:settings", () => adminFetch<Setting[]>("/admin/settings"));
  const row = query.data?.find((setting) => setting.key === "whatsapp");
  const current = useMemo(() => {
    const base = record(SETTING_DEFAULTS.whatsapp);
    const stored = record(row?.value);
    return { ...base, ...stored, templates: { ...record(base.templates), ...record(stored.templates) } } as unknown as Config;
  }, [row]);
  if (!query.data) return <Card title="Chat and updates">{query.error ? <ErrorBanner error={query.error} onRetry={query.reload} /> : <Loading label="Loading WhatsApp settings" />}</Card>;
  // Keyed by the saved row so a save resets the form to what is stored.
  return <SettingsForm key={row?.updated_at ?? "default"} current={current} onSaved={() => { query.reload(); onSaved(); }} />;
}

function SettingsForm({ current, onSaved }: { current: Config; onSaved: () => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<Config>(current);
  const [error, setError] = useState<string | null>(null);
  const action = useAction();
  const set = <K extends keyof Config>(key: K, value: Config[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setTemplate = (key: keyof Config["templates"], value: string) => setDraft((d) => ({ ...d, templates: { ...d.templates, [key]: value } }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(current);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const number = digits(draft.number);
    if (draft.number.trim() && (number.length < 8 || number.length > 15)) return setError("Enter the number in full with the country code, e.g. +92 300 1234567.");
    if (draft.default_country_code.trim() && !/^\d{1,4}$/.test(digits(draft.default_country_code))) return setError("The country code is 1 to 4 digits, e.g. 92.");
    if (Object.values(draft.templates).some((name) => name.trim() && !/^[a-z0-9_]{1,512}$/.test(name.trim()))) return setError("Template names use lowercase letters, numbers and underscores, exactly as in WhatsApp Manager.");
    setError(null);
    const value = { ...draft, number, default_country_code: digits(draft.default_country_code), template_language: draft.template_language.trim() || "en",
      templates: { confirmed: draft.templates.confirmed.trim(), shipped: draft.templates.shipped.trim(), delivered: draft.templates.delivered.trim() } };
    const saved = await action.run(() => adminFetch<Setting>("/admin/settings/whatsapp", { method: "PUT", json: { value, group: "whatsapp" } }));
    if (saved) {
      toast("WhatsApp settings saved. They are live now.");
      onSaved();
    }
  };
  return (
    <Card title="Chat and updates">
      <form className="adm-form" onSubmit={submit} noValidate>
        <Toggle label="Use WhatsApp" checked={draft.enabled} onChange={(next) => set("enabled", next)} hint="Off hides the chat buttons and stops replies and order updates." />
        <div className="adm-form-row">
          <TextInput label="Your WhatsApp number" inputMode="tel" value={draft.number} onChange={(e) => set("number", e.target.value)} placeholder="+92 300 1234567"
            hint="In full, with the country code. This alone switches on the Chat on WhatsApp buttons in the store and the app." />
          <TextInput label="Default country code" inputMode="numeric" value={draft.default_country_code} onChange={(e) => set("default_country_code", e.target.value)} placeholder="92"
            hint="Added to customer numbers typed without one (0300...). Empty: only full numbers get order updates." />
        </div>
        <TextInput label="Message written for the shopper" value={draft.prefill} maxLength={300} onChange={(e) => set("prefill", e.target.value)} hint="Already typed in their chat when they tap the button." />
        <TextInput label="On a product page" value={draft.product_prefill} maxLength={300} onChange={(e) => set("product_prefill", e.target.value)} hint="{product} becomes the product's name and {url} its link." />
        <Toggle label="Answer messages automatically" checked={draft.advisor} onChange={(next) => set("advisor", next)} hint="Needs the connection below. Product questions, order tracking and a menu; a shopper can always ask for a person." />
        <TextArea label="Greeting" rows={2} value={draft.welcome} maxLength={900} onChange={(e) => set("welcome", e.target.value)} />
        <TextArea label="When someone asks for a person" rows={2} value={draft.handoff} maxLength={900} onChange={(e) => set("handoff", e.target.value)} />
        <Toggle label="Send order updates" checked={draft.order_updates} onChange={(next) => set("order_updates", next)} hint="Only to shoppers who tick the box at checkout. Uses the three templates below." />
        <div className="adm-form-row">
          {TEMPLATE_TEXT.map(([key, label]) => (
            <TextInput key={key} label={`${label} template`} value={draft.templates[key]} onChange={(e) => setTemplate(key, e.target.value)} />
          ))}
        </div>
        <TextInput label="Template language code" value={draft.template_language} maxLength={10} onChange={(e) => set("template_language", e.target.value)} hint="The language the templates were approved in, e.g. en, en_US, ur." />
        <FormError message={error ?? action.error} />
        <div className="adm-form-actions">
          {dirty && <Button variant="ghost" onClick={() => { setDraft(current); setError(null); }}>Discard changes</Button>}
          <Button type="submit" variant="primary" busy={action.busy} disabled={!dirty}>Save WhatsApp settings</Button>
        </div>
      </form>
    </Card>
  );
}

function SetupCard({ state }: { state: State }) {
  return (
    <Card title="Connection" actions={<Badge tone={state.connected ? "good" : "warn"}>{state.connected ? "Connected" : "Not connected"}</Badge>}>
      <div className="adm-form">
        {!state.number && <Note tone="warn">No WhatsApp number saved yet, so the store shows no chat button.</Note>}
        {state.number && !state.connected && (
          <Note>The chat button works now: shoppers open a chat with {`+${state.number}`} and you answer in the WhatsApp Business app. Connect the API below for automatic replies and order updates.</Note>
        )}
        {!state.connected && (
          <>
            <p className="adm-muted adm-b-small" style={{ margin: 0 }}>
              To connect: create an app with the WhatsApp product at developers.facebook.com, add your number, then put these in the server&apos;s <span className="adm-mono">backend/.env</span> and restart it.
            </p>
            <DefinitionList
              items={[
                ["Still missing", state.missing.join(", ")],
                ["WHATSAPP_TOKEN", "A permanent access token (System user) with whatsapp_business_messaging"],
                ["WHATSAPP_PHONE_ID", "The Phone number ID shown under API Setup (not the phone number)"],
                ["WHATSAPP_VERIFY_TOKEN", "Any password you make up; type the same one into Meta's webhook form"],
                ["WHATSAPP_APP_SECRET", "App settings > Basic > App secret. It proves each message really comes from Meta"],
              ]}
            />
          </>
        )}
        <DefinitionList
          items={[
            ["Webhook address", <span key="w" className="a-inline"><span className="adm-mono">{state.webhook_url}</span> <CopyButton text={state.webhook_url} /></span>],
            ["Webhook field", "Subscribe to: messages"],
            ["Automatic replies", state.advisor === "ai" ? "The AI beauty advisor" : "Catalogue search (add ANTHROPIC_API_KEY for the AI advisor)"],
          ]}
        />
        {!state.webhook_is_https && <Note tone="warn">Meta only calls https addresses. The store&apos;s public address (PUBLIC_URL) is not https yet.</Note>}
        {state.connected && !state.country_code_set && <Note tone="warn">No default country code: customers who type a local number (0300...) will not get order updates.</Note>}
        <h3 className="adm-b-subhead">Order update templates</h3>
        <p className="adm-muted adm-b-small" style={{ margin: 0 }}>
          WhatsApp only lets a business start a conversation with a template it has approved. Create these three in WhatsApp Manager (category Utility), with exactly three variables each, then enter their names on the left.
        </p>
        {TEMPLATE_TEXT.map(([key, label, text]) => (
          <div key={key} className="a-wa-template">
            <b>{label}</b> <span className="adm-mono">{state.templates[key] || "(no name set)"}</span>
            <p>{text}</p>
            <CopyButton text={text} label="Copy text" />
          </div>
        ))}
      </div>
    </Card>
  );
}

function Thread({ waId, onChanged }: { waId: string; onChanged: () => void }) {
  const toast = useToast();
  const query = useAdminQuery(`whatsapp:thread:${waId}`, () => adminFetch<{ contact: Contact; messages: Message[] }>(`/admin/whatsapp/conversations/${waId}`));
  const [body, setBody] = useState("");
  const action = useAction();
  const data = query.data;
  if (!data) return query.error ? <ErrorBanner error={query.error} onRetry={query.reload} /> : <Loading label="Loading conversation" />;
  const { contact, messages } = data;
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;
    const sent = await action.run(() => adminFetch<Message>(`/admin/whatsapp/conversations/${waId}/reply`, { method: "POST", json: { body: body.trim() } }));
    if (sent) {
      setBody("");
      query.reload();
      onChanged();
    }
  };
  const done = async () => {
    const ok = await action.run(() => adminFetch(`/admin/whatsapp/conversations/${waId}/done`, { method: "POST" }));
    if (ok) {
      toast("Handed back to automatic replies");
      query.reload();
      onChanged();
    }
  };
  return (
    <div className="a-wa-thread">
      <header className="a-wa-thread__head">
        <div>
          <b>{contact.name ?? `+${contact.wa_id}`}</b> <span className="adm-muted">{`+${contact.wa_id}`}</span>
          {contact.user_id && <> · <Link href={`/admin/customers/${contact.user_id}`}>Customer</Link></>}
        </div>
        <div className="a-inline">
          {contact.opted_out && <Badge tone="bad">Asked to stop</Badge>}
          {contact.needs_human && <Badge tone="warn">With the team</Badge>}
          {contact.needs_human && <Button size="sm" onClick={done} busy={action.busy}>Mark done</Button>}
        </div>
      </header>
      <ol className="a-wa-messages" aria-label="Messages">
        {messages.map((message) => (
          <li key={message.id} className={message.direction === "in" ? "a-wa-msg a-wa-msg--in" : "a-wa-msg a-wa-msg--out"}>
            <p>{message.body || (message.direction === "in" ? `(${message.kind})` : "")}</p>
            <span className="adm-muted">
              {fmtDate(message.created_at, true)}
              {message.direction === "out" && ` · ${message.kind.startsWith("template") ? "template · " : ""}${message.status}`}
              {message.error && ` · ${message.error}`}
            </span>
          </li>
        ))}
      </ol>
      <form className="adm-form" onSubmit={send}>
        {contact.opted_out ? (
          <Note tone="warn">This shopper replied STOP, so no more messages can be sent until they write START.</Note>
        ) : !contact.can_reply ? (
          <Note>More than 24 hours have passed since their last message. WhatsApp only allows an approved template now; a reply box opens again when they write.</Note>
        ) : (
          <>
            <TextArea label="Reply" rows={3} value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} hint="Replying takes the conversation over from the automatic replies until you mark it done." />
            <div className="adm-form-actions">
              <Button type="submit" variant="primary" busy={action.busy} disabled={!body.trim()}>Send on WhatsApp</Button>
            </div>
          </>
        )}
        <FormError message={action.error} />
      </form>
    </div>
  );
}

function Conversations({ selected, connected, onChanged }: { selected: string | null; connected: boolean; onChanged: () => void }) {
  const [tab, setTab] = useState<"waiting" | "all">("waiting");
  const list = useAdminQuery(`whatsapp:conversations:${tab}`, () => adminFetch<Contact[]>("/admin/whatsapp/conversations", { query: { waiting: tab === "waiting" ? true : undefined } }));
  const rows = list.data ?? [];
  const changed = () => {
    list.reload();
    onChanged();
  };
  return (
    <Card title="Conversations" actions={<Button size="sm" variant="ghost" onClick={list.reload}>Refresh</Button>}>
      <Tabs label="Which conversations" value={tab} onChange={setTab} tabs={[{ key: "waiting", label: "Waiting for the team" }, { key: "all", label: "All" }]} />
      <ErrorBanner error={list.error} onRetry={list.reload} />
      <div className="a-wa-split">
        <ul className="a-wa-list" aria-label="Conversations">
          {list.loading && !list.data && <Loading label="Loading conversations" />}
          {list.data && rows.length === 0 && (
            <EmptyState title={tab === "waiting" ? "Nobody is waiting" : "No conversations yet"} body={connected ? "Messages shoppers send to your WhatsApp number appear here." : "Conversations appear here once the API is connected. Until then you answer in the WhatsApp Business app."} />
          )}
          {rows.map((contact) => (
            <li key={contact.wa_id}>
              <Link href={`/admin/whatsapp/${contact.wa_id}`} className={contact.wa_id === selected ? "a-wa-row a-wa-row--on" : "a-wa-row"} aria-current={contact.wa_id === selected ? "true" : undefined}>
                <span className="a-wa-row__top">
                  <b>{contact.name ?? `+${contact.wa_id}`}</b>
                  <span className="adm-muted">{contact.last_inbound_at ? ago(contact.last_inbound_at) : ""}</span>
                </span>
                <span className="a-wa-row__text">{contact.last_message?.body ?? ""}</span>
                {contact.needs_human && <Badge tone="warn">Waiting</Badge>}
              </Link>
            </li>
          ))}
        </ul>
        <div className="a-wa-pane">{selected ? <Thread key={selected} waId={selected} onChanged={changed} /> : <p className="adm-muted">Choose a conversation to read it.</p>}</div>
      </div>
    </Card>
  );
}

/** /admin/whatsapp and /admin/whatsapp/{number}. */
export default function WhatsAppPage({ segments }: AdminPageProps) {
  const selected = segments[1] && /^\d{8,15}$/.test(segments[1]) ? segments[1] : null;
  const state = useAdminQuery("whatsapp:state", () => adminFetch<State>("/admin/whatsapp"));
  const data = state.data;
  return (
    <>
      <PageHeader eyebrow="Care" title="WhatsApp" />
      <ErrorBanner error={state.error} onRetry={state.reload} />
      {!data ? (
        state.loading ? <Loading label="Loading WhatsApp" /> : null
      ) : (
        <>
          <Card>
            <DefinitionList
              items={[
                ["Chat button", data.link ? <a key="l" href={data.link} target="_blank" rel="noreferrer">{data.link}</a> : "Off (no number saved)"],
                ["Waiting for the team", String(data.waiting)],
                ["Messages, last 24 hours", `${data.messages_24h}${data.failed_24h ? ` (${data.failed_24h} not delivered)` : ""}`],
                ["People you have talked to", String(data.contacts)],
              ]}
            />
          </Card>
          <Conversations selected={selected} connected={data.connected} onChanged={state.reload} />
          <Grid columns={2}>
            <SettingsCard onSaved={state.reload} />
            <SetupCard state={data} />
          </Grid>
        </>
      )}
    </>
  );
}
