"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useAction } from "../../lib/adminApi";
import { fromLocalInput, HEX_RE, ROUTE_RE, slugify, storedMediaPath, Thumb, toLocalInput, uploadMedia } from "../../ui/b-util";
import { Button, Card, Field, FormError, Select, TextArea, TextInput, Toggle, useToast } from "../../ui/kit";
import { groupsFor, type FieldSpec, type TypeSpec } from "./spec";

export type Row = Record<string, unknown> & { id: number; sort: number; slug: string; active: boolean };
export type Section = { title: string; body: string; eyebrow: string; value: string };
type Values = Record<string, string | boolean | Section[]>;

const text = (value: unknown) => (value === null || value === undefined ? "" : String(value));

function initialValues(spec: TypeSpec, row: Row | null): Values {
  const values: Values = {};
  for (const group of groupsFor(spec)) {
    for (const field of group.fields) {
      const raw = row ? row[field.key] : undefined;
      if (field.kind === "bool") values[field.key] = row ? Boolean(raw) : Boolean(field.default ?? false);
      else if (field.kind === "datetime") values[field.key] = toLocalInput(raw as string | null);
      else if (field.kind === "sections") {
        const list = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
        values[field.key] = list.map((item) => ({ title: text(item.title), body: text(item.body), eyebrow: text(item.eyebrow), value: text(item.value) }));
      } else values[field.key] = row ? text(raw) : text(field.default);
    }
  }
  return values;
}

type Errors = Record<string, string>;

function validate(spec: TypeSpec, values: Values): Errors {
  const errors: Errors = {};
  for (const group of groupsFor(spec)) {
    for (const field of group.fields) {
      const value = values[field.key];
      if (field.kind === "bool") continue;
      if (field.kind === "sections") {
        (value as Section[]).forEach((section, index) => {
          if (!section.title.trim() && !section.body.trim()) errors[`${field.key}.${index}`] = "Add a title or body, or remove this section.";
          else if (section.title.length > 200 || section.body.length > 4000) errors[`${field.key}.${index}`] = "Titles are up to 200 characters, bodies up to 4000.";
        });
        continue;
      }
      const s = (value as string).trim();
      if (!s) {
        if (field.required) errors[field.key] = `${field.label} is required.`;
        continue;
      }
      if (field.kind === "number") {
        const n = Number(s);
        if (!Number.isFinite(n)) errors[field.key] = "Enter a number.";
        else if (field.integer && !Number.isInteger(n)) errors[field.key] = "Enter a whole number.";
        else if (field.min !== undefined && n < field.min) errors[field.key] = `The minimum is ${field.min}.`;
        else if (field.max !== undefined && n > field.max) errors[field.key] = `The maximum is ${field.max}.`;
        continue;
      }
      if (field.max && s.length > field.max) errors[field.key] = `Up to ${field.max} characters.`;
      else if (field.kind === "route" && !ROUTE_RE.test(s)) errors[field.key] = "Start with / for a site path, or https:// for a link.";
      else if (field.kind === "color" && !HEX_RE.test(s)) errors[field.key] = "Use a hex colour like #41152f.";
      else if (field.key === "slug" && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)) errors[field.key] = "Lowercase letters, numbers and single dashes only.";
      else if (field.kind === "datetime" && !fromLocalInput(s)) errors[field.key] = "Enter a valid date and time.";
    }
  }
  const starts = fromLocalInput((values.starts_at as string) ?? "");
  const ends = fromLocalInput((values.ends_at as string) ?? "");
  if (starts && ends && new Date(ends) <= new Date(starts)) errors.ends_at = "Must be after the start.";
  return errors;
}

function toPayload(spec: TypeSpec, values: Values, row: Row | null, sort: number): Record<string, unknown> {
  const body: Record<string, unknown> = { sort };
  for (const group of groupsFor(spec)) {
    for (const field of group.fields) {
      const value = values[field.key];
      if (field.kind === "bool") body[field.key] = value;
      else if (field.kind === "sections") {
        body[field.key] = (value as Section[]).map((section) => ({
          title: section.title.trim(), body: section.body.trim(), eyebrow: section.eyebrow.trim() || null, value: section.value.trim() || null,
        }));
      } else {
        const s = (value as string).trim();
        if (field.kind === "number") body[field.key] = s ? Number(s) : field.default ?? null;
        else if (field.kind === "datetime") body[field.key] = fromLocalInput(s);
        else if (field.kind === "image") body[field.key] = s ? storedMediaPath(s) : null;
        else if (field.kind === "markdown" || field.kind === "textarea") body[field.key] = s ? (value as string).replace(/\s+$/, "") : field.required ? "" : null;
        else body[field.key] = s || (field.default !== undefined ? field.default : null);
      }
    }
  }
  // The blurhash belongs to the image; keep it only while the image is unchanged.
  if (spec.art) body.blurhash = row && row.image_url === body.image_url ? (row.blurhash ?? null) : null;
  return body;
}

// ------------------------------------------------------------------------------------------ inputs

function ColorField({ field, value, error, onChange }: { field: FieldSpec; value: string; error?: string; onChange: (next: string) => void }) {
  const id = useId();
  const six = /^#[0-9a-fA-F]{6}$/.test(value) ? value : /^#[0-9a-fA-F]{3}$/.test(value) ? `#${value.slice(1).split("").map((c) => c + c).join("")}` : /^#[0-9a-fA-F]{8}$/.test(value) ? value.slice(0, 7) : "#000000";
  return (
    <Field label={field.label} htmlFor={id} error={error} hint={field.hint}>
      <div className="adm-b-color">
        <input type="color" value={six.toLowerCase()} onChange={(event) => onChange(event.target.value)} aria-label={`${field.label} colour picker`} />
        <input id={id} className="adm-input adm-mono" value={value} maxLength={9} onChange={(event) => onChange(event.target.value.trim())} aria-invalid={error ? true : undefined} placeholder="#000000" />
      </div>
    </Field>
  );
}

function ImageField({ field, value, error, onChange }: { field: FieldSpec; value: string; error?: string; onChange: (next: string) => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const upload = useAction();
  const toast = useToast();
  const pick = async (file: File | undefined) => {
    if (!file) return;
    const asset = await upload.run(() => uploadMedia(file));
    if (asset) {
      onChange(storedMediaPath(asset.url));
      toast("Image uploaded");
    }
    if (input.current) input.current.value = "";
  };
  return (
    <Field label={field.label} htmlFor={id} error={error ?? upload.error} hint={field.hint}>
      <div className="adm-b-image-field">
        <Thumb src={value || null} alt="" size={72} />
        <div className="adm-b-image-controls">
          <input id={id} className="adm-input" value={value} maxLength={field.max} onChange={(event) => onChange(event.target.value)} placeholder="/media/… or https://…" />
          <div className="adm-b-row-actions">
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" hidden onChange={(event) => pick(event.target.files?.[0])} />
            <Button size="sm" busy={upload.busy} onClick={() => input.current?.click()}>Upload</Button>
            {value && <Button size="sm" variant="ghost" onClick={() => onChange("")}>Remove</Button>}
          </div>
        </div>
      </div>
    </Field>
  );
}

function SectionsField({ field, value, errors, onChange }: { field: FieldSpec; value: Section[]; errors: Errors; onChange: (next: Section[]) => void }) {
  const update = (index: number, patch: Partial<Section>) => onChange(value.map((section, i) => (i === index ? { ...section, ...patch } : section)));
  const move = (index: number, delta: number) => {
    const next = [...value];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    onChange(next);
  };
  return (
    <div className="adm-b-sections">
      {field.hint && <p className="adm-muted adm-b-small" style={{ margin: 0 }}>{field.hint}</p>}
      {value.length === 0 && <p className="adm-muted" style={{ margin: 0 }}>No sections yet.</p>}
      {value.map((section, index) => (
        <fieldset key={index} className="adm-b-section">
          <legend>Section {index + 1}</legend>
          <div className="adm-form-row">
            <TextInput label="Eyebrow" value={section.eyebrow} maxLength={120} onChange={(event) => update(index, { eyebrow: event.target.value })} />
            <TextInput label="Title" value={section.title} maxLength={200} onChange={(event) => update(index, { title: event.target.value })} />
            <TextInput label="Value" value={section.value} maxLength={120} onChange={(event) => update(index, { value: event.target.value })} hint="Optional figure, e.g. 30 days." />
          </div>
          <TextArea label="Body" value={section.body} maxLength={4000} rows={3} onChange={(event) => update(index, { body: event.target.value })} error={errors[`${field.key}.${index}`]} />
          <div className="adm-b-row-actions">
            <Button size="sm" variant="ghost" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move section ${index + 1} up`}>↑ Up</Button>
            <Button size="sm" variant="ghost" disabled={index === value.length - 1} onClick={() => move(index, 1)} aria-label={`Move section ${index + 1} down`}>↓ Down</Button>
            <span className="adm-b-spacer" />
            <Button size="sm" variant="ghost" onClick={() => onChange(value.filter((_, i) => i !== index))}>Remove</Button>
          </div>
        </fieldset>
      ))}
      <div>
        <Button size="sm" onClick={() => onChange([...value, { title: "", body: "", eyebrow: "", value: "" }])}>+ Add section</Button>
      </div>
    </div>
  );
}

function FieldInput({ field, values, errors, set }: { field: FieldSpec; values: Values; errors: Errors; set: (key: string, value: Values[string]) => void }) {
  const value = values[field.key];
  const error = errors[field.key];
  switch (field.kind) {
    case "bool":
      return <Toggle label={field.label} hint={field.hint} checked={value as boolean} onChange={(next) => set(field.key, next)} />;
    case "select": {
      const options = field.options ?? [];
      const current = value as string;
      const all = current && !options.some((option) => option.value === current) ? [...options, { value: current, label: current }] : options;
      return <Select label={field.label} hint={field.hint} error={error} value={current} options={all} onChange={(event) => set(field.key, event.target.value)} />;
    }
    case "color":
      return <ColorField field={field} value={value as string} error={error} onChange={(next) => set(field.key, next)} />;
    case "image":
      return <ImageField field={field} value={value as string} error={error} onChange={(next) => set(field.key, next)} />;
    case "sections":
      return <SectionsField field={field} value={value as Section[]} errors={errors} onChange={(next) => set(field.key, next)} />;
    case "textarea":
    case "markdown":
      return (
        <TextArea
          label={field.label}
          hint={field.hint}
          error={error}
          required={field.required}
          value={value as string}
          maxLength={field.max}
          rows={field.kind === "markdown" ? 14 : 3}
          className={field.kind === "markdown" ? "adm-b-markdown" : ""}
          onChange={(event) => set(field.key, event.target.value)}
        />
      );
    case "datetime":
      return <TextInput label={field.label} hint={field.hint} error={error} type="datetime-local" value={value as string} onChange={(event) => set(field.key, event.target.value)} />;
    case "number":
      return (
        <TextInput
          label={field.label}
          hint={field.hint}
          error={error}
          inputMode={field.integer ? "numeric" : "decimal"}
          value={value as string}
          placeholder={field.default !== undefined ? String(field.default) : undefined}
          onChange={(event) => set(field.key, event.target.value)}
        />
      );
    default:
      return (
        <TextInput
          label={field.label}
          hint={field.hint}
          error={error}
          required={field.required}
          value={value as string}
          maxLength={field.max}
          placeholder={field.placeholder}
          className={field.key === "slug" ? "adm-b-mono-input" : ""}
          onChange={(event) => set(field.key, event.target.value)}
        />
      );
  }
}

// ------------------------------------------------------------------------------------------ previews

function Preview({ spec, values }: { spec: TypeSpec; values: Values }) {
  const v = (key: string) => (typeof values[key] === "string" ? (values[key] as string) : "");
  const colour = (key: string, fallback: string) => (HEX_RE.test(v(key)) ? v(key) : fallback);
  const bg = colour("bg_hex", "#f1b7c4");
  const fg = colour("text_hex", "#171214");
  const accent = colour("accent_hex", "#e53255");
  if (spec.preview === "announcement") {
    return (
      <div className="adm-b-preview-bar" style={{ background: bg, color: fg }}>
        {v("placement") === "ticker" ? <span>{[0, 1, 2].map((i) => <span key={i}>{v("text") || "Announcement text"} <span style={{ color: accent }}>✦</span> </span>)}</span> : v("text") || "Announcement text"}
      </div>
    );
  }
  if (spec.preview === "offer") {
    return (
      <div className="adm-b-preview-card" style={{ background: bg, color: fg }}>
        {v("badge") && <span className="adm-b-preview-badge" style={{ background: accent, color: "#fff" }}>{v("badge")}</span>}
        <strong className="adm-b-preview-title">{v("title") || "Offer title"}</strong>
        {v("description") && <p>{v("description")}</p>}
        {v("code") && <span className="adm-b-preview-code" style={{ borderColor: fg }}>Use code {v("code").toUpperCase()}</span>}
        {v("terms") && <small>{v("terms")}</small>}
      </div>
    );
  }
  return (
    <div className="adm-b-preview-banner" style={{ background: bg, color: fg }}>
      <div>
        {v("eyebrow") && <span className="adm-b-preview-eyebrow">{v("eyebrow")}</span>}
        <strong className="adm-b-preview-headline">{v("headline") || "Headline"}</strong>
        {v("subhead") && <p>{v("subhead")}</p>}
        <span className="adm-b-row-actions">
          {v("cta_label") && <span className="adm-b-preview-cta" style={{ background: accent, color: "#fff" }}>{v("cta_label")}</span>}
          {v("cta_label_2") && <span className="adm-b-preview-cta adm-b-preview-cta--ghost" style={{ borderColor: fg }}>{v("cta_label_2")}</span>}
        </span>
      </div>
      {v("image_url") && <Thumb src={v("image_url")} alt="" className="adm-b-preview-image" />}
    </div>
  );
}

// ------------------------------------------------------------------------------------------ form

export function ContentForm({ spec, row, nextSort, onSubmit, onCancel }: {
  spec: TypeSpec; row: Row | null; nextSort: number; onSubmit: (body: Record<string, unknown>) => Promise<unknown>; onCancel: () => void;
}) {
  const [values, setValues] = useState<Values>(() => initialValues(spec, row));
  const [errors, setErrors] = useState<Errors>({});
  const [slugTouched, setSlugTouched] = useState(Boolean(row));
  const action = useAction();
  const groups = groupsFor(spec);

  const set = (key: string, value: Values[string]) => {
    setValues((current) => {
      const next = { ...current, [key]: value };
      if (key === spec.titleKey && !slugTouched && typeof value === "string") next.slug = slugify(value).slice(0, spec.slugMax);
      return next;
    });
    if (key === "slug") setSlugTouched(true);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate(spec, values);
    setErrors(found);
    if (Object.keys(found).length) {
      action.setError("Some fields need attention.");
      return;
    }
    await action.run(() => onSubmit(toPayload(spec, values, row, row ? row.sort : nextSort)));
  };

  const content = groups.filter((group) => !["Artwork", "Colours", "Publishing"].includes(group.title));
  const side = groups.filter((group) => ["Artwork", "Colours", "Publishing"].includes(group.title));

  return (
    <form onSubmit={submit} noValidate className="adm-b-content-form">
      <div className="adm-b-stack">
        {content.map((group) => (
          <Card key={group.title} title={group.title}>
            <div className="adm-form">
              {group.fields.map((field) => (
                <FieldInput key={field.key} field={field} values={values} errors={errors} set={set} />
              ))}
            </div>
          </Card>
        ))}
      </div>
      <div className="adm-b-stack">
        {spec.preview && (
          <Card title="Preview">
            <Preview spec={spec} values={values} />
          </Card>
        )}
        {side.map((group) => (
          <Card key={group.title} title={group.title}>
            <div className="adm-form">
              {group.fields.map((field) => (
                <FieldInput key={field.key} field={field} values={values} errors={errors} set={set} />
              ))}
            </div>
          </Card>
        ))}
      </div>
      <div className="adm-b-sticky-actions">
        <FormError message={action.error} />
        <div className="adm-form-actions">
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button type="submit" variant="primary" busy={action.busy}>{row ? "Save changes" : `Create ${spec.singular}`}</Button>
        </div>
      </div>
    </form>
  );
}
