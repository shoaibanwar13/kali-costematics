/**
 * Region masks from landmarks, redrawn every frame so they follow the face.
 *
 * Masks are rasterised with Canvas 2D paths (anti-aliased, GPU-backed in every modern browser) at a reduced
 * resolution, one region per colour channel, then uploaded to WebGL where they are feathered by a separable
 * Gaussian blur whose radius scales with the face. Holes (eyes, nostrils, the open mouth) use the even-odd
 * rule, so foundation never covers the eyes and lipstick never covers the teeth.
 *
 * Channel layout (see shaders.ts, which must agree):
 *   T0 sharp   R lips        G lip liner   B eyeliner
 *   T1 fine    R mascara     G brows       B (unused)
 *   T2 medium  R skin        G eyelid      B crease
 *   T3 soft    R blush       G contour     B bronzer
 *   T4 soft    R highlight   G concealer   B smokey liner haze
 */
import { ANCHOR, EYES, FACE_OVAL, FaceGeometry, dist, lerp, mid, type EyeSpec, type Landmark, type Point } from "./FaceLandmarkMapper";
import type { LayerOptions, MakeupCategory } from "./types";

export const MASK_COUNT = 5;
/** Feather radius of each mask texture as a fraction of face width (applied by the GPU blur). */
export const MASK_SIGMA = [0.0035, 0.0018, 0.016, 0.04, 0.028];

type Channel = 0 | 1 | 2;
const COLOURS = ["rgba(255,0,0,", "rgba(0,255,0,", "rgba(0,0,255,"] as const;

export type MaskRequest = { categories: Set<MakeupCategory>; options: Partial<Record<MakeupCategory, LayerOptions>> };

export class MaskGenerator {
  readonly canvases: HTMLCanvasElement[];
  private contexts: CanvasRenderingContext2D[];
  width = 1;
  height = 1;

  constructor() {
    this.canvases = Array.from({ length: MASK_COUNT }, () => document.createElement("canvas"));
    this.contexts = this.canvases.map((canvas) => {
      const context = canvas.getContext("2d", { willReadFrequently: false });
      if (!context) throw new Error("canvas-2d-unavailable");
      return context;
    });
  }

  /** Mask resolution follows the frame's aspect ratio, capped (lower on slow devices). */
  resize(frameWidth: number, frameHeight: number, maxEdge: number) {
    const scale = Math.min(1, maxEdge / Math.max(frameWidth, frameHeight));
    const width = Math.max(1, Math.round(frameWidth * scale));
    const height = Math.max(1, Math.round(frameHeight * scale));
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    for (const canvas of this.canvases) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  clear() {
    for (const context of this.contexts) {
      context.globalCompositeOperation = "source-over";
      context.fillStyle = "#000";
      context.fillRect(0, 0, this.width, this.height);
    }
  }

  /** Redraws every mask the requested categories need. Returns the face width in mask pixels. */
  draw(landmarks: Landmark[], rings: { outer: number[]; inner: number[] }, request: MaskRequest): number {
    this.clear();
    const g = new FaceGeometry(landmarks, this.width, this.height);
    const fw = g.faceWidth;
    for (const context of this.contexts) context.globalCompositeOperation = "lighter";
    const want = (category: MakeupCategory) => request.categories.has(category);
    const opt = (category: MakeupCategory) => request.options[category];

    if (want("lipstick") || want("lipgloss")) this.lips(g, rings);
    if (want("lipliner")) this.lipLiner(g, rings);
    if (want("eyeliner")) this.eyeliner(g, opt("eyeliner")?.eyeliner ?? "thin");
    if (want("mascara")) this.mascara(g, opt("mascara")?.mascara ?? "natural");
    if (want("brows")) this.brows(g, opt("brows")?.spread ?? 0.5);
    if (want("foundation")) this.skin(g, rings);
    if (want("eyeshadow")) this.eyelids(g);
    if (want("blush")) this.blush(g, opt("blush")?.spread ?? 0.5, opt("blush")?.blush ?? "powder");
    if (want("contour")) this.contour(g);
    if (want("bronzer")) this.bronzer(g);
    if (want("highlighter")) this.highlight(g);
    if (want("concealer")) this.concealer(g);
    return fw;
  }

  // ---- primitives -------------------------------------------------------------------------------

  private path(context: CanvasRenderingContext2D, points: Point[]) {
    points.forEach((point, i) => (i === 0 ? context.moveTo(point.x, point.y) : context.lineTo(point.x, point.y)));
    context.closePath();
  }

  private fill(texture: number, channel: Channel, rings: Point[][], alpha = 1) {
    const context = this.contexts[texture];
    context.fillStyle = `${COLOURS[channel]}${alpha})`;
    context.beginPath();
    for (const ring of rings) this.path(context, ring);
    context.fill("evenodd");
  }

  private stroke(texture: number, channel: Channel, points: Point[], width: number, alpha = 1) {
    const context = this.contexts[texture];
    context.strokeStyle = `${COLOURS[channel]}${alpha})`;
    context.lineWidth = Math.max(0.5, width);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    points.forEach((point, i) => (i === 0 ? context.moveTo(point.x, point.y) : context.lineTo(point.x, point.y)));
    context.stroke();
  }

  /** A feathered ellipse, rotated to `angle`, with a falloff shaped by `stops` (offset, alpha). */
  private softEllipse(texture: number, channel: Channel, centre: Point, rx: number, ry: number, angle: number, stops: [number, number][]) {
    const context = this.contexts[texture];
    context.save();
    context.translate(centre.x, centre.y);
    context.rotate(angle);
    context.scale(1, ry / Math.max(1e-3, rx));
    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, rx);
    for (const [offset, alpha] of stops) gradient.addColorStop(offset, `${COLOURS[channel]}${alpha})`);
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(0, 0, rx, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  private offset(points: Point[], by: Point, amount: number): Point[] {
    return points.map((point) => ({ x: point.x + by.x * amount, y: point.y + by.y * amount }));
  }

  /** Grows a closed polygon about its centroid (to clear eyes and brows generously). */
  private dilate(points: Point[], factor: number): Point[] {
    const c = { x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length };
    return points.map((p) => ({ x: c.x + (p.x - c.x) * factor, y: c.y + (p.y - c.y) * factor }));
  }

  private eyeOpening(g: FaceGeometry, eye: EyeSpec): Point[] {
    return [...g.ring(eye.upper), ...g.ring(eye.lower).reverse()];
  }

  private browShape(g: FaceGeometry, eye: EyeSpec, spread = 0.5): Point[] {
    const upper = g.ring(eye.browUpper);
    const lower = g.ring(eye.browLower);
    // Thickness: move the upper edge away from the lower one (spread 0.5 = the natural brow).
    const k = 1 + (spread - 0.5) * 0.7;
    const thick = upper.map((point, i) => lerp(lower[i], point, k));
    return [...thick, ...lower.reverse()];
  }

  // ---- regions ------------------------------------------------------------------------------------

  private lips(g: FaceGeometry, rings: { outer: number[]; inner: number[] }) {
    // Outer lip line minus the inner mouth: never the teeth, tongue or the skin around the lips.
    this.fill(0, 0, [g.ring(rings.outer), g.ring(rings.inner)]);
  }

  private lipLiner(g: FaceGeometry, rings: { outer: number[]; inner: number[] }) {
    const outer = g.ring(rings.outer);
    const width = dist(g.p(ANCHOR.rightMouth), g.p(ANCHOR.leftMouth)) * 0.035;
    this.stroke(0, 1, [...outer, outer[0]], width);
  }

  private skin(g: FaceGeometry, rings: { outer: number[]; inner: number[] }) {
    const holes: Point[][] = [];
    for (const eye of EYES) {
      holes.push(this.dilate(this.eyeOpening(g, eye), 1.28));
      holes.push(this.dilate(this.browShape(g, eye), 1.12));
    }
    holes.push(this.dilate(g.ring(rings.outer), 1.04));
    for (const nostril of g.nostrils()) {
      const ring: Point[] = [];
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) ring.push({ x: nostril.centre.x + Math.cos(a) * nostril.radius * 1.3, y: nostril.centre.y + Math.sin(a) * nostril.radius });
      holes.push(ring);
    }
    // Pull the outline in slightly so colour stops before the hairline and the jaw shadow.
    this.fill(2, 0, [this.dilate(g.ring(FACE_OVAL), 0.97), ...holes]);
  }

  private eyelids(g: FaceGeometry) {
    for (const eye of EYES) {
      const lid = g.ring(eye.upper);
      const toBrow = g.lidToBrow(eye, 0.62);
      // Carry the shadow a little past the outer corner, lifted, as it is applied in real life.
      const outer = g.p(eye.outer);
      const axis = { x: outer.x - g.p(eye.inner).x, y: outer.y - g.p(eye.inner).y };
      const up = { x: -g.down.x, y: -g.down.y };
      const tip = { x: outer.x + axis.x * 0.16 + up.x * g.eyeWidth(eye) * 0.12, y: outer.y + axis.y * 0.16 + up.y * g.eyeWidth(eye) * 0.12 };
      this.fill(2, 1, [[...lid, tip, ...toBrow.reverse()]]);
      // Crease: the band where the lid folds under the brow bone.
      const creaseLow = g.lidToBrow(eye, 0.28);
      const creaseHigh = g.lidToBrow(eye, 0.6);
      this.fill(2, 2, [[...creaseLow, tip, ...creaseHigh.reverse()]]);
    }
  }

  private eyeliner(g: FaceGeometry, style: string) {
    const fw = g.faceWidth;
    const base = { thin: 0.008, thick: 0.015, winged: 0.011, cat: 0.016, smokey: 0.017 }[style] ?? 0.008;
    for (const eye of EYES) {
      const contour = eye.upper;
      const eyeW = g.eyeWidth(eye);
      const lashLine: Point[] = [];
      const top: Point[] = [];
      contour.forEach((index, i) => {
        const t = i / (contour.length - 1);
        const width = fw * base * (0.35 + 0.65 * t); // tapers from the inner corner
        const n = g.lidNormal(eye, contour, i);
        const point = g.p(index);
        lashLine.push({ x: point.x - n.x * fw * 0.0012, y: point.y - n.y * fw * 0.0012 });
        top.push({ x: point.x + n.x * width, y: point.y + n.y * width });
      });
      const shape: Point[] = [...top];
      if (style === "winged" || style === "cat") {
        // The wing continues the lower lid's outer line up and out.
        const outer = g.p(eye.outer);
        const from = g.p(eye.lower[6]);
        const dir = { x: outer.x - from.x, y: outer.y - from.y };
        const length = Math.max(1e-3, Math.hypot(dir.x, dir.y));
        const reach = eyeW * (style === "cat" ? 0.42 : 0.27);
        const up = { x: -g.down.x, y: -g.down.y };
        const tip = { x: outer.x + (dir.x / length) * reach + up.x * reach * 0.35, y: outer.y + (dir.y / length) * reach + up.y * reach * 0.35 };
        shape.push(tip);
      }
      this.fill(0, 2, [[...shape, ...lashLine.reverse()]]);
      if (style === "cat" || style === "smokey") {
        // Lower lash line, outer two thirds.
        const lower = g.ring(eye.lower).slice(3);
        this.stroke(0, 2, lower, fw * base * 0.55);
      }
      if (style === "smokey") {
        this.fill(4, 2, [[...g.lidToBrow(eye, 0.3), ...g.ring(eye.upper).reverse()]], 0.85);
        this.stroke(4, 2, g.ring(eye.lower), fw * 0.02, 0.8);
      }
    }
  }

  private mascara(g: FaceGeometry, style: string) {
    const spec = { natural: [0.085, 0.0065, 0], volume: [0.095, 0.009, 0.03], length: [0.125, 0.0065, 0.025], dramatic: [0.145, 0.0095, 0.045] }[style] ?? [0.085, 0.0065, 0];
    const [lengthK, widthK, lowerK] = spec;
    for (const eye of EYES) {
      const eyeW = g.eyeWidth(eye);
      const open = Math.min(1, g.eyeOpenness(eye) / 0.28);
      // Root darkening along the upper lash line.
      this.stroke(1, 0, g.ring(eye.upper), eyeW * widthK * 1.3);
      const contour = eye.upper;
      for (let i = 1; i < contour.length - 1; i += 1) {
        for (let k = 0; k < 3; k += 1) {
          const t = (i + k / 3) / (contour.length - 1);
          const a = g.p(contour[i]);
          const b = g.p(contour[Math.min(contour.length - 1, i + 1)]);
          const root = lerp(a, b, k / 3);
          const n = g.lidNormal(eye, contour, i);
          // Lashes fan outward toward the outer corner and shorten as the eye closes.
          const outward = { x: g.p(eye.outer).x - g.p(eye.inner).x, y: g.p(eye.outer).y - g.p(eye.inner).y };
          const ol = Math.max(1e-3, Math.hypot(outward.x, outward.y));
          const lean = 0.25 + 0.55 * t;
          const dir = { x: n.x + (outward.x / ol) * lean, y: n.y + (outward.y / ol) * lean };
          const dl = Math.max(1e-3, Math.hypot(dir.x, dir.y));
          const len = eyeW * lengthK * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.15))) * (0.55 + 0.45 * open);
          const tip = { x: root.x + (dir.x / dl) * len, y: root.y + (dir.y / dl) * len };
          const bend = { x: mid(root, tip).x + n.x * len * 0.15, y: mid(root, tip).y + n.y * len * 0.15 };
          const context = this.contexts[1];
          context.strokeStyle = `${COLOURS[0]}1)`;
          context.lineWidth = Math.max(0.5, eyeW * widthK * (1 - 0.3 * t));
          context.lineCap = "round";
          context.beginPath();
          context.moveTo(root.x, root.y);
          context.quadraticCurveTo(bend.x, bend.y, tip.x, tip.y);
          context.stroke();
        }
      }
      if (lowerK > 0) {
        const lower = eye.lower;
        for (let i = 3; i < lower.length - 1; i += 1) {
          const root = g.p(lower[i]);
          const n = g.lidNormal(eye, lower, i);
          this.stroke(1, 0, [root, { x: root.x + n.x * eyeW * lowerK, y: root.y + n.y * eyeW * lowerK }], eyeW * widthK * 0.6, 0.8);
        }
      }
    }
  }

  private brows(g: FaceGeometry, spread: number) {
    for (const eye of EYES) this.fill(1, 1, [this.browShape(g, eye, spread)]);
  }

  private blush(g: FaceGeometry, spread: number, texture: string) {
    const fw = g.faceWidth;
    const stops: [number, number][] =
      texture === "cream" ? [[0, 0.95], [0.45, 0.7], [1, 0]] : texture === "liquid" ? [[0, 0.8], [0.6, 0.45], [1, 0]] : [[0, 0.85], [0.35, 0.55], [1, 0]];
    const size = 0.6 + spread * 0.8;
    for (const side of ["right", "left"] as const) {
      const centre = g.cheekCentre(side);
      const outer = g.p(side === "right" ? ANCHOR.rightCheekOuter : ANCHOR.leftCheekOuter);
      // Swept slightly up toward the temple, the way blush is blended.
      const up = { x: -g.down.x, y: -g.down.y };
      const target = { x: outer.x + up.x * fw * 0.08, y: outer.y + up.y * fw * 0.08 };
      const shifted = lerp(centre, target, 0.12);
      const angle = Math.atan2(target.y - centre.y, target.x - centre.x);
      this.softEllipse(3, 0, shifted, fw * 0.14 * size, fw * 0.095 * size, angle, stops);
    }
  }

  private contour(g: FaceGeometry) {
    const fw = g.faceWidth;
    const down = g.down;
    for (const side of ["right", "left"] as const) {
      const ear = g.p(side === "right" ? ANCHOR.rightCheekOuter : ANCHOR.leftCheekOuter);
      const mouth = g.p(side === "right" ? ANCHOR.rightMouth : ANCHOR.leftMouth);
      const inward = { x: mouth.x - ear.x, y: mouth.y - ear.y };
      const il = Math.max(1e-3, Math.hypot(inward.x, inward.y));
      // Cheek hollow: from the ear toward the mouth corner, stopping below the pupil line.
      const start = { x: ear.x + (inward.x / il) * fw * 0.02, y: ear.y + (inward.y / il) * fw * 0.02 };
      const end = lerp(ear, mouth, 0.48);
      this.stroke(3, 1, [start, end], fw * 0.075, 0.85);
      // Jawline, tucked just inside the edge.
      const jaw = g.ring(side === "right" ? ANCHOR.rightJaw : ANCHOR.leftJaw).map((point) => lerp(point, g.p(ANCHOR.noseTip), 0.05));
      this.stroke(3, 1, jaw, fw * 0.06, 0.7);
      // Temple / forehead edge.
      const temple = g.p(side === "right" ? ANCHOR.rightTemple : ANCHOR.leftTemple);
      this.softEllipse(3, 1, lerp(temple, g.p(ANCHOR.foreheadTop), 0.1), fw * 0.08, fw * 0.05, 0, [[0, 0.6], [1, 0]]);
    }
    // Nose sides: two thin lines parallel to the bridge.
    const bridge = g.ring(ANCHOR.noseBridge);
    const noseW = dist(g.p(ANCHOR.rightAlar), g.p(ANCHOR.leftAlar));
    const across = { x: -down.y, y: down.x };
    for (const sign of [-1, 1]) this.stroke(3, 1, this.offset(bridge.slice(0, 4), across, sign * noseW * 0.3), noseW * 0.14, 0.55);
  }

  private bronzer(g: FaceGeometry) {
    const fw = g.faceWidth;
    for (const side of ["right", "left"] as const) {
      const temple = g.p(side === "right" ? ANCHOR.rightTemple : ANCHOR.leftTemple);
      const ear = g.p(side === "right" ? ANCHOR.rightCheekOuter : ANCHOR.leftCheekOuter);
      const cheek = g.cheekCentre(side);
      const jaw = g.p(side === "right" ? ANCHOR.rightJaw[1] : ANCHOR.leftJaw[1]);
      const soft: [number, number][] = [[0, 0.75], [0.5, 0.4], [1, 0]];
      this.softEllipse(3, 2, lerp(temple, ear, 0.25), fw * 0.12, fw * 0.08, g.roll, soft);
      this.softEllipse(3, 2, lerp(cheek, ear, 0.55), fw * 0.13, fw * 0.08, g.roll, soft);
      this.softEllipse(3, 2, lerp(jaw, cheek, 0.2), fw * 0.1, fw * 0.06, g.roll, soft);
    }
    this.softEllipse(3, 2, lerp(g.p(ANCHOR.foreheadTop), g.p(ANCHOR.noseBridge[0]), 0.3), fw * 0.14, fw * 0.06, g.roll, [[0, 0.45], [1, 0]]);
  }

  private highlight(g: FaceGeometry) {
    const fw = g.faceWidth;
    const up = { x: -g.down.x, y: -g.down.y };
    for (const side of ["right", "left"] as const) {
      const cheek = g.cheekCentre(side);
      const ear = g.p(side === "right" ? ANCHOR.rightCheekOuter : ANCHOR.leftCheekOuter);
      const a = this.offset([lerp(cheek, ear, 0.15)], up, fw * 0.07)[0];
      const b = this.offset([lerp(cheek, ear, 0.72)], up, fw * 0.1)[0];
      this.stroke(4, 0, [a, b], fw * 0.05, 0.9);
    }
    for (const eye of EYES) {
      // Brow bone: under the outer half of the brow arch.
      const bone = g.lidToBrow(eye, 0.86).slice(4);
      this.stroke(4, 0, bone, fw * 0.025, 0.7);
    }
    // Nose bridge (not the tip) and cupid's bow.
    this.stroke(4, 0, g.ring(ANCHOR.noseBridge.slice(0, 4)), fw * 0.022, 0.8);
    const bow = this.offset([g.p(ANCHOR.upperLipTop)], up, fw * 0.018)[0];
    this.softEllipse(4, 0, bow, fw * 0.028, fw * 0.012, g.roll, [[0, 0.9], [1, 0]]);
  }

  private concealer(g: FaceGeometry) {
    const fw = g.faceWidth;
    const down = g.down;
    for (const eye of EYES) {
      // An under-eye crescent from the inner corner, fading toward the cheek.
      const lower = g.ring(eye.lower);
      const top = this.offset(lower, down, fw * 0.012);
      const bottom = this.offset(lower, down, g.eyeWidth(eye) * 0.55).map((point, i) => lerp(point, top[i], i === 0 || i === lower.length - 1 ? 0.8 : 0));
      this.fill(4, 1, [[...top, ...bottom.reverse()]], 0.9);
    }
    // Brighten between the brows and at the chin, as concealer is placed to lift the centre of the face.
    this.softEllipse(4, 1, lerp(g.p(ANCHOR.noseBridge[0]), g.p(ANCHOR.foreheadTop), 0.25), fw * 0.06, fw * 0.05, 0, [[0, 0.5], [1, 0]]);
    this.softEllipse(4, 1, lerp(g.p(ANCHOR.chin), g.p(ANCHOR.noseTip), 0.2), fw * 0.07, fw * 0.045, g.roll, [[0, 0.45], [1, 0]]);
  }
}
