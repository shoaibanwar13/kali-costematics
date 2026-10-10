/**
 * Shade Passport helpers shared by the store, the Passport page, product pages and the advisor.
 *
 * The colour maths mirrors `backend/app/beauty.py` (CIELAB, D65) so quiz swatches shown in the
 * browser are the same representative colours the server matches against.
 */
import type {
  BeautyMatchIn,
  BeautyProfileIn,
  Concern,
  Depth,
  Match,
  MatchQuality,
  Passport,
  PassportFinish,
  PassportSource,
  Product,
  SkinType,
  Undertone,
} from "./api";

export const PASSPORT_KEY = "kali.passport";
const LEGACY_PROFILE_KEY = "kali.shadeProfile";

export const DEPTHS: Depth[] = ["fair", "light", "medium", "tan", "deep", "rich"];
export const UNDERTONES: Undertone[] = ["cool", "neutral", "warm", "olive"];
export const SKIN_TYPES: SkinType[] = ["dry", "oily", "combination", "normal", "sensitive"];
export const FINISHES: PassportFinish[] = ["matte", "satin", "natural", "dewy"];
export const CONCERNS: { value: Concern; label: string }[] = [
  { value: "redness", label: "Redness" },
  { value: "dullness", label: "Dullness" },
  { value: "texture", label: "Texture" },
  { value: "dark_spots", label: "Dark spots" },
  { value: "fine_lines", label: "Fine lines" },
  { value: "breakouts", label: "Breakouts" },
  { value: "dehydration", label: "Dehydration" },
];

export const DEPTH_HINTS: Record<Depth, string> = {
  fair: "Burns easily, rarely tans",
  light: "Burns, then tans lightly",
  medium: "Tans gradually",
  tan: "Tans easily, rarely burns",
  deep: "Deeply pigmented, rarely burns",
  rich: "The deepest skin tones",
};
export const UNDERTONE_HINTS: Record<Undertone, string> = {
  cool: "Pink or rosy. Silver flatters; veins look blue.",
  neutral: "A balance of pink and gold. Silver and gold both work.",
  warm: "Golden or peachy. Gold flatters; veins look green.",
  olive: "A green-grey cast. Often looks ashy in the wrong foundation.",
};
export const FINISH_HINTS: Record<PassportFinish, string> = {
  matte: "Soft-focus, no shine",
  satin: "A gentle, skin-like sheen",
  natural: "Barely there, like skin",
  dewy: "Fresh glow and light reflection",
};

export const cap = (value: string) => (value ? value.charAt(0).toUpperCase() + value.slice(1) : value);

// --- colour maths ------------------------------------------------------------------------------

const DEPTH_LAB: Record<Depth, [number, number, number]> = {
  fair: [80, 8, 15],
  light: [72, 10, 18],
  medium: [63, 12, 20],
  tan: [55, 13, 22],
  deep: [44, 13, 20],
  rich: [33, 11, 16],
};
const UNDERTONE_SHIFT: Record<Undertone, [number, number]> = { cool: [3, -4], neutral: [0, 0], warm: [-1, 4], olive: [-4, 3] };
const WHITE = [95.047, 100, 108.883];

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((c) => Math.round(clamp(c, 0, 255)).toString(16).padStart(2, "0")).join("")}`;
}

export function hexToRgb(hex: string): [number, number, number] {
  let text = hex.replace("#", "");
  if (text.length === 3) text = text.split("").map((c) => c + c).join("");
  const value = Number.parseInt(text.slice(0, 6), 16);
  return Number.isFinite(value) ? [(value >> 16) & 255, (value >> 8) & 255, value & 255] : [0, 0, 0];
}

export function labToHex([L, a, b]: [number, number, number]): string {
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  const x = (inv(fx) * WHITE[0]) / 100;
  const y = (inv(fy) * WHITE[1]) / 100;
  const z = (inv(fz) * WHITE[2]) / 100;
  const gamma = (c: number) => {
    const v = clamp(c);
    return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  };
  return rgbToHex(
    gamma(3.2404542 * x - 1.5371385 * y - 0.4985314 * z),
    gamma(-0.969266 * x + 1.8760108 * y + 0.041556 * z),
    gamma(0.0556434 * x - 0.2040259 * y + 1.0572252 * z),
  );
}

/** The colour the server uses for a quiz or manual Passport. */
export function representativeHex(depth: Depth, undertone: Undertone = "neutral"): string {
  const [L, a, b] = DEPTH_LAB[depth];
  const [da, db] = UNDERTONE_SHIFT[undertone];
  return labToHex([L, a + da, b + db]);
}

// --- the Passport record -----------------------------------------------------------------------

const oneOf = <T extends string>(value: unknown, options: readonly T[]): T | null =>
  typeof value === "string" && (options as readonly string[]).includes(value) ? (value as T) : null;

export function emptyPassport(): Passport {
  return {
    skin_hex: null,
    lab: null,
    depth: null,
    undertone: null,
    skin_type: null,
    concerns: [],
    avoid: [],
    finish: null,
    source: "manual",
    confidence: null,
    updated_at: null,
  };
}

/** Accepts whatever the API or localStorage holds and returns a well-formed Passport (or null). */
export function normalizePassport(raw: unknown): Passport | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const hex = typeof value.skin_hex === "string" && /^#[0-9a-f]{6}$/i.test(value.skin_hex) ? value.skin_hex.toLowerCase() : null;
  return {
    skin_hex: hex,
    lab: Array.isArray(value.lab) && value.lab.length === 3 ? value.lab.map(Number) : null,
    depth: oneOf(value.depth, DEPTHS),
    undertone: oneOf(value.undertone, UNDERTONES),
    skin_type: oneOf(value.skin_type, SKIN_TYPES),
    concerns: Array.isArray(value.concerns) ? value.concerns.filter((c): c is Concern => CONCERNS.some((item) => item.value === c)) : [],
    avoid: Array.isArray(value.avoid) ? value.avoid.filter((k): k is string => typeof k === "string").slice(0, 20) : [],
    finish: oneOf(value.finish, FINISHES),
    source: oneOf<PassportSource>(value.source, ["selfie", "quiz", "manual"]) ?? "manual",
    confidence: typeof value.confidence === "number" ? clamp(value.confidence) : null,
    updated_at: typeof value.updated_at === "string" ? value.updated_at : null,
  };
}

export const hasColour = (passport: Passport | null | undefined): passport is Passport =>
  Boolean(passport && (passport.skin_hex || (passport.depth && passport.undertone)));

/** True when a Passport holds anything worth keeping (a colour or any preference). */
export const hasContent = (passport: Passport | null | undefined): passport is Passport =>
  Boolean(passport && (passport.skin_hex || (passport.depth && passport.undertone) || passport.skin_type || passport.finish || passport.concerns.length || passport.avoid.length));

/** The colour part of a Passport as a match request. A hex wins; depth and undertone override the derived ones. */
export function colourIn(passport: Passport): BeautyMatchIn {
  if (passport.skin_hex) return { skin_hex: passport.skin_hex, depth: passport.depth, undertone: passport.undertone };
  return { depth: passport.depth, undertone: passport.undertone };
}

/** Folds the server-derived colour (hex, lab, depth, undertone) into a Passport. */
export function withColour(passport: Passport, profile: Partial<Passport> | null | undefined): Passport {
  const derived = normalizePassport(profile ?? {});
  if (!derived) return passport;
  return {
    ...passport,
    skin_hex: derived.skin_hex ?? passport.skin_hex,
    lab: derived.lab ?? passport.lab,
    depth: derived.depth ?? passport.depth,
    undertone: derived.undertone ?? passport.undertone,
  };
}

export function toProfileIn(passport: Passport, withColour = true): BeautyProfileIn {
  return {
    ...(withColour && hasColour(passport) ? colourIn(passport) : {}),
    skin_type: passport.skin_type,
    concerns: passport.concerns,
    avoid: passport.avoid,
    finish: passport.finish,
    source: passport.source,
    confidence: passport.confidence,
  };
}

function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Maps the Phase 1 quiz result ("Medium 07", "golden") onto a quiz Passport, once. */
function migrateLegacy(): Passport | null {
  const raw = readRaw(LEGACY_PROFILE_KEY);
  if (!raw) return null;
  try {
    const legacy = JSON.parse(raw) as { shade?: string; undertone?: string; finish?: string };
    const shade = (legacy.shade ?? "").toLowerCase();
    const depth: Depth | null = shade.startsWith("light-medium") ? "medium" : shade.startsWith("light") ? "light" : shade.startsWith("medium") ? "medium" : shade.startsWith("deep") ? "deep" : null;
    const undertone: Undertone | null = legacy.undertone === "cool" ? "cool" : legacy.undertone === "golden" ? "warm" : legacy.undertone === "neutral" ? "neutral" : null;
    if (!depth || !undertone) return null;
    return { ...emptyPassport(), depth, undertone, finish: quizFinish(legacy.finish), source: "quiz" };
  } catch {
    return null;
  } finally {
    try {
      window.localStorage.removeItem(LEGACY_PROFILE_KEY);
    } catch {
      /* ignore */
    }
  }
}

export function readLocalPassport(): Passport | null {
  const raw = readRaw(PASSPORT_KEY);
  if (raw) {
    try {
      const parsed = normalizePassport(JSON.parse(raw));
      if (parsed) return parsed;
    } catch {
      /* corrupted: fall through */
    }
  }
  const migrated = migrateLegacy();
  if (migrated) writeLocalPassport(migrated);
  return migrated;
}

export function writeLocalPassport(passport: Passport | null) {
  try {
    if (passport) window.localStorage.setItem(PASSPORT_KEY, JSON.stringify(passport));
    else window.localStorage.removeItem(PASSPORT_KEY);
  } catch {
    /* private mode: the Passport lasts for this visit only */
  }
}

// --- the Phase 1 quiz ------------------------------------------------------------------------------

/** The shade finder's answers as a quiz Passport colour. */
export function quizColour(answers: Record<string, string>): { depth: Depth; undertone: Undertone } | null {
  const depth = ({ "burn-easily": "light", "burn-then-tan": "medium", "tan-gradually": "tan", "tan-deeply": "deep" } as Record<string, Depth>)[answers.sun_reaction];
  const undertone = ({ silver: "cool", gold: "warm", both: "neutral", unsure: "neutral" } as Record<string, Undertone>)[answers.jewelry];
  return depth && undertone ? { depth, undertone } : null;
}

export function quizFinish(value: string | undefined): PassportFinish | null {
  return ({ "natural-satin": "satin", "fresh-glow": "dewy", "soft-matte": "matte", "barely-there": "natural" } as Record<string, PassportFinish>)[value ?? ""] ?? null;
}

// --- matches ---------------------------------------------------------------------------------------

export function qualityLabel(quality: MatchQuality): string {
  return quality === "outside range" ? "Outside range" : cap(quality);
}

/** "Your match · Exact" for complexion, plain "Your match" for colour products. */
export function matchLabel(match: Match): string {
  return match.kind === "complexion" || match.kind === "contour" ? `Your match · ${qualityLabel(match.quality)}` : "Your match";
}

export function productTags(product: Pick<Product, "tags">): string[] {
  return product.tags ?? [];
}

/** Which try-on overlay suits a product: lips, blush, or none. */
export function tryOnKind(product: Pick<Product, "category" | "tags" | "shades">): "lips" | "blush" | null {
  if (!product.shades.length) return null;
  const tags = product.tags ?? [];
  if (product.category === "Lips") return "lips";
  if (product.category === "Face" && !tags.includes("complexion") && !tags.includes("contour")) return "blush";
  return null;
}
