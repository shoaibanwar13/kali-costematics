/**
 * MediaPipe Face Landmarker (478-point canonical mesh) -> named facial regions.
 *
 * Indices follow the canonical face mesh. "Right" and "left" are the subject's own sides, so on an unmirrored
 * image the subject's right eye is on the image's left. Everything here is pure geometry on landmark arrays,
 * so it runs the same for photos and for every camera frame.
 */
export type Point = { x: number; y: number };
export type Landmark = { x: number; y: number; z?: number };

// Face outline, clockwise from the top of the forehead.
export const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

// Lips (fallback rings; the live rings are walked from MediaPipe's own connection list in lib/face).
export const LIPS_OUTER = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
export const LIPS_INNER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];

/** An eye: its lid contours from the inner to the outer corner, and the brow above it. */
export type EyeSpec = { upper: number[]; lower: number[]; inner: number; outer: number; browUpper: number[]; browLower: number[] };

export const RIGHT_EYE: EyeSpec = {
  upper: [133, 173, 157, 158, 159, 160, 161, 246, 33],
  lower: [133, 155, 154, 153, 145, 144, 163, 7, 33],
  inner: 133,
  outer: 33,
  // Brow edges from the inner end (near the nose) to the tail.
  browUpper: [107, 66, 105, 63, 70],
  browLower: [55, 65, 52, 53, 46],
};

export const LEFT_EYE: EyeSpec = {
  upper: [362, 398, 384, 385, 386, 387, 388, 466, 263],
  lower: [362, 382, 381, 380, 374, 373, 390, 249, 263],
  inner: 362,
  outer: 263,
  browUpper: [336, 296, 334, 293, 300],
  browLower: [285, 295, 282, 283, 276],
};

export const EYES = [RIGHT_EYE, LEFT_EYE];

// Anchors used by the soft-colour regions.
export const ANCHOR = {
  foreheadTop: 10,
  chin: 152,
  rightCheekOuter: 234,
  leftCheekOuter: 454,
  rightCheek: [50, 205],
  leftCheek: [280, 425],
  noseTip: 1,
  noseBottom: 2,
  noseBridge: [168, 6, 197, 195, 5],
  rightAlar: 98,
  leftAlar: 327,
  upperLipTop: 0,
  rightTemple: 54,
  leftTemple: 284,
  rightJaw: [132, 58, 172, 136],
  leftJaw: [361, 288, 397, 365],
  rightMouth: 61,
  leftMouth: 291,
} as const;

export const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a: Point, b: Point): Point => lerp(a, b, 0.5);

/** Landmarks in pixel space for a canvas of the given size. */
export class FaceGeometry {
  constructor(
    readonly landmarks: Landmark[],
    readonly width: number,
    readonly height: number,
  ) {}

  p(index: number): Point {
    const point = this.landmarks[index];
    return point ? { x: point.x * this.width, y: point.y * this.height } : { x: 0, y: 0 };
  }

  ring(indices: readonly number[]): Point[] {
    return indices.map((index) => this.p(index));
  }

  /** Cheek-to-cheek width: the scale every soft region is sized from, so it tracks distance to the camera. */
  get faceWidth(): number {
    return dist(this.p(ANCHOR.rightCheekOuter), this.p(ANCHOR.leftCheekOuter));
  }

  get faceHeight(): number {
    return dist(this.p(ANCHOR.foreheadTop), this.p(ANCHOR.chin));
  }

  /** Unit vector pointing "down" the face (forehead -> chin), which follows head tilt. */
  get down(): Point {
    const a = this.p(ANCHOR.foreheadTop);
    const b = this.p(ANCHOR.chin);
    const length = Math.max(1e-6, dist(a, b));
    return { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  }

  /** Head roll in radians (0 = upright), from the line between the eye corners. */
  get roll(): number {
    const a = this.p(RIGHT_EYE.outer);
    const b = this.p(LEFT_EYE.outer);
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  centroid(indices: readonly number[]): Point {
    const points = this.ring(indices);
    return { x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length };
  }

  eyeWidth(eye: EyeSpec): number {
    return dist(this.p(eye.inner), this.p(eye.outer));
  }

  /** How open an eye is (0 closed .. ~0.35 wide open), from lid gap over eye width. */
  eyeOpenness(eye: EyeSpec): number {
    const gap = dist(this.p(eye.upper[4]), this.p(eye.lower[4]));
    return gap / Math.max(1, this.eyeWidth(eye));
  }

  /** Points `t` of the way from each upper-lid point to the brow's lower edge (the lid-to-brow band). */
  lidToBrow(eye: EyeSpec, t: number): Point[] {
    const brow = this.ring(eye.browLower);
    return eye.upper.map((index, i) => {
      // Map lid points (9) onto brow points (5) by position along the eye.
      const f = (i / (eye.upper.length - 1)) * (brow.length - 1);
      const lo = Math.floor(f);
      const hi = Math.min(brow.length - 1, lo + 1);
      const browPoint = lerp(brow[lo], brow[hi], f - lo);
      return lerp(this.p(index), browPoint, t);
    });
  }

  /** Outward normal of a lid contour at point i (away from the eye's centre). */
  lidNormal(eye: EyeSpec, contour: number[], i: number): Point {
    const prev = this.p(contour[Math.max(0, i - 1)]);
    const next = this.p(contour[Math.min(contour.length - 1, i + 1)]);
    const tangent = { x: next.x - prev.x, y: next.y - prev.y };
    const length = Math.max(1e-6, Math.hypot(tangent.x, tangent.y));
    let normal = { x: -tangent.y / length, y: tangent.x / length };
    const centre = mid(this.p(eye.inner), this.p(eye.outer));
    const here = this.p(contour[i]);
    if ((here.x - centre.x) * normal.x + (here.y - centre.y) * normal.y < 0) normal = { x: -normal.x, y: -normal.y };
    return normal;
  }

  /** Blush centre on a cheek: between the cheekbone and the under-cheek point, the apple of the cheek. */
  cheekCentre(side: "right" | "left"): Point {
    const [a, b] = side === "right" ? ANCHOR.rightCheek : ANCHOR.leftCheek;
    return mid(this.p(a), this.p(b));
  }

  /** Nostril centres, excluded from foundation. */
  nostrils(): { centre: Point; radius: number }[] {
    const base = this.p(ANCHOR.noseBottom);
    const width = dist(this.p(ANCHOR.rightAlar), this.p(ANCHOR.leftAlar));
    return [ANCHOR.rightAlar, ANCHOR.leftAlar].map((alar) => ({ centre: lerp(this.p(alar), base, 0.42), radius: width * 0.13 }));
  }
}
