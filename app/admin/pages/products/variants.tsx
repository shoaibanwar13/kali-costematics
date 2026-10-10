"use client";

import { useRef, useState, type ReactNode } from "react";
import { adminFetch, mediaSrc, money, useAction } from "../../lib/adminApi";
import { stockLabel } from "../../ui/a-util";
import { Badge, Button, ConfirmButton, FormError, useToast } from "../../ui/kit";
import { colorValue, HEX_RE, portableMediaUrl, SKU_RE, type Product, type Variant } from "./types";

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** An editable variant before it is saved: every field as typed. */
export type VariantDraft = { key: string; name: string; hex: string; sku: string; barcode: string; price: string; stock: string };

let draftSeq = 0;
export const newDraft = (partial: Partial<VariantDraft> = {}): VariantDraft => ({ key: `d${(draftSeq += 1)}`, name: "", hex: "", sku: "", barcode: "", price: "", stock: "0", ...partial });

/** Returns a readable problem with a draft, or null when it can be sent. */
export function draftProblem(draft: VariantDraft, withStock = true): string | null {
  if (!draft.name.trim()) return "Every variant needs a name.";
  if (draft.name.trim().length > 80) return "Variant names are at most 80 characters.";
  if (draft.hex.trim() && !HEX_RE.test(draft.hex.trim())) return `"${draft.hex}" is not a hex colour like #9f2447.`;
  if (draft.sku.trim() && !SKU_RE.test(draft.sku.trim())) return `SKU "${draft.sku}" may only use letters, numbers, dashes, dots and underscores.`;
  if (draft.barcode.trim() && (draft.barcode.trim().length < 3 || !SKU_RE.test(draft.barcode.trim()))) return "Barcode must be 3–64 letters, numbers, dashes, dots or underscores.";
  if (draft.price.trim() && !(Number(draft.price) > 0)) return "A price override must be more than zero, or left blank.";
  if (withStock && !(Number.isInteger(Number(draft.stock)) && Number(draft.stock) >= 0)) return "Stock must be a whole number, zero or more.";
  return null;
}

/** Problems across a list: shades and SKUs must be unique, and at most one variant can be shadeless. */
export function listProblem(drafts: VariantDraft[]): string | null {
  for (const draft of drafts) {
    const problem = draftProblem(draft);
    if (problem) return problem;
  }
  const hexes = drafts.map((d) => d.hex.trim().toLowerCase());
  // Rows without a colour are sizes: their names tell them apart.
  const sizes = drafts.filter((d) => !d.hex.trim()).map((d) => d.name.trim().toLowerCase());
  if (new Set(sizes).size !== sizes.length) return "Two variants without a colour have the same name. Name each size differently (e.g. 2.4, 2.6).";
  if (new Set(hexes.filter(Boolean)).size !== hexes.filter(Boolean).length) return "Two variants use the same shade colour.";
  const skus = drafts.map((d) => d.sku.trim().toUpperCase()).filter(Boolean);
  if (new Set(skus).size !== skus.length) return "Two variants use the same SKU.";
  const barcodes = drafts.map((d) => d.barcode.trim().toUpperCase()).filter(Boolean);
  if (new Set(barcodes).size !== barcodes.length) return "Two variants use the same barcode.";
  return null;
}

/** AdminVariantIn from a draft. */
export const draftBody = (draft: VariantDraft) => ({
  name: draft.name.trim(),
  shade_hex: draft.hex.trim() || null,
  sku: draft.sku.trim() || null,
  barcode: draft.barcode.trim() || null,
  price: draft.price.trim() ? Number(draft.price) : null,
  stock: Number(draft.stock) || 0,
});

function ShadeInput({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const valid = !value.trim() || HEX_RE.test(value.trim());
  return (
    <span className="a-shade">
      <input type="color" className="a-swatch-input" value={colorValue(value)} onChange={(e) => onChange(e.target.value)} aria-label={`${label}: pick colour`} />
      <input
        className="adm-input a-input-sm adm-mono"
        value={value}
        placeholder="none"
        maxLength={9}
        onChange={(e) => onChange(e.target.value)}
        aria-label={`${label}: hex value`}
        aria-invalid={valid ? undefined : true}
      />
    </span>
  );
}

/**
 * The shade's own photo. On the storefront and in the app, picking this shade on a product card or page switches
 * the picture to it; a shade without one keeps the product's main photo. Uploads go to the media library first,
 * like gallery images, and save at once.
 */
function ShadePhoto({ variant, onReload, onError }: { variant: Variant; onReload: () => void; onError: (message: string | null) => void }) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const label = `Variant ${variant.name}`;

  const save = async (image_url: string | null, done: string) => {
    await adminFetch<Variant>(`/admin/variants/${variant.id}`, { method: "PATCH", json: { image_url } });
    toast(done);
    onReload();
  };
  const upload = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    onError(null);
    if (!file.type.startsWith("image/")) return onError("Only image files can be uploaded (JPEG, PNG, WebP, AVIF or GIF).");
    if (file.size > MAX_PHOTO_BYTES) return onError("That image is larger than 10 MB. Resize it and try again.");
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("alt", variant.name);
      const media = await adminFetch<{ url: string }>("/admin/media", { method: "POST", body: form });
      await save(portableMediaUrl(media.url), `${variant.name}: photo saved`);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not upload the photo.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    onError(null);
    setBusy(true);
    try {
      await save(null, `${variant.name}: photo removed`);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not remove the photo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="a-shade-photo">
      {variant.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- media is served by the API host
        <img src={mediaSrc(variant.image_url)} alt={`${variant.name} photo`} />
      ) : (
        <span className="a-shade-photo__empty" style={{ background: variant.shade_hex ?? undefined }} aria-hidden="true" />
      )}
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" hidden onChange={(e) => void upload(e.target.files?.[0])} aria-label={`${label}: photo file`} />
      <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()} busy={busy} aria-label={`${label}: ${variant.image_url ? "change" : "upload"} photo`}>
        {variant.image_url ? "Change" : "Upload"}
      </Button>
      {variant.image_url && (
        <Button size="sm" variant="ghost" onClick={() => void remove()} disabled={busy} aria-label={`${label}: remove photo`}>
          Remove
        </Button>
      )}
    </span>
  );
}

function Cell({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <td className={className}>{children}</td>;
}

// ------------------------------------------------------------------------------------------ saved variants

function VariantRow({ variant, product, onReload, onStock }: { variant: Variant; product: Product; onReload: () => void; onStock: (next: Variant) => void }) {
  const toast = useToast();
  const initial = {
    name: variant.name,
    hex: variant.shade_hex ?? "",
    sku: variant.sku,
    barcode: variant.barcode ?? "",
    price: variant.price_override !== null && variant.price_override !== undefined ? String(variant.price_override) : "",
  };
  const [draft, setDraft] = useState(initial);
  const [setTo, setSetTo] = useState(String(variant.stock));
  const [shownStock, setShownStock] = useState(variant.stock);
  if (shownStock !== variant.stock) {
    setShownStock(variant.stock);
    setSetTo(String(variant.stock));
  }
  const edit = useAction();
  const stock = useAction();
  const dirty = draft.name !== initial.name || draft.hex !== initial.hex || draft.sku !== initial.sku || draft.barcode !== initial.barcode || draft.price !== initial.price;
  const label = `Variant ${variant.name}`;

  const save = async () => {
    const problem = draftProblem({ key: "", ...draft, stock: "0" }, false);
    if (problem) return edit.setError(problem);
    const body: Record<string, unknown> = {};
    if (draft.name !== initial.name) body.name = draft.name.trim();
    if (draft.hex !== initial.hex) body.shade_hex = draft.hex.trim() || null;
    if (draft.sku !== initial.sku) body.sku = draft.sku.trim();
    if (draft.barcode !== initial.barcode) body.barcode = draft.barcode.trim();
    if (draft.price !== initial.price) body.price = draft.price.trim() ? Number(draft.price) : null;
    const done = await edit.run(() => adminFetch<Variant>(`/admin/variants/${variant.id}`, { method: "PATCH", json: body }));
    if (done) {
      toast(`${done.name} saved`);
      onReload();
    }
  };
  const adjust = async (body: { delta: number } | { stock: number }) => {
    const next = await stock.run(() => adminFetch<Variant>(`/admin/variants/${variant.id}/stock`, { method: "PATCH", json: body }));
    if (next) {
      onStock({ ...variant, stock: next.stock, available: next.available });
      toast(`${variant.name}: ${next.stock} in stock`);
    }
  };
  const setActive = async (active: boolean) => {
    const done = await edit.run(() => adminFetch<Variant>(`/admin/variants/${variant.id}`, { method: "PATCH", json: { active } }));
    if (done) {
      toast(active ? `${variant.name} is back on sale` : `${variant.name} retired and hidden from shoppers`);
      onReload();
    }
  };
  const remove = async () => {
    const done = await edit.run(async () => {
      await adminFetch(`/admin/variants/${variant.id}`, { method: "DELETE" });
      return true;
    });
    if (done) {
      toast(`${variant.name} removed (retired instead if it has been ordered)`);
      onReload();
    }
  };
  const setValue = Number(setTo);
  const canSet = setTo.trim() !== "" && Number.isInteger(setValue) && setValue >= 0 && setValue !== variant.stock;
  const low = stockLabel(variant.stock);

  return (
    <>
      <tr className={variant.active ? "" : "a-row-retired"}>
        <Cell>
          <ShadeInput value={draft.hex} onChange={(hex) => setDraft((d) => ({ ...d, hex }))} label={label} />
        </Cell>
        <Cell>
          <ShadePhoto variant={variant} onReload={onReload} onError={edit.setError} />
        </Cell>
        <Cell>
          <input className="adm-input a-input-sm" value={draft.name} maxLength={80} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} aria-label={`${label}: name`} />
        </Cell>
        <Cell>
          <input className="adm-input a-input-sm adm-mono" value={draft.sku} maxLength={64} onChange={(e) => setDraft((d) => ({ ...d, sku: e.target.value }))} aria-label={`${label}: SKU`} />
        </Cell>
        <Cell>
          <input className="adm-input a-input-sm adm-mono" value={draft.barcode} maxLength={64} onChange={(e) => setDraft((d) => ({ ...d, barcode: e.target.value }))} aria-label={`${label}: barcode`} />
        </Cell>
        <Cell>
          <input
            className="adm-input a-input-sm a-input-num"
            type="number"
            min={0.01}
            step={0.01}
            inputMode="decimal"
            value={draft.price}
            placeholder={money(product.price)}
            onChange={(e) => setDraft((d) => ({ ...d, price: e.target.value }))}
            aria-label={`${label}: price override (blank uses the product price)`}
          />
        </Cell>
        <Cell>
          <span className="a-stock">
            <Button size="sm" variant="ghost" onClick={() => adjust({ delta: -1 })} disabled={stock.busy || variant.stock <= 0} aria-label={`${label}: remove one from stock`}>
              −
            </Button>
            <strong className="adm-num" aria-live="polite">
              {variant.stock}
            </strong>
            <Button size="sm" variant="ghost" onClick={() => adjust({ delta: 1 })} disabled={stock.busy} aria-label={`${label}: add one to stock`}>
              +
            </Button>
            <input
              className="adm-input a-input-sm a-input-num"
              type="number"
              min={0}
              step={1}
              value={setTo}
              onChange={(e) => setSetTo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && canSet) adjust({ stock: setValue });
              }}
              aria-label={`${label}: set stock to`}
            />
            <Button size="sm" onClick={() => adjust({ stock: setValue })} disabled={!canSet} busy={stock.busy}>
              Set
            </Button>
          </span>
        </Cell>
        <Cell>
          {variant.active ? low ? <Badge>{low}</Badge> : <Badge tone="good">On sale</Badge> : <Badge tone="neutral">Retired</Badge>}
        </Cell>
        <Cell className="a-actions">
          {dirty && (
            <>
              <Button size="sm" variant="primary" onClick={save} busy={edit.busy}>
                Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { setDraft(initial); edit.setError(null); }}>
                Undo
              </Button>
            </>
          )}
          {!dirty &&
            (variant.active ? (
              <Button size="sm" variant="ghost" onClick={() => setActive(false)} busy={edit.busy}>
                Retire
              </Button>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setActive(true)} busy={edit.busy}>
                Restore
              </Button>
            ))}
          {!dirty && (
            <ConfirmButton size="sm" confirmLabel="Delete" onConfirm={remove} busy={edit.busy}>
              Delete
            </ConfirmButton>
          )}
        </Cell>
      </tr>
      {(edit.error || stock.error) && (
        <tr className="a-row-error">
          <td colSpan={9}>
            <FormError message={edit.error ?? stock.error} />
          </td>
        </tr>
      )}
    </>
  );
}

function AddVariant({ product, onAdded }: { product: Product; onAdded: () => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<VariantDraft>(() => newDraft());
  const { busy, error, setError, run } = useAction();
  const add = async () => {
    const problem = draftProblem(draft);
    if (problem) return setError(problem);
    const hex = draft.hex.trim().toLowerCase();
    if (hex && product.all_variants.some((v) => (v.shade_hex ?? "").toLowerCase() === hex)) return setError("This product already has a variant with that shade.");
    if (!hex && product.all_variants.some((v) => !v.shade_hex && v.name.trim().toLowerCase() === draft.name.trim().toLowerCase())) return setError(`This product already has a variant named ${draft.name.trim()}.`);
    const done = await run(() => adminFetch<Variant>(`/admin/products/${product.id}/variants`, { method: "POST", json: draftBody(draft) }));
    if (done) {
      toast(`${done.name} added`);
      setDraft(newDraft());
      onAdded();
    }
  };
  return (
    <>
      <tr className="a-row-add">
        <td>
          <ShadeInput value={draft.hex} onChange={(hex) => setDraft((d) => ({ ...d, hex }))} label="New variant" />
        </td>
        <td>
          <span className="adm-muted a-shade-photo__later">After adding</span>
        </td>
        <td>
          <input className="adm-input a-input-sm" placeholder="Name, e.g. Rebel Rose" value={draft.name} maxLength={80} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} aria-label="New variant: name" />
        </td>
        <td>
          <input className="adm-input a-input-sm adm-mono" placeholder="Auto" value={draft.sku} maxLength={64} onChange={(e) => setDraft((d) => ({ ...d, sku: e.target.value }))} aria-label="New variant: SKU (blank to generate)" />
        </td>
        <td>
          <input className="adm-input a-input-sm adm-mono" placeholder="Auto" value={draft.barcode} maxLength={64} onChange={(e) => setDraft((d) => ({ ...d, barcode: e.target.value }))} aria-label="New variant: barcode (blank to generate)" />
        </td>
        <td>
          <input className="adm-input a-input-sm a-input-num" type="number" min={0.01} step={0.01} placeholder={money(product.price)} value={draft.price} onChange={(e) => setDraft((d) => ({ ...d, price: e.target.value }))} aria-label="New variant: price override" />
        </td>
        <td>
          <input className="adm-input a-input-sm a-input-num" type="number" min={0} step={1} value={draft.stock} onChange={(e) => setDraft((d) => ({ ...d, stock: e.target.value }))} aria-label="New variant: opening stock" />
        </td>
        <td />
        <td className="a-actions">
          <Button size="sm" variant="primary" onClick={add} busy={busy}>
            Add variant
          </Button>
        </td>
      </tr>
      {error && (
        <tr className="a-row-error">
          <td colSpan={9}>
            <FormError message={error} />
          </td>
        </tr>
      )}
    </>
  );
}

const HEAD = ["Shade", "Photo", "Name", "SKU", "Barcode", "Price override", "Stock", "Status", "Actions"];

function Head() {
  return (
    <thead>
      <tr>
        {HEAD.map((label) => (
          <th key={label} scope="col" style={label === "Actions" ? { textAlign: "right" } : undefined}>
            {label}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** Variants of a saved product. Every row saves on its own; stock moves through the stock endpoint only. */
export function LiveVariants({ product, onReload, onChange }: { product: Product; onReload: () => void; onChange: (next: Product) => void }) {
  const rows = [...product.all_variants].sort((a, b) => Number(b.active) - Number(a.active) || a.sort - b.sort || a.id - b.id);
  const retired = rows.filter((v) => !v.active).length;
  const onStock = (next: Variant) => {
    const all = product.all_variants.map((v) => (v.id === next.id ? next : v));
    onChange({ ...product, all_variants: all, variants: all.filter((v) => v.active), stock: all.filter((v) => v.active).reduce((sum, v) => sum + Math.max(0, v.stock), 0) });
  };
  return (
    <>
      <p className="adm-muted a-note">
        {product.stock} in stock across {rows.length - retired} live variant{rows.length - retired === 1 ? "" : "s"}.
        {retired ? ` ${retired} retired variant${retired === 1 ? " is" : "s are"} hidden from shoppers but kept for order history.` : ""} Name, shade, SKU and price save per row; stock changes and photos apply immediately. A shade&apos;s photo is the picture shoppers see when they pick that shade.
      </p>
      <div className="adm-table-wrap a-variants">
        <table className="adm-table">
          <caption className="sr-only">Variants and stock</caption>
          <Head />
          <tbody>
            {rows.map((variant) => (
              <VariantRow
                key={`${variant.id}:${variant.name}:${variant.shade_hex}:${variant.sku}:${variant.barcode}:${variant.price}:${variant.active}:${variant.image_url}`}
                variant={variant}
                product={product}
                onReload={onReload}
                onStock={onStock}
              />
            ))}
            <AddVariant product={product} onAdded={onReload} />
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Variants for a product that does not exist yet; they are sent in the create request. */
export function DraftVariants({ drafts, onChange, price }: { drafts: VariantDraft[]; onChange: (next: VariantDraft[]) => void; price: string }) {
  const update = (key: string, patch: Partial<VariantDraft>) => onChange(drafts.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const placeholder = Number(price) > 0 ? money(Number(price)) : "Product price";
  return (
    <>
      <p className="adm-muted a-note">Add one row per shade or colour. For sizes (bangles, rings), leave the colour empty and name each row by its size. A product without either keeps a single row with no colour. Leave SKU blank to generate one.</p>
      <div className="adm-table-wrap a-variants">
        <table className="adm-table">
          <caption className="sr-only">Variants for the new product</caption>
          <thead>
            <tr>
              {["Shade", "Name", "SKU", "Barcode", "Price override", "Opening stock", ""].map((label, index) => (
                <th key={index} scope="col">
                  {label || <span className="sr-only">Actions</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {drafts.map((draft, index) => {
              const label = `Variant ${index + 1}`;
              return (
                <tr key={draft.key}>
                  <td>
                    <ShadeInput value={draft.hex} onChange={(hex) => update(draft.key, { hex })} label={label} />
                  </td>
                  <td>
                    <input className="adm-input a-input-sm" value={draft.name} maxLength={80} onChange={(e) => update(draft.key, { name: e.target.value })} aria-label={`${label}: name`} />
                  </td>
                  <td>
                    <input className="adm-input a-input-sm adm-mono" placeholder="Auto" value={draft.sku} maxLength={64} onChange={(e) => update(draft.key, { sku: e.target.value })} aria-label={`${label}: SKU`} />
                  </td>
                  <td>
                    <input className="adm-input a-input-sm adm-mono" placeholder="Auto" value={draft.barcode} maxLength={64} onChange={(e) => update(draft.key, { barcode: e.target.value })} aria-label={`${label}: barcode (blank to generate)`} />
                  </td>
                  <td>
                    <input className="adm-input a-input-sm a-input-num" type="number" min={0.01} step={0.01} placeholder={placeholder} value={draft.price} onChange={(e) => update(draft.key, { price: e.target.value })} aria-label={`${label}: price override`} />
                  </td>
                  <td>
                    <input className="adm-input a-input-sm a-input-num" type="number" min={0} step={1} value={draft.stock} onChange={(e) => update(draft.key, { stock: e.target.value })} aria-label={`${label}: opening stock`} />
                  </td>
                  <td className="a-actions">
                    <Button size="sm" variant="ghost" onClick={() => onChange(drafts.filter((d) => d.key !== draft.key))} disabled={drafts.length <= 1} aria-label={`Remove ${label}`}>
                      Remove
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="adm-form-actions">
        <Button size="sm" onClick={() => onChange([...drafts, newDraft({ name: `Shade ${String(drafts.length + 1).padStart(2, "0")}` })])}>
          Add variant
        </Button>
      </div>
    </>
  );
}
