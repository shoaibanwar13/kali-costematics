/**
 * One try-on session: a camera stream or a photo, the face tracker, the mask generator and the GPU renderer,
 * driven by a requestAnimationFrame loop that never touches React. The UI talks to it through methods
 * (setLook, setSplit, startCamera, usePhoto, capture, destroy) and hears back only through `onStatus`,
 * which fires when something the shopper should see changes, never per frame.
 *
 * Privacy: frames go from the <video> element to a GPU texture and to the on-device landmarker. Nothing is
 * uploaded or recorded. `destroy()` stops every camera track, the render loop and the GPU context.
 *
 * Threading: MediaPipe's GPU delegate needs a WebGL context on the thread that owns the <video>, so tracking
 * runs on the main thread. It is cheap enough there (a few ms per frame on its GPU path); only the small
 * sampling canvas reads pixels back, and only every 15th frame.
 */
import { cameraErrorMessage, cameraSupported, faceAnalysisSupported, faceGuidance, fileToCanvas, sampleSkin } from "../face";
import { FaceDetectionEngine, lipRings } from "./FaceDetectionEngine";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { EYES, FACE_OVAL, LIPS_INNER, LIPS_OUTER } from "./FaceLandmarkMapper";

type Landmark = NormalizedLandmark;
import { categoriesOf, encodeLook, type LayerUniforms } from "./MakeupRenderer";
import { MASK_COUNT, MASK_SIGMA, MaskGenerator } from "./MaskGenerator";
import { PerformanceMonitor } from "./PerformanceMonitor";
import { hexToRgb } from "./ProductMapper";
import type { DebugStats, FaceState, LayerOptions, LookLayer, MakeupCategory, SessionStatus } from "./types";
import { WebGLRenderer, WebGLUnavailableError } from "./WebGLRenderer";

const MAX_PHOTO_EDGE = 1600;
const STABLE_FRAMES = 10;
const SAMPLE_EVERY = 15;

type Source = { kind: "camera"; video: HTMLVideoElement } | { kind: "photo"; image: HTMLCanvasElement; landmarks: Landmark[]; faces: number };

export type SessionOptions = {
  canvas: HTMLCanvasElement;
  video: HTMLVideoElement;
  /** A 2D canvas laid over the output; only used in debug mode. */
  debugCanvas?: HTMLCanvasElement | null;
  debug?: boolean;
  onStatus: (status: SessionStatus) => void;
  onDebug?: (stats: DebugStats) => void;
};

const linear = (value: number) => Math.pow(Math.max(0, value) / 255, 2.2);
const lumaLinear = (rgb: [number, number, number]) => 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);

export class TryOnSession {
  private renderer: WebGLRenderer | null = null;
  private masks: MaskGenerator | null = null;
  private detector = new FaceDetectionEngine();
  private perf = new PerformanceMonitor();
  private rings: { outer: number[]; inner: number[] } = { outer: LIPS_OUTER, inner: LIPS_INNER };
  private layers: LookLayer[] = [];
  private uniforms: LayerUniforms = encodeLook([]);
  private categories = new Set<MakeupCategory>();
  private layerOptions: Partial<Record<MakeupCategory, LayerOptions>> = {};
  private split = 0;
  /** Set when the look or split changes, so the loop redraws even if no new video frame has arrived. */
  private dirty = false;
  private source: Source | null = null;
  private stream: MediaStream | null = null;
  private frameId: number | null = null;
  private attempt = 0;
  private destroyed = false;
  private landmarks: Landmark[] | null = null;
  private faces = 0;
  private stable = 0;
  private lost = 0;
  private frameCount = 0;
  private lastVideoTime = -1;
  // Masks at up to 768 px keep a thin liner and single lashes crisp; slow devices drop to 448.
  private maskEdge = 768;
  private skin: [number, number, number] = [0.45, 0.3, 0.22];
  private lipLum = 0.08;
  private sampler: CanvasRenderingContext2D | null = null;
  private status: SessionStatus = { phase: "idle", face: "searching", guide: null, lowLight: false, slowDevice: false, error: null, facing: "user", canSwitchCamera: false };

  constructor(private options: SessionOptions) {
    try {
      this.renderer = new WebGLRenderer(options.canvas, MASK_COUNT);
      this.masks = new MaskGenerator();
      options.canvas.addEventListener("webglcontextlost", this.onContextLost);
    } catch (error) {
      // A shader or driver failure is a bug worth seeing in development; shoppers get the plain message.
      if (process.env.NODE_ENV !== "production") console.error("[try-on] renderer failed to start", error);
      this.emit({ phase: "error", error: error instanceof WebGLUnavailableError ? "tryon_webgl" : "tryon_unsupported" });
    }
    if (!faceAnalysisSupported()) this.emit({ phase: "error", error: "tryon_unsupported" });
    const sampler = document.createElement("canvas");
    this.sampler = sampler.getContext("2d", { willReadFrequently: true });
    void lipRings().then((rings) => (this.rings = rings)).catch(() => undefined);
  }

  get ready(): boolean {
    return Boolean(this.renderer) && !this.destroyed;
  }

  private onContextLost = (event: Event) => {
    event.preventDefault();
    this.stopLoop();
    this.emit({ phase: "error", error: "tryon_webgl_lost" });
  };

  private emit(patch: Partial<SessionStatus>) {
    const next = { ...this.status, ...patch };
    if (JSON.stringify(next) === JSON.stringify(this.status)) return;
    this.status = next;
    this.options.onStatus(next);
  }

  // ---- inputs ---------------------------------------------------------------------------------------

  async startCamera(facing: "user" | "environment" = this.status.facing): Promise<void> {
    if (!this.renderer || this.destroyed) return;
    if (!cameraSupported()) return this.emit({ phase: "error", error: "tryon_no_camera" });
    const attempt = ++this.attempt;
    const current = () => !this.destroyed && attempt === this.attempt;
    this.stopCamera();
    this.emit({ phase: "loading", error: null, facing });
    const model = this.detector.load("VIDEO");
    model.catch(() => undefined);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
        audio: false,
      });
    } catch (error) {
      if (current()) this.emit({ phase: "error", error: cameraErrorMessage(error) });
      return;
    }
    if (!current()) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.stream = stream;
    try {
      await model;
    } catch (error) {
      if (process.env.NODE_ENV !== "production") console.error("[try-on] face model failed to load", error);
      this.stopCamera();
      if (current()) this.emit({ phase: "error", error: "tryon_load_failed" });
      return;
    }
    const video = this.options.video;
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    try {
      await video.play();
    } catch (error) {
      this.stopCamera();
      if (current()) this.emit({ phase: "error", error: cameraErrorMessage(error) });
      return;
    }
    if (!current()) return this.stopCamera();
    // The actual facing mode (a laptop has one camera whatever we asked for).
    const actual = stream.getVideoTracks()[0]?.getSettings().facingMode;
    const resolvedFacing = actual === "environment" ? "environment" : actual === "user" ? "user" : facing;
    let canSwitch = false;
    try {
      canSwitch = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "videoinput").length > 1;
    } catch {
      canSwitch = false;
    }
    this.source = { kind: "camera", video };
    this.detector.resetTracking();
    this.resetTracking();
    this.emit({ phase: "camera", facing: resolvedFacing, canSwitchCamera: canSwitch, error: null, face: "searching", guide: "guide_looking" });
    this.startLoop();
  }

  switchCamera(): Promise<void> {
    return this.startCamera(this.status.facing === "user" ? "environment" : "user");
  }

  /** A selfie from disk or the phone's own camera app. Nothing leaves the device. */
  async usePhoto(file: File): Promise<void> {
    if (!this.renderer || this.destroyed) return;
    if (!file.type.startsWith("image/")) return this.emit({ error: "photo_not_image" });
    const attempt = ++this.attempt;
    const current = () => !this.destroyed && attempt === this.attempt;
    const previous = this.status.phase;
    this.stopCamera();
    this.emit({ phase: "loading", error: null });
    let image: HTMLCanvasElement;
    try {
      image = await fileToCanvas(file, MAX_PHOTO_EDGE);
      await this.detector.load("IMAGE");
    } catch (error) {
      if (process.env.NODE_ENV !== "production") console.error("[try-on] photo or model failed to load", error);
      if (current()) this.emit({ phase: previous === "photo" ? "photo" : "idle", error: "tryon_photo_failed" });
      return;
    }
    if (!current()) return;
    const detection = this.detector.detectImage(image);
    if (!detection.landmarks) {
      // Keep whatever was showing; just say why this photo cannot be used.
      this.emit({ phase: this.source?.kind === "photo" ? "photo" : "idle", error: "tryon_no_face", face: "none" });
      return;
    }
    this.source = { kind: "photo", image, landmarks: detection.landmarks, faces: detection.faces };
    this.landmarks = detection.landmarks;
    this.faces = detection.faces;
    this.sample(image, detection.landmarks);
    this.emit({
      phase: "photo",
      face: detection.faces > 1 ? "multiple" : "one",
      guide: null,
      error: detection.faces > 1 ? "tryon_multiple_faces" : null,
      canSwitchCamera: false,
    });
    this.renderPhoto();
  }

  // ---- look -------------------------------------------------------------------------------------------

  setLook(layers: LookLayer[]) {
    this.layers = layers;
    this.uniforms = encodeLook(layers);
    this.categories = categoriesOf(layers);
    this.layerOptions = Object.fromEntries(layers.map((layer) => [layer.product.category, layer.options]));
    this.dirty = true;
    if (this.source?.kind === "photo") this.renderPhoto();
  }

  /** 0 = the whole image shows the makeup; 0.4 = the left 40% shows the original ("before"). */
  setSplit(value: number) {
    this.split = Math.min(1, Math.max(0, value));
    this.dirty = true;
    if (this.source?.kind === "photo") this.renderPhoto();
  }

  /** The finished look as a PNG, always the full "after" image regardless of the before/after split. */
  capture(): Promise<Blob | null> {
    const split = this.split;
    this.split = 0;
    if (this.source?.kind === "photo") this.renderPhoto();
    else if (this.source?.kind === "camera") {
      // Analyse the exact frame being saved so the saved look is aligned even on a slow device.
      const video = this.source.video;
      this.prepareFrame(video, video.videoWidth, video.videoHeight);
      const detection = this.detector.detectVideo(video);
      if (detection.landmarks) this.landmarks = detection.landmarks;
      this.lastVideoTime = video.currentTime;
      this.renderFrame(video, video.videoWidth, video.videoHeight, true, true);
    }
    this.split = split;
    return new Promise((resolve) => {
      // toBlob reads the drawing buffer as it is now, before the next frame replaces it.
      this.options.canvas.toBlob((blob) => {
        if (this.source?.kind === "photo") this.renderPhoto();
        resolve(blob);
      }, "image/png");
    });
  }

  // ---- loop -------------------------------------------------------------------------------------------

  private startLoop() {
    this.stopLoop();
    this.perf.reset();
    const tick = (now: number) => {
      this.frameId = requestAnimationFrame(tick);
      this.perf.tick(now);
      const source = this.source;
      if (!source || source.kind !== "camera") return;
      const video = source.video;
      if (video.readyState < 2 || !video.videoWidth) return;
      const fresh = video.currentTime !== this.lastVideoTime;
      let detectMs = 0;
      // A video frame is only ever shown together with the landmarks detected on that same frame, so makeup
      // cannot trail the face. On a slow device every other frame is analysed and shown (the display rate
      // halves, alignment never degrades); between them the canvas keeps the last synced frame.
      const analyse = fresh && (!this.status.slowDevice || this.frameCount % 2 === 0);
      if (analyse) {
        this.lastVideoTime = video.currentTime;
        // Grab the frame for display first, then detect: both copies are taken microseconds apart, so they are
        // the same video frame. (Uploading after detection would pick up a newer frame on slow detectors,
        // since the video keeps decoding while the landmarker runs, and makeup would trail the face.)
        this.prepareFrame(video, video.videoWidth, video.videoHeight);
        const detection = this.detector.detectVideo(video);
        detectMs = detection.ms;
        this.landmarks = detection.landmarks;
        this.faces = detection.faces;
        this.trackFace();
      }
      this.frameCount += 1;
      if (!analyse && !this.dirty) return;
      this.dirty = false;
      if (this.landmarks && this.frameCount % SAMPLE_EVERY === 0) this.sample(video, this.landmarks);
      else if (!this.landmarks && this.frameCount % (SAMPLE_EVERY * 2) === 0) this.sample(video, null);
      const start = performance.now();
      // Between analyses (a look or split change) redraw the last synced frame, never a newer unanalysed one.
      this.renderFrame(video, video.videoWidth, video.videoHeight, true, analyse || this.lastVideoTime >= 0);
      this.perf.sample(detectMs, performance.now() - start);
      if (this.perf.isSlow(now) && !this.status.slowDevice) {
        this.maskEdge = 448;
        this.emit({ slowDevice: true });
      }
      if (this.options.debug) this.debug(video.videoWidth, video.videoHeight, true);
    };
    this.frameId = requestAnimationFrame(tick);
  }

  private stopLoop() {
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;
  }

  private stopCamera() {
    this.stopLoop();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    if (this.options.video.srcObject) this.options.video.srcObject = null;
    if (this.source?.kind === "camera") this.source = null;
  }

  private resetTracking() {
    this.landmarks = null;
    this.faces = 0;
    this.stable = 0;
    this.lost = 0;
    this.lastVideoTime = -1;
  }

  /** Face state and the positioning guide. The guide stays until the face has been steady for a moment. */
  private multiFrames = 0;

  private trackFace() {
    // A second face must persist for ~a third of a second before the shopper is told: single-frame false
    // detections (a pattern in the background, a rotating edge) should never flash a warning.
    this.multiFrames = this.faces > 1 ? this.multiFrames + 1 : 0;
    const multiple = this.multiFrames >= 8;
    const face: FaceState = multiple ? "multiple" : this.faces >= 1 ? "one" : this.stable ? "none" : "searching";
    if (this.landmarks) {
      this.lost = 0;
      const guidance = faceGuidance(this.landmarks);
      if (this.status.guide === null) {
        // Once found, the guide only returns if the face is lost for a while.
        this.emit({ face, error: multiple ? "tryon_multiple_faces" : null });
        return;
      }
      this.stable = guidance.ready ? this.stable + 1 : 0;
      this.emit({ face, guide: this.stable >= STABLE_FRAMES ? null : guidance.message, error: multiple ? "tryon_multiple_faces" : null });
    } else {
      this.lost += 1;
      this.stable = 0;
      if (this.lost > 45) this.emit({ face, guide: "guide_looking", error: null });
      else this.emit({ face });
    }
  }

  /** Skin tone, lip luminance and scene brightness from a small copy of the frame. */
  private sample(source: CanvasImageSource & { width?: number; height?: number; videoWidth?: number; videoHeight?: number }, landmarks: Landmark[] | null) {
    const context = this.sampler;
    if (!context) return;
    const sourceWidth = (source as HTMLVideoElement).videoWidth || (source as HTMLCanvasElement).width;
    const sourceHeight = (source as HTMLVideoElement).videoHeight || (source as HTMLCanvasElement).height;
    if (!sourceWidth || !sourceHeight) return;
    const width = 240;
    const height = Math.max(1, Math.round((sourceHeight / sourceWidth) * width));
    if (context.canvas.width !== width || context.canvas.height !== height) {
      context.canvas.width = width;
      context.canvas.height = height;
    }
    context.drawImage(source, 0, 0, width, height);
    const image = context.getImageData(0, 0, width, height);
    if (!landmarks) {
      let sum = 0;
      for (let i = 0; i < image.data.length; i += 16) sum += 0.2126 * image.data[i] + 0.7152 * image.data[i + 1] + 0.0722 * image.data[i + 2];
      const mean = sum / (image.data.length / 16);
      this.emit({ lowLight: mean < 45 });
      return;
    }
    const skin = sampleSkin(image, landmarks);
    if (skin) {
      const rgb = hexToRgb(skin.hex);
      const next: [number, number, number] = [linear(rgb[0]), linear(rgb[1]), linear(rgb[2])];
      // Ease toward new readings so lighting flicker does not pump the complexion layers.
      this.skin = this.skin.map((value, i) => value * 0.6 + next[i] * 0.4) as [number, number, number];
      this.emit({ lowLight: skin.brightness < 70 });
    }
    // Lip luminance: the median over points midway between the outer and inner lip lines.
    const values: number[] = [];
    for (let i = 0; i < LIPS_OUTER.length; i += 1) {
      if (i % 10 === 0) continue; // skip the mouth corners
      const a = landmarks[LIPS_OUTER[i]];
      const b = landmarks[LIPS_INNER[i]];
      if (!a || !b) continue;
      const x = Math.round(((a.x + b.x) / 2) * width);
      const y = Math.round(((a.y + b.y) / 2) * height);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const o = (y * width + x) * 4;
      values.push(lumaLinear([image.data[o], image.data[o + 1], image.data[o + 2]]));
    }
    if (values.length >= 6) {
      values.sort((p, q) => p - q);
      const median = values[values.length >> 1];
      this.lipLum = this.lipLum * 0.6 + Math.max(0.005, median) * 0.4;
    }
  }

  // ---- rendering --------------------------------------------------------------------------------------

  private renderPhoto() {
    const source = this.source;
    if (source?.kind !== "photo") return;
    this.landmarks = source.landmarks;
    this.renderFrame(source.image, source.image.width, source.image.height, false);
    if (this.options.debug) this.debug(source.image.width, source.image.height, false);
  }

  /** Sizes the targets and uploads the frame texture. */
  private prepareFrame(frame: TexImageSource, width: number, height: number) {
    const renderer = this.renderer;
    const masks = this.masks;
    if (!renderer || !masks || renderer.lost) return;
    masks.resize(width, height, this.maskEdge);
    renderer.resize(width, height, masks.width, masks.height);
    renderer.uploadFrame(frame);
  }

  /** `uploaded`: the frame texture already holds the frame the current landmarks were detected on. */
  private renderFrame(frame: TexImageSource, width: number, height: number, mirrorIfSelfie: boolean, uploaded = false) {
    const renderer = this.renderer;
    const masks = this.masks;
    if (!renderer || !masks || renderer.lost) return;
    const mirror = mirrorIfSelfie && this.source?.kind === "camera" && this.status.facing === "user";
    if (!uploaded) this.prepareFrame(frame, width, height);
    const landmarks = this.landmarks;
    const hasFace = Boolean(landmarks) && this.uniforms.count > 0;
    let eyeR: [number, number, number, number] = [0, 0, 0, 0];
    let eyeL: [number, number, number, number] = [0, 0, 0, 0];
    if (hasFace && landmarks) {
      const fwMask = masks.draw(landmarks, this.rings, { categories: this.categories, options: this.layerOptions });
      renderer.uploadMasks(masks.canvases, MASK_SIGMA.map((sigma) => sigma * fwMask));
      const fwLow = (fwMask / masks.width) * (width / 4);
      renderer.buildLowPass(fwLow * 0.035);
      const corner = (index: number) => [landmarks[index]?.x ?? 0, landmarks[index]?.y ?? 0];
      eyeR = [...corner(EYES[0].inner), ...corner(EYES[0].outer)] as [number, number, number, number];
      eyeL = [...corner(EYES[1].inner), ...corner(EYES[1].outer)] as [number, number, number, number];
    }
    renderer.render({ hasFace, mirror, split: this.split, skin: this.skin, lipLum: this.lipLum, eyeR, eyeL, ...this.uniforms });
  }

  /** Development overlay: landmarks, lip / eye / face polygons, FPS and timings. Never on in production. */
  private debug(width: number, height: number, allowMirror: boolean) {
    const canvas = this.options.debugCanvas;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.clearRect(0, 0, width, height);
    const landmarks = this.landmarks;
    const mirror = allowMirror && this.status.facing === "user";
    context.save();
    if (mirror) {
      context.translate(width, 0);
      context.scale(-1, 1);
    }
    if (landmarks) {
      context.fillStyle = "rgba(0,255,170,0.8)";
      for (const point of landmarks) context.fillRect(point.x * width - 1, point.y * height - 1, 2, 2);
      const outline = (indices: number[], colour: string) => {
        context.strokeStyle = colour;
        context.lineWidth = 1.5;
        context.beginPath();
        indices.forEach((index, i) => {
          const point = landmarks[index];
          if (!point) return;
          if (i === 0) context.moveTo(point.x * width, point.y * height);
          else context.lineTo(point.x * width, point.y * height);
        });
        context.closePath();
        context.stroke();
      };
      outline(FACE_OVAL, "rgba(255,255,0,0.9)");
      outline(this.rings.outer, "rgba(255,40,120,1)");
      outline(this.rings.inner, "rgba(255,160,40,1)");
      for (const eye of EYES) outline([...eye.upper, ...[...eye.lower].reverse()], "rgba(60,180,255,1)");
    }
    context.restore();
    context.fillStyle = "rgba(0,0,0,0.6)";
    context.fillRect(8, 8, 220, 92);
    context.fillStyle = "#fff";
    context.font = "13px monospace";
    const lines = [
      `fps ${this.perf.fps.toFixed(1)}`,
      `detect ${this.perf.detectMs.toFixed(1)} ms  render ${this.perf.renderMs.toFixed(1)} ms`,
      `faces ${this.faces}  landmarks ${landmarks?.length ?? 0}`,
      `skin L ${(0.2126 * this.skin[0] + 0.7152 * this.skin[1] + 0.0722 * this.skin[2]).toFixed(3)}  lip L ${this.lipLum.toFixed(3)}`,
      `layers ${this.uniforms.count}  masks ${this.masks?.width}x${this.masks?.height}`,
    ];
    lines.forEach((line, i) => context.fillText(line, 16, 26 + i * 16));
    this.options.onDebug?.({ fps: this.perf.fps, detectMs: this.perf.detectMs, renderMs: this.perf.renderMs, faces: this.faces, landmarks: landmarks?.length ?? 0, presence: this.faces ? 1 : 0 });
  }

  destroy() {
    this.destroyed = true;
    this.attempt += 1;
    this.stopCamera();
    this.source = null;
    this.options.canvas.removeEventListener("webglcontextlost", this.onContextLost);
    this.renderer?.dispose();
    this.renderer = null;
  }
}
