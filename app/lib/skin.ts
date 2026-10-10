/**
 * Skin Check: the on-device measurement.
 *
 * `analyseSkin` reads six visible signs from one photo of a face and scores each 0-100. It runs entirely in the
 * browser on pixels the caller already holds; nothing here uploads anything, and only the six numbers (plus how
 * far the photo could be trusted) leave this file. The scores are cosmetic estimates, not a diagnosis: they
 * depend on light, camera and make-up, and the page says so.
 *
 * How it works
 *  1. The face is resampled so that it is always `FACE_WIDTH` pixels wide (landmark 234 to 454), which makes every
 *     filter size below a fixed fraction of the face whatever the photo's resolution.
 *  2. Pixels become CIELAB. Every difference is then divided by a tone scale `s = (L_skin + 16) / 81`: in Lab the
 *     same relative change in reflected light is a smaller step on deep or under-exposed skin than on fair or
 *     bright skin, and this puts the two back on one scale. All signs are relative to the face's own medians, so
 *     neither skin tone nor white balance decides a score.
 *  3. Regions (forehead, both cheeks, nose, chin, both under-eye areas) are polygons between face landmarks that
 *     stay clear of brows, eyes, lips and the smile fold. Shadow, hair, blown-out and off-colour pixels are dropped.
 *  4. Blurs are "normalised": they average only over usable skin, so hair or background next to a region never
 *     leaks into it.
 *  5. A quality gate (exposure, left/right light, sharpness, face size, head turn, how much skin is usable) gives
 *     the confidence and a note; a photo that fails it gets an error asking for a retake instead of a reading.
 *
 * Known limits (see the validation notes in the feature report): camera noise in dim light reads as texture, hard
 * overhead light reads as dark circles, facial hair reads as texture and spots on the chin, and make-up hides
 * everything. The calibration below was set on synthetic changes to test portraits, not on graded clinical photos.
 */
import type { Landmarks } from "./face";

export const SKIN_SIGNS = ["redness", "shine", "texture", "dark_spots", "breakouts", "dark_circles"] as const;
export type SkinSign = (typeof SKIN_SIGNS)[number];
export type SkinScores = Record<SkinSign, number>;
export type SkinLevel = "low" | "moderate" | "high";
/** `note` is a dictionary key (app/lib/i18n) saying how reliable the reading is. */
export type SkinReading = { scores: SkinScores; confidence: number; note: string };
/** `error` is a dictionary key asking for another photo. */
export type SkinAnalysis = SkinReading | { error: string };

/** Same bands as the API (backend/app/skin.py `level`). */
export const skinLevel = (score: number): SkinLevel => (score < 35 ? "low" : score < 60 ? "moderate" : "high");

// ---------------------------------------------------------------------------------------------------------
// Calibration: every tunable number lives here
// ---------------------------------------------------------------------------------------------------------

/** The face is measured at this width in pixels (cheek to cheek), about 0.27 mm per pixel. */
const FACE_WIDTH = 512;

/**
 * Raw value of each sign at score 0, 35, 60 and 100 (linear in between). 35 and 60 are where the API's "low",
 * "moderate" and "high" bands meet. Units, after the tone scale:
 *  - redness: mean rise of a* above the face's own baseline across the skin, counting only what exceeds
 *    `TUNING.rednessSlack` (so it grows with both how red and how widely);
 *  - shine: percent of forehead and nose that is specular;
 *  - texture: robust spread (1.4826 x median absolute value) of mid-frequency lightness on the cheeks;
 *  - dark_spots, breakouts: percent of the skin covered by small dark / small red blobs;
 *  - dark_circles: lightness drop from the upper cheek to the under-eye area.
 */
export const CALIBRATION: Record<SkinSign, readonly [number, number, number, number]> = {
  redness: [0.25, 0.9, 1.7, 4.2],
  shine: [0.6, 6, 14, 36],
  texture: [0.5, 1.0, 1.45, 2.6],
  dark_spots: [0.04, 0.32, 0.8, 2.6],
  breakouts: [0.03, 0.3, 0.75, 2.6],
  dark_circles: [2.5, 7.5, 11.5, 21],
};

/** Filter sizes are in pixels at `FACE_WIDTH`; lightness and a* thresholds are in tone-scaled Lab units. */
const TUNING = {
  /** Gaussian widths: fine detail kept, the mid band, and the local background a spot is compared with. */
  sigmaFine: 2,
  sigmaMid: 5,
  sigmaWide: 8,
  /** The face's redness baseline is this percentile of smoothed a* (below the median, so wide redness still shows). */
  rednessBaseline: 0.4,
  /** a* this far above the baseline is ordinary variation between forehead, cheeks and nose. */
  rednessSlack: 2,
  /** A specular pixel is this much lighter than the skin median and keeps at most this share of its saturation. */
  shineLift: 7,
  shineSaturation: 0.8,
  /**
   * A dark spot is at least this much darker than its surroundings, a breakout this much redder; and each at least
   * `spotNoise` x the grain of the region it sits in, so that rough skin or a noisy photo is not read as spots.
   */
  spotDrop: 2.4,
  breakoutRise: 2.0,
  spotNoise: 3,
  /** A blob counts in full once it is this far past its threshold (as a share of it); fainter ones count in part. */
  spotFull: 0.5,
  /** A breakout is at least this red for how dark it is; a blob that is mostly darker is pigment (a dark spot). */
  redOverDark: 0.6,
  /** Texture is read at least this many pixels away from any spot. */
  spotHalo: 5,
  /** Blob size in pixels (about 0.6 mm to 5 mm across), and how round it must be (creases and folds are not spots). */
  blobMin: 5,
  blobMax: 320,
  blobAspect: 2.6,
  blobFill: 0.38,
  /** Skin pixels: no darker than this below the skin median (hair, brows, nostrils, deep shadow), colour within range. */
  shadowDrop: 22,
  colourRange: 24,
  /** Blown out: the green channel (most of the lightness) at its ceiling, or L this high. */
  blownGreen: 250,
  blownLight: 97,
  channelCeiling: 252,
  /** Colour is not read where more than this share of the nearby pixels have a channel at its ceiling. */
  ceilingNear: 0.2,
};

/** The quality gate. "note" values lower the confidence; "refuse" values return an error instead of a reading. */
const QUALITY = {
  /** Face width in the photo, in pixels. */
  faceRefuse: 220,
  faceNote: 380,
  /** Exposure index: the higher of the skin's median L and 0.6 x the brightest part of the face (eye whites, teeth). */
  darkRefuse: 32,
  darkNote: 42,
  /** Share of skin pixels that are blown out. */
  clipNote: 0.04,
  clipRefuse: 0.14,
  /**
   * Share of skin pixels with any one channel at its ceiling. Bright skin often clips its red channel long before
   * it is blown out; the photo is still readable, but colour (redness, shine) is less sure the more of it there is.
   */
  saturatedNote: 0.15,
  saturatedRefuse: 0.75,
  /** Lightness difference between the two cheeks. */
  unevenNote: 5,
  unevenRefuse: 12,
  /** Edge steepness around the eyes and brows (1 / pixels at `FACE_WIDTH`): below this the photo is soft or blurred. */
  blurRefuse: 0.15,
  blurNote: 0.22,
  /** Head turn: how unequal the nose tip's distances to the two sides of the face are (0 = facing the camera). */
  turnNote: 0.12,
  turnRefuse: 0.3,
  /** Share of the cheek and nose regions that is usable skin. */
  coverRefuse: 0.4,
  coverNote: 0.75,
  /** A factor sitting exactly on its "refuse" value scores this; the reading is refused below `floor` overall. */
  worst: 0.4,
  floor: 0.3,
};

// ---------------------------------------------------------------------------------------------------------
// Regions (MediaPipe face mesh indices). "A" is the left of the image, "B" the right.
// ---------------------------------------------------------------------------------------------------------

/** A landmark, or a point part of the way from one landmark to another. */
type Vertex = number | readonly [from: number, to: number, t: number];

const REGION = { forehead: 1, cheekA: 2, cheekB: 4, nose: 8, chin: 16, underA: 32, underB: 64, support: 128 } as const;
const MEASURED = REGION.forehead | REGION.cheekA | REGION.cheekB | REGION.nose | REGION.chin;

const POLYGONS: Record<Exclude<keyof typeof REGION, "support">, readonly Vertex[]> = {
  // From the mesh's top row down to a third of the way above the brows: clear of both the hairline and the brows.
  forehead: [103, 67, 109, 10, 338, 297, 332, [334, 333, 0.35], [296, 299, 0.35], [336, 337, 0.35], [9, 151, 0.35], [107, 108, 0.35], [66, 69, 0.35], [105, 104, 0.35]],
  // Below the under-eye area and outside the smile fold.
  cheekA: [116, 117, 118, 119, 100, 36, 206, 207, 187, 123],
  cheekB: [345, 346, 347, 348, 329, 266, 426, 427, 411, 352],
  // Bridge and tip, without the creases beside the nostrils.
  nose: [6, 351, 399, 420, 360, 344, 274, 1, 44, 115, 131, 198, 174, 122],
  chin: [194, 83, 18, 313, 418, 262, 369, 396, 175, 171, 140, 32],
  // The tear trough: from a few millimetres under the lashes down to the top of the cheek.
  underA: [31, 228, 229, 230, 231, 232, 233, 128, 121, 120, 119, 118, 117, 111],
  underB: [261, 448, 449, 450, 451, 452, 453, 357, 350, 349, 348, 347, 346, 340],
};
const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const EYE_A = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const EYE_B = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466];
const BROW_A = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
const BROW_B = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
const LIPS = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
/** Cut out of the skin that blurs may average over, each grown a little about its centre. */
const FEATURES: readonly (readonly [readonly number[], number])[] = [[EYE_A, 1.5], [EYE_B, 1.5], [BROW_A, 1.3], [BROW_B, 1.3], [LIPS, 1.2]];

// ---------------------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------------------

type Point = { x: number; y: number };

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
/** 0 at `bad`, 1 at `good`, linear between (works whichever of the two is larger). */
const ramp = (value: number, bad: number, good: number) => clamp01((value - bad) / (good - bad));

/** The value at fraction `q` of a list (0.5 is the median). Sorts the list in place. */
function quantile(values: Float32Array, q: number): number {
  if (!values.length) return 0;
  values.sort();
  const position = clamp01(q) * (values.length - 1);
  const low = Math.floor(position);
  const high = Math.min(values.length - 1, low + 1);
  return values[low] + (values[high] - values[low]) * (position - low);
}

/** The values of `source` wherever `keep` says so (at most ~60 000 of them, evenly thinned: enough for a median). */
function collect(source: Float32Array, keep: (index: number) => boolean): Float32Array {
  let count = 0;
  for (let i = 0; i < source.length; i += 1) if (keep(i)) count += 1;
  const step = Math.max(1, Math.floor(count / 60000));
  const out = new Float32Array(Math.ceil(count / step));
  let seen = 0;
  let written = 0;
  for (let i = 0; i < source.length; i += 1) {
    if (!keep(i)) continue;
    if (seen % step === 0) out[written++] = source[i];
    seen += 1;
  }
  return written === out.length ? out : out.subarray(0, written);
}

function toScore(raw: number, anchors: readonly [number, number, number, number]): number {
  const marks = [0, 35, 60, 100];
  if (!(raw > anchors[0])) return 0;
  for (let i = 1; i < anchors.length; i += 1) {
    if (raw <= anchors[i]) return Math.round(marks[i - 1] + ((raw - anchors[i - 1]) / (anchors[i] - anchors[i - 1])) * (marks[i] - marks[i - 1]));
  }
  return 100;
}

// --- resampling -------------------------------------------------------------------------------------------

type Taps = { index: Int32Array; weight: Float32Array; per: number };

/**
 * For each of `count` output pixels, the input pixels it reads and their weights. Shrinking averages the whole
 * area an output pixel covers (so fine detail is not aliased into false texture); enlarging interpolates.
 */
function resampleTaps(start: number, scale: number, count: number, limit: number): Taps {
  const per = scale >= 1 ? 2 : Math.ceil(1 / scale) + 1;
  const index = new Int32Array(count * per);
  const weight = new Float32Array(count * per);
  const pin = (value: number) => Math.min(limit - 1, Math.max(0, value));
  for (let i = 0; i < count; i += 1) {
    if (scale >= 1) {
      const centre = start + (i + 0.5) / scale - 0.5;
      const base = Math.floor(centre);
      const t = centre - base;
      index[i * 2] = pin(base);
      index[i * 2 + 1] = pin(base + 1);
      weight[i * 2] = 1 - t;
      weight[i * 2 + 1] = t;
    } else {
      const from = start + i / scale;
      const to = start + (i + 1) / scale;
      let k = 0;
      for (let source = Math.floor(from); source < to && k < per; source += 1, k += 1) {
        index[i * per + k] = pin(source);
        weight[i * per + k] = (Math.min(to, source + 1) - Math.max(from, source)) * scale;
      }
    }
  }
  return { index, weight, per };
}

/** The part of the photo starting at (x0, y0), scaled by `scale`, as three float planes of `width` x `height`. */
function resample(image: ImageData, x0: number, y0: number, scale: number, width: number, height: number): [Float32Array, Float32Array, Float32Array] {
  const { data, width: sw, height: sh } = image;
  const xs = resampleTaps(x0, scale, width, sw);
  const ys = resampleTaps(y0, scale, height, sh);
  // Only the photo rows the face touches are read.
  let rowMin = sh;
  let rowMax = 0;
  for (let i = 0; i < ys.index.length; i += 1) {
    if (ys.weight[i] === 0) continue;
    rowMin = Math.min(rowMin, ys.index[i]);
    rowMax = Math.max(rowMax, ys.index[i]);
  }
  const rows = Math.max(0, rowMax - rowMin + 1);
  const across = [new Float32Array(rows * width), new Float32Array(rows * width), new Float32Array(rows * width)];
  for (let row = 0; row < rows; row += 1) {
    const base = (row + rowMin) * sw * 4;
    for (let x = 0; x < width; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let k = 0; k < xs.per; k += 1) {
        const w = xs.weight[x * xs.per + k];
        if (w === 0) continue;
        const offset = base + xs.index[x * xs.per + k] * 4;
        r += data[offset] * w;
        g += data[offset + 1] * w;
        b += data[offset + 2] * w;
      }
      across[0][row * width + x] = r;
      across[1][row * width + x] = g;
      across[2][row * width + x] = b;
    }
  }
  const out: [Float32Array, Float32Array, Float32Array] = [new Float32Array(width * height), new Float32Array(width * height), new Float32Array(width * height)];
  for (let y = 0; y < height; y += 1) {
    for (let k = 0; k < ys.per; k += 1) {
      const w = ys.weight[y * ys.per + k];
      if (w === 0) continue;
      const from = (ys.index[y * ys.per + k] - rowMin) * width;
      const to = y * width;
      for (let c = 0; c < 3; c += 1) {
        const source = across[c];
        const target = out[c];
        for (let x = 0; x < width; x += 1) target[to + x] += source[from + x] * w;
      }
    }
  }
  return out;
}

// --- colour -----------------------------------------------------------------------------------------------

const LINEAR = new Float32Array(4096);
for (let i = 0; i < LINEAR.length; i += 1) {
  const v = i / (LINEAR.length - 1);
  LINEAR[i] = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}
const linear = (value: number) => LINEAR[Math.min(4095, Math.max(0, Math.round(value * (4095 / 255))))];
const labF = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (t * (24389 / 27) + 16) / 116);

// --- polygons ---------------------------------------------------------------------------------------------

/** Sets `bit` on every pixel inside the polygon (even-odd scanline fill). `clear` removes the bit instead. */
function fillPolygon(mask: Uint8Array, width: number, height: number, points: Point[], bit: number, clear = false) {
  let top = Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  const crossings: number[] = [];
  for (let y = Math.max(0, Math.ceil(top)); y <= Math.min(height - 1, Math.floor(bottom)); y += 1) {
    crossings.length = 0;
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      if (a.y <= y === b.y <= y) continue;
      crossings.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    crossings.sort((p, q) => p - q);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const from = Math.max(0, Math.ceil(crossings[i]));
      const to = Math.min(width - 1, Math.floor(crossings[i + 1]));
      for (let x = from; x <= to; x += 1) {
        if (clear) mask[y * width + x] &= ~bit;
        else mask[y * width + x] |= bit;
      }
    }
  }
}

function scaled(points: Point[], factor: number): Point[] {
  const cx = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const cy = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  return points.map((point) => ({ x: cx + (point.x - cx) * factor, y: cy + (point.y - cy) * factor }));
}

// --- blurs ------------------------------------------------------------------------------------------------

/** Three box widths whose repeated blur is a close match for a Gaussian of this sigma. */
function boxRadii(sigma: number): number[] {
  const ideal = Math.sqrt(4 * sigma * sigma + 1);
  let lower = Math.floor(ideal);
  if (lower % 2 === 0) lower -= 1;
  const upper = lower + 2;
  const switchAt = Math.round((12 * sigma * sigma - 3 * lower * lower - 12 * lower - 9) / (-4 * lower - 4));
  return [0, 1, 2].map((i) => ((i < switchAt ? lower : upper) - 1) / 2);
}

function boxBlur(source: Float32Array, target: Float32Array, width: number, height: number, radius: number, horizontal: boolean) {
  const span = radius * 2 + 1;
  const lines = horizontal ? height : width;
  const length = horizontal ? width : height;
  const stride = horizontal ? 1 : width;
  for (let line = 0; line < lines; line += 1) {
    const start = horizontal ? line * width : line;
    let sum = 0;
    for (let k = -radius; k <= radius; k += 1) sum += source[start + Math.min(length - 1, Math.max(0, k)) * stride];
    for (let i = 0; i < length; i += 1) {
      target[start + i * stride] = sum / span;
      const leaving = Math.max(0, i - radius);
      const entering = Math.min(length - 1, i + radius + 1);
      sum += source[start + entering * stride] - source[start + leaving * stride];
    }
  }
}

function gaussian(source: Float32Array, width: number, height: number, sigma: number): Float32Array {
  const out = Float32Array.from(source);
  const spare = new Float32Array(source.length);
  for (const radius of boxRadii(sigma)) {
    boxBlur(out, spare, width, height, radius, true);
    boxBlur(spare, out, width, height, radius, false);
  }
  return out;
}

/**
 * A Gaussian blur that averages only over usable skin (`weight` is 1 there, 0 elsewhere). Where too little skin
 * is in reach the result is NaN, which every later step treats as "no reading here".
 */
function skinBlur(values: Float32Array, weight: Float32Array, blurredWeight: Float32Array, width: number, height: number, sigma: number): Float32Array {
  const weighted = new Float32Array(values.length);
  for (let i = 0; i < values.length; i += 1) weighted[i] = weight[i] ? values[i] : 0;
  const out = gaussian(weighted, width, height, sigma);
  for (let i = 0; i < out.length; i += 1) out[i] = blurredWeight[i] > 0.25 ? out[i] / blurredWeight[i] : Number.NaN;
  return out;
}

// --- blobs ------------------------------------------------------------------------------------------------

/**
 * Groups touching candidate pixels and keeps the groups that look like a spot: small and roundish. `weigh` gives
 * each group a weight from 0 (not a spot) to 1; the returned `area` is the weighted pixel count, so a blob that
 * only just passes its threshold adds little and the total does not jump when one flickers in or out.
 */
function blobs(candidate: Uint8Array, width: number, height: number, weigh: (indices: Int32Array, count: number) => number): { kept: Uint8Array; area: number; count: number } {
  const kept = new Uint8Array(candidate.length);
  const seen = new Uint8Array(candidate.length);
  const stack = new Int32Array(candidate.length);
  let area = 0;
  let count = 0;
  for (let start = 0; start < candidate.length; start += 1) {
    if (!candidate[start] || seen[start]) continue;
    let size = 0;
    let head = 0;
    stack[size++] = start;
    seen[start] = 1;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    const visit = (index: number) => {
      if (!candidate[index] || seen[index]) return;
      seen[index] = 1;
      stack[size++] = index;
    };
    while (head < size) {
      const index = stack[head++];
      const x = index % width;
      const y = (index - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x > 0) visit(index - 1);
      if (x < width - 1) visit(index + 1);
      if (y > 0) visit(index - width);
      if (y < height - 1) visit(index + width);
    }
    const boxW = maxX - minX + 1;
    const boxH = maxY - minY + 1;
    if (size < TUNING.blobMin || size > TUNING.blobMax) continue;
    if (Math.max(boxW, boxH) / Math.min(boxW, boxH) > TUNING.blobAspect || size / (boxW * boxH) < TUNING.blobFill) continue;
    const weight = clamp01(weigh(stack, size));
    if (weight <= 0) continue;
    for (let i = 0; i < size; i += 1) kept[stack[i]] = 1;
    area += size * weight;
    count += 1;
  }
  return { kept, area, count };
}

// ---------------------------------------------------------------------------------------------------------
// The measurement
// ---------------------------------------------------------------------------------------------------------

export type SkinQuality = {
  /** Face width in the photo, in pixels. */
  faceWidth: number;
  /** Median skin lightness, and the exposure index the gate uses. */
  lightness: number;
  exposure: number;
  clipped: number;
  saturated: number;
  /** Lightness difference between the two cheeks (tone-scaled). */
  uneven: number;
  sharpness: number;
  turn: number;
  coverage: number;
};
/** Everything the measurement knows; `analyseSkin` is the public shape. `raw` values are in `CALIBRATION` units. */
export type SkinMeasurement = {
  error: string | null;
  scores: SkinScores | null;
  confidence: number;
  note: string;
  raw: Partial<Record<SkinSign, number>>;
  quality: Partial<SkinQuality>;
  /** With `debug`: the resampled face (RGBA) and its region bits, for drawing the regions over it. */
  debug?: { width: number; height: number; rgba: Uint8ClampedArray; regions: Uint8Array; spots: Uint8Array; breakouts: Uint8Array; shine: Uint8Array };
};

const refused = (error: string, quality: Partial<SkinQuality> = {}): SkinMeasurement => ({ error, scores: null, confidence: 0, note: error, raw: {}, quality });

export function measureSkin(image: ImageData, landmarks: Landmarks | null | undefined, options: { debug?: boolean } = {}): SkinMeasurement {
  if (!landmarks || landmarks.length < 468) return refused("selfie_no_face");
  const source = (index: number): Point => ({ x: landmarks[index].x * image.width, y: landmarks[index].y * image.height });
  const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);

  // --- geometry: size, framing and head turn --------------------------------------------------------------
  const sideA = source(234);
  const sideB = source(454);
  const faceWidth = distance(sideA, sideB);
  const quality: Partial<SkinQuality> = { faceWidth: Math.round(faceWidth) };
  if (!(faceWidth >= QUALITY.faceRefuse)) return refused("skc_err_small", quality);
  const oval = FACE_OVAL.map(source);
  const slack = faceWidth * 0.04;
  if (oval.some((point) => point.x < -slack || point.y < -slack || point.x > image.width + slack || point.y > image.height + slack)) return refused("skc_err_frame", quality);
  const tip = source(1);
  const toA = distance(tip, sideA);
  const toB = distance(tip, sideB);
  const turn = Math.abs(toA - toB) / (toA + toB);
  quality.turn = Math.round(turn * 1000) / 1000;
  if (turn > QUALITY.turnRefuse) return refused("skc_err_turned", quality);

  // --- the face at a fixed size ---------------------------------------------------------------------------
  const scale = FACE_WIDTH / faceWidth;
  const margin = faceWidth * 0.06;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of oval) {
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  left -= margin;
  top -= margin;
  const width = Math.round((right + margin - left) * scale);
  const height = Math.round((bottom + margin - top) * scale);
  const size = width * height;
  const [red, green, blue] = resample(image, left, top, scale, width, height);
  const at = (vertex: Vertex): Point => {
    const pick = (index: number): Point => ({ x: (landmarks[index].x * image.width - left) * scale, y: (landmarks[index].y * image.height - top) * scale });
    if (typeof vertex === "number") return pick(vertex);
    const from = pick(vertex[0]);
    const to = pick(vertex[1]);
    return { x: from.x + (to.x - from.x) * vertex[2], y: from.y + (to.y - from.y) * vertex[2] };
  };

  // --- CIELAB ---------------------------------------------------------------------------------------------
  const L = new Float32Array(size);
  const A = new Float32Array(size);
  const B = new Float32Array(size);
  const blown = new Uint8Array(size);
  for (let i = 0; i < size; i += 1) {
    const r = linear(red[i]);
    const g = linear(green[i]);
    const b = linear(blue[i]);
    const fx = labF((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
    const fy = labF(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
    const fz = labF((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
    L[i] = 116 * fy - 16;
    A[i] = 500 * (fx - fy);
    B[i] = 200 * (fy - fz);
    if (green[i] >= TUNING.blownGreen || L[i] >= TUNING.blownLight) blown[i] = 1;
  }

  // --- regions --------------------------------------------------------------------------------------------
  const regions = new Uint8Array(size);
  const ovalPoints = oval.map((point) => ({ x: (point.x - left) * scale, y: (point.y - top) * scale }));
  const inFace = new Uint8Array(size);
  fillPolygon(inFace, width, height, ovalPoints, 1);
  fillPolygon(regions, width, height, ovalPoints, REGION.support);
  for (const [ring, grow] of FEATURES) fillPolygon(regions, width, height, scaled(ring.map(at), grow), REGION.support, true);
  for (const [name, vertices] of Object.entries(POLYGONS) as [keyof typeof POLYGONS, readonly Vertex[]][]) {
    // Cheeks are pulled in a little: their outer edge is the side of the face, their inner edge the smile fold.
    const points = vertices.map(at);
    fillPolygon(regions, width, height, name === "cheekA" || name === "cheekB" ? scaled(points, 0.92) : points, REGION[name]);
  }

  // --- the face's own skin: medians, tone scale, usable pixels --------------------------------------------
  const inMeasured = (i: number) => (regions[i] & MEASURED) !== 0 && !blown[i];
  const skinL = quantile(collect(L, inMeasured), 0.5);
  const skinA = quantile(collect(A, inMeasured), 0.5);
  const skinB = quantile(collect(B, inMeasured), 0.5);
  const tone = Math.max(0.3, (skinL + 16) / 81);
  quality.lightness = Math.round(skinL * 10) / 10;

  let measuredPixels = 0;
  let blownPixels = 0;
  let saturatedPixels = 0;
  for (let i = 0; i < size; i += 1) {
    if (!(regions[i] & MEASURED)) continue;
    measuredPixels += 1;
    if (blown[i]) blownPixels += 1;
    if (red[i] >= TUNING.channelCeiling || blue[i] >= TUNING.channelCeiling || green[i] >= TUNING.channelCeiling) saturatedPixels += 1;
  }
  if (measuredPixels < 2000) return refused("skc_err_covered", quality);
  const clipped = blownPixels / measuredPixels;
  const saturated = saturatedPixels / measuredPixels;
  quality.clipped = Math.round(clipped * 1000) / 1000;
  quality.saturated = Math.round(saturated * 1000) / 1000;

  // Exposure: deep skin in good light is dark too, so the brightest parts of the face (the eye whites; teeth and
  // highlights) are read as well. Only a photo that is dark throughout counts as under-exposed.
  const eyes = new Uint8Array(size);
  for (const ring of [EYE_A, EYE_B]) fillPolygon(eyes, width, height, ring.map(at), 1);
  const eyeBright = quantile(collect(L, (i) => eyes[i] === 1), 0.9);
  const faceBright = quantile(collect(L, (i) => inFace[i] === 1), 0.985);
  const exposure = Math.max(skinL, 0.6 * Math.max(faceBright, eyeBright));
  quality.exposure = Math.round(exposure * 10) / 10;
  if (exposure < QUALITY.darkRefuse) return refused("skc_err_dark", quality);
  if (clipped > QUALITY.clipRefuse || saturated > QUALITY.saturatedRefuse) return refused("skc_err_bright", quality);

  // Left / right light: the two cheeks, before any pixel is dropped as shadow.
  const cheekALight = quantile(collect(L, (i) => (regions[i] & REGION.cheekA) !== 0), 0.5);
  const cheekBLight = quantile(collect(L, (i) => (regions[i] & REGION.cheekB) !== 0), 0.5);
  const uneven = Math.abs(cheekALight - cheekBLight) / tone;
  quality.uneven = Math.round(uneven * 10) / 10;
  if (uneven > QUALITY.unevenRefuse) return refused("skc_err_uneven", quality);

  // Sharpness: around the eyes and brows there is always fine detail (lashes, lids, brow hairs). How steep the
  // steepest edges there are, relative to the contrast available, says how soft the photo is.
  const focus = new Uint8Array(size);
  for (const ring of [EYE_A, EYE_B]) fillPolygon(focus, width, height, scaled(ring.map(at), 1.7), 1);
  for (const ring of [BROW_A, BROW_B]) fillPolygon(focus, width, height, scaled(ring.map(at), 1.15), 1);
  const gradient = new Float32Array(size);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      if (focus[i]) gradient[i] = Math.hypot(L[i + 1] - L[i - 1], L[i + width] - L[i - width]) / 2;
    }
  }
  const inFocus = (i: number) => focus[i] === 1;
  const focusLight = collect(L, inFocus);
  const contrast = Math.max(6, quantile(focusLight, 0.95) - quantile(focusLight, 0.05));
  const sharpness = quantile(collect(gradient, inFocus), 0.97) / contrast;
  quality.sharpness = Math.round(sharpness * 1000) / 1000;
  if (sharpness < QUALITY.blurRefuse) return refused("skc_err_blur", quality);

  // Usable skin: inside the face, not a feature, not blown out, not shadow or hair, and skin-coloured.
  const chroma = new Float32Array(size);
  for (let i = 0; i < size; i += 1) chroma[i] = Math.hypot(A[i], B[i]) / (L[i] + 16);
  const skinChroma = quantile(collect(chroma, inMeasured), 0.5);
  const specular = new Uint8Array(size);
  const usable = new Float32Array(size);
  for (let i = 0; i < size; i += 1) {
    if (!(regions[i] & (REGION.support | MEASURED | REGION.underA | REGION.underB))) continue;
    const lift = (L[i] - skinL) / tone;
    // Specular: much lighter than the skin and washed out. (Diffuse light makes skin lighter but no less saturated.)
    if (blown[i] || (lift > TUNING.shineLift && chroma[i] < skinChroma * TUNING.shineSaturation)) {
      specular[i] = 1;
      continue;
    }
    if (lift < -TUNING.shadowDrop) continue;
    if (Math.abs(A[i] - skinA) > TUNING.colourRange * tone || Math.abs(B[i] - skinB) > TUNING.colourRange * tone) continue;
    usable[i] = 1;
  }
  const share = (bits: number) => {
    let inside = 0;
    let good = 0;
    for (let i = 0; i < size; i += 1) {
      if (!(regions[i] & bits)) continue;
      inside += 1;
      if (usable[i] || specular[i]) good += 1;
    }
    return inside ? good / inside : 0;
  };
  const coverage = Math.min(share(REGION.cheekA), share(REGION.cheekB), share(REGION.nose));
  quality.coverage = Math.round(coverage * 100) / 100;
  if (coverage < QUALITY.coverRefuse) return refused("skc_err_covered", quality);

  // --- confidence -----------------------------------------------------------------------------------------
  const scaledFactor = (value: number, refuse: number, note: number) => QUALITY.worst + (1 - QUALITY.worst) * ramp(value, refuse, note);
  const factors: { value: number; note: string; error: string }[] = [
    { value: scaledFactor(exposure, QUALITY.darkRefuse, QUALITY.darkNote), note: "skc_note_dim", error: "skc_err_dark" },
    { value: scaledFactor(clipped, QUALITY.clipRefuse, QUALITY.clipNote), note: "skc_note_bright", error: "skc_err_bright" },
    { value: scaledFactor(saturated, QUALITY.saturatedRefuse, QUALITY.saturatedNote), note: "skc_note_bright", error: "skc_err_bright" },
    { value: scaledFactor(uneven, QUALITY.unevenRefuse, QUALITY.unevenNote), note: "skc_note_uneven", error: "skc_err_uneven" },
    { value: scaledFactor(sharpness, QUALITY.blurRefuse, QUALITY.blurNote), note: "skc_note_soft", error: "skc_err_blur" },
    { value: scaledFactor(turn, QUALITY.turnRefuse, QUALITY.turnNote), note: "skc_note_turned", error: "skc_err_turned" },
    { value: scaledFactor(coverage, QUALITY.coverRefuse, QUALITY.coverNote), note: "skc_note_covered", error: "skc_err_covered" },
    // A small face is still measured (everything is relative to its width), with less to go on.
    { value: 0.75 + 0.25 * ramp(faceWidth, QUALITY.faceRefuse, QUALITY.faceNote), note: "skc_note_small", error: "skc_err_small" },
  ];
  const weakest = factors.reduce((low, factor) => (factor.value < low.value ? factor : low));
  const confidence = Math.round(factors.reduce((product, factor) => product * factor.value, 1) * 100) / 100;
  if (confidence < QUALITY.floor) return refused(weakest.error, quality);
  const note = weakest.value < 0.9 ? weakest.note : "skc_note_good";

  // --- smoothed channels ----------------------------------------------------------------------------------
  const weightFine = gaussian(usable, width, height, TUNING.sigmaFine);
  const weightMid = gaussian(usable, width, height, TUNING.sigmaMid);
  const weightWide = gaussian(usable, width, height, TUNING.sigmaWide);
  const lightFine = skinBlur(L, usable, weightFine, width, height, TUNING.sigmaFine);
  const lightMid = skinBlur(L, usable, weightMid, width, height, TUNING.sigmaMid);
  const lightWide = skinBlur(L, usable, weightWide, width, height, TUNING.sigmaWide);
  const redFine = skinBlur(A, usable, weightFine, width, height, TUNING.sigmaFine);
  const redMid = skinBlur(A, usable, weightMid, width, height, TUNING.sigmaMid);
  const redWide = skinBlur(A, usable, weightWide, width, height, TUNING.sigmaWide);

  const measured = (i: number) => (regions[i] & MEASURED) !== 0 && usable[i] === 1;
  const onCheeks = (i: number) => (regions[i] & (REGION.cheekA | REGION.cheekB)) !== 0 && usable[i] === 1;
  let skinPixels = 0;
  for (let i = 0; i < size; i += 1) if (measured(i)) skinPixels += 1;

  // Bands: texture is fine minus mid; a spot is fine minus wide (its local background).
  const textureBand = new Float32Array(size);
  const spotBand = new Float32Array(size);
  const redBand = new Float32Array(size);
  for (let i = 0; i < size; i += 1) {
    textureBand[i] = Math.abs(lightFine[i] - lightMid[i]) / tone;
    spotBand[i] = (lightFine[i] - lightWide[i]) / tone;
    redBand[i] = (redFine[i] - redWide[i]) / tone;
  }
  // Where a colour channel sits at its ceiling, a* is no longer true there or just beside it: colour is read
  // from the rest of the skin (unless that would leave too little to read).
  let colourSure = (i: number) => measured(i);
  if (saturated > 0.02) {
    const ceiling = new Float32Array(size);
    for (let i = 0; i < size; i += 1) ceiling[i] = Math.max(red[i], green[i], blue[i]) >= TUNING.channelCeiling ? 1 : 0;
    const near = gaussian(ceiling, width, height, TUNING.sigmaWide);
    let sure = 0;
    for (let i = 0; i < size; i += 1) if (measured(i) && near[i] < TUNING.ceilingNear) sure += 1;
    if (sure > skinPixels * 0.25) colourSure = (i: number) => measured(i) && near[i] < TUNING.ceilingNear;
  }

  // Each region's own grain sets how far a pixel must stand out there before it can be part of a spot.
  const dropAt = new Float32Array(size);
  const riseAt = new Float32Array(size);
  for (const bit of [REGION.forehead, REGION.cheekA, REGION.cheekB, REGION.nose, REGION.chin]) {
    const here = (band: Float32Array) => (i: number) => (regions[i] & bit) !== 0 && usable[i] === 1 && !Number.isNaN(band[i]);
    const lightGrain = 1.4826 * quantile(collect(spotBand, here(spotBand)).map(Math.abs), 0.5);
    const redGrain = 1.4826 * quantile(collect(redBand, here(redBand)).map(Math.abs), 0.5);
    const drop = Math.max(TUNING.spotDrop, TUNING.spotNoise * lightGrain);
    const rise = Math.max(TUNING.breakoutRise, TUNING.spotNoise * redGrain);
    for (let i = 0; i < size; i += 1) {
      if (!(regions[i] & bit)) continue;
      dropAt[i] = drop;
      riseAt[i] = rise;
    }
  }
  /**
   * A blob's weight: each of its pixels counts by how far past the threshold it is (in full once `spotFull` past),
   * so faint blobs add little. `red` says which kind is wanted: pigment is much darker than it is red, a breakout
   * is at least `redOverDark` as red as it is dark; a blob of the other kind weighs nothing.
   */
  const weigh = (red: boolean) => (indices: Int32Array, count: number) => {
    const band = red ? redBand : spotBand;
    const limit = red ? riseAt : dropAt;
    const sign = red ? 1 : -1;
    let rise = 0;
    let drop = 0;
    let weight = 0;
    for (let k = 0; k < count; k += 1) {
      const i = indices[k];
      rise += redBand[i] || 0;
      drop -= spotBand[i] || 0;
      weight += clamp01((sign * band[i] - limit[i]) / (limit[i] * TUNING.spotFull));
    }
    const reddish = rise >= Math.max(0, drop) * TUNING.redOverDark;
    return reddish === red ? weight / count : 0;
  };

  // --- breakouts: small red blobs -------------------------------------------------------------------------
  const candidate = new Uint8Array(size);
  for (let i = 0; i < size; i += 1) candidate[i] = colourSure(i) && redBand[i] > riseAt[i] ? 1 : 0;
  const breakoutBlobs = blobs(candidate, width, height, weigh(true));

  // --- dark spots: small darker blobs that are not red ----------------------------------------------------
  for (let i = 0; i < size; i += 1) candidate[i] = measured(i) && spotBand[i] < -dropAt[i] ? 1 : 0;
  const spotBlobs = blobs(candidate, width, height, weigh(false));

  // --- texture: mid-frequency lightness on the cheeks, away from the spots just found ---------------------
  const nearSpot = new Uint8Array(size);
  const halo = TUNING.spotHalo;
  for (let i = 0; i < size; i += 1) {
    if (!spotBlobs.kept[i] && !breakoutBlobs.kept[i]) continue;
    const x = i % width;
    const y = (i - x) / width;
    for (let dy = -halo; dy <= halo; dy += 1) {
      for (let dx = -halo; dx <= halo; dx += 1) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && dx * dx + dy * dy <= halo * halo) nearSpot[ny * width + nx] = 1;
      }
    }
  }
  const texture = 1.4826 * quantile(collect(textureBand, (i) => onCheeks(i) && !nearSpot[i] && !Number.isNaN(textureBand[i])), 0.5);

  // --- redness: how far and how widely smoothed a* rises above the face's own baseline --------------------
  const baseline = quantile(collect(redMid, (i) => colourSure(i) && !Number.isNaN(redMid[i])), TUNING.rednessBaseline);
  let excess = 0;
  let counted = 0;
  for (let i = 0; i < size; i += 1) {
    if (!colourSure(i) || Number.isNaN(redMid[i])) continue;
    counted += 1;
    excess += Math.max(0, (redMid[i] - baseline) / tone - TUNING.rednessSlack);
  }
  const redness = counted ? excess / counted : 0;

  // --- shine: the specular share of the forehead and nose -------------------------------------------------
  let zone = 0;
  let shiny = 0;
  for (let i = 0; i < size; i += 1) {
    if (!(regions[i] & (REGION.forehead | REGION.nose))) continue;
    if (specular[i]) shiny += 1;
    if (specular[i] || usable[i]) zone += 1;
  }
  const shine = zone > 400 ? (100 * shiny) / zone : 0;

  // --- dark circles: under-eye lightness against the cheek below it ---------------------------------------
  const drops: number[] = [];
  for (const [under, cheek] of [[REGION.underA, REGION.cheekA], [REGION.underB, REGION.cheekB]] as const) {
    const underLight = collect(L, (i) => (regions[i] & under) !== 0 && usable[i] === 1);
    const cheekLight = collect(L, (i) => (regions[i] & cheek) !== 0 && usable[i] === 1);
    if (underLight.length > 150 && cheekLight.length > 400) drops.push((quantile(cheekLight, 0.5) - quantile(underLight, 0.5)) / tone);
  }
  const circles = drops.length ? drops.reduce((sum, value) => sum + value, 0) / drops.length : 0;

  const raw: Record<SkinSign, number> = {
    redness,
    shine,
    texture,
    dark_spots: skinPixels ? (100 * spotBlobs.area) / skinPixels : 0,
    breakouts: skinPixels ? (100 * breakoutBlobs.area) / skinPixels : 0,
    dark_circles: circles,
  };
  const scores = Object.fromEntries(SKIN_SIGNS.map((sign) => [sign, toScore(raw[sign], CALIBRATION[sign])])) as SkinScores;
  const result: SkinMeasurement = { error: null, scores, confidence, note, raw, quality };
  if (options.debug) {
    const rgba = new Uint8ClampedArray(size * 4);
    for (let i = 0; i < size; i += 1) {
      rgba[i * 4] = red[i];
      rgba[i * 4 + 1] = green[i];
      rgba[i * 4 + 2] = blue[i];
      rgba[i * 4 + 3] = 255;
    }
    const usableRegions = new Uint8Array(size);
    for (let i = 0; i < size; i += 1) usableRegions[i] = usable[i] ? regions[i] : 0;
    result.debug = { width, height, rgba, regions: usableRegions, spots: spotBlobs.kept, breakouts: breakoutBlobs.kept, shine: specular };
  }
  return result;
}

/**
 * Six signs, each 0-100, from one photo and its face landmarks; or an error key when the photo cannot be read
 * fairly (no face, too dark, blurred, lit from one side, too small, turned away).
 */
export function analyseSkin(image: ImageData, landmarks: Landmarks | null | undefined): SkinAnalysis {
  const measurement = measureSkin(image, landmarks);
  if (measurement.error || !measurement.scores) return { error: measurement.error ?? "skc_err_failed" };
  return { scores: measurement.scores, confidence: measurement.confidence, note: measurement.note };
}
