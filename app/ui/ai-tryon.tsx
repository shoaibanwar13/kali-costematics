"use client";

/**
 * The AI try-on for bags and jewellery. Unlike the live makeup try-on (app/ui/virtual-tryon, camera and WebGL in
 * the browser), this one works from a single photo: the shopper picks or takes a picture, agrees to it being
 * sent to the store's AI partner (Leonardo AI), and the API returns a picture of her wearing the piece. The
 * photo is only relayed, never stored by the store; results are deleted after `keep_days` days, or at once with
 * Delete.
 *
 * States: getting the settings, then one of sign-in / daily limit / unavailable, or the photo step
 * (tip, photo, consent), generating (polling every 2.5 s, up to three minutes), the result (before/after,
 * download, share, delete, add to bag) and a failure with a retry. Closing the dialog stops the polling.
 */
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { anonymousId, track } from "../lib/analytics";
import { api, ApiError, mediaUrl, type AiTryOnJob, type ProductDetail, type Variant } from "../lib/api";
import { useApi, useStore, type Translate } from "../lib/store";
import { useModalFocus } from "./dialog";
import { ErrorState, Loading } from "./shared";
import "./ai-tryon.css";

const POLL_MS = 2500;
/** Generation usually takes 10 to 40 seconds; after this long the shopper is told to try again. */
const TIMEOUT_MS = 3 * 60 * 1000;
/** Consecutive status checks that may fail (a train tunnel) before giving up. */
const MAX_MISSES = 4;
/** Phone cameras produce 10 MB+ photos; a 2048 px JPEG uploads in a moment and is all the AI needs. */
const MAX_EDGE = 2048;
const KEEP_ORIGINAL_BYTES = 4 * 1024 * 1024;
const VISITOR_KEY = "kali.tryonVisitor";
/** What the rear camera photographs better than the selfie camera: hands, feet and a full outfit. */
const REAR_CAMERA = new Set(["bag", "ring", "bracelet", "anklet"]);

type Photo = { blob: Blob; name: string; url: string };
type Stage = "sending" | "queued" | "running";
type Phase =
  | { name: "compose" }
  | { name: "working"; stage: Stage; startedAt: number }
  | { name: "result"; job: AiTryOnJob; url: string }
  | { name: "failed"; message: string };
/** What stops a shopper before the photo step, learned from an answer to starting a try-on. */
type Blocked = { kind: "signin" | "limit" | "unavailable"; message: string } | null;
type Session = { cancelled: boolean; timer: ReturnType<typeof setTimeout> | null; controller: AbortController; id?: string };

let fallbackVisitor: string | null = null;
/**
 * Who a guest is for the daily limit: the analytics id, or (analytics off, Do Not Track) an id kept only for
 * this. Signed-in shoppers are counted by their account instead.
 */
function visitorId(): string {
  const anonymous = anonymousId();
  if (anonymous) return anonymous;
  if (fallbackVisitor) return fallbackVisitor;
  const fresh = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    fallbackVisitor = window.localStorage.getItem(VISITOR_KEY);
    if (!fallbackVisitor) {
      fallbackVisitor = fresh;
      window.localStorage.setItem(VISITOR_KEY, fresh);
    }
  } catch {
    fallbackVisitor = fresh; // private mode: the id lasts for this visit
  }
  return fallbackVisitor;
}

/**
 * The photo as it is uploaded and previewed: turned upright, and scaled down to MAX_EDGE as a JPEG when it is
 * large. A file the browser cannot decode is rejected here, before anything is sent.
 */
async function preparePhoto(file: File): Promise<{ blob: Blob; name: string }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    if (longest <= MAX_EDGE && file.size <= KEEP_ORIGINAL_BYTES && /^image\/(jpeg|png)$/.test(file.type)) return { blob: file, name: file.name || "photo.jpg" };
    const scale = Math.min(1, MAX_EDGE / longest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return { blob: file, name: file.name || "photo.jpg" };
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return blob ? { blob, name: "photo.jpg" } : { blob: file, name: file.name || "photo.jpg" };
  } finally {
    bitmap.close();
  }
}

/** "7 days", with the Arabic forms for one, two, a few and many. */
function period(days: number, t: Translate): string {
  if (days === 1) return t("ai_period_one");
  if (days === 2) return t("ai_period_two");
  return t(days <= 10 ? "ai_period_few" : "ai_period_many", { days });
}

/** Reassuring copy for the wait: what the server says it is doing, then what a retoucher would be doing by now. */
function stageKey(stage: Stage, seconds: number): string {
  if (stage === "sending") return "ai_stage_sending";
  if (stage === "queued" && seconds < 8) return "ai_stage_queued";
  if (seconds < 14) return "ai_stage_placing";
  if (seconds < 28) return "ai_stage_light";
  if (seconds < 50) return "ai_stage_finishing";
  return "ai_stage_long";
}

export default function AiTryOn({
  product,
  variant,
  option,
  soldOut,
  price,
  onAdd,
  onClose,
}: {
  product: ProductDetail;
  /** The chosen colour or size (its photo is the one tried on). */
  variant?: Variant;
  /** "Colour: Gold" / "Size: 2.6", shown under the name. */
  option: string | null;
  soldOut: boolean;
  /** The chosen option's price, formatted. */
  price: string;
  /** Adds one of the chosen colour or size to the bag; resolves false when it could not. */
  onAdd: () => Promise<boolean>;
  onClose: () => void;
}) {
  const { t, user, ready, locale } = useStore();
  const titleId = useId();
  const consentId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const consentBox = useRef<HTMLInputElement>(null);
  const run = useRef<Session | null>(null);
  useModalFocus(dialog, onClose);

  const info = useApi(ready ? `ai-tryon:${user?.id ?? "guest"}` : null, () => api.aiTryOnInfo(user ? null : visitorId()));
  const [phase, setPhase] = useState<Phase>({ name: "compose" });
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [reading, setReading] = useState(false);
  const [consent, setConsent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<Blocked>(null);
  /** The allowance the server reported when the last try-on started (newer than the settings call). */
  const [left, setLeft] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [view, setView] = useState<"after" | "before">("after");
  const [note, setNote] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState<"download" | "delete" | "add" | null>(null);
  const [added, setAdded] = useState(false);

  // The page behind stays put while the dialog is open.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Closing the dialog (or leaving the page) stops waiting for the picture.
  useEffect(() => {
    const sessions = run;
    return () => {
      const session = sessions.current;
      if (!session) return;
      session.cancelled = true;
      if (session.timer) clearTimeout(session.timer);
      session.controller.abort();
    };
  }, []);

  // The preview is a local object URL: released when the photo changes and when the dialog closes.
  const previewUrl = photo?.url;
  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  // A clock for the staged copy and the progress bar while a picture is being made.
  const working = phase.name === "working";
  useEffect(() => {
    if (!working) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [working]);

  const wear = product.wear_type ?? "bag";
  const data = info.data;
  const keepDays = data?.keep_days ?? 7;
  const limit = data?.daily_limit ?? 0;
  const remaining = Math.max(0, left ?? data?.remaining ?? 0);
  // The store's own tip wording in English; the translated tip in the other languages.
  const tip = (locale === "en" ? data?.tips?.[wear] : null) ?? t(`ai_tip_${wear}`, data?.tips?.[wear] ?? "");
  const productPhoto = mediaUrl(variant?.image_url ?? product.images?.[0]?.url ?? product.image_url);
  const loginHref = `/account/login?next=${encodeURIComponent(`/product/${product.slug}`)}`;

  const gate: Blocked =
    blocked ??
    (!data
      ? null
      : !data.enabled
        ? { kind: "unavailable", message: t("ai_unavailable_body") }
        : data.require_login && !data.signed_in
          ? { kind: "signin", message: t("ai_signin_body") }
          : limit <= 0
            ? data.signed_in
              ? { kind: "unavailable", message: t("ai_unavailable_body") }
              : { kind: "signin", message: t("ai_signin_body") }
            : remaining <= 0
              ? { kind: "limit", message: t("ai_limit_body", { limit }) }
              : null);
  // A finished picture stays up even once the day's allowance is used.
  const gated = gate !== null && (phase.name === "compose" || phase.name === "failed");

  const stop = () => {
    const session = run.current;
    run.current = null;
    if (!session) return;
    session.cancelled = true;
    if (session.timer) clearTimeout(session.timer);
    session.controller.abort();
  };

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // the same file can be picked again
    if (!file) return;
    setFormError(null);
    setNote(null);
    setReading(true);
    try {
      const prepared = await preparePhoto(file);
      setPhoto({ ...prepared, url: URL.createObjectURL(prepared.blob) });
    } catch {
      setFormError(t("ai_photo_unreadable"));
    } finally {
      setReading(false);
    }
  };

  const fail = (message: string) => {
    run.current = null;
    setPhase({ name: "failed", message });
    // A failed try-on is not counted against the day: ask the server for the allowance again.
    setLeft(null);
    info.reload();
  };

  const watch = (session: Session, id: string, startedAt: number, misses: number) => {
    session.timer = setTimeout(async () => {
      if (session.cancelled) return;
      if (Date.now() - startedAt > TIMEOUT_MS) return fail(t("ai_timeout"));
      try {
        const job = await api.aiTryOn(id, { signal: session.controller.signal });
        if (session.cancelled) return;
        if (job.status === "done" && job.image_url) {
          run.current = null;
          setView("after");
          setAdded(false);
          setConfirmDelete(false);
          setPhase({ name: "result", job, url: mediaUrl(job.image_url) });
          track("try_on_snapshot", { product_id: product.id, mode: "ai", seconds: Math.round((Date.now() - startedAt) / 1000) });
        } else if (job.status === "failed") {
          fail(job.error || t("ai_failed"));
        } else if (job.status === "deleted") {
          fail(t("ai_gone"));
        } else {
          setPhase({ name: "working", stage: job.status === "queued" ? "queued" : "running", startedAt });
          watch(session, id, startedAt, 0);
        }
      } catch (error) {
        if (session.cancelled) return;
        if (error instanceof ApiError && error.status === 404) fail(t("ai_gone"));
        else if (misses + 1 >= MAX_MISSES) fail(t("ai_connection"));
        else watch(session, id, startedAt, misses + 1);
      }
    }, POLL_MS);
  };

  const create = async () => {
    setNote(null);
    if (!photo) return setFormError(t("ai_need_photo"));
    if (!consent) {
      setFormError(t("ai_need_consent"));
      consentBox.current?.focus();
      return;
    }
    setFormError(null);
    stop();
    const session: Session = { cancelled: false, timer: null, controller: new AbortController() };
    run.current = session;
    const startedAt = Date.now();
    setNow(startedAt);
    setPhase({ name: "working", stage: "sending", startedAt });
    try {
      const job = await api.aiTryOnStart(
        { photo: photo.blob, filename: photo.name, productId: product.id, variantId: variant?.id ?? null },
        user ? null : visitorId(),
        { signal: session.controller.signal },
      );
      if (session.cancelled) return;
      session.id = job.id;
      if (typeof job.remaining === "number") setLeft(job.remaining);
      setPhase({ name: "working", stage: job.status === "queued" ? "queued" : "running", startedAt });
      watch(session, job.id, startedAt, 0);
    } catch (error) {
      if (session.cancelled) return;
      run.current = null;
      const message = error instanceof Error && error.message ? error.message : t("ai_failed");
      const status = error instanceof ApiError ? error.status : 0;
      // The API's own wording is shown as it is: it says exactly what to do next.
      if (status === 401) setBlocked({ kind: "signin", message });
      else if (status === 429) setBlocked({ kind: "limit", message });
      else if (status === 503) setBlocked({ kind: "unavailable", message });
      if (status === 401 || status === 429 || status === 503) setPhase({ name: "compose" });
      else setPhase({ name: "failed", message: status === 0 ? t("ai_connection") : message });
    }
  };

  const cancel = () => {
    const id = run.current?.id;
    stop();
    // The shopper no longer wants it: the server throws the picture away when it arrives.
    if (id) void api.deleteAiTryOn(id).catch(() => {});
    setPhase({ name: "compose" });
    // It still counts toward the day (the credits are spent): show the server's number, not a guess.
    setLeft(null);
    info.reload();
  };

  const another = () => {
    stop();
    setPhoto(null);
    setFormError(null);
    setNote(null);
    setConfirmDelete(false);
    setPhase({ name: "compose" });
  };

  const download = async (url: string) => {
    setBusy("download");
    setNote(null);
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(String(response.status));
      const href = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = href;
      link.download = `kali-${product.slug}-try-on.jpg`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 4000);
    } catch {
      // The picture is on another host that would not hand it to a script: open it instead.
      window.open(url, "_blank", "noopener");
    } finally {
      setBusy(null);
    }
  };

  const share = async (url: string) => {
    setNote(null);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: product.name, text: t("ai_share_text", { name: product.name }), url });
        track("share", { product_id: product.id, kind: "ai_try_on" });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return; // she closed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNote(t("ai_link_copied"));
      track("share", { product_id: product.id, kind: "ai_try_on", method: "copy" });
    } catch {
      setNote(t("ai_copy_failed"));
    }
  };

  const remove = async (id: string) => {
    setBusy("delete");
    setNote(null);
    try {
      await api.deleteAiTryOn(id);
      setConfirmDelete(false);
      setPhase({ name: "compose" });
      setNote(t("ai_deleted"));
    } catch {
      setNote(t("ai_delete_failed"));
    } finally {
      setBusy(null);
    }
  };

  const addToBag = async () => {
    setBusy("add");
    const ok = await onAdd();
    setBusy(null);
    if (ok) setAdded(true);
  };

  const seconds = phase.name === "working" ? Math.max(0, Math.round((now - phase.startedAt) / 1000)) : 0;
  const stageText = phase.name === "working" ? t(stageKey(phase.stage, seconds)) : "";
  // Fast at first, never quite there: the bar reassures, the server decides when it is done.
  const progress = phase.name === "working" ? Math.min(96, Math.round(100 * (1 - Math.exp(-(seconds + 1) / 16)))) : 0;
  const showBefore = phase.name === "result" && view === "before" && photo;

  const stage = (
    <div className={`aito__stage aito__stage--${gated || !data ? "product" : phase.name}${!gated && data && !photo && phase.name !== "result" ? " aito__stage--empty" : ""}`}>
      {gated || !data ? (
        // eslint-disable-next-line @next/next/no-img-element -- media is served by the API host
        productPhoto && <img className="aito__picture aito__picture--product" src={productPhoto} alt={product.name} />
      ) : phase.name === "result" ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- the result is served by the API host */}
          <img className="aito__picture" src={showBefore ? showBefore.url : phase.url} alt={showBefore ? t("ai_photo_alt") : t("ai_result_alt", { name: product.name })} />
          {!showBefore && <span className="aito__badge">{t("ai_preview_badge")}</span>}
          {photo && (
            <div className="aito__compare" role="group" aria-label={t("ai_compare_label")}>
              <button type="button" aria-pressed={view === "before"} onClick={() => setView("before")}>
                {t("ai_before")}
              </button>
              <button type="button" aria-pressed={view === "after"} onClick={() => setView("after")}>
                {t("ai_after")}
              </button>
            </div>
          )}
        </>
      ) : photo ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen file */}
          <img className="aito__picture" src={photo.url} alt={t("ai_photo_alt")} />
          {phase.name === "working" && (
            <div className="aito__veil" aria-hidden="true">
              <span className="aito__spinner" />
            </div>
          )}
        </>
      ) : (
        <div className="aito__empty">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="24" r="10" />
            <path d="M12 56c2-12 10-18 20-18s18 6 20 18" />
          </svg>
          <p>{t("ai_photo_placeholder")}</p>
        </div>
      )}
      {!gated && data && productPhoto && (
        <span className="aito__piece">
          {/* eslint-disable-next-line @next/next/no-img-element -- media is served by the API host */}
          <img src={productPhoto} alt={t("ai_product_alt", { name: product.name })} />
        </span>
      )}
    </div>
  );

  let panel;
  if (!data) {
    panel = info.error ? <ErrorState error={info.error} onRetry={info.reload} /> : <Loading label={t("ai_loading")} />;
  } else if (gated && gate) {
    panel = (
      <div className="aito__message">
        <h3>{t(gate.kind === "signin" ? "ai_signin_title" : gate.kind === "limit" ? "ai_limit_title" : "ai_unavailable_title")}</h3>
        <p>{gate.message}</p>
        {gate.kind === "signin" ? (
          <Link className="button button--dark button--full" href={loginHref}>
            {t("sign_in")} <span>↗</span>
          </Link>
        ) : (
          <button type="button" className="button button--dark button--full" onClick={onClose}>
            {t("close")} <span>×</span>
          </button>
        )}
      </div>
    );
  } else if (phase.name === "working") {
    panel = (
      <div className="aito__message aito__message--working">
        <h3 role="status" aria-live="polite">
          {stageText}
        </h3>
        <div className="aito__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-valuetext={stageText}>
          <span style={{ width: `${progress}%` }} />
        </div>
        <p>{t("ai_working_note")}</p>
        <button type="button" className="text-link" onClick={cancel}>
          {t("ai_cancel")}
        </button>
      </div>
    );
  } else if (phase.name === "result") {
    const { job, url } = phase;
    panel = (
      <div className="aito__message aito__message--result">
        <h3>{t("ai_result_title")}</h3>
        <p>{t("ai_result_note", { period: period(keepDays, t) })}</p>
        <button type="button" className="button button--dark button--full" onClick={addToBag} disabled={soldOut || busy === "add"}>
          {soldOut ? (
            t("sold_out")
          ) : added ? (
            `${t("ai_added")} ✓`
          ) : busy === "add" ? (
            t("adding")
          ) : (
            <>
              {t("add_to_bag")} <span>{price}</span>
            </>
          )}
        </button>
        <div className="aito__actions">
          <button type="button" className="aito__action" onClick={() => download(url)} disabled={busy === "download"}>
            {t("ai_download")}
          </button>
          <button type="button" className="aito__action" onClick={() => share(url)}>
            {t("ai_share")}
          </button>
          <button type="button" className="aito__action" onClick={another}>
            {t("ai_try_another")}
          </button>
        </div>
        {confirmDelete ? (
          <p className="aito__confirm">
            <span>{t("ai_delete_confirm")}</span>
            <button type="button" className="text-link text-link--danger" onClick={() => remove(job.id)} disabled={busy === "delete"}>
              {t("ai_delete_yes")}
            </button>
            <button type="button" className="text-link" onClick={() => setConfirmDelete(false)} disabled={busy === "delete"}>
              {t("ai_delete_no")}
            </button>
          </p>
        ) : (
          <button type="button" className="text-link text-link--danger aito__delete" onClick={() => setConfirmDelete(true)}>
            {t("ai_delete")}
          </button>
        )}
        {limit > 0 && <p className="aito__left">{t("ai_left_today", { remaining, limit })}</p>}
      </div>
    );
  } else if (phase.name === "failed") {
    panel = (
      <div className="aito__message">
        <h3>{t("ai_failed_title")}</h3>
        <p className="form-message form-message--error" role="alert">
          {phase.message}
        </p>
        <button type="button" className="button button--dark button--full" onClick={create} disabled={!photo}>
          {t("retry")} <span>↻</span>
        </button>
        <button type="button" className="text-link" onClick={another}>
          {t("ai_try_another")}
        </button>
      </div>
    );
  } else {
    panel = (
      <div className="aito__compose">
        <p className="aito__intro">{t("ai_intro")}</p>
        {tip && (
          <div className="aito__tip">
            <b>{t("ai_tip_title")}</b>
            <p>{tip}</p>
          </div>
        )}
        <div className="aito__pick">
          <button type="button" className="aito__action" onClick={() => fileInput.current?.click()} disabled={reading}>
            {photo ? t("ai_change_photo") : t("ai_choose_photo")}
          </button>
          <button type="button" className="aito__action aito__action--camera" onClick={() => cameraInput.current?.click()} disabled={reading}>
            {t("ai_take_photo")}
          </button>
          <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={choose} hidden tabIndex={-1} aria-hidden="true" />
          <input ref={cameraInput} type="file" accept="image/*" capture={REAR_CAMERA.has(wear) ? "environment" : "user"} onChange={choose} hidden tabIndex={-1} aria-hidden="true" />
        </div>
        <label className="aito__consent" htmlFor={consentId}>
          <input
            ref={consentBox}
            id={consentId}
            type="checkbox"
            checked={consent}
            onChange={(event) => {
              setConsent(event.target.checked);
              if (event.target.checked) setFormError(null);
            }}
            required
          />
          <span>{t("ai_consent", { period: period(keepDays, t) })}</span>
        </label>
        {formError && (
          <p className="form-message form-message--error" role="alert">
            {formError}
          </p>
        )}
        <button type="button" className="button button--dark button--full" onClick={create} disabled={reading}>
          {t("ai_create")} <span>✦</span>
        </button>
        <p className="aito__left">{t("ai_left_today", { remaining, limit })}</p>
      </div>
    );
  }

  return (
    <div
      className="aito-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="aito" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={dialog}>
        <header className="aito__head">
          <div>
            <p className="eyebrow">{t("ai_eyebrow")}</p>
            <h2 id={titleId}>{product.name}</h2>
            {option && <p className="aito__option">{option}</p>}
          </div>
          <button type="button" className="aito__close" onClick={onClose} aria-label={t("close")}>
            ×
          </button>
        </header>
        <div className="aito__body">
          {stage}
          <div className="aito__panel">
            {panel}
            <p className="aito__note" role="status" aria-live="polite">
              {note}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
