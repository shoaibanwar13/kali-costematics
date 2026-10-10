export type Variant = {
  id: number; sku: string; barcode: string | null; name: string; shade_hex: string | null; stock: number; price: number; price_override: number | null; image_url: string | null; available: boolean; active: boolean; sort: number;
};

export type ProductImage = { id: number; url: string; alt: string | null; blurhash: string | null; sort: number };

/** A product's brand: Kali's own label or a brand it stocks (Content > Brands). */
export type BrandRef = { id: number; slug: string; name: string; is_own: boolean; logo_url: string | null };

export type Spec = { label: string; value: string };
export type ProductRef = { id: number; slug: string; name: string; price: number; credit: number; active: boolean };

/** Product.wear_type values (backend catalog.WEAR_TYPES): what a bag or piece of jewellery is worn as. */
export const WEAR_TYPES: { value: string; label: string }[] = [
  { value: "bag", label: "Bag" },
  { value: "necklace", label: "Necklace" },
  { value: "earrings", label: "Earrings" },
  { value: "ring", label: "Ring" },
  { value: "bracelet", label: "Bracelet or bangles" },
  { value: "anklet", label: "Anklet" },
  { value: "headpiece", label: "Headpiece (tikka, hair jewellery)" },
  { value: "jewellery_set", label: "Jewellery set" },
];

/** Product.routine_step values (backend skin.STEPS), in the order they are used. */
export const ROUTINE_STEPS: { value: string; label: string }[] = [
  { value: "cleanse", label: "Cleanse" },
  { value: "exfoliate", label: "Exfoliate (a few times a week)" },
  { value: "prep", label: "Prep (toner, essence)" },
  { value: "treat", label: "Treat (serum)" },
  { value: "eye", label: "Eye care" },
  { value: "moisturise", label: "Moisturise" },
  { value: "protect", label: "Protect (SPF)" },
  { value: "mask", label: "Mask (weekly)" },
];

export type Product = {
  id: number; slug: string; name: string; description: string; product_type: string; price: number; old_price: number | null; badge: string | null;
  tone: string; shape: string; category: string; brand: BrandRef | null; ingredients: string[];
  /** Bags and jewellery: what it is worn as (null for beauty products) and its details table. */
  wear_type: string | null; specs: Spec[];
  /** Skincare: its step in a Skin Check routine; null lets the store read it from the name. */
  routine_step: string | null;
  /** Months the product stays good once opened (the open-jar symbol); null when not recorded. */
  pao_months: number | null;
  /** Minis and sets: credit toward the full size it earns, the full size it is a mini of, its own mini, a set's contents. */
  credit: number; mini_of: ProductRef | null; mini: ProductRef | null; set_items: ProductRef[]; stock: number; is_new: boolean; is_bestseller: boolean; image_url: string | null;
  rating: number; review_count: number; finish: string | null; skin_types: string[]; tags: string[];
  subtitle: string | null; what_it_does: string | null; how_to_use: string | null; images: ProductImage[];
  sort: number; active: boolean; variants: Variant[]; all_variants: Variant[];
  /** Days until a My Ritual replenish reminder after purchase (7-365), or null when off. */
  replenish_days: number | null;
};

export const REPLENISH_MIN = 7;
export const REPLENISH_MAX = 365;

export type ProductSummary = {
  id: number; slug: string; name: string; category: string; brand: BrandRef | null; price: number; old_price: number | null; badge: string | null; active: boolean;
  is_new: boolean; is_bestseller: boolean; sort: number; stock: number; all_variants: Variant[];
};

export const FINISHES = ["matte", "satin", "natural", "dewy", "sheer", "shimmer", "gloss"] as const;
export const SKIN_TYPES = ["dry", "oily", "combination", "normal", "sensitive", "all"] as const;
/** Fallbacks from backend/app/defaults.py, used when /app/config has no theme tones or shapes. */
export const DEFAULT_TONES = ["porcelain", "berry", "ink", "carbon", "chrome", "coral", "milk", "blush"];
export const DEFAULT_SHAPES = ["bottle", "stick", "tube", "jar", "compact", "dropper"];

export const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
export const SKU_RE = /^[A-Za-z0-9][A-Za-z0-9\-_.]*$/;
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 160);
}

/** A hex usable by <input type="color"> (#rrggbb), or a neutral grey. */
export function colorValue(hex: string | null | undefined): string {
  if (!hex || !HEX_RE.test(hex)) return "#cccccc";
  if (hex.length === 4) return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`.toLowerCase();
  return hex.slice(0, 7).toLowerCase();
}

/** Media uploads come back as absolute URLs; store the portable /media/... path the API expects. */
export function portableMediaUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname.startsWith("/media/") ? parsed.pathname : url;
  } catch {
    return url;
  }
}
