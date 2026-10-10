/**
 * Store catalog -> MakeupProduct. The only store-specific file in the engine.
 *
 * A product is mapped from its data, never from a hard-coded id:
 *   1. An explicit tag wins: `tryon:<category>` (e.g. `tryon:bronzer`) and `finish:<finish>`, so a merchandiser
 *      can map a new product in admin without a code change.
 *   2. Otherwise keywords in the name and product type ("gloss", "liner", "sculpt"...) within its category.
 * Products that are not makeup (skincare) map to nothing and never show in the try-on.
 */
import { mediaUrl, type Product } from "../api";
import type { Finish, MakeupCategory, MakeupProduct } from "./types";

const CATEGORIES: MakeupCategory[] = ["lipstick", "lipgloss", "lipliner", "foundation", "concealer", "blush", "bronzer", "contour", "highlighter", "eyeshadow", "eyeliner", "mascara", "brows"];
const FINISHES: Finish[] = ["matte", "satin", "cream", "gloss", "metallic", "shimmer", "sheer", "natural", "dewy"];

const has = (text: string, ...words: string[]) => words.some((word) => text.includes(word));

/** The makeup category a store product renders as, or null when it is not try-on-able. */
export function makeupCategory(product: Pick<Product, "category" | "name" | "product_type" | "tags">): MakeupCategory | null {
  const tags = (product.tags ?? []).map((tag) => tag.toLowerCase());
  const tagged = tags.find((tag) => tag.startsWith("tryon:"))?.slice(6);
  if (tagged === "none" || tagged === "off") return null;
  if (tagged && (CATEGORIES as string[]).includes(tagged)) return tagged as MakeupCategory;

  const text = `${product.name} ${product.product_type}`.toLowerCase();
  const group = (product.category ?? "").toLowerCase();
  if (group === "lips" || has(text, "lipstick", "lip colour", "lip color", "lip gloss", "lip oil")) {
    if (has(text, "liner", "pencil")) return "lipliner";
    if (has(text, "gloss", "oil", "balm", "mask", "shine", "treatment")) return "lipgloss";
    return "lipstick";
  }
  if (has(text, "mascara", "lash")) return "mascara";
  if (has(text, "brow")) return "brows";
  if (has(text, "liner", "eyeliner", "kohl", "eye pencil", "waterline")) return "eyeliner";
  if (has(text, "shadow", "eye palette", "palette") && group !== "face") return "eyeshadow";
  if (has(text, "concealer", "corrector")) return "concealer";
  if (has(text, "foundation", "skin tint", "tint", "bb cream", "cc cream", "powder") && !has(text, "highlight", "bronz", "blush")) return "foundation";
  if (has(text, "highlight", "illuminat", "glow stick", "strobe")) return "highlighter";
  if (has(text, "bronz")) return "bronzer";
  if (has(text, "contour", "sculpt")) return "contour";
  if (has(text, "blush", "cheek", "flush")) return "blush";
  if (group === "eyes") return "eyeshadow";
  return null;
}

function finishOf(product: Pick<Product, "finish" | "tags" | "name" | "product_type">, category: MakeupCategory): Finish {
  const tag = (product.tags ?? []).map((t) => t.toLowerCase()).find((t) => t.startsWith("finish:"))?.slice(7);
  if (tag && (FINISHES as string[]).includes(tag)) return tag as Finish;
  const text = `${product.name} ${product.product_type}`.toLowerCase();
  if (has(text, "metallic", "foil", "chrome")) return "metallic";
  const declared = (product.finish ?? "").toLowerCase();
  if ((FINISHES as string[]).includes(declared)) return declared as Finish;
  if (category === "lipgloss") return has(text, "balm", "mask") ? "sheer" : "gloss";
  if (category === "highlighter") return "shimmer";
  return "satin";
}

/** How much colour a formula lays down at full strength: sheer tints far less than a matte lipstick. */
function opacityOf(category: MakeupCategory, finish: Finish): number {
  if (finish === "sheer") return 0.4;
  switch (category) {
    case "lipstick":
      return finish === "matte" ? 0.92 : 0.82;
    case "lipgloss":
      return 0.55;
    case "lipliner":
      return 0.85;
    case "foundation":
      return finish === "dewy" ? 0.55 : 0.7;
    case "concealer":
      return 0.75;
    case "blush":
      return 0.75;
    case "bronzer":
      return 0.6;
    case "contour":
      return 0.55;
    case "highlighter":
      return 0.65;
    case "eyeshadow":
      return 0.75;
    case "eyeliner":
      return 0.95;
    case "mascara":
      return 0.9;
    case "brows":
      return 0.7;
  }
}

/** The shade a shadeless product (black mascara, black liner) renders in. */
const DEFAULT_HEX: Partial<Record<MakeupCategory, string>> = { mascara: "#141013", eyeliner: "#16121a", brows: "#4a362c" };

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.slice(0, 6);
  const value = Number.parseInt(full, 16);
  if (Number.isNaN(value)) return [0, 0, 0];
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function undertoneOf(hex: string): MakeupProduct["undertone"] {
  const [r, g, b] = hexToRgb(hex);
  const warmth = (r - b) / Math.max(1, r);
  const green = (g - (r + b) / 2) / Math.max(1, r);
  if (green > -0.02) return "olive";
  if (warmth > 0.42) return "warm";
  if (warmth < 0.3) return "cool";
  return "neutral";
}

/** Every try-on-able shade of a store product, one MakeupProduct per purchasable variant. */
export function toMakeupProducts(product: Product): MakeupProduct[] {
  const category = makeupCategory(product);
  if (!category) return [];
  const finish = finishOf(product, category);
  const variants = product.variants ?? [];
  const shaded = variants.filter((variant) => variant.shade_hex);
  const base = {
    productId: product.id,
    slug: product.slug,
    name: product.name,
    category,
    finish,
    opacity: opacityOf(category, finish),
    intensity: category === "foundation" || category === "concealer" ? 0.7 : 0.85,
    // The API returns catalog media as a path; resolve it against the API host the site is using.
    image: product.image_url ? mediaUrl(product.image_url) : null,
  };
  if (shaded.length) {
    return shaded.map((variant, index) => {
      const hex = (variant.shade_hex ?? "#000000").toLowerCase();
      return {
        ...base,
        id: `${product.slug}#${hex}`,
        variantId: variant.id,
        shade: product.shade_names?.[product.shades.findIndex((s) => s.toLowerCase() === hex)] ?? variant.name ?? `Shade ${index + 1}`,
        hex,
        rgb: hexToRgb(hex),
        price: variant.price ?? product.price,
        available: variant.available,
        undertone: category === "foundation" || category === "concealer" ? undertoneOf(hex) : undefined,
      };
    });
  }
  // Shadeless makeup (a single black mascara or liner) still tries on in its one colour.
  const hex = DEFAULT_HEX[category];
  if (!hex) return [];
  const unit = variants[0];
  return [
    {
      ...base,
      id: `${product.slug}#default`,
      variantId: unit?.id ?? null,
      shade: unit?.name && unit.name !== "Default" ? unit.name : "Black",
      hex,
      rgb: hexToRgb(hex),
      price: unit?.price ?? product.price,
      available: unit ? unit.available : product.stock > 0,
    },
  ];
}

/** True when a store product can be tried on at all (drives the TRY IT ON button). */
export const isTryOnProduct = (product: Product) => toMakeupProducts(product).length > 0;
