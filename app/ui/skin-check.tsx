"use client";

/**
 * The Skin Check page (/skin-check). A shopper takes or chooses a selfie, which is measured in the browser
 * (app/lib/skin.ts: six 0-100 scores, never the photo, ever leave the device), answers two short questions, and
 * gets her reading, a morning / evening / weekly routine from the catalogue with the reason for every pick, and,
 * signed in, a skin diary that shows change over time. Nothing here is medical: the wording is cosmetic and the
 * scores are called estimates.
 *
 * Views: intro (three ways in) > capture (the Passport's selfie capture, reading the frame its own way) >
 * questions (skin type, up to three concerns, pre-filled from the beauty profile) > result. The questions-only
 * path skips the capture. A reading that has not been saved to the diary is kept on this device, so a guest
 * finds it again on her next visit and can save it after signing in.
 *
 * With `embed` (the Kali app's WebView, `?embed=app`) nothing is read from or written to the website account or
 * this device: the reading is posted to the app once it is ready, "Add to bag" posts to the app's bag, and the
 * diary section is left to the app. The app may pass what it knows as `?skin_type=`, `?concerns=a,b` and
 * `?avoid=a,b`.
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent, type KeyboardEvent } from "react";
import { track } from "../lib/analytics";
import {
  api,
  type Concern,
  type RoutineConcern,
  type RoutinePick,
  type RoutineReason,
  type RoutineRow,
  type SkinCheck,
  type SkinCheckSource,
  type SkinRoutine,
  type SkinRoutineIn,
  type SkinScoresIn,
  type SkinSignKey,
  type SkinType,
} from "../lib/api";
import { postToApp, useLiveCameraAllowed, type AddToBagPayload } from "../lib/embed";
import type { Landmarks } from "../lib/face";
import { INTL_LOCALE } from "../lib/i18n";
import { cap, CONCERNS, SKIN_TYPES } from "../lib/passport";
import { analyseSkin, SKIN_SIGNS, skinLevel } from "../lib/skin";
import { useApi, useStore, type Translate } from "../lib/store";
import { EmbedBar } from "./embed";
import { ErrorState, FormMessage, Loading, ProductArt } from "./shared";
import "./skin-check.css";

// The camera, canvas and MediaPipe analysis load only when a shopper chooses the selfie or photo path.
const SelfieCapture = dynamic(() => import("./selfie"), { ssr: false, loading: () => <Loading /> });

type View = "intro" | "capture" | "questions" | "result";
type Answers = { skin_type: SkinType | null; concerns: Concern[] };
/** A reading as the page holds it. `id` is set once it is in the diary; `scores` is empty for answers only. */
type Reading = Answers & { source: SkinCheckSource; scores: SkinScoresIn; confidence: number | null; note: string | null; created_at: string | null; id: number | null };
/** What a photo gave: the scores and how far they can be trusted. */
type PhotoRead = Pick<Reading, "scores" | "confidence" | "note">;
type Period = "am" | "pm" | "weekly";

const MAX_CONCERNS = 3;
const PERIODS: Period[] = ["am", "pm", "weekly"];
/** Wording for the capture step (dictionary keys); the capture itself is the Shade Passport's. */
const CAPTURE_COPY = { privacyTitle: "skc_privacy_title", privacyBody: "skc_privacy_body", tipsTitle: "skc_tips_title", tips: ["skc_tip_1", "skc_tip_2", "skc_tip_3", "skc_tip_4"], quiz: "skc_skip_photo" };
const TREND_READINGS = 12;

const isSkinType = (value: unknown): value is SkinType => typeof value === "string" && (SKIN_TYPES as string[]).includes(value);
const isConcern = (value: unknown): value is Concern => CONCERNS.some((item) => item.value === value);
const isSign = (value: string): value is SkinSignKey => (SKIN_SIGNS as readonly string[]).includes(value);

function cleanScores(raw: unknown): SkinScoresIn {
  const scores: SkinScoresIn = {};
  if (!raw || typeof raw !== "object") return scores;
  for (const [key, value] of Object.entries(raw)) if (isSign(key) && typeof value === "number" && Number.isFinite(value)) scores[key] = Math.min(100, Math.max(0, Math.round(value)));
  return scores;
}

const fromCheck = (check: SkinCheck): Reading => ({
  source: check.source,
  skin_type: isSkinType(check.skin_type) ? check.skin_type : null,
  concerns: (check.concerns ?? []).filter(isConcern),
  scores: cleanScores(check.scores),
  confidence: check.confidence,
  note: check.note,
  created_at: check.created_at,
  id: check.id,
});

const hasScores = (reading: Pick<Reading, "scores">) => Object.keys(reading.scores).length > 0;

// --- the unsaved reading kept on this device ---------------------------------------------------------------

const READING_KEY = "kali.skinCheck";
const watchers = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedReading: Reading | null = null;

function parseReading(raw: string | null): Reading | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const source = value.source === "quiz" ? "quiz" : value.source === "selfie" ? "selfie" : null;
    if (!source) return null;
    const scores = cleanScores(value.scores);
    if (source === "selfie" && !Object.keys(scores).length) return null;
    return {
      source,
      skin_type: isSkinType(value.skin_type) ? value.skin_type : null,
      concerns: Array.isArray(value.concerns) ? value.concerns.filter(isConcern).slice(0, MAX_CONCERNS) : [],
      scores,
      confidence: typeof value.confidence === "number" ? Math.min(1, Math.max(0, value.confidence)) : null,
      note: typeof value.note === "string" ? value.note.slice(0, 60) : null,
      created_at: typeof value.created_at === "string" ? value.created_at : null,
      id: null,
    };
  } catch {
    return null;
  }
}

/** The reading kept on this device (the same object until it changes, as useSyncExternalStore needs). */
function localReading(): Reading | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(READING_KEY);
  } catch {
    raw = null;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedReading = parseReading(raw);
  }
  return cachedReading;
}

function watchLocal(notify: () => void) {
  watchers.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    watchers.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

function writeLocalReading(reading: Reading | null) {
  try {
    if (reading) window.localStorage.setItem(READING_KEY, JSON.stringify({ ...reading, id: undefined }));
    else window.localStorage.removeItem(READING_KEY);
  } catch {
    /* private mode: the reading lasts for this visit only */
  }
  watchers.forEach((notify) => notify());
}

const nothing = () => null;
/** `enabled` is false inside the app, where the website keeps nothing on the device. */
function useLocalReading(enabled: boolean): Reading | null {
  return useSyncExternalStore(watchLocal, enabled ? localReading : nothing, nothing);
}

// --- wording -----------------------------------------------------------------------------------------------

/** "dark spots and texture", in the shopper's language. */
function listOf(items: string[], locale: string): string {
  try {
    return new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(items);
  } catch {
    return items.join(", ");
  }
}

const concernLabel = (t: Translate, key: RoutineConcern) => (key === "dark_circles" ? t("skc_sign_dark_circles") : t(`concern_${key}`));

/** "Niacinamide: helps the look of dark spots and texture", "Made for dry skin", "Daily sun protection". */
function reasonText(reason: RoutineReason, t: Translate, locale: string): string {
  if (reason.type === "active") return t("skc_reason_active", { label: reason.label, concerns: listOf(reason.helps.map((key) => t(`skc_look_${key}`)), locale) });
  if (reason.type === "skin_type") return t("skc_reason_skin_type", { type: t(`skin_type_${reason.skin_type}`) });
  if (reason.type === "spf") return t("skc_reason_spf");
  return t("skc_reason_step");
}

const confidenceKey = (value: number) => (value >= 0.75 ? "skc_conf_high" : value >= 0.5 ? "skc_conf_medium" : "skc_conf_low");

function scrollTop() {
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
}

/** The purchasable unit a pick points at, and the `shade` the bag API wants for it. */
function unitOf(pick: RoutinePick) {
  const variant = pick.product.variants?.find((item) => item.id === pick.variant_id);
  return { variant, price: variant?.price ?? pick.product.price, shade: variant?.shade_hex ?? (variant && variant.name !== "Default" ? variant.name : "Default") };
}

// ---------------------------------------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------------------------------------

export default function SkinCheckPage({ embed = false }: { embed?: boolean }) {
  const { config, configFailed, retryConfig, t, user, ready, passport, passportLoaded, avoidList, refreshPassport, setNotice } = useStore();
  const params = useSearchParams();
  const enabled = config ? config.flags.skin_check_enabled !== false : null;

  const [chosenView, setChosenView] = useState<View | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  /** What the photo showed, between the capture and the questions. Null on the questions-only path. */
  const [photo, setPhoto] = useState<PhotoRead | null>(null);
  const [answers, setAnswers] = useState<Answers | null>(null);
  /** The questions are open to change an unsaved reading's answers (Back returns to it). */
  const [editing, setEditing] = useState(false);
  /** The reading made (or picked from the diary) in this visit. */
  const [current, setCurrent] = useState<Reading | null>(null);
  const [updateProfile, setUpdateProfile] = useState(true);
  const [busy, setBusy] = useState<"save" | "delete" | "clear" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [appNote, setAppNote] = useState<"sent" | "failed" | null>(null);

  const local = useLocalReading(!embed);
  const diary = useApi(user && !embed && enabled ? `skin-checks:${user.id}` : null, () => api.skinChecks());
  const checks = useMemo(() => diary.data?.checks ?? [], [diary.data]);
  const latest = checks[0];
  // What a returning shopper sees: the reading she has not saved yet, else the newest one in her diary.
  const stored = embed ? null : (local ?? (user && latest ? fromCheck(latest) : null));
  const shown = current ?? stored;
  const view: View = chosenView === "result" && !shown ? "intro" : (chosenView ?? (shown ? "result" : "intro"));

  // Inside the app the page has no profile of its own: the app may hand over what it knows in the URL.
  const prefill: Answers = useMemo(() => {
    if (embed) {
      const type = params.get("skin_type");
      return { skin_type: isSkinType(type) ? type : null, concerns: (params.get("concerns") ?? "").split(",").filter(isConcern).slice(0, MAX_CONCERNS) };
    }
    return { skin_type: passport?.skin_type ?? stored?.skin_type ?? null, concerns: (passport?.concerns.length ? passport.concerns : (stored?.concerns ?? [])).slice(0, MAX_CONCERNS) };
  }, [embed, params, passport, stored]);
  // The routine never suggests what the shopper avoids (her whole list, even while she has paused it in the shop).
  const avoid = useMemo(() => (embed ? (params.get("avoid") ?? "").split(",").map((key) => key.trim()).filter(Boolean).slice(0, 20) : avoidList), [embed, params, avoidList]);
  const shownAnswers = answers ?? prefill;

  const routineBody: SkinRoutineIn | null = useMemo(
    () => (shown ? { skin_type: shown.skin_type, concerns: shown.concerns, scores: hasScores(shown) ? shown.scores : null, avoid } : null),
    [shown, avoid],
  );
  const routine = useApi(view === "result" && routineBody && enabled ? `skin-routine:${JSON.stringify(routineBody)}` : null, () => api.skinRoutine(routineBody as SkinRoutineIn));
  // The one thing a photo can suggest about skin type (shine); asked for while the questions are open.
  const hint = useApi(view === "questions" && photo && enabled ? `skin-hint:${JSON.stringify(photo.scores)}` : null, () => api.skinRoutine({ skin_type: null, concerns: [], scores: photo?.scores ?? null, avoid: [] }));

  // After the shopper moves to another step, focus goes to that step's heading (it would otherwise be lost with
  // the button she pressed); not when the page itself settles on a view while loading.
  const bodyRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    bodyRef.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [view]);

  const go = (next: View) => {
    moveFocus.current = true;
    setChosenView(next);
    setError(null);
    setSavedNote(null);
    scrollTop();
  };

  const startNew = (next: View) => {
    setPhoto(null);
    setAnswers(null);
    setEditing(false);
    setPendingFile(null);
    setAppNote(null);
    if (!embed) track("try_on_open", { mode: "skin_check", path: next === "questions" ? "quiz" : "photo" });
    go(next);
  };

  /** Called by the capture with the frame's pixels: reads the skin, or says why the photo will not do. */
  const onFrame = useCallback((image: ImageData, landmarks: Landmarks) => {
    const result = analyseSkin(image, landmarks);
    if ("error" in result) return result.error;
    setPhoto(result);
    setPendingFile(null);
    setAnswers(null);
    setEditing(false);
    moveFocus.current = true;
    setChosenView("questions");
    setError(null);
    scrollTop();
    return null;
  }, []);

  const pickFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    startNew("capture");
    setPendingFile(file);
  };

  const finish = () => {
    const reading: Reading = {
      source: photo ? "selfie" : "quiz",
      skin_type: shownAnswers.skin_type,
      concerns: shownAnswers.concerns.slice(0, MAX_CONCERNS),
      scores: photo?.scores ?? {},
      confidence: photo?.confidence ?? null,
      note: photo?.note ?? null,
      created_at: (editing ? shown?.created_at : null) ?? new Date().toISOString(),
      id: null,
    };
    setCurrent(reading);
    setEditing(false);
    if (embed) {
      // The app owns the diary: it gets the reading once, here.
      const sent = postToApp({ type: "skin-check", payload: { source: reading.source, skin_type: reading.skin_type, concerns: reading.concerns, scores: { ...reading.scores }, confidence: reading.confidence, note: reading.note } });
      setAppNote(sent ? "sent" : "failed");
    } else {
      writeLocalReading(reading);
      track("try_on_snapshot", { mode: "skin_check", source: reading.source, signed_in: Boolean(user), concerns: reading.concerns.length });
    }
    go("result");
  };

  /** Back to the questions with an unsaved reading's own answers and scores. */
  const editAnswers = () => {
    if (!shown) return;
    setPhoto(hasScores(shown) ? { scores: shown.scores, confidence: shown.confidence, note: shown.note } : null);
    setAnswers({ skin_type: shown.skin_type, concerns: shown.concerns });
    setEditing(true);
    go("questions");
  };

  const save = async () => {
    if (embed || !user || !shown || shown.id !== null) return;
    setBusy("save");
    setError(null);
    try {
      const result = await api.saveSkinCheck({
        skin_type: shown.skin_type,
        concerns: shown.concerns,
        scores: hasScores(shown) ? shown.scores : null,
        avoid,
        source: shown.source,
        confidence: shown.confidence,
        note: shown.note,
        update_profile: updateProfile,
      });
      setCurrent(fromCheck(result.check));
      writeLocalReading(null);
      diary.reload();
      if (updateProfile) void refreshPassport();
      setSavedNote(t("skc_saved"));
      setNotice(t("skc_saved"));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t("skc_err_save"));
    } finally {
      setBusy(null);
    }
  };

  const forget = () => {
    writeLocalReading(null);
    setCurrent(null);
    setPhoto(null);
    setAnswers(null);
    setEditing(false);
    setChosenView(null);
    setSavedNote(null);
    setNotice(t("skc_forgotten"));
  };

  const removeCheck = async (id: number) => {
    setBusy("delete");
    setError(null);
    try {
      await api.deleteSkinCheck(id);
      if (current?.id === id) setCurrent(null);
      diary.reload();
      setNotice(t("skc_diary_deleted"));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t("skc_err_delete"));
    } finally {
      setBusy(null);
    }
  };

  const clearDiary = async () => {
    setBusy("clear");
    setError(null);
    try {
      await api.clearSkinChecks();
      if (current?.id != null) setCurrent(null);
      diary.reload();
      setNotice(t("skc_diary_cleared"));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t("skc_err_delete"));
    } finally {
      setBusy(null);
    }
  };

  const switchedOff = enabled === false || routine.error?.status === 503;
  const waiting = enabled === null || (!embed && (!ready || !passportLoaded || (Boolean(user) && diary.loading && !diary.data)));

  let body;
  if (enabled === null && configFailed) {
    body = (
      <div className="state-block state-block--error" role="alert">
        <p>{t("skc_err_config")}</p>
        <button className="text-link" onClick={retryConfig}>
          {t("retry")}
        </button>
      </div>
    );
  } else if (switchedOff) {
    body = (
      <div className="state-block skc-off">
        <h2>{t("skc_off_title")}</h2>
        <p>{t("skc_off_body")}</p>
        {!embed && (
          <Link className="button button--dark" href="/collections/skin">
            {t("skc_off_cta")} <span>↗</span>
          </Link>
        )}
      </div>
    );
  } else if (waiting) {
    body = <Loading label={t("skc_loading")} />;
  } else {
    body = (
      <div className="skc-body" ref={bodyRef}>
        <FormMessage message={error} tone="error" />
        {view === "intro" && <Intro embed={embed} onCamera={() => startNew("capture")} onFile={pickFile} onQuiz={() => startNew("questions")} existing={Boolean(shown)} onBack={() => go("result")} />}
        {view === "capture" && (
          <section className="skc-stage" aria-labelledby="skc-capture-title">
            <StepHead eyebrow={t(pendingFile ? "skc_photo_eyebrow" : "skc_capture_eyebrow")} title={t(pendingFile ? "skc_photo_title" : "skc_capture_title")} id="skc-capture-title" onBack={() => go("intro")} />
            <SelfieCapture onResult={() => undefined} onQuiz={() => startNew("questions")} initialFile={pendingFile} embed={embed} onFrame={onFrame} copy={CAPTURE_COPY} />
          </section>
        )}
        {view === "questions" && (
          <Questions
            answers={shownAnswers}
            onChange={setAnswers}
            fromPhoto={Boolean(photo)}
            hint={hint.data?.skin_type_hint ?? null}
            onBack={() => go(editing ? "result" : "intro")}
            onDone={finish}
          />
        )}
        {view === "result" && shown && (
          <Result
            reading={shown}
            routine={routine.data}
            routineError={routine.error}
            onRetryRoutine={routine.reload}
            embed={embed}
            signedIn={Boolean(user)}
            busy={busy}
            updateProfile={updateProfile}
            onUpdateProfile={setUpdateProfile}
            onSave={save}
            onNew={() => go("intro")}
            onEdit={editAnswers}
            onForget={forget}
            savedNote={savedNote}
            appNote={appNote}
          />
        )}
        {view === "result" && !embed && user && (
          <Diary checks={checks} error={diary.error} onRetry={diary.reload} busy={busy} onDelete={removeCheck} onClear={clearDiary} shownId={shown?.id ?? null} onShow={(check) => setCurrent(fromCheck(check))} />
        )}
        <p className="skc-medical">{t("skc_medical")}</p>
      </div>
    );
  }

  return (
    <main className={embed ? "skc-page skc-page--embed" : "skc-page"}>
      {embed ? (
        <EmbedBar title={t("nav_skin_check")} eyebrow={t("skc_embed_eyebrow")} embed />
      ) : (
        <div className="page-hero page-hero--compact skc-hero">
          <p className="eyebrow">{t("skc_eyebrow")}</p>
          <h1>
            {t("skc_title_1")} <em>{t("skc_title_2")}</em>
          </h1>
          <p>{t("skc_intro")}</p>
        </div>
      )}
      {body}
    </main>
  );
}

function StepHead({ eyebrow, title, id, onBack }: { eyebrow: string; title: string; id: string; onBack: () => void }) {
  const { t } = useStore();
  return (
    <div className="skc-stage__head">
      <button className="text-link" onClick={onBack}>
        {t("pp_back")}
      </button>
      <p className="eyebrow">{eyebrow}</p>
      <h2 id={id} tabIndex={-1}>
        {title}
      </h2>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Intro: three ways in
// ---------------------------------------------------------------------------------------------------------

function Intro({ embed, onCamera, onFile, onQuiz, existing, onBack }: { embed: boolean; onCamera: () => void; onFile: (event: ChangeEvent<HTMLInputElement>) => void; onQuiz: () => void; existing: boolean; onBack: () => void }) {
  const { t } = useStore();
  const live = useLiveCameraAllowed();
  return (
    <section className="skc-stage" aria-labelledby="skc-intro-title">
      <div className="skc-stage__head skc-stage__head--row">
        <h2 id="skc-intro-title" tabIndex={-1}>
          {t("skc_start_title")}
        </h2>
        {existing && (
          <button className="text-link" onClick={onBack}>
            {t("skc_back_to_reading")}
          </button>
        )}
      </div>
      <p className="skc-privacy">
        <b>{t("skc_privacy_title")}</b> {t("skc_privacy_body")}
      </p>
      <div className="skc-paths">
        {embed ? (
          // Inside the app: the phone's own camera (a file input with capture) first, since a WebView only allows
          // the live camera on a secure origin.
          <article className="skc-path skc-path--lead">
            <span className="skc-path__index">01</span>
            <h3>{t("skc_path_take_title")}</h3>
            <p>{t("skc_path_take_body")}</p>
            <label className="button button--dark">
              {t("photo_take")} <span>↗</span>
              <input className="sr-only" type="file" accept="image/*" capture="user" onChange={onFile} />
            </label>
            {live && (
              <button className="text-link" onClick={onCamera}>
                {t("selfie_live_camera")}
              </button>
            )}
          </article>
        ) : (
          <article className="skc-path skc-path--lead">
            <span className="skc-path__index">01</span>
            <h3>{t("skc_path_selfie_title")}</h3>
            <p>{t("skc_path_selfie_body")}</p>
            <button className="button button--dark" onClick={onCamera}>
              {t("pp_open_camera")} <span>↗</span>
            </button>
          </article>
        )}
        <article className="skc-path">
          <span className="skc-path__index">02</span>
          <h3>{t("skc_path_upload_title")}</h3>
          <p>{t("skc_path_upload_body")}</p>
          <label className="button button--light-line">
            {t("photo_choose")} <span>↗</span>
            <input className="sr-only" type="file" accept="image/*" onChange={onFile} />
          </label>
        </article>
        <article className="skc-path">
          <span className="skc-path__index">03</span>
          <h3>{t("skc_path_quiz_title")}</h3>
          <p>{t("skc_path_quiz_body")}</p>
          <button className="button button--light-line" onClick={onQuiz}>
            {t("skc_path_quiz_cta")} <span>↗</span>
          </button>
        </article>
      </div>
      <p className="skc-honest">{t("skc_honest")}</p>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------------------------------------

function Questions({ answers, onChange, fromPhoto, hint, onBack, onDone }: { answers: Answers; onChange: (next: Answers) => void; fromPhoto: boolean; hint: SkinType | null; onBack: () => void; onDone: () => void }) {
  const { t } = useStore();
  const full = answers.concerns.length >= MAX_CONCERNS;
  const toggle = (value: Concern) => {
    if (answers.concerns.includes(value)) onChange({ ...answers, concerns: answers.concerns.filter((item) => item !== value) });
    else if (!full) onChange({ ...answers, concerns: [...answers.concerns, value] });
  };
  return (
    <section className="skc-stage" aria-labelledby="skc-questions-title">
      <StepHead eyebrow={t(fromPhoto ? "skc_questions_eyebrow_photo" : "skc_questions_eyebrow")} title={t("skc_questions_title")} id="skc-questions-title" onBack={onBack} />
      {fromPhoto && (
        <p className="form-message form-message--success skc-read" role="status">
          {t("skc_photo_read")}
        </p>
      )}
      <div className="skc-questions">
        <fieldset className="chip-set">
          <legend>{t("skc_q_skin_type")}</legend>
          {SKIN_TYPES.map((value) => (
            <label key={value} className={answers.skin_type === value ? "chip chip--on" : "chip"}>
              <input type="radio" name="skc-skin-type" checked={answers.skin_type === value} onChange={() => onChange({ ...answers, skin_type: value })} />
              {cap(t(`skin_type_${value}`))}
            </label>
          ))}
          <label className={answers.skin_type === null ? "chip chip--on" : "chip"}>
            <input type="radio" name="skc-skin-type" checked={answers.skin_type === null} onChange={() => onChange({ ...answers, skin_type: null })} />
            {t("skc_not_sure")}
          </label>
          {hint && answers.skin_type !== hint && (
            <p className="skc-hint">
              {t("skc_hint", { type: t(`skin_type_${hint}`) })}{" "}
              <button type="button" className="text-link" onClick={() => onChange({ ...answers, skin_type: hint })}>
                {t("skc_hint_use", { type: t(`skin_type_${hint}`) })}
              </button>
            </p>
          )}
        </fieldset>
        <fieldset className="chip-set">
          <legend>{t("skc_q_concerns", { max: MAX_CONCERNS })}</legend>
          {CONCERNS.map((item) => {
            const on = answers.concerns.includes(item.value);
            return (
              <label key={item.value} className={on ? "chip chip--on" : full ? "chip skc-chip--full" : "chip"}>
                <input type="checkbox" checked={on} disabled={!on && full} onChange={() => toggle(item.value)} />
                {t(`concern_${item.value}`, item.label)}
              </label>
            );
          })}
          <p className="skc-hint" role="status" aria-live="polite">
            {full ? t("skc_concerns_full", { max: MAX_CONCERNS }) : t(fromPhoto ? "skc_concerns_help_photo" : "skc_concerns_help")}
          </p>
        </fieldset>
      </div>
      <div className="button-row">
        <button className="button button--dark" onClick={onDone}>
          {t("skc_see_routine")} <span>↗</span>
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Result: the reading, what to work on, the routine
// ---------------------------------------------------------------------------------------------------------

function Result({
  reading,
  routine,
  routineError,
  onRetryRoutine,
  embed,
  signedIn,
  busy,
  updateProfile,
  onUpdateProfile,
  onSave,
  onNew,
  onEdit,
  onForget,
  savedNote,
  appNote,
}: {
  reading: Reading;
  routine: SkinRoutine | undefined;
  routineError: Error | null;
  onRetryRoutine: () => void;
  embed: boolean;
  signedIn: boolean;
  busy: string | null;
  updateProfile: boolean;
  onUpdateProfile: (value: boolean) => void;
  onSave: () => void;
  onNew: () => void;
  onEdit: () => void;
  onForget: () => void;
  savedNote: string | null;
  appNote: "sent" | "failed" | null;
}) {
  const { t, date } = useStore();
  const profileId = useId();
  const photo = hasScores(reading);
  const saved = reading.id !== null;
  const skinType = reading.skin_type ?? routine?.skin_type ?? null;
  return (
    <>
      <section className="skc-reading" aria-labelledby="skc-reading-title">
        <div className="skc-reading__head">
          <p className="eyebrow">
            {t(embed ? "skc_result_eyebrow_embed" : saved ? "skc_result_eyebrow_saved" : "skc_result_eyebrow")}
            {reading.created_at && !embed ? ` · ${date(reading.created_at, { month: "short", day: "numeric", year: "numeric" })}` : ""}
          </p>
          <h2 id="skc-reading-title" tabIndex={-1}>
            {t(photo ? "skc_result_title" : "skc_result_title_quiz")}
          </h2>
          {photo && reading.confidence !== null ? (
            <p className="skc-reliability">
              <b>{t("skc_reliability", { level: t(confidenceKey(reading.confidence)) })}</b> (<bdi>{Math.round(reading.confidence * 100)}%</bdi>). {t(reading.note ?? "skc_note_good")}
            </p>
          ) : (
            <p className="skc-reliability">{t("skc_quiz_only")}</p>
          )}
          <p className="skc-honest">{t(photo ? "skc_estimate" : "skc_estimate_quiz")}</p>
          {skinType && (
            <p className="skc-type">
              {t("skc_your_type")} <b>{cap(t(`skin_type_${skinType}`))}</b>
              {!reading.skin_type && routine?.skin_type_hint ? ` (${t("skc_type_from_photo")})` : ""}
            </p>
          )}
        </div>
        {photo && (
          <ul className="skc-signs">
            {SKIN_SIGNS.filter((sign) => reading.scores[sign] !== undefined).map((sign) => {
              const score = reading.scores[sign] ?? 0;
              const level = skinLevel(score);
              return (
                <li key={sign} className={`skc-sign skc-sign--${level}`}>
                  <div className="skc-sign__top">
                    <h3>{t(`skc_sign_${sign}`)}</h3>
                    <span className="skc-level">{t(`skc_level_${level}`)}</span>
                  </div>
                  <div className="skc-bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score} aria-valuetext={t(`skc_level_${level}`)} aria-label={t(`skc_sign_${sign}`)}>
                    <span style={{ width: `${Math.max(3, score)}%` }} />
                  </div>
                  <p>{t(`skc_sign_${sign}_body`)}</p>
                </li>
              );
            })}
          </ul>
        )}
        <div className="skc-actions">
          {embed ? (
            <>
              {appNote && (
                <p className={appNote === "sent" ? "form-message form-message--success" : "form-message form-message--error"} role="status">
                  {t(appNote === "sent" ? "skc_sent_to_app" : "embed_open_in_app")}
                </p>
              )}
              <button className="text-link" onClick={onNew}>
                {t("skc_new")}
              </button>
            </>
          ) : (
            <>
              {savedNote && saved && (
                <p className="form-message form-message--success" role="status">
                  {savedNote}
                </p>
              )}
              {!saved && signedIn && (
                <div className="skc-save">
                  <button className="button button--dark" onClick={onSave} disabled={busy === "save"}>
                    {busy === "save" ? t("skc_saving") : t("skc_save")} <span>↗</span>
                  </button>
                  <label className="skc-check" htmlFor={profileId}>
                    <input id={profileId} type="checkbox" checked={updateProfile} onChange={(event) => onUpdateProfile(event.target.checked)} />
                    <span>{t("skc_update_profile")}</span>
                  </label>
                </div>
              )}
              {!saved && !signedIn && (
                <p className="skc-guest">
                  {t("skc_kept_device")}{" "}
                  <Link href="/account/login?next=/skin-check">{t("sign_in")}</Link> {t("skc_start_diary")}
                </p>
              )}
              <div className="skc-links">
                <button className="text-link" onClick={onNew}>
                  {t("skc_new")}
                </button>
                {!saved && (
                  <>
                    <button className="text-link" onClick={onEdit}>
                      {t("skc_edit_answers")}
                    </button>
                    <button className="text-link text-link--danger" onClick={onForget}>
                      {t("skc_forget")}
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      {routine ? (
        <>
          <Priorities routine={routine} />
          <Routine key={routine.items.map((item) => item.product_id).join("-")} routine={routine} embed={embed} />
        </>
      ) : routineError ? (
        <ErrorState error={routineError} onRetry={onRetryRoutine} />
      ) : (
        <Loading label={t("skc_building")} />
      )}
    </>
  );
}

function Priorities({ routine }: { routine: SkinRoutine }) {
  const { t, locale } = useStore();
  const uncovered = routine.uncovered.map((key) => concernLabel(t, key).toLocaleLowerCase(INTL_LOCALE[locale]));
  if (!routine.concerns.length) {
    return (
      <section className="skc-focus" aria-labelledby="skc-focus-title">
        <h2 id="skc-focus-title">{t("skc_focus_title")}</h2>
        <p className="skc-focus__none">{t("skc_focus_none")}</p>
      </section>
    );
  }
  return (
    <section className="skc-focus" aria-labelledby="skc-focus-title">
      <h2 id="skc-focus-title">{t("skc_focus_title")}</h2>
      <ol className="skc-focus__list">
        {routine.concerns.map((entry, index) => (
          <li key={entry.key}>
            <span className="skc-focus__rank">{String(index + 1).padStart(2, "0")}</span>
            <b>{concernLabel(t, entry.key)}</b>
            <span className={`skc-source skc-source--${entry.source}`}>{t(`skc_source_${entry.source}`)}</span>
          </li>
        ))}
      </ol>
      {uncovered.length > 0 && <p className="skc-uncovered">{t("skc_uncovered", { concerns: listOf(uncovered, INTL_LOCALE[locale]) })}</p>}
    </section>
  );
}

function Routine({ routine, embed }: { routine: SkinRoutine; embed: boolean }) {
  const { t, money, addToCart, setDrawerOpen, setNotice, cartBusy, locale } = useStore();
  const uid = useId();
  const periods = PERIODS.filter((period) => routine[period].length > 0);
  const [period, setPeriod] = useState<Period>(periods[0] ?? "am");
  /** Products the shopper swapped for their alternate, by the first pick's product id (so both routines follow). */
  const [swapped, setSwapped] = useState<Set<number>>(() => new Set());
  const [added, setAdded] = useState<Set<number>>(() => new Set());
  const [adding, setAdding] = useState<number | "all" | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const tabs = useRef<Partial<Record<Period, HTMLButtonElement | null>>>({});

  const pickOf = useCallback((row: RoutineRow): RoutinePick => (row.alternate && swapped.has(row.product.id) ? row.alternate : row), [swapped]);
  /** Every product of the routine as it now stands, once each. */
  const picks = useMemo(() => {
    const unique = new Map<number, RoutinePick>();
    for (const key of PERIODS) for (const row of routine[key]) unique.set(pickOf(row).product.id, pickOf(row));
    return [...unique.values()];
  }, [routine, pickOf]);
  const total = picks.reduce((sum, pick) => sum + unitOf(pick).price, 0);

  if (!periods.length) {
    return (
      <section className="skc-routine" aria-labelledby={`${uid}-title`}>
        <h2 id={`${uid}-title`}>{t("skc_routine_title")}</h2>
        <p className="skc-focus__none">{t("skc_routine_empty")}</p>
      </section>
    );
  }
  const active = periods.includes(period) ? period : periods[0];

  const payload = (pick: RoutinePick): AddToBagPayload => ({ slug: pick.product.slug, product_id: pick.product.id, variant_id: pick.variant_id, shade_hex: unitOf(pick).variant?.shade_hex ?? null });
  const markAdded = (ids: number[]) => setAdded((before) => new Set([...before, ...ids]));

  const addOne = async (pick: RoutinePick) => {
    setMessage(null);
    if (embed) {
      // Inside the app the bag is the app's: it gets the exact variant.
      if (postToApp({ type: "add-to-bag", payload: payload(pick) })) markAdded([pick.product.id]);
      else setMessage({ tone: "error", text: t("embed_open_in_app") });
      return;
    }
    setAdding(pick.product.id);
    const ok = await addToCart(pick.product, unitOf(pick).shade, 1, { variantId: pick.variant_id });
    setAdding(null);
    if (ok) markAdded([pick.product.id]);
  };

  const addAll = async () => {
    setMessage(null);
    if (embed) {
      const items = picks.map(payload);
      const sent = items.length === 1 ? postToApp({ type: "add-to-bag", payload: items[0] }) : postToApp({ type: "add-many-to-bag", payload: { items } });
      if (sent) {
        markAdded(picks.map((pick) => pick.product.id));
        setMessage({ tone: "success", text: t("skc_added_all", { count: items.length }) });
      } else setMessage({ tone: "error", text: t("embed_open_in_app") });
      return;
    }
    setAdding("all");
    const done: number[] = [];
    for (const pick of picks) {
      // One at a time: the bag API answers with the whole bag, and the last answer must be the complete one.
      if (await addToCart(pick.product, unitOf(pick).shade, 1, { variantId: pick.variant_id, openDrawer: false })) done.push(pick.product.id);
    }
    setAdding(null);
    markAdded(done);
    if (done.length) {
      setDrawerOpen(true);
      if (done.length === picks.length) setNotice(t("skc_added_all", { count: done.length }));
    }
    setMessage(done.length === picks.length ? { tone: "success", text: t("skc_added_all", { count: done.length }) } : { tone: "error", text: t("skc_added_some", { count: done.length, total: picks.length }) });
  };

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const rtl = document.documentElement.dir === "rtl" && (event.key === "ArrowRight" || event.key === "ArrowLeft");
    const index = periods.indexOf(active);
    const next = event.key === "Home" ? periods[0] : event.key === "End" ? periods[periods.length - 1] : periods[(index + (rtl ? -step : step) + periods.length) % periods.length];
    setPeriod(next);
    tabs.current[next]?.focus();
  };

  return (
    <section className="skc-routine" aria-labelledby={`${uid}-title`}>
      <div className="skc-routine__head">
        <div>
          <p className="eyebrow">{t("skc_routine_eyebrow")}</p>
          <h2 id={`${uid}-title`}>{t("skc_routine_title")}</h2>
        </div>
        <div className="skc-tabs" role="tablist" aria-label={t("skc_routine_title")}>
          {periods.map((key) => (
            <button
              key={key}
              ref={(node) => {
                tabs.current[key] = node;
              }}
              type="button"
              role="tab"
              id={`${uid}-tab-${key}`}
              aria-selected={active === key}
              aria-controls={`${uid}-panel`}
              tabIndex={active === key ? 0 : -1}
              onClick={() => setPeriod(key)}
              onKeyDown={onTabKey}
            >
              {t(`skc_period_${key}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="skc-panel" role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${active}`}>
        <p className="skc-panel__note">{t(`skc_period_${active}_note`)}</p>
        <ol className="skc-steps">
          {routine[active].map((row, index) => {
            const pick = pickOf(row);
            const unit = unitOf(pick);
            const isSwapped = pick !== row;
            const isAdded = added.has(pick.product.id);
            return (
              <li key={row.step} className="skc-step">
                <div className="skc-step__label">
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <b>{t(`skc_step_${row.step}`)}</b>
                </div>
                <div className="skc-step__art">
                  <ProductArt product={pick.product} />
                </div>
                <div className="skc-step__copy">
                  <h3>{embed ? <bdi>{pick.product.name}</bdi> : <Link href={`/product/${pick.product.slug}`}><bdi>{pick.product.name}</bdi></Link>}</h3>
                  <p className="skc-step__price">{money(unit.price)}</p>
                  <ul className="skc-reasons">
                    {pick.reasons.map((reason, i) => (
                      <li key={i}>{reasonText(reason, t, INTL_LOCALE[locale])}</li>
                    ))}
                  </ul>
                </div>
                <div className="skc-step__actions">
                  <button type="button" className="skc-button" onClick={() => void addOne(pick)} disabled={adding !== null || (!embed && cartBusy)} aria-label={t("skc_add_label", { name: pick.product.name })}>
                    {isAdded ? `${t("skc_added")} ✓` : adding === pick.product.id ? t("adding") : t("add_to_bag")}
                  </button>
                  {row.alternate && (
                    <button
                      type="button"
                      className="text-link"
                      aria-pressed={isSwapped}
                      onClick={() =>
                        setSwapped((before) => {
                          const next = new Set(before);
                          if (next.has(row.product.id)) next.delete(row.product.id);
                          else next.add(row.product.id);
                          return next;
                        })
                      }
                      aria-label={t(isSwapped ? "skc_swap_back_label" : "skc_swap_label", { name: (isSwapped ? row : row.alternate).product.name })}
                    >
                      {t(isSwapped ? "skc_swap_back" : "skc_swap")}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="skc-total">
        <p>
          {t("skc_total", { count: picks.length })}{" "}
          <b>
            <bdi>{money(total)}</bdi>
          </b>
        </p>
        <button type="button" className="button button--dark" onClick={() => void addAll()} disabled={adding !== null || (!embed && cartBusy)}>
          {adding === "all" ? t("adding") : t("skc_add_all")} <span>{money(total)}</span>
        </button>
      </div>
      {message && (
        <p className={`form-message form-message--${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>
          {message.text}
        </p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------
// The skin diary (signed in)
// ---------------------------------------------------------------------------------------------------------

function Trend({ sign, checks }: { sign: SkinSignKey; checks: SkinCheck[] }) {
  const { t } = useStore();
  // Oldest first; only readings that measured this sign.
  const points = checks
    .filter((check) => typeof check.scores?.[sign] === "number")
    .slice(0, TREND_READINGS)
    .reverse()
    .map((check) => check.scores[sign] as number);
  const last = points[points.length - 1];
  const previous = points[points.length - 2];
  const change = points.length > 1 ? last - previous : null;
  const x = (index: number) => (points.length > 1 ? 4 + (index * 112) / (points.length - 1) : 60);
  // The line fills the height over the range these readings span (at least 30 points of it), so a change shows.
  const middle = (Math.min(...points) + Math.max(...points)) / 2;
  const span = Math.max(30, Math.max(...points) - Math.min(...points) + 16);
  const floor = Math.min(100 - span, Math.max(0, middle - span / 2));
  const y = (score: number) => 32 - ((score - floor) / span) * 28;
  return (
    <li className="skc-trend">
      <div className="skc-trend__top">
        <h3>{t(`skc_sign_${sign}`)}</h3>
        <span className="skc-level">{t(`skc_level_${skinLevel(last)}`)}</span>
      </div>
      <svg className="skc-trend__line" viewBox="0 0 120 36" preserveAspectRatio="none" role="img" aria-label={t("skc_trend_label", { sign: t(`skc_sign_${sign}`), count: points.length, from: points[0], to: last })}>
        <line x1="0" y1="32" x2="120" y2="32" className="skc-trend__base" />
        {points.length > 1 && <polyline points={points.map((score, index) => `${x(index).toFixed(1)},${y(score).toFixed(1)}`).join(" ")} />}
        <circle cx={x(points.length - 1)} cy={y(last)} r="2.6" />
      </svg>
      <p>{change === null ? t("skc_trend_first") : change === 0 ? t("skc_trend_same") : t(change < 0 ? "skc_trend_down" : "skc_trend_up", { points: Math.abs(change) })}</p>
    </li>
  );
}

function Diary({
  checks,
  error,
  onRetry,
  busy,
  onDelete,
  onClear,
  shownId,
  onShow,
}: {
  checks: SkinCheck[];
  error: Error | null;
  onRetry: () => void;
  busy: string | null;
  onDelete: (id: number) => void;
  onClear: () => void;
  shownId: number | null;
  onShow: (check: SkinCheck) => void;
}) {
  const { t, date } = useStore();
  const [confirming, setConfirming] = useState(false);
  // Opened from the account's "Skin diary" link (/skin-check#diary): the section only exists once it has loaded.
  useEffect(() => {
    if (window.location.hash === "#diary") document.getElementById("diary")?.scrollIntoView({ block: "start" });
  }, []);
  const signs = SKIN_SIGNS.filter((sign) => checks.some((check) => typeof check.scores?.[sign] === "number"));
  return (
    <section className="skc-diary" id="diary" aria-labelledby="skc-diary-title">
      <div className="skc-diary__head">
        <div>
          <p className="eyebrow">{t("skc_diary_eyebrow")}</p>
          <h2 id="skc-diary-title">{t("skc_diary_title")}</h2>
        </div>
        {checks.length > 0 &&
          (confirming ? (
            <span className="skc-confirm">
              {t("skc_diary_clear_q")}{" "}
              <button className="text-link text-link--danger" onClick={() => { setConfirming(false); onClear(); }} disabled={busy !== null}>
                {t("skc_diary_clear_yes")}
              </button>{" "}
              <button className="text-link" onClick={() => setConfirming(false)}>
                {t("cancel")}
              </button>
            </span>
          ) : (
            <button className="text-link text-link--danger" onClick={() => setConfirming(true)} disabled={busy !== null}>
              {t("skc_diary_clear")}
            </button>
          ))}
      </div>
      {error && !checks.length ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : !checks.length ? (
        <p className="skc-focus__none">{t("skc_diary_empty")}</p>
      ) : (
        <>
          {signs.length > 0 && (
            <>
              <ul className="skc-trends">
                {signs.map((sign) => (
                  <Trend key={sign} sign={sign} checks={checks} />
                ))}
              </ul>
              <p className="skc-honest">{t("skc_diary_light")}</p>
            </>
          )}
          <ul className="skc-entries">
            {checks.map((check) => (
              <li key={check.id} className={check.id === shownId ? "skc-entry skc-entry--shown" : "skc-entry"}>
                <div>
                  <b>{date(check.created_at, { month: "short", day: "numeric", year: "numeric" })}</b>
                  <span>
                    {t(check.source === "selfie" ? "skc_source_selfie" : "skc_source_quiz")}
                    {check.skin_type ? ` · ${t("acc_pp_skin", { type: t(`skin_type_${check.skin_type}`) })}` : ""}
                  </span>
                </div>
                <div className="skc-entry__actions">
                  {check.id === shownId ? (
                    <span className="skc-entry__now">{t("skc_diary_showing")}</span>
                  ) : (
                    <button className="text-link" onClick={() => onShow(check)}>
                      {t("skc_diary_view")}
                    </button>
                  )}
                  <button className="text-link text-link--danger" onClick={() => onDelete(check.id)} disabled={busy !== null} aria-label={t("skc_diary_delete_label", { date: date(check.created_at, { month: "short", day: "numeric", year: "numeric" }) })}>
                    {t("delete")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
