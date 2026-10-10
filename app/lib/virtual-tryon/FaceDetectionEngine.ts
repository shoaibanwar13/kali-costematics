/**
 * Face detection and landmark tracking with MediaPipe Face Landmarker, entirely in the browser.
 *
 * Privacy: the model and its WebAssembly runtime are served from this site (/models, /mediapipe) and every
 * frame is analysed locally. No image, frame or landmark ever leaves the device.
 *
 * Accuracy: raw landmarks jitter by a pixel or two between frames, which makes painted edges shimmer. Each
 * coordinate runs through a One-Euro filter: heavy smoothing when the face is still, almost none when it moves
 * fast, so makeup neither trembles nor lags behind a turn of the head, a blink or a smile.
 */
import type { FaceLandmarker, FaceLandmarkerResult, NormalizedLandmark } from "@mediapipe/tasks-vision";

type Landmark = NormalizedLandmark;

const WASM_PATH = "/mediapipe/wasm";
const MODEL_PATH = "/models/face_landmarker.task";

export type Detection = {
  /** Smoothed landmarks of the primary face, normalised 0-1, or null. */
  landmarks: Landmark[] | null;
  /** How many faces were found (the engine asks for up to two so it can warn about a second face). */
  faces: number;
  /** Detection time for this frame in ms. */
  ms: number;
};

type Mode = "IMAGE" | "VIDEO";

/** One-Euro filter (Casiez et al. 2012) for one scalar. */
class OneEuro {
  private x: number | null = null;
  private dx = 0;
  private t = 0;
  constructor(
    private minCutoff: number,
    private beta: number,
    private dCutoff = 1,
  ) {}
  private static alpha(cutoff: number, dt: number) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
  filter(value: number, time: number): number {
    if (this.x === null) {
      this.x = value;
      this.t = time;
      return value;
    }
    const dt = Math.max(1e-3, (time - this.t) / 1000);
    this.t = time;
    const rawDx = (value - this.x) / dt;
    this.dx += OneEuro.alpha(this.dCutoff, dt) * (rawDx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.alpha(cutoff, dt) * (value - this.x);
    return this.x;
  }
  reset() {
    this.x = null;
    this.dx = 0;
  }
}

class LandmarkSmoother {
  private filters: OneEuro[] = [];
  // Tuned on normalised coordinates at 30-60 fps: ~1 Hz floor removes jitter, beta lets fast motion through.
  constructor(
    private minCutoff = 1.2,
    private beta = 40,
  ) {}
  smooth(points: Landmark[], time: number): Landmark[] {
    if (this.filters.length !== points.length * 2) {
      this.filters = Array.from({ length: points.length * 2 }, () => new OneEuro(this.minCutoff, this.beta));
    }
    return points.map((point, i) => ({ ...point, x: this.filters[i * 2].filter(point.x, time), y: this.filters[i * 2 + 1].filter(point.y, time) }));
  }
  reset() {
    this.filters.forEach((filter) => filter.reset());
  }
}

let shared: Promise<FaceLandmarker> | null = null;
let sharedMode: Mode = "VIDEO";

async function createLandmarker(mode: Mode): Promise<FaceLandmarker> {
  const vision = await import("@mediapipe/tasks-vision");
  const fileset = await vision.FilesetResolver.forVisionTasks(WASM_PATH);
  const options = (delegate: "GPU" | "CPU") => ({
    baseOptions: { modelAssetPath: MODEL_PATH, delegate },
    runningMode: mode,
    numFaces: 2,
    minFaceDetectionConfidence: 0.5,
    minFacePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
    outputFaceBlendshapes: false,
  });
  try {
    return await vision.FaceLandmarker.createFromOptions(fileset, options("GPU"));
  } catch {
    // No WebGL for MediaPipe's GPU delegate (or a driver refuses it): the CPU path is slower but works.
    return vision.FaceLandmarker.createFromOptions(fileset, options("CPU"));
  }
}

/** The lip rings walked from MediaPipe's own lip connections (falls back to the canonical lists). */
export async function lipRings(): Promise<{ outer: number[]; inner: number[] }> {
  const { getLipRings } = await import("../face");
  return getLipRings();
}

export class FaceDetectionEngine {
  private landmarker: FaceLandmarker | null = null;
  private smoother = new LandmarkSmoother();
  private lastTimestamp = 0;

  /** Loads (once per page) and switches the shared landmarker to the requested mode. */
  async load(mode: Mode): Promise<void> {
    if (!shared) {
      sharedMode = mode;
      shared = createLandmarker(mode);
      shared.catch(() => {
        shared = null; // a later attempt may succeed (network blip while fetching the model)
      });
    }
    this.landmarker = await shared;
    if (sharedMode !== mode) {
      await this.landmarker.setOptions({ runningMode: mode });
      sharedMode = mode;
    }
    this.smoother.reset();
  }

  private pick(result: FaceLandmarkerResult): { primary: Landmark[] | null; faces: number } {
    const faces = result.faceLandmarks ?? [];
    if (!faces.length) return { primary: null, faces: 0 };
    // With two faces the larger (nearer) one is primary; the UI still asks for a single face.
    const size = (face: Landmark[]) => Math.abs((face[454]?.x ?? 0) - (face[234]?.x ?? 0));
    const primary = faces.reduce((best, face) => (size(face) > size(best) ? face : best), faces[0]);
    return { primary, faces: faces.length };
  }

  /** One camera frame. Timestamps must strictly increase for MediaPipe's tracker. */
  detectVideo(video: HTMLVideoElement): Detection {
    if (!this.landmarker) return { landmarks: null, faces: 0, ms: 0 };
    const start = performance.now();
    const timestamp = start > this.lastTimestamp ? start : this.lastTimestamp + 0.01;
    this.lastTimestamp = timestamp;
    let result: FaceLandmarkerResult;
    try {
      result = this.landmarker.detectForVideo(video, timestamp);
    } catch {
      return { landmarks: null, faces: 0, ms: performance.now() - start };
    }
    const { primary, faces } = this.pick(result);
    if (!primary) this.smoother.reset();
    return { landmarks: primary ? this.smoother.smooth(primary, timestamp) : null, faces, ms: performance.now() - start };
  }

  /** A still photo: no smoothing (there is only one frame). */
  detectImage(image: HTMLCanvasElement | HTMLImageElement): Detection {
    if (!this.landmarker) return { landmarks: null, faces: 0, ms: 0 };
    const start = performance.now();
    const { primary, faces } = this.pick(this.landmarker.detect(image));
    return { landmarks: primary, faces, ms: performance.now() - start };
  }

  resetTracking() {
    this.smoother.reset();
  }
}
