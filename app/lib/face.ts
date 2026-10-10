/**
 * On-device face analysis with MediaPipe Face Landmarker.
 *
 * MediaPipe is only ever loaded through the dynamic `import()` below, so it lands in its own
 * lazily loaded chunk and never in the shared bundle. Nothing here uploads anything: frames are
 * read from a local <video>, <img> or <canvas>, and only the averaged skin colour leaves this file.
 */
import type { FaceLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";
import { rgbToHex } from "./passport";

export type Landmarks = NormalizedLandmark[];
type Mode = "IMAGE" | "VIDEO";

const WASM_PATH = "/mediapipe/wasm";
const MODEL_PATH = "/models/face_landmarker.task";

let instance: Promise<FaceLandmarker> | null = null;
let currentMode: Mode = "IMAGE";
let lipRings: { outer: number[]; inner: number[] } | null = null;

const loadVision = () => import("@mediapipe/tasks-vision");

/** True when this browser can run the landmarker at all (WebAssembly + canvas). */
export function faceAnalysisSupported(): boolean {
  return typeof window !== "undefined" && typeof WebAssembly === "object" && typeof document.createElement("canvas").getContext === "function";
}

export function cameraSupported(): boolean {
  return typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
}

let lastTimestamp = 0;
/** Strictly increasing timestamps for detectForVideo, shared by every caller of the one landmarker. */
export function videoTimestamp(): number {
  const now = performance.now();
  lastTimestamp = now > lastTimestamp ? now : lastTimestamp + 0.01;
  return lastTimestamp;
}

/** The dictionary key (app/lib/i18n) of the shopper-facing message for a getUserMedia failure. */
export function cameraErrorMessage(error: unknown): string {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError")
    return "camera_blocked";
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") return "camera_not_found";
  if (name === "NotReadableError" || name === "TrackStartError") return "camera_busy";
  return "camera_failed";
}

/** Loads an image file into a canvas no larger than `maxEdge`, ready for detection and sampling. */
export async function fileToCanvas(file: File, maxEdge = 1600): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** One shared landmarker for the session (GPU first, CPU fallback), switched between image and video mode. */
export async function getFaceLandmarker(mode: Mode): Promise<FaceLandmarker> {
  if (!instance) {
    instance = (async () => {
      const vision = await loadVision();
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_PATH);
      const options = (delegate: "GPU" | "CPU") => ({ baseOptions: { modelAssetPath: MODEL_PATH, delegate }, runningMode: mode, numFaces: 1 });
      let landmarker: FaceLandmarker;
      try {
        landmarker = await vision.FaceLandmarker.createFromOptions(fileset, options("GPU"));
      } catch {
        landmarker = await vision.FaceLandmarker.createFromOptions(fileset, options("CPU"));
      }
      currentMode = mode;
      return landmarker;
    })();
    instance.catch(() => {
      instance = null; // let a later attempt retry (for example after a network blip)
    });
  }
  const landmarker = await instance;
  if (currentMode !== mode) {
    await landmarker.setOptions({ runningMode: mode });
    currentMode = mode;
  }
  return landmarker;
}

// Fallback rings (MediaPipe 468-mesh), used only if the connection list cannot be walked.
const OUTER_LIPS = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const INNER_LIPS = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];

/** Walks FaceLandmarker.FACE_LANDMARKS_LIPS into two closed rings: the outer lip line and the inner mouth. */
export async function getLipRings(): Promise<{ outer: number[]; inner: number[] }> {
  if (lipRings) return lipRings;
  const vision = await loadVision();
  const neighbours = new Map<number, number[]>();
  for (const { start, end } of vision.FaceLandmarker.FACE_LANDMARKS_LIPS) {
    neighbours.set(start, [...(neighbours.get(start) ?? []), end]);
    neighbours.set(end, [...(neighbours.get(end) ?? []), start]);
  }
  const walk = (from: number): number[] => {
    const ring = [from];
    let previous = -1;
    let current = from;
    for (let guard = 0; guard < 64; guard += 1) {
      const next = (neighbours.get(current) ?? []).find((n) => n !== previous);
      if (next === undefined || next === from) break;
      ring.push(next);
      previous = current;
      current = next;
    }
    return ring;
  };
  const outer = walk(61);
  const inner = walk(78);
  lipRings = { outer: outer.length >= 16 ? outer : OUTER_LIPS, inner: inner.length >= 16 ? inner : INNER_LIPS };
  return lipRings;
}

// --- skin sampling ---------------------------------------------------------------------------------

/** Cheek and forehead points, away from eyes, brows, lips and hairline. */
export const SKIN_POINTS = [50, 101, 118, 280, 330, 347, 151, 9];

/** `note` is a dictionary key (app/lib/i18n) describing how reliable the reading is. */
export type SkinSample = { hex: string; confidence: number; brightness: number; note: string };

const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Median skin colour from small patches around the skin landmarks. Shadow and specular pixels are
 * dropped; confidence comes from how well the patches agree, the exposure, and how many patches were usable.
 */
export function sampleSkin(image: ImageData, landmarks: Landmarks): SkinSample | null {
  const { width, height, data } = image;
  const point = (index: number) => ({ x: landmarks[index].x * width, y: landmarks[index].y * height });
  if (landmarks.length < 455) return null;
  const faceWidth = Math.hypot(point(454).x - point(234).x, point(454).y - point(234).y);
  // A 7x7 patch on a ~250 px wide face, scaled with the face so large photos sample the same skin area.
  const radius = Math.max(3, Math.round(faceWidth * 0.014));
  const all: [number[], number[], number[]] = [[], [], []];
  const patches: [number, number, number][] = [];
  for (const index of SKIN_POINTS) {
    const { x: cx, y: cy } = point(index);
    const kept: [number[], number[], number[]] = [[], [], []];
    let seen = 0;
    for (let y = Math.round(cy) - radius; y <= Math.round(cy) + radius; y += 1) {
      for (let x = Math.round(cx) - radius; x <= Math.round(cx) + radius; x += 1) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        seen += 1;
        const offset = (y * width + x) * 4;
        const r = data[offset];
        const g = data[offset + 1];
        const b = data[offset + 2];
        const lum = luminance(r, g, b);
        if (lum < 35 || lum > 240 || Math.max(r, g, b) >= 250) continue; // shadow or specular highlight
        kept[0].push(r);
        kept[1].push(g);
        kept[2].push(b);
      }
    }
    if (!seen || kept[0].length < seen * 0.3) continue;
    patches.push([median(kept[0]), median(kept[1]), median(kept[2])]);
    for (let c = 0; c < 3; c += 1) all[c].push(...kept[c]);
  }
  if (patches.length < 3) return null;
  const rgb: [number, number, number] = [median(all[0]), median(all[1]), median(all[2])];
  const spread = median(patches.map((p) => Math.hypot(p[0] - rgb[0], p[1] - rgb[1], p[2] - rgb[2])));
  const brightness = luminance(...rgb);
  const agreement = clamp01(1 - spread / 45);
  const exposure = brightness < 85 ? clamp01((brightness - 35) / 50) : brightness > 205 ? clamp01((240 - brightness) / 35) : 1;
  const coverage = patches.length / SKIN_POINTS.length;
  const confidence = Math.max(0.05, Math.round(clamp01(agreement * exposure * (0.6 + 0.4 * coverage)) * 100) / 100);
  let note = "selfie_note_good";
  if (brightness < 85) note = "selfie_note_dim";
  else if (brightness > 205) note = "selfie_note_bright";
  else if (agreement < 0.6) note = "selfie_note_uneven";
  else if (confidence < 0.6) note = "selfie_note_fair";
  return { hex: rgbToHex(...rgb), confidence, brightness, note };
}

/** Live guidance for the face-oval overlay. `message` is a dictionary key (app/lib/i18n). */
export function faceGuidance(landmarks: Landmarks | null): { ready: boolean; message: string } {
  if (!landmarks || landmarks.length < 455) return { ready: false, message: "guide_looking" };
  const xs = [landmarks[234].x, landmarks[454].x];
  const width = Math.abs(xs[1] - xs[0]);
  const centreX = (xs[0] + xs[1]) / 2;
  const centreY = (landmarks[10].y + landmarks[152].y) / 2;
  if (width < 0.26) return { ready: false, message: "guide_closer" };
  if (width > 0.72) return { ready: false, message: "guide_back" };
  if (Math.abs(centreX - 0.5) > 0.14 || Math.abs(centreY - 0.5) > 0.16) return { ready: false, message: "guide_centre" };
  return { ready: true, message: "guide_ready" };
}
