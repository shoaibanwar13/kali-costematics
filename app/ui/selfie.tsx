"use client";

/**
 * Selfie capture for the Shade Passport. Loaded lazily (next/dynamic, no SSR) when a shopper picks
 * the selfie path; MediaPipe is a further dynamic import inside `lib/face`. The camera frame or the
 * uploaded photo is analysed in the browser and discarded: only the averaged skin colour is returned.
 */
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { liveCameraAllowed } from "../lib/embed";
import { cameraErrorMessage, cameraSupported, faceAnalysisSupported, faceGuidance, fileToCanvas, getFaceLandmarker, sampleSkin, videoTimestamp, type Landmarks, type SkinSample } from "../lib/face";
import { useStore } from "../lib/store";

type Props = {
  onResult: (sample: SkinSample) => void;
  onQuiz: () => void;
  /** Analyse this photo straight away instead of opening the camera. */
  initialFile?: File | null;
  /** App embed mode: native camera and photo inputs first, the live camera only where it can start, no quiz link. */
  embed?: boolean;
  /**
   * Another reading of the same frame (the Skin Check). It is given the pixels and the face landmarks instead of
   * the skin colour being sampled; it returns a dictionary key to show as the error, or null once it has taken
   * what it needs (`onResult` is then not called).
   */
  onFrame?: (image: ImageData, landmarks: Landmarks) => string | null;
  /** Dictionary keys that replace this capture's own wording, for a flow other than the Passport. */
  copy?: { privacyTitle?: string; privacyBody?: string; tipsTitle?: string; tips?: string[]; quiz?: string };
};

class AnalysisError extends Error {}

// Status keys (app/lib/i18n) for the busy states; the side panel compares against them.
const STARTING = "camera_starting";
const LOADING_MODEL = "selfie_loading_model";
const ANALYSING = "selfie_analysing";
const TIPS = ["selfie_tip_1", "selfie_tip_2", "selfie_tip_3", "selfie_tip_4"];

export default function SelfieCapture({ onResult, onQuiz, initialFile = null, embed = false, onFrame, copy }: Props) {
  const { t } = useStore();
  const cameraFileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const attemptRef = useRef(0);
  const guideRef = useRef("");

  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guide, setGuide] = useState<{ ready: boolean; message: string }>({ ready: false, message: "" });

  const stopCamera = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((trackItem) => trackItem.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    if (mountedRef.current) setLive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setError(null);
    if (!faceAnalysisSupported()) {
      setError(embed ? "selfie_unsupported_embed" : "selfie_unsupported");
      return;
    }
    if (embed ? !liveCameraAllowed() : !cameraSupported()) {
      setError(embed ? "selfie_no_camera_embed" : "selfie_no_camera");
      return;
    }
    const attempt = ++attemptRef.current;
    const current = () => mountedRef.current && attempt === attemptRef.current;
    setBusy(STARTING);
    const model = getFaceLandmarker("VIDEO");
    model.catch(() => undefined);
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
      } catch (err) {
        if (current()) setError(cameraErrorMessage(err));
        return;
      }
      if (!current()) {
        stream.getTracks().forEach((trackItem) => trackItem.stop());
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      if (!current()) return stopCamera();
      setLive(true);
      setBusy(LOADING_MODEL);
      let landmarker: Awaited<typeof model>;
      try {
        landmarker = await model;
      } catch {
        if (current()) setError(embed ? "selfie_model_failed_embed" : "selfie_model_failed");
        stopCamera();
        return;
      }
      if (!current()) return;
      setBusy(null);
      // Live guidance for the oval, a few times a second (it only needs to feel responsive).
      let last = 0;
      const tick = (now: number) => {
        if (now - last > 220 && video.readyState >= 2) {
          last = now;
          let landmarks: Landmarks | null = null;
          try {
            landmarks = landmarker.detectForVideo(video, videoTimestamp()).faceLandmarks[0] ?? null;
          } catch {
            landmarks = null;
          }
          const next = faceGuidance(landmarks);
          if (next.message !== guideRef.current) {
            guideRef.current = next.message;
            setGuide(next);
          }
        }
        frameRef.current = requestAnimationFrame(tick);
      };
      frameRef.current = requestAnimationFrame(tick);
    } catch (err) {
      stopCamera();
      if (current()) setError(cameraErrorMessage(err));
    } finally {
      if (current()) setBusy((value) => (value === STARTING ? null : value));
    }
  }, [embed, stopCamera]);

  /**
   * Samples a still frame. `mode` must match how the shared landmarker is currently running. Resolves to null
   * when `onFrame` took the frame instead.
   */
  const analyse = useCallback(
    async (canvas: HTMLCanvasElement, mode: "IMAGE" | "VIDEO") => {
      const landmarker = await getFaceLandmarker(mode);
      const result = mode === "VIDEO" ? landmarker.detectForVideo(canvas, videoTimestamp()) : landmarker.detect(canvas);
      const landmarks = result.faceLandmarks[0];
      if (!landmarks) throw new AnalysisError("selfie_no_face");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const image = ctx?.getImageData(0, 0, canvas.width, canvas.height);
      if (onFrame) {
        if (!image) throw new AnalysisError("selfie_photo_failed");
        // The reading takes a moment on the main thread: let "Analysing" paint first.
        await new Promise((resolve) => window.setTimeout(resolve, 40));
        const problem = onFrame(image, landmarks);
        if (problem) throw new AnalysisError(problem);
        return null;
      }
      const sample = image ? sampleSkin(image, landmarks) : null;
      if (!sample) throw new AnalysisError("selfie_no_skin");
      return sample;
    },
    [onFrame],
  );

  const analyseFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith("image/")) return setError("photo_not_image");
      attemptRef.current += 1; // cancels a camera start still in progress
      stopCamera();
      setError(null);
      setBusy(ANALYSING);
      try {
        const canvas = await fileToCanvas(file);
        const sample = await analyse(canvas, "IMAGE");
        if (mountedRef.current && sample) onResult(sample);
      } catch (err) {
        if (mountedRef.current) setError(err instanceof AnalysisError ? err.message : "selfie_photo_failed");
      } finally {
        if (mountedRef.current) setBusy(null);
      }
    },
    [analyse, onResult, stopCamera],
  );

  useEffect(() => {
    mountedRef.current = true;
    // A photo chosen on the start screen is analysed straight away; otherwise the camera opens.
    const timer = window.setTimeout(() => void (initialFile ? analyseFile(initialFile) : startCamera()), 0);
    return () => {
      mountedRef.current = false;
      window.clearTimeout(timer);
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per mount (and per chosen photo), not when callbacks change
  }, [initialFile]);

  const capture = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    setError(null);
    setBusy(ANALYSING);
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d", { willReadFrequently: true })?.drawImage(video, 0, 0);
    try {
      const sample = await analyse(canvas, "VIDEO");
      stopCamera();
      if (sample) onResult(sample);
    } catch (err) {
      setError(err instanceof AnalysisError ? err.message : "selfie_analysis_failed");
    } finally {
      if (mountedRef.current) setBusy(null);
    }
  };

  const upload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void analyseFile(file);
  };

  // In the app the live camera only works on a secure origin; elsewhere any browser with a camera API may try.
  const canRetryCamera = embed ? liveCameraAllowed() : cameraSupported();
  const photoBusy = Boolean(busy) && busy !== LOADING_MODEL;

  return (
    <div className="selfie">
      <div className="selfie__stage">
        <video ref={videoRef} className={live ? "selfie__video" : "selfie__video selfie__video--off"} playsInline muted aria-label={t("selfie_preview_label")} />
        <svg className={guide.ready ? "selfie__guide selfie__guide--ready" : "selfie__guide"} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <mask id="selfie-oval">
              <rect width="100" height="100" fill="white" />
              <ellipse cx="50" cy="50" rx="23" ry="33" fill="black" />
            </mask>
          </defs>
          <rect width="100" height="100" mask="url(#selfie-oval)" className="selfie__veil" />
          <ellipse cx="50" cy="50" rx="23" ry="33" className="selfie__oval" />
        </svg>
        {!live && (
          <div className="selfie__placeholder">
            {busy ? <span className="state-spinner" aria-hidden="true" /> : null}
            <p>{busy ? t(busy) : error ? t(embed ? "selfie_photo_placeholder" : "selfie_camera_unavailable") : t(embed && !initialFile ? "selfie_photo_placeholder" : "selfie_camera_placeholder")}</p>
          </div>
        )}
      </div>
      <div className="selfie__side">
        <p className="selfie__privacy">
          <b>{t(copy?.privacyTitle ?? "selfie_privacy_title")}</b> {t(copy?.privacyBody ?? "selfie_privacy_body")}
        </p>
        <p className="selfie__guide-text" role="status" aria-live="polite">
          {busy ? t(busy) : live ? t(guide.message || "guide_looking") : ""}
        </p>
        {error && (
          <p className="form-message form-message--error" role="alert">
            {t(error)}
          </p>
        )}
        <h3 className="selfie__tips-title">{t(copy?.tipsTitle ?? "selfie_tips_title")}</h3>
        <ul className="selfie__tips">
          {(copy?.tips ?? TIPS).map((tip) => (
            <li key={tip}>{t(tip)}</li>
          ))}
        </ul>
        <div className="selfie__actions">
          {(live || canRetryCamera) && (
            <button className={embed && !live ? "button button--light-line" : "button button--dark"} onClick={capture} disabled={!live || Boolean(busy)}>
              {t("selfie_capture")} <span>●</span>
            </button>
          )}
          {embed && (
            <>
              {/* capture="user" opens the phone's own front camera, which works inside the app's WebView. */}
              <button className="button button--dark" onClick={() => cameraFileRef.current?.click()} disabled={photoBusy}>
                {t("photo_take")} <span>↗</span>
              </button>
              <input ref={cameraFileRef} className="sr-only" type="file" accept="image/*" capture="user" onChange={upload} tabIndex={-1} aria-hidden="true" />
            </>
          )}
          {!live && canRetryCamera && (
            <button className="text-link" onClick={() => void startCamera()} disabled={Boolean(busy)}>
              {t(embed ? "selfie_live_camera" : "selfie_camera_again")}
            </button>
          )}
          <button className="text-link" onClick={() => fileRef.current?.click()} disabled={photoBusy}>
            {t(embed ? "photo_choose" : "selfie_upload_instead")}
          </button>
          <input ref={fileRef} className="sr-only" type="file" accept="image/*" onChange={upload} tabIndex={-1} aria-hidden="true" />
          {(!embed || copy?.quiz) && (
            <button className="text-link" onClick={onQuiz}>
              {t(copy?.quiz ?? "selfie_quiz_link")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
