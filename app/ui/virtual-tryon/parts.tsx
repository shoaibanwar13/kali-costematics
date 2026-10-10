"use client";

/**
 * The presentational pieces of the try-on studio. None of them touch the render loop: they read the look
 * and call back, and TryOnStudio forwards changes to the session.
 */
import type { ReactNode } from "react";
import type { Translate } from "../../lib/store";
import {
  CATEGORY_GROUP,
  type BlushTexture,
  type BrowTexture,
  type EyelinerStyle,
  type EyeshadowZone,
  type LayerOptions,
  type LookLayer,
  type MakeupCategory,
  type MakeupProduct,
  type MascaraStyle,
} from "../../lib/virtual-tryon/types";

export type Group = "lips" | "face" | "eyes" | "brows";
export const GROUPS: Group[] = ["lips", "face", "eyes", "brows"];

const CATEGORY_LABEL: Record<MakeupCategory, string> = {
  lipstick: "Lipstick",
  lipgloss: "Lip gloss",
  lipliner: "Lip liner",
  foundation: "Foundation",
  concealer: "Concealer",
  blush: "Blush",
  bronzer: "Bronzer",
  contour: "Contour",
  highlighter: "Highlighter",
  eyeshadow: "Eyeshadow",
  eyeliner: "Eyeliner",
  mascara: "Mascara",
  brows: "Brows",
};

export const categoryLabel = (t: Translate, category: MakeupCategory) => t(`vto_cat_${category}`, CATEGORY_LABEL[category]);

/** A catalog product with all of its try-on shades. */
export type StudioProduct = { productId: number; slug: string; name: string; image: string | null; price: number; category: MakeupCategory; shades: MakeupProduct[] };

export function CategoryTabs({ group, onGroup, counts, t }: { group: Group; onGroup: (group: Group) => void; counts: Record<Group, number>; t: Translate }) {
  return (
    <div className="vto-tabs" role="tablist" aria-label={t("vto_categories", "Makeup categories")}>
      {GROUPS.map((key) => (
        <button key={key} role="tab" aria-selected={group === key} className={group === key ? "is-active" : ""} onClick={() => onGroup(key)} disabled={!counts[key]}>
          {t(`vto_group_${key}`, { lips: "Lips", face: "Face", eyes: "Eyes", brows: "Brows" }[key])}
        </button>
      ))}
    </div>
  );
}

export function ShadeSelector({ shades, selectedId, onPick, t }: { shades: MakeupProduct[]; selectedId: string | null; onPick: (shade: MakeupProduct) => void; t: Translate }) {
  return (
    <div className="vto-shades" role="radiogroup" aria-label={t("vto_shades", "Shades")}>
      {shades.map((shade) => (
        <button
          key={shade.id}
          role="radio"
          aria-checked={selectedId === shade.id}
          aria-label={`${shade.shade}${shade.available ? "" : ` (${t("sold_out", "sold out")})`}`}
          title={shade.shade}
          className={["vto-swatch", selectedId === shade.id ? "is-active" : "", shade.available ? "" : "is-sold-out"].filter(Boolean).join(" ")}
          style={{ background: shade.hex }}
          onClick={() => onPick(shade)}
        />
      ))}
    </div>
  );
}

export function ProductCard({
  product,
  appliedId,
  pickedId,
  onPick,
  onTry,
  onAdd,
  adding,
  money,
  t,
}: {
  product: StudioProduct;
  appliedId: string | null;
  pickedId: string | null;
  onPick: (shade: MakeupProduct) => void;
  onTry: () => void;
  onAdd: () => void;
  adding: boolean;
  money: (value: number) => string;
  t: Translate;
}) {
  const current = product.shades.find((shade) => shade.id === (pickedId ?? appliedId)) ?? product.shades[0];
  const applied = appliedId !== null && product.shades.some((shade) => shade.id === appliedId);
  return (
    <article className={applied ? "vto-card is-applied" : "vto-card"}>
      <div className="vto-card__media">{product.image ? <img src={product.image} alt="" loading="lazy" /> : <span style={{ background: current.hex }} />}</div>
      <div className="vto-card__body">
        <p className="vto-card__kind">{categoryLabel(t, product.category)}</p>
        <h3>{product.name}</h3>
        <p className="vto-card__meta">
          <span className="vto-dot" style={{ background: current.hex }} /> {current.shade} · <b>{money(current.price)}</b>
        </p>
        {product.shades.length > 1 && <ShadeSelector shades={product.shades} selectedId={pickedId ?? appliedId ?? current.id} onPick={onPick} t={t} />}
        <div className="vto-card__actions">
          <button className={applied ? "vto-btn vto-btn--line" : "vto-btn"} onClick={onTry}>
            {applied ? t("vto_applied", "On your face") : t("vto_try", "Try on")}
          </button>
          <button className="vto-btn vto-btn--ghost" onClick={onAdd} disabled={adding || !current.available}>
            {!current.available ? t("sold_out", "Sold out") : adding ? t("adding", "Adding…") : t("vto_add", "Add to bag")}
          </button>
        </div>
      </div>
    </article>
  );
}

export function SelectedLook({ layers, activeKey, onSelect, onRemove, onReset, t }: { layers: LookLayer[]; activeKey: string | null; onSelect: (key: string) => void; onRemove: (key: string) => void; onReset: () => void; t: Translate }) {
  if (!layers.length) return <p className="vto-look__empty">{t("vto_look_empty", "Pick a shade to start your look.")}</p>;
  return (
    <div className="vto-look">
      <ul>
        {layers.map((layer) => (
          <li key={layer.key} className={layer.key === activeKey ? "is-active" : ""}>
            <button className="vto-chip" onClick={() => onSelect(layer.key)} aria-pressed={layer.key === activeKey}>
              <span className="vto-dot" style={{ background: layer.product.hex }} />
              {categoryLabel(t, layer.product.category)}
              {layer.product.category === "eyeshadow" && layer.options.zone && layer.options.zone !== "lid" ? ` · ${t(`vto_zone_${layer.options.zone}`, layer.options.zone)}` : ""}
            </button>
            <button className="vto-chip__remove" onClick={() => onRemove(layer.key)} aria-label={t("vto_remove", "Remove {name}", { name: `${layer.product.name} ${layer.product.shade}` })}>
              ×
            </button>
          </li>
        ))}
      </ul>
      <button className="vto-text-btn" onClick={onReset}>
        {t("vto_reset", "Reset look")}
      </button>
    </div>
  );
}

function Choice<T extends string>({ label, value, options, onChange, t, prefix }: { label: string; value: T; options: T[]; onChange: (value: T) => void; t: Translate; prefix: string }) {
  return (
    <div className="vto-choice">
      <span>{label}</span>
      <div role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button key={option} role="radio" aria-checked={value === option} className={value === option ? "is-active" : ""} onClick={() => onChange(option)}>
            {t(`${prefix}${option}`, option.charAt(0).toUpperCase() + option.slice(1))}
          </button>
        ))}
      </div>
    </div>
  );
}

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="vto-slider">
      <span>
        {label} <b>{Math.round(value * 100)}%</b>
      </span>
      <input type="range" min={0} max={100} step={1} value={Math.round(value * 100)} onChange={(event) => onChange(Number(event.target.value) / 100)} />
    </label>
  );
}

/** Intensity for the selected layer, plus the options its category supports. */
export function LayerControls({ layer, onChange, t }: { layer: LookLayer; onChange: (options: Partial<LayerOptions>) => void; t: Translate }) {
  const { category } = layer.product;
  const o = layer.options;
  const intensityLabel = category === "foundation" || category === "concealer" ? t("vto_coverage", "Coverage") : t("vto_intensity", "Intensity");
  const extras: ReactNode[] = [];
  if (category === "eyeliner")
    extras.push(<Choice key="liner" label={t("vto_style", "Style")} value={(o.eyeliner ?? "thin") as EyelinerStyle} options={["thin", "thick", "winged", "cat", "smokey"]} onChange={(eyeliner) => onChange({ eyeliner })} t={t} prefix="vto_liner_" />);
  if (category === "mascara")
    extras.push(<Choice key="mascara" label={t("vto_effect", "Effect")} value={(o.mascara ?? "natural") as MascaraStyle} options={["natural", "volume", "length", "dramatic"]} onChange={(mascara) => onChange({ mascara })} t={t} prefix="vto_mascara_" />);
  if (category === "blush") {
    extras.push(<Choice key="blush" label={t("vto_texture", "Texture")} value={(o.blush ?? "powder") as BlushTexture} options={["powder", "cream", "liquid"]} onChange={(blush) => onChange({ blush })} t={t} prefix="vto_blush_" />);
    extras.push(<Slider key="spread" label={t("vto_spread", "Spread")} value={o.spread ?? 0.5} onChange={(spread) => onChange({ spread })} />);
  }
  if (category === "brows") {
    extras.push(<Choice key="brow" label={t("vto_product", "Product")} value={(o.brow ?? "pencil") as BrowTexture} options={["pencil", "gel", "powder"]} onChange={(brow) => onChange({ brow })} t={t} prefix="vto_brow_" />);
    extras.push(<Slider key="thick" label={t("vto_thickness", "Thickness")} value={o.spread ?? 0.5} onChange={(spread) => onChange({ spread })} />);
    extras.push(<Slider key="def" label={t("vto_definition", "Definition")} value={o.shimmer ?? 0.5} onChange={(shimmer) => onChange({ shimmer })} />);
  }
  if (category === "highlighter") extras.push(<Slider key="shimmer" label={t("vto_shimmer", "Shimmer")} value={o.shimmer ?? 0.6} onChange={(shimmer) => onChange({ shimmer })} />);
  if (category === "eyeshadow")
    extras.push(<Choice key="zone" label={t("vto_zone", "Placement")} value={(o.zone ?? "lid") as EyeshadowZone} options={["lid", "inner", "center", "outer", "crease"]} onChange={(zone) => onChange({ zone })} t={t} prefix="vto_zone_" />);
  return (
    <div className="vto-controls">
      <p className="vto-controls__title">
        <span className="vto-dot" style={{ background: layer.product.hex }} /> {layer.product.name} · {layer.product.shade}
      </p>
      <Slider label={intensityLabel} value={o.intensity} onChange={(intensity) => onChange({ intensity })} />
      {extras}
    </div>
  );
}

export function ShopTheLook({ layers, onAddAll, adding, money, t }: { layers: LookLayer[]; onAddAll: () => void; adding: boolean; money: (value: number) => string; t: Translate }) {
  if (!layers.length) return null;
  // One line per purchasable variant, even if the same shade is used in two eyeshadow zones.
  const unique = [...new Map(layers.map((layer) => [layer.product.id, layer.product])).values()];
  const total = unique.reduce((sum, product) => sum + (product.available ? product.price : 0), 0);
  const soldOut = unique.filter((product) => !product.available).length;
  return (
    <section className="vto-shop" aria-label={t("vto_shop_look", "Shop this look")}>
      <h3>{t("vto_shop_look", "Shop this look")}</h3>
      <ul>
        {unique.map((product) => (
          <li key={product.id} className={product.available ? "" : "is-sold-out"}>
            <span className="vto-dot" style={{ background: product.hex }} />
            <span className="vto-shop__name">
              {product.name}
              <small>
                {categoryLabel(t, product.category)} · {product.shade}
              </small>
            </span>
            <b>{product.available ? money(product.price) : t("sold_out", "Sold out")}</b>
          </li>
        ))}
      </ul>
      <button className="vto-btn vto-btn--block" onClick={onAddAll} disabled={adding || unique.length === soldOut}>
        {adding ? t("adding", "Adding…") : t("vto_add_all", "Add all to bag")} · {money(total)}
      </button>
      {soldOut > 0 && <p className="vto-shop__note">{t("vto_sold_out_skipped", "Sold-out shades are skipped.")}</p>}
    </section>
  );
}

export const groupOf = (category: MakeupCategory): Group => CATEGORY_GROUP[category];
