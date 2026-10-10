/**
 * Bags and jewellery next to makeup. A product with a `wear_type` is something worn (not a formula), and any
 * product is sold either in colours (variants with a `shade_hex`, exactly like makeup shades) or in sizes
 * (two or more variants without one, e.g. ring sizes "2.4" / "2.6" or "Small" / "Large").
 */
import type { Product, Variant } from "./api";
import type { Translate } from "./store";

type Sellable = Pick<Product, "shades" | "shade_names"> & Pick<Partial<Product>, "variants" | "wear_type">;

/** A bag or a piece of jewellery: no shades, textures, ingredients or Shade Passport. */
export const isWearable = (product: Pick<Partial<Product>, "wear_type">): boolean => Boolean(product.wear_type);

/** The sizes a product is sold in, in display order; empty when it is sold in colours or as a single unit. */
export function sizeVariants(product: Pick<Partial<Product>, "variants">): Variant[] {
  const variants = product.variants ?? [];
  if (variants.some((variant) => variant.shade_hex)) return [];
  return variants.length >= 2 ? variants : [];
}

/** The size the product page opens on: the first one in stock, like shades do. */
export function defaultSize(sizes: Variant[]): Variant | undefined {
  return sizes.find((variant) => variant.available) ?? sizes[0];
}

/** What a bag line's `shade` is: a colour of the product, one of its sizes, or nothing (the default unit). */
export function optionKind(product: Sellable, shade: string | null | undefined): "colour" | "size" | null {
  if (!shade || shade === "Default") return null;
  if (product.shades.includes(shade)) return "colour";
  if (sizeVariants(product).some((variant) => variant.name === shade)) return "size";
  // A size since removed from the catalog still reads as a size on a product that has no colours.
  return product.shades.length === 0 && isWearable(product) ? "size" : "colour";
}

/** The readable name of a line's option: the colour's name, or the size as written. */
export function optionName(product: Sellable, shade: string | null | undefined): string {
  if (!shade || shade === "Default") return "";
  const index = product.shades.indexOf(shade);
  if (index < 0) return shade;
  return product.shade_names?.[index] ?? `${String(index + 1).padStart(2, "0")}`;
}

/**
 * The labelled option under a bag line: "Size: 2.6" for a size, "Colour: Gold" for a bag or jewellery colour and
 * "Shade: Ruby" for makeup. Empty for the default unit.
 */
export function optionLine(product: Sellable, shade: string | null | undefined, t: Translate): string {
  const kind = optionKind(product, shade);
  if (!kind) return "";
  const name = optionName(product, shade);
  if (kind === "size") return t("size_line", { size: name });
  return isWearable(product) ? t("colour_line", { colour: name }) : t("shade_line", { shade: name });
}

/** True when the line's option needs its label to read right (a size, or a colour of something worn). */
export function labelledOption(product: Sellable, shade: string | null | undefined): boolean {
  const kind = optionKind(product, shade);
  return kind === "size" || (kind === "colour" && isWearable(product));
}
