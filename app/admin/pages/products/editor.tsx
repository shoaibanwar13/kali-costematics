"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type KeyboardEvent } from "react";
import { AdminApiError, adminFetch, useAction, useAdminQuery } from "../../lib/adminApi";
import { humanize, loadConfig, type AppConfig } from "../../ui/a-util";
import { Badge, Button, Card, ConfirmButton, ErrorBanner, FormError, Grid, Loading, PageHeader, Select, TextArea, TextInput, Toggle, useToast } from "../../ui/kit";
import ProductImages from "./images";
import { brandOptions, useBrands } from "../../lib/brands";
import { categoryOptions, useCategories } from "../../lib/categories";
import { DEFAULT_SHAPES, DEFAULT_TONES, FINISHES, REPLENISH_MAX, REPLENISH_MIN, SKIN_TYPES, slugify, SLUG_RE, ROUTINE_STEPS, WEAR_TYPES, type Product, type ProductSummary, type Spec } from "./types";
import { DraftVariants, draftBody, listProblem, LiveVariants, newDraft, type VariantDraft } from "./variants";

type FormState = {
  name: string; slug: string; subtitle: string; description: string; product_type: string; category: string; brand: string; badge: string;
  is_new: boolean; is_bestseller: boolean; active: boolean; sort: string; price: string; old_price: string;
  finish: string; skin_types: string[]; tags: string[]; what_it_does: string; how_to_use: string; ingredients: string; tone: string; shape: string;
  replenish_days: string;
  /** "" for a beauty product; otherwise what the bag or jewellery is worn as. */
  wear_type: string;
  specs: Spec[];
  /** "" lets the Skin Check work the step out from the product's name. */
  routine_step: string;
  pao_months: string;
  /** Minis and sets: the full size's id ("" for none), the ids inside a set, the credit earned. */
  mini_of: string;
  contains: string[];
  credit: string;
};
type Errors = Partial<Record<keyof FormState, string>>;

function toForm(p: Product | undefined, tones: string[], shapes: string[]): FormState {
  return {
    name: p?.name ?? "", slug: p?.slug ?? "", subtitle: p?.subtitle ?? "", description: p?.description ?? "", product_type: p?.product_type ?? "",
    category: p?.category ?? "Face", brand: p?.brand?.slug ?? "", badge: p?.badge ?? "", is_new: p?.is_new ?? false, is_bestseller: p?.is_bestseller ?? false, active: p?.active ?? true,
    sort: String(p?.sort ?? 0), price: p ? String(p.price) : "", old_price: p?.old_price ? String(p.old_price) : "",
    finish: p?.finish ?? "", skin_types: p?.skin_types ?? [], tags: p?.tags ?? [], what_it_does: p?.what_it_does ?? "", how_to_use: p?.how_to_use ?? "",
    ingredients: (p?.ingredients ?? []).join("\n"), tone: p?.tone ?? tones[0] ?? "porcelain", shape: p?.shape ?? shapes[0] ?? "bottle",
    replenish_days: p?.replenish_days ? String(p.replenish_days) : "",
    wear_type: p?.wear_type ?? "", specs: p?.specs ?? [], routine_step: p?.routine_step ?? "", pao_months: p?.pao_months ? String(p.pao_months) : "",
    mini_of: p?.mini_of ? String(p.mini_of.id) : "", contains: (p?.set_items ?? []).map((item) => String(item.id)), credit: p?.credit ? String(p.credit) : "",
  };
}

const blankToNull = (value: string) => (value.trim() ? value.trim() : null);

/** The API body for the form's scalar fields (shared by POST and the PATCH diff). */
function toBody(f: FormState) {
  return {
    name: f.name.trim(), slug: f.slug.trim(), subtitle: blankToNull(f.subtitle), description: f.description.trim(), product_type: f.product_type.trim(),
    // Blank: the own label on create, no brand on update (null clears it on PATCH).
    category: f.category, brand: f.brand || null, badge: blankToNull(f.badge), is_new: f.is_new, is_bestseller: f.is_bestseller, active: f.active,
    sort: Number.parseInt(f.sort, 10) || 0, price: Number(f.price), old_price: f.old_price.trim() ? Number(f.old_price) : null,
    finish: f.finish || null, skin_types: f.skin_types, tags: f.tags, what_it_does: blankToNull(f.what_it_does), how_to_use: blankToNull(f.how_to_use),
    ingredients: f.ingredients.split("\n").map((line) => line.trim()).filter(Boolean), tone: f.tone, shape: f.shape,
    // Blank switches the reminder off (null clears it on PATCH).
    replenish_days: f.replenish_days.trim() ? Number(f.replenish_days.trim()) : null,
    // Blank is a beauty product (null clears it on PATCH). Empty detail rows are dropped.
    wear_type: f.wear_type || null,
    // A bag or a necklace has no place in a skincare routine.
    routine_step: f.wear_type ? null : f.routine_step || null,
    pao_months: !f.wear_type && f.pao_months.trim() ? Number(f.pao_months.trim()) : null,
    mini_of: f.mini_of ? Number(f.mini_of) : null,
    contains: f.contains.map(Number),
    credit: f.credit.trim() ? Number(f.credit) : 0,
    specs: f.specs.map((row) => ({ label: row.label.trim(), value: row.value.trim() })).filter((row) => row.label && row.value),
  };
}

function validate(f: FormState): Errors {
  const errors: Errors = {};
  if (!f.name.trim()) errors.name = "Name is required.";
  else if (f.name.trim().length > 160) errors.name = "Keep the name under 160 characters.";
  if (!f.slug.trim()) errors.slug = "Slug is required.";
  else if (!SLUG_RE.test(f.slug.trim())) errors.slug = "Use lowercase letters, numbers and single dashes, e.g. velvet-veil-foundation.";
  if (!(Number(f.price) > 0)) errors.price = "Price must be more than zero.";
  if (f.old_price.trim()) {
    if (!(Number(f.old_price) >= 0)) errors.old_price = "Enter a number, or leave blank.";
    else if (Number(f.old_price) <= Number(f.price)) errors.old_price = "The was-price should be higher than the price.";
  }
  if (!/^-?\d+$/.test(f.sort.trim())) errors.sort = "Sort must be a whole number.";
  if (f.tags.length > 12) errors.tags = "At most 12 tags.";
  if (f.subtitle.length > 240) errors.subtitle = "Keep the subtitle under 240 characters.";
  if (f.badge.length > 80) errors.badge = "Keep the badge under 80 characters.";
  if (f.product_type.length > 180) errors.product_type = "Keep the type under 180 characters.";
  if (f.specs.some((row) => Boolean(row.label.trim()) !== Boolean(row.value.trim()))) errors.specs = "Every detail needs both a name and a value (or remove the row).";
  else if (f.specs.some((row) => row.label.trim().length > 60 || row.value.trim().length > 300)) errors.specs = "Keep detail names under 60 characters and values under 300.";
  if (f.pao_months.trim() && !(/^\d+$/.test(f.pao_months.trim()) && Number(f.pao_months) >= 1 && Number(f.pao_months) <= 60)) errors.pao_months = "A whole number of months from 1 to 60, or blank.";
  if (f.credit.trim() && !(Number(f.credit) >= 0)) errors.credit = "Enter an amount, or leave blank for none.";
  else if (Number(f.credit) > 0 && !f.mini_of && f.contains.length === 0) errors.credit = "Credit needs a full size: choose what this is a mini of, or what the set contains.";
  if (!f.tone) errors.tone = "Pick a tone.";
  if (!f.shape) errors.shape = "Pick a shape.";
  const replenish = f.replenish_days.trim();
  if (replenish && (!/^\d+$/.test(replenish) || Number(replenish) < REPLENISH_MIN || Number(replenish) > REPLENISH_MAX)) {
    errors.replenish_days = `A whole number of days from ${REPLENISH_MIN} to ${REPLENISH_MAX}, or blank for no reminder.`;
  }
  return errors;
}

/** Warns before a reload, tab close or in-app link click would drop unsaved edits. */
function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const message = "You have unsaved changes to this product. Leave without saving?";
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download") || anchor.href.startsWith("mailto:")) return;
      const next = new URL(anchor.href, window.location.href);
      if (next.origin === window.location.origin && next.pathname === window.location.pathname) return;
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [dirty]);
}

function TagsInput({ tags, onChange, error }: { tags: string[]; onChange: (next: string[]) => void; error?: string }) {
  const [draft, setDraft] = useState("");
  const commit = (text: string) => {
    const incoming = text.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (!incoming.length) return;
    const next = [...tags];
    for (const tag of incoming) if (!next.includes(tag)) next.push(tag);
    onChange(next);
    setDraft("");
  };
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      commit(draft);
    } else if (event.key === "Backspace" && !draft && tags.length) {
      onChange(tags.slice(0, -1));
    }
  };
  return (
    <div className={`adm-field ${error ? "has-error" : ""}`}>
      <label htmlFor="product-tags">Tags</label>
      <div className="a-chips adm-input">
        {tags.map((tag) => (
          <span key={tag} className="a-chip">
            {tag}
            <button type="button" onClick={() => onChange(tags.filter((t) => t !== tag))} aria-label={`Remove tag ${tag}`}>
              ×
            </button>
          </span>
        ))}
        <input
          id="product-tags"
          value={draft}
          placeholder={tags.length ? "" : "vegan, long-wear"}
          onChange={(e) => (e.target.value.includes(",") ? commit(e.target.value) : setDraft(e.target.value))}
          onKeyDown={keys}
          onBlur={() => commit(draft)}
        />
      </div>
      {error ? <span className="adm-field-error" role="alert">{error}</span> : <span className="adm-field-hint">Press Enter or comma to add. Up to 12; used by search.</span>}
    </div>
  );
}

/** Minis and discovery sets: what this product is a smaller version of, or what is inside it, and the credit it earns. */
function MinisCard({ form, set, productId, error }: { form: FormState; set: <K extends keyof FormState>(key: K, value: FormState[K]) => void; productId: number | null; error?: string }) {
  const list = useAdminQuery("product-editor:all-products", () => adminFetch<ProductSummary[]>("/admin/product-summaries"));
  const others = (list.data ?? []).filter((row) => row.id !== productId && row.category !== "Gift cards" && row.category !== "Membership");
  const toggle = (id: string) => set("contains", form.contains.includes(id) ? form.contains.filter((value) => value !== id) : [...form.contains, id]);
  const inside = others.filter((row) => form.contains.includes(String(row.id)));
  return (
    <Card title="Minis and sets">
      <div className="adm-form">
        <Select
          label="This is a mini of"
          value={form.mini_of}
          onChange={(e) => set("mini_of", e.target.value)}
          options={[{ value: "", label: list.loading && !list.data ? "Loading…" : "Not a mini" }, ...others.map((row) => ({ value: String(row.id), label: row.name }))]}
          hint="The full size. Its page then offers this mini, and this page links to the full size."
        />
        <details className="a-set-picker" open={form.contains.length > 0}>
          <summary>{form.contains.length ? `A set of ${form.contains.length}: ${inside.map((row) => row.name).join(", ")}` : "This is a discovery set (choose what is inside)"}</summary>
          <fieldset className="a-checks a-set-picker__list">
            <legend className="adm-muted">Shown on the page as What&apos;s inside. Up to 12.</legend>
            {others.map((row) => (
              <label key={row.id} className="a-check">
                <input type="checkbox" checked={form.contains.includes(String(row.id))} onChange={() => toggle(String(row.id))} disabled={!form.contains.includes(String(row.id)) && form.contains.length >= 12} />
                <span>{row.name}</span>
              </label>
            ))}
          </fieldset>
        </details>
        <TextInput
          label="Credit toward the full size (USD)"
          type="number"
          inputMode="decimal"
          min={0}
          step={0.01}
          value={form.credit}
          onChange={(e) => set("credit", e.target.value)}
          error={error}
          placeholder="None"
          hint="When this is bought and paid for, the customer is emailed a one-use code worth this much off the full size (for a set: off the full size of anything in it). How long it lasts is under Settings > Advanced > minis."
        />
      </div>
    </Card>
  );
}

const SPEC_SUGGESTIONS = ["Material", "Colour", "Dimensions", "Weight", "Closure", "Strap", "Stone", "Plating", "Size", "Care"];

/** The details table shown on a bag's or a piece of jewellery's page: one name and value per row. */
function SpecsEditor({ specs, onChange, error }: { specs: Spec[]; onChange: (next: Spec[]) => void; error?: string }) {
  const update = (index: number, patch: Partial<Spec>) => onChange(specs.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const unused = SPEC_SUGGESTIONS.filter((label) => !specs.some((row) => row.label.trim().toLowerCase() === label.toLowerCase()));
  return (
    <div className="adm-form">
      <p className="adm-muted a-note">Shown as a table on the product page, e.g. Material: Vegan leather. Leave it empty to show none.</p>
      {specs.map((row, index) => (
        <div className="a-spec-row" key={index}>
          <input className="adm-input" list="spec-labels" placeholder="Name, e.g. Material" value={row.label} maxLength={60} onChange={(e) => update(index, { label: e.target.value })} aria-label={`Detail ${index + 1}: name`} />
          <input className="adm-input" placeholder="Value, e.g. Gold-plated brass" value={row.value} maxLength={300} onChange={(e) => update(index, { value: e.target.value })} aria-label={`Detail ${index + 1}: value`} />
          <Button size="sm" variant="ghost" onClick={() => onChange(specs.filter((_, i) => i !== index))} aria-label={`Remove detail ${index + 1}`}>
            Remove
          </Button>
        </div>
      ))}
      <datalist id="spec-labels">
        {SPEC_SUGGESTIONS.map((label) => (
          <option key={label} value={label} />
        ))}
      </datalist>
      {error && <span className="adm-field-error" role="alert">{error}</span>}
      <div className="adm-form-actions">
        <Button size="sm" onClick={() => onChange([...specs, { label: unused[0] ?? "", value: "" }])} disabled={specs.length >= 20}>
          Add detail
        </Button>
      </div>
    </div>
  );
}

function ProductForm({ product, config, onProduct, onReload }: { product?: Product; config: AppConfig | undefined; onProduct: (next: Product) => void; onReload: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const toneMap = config?.theme?.tones;
  const tones = toneMap && Object.keys(toneMap).length ? Object.keys(toneMap) : DEFAULT_TONES;
  const shapeMap = config?.theme?.shapes;
  const shapes = shapeMap && Object.keys(shapeMap).length ? Object.keys(shapeMap) : DEFAULT_SHAPES;
  const isNew = !product;
  const categories = useCategories();
  const brands = useBrands();

  const [form, setForm] = useState<FormState>(() => toForm(product, tones, shapes));
  const [baseline, setBaseline] = useState<FormState>(form);
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [errors, setErrors] = useState<Errors>({});
  const [drafts, setDrafts] = useState<VariantDraft[]>(() => [newDraft({ name: "Default" })]);
  const [deleteBlocked, setDeleteBlocked] = useState<string | null>(null);
  const saver = useAction();
  const deleter = useAction();

  const first = drafts[0];
  const draftsTouched = isNew && (drafts.length !== 1 || first.name !== "Default" || Boolean(first.hex || first.sku || first.barcode || first.price) || first.stock !== "0");
  const dirty = JSON.stringify(toBody(form)) !== JSON.stringify(toBody(baseline)) || draftsTouched;
  useUnsavedGuard(dirty && !saver.busy);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === "name" && isNew && !slugTouched) next.slug = slugify(String(value));
      return next;
    });
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const save = async () => {
    const found = validate(form);
    setErrors(found);
    const variantProblem = isNew ? (drafts.length ? listProblem(drafts) : "Add at least one variant.") : null;
    if (Object.keys(found).length) return saver.setError("Fix the highlighted fields before saving.");
    if (variantProblem) return saver.setError(variantProblem);
    const body = toBody(form);
    if (isNew) {
      const created = await saver.run(() => adminFetch<Product>("/admin/products", { method: "POST", json: { ...body, variants: drafts.map(draftBody) } }));
      if (created) {
        setBaseline(form);
        toast(`${created.name} created`);
        router.replace(`/admin/products/${created.id}`);
      }
      return;
    }
    const before = toBody(baseline) as Record<string, unknown>;
    const changes = Object.fromEntries(Object.entries(body).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key])));
    const saved = await saver.run(() => adminFetch<Product>(`/admin/products/${product.id}`, { method: "PATCH", json: changes }));
    if (saved) {
      const next = toForm(saved, tones, shapes);
      setForm(next);
      setBaseline(next);
      onProduct(saved);
      toast("Product saved");
    }
  };

  const hide = async () => {
    if (!product) return;
    const saved = await deleter.run(() => adminFetch<Product>(`/admin/products/${product.id}`, { method: "PATCH", json: { active: false } }));
    if (saved) {
      setForm((current) => ({ ...current, active: false }));
      setBaseline((current) => ({ ...current, active: false }));
      onProduct(saved);
      setDeleteBlocked(null);
      toast(`${saved.name} is hidden from the store`);
    }
  };

  const remove = async () => {
    if (!product) return;
    setDeleteBlocked(null);
    try {
      deleter.setError(null);
      await adminFetch(`/admin/products/${product.id}`, { method: "DELETE" });
      setBaseline(form);
      toast(`${product.name} deleted`);
      router.push("/admin/products");
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 409) setDeleteBlocked("This product has been ordered, so it cannot be deleted without breaking order history. Hide it instead to take it off the store.");
      else deleter.setError(error instanceof Error ? error.message : "Could not delete the product.");
    }
  };

  const discard = () => {
    setForm(baseline);
    setErrors({});
    saver.setError(null);
    if (isNew) setDrafts([newDraft({ name: "Default" })]);
  };

  const toneField = toneMap?.[form.tone]?.field;
  const title = isNew ? form.name.trim() || "New product" : product.name;

  return (
    <>
      <PageHeader
        eyebrow={isNew ? "New product" : `Product · ${product.category}`}
        title={title}
        back={{ href: "/admin/products", label: "Products" }}
        actions={
          <>
            {!isNew && <Badge>{product.active ? "Active" : "Hidden"}</Badge>}
            {dirty && <Badge tone="warn">Unsaved changes</Badge>}
            {!isNew && product.active && (
              <a className="adm-btn adm-btn--ghost adm-btn--md" href={`/product/${product.slug}`} target="_blank" rel="noreferrer">
                View in store ↗
              </a>
            )}
            <Button variant="primary" onClick={save} busy={saver.busy} disabled={!dirty && !isNew}>
              {isNew ? "Create product" : "Save changes"}
            </Button>
          </>
        }
      />
      <FormError message={saver.error} />
      <Grid columns={3}>
        <div className="adm-span-2 a-stack">
          <Card title="Basics">
            <div className="adm-form">
              <div className="adm-form-row">
                <TextInput label="Name" required value={form.name} maxLength={160} onChange={(e) => set("name", e.target.value)} error={errors.name} />
                <TextInput
                  label="Slug"
                  required
                  value={form.slug}
                  maxLength={160}
                  onChange={(e) => {
                    setSlugTouched(true);
                    set("slug", e.target.value);
                  }}
                  error={errors.slug}
                  hint={isNew ? (slugTouched ? "The product's web address." : "Filled in from the name.") : "Changing it breaks old links to this product."}
                />
              </div>
              <TextInput label="Subtitle" value={form.subtitle} maxLength={240} onChange={(e) => set("subtitle", e.target.value)} error={errors.subtitle} hint="One line under the name on the product page." />
              <TextArea label="Description" rows={4} value={form.description} onChange={(e) => set("description", e.target.value)} />
              <div className="adm-form-row">
                <TextInput label="Product type" value={form.product_type} maxLength={180} onChange={(e) => set("product_type", e.target.value)} error={errors.product_type} hint="e.g. Satin lipstick" />
                <Select
                  label="Category"
                  value={form.category}
                  onChange={(e) => set("category", e.target.value)}
                  options={categoryOptions(categories.rows, form.category, Boolean(categories.error))}
                  error={categories.error ? "Could not load categories; showing the built-in four." : undefined}
                  hint={<>Add or rename categories under <Link href="/admin/content/categories">Content → Categories</Link>.</>}
                />
                <TextInput label="Badge" value={form.badge} maxLength={80} onChange={(e) => set("badge", e.target.value)} error={errors.badge} hint="Short label on the card, e.g. NEW" />
              </div>
              <div className="adm-form-row">
                <Select
                  label="Brand"
                  value={form.brand}
                  onChange={(e) => set("brand", e.target.value)}
                  options={brandOptions(brands.rows, form.brand, isNew ? "Kali's own label (default)" : "No brand")}
                  error={brands.error ? "Could not load brands." : undefined}
                  hint={<>Kali&apos;s own label, or a brand you stock. Add brands under <Link href="/admin/content/brands">Content → Brands</Link>.</>}
                />
                <Select
                  label="What is it?"
                  value={form.wear_type}
                  onChange={(e) => set("wear_type", e.target.value)}
                  options={[{ value: "", label: "Beauty (makeup, skincare)" }, ...WEAR_TYPES]}
                  hint="Bags and jewellery get a details table and the AI try-on (a photo of the shopper wearing it). Beauty products keep the live makeup try-on."
                />
              </div>
            </div>
          </Card>

          <Card title="Details">
            {form.wear_type ? (
              <SpecsEditor specs={form.specs} onChange={(next) => set("specs", next)} error={errors.specs} />
            ) : (
              <div className="adm-form">
                <TextArea label="What it does" rows={3} value={form.what_it_does} onChange={(e) => set("what_it_does", e.target.value)} />
                <TextArea label="How to use" rows={3} value={form.how_to_use} onChange={(e) => set("how_to_use", e.target.value)} />
                <TextArea label="Ingredients" rows={4} value={form.ingredients} onChange={(e) => set("ingredients", e.target.value)} hint="One ingredient per line." />
              </div>
            )}
          </Card>

          <Card title={form.wear_type ? "Colours or sizes, and stock" : "Variants and stock"}>
            {form.wear_type && (
              <p className="adm-muted a-note">
                One row per colour (pick its colour and, once saved, upload its photo) <b>or</b> one row per size (leave the colour empty and name the row by its size, e.g. 2.4, 2.6, Small).
                A product is sold in colours or in sizes, not both: list each colour as its own product when it also comes in sizes.
              </p>
            )}
            {isNew ? (
              <DraftVariants drafts={drafts} onChange={setDrafts} price={form.price} />
            ) : (
              <LiveVariants product={product} onReload={onReload} onChange={onProduct} />
            )}
          </Card>

          <Card title="Images">
            {isNew ? (
              <p className="adm-muted a-note">Create the product first, then add images here.</p>
            ) : (
              <ProductImages productId={product.id} productName={product.name} />
            )}
          </Card>
        </div>

        <div className="a-stack">
          <Card title="Visibility">
            <div className="adm-form">
              <Toggle label="Active" checked={form.active} onChange={(next) => set("active", next)} hint={form.active ? "Shown in the store and app." : "Hidden from shoppers."} />
              <Toggle label="New" checked={form.is_new} onChange={(next) => set("is_new", next)} hint="Appears in New collections." />
              <Toggle label="Bestseller" checked={form.is_bestseller} onChange={(next) => set("is_bestseller", next)} hint="Appears in Bestsellers." />
              <TextInput label="Sort order" type="number" step={1} value={form.sort} onChange={(e) => set("sort", e.target.value)} error={errors.sort} hint="Lower numbers show first." />
            </div>
          </Card>

          <Card title="Pricing">
            <div className="adm-form">
              <TextInput label="Price (USD)" type="number" inputMode="decimal" min={0.01} step={0.01} required value={form.price} onChange={(e) => set("price", e.target.value)} error={errors.price} />
              <TextInput
                label="Was-price (USD)"
                type="number"
                inputMode="decimal"
                min={0}
                step={0.01}
                value={form.old_price}
                onChange={(e) => set("old_price", e.target.value)}
                error={errors.old_price}
                hint="Shown struck through. Leave blank when not on sale."
              />
            </div>
          </Card>

          <MinisCard form={form} set={set} productId={product?.id ?? null} error={errors.credit} />

          {!form.wear_type && <Card title="Ritual">
            <div className="adm-form">
              <TextInput
                label="Replenish reminder (days)"
                inputMode="numeric"
                value={form.replenish_days}
                maxLength={3}
                onChange={(e) => set("replenish_days", e.target.value)}
                error={errors.replenish_days}
                placeholder="Off"
                hint={`Customers get a My Ritual reminder this many days after buying (${REPLENISH_MIN}–${REPLENISH_MAX}). Blank turns it off.`}
              />
              <TextInput
                label="Use within (months after opening)"
                inputMode="numeric"
                value={form.pao_months}
                maxLength={2}
                onChange={(e) => set("pao_months", e.target.value)}
                error={errors.pao_months}
                placeholder="Not recorded"
                hint="The open-jar symbol on the pack (6M, 12M, 24M). Customers who register a unit get its use-by date from this."
              />
              <Select
                label="Skin Check routine step"
                value={form.routine_step}
                onChange={(e) => set("routine_step", e.target.value)}
                options={[{ value: "", label: "Automatic (from the name, skincare only)" }, ...ROUTINE_STEPS]}
                hint="Where this product sits in the routine the Skin Check builds. Automatic reads it from the name and type for products in the Skin category; set it yourself if the Skin Check places it wrongly, or to include a product from another category."
              />
            </div>
          </Card>}

          <Card title="Search facets">
            <div className="adm-form">
              {!form.wear_type && <Select
                label="Finish"
                value={form.finish}
                onChange={(e) => set("finish", e.target.value)}
                options={[{ value: "", label: "Not set" }, ...FINISHES.map((f) => ({ value: f, label: humanize(f) }))]}
              />}
              {!form.wear_type && <fieldset className="a-checks">
                <legend>Skin types</legend>
                {SKIN_TYPES.map((type) => (
                  <label key={type}>
                    <input
                      type="checkbox"
                      checked={form.skin_types.includes(type)}
                      onChange={(e) => set("skin_types", e.target.checked ? [...form.skin_types, type] : form.skin_types.filter((t) => t !== type))}
                    />
                    {humanize(type)}
                  </label>
                ))}
              </fieldset>}
              <TagsInput tags={form.tags} onChange={(next) => set("tags", next)} error={errors.tags} />
            </div>
          </Card>

          <Card title="Art">
            <div className="adm-form">
              <p className="adm-muted a-note">The drawn product art used when there is no photo.</p>
              <div className="a-tone-row">
                <Select label="Tone" value={form.tone} onChange={(e) => set("tone", e.target.value)} options={tones.map((t) => ({ value: t, label: humanize(t) }))} error={errors.tone} />
                <span className="a-tone-swatch" style={{ background: toneField ?? "transparent" }} aria-hidden="true" />
              </div>
              <Select label="Shape" value={form.shape} onChange={(e) => set("shape", e.target.value)} options={shapes.map((s) => ({ value: s, label: humanize(s) }))} error={errors.shape} />
            </div>
          </Card>

          {!isNew && (
            <Card title="Delete">
              <p className="adm-muted a-note">Deleting removes the product for good. Products that have been ordered cannot be deleted; hide them instead.</p>
              {deleteBlocked ? (
                <div className="a-stack-sm">
                  <p className="a-note a-warn" role="alert">
                    {deleteBlocked}
                  </p>
                  <div className="adm-form-actions">
                    <Button variant="ghost" size="sm" onClick={() => setDeleteBlocked(null)}>
                      Cancel
                    </Button>
                    <Button variant="primary" size="sm" onClick={hide} busy={deleter.busy} disabled={!product.active}>
                      {product.active ? "Hide instead" : "Already hidden"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="adm-form-actions">
                  <ConfirmButton confirmLabel="Delete permanently" onConfirm={remove} busy={deleter.busy}>
                    Delete product
                  </ConfirmButton>
                </div>
              )}
              <FormError message={deleter.error} />
            </Card>
          )}
        </div>
      </Grid>
      {dirty && (
        <div className="a-savebar" role="region" aria-label="Unsaved changes">
          <span>{isNew ? "This product is not created yet." : "You have unsaved changes."}</span>
          <span className="a-savebar-actions">
            <Button variant="ghost" onClick={discard} disabled={saver.busy}>
              Discard
            </Button>
            <Button variant="primary" onClick={save} busy={saver.busy}>
              {isNew ? "Create product" : "Save changes"}
            </Button>
          </span>
        </div>
      )}
    </>
  );
}

/** /admin/products/new and /admin/products/{id}. */
export default function ProductEditor({ id }: { id: number | null }) {
  const config = useAdminQuery("app-config", loadConfig);
  const query = useAdminQuery(id ? `product:${id}` : null, () => adminFetch<Product>(`/admin/products/${id}`));

  if (id === null) {
    // Wait briefly for the config so the tone and shape lists are right; fall back to defaults on error.
    if (!config.data && !config.error) return <Loading label="Preparing the editor" />;
    return <ProductForm key="new" config={config.data} onProduct={() => undefined} onReload={() => undefined} />;
  }
  if (!query.data || (!config.data && !config.error)) {
    return (
      <>
        <PageHeader eyebrow="Product" title="Product" back={{ href: "/admin/products", label: "Products" }} />
        <ErrorBanner error={query.error} onRetry={query.reload} />
        {query.error?.status === 404 && (
          <p className="a-note">
            <Link href="/admin/products">Back to all products</Link>
          </p>
        )}
        {!query.error && <Loading label="Loading the product" />}
      </>
    );
  }
  return <ProductForm key={query.data.id} product={query.data} config={config.data} onProduct={query.setData} onReload={query.reload} />;
}
