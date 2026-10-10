/**
 * The virtual try-on engine's data model. Nothing in the engine knows about a particular store: it renders
 * whatever MakeupProducts it is given, so the same engine can serve any catalog through a ProductMapper.
 */

/** Every kind of makeup the renderer can draw. Each maps to one mask region and one blend model. */
export type MakeupCategory =
  | "lipstick"
  | "lipgloss"
  | "lipliner"
  | "foundation"
  | "concealer"
  | "blush"
  | "bronzer"
  | "contour"
  | "highlighter"
  | "eyeshadow"
  | "eyeliner"
  | "mascara"
  | "brows";

export type Finish = "matte" | "satin" | "cream" | "gloss" | "metallic" | "shimmer" | "sheer" | "natural" | "dewy";

export type Undertone = "cool" | "neutral" | "warm" | "olive";

/** Style options that change geometry rather than colour. */
export type EyelinerStyle = "thin" | "thick" | "winged" | "cat" | "smokey";
export type MascaraStyle = "natural" | "volume" | "length" | "dramatic";
export type BlushTexture = "powder" | "cream" | "liquid";
export type BrowTexture = "pencil" | "gel" | "powder";
export type EyeshadowZone = "lid" | "inner" | "center" | "outer" | "crease";

/**
 * One try-on-able shade. This is the scalable product schema: rendering is driven entirely by these fields,
 * never by a product's name or id.
 */
export type MakeupProduct = {
  /** Stable key for this shade, e.g. "lip-001" or "velvet-veil-foundation#b9744e". */
  id: string;
  /** Store product id and the exact purchasable variant (shade) id, for add-to-bag. */
  productId: number;
  variantId: number | null;
  slug: string;
  name: string;
  category: MakeupCategory;
  shade: string;
  hex: string;
  rgb: [number, number, number];
  finish: Finish;
  /** How much of the colour the formula lays down at full intensity (0-1). */
  opacity: number;
  /** The default user intensity (0-1) this shade opens at. */
  intensity: number;
  price: number;
  image: string | null;
  available: boolean;
  undertone?: Undertone;
};

/** Per-layer options the shopper can change without changing the product. */
export type LayerOptions = {
  intensity: number;
  eyeliner?: EyelinerStyle;
  mascara?: MascaraStyle;
  blush?: BlushTexture;
  brow?: BrowTexture;
  zone?: EyeshadowZone;
  /** Blush spread and brow thickness, 0-1 (0.5 = the product's natural size). */
  spread?: number;
  /** Highlighter shimmer and brow definition, 0-1. */
  shimmer?: number;
};

/** One applied product in the current look. */
export type LookLayer = { key: string; product: MakeupProduct; options: LayerOptions };

/**
 * Draw order, bottom to top. Complexion first so colour sits on the evened skin; lips last so nothing
 * paints over them. The spec's layer list, with concealer, bronzer, brows and lip liner slotted in.
 */
export const LAYER_ORDER: MakeupCategory[] = [
  "foundation",
  "concealer",
  "contour",
  "bronzer",
  "blush",
  "highlighter",
  "eyeshadow",
  "eyeliner",
  "mascara",
  "brows",
  "lipliner",
  "lipstick",
  "lipgloss",
];

/** Which panel tab a category belongs to. */
export const CATEGORY_GROUP: Record<MakeupCategory, "lips" | "face" | "eyes" | "brows"> = {
  lipstick: "lips",
  lipgloss: "lips",
  lipliner: "lips",
  foundation: "face",
  concealer: "face",
  blush: "face",
  bronzer: "face",
  contour: "face",
  highlighter: "face",
  eyeshadow: "eyes",
  eyeliner: "eyes",
  mascara: "eyes",
  brows: "brows",
};

/**
 * Categories that stack. Every other category holds one product at a time (a second lipstick replaces the
 * first), but eyeshadow is keyed per zone so a look can combine inner, center, outer and crease shades.
 */
export const layerKey = (product: MakeupProduct, options: LayerOptions) =>
  product.category === "eyeshadow" ? `eyeshadow:${options.zone ?? "lid"}` : product.category;

export type FaceState = "searching" | "none" | "one" | "multiple";

/** What the session reports to the UI. Emitted only when something changes, never per frame. */
export type SessionStatus = {
  phase: "idle" | "loading" | "camera" | "photo" | "error";
  face: FaceState;
  /** An i18n key for the positioning hint while the face guide is showing, else null. */
  guide: string | null;
  lowLight: boolean;
  slowDevice: boolean;
  /** An i18n key. */
  error: string | null;
  facing: "user" | "environment";
  canSwitchCamera: boolean;
};

export type DebugStats = { fps: number; detectMs: number; renderMs: number; faces: number; landmarks: number; presence: number };
