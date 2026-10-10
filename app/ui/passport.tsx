"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type ChangeEvent, type ReactNode } from "react";
import { track } from "../lib/analytics";
import { api, type Concern, type Depth, type Match, type MatchQuality, type Passport, type PassportFinish, type SkinType, type Undertone } from "../lib/api";
import { postToApp, useLiveCameraAllowed } from "../lib/embed";
import type { SkinSample } from "../lib/face";
import { cap, CONCERNS, DEPTHS, FINISHES, hasColour, representativeHex, SKIN_TYPES, UNDERTONES, withColour, emptyPassport } from "../lib/passport";
import { useStore, type PassportPatch, type Translate } from "../lib/store";
import { useAvoidGroups } from "./avoid";
import { EmbedBar } from "./embed";
import { FormMessage, Loading, pad } from "./shared";
import { SkinCheckPromo } from "./skin-check-links";

// The camera, canvas and MediaPipe analysis load only when a shopper chooses the selfie or photo path.
const SelfieCapture = dynamic(() => import("./selfie"), { ssr: false, loading: () => <Loading /> });

type View = "start" | "selfie" | "quiz" | "result";
type Prefs = { skin_type: SkinType | null; concerns: Concern[]; finish: PassportFinish | null; avoid: string[] };
/** An unsaved colour result (selfie, quiz or manual), previewed with live matches before saving. `note` is a dictionary key. */
type Draft = { patch: PassportPatch; shown: Passport; matches: Match[]; note: string | null };

const prefsFrom = (passport: Passport | null): Prefs => ({
  skin_type: passport?.skin_type ?? null,
  concerns: passport?.concerns ?? [],
  finish: passport?.finish ?? null,
  avoid: passport?.avoid ?? [],
});
const samePrefs = (a: Prefs, b: Prefs) =>
  a.skin_type === b.skin_type && a.finish === b.finish && [...a.concerns].sort().join() === [...b.concerns].sort().join() && [...a.avoid].sort().join() === [...b.avoid].sort().join();

function confidenceKey(value: number): string {
  return value >= 0.75 ? "pp_conf_high" : value >= 0.5 ? "pp_conf_medium" : "pp_conf_low";
}

/** Translated labels for the Passport's fixed vocabularies (the stored values stay English keys). */
const depthLabel = (t: Translate, value: Depth) => t(`depth_${value}`);
const undertoneLabel = (t: Translate, value: Undertone) => t(`undertone_${value}`);
const finishLabel = (t: Translate, value: PassportFinish) => t(`finish_${value}`);
const qualityText = (t: Translate, quality: MatchQuality) => t(`quality_${quality.replace(/\s+/g, "_")}`);

function scrollTop() {
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
}

/**
 * The Shade Passport page. With `embed` (the Kali app's WebView, `?embed=app`) it is the selfie and
 * photo flow only: nothing is saved on the website, and "Use this result" sends the colour to the app.
 */
export function ShadePassport({ embed = false }: { embed?: boolean }) {
  const { passport, matches, passportLoaded, savePassport, deletePassport, user, setNotice, t } = useStore();
  const params = useSearchParams();
  const retake = params.get("retake") === "1";
  const [chosenView, setChosenView] = useState<View | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  // The selfie's own confidence, kept through an adjustment for the result sent to the app.
  const [selfieConfidence, setSelfieConfidence] = useState<number | null>(null);

  // Embedded, the app owns the shopper's Passport: the page starts empty and never shows a saved one.
  const stored = embed ? null : passport;

  // Preferences follow the stored Passport until the shopper edits them.
  const [prefs, setPrefs] = useState<Prefs>(() => prefsFrom(stored));
  const [prefsFor, setPrefsFor] = useState<string | null>(stored?.updated_at ?? null);
  if ((stored?.updated_at ?? null) !== prefsFor) {
    setPrefsFor(stored?.updated_at ?? null);
    setPrefs(prefsFrom(stored));
  }
  const prefsDirty = !samePrefs(prefs, prefsFrom(stored));

  const view: View = chosenView ?? (draft || (hasColour(stored) && !retake) ? "result" : "start");
  const go = (next: View) => {
    setChosenView(next);
    setError(null);
    setSavedMessage(null);
    scrollTop();
  };

  /** Asks the API for the colour's depth, undertone and matches without saving anything yet. */
  const preview = async (patch: PassportPatch, note: string | null) => {
    setBusy(t("pp_busy_matching"));
    setError(null);
    setSavedMessage(null);
    try {
      const colour = patch.skin_hex ? { skin_hex: patch.skin_hex } : { depth: patch.depth, undertone: patch.undertone };
      const result = await api.beautyMatch(colour);
      const base: Passport = { ...(stored ?? emptyPassport()), ...patch, skin_hex: patch.skin_hex ?? null, depth: patch.depth ?? null, undertone: patch.undertone ?? null, lab: null };
      setDraft({ patch, shown: withColour(base, result.profile), matches: result.matches, note });
      setAdjusting(false);
      go("result");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("pp_err_match"));
    } finally {
      setBusy(null);
    }
  };

  const onSelfie = (sample: SkinSample) => {
    setPendingFile(null);
    setSelfieConfidence(sample.confidence);
    void preview({ skin_hex: sample.hex, source: "selfie", confidence: sample.confidence }, sample.note);
  };

  const adjust = (depth: Depth, undertone: Undertone) => void preview({ depth, undertone, source: "manual", confidence: null }, "pp_note_adjusted");

  const save = async () => {
    if (embed) return; // embedded pages never write to the website account or this device
    setBusy(t("pp_busy_saving"));
    setError(null);
    try {
      const avoidChanged = !samePrefs({ ...prefsFrom(passport), avoid: prefs.avoid }, prefsFrom(passport));
      await savePassport({ ...(draft?.patch ?? {}), ...prefs });
      if (avoidChanged) track("avoid_list_update", { action: "edit", count: prefs.avoid.length });
      setDraft(null);
      setChosenView(hasColour(passport) || draft ? "result" : null);
      setSavedMessage(t(user ? "pp_saved_account" : "pp_saved_device"));
      setNotice(t(draft ? "pp_notice_saved" : "pp_notice_prefs"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("pp_err_save"));
    } finally {
      setBusy(null);
    }
  };

  /** Embedded: hands the colour to the app, which saves it through its own API (or on the device for guests). */
  const sendResult = () => {
    const shown = draft?.shown;
    if (!shown || !hasColour(shown)) return;
    const depth = shown.depth ?? null;
    const undertone = shown.undertone ?? null;
    const skinHex = shown.skin_hex ?? representativeHex(depth ?? "medium", undertone ?? "neutral");
    const sent = postToApp({ type: "passport", payload: { skin_hex: skinHex, depth, undertone, confidence: selfieConfidence ?? shown.confidence ?? null, source: "selfie" } });
    setSavedMessage(sent ? t("pp_sent_to_app") : null);
    if (!sent) setError(t("embed_open_in_app"));
  };

  const remove = async () => {
    setBusy(t("pp_busy_deleting"));
    try {
      await deletePassport();
      setDraft(null);
      setConfirmDelete(false);
      go("start");
      setNotice(t("pp_notice_deleted"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("pp_err_delete"));
    } finally {
      setBusy(null);
    }
  };

  const pickFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPendingFile(file);
    go("selfie");
  };

  const shown = draft?.shown ?? stored;
  const shownMatches = draft ? draft.matches : embed ? [] : matches;
  const hasStored = hasColour(stored);

  const actions = embed ? (
    <div className="passport-actions">
      <button className="button button--dark" onClick={sendResult} disabled={Boolean(busy) || !draft}>
        {t("pp_use_result")} <span>↗</span>
      </button>
      <button className="text-link" onClick={() => go("start")}>
        {t("pp_retake")}
      </button>
    </div>
  ) : (
    <div className="passport-actions">
      {draft ? (
        <button className="button button--dark" onClick={save} disabled={Boolean(busy)}>
          {t("pp_save")} <span>↗</span>
        </button>
      ) : (
        <Link className="button button--dark" href="/shop">
          {t("pp_shop_with")} <span>↗</span>
        </Link>
      )}
      <button className="text-link" onClick={() => go("start")}>
        {t("pp_retake")}
      </button>
      {draft && hasStored && (
        <button
          className="text-link"
          onClick={() => {
            setDraft(null);
            setAdjusting(false);
          }}
        >
          {t("pp_keep_saved")}
        </button>
      )}
      {!draft &&
        hasStored &&
        (confirmDelete ? (
          <span className="passport-confirm">
            {t(user ? "pp_delete_confirm_account" : "pp_delete_confirm_device")}{" "}
            <button className="text-link text-link--danger" onClick={remove} disabled={Boolean(busy)}>
              {t("pp_yes_delete")}
            </button>{" "}
            <button className="text-link" onClick={() => setConfirmDelete(false)}>
              {t("cancel")}
            </button>
          </span>
        ) : (
          <button className="text-link text-link--danger" onClick={() => setConfirmDelete(true)}>
            {t("delete")}
          </button>
        ))}
    </div>
  );

  return (
    <main className={embed ? "passport-page passport-page--embed" : "passport-page"}>
      {embed ? (
        <EmbedBar title={t("nav_passport")} eyebrow={t("pp_embed_eyebrow")} embed />
      ) : (
        <div className="page-hero page-hero--compact passport-hero">
          <p className="eyebrow">{t("pp_eyebrow")}</p>
          <h1>
            {t("pp_title_1")} <em>{t("pp_title_2")}</em>
          </h1>
          <p>{t("pp_intro")}</p>
        </div>
      )}

      {!passportLoaded && !embed ? (
        <Loading label={t("pp_loading")} />
      ) : (
        <>
          {busy && (
            <p className="passport-busy" role="status" aria-live="polite">
              <span className="state-spinner" aria-hidden="true" /> {busy}
            </p>
          )}
          <div className="passport-body">
            <FormMessage message={error} tone="error" />
            {view === "start" && (
              <StartView
                embed={embed}
                onSelfie={() => {
                  setPendingFile(null);
                  go("selfie");
                }}
                onQuiz={() => go("quiz")}
                onFile={pickFile}
                existing={hasStored}
                onBack={() => go("result")}
              />
            )}
            {view === "selfie" && (
              <section className="passport-step" aria-labelledby="selfie-title">
                <StepHead eyebrow={t(pendingFile ? "pp_photo_eyebrow" : "pp_selfie_eyebrow")} title={t(pendingFile ? "pp_photo_title" : "pp_selfie_title")} id="selfie-title" onBack={() => go("start")} />
                <SelfieCapture onResult={onSelfie} onQuiz={() => go("quiz")} initialFile={pendingFile} embed={embed} />
              </section>
            )}
            {view === "quiz" && !embed && (
              <QuizView
                onBack={() => go("start")}
                onDone={(depth, undertone, finish) => {
                  if (finish) setPrefs((current) => ({ ...current, finish }));
                  void preview({ depth, undertone, source: "quiz", confidence: null }, null);
                }}
                busy={Boolean(busy)}
              />
            )}
            {view === "result" && hasColour(shown) && (
              <ResultView
                shown={shown}
                matches={shownMatches}
                note={draft?.note ?? null}
                unsaved={Boolean(draft)}
                embed={embed}
                adjusting={adjusting}
                onAdjust={() => setAdjusting((open) => !open)}
                onPick={adjust}
                busy={Boolean(busy)}
                actions={actions}
                savedMessage={savedMessage}
                signedIn={Boolean(user)}
              />
            )}
          </div>
          {!embed && (
            <Preferences prefs={prefs} onChange={setPrefs} dirty={prefsDirty || Boolean(draft)} onSave={save} busy={Boolean(busy)} saveLabel={t(draft ? "pp_save" : "pp_save_prefs")} />
          )}
          {!embed && <SkinCheckPromo />}
        </>
      )}
    </main>
  );
}

function StepHead({ eyebrow, title, id, onBack }: { eyebrow: string; title: string; id: string; onBack: () => void }) {
  const { t } = useStore();
  return (
    <div className="passport-step__head">
      <button className="text-link" onClick={onBack}>
        {t("pp_back")}
      </button>
      <p className="eyebrow">{eyebrow}</p>
      <h2 id={id}>{title}</h2>
    </div>
  );
}

function StartView({
  embed,
  onSelfie,
  onQuiz,
  onFile,
  existing,
  onBack,
}: {
  embed: boolean;
  onSelfie: () => void;
  onQuiz: () => void;
  onFile: (event: ChangeEvent<HTMLInputElement>) => void;
  existing: boolean;
  onBack: () => void;
}) {
  const { t } = useStore();
  const live = useLiveCameraAllowed();
  if (embed) {
    // Inside the app: the phone's own camera (a file input with capture) first, since a WebView only
    // allows the live camera on a secure origin; the live camera is offered only where it can start.
    return (
      <section className="passport-start" aria-labelledby="passport-start-title">
        <div className="passport-start__head">
          <h2 id="passport-start-title">{t("pp_start_title_embed")}</h2>
        </div>
        <p className="passport-help">{t("pp_embed_intro")}</p>
        <div className="passport-paths">
          <article className="passport-path">
            <span className="passport-path__index">01</span>
            <h3>{t("pp_embed_take_title")}</h3>
            <p>{t("pp_embed_take_body")}</p>
            <label className="button button--dark">
              {t("photo_take")} <span>↗</span>
              <input className="sr-only" type="file" accept="image/*" capture="user" onChange={onFile} />
            </label>
          </article>
          <article className="passport-path">
            <span className="passport-path__index">02</span>
            <h3>{t("pp_embed_choose_title")}</h3>
            <p>{t("pp_embed_choose_body")}</p>
            <label className="button button--light-line">
              {t("photo_choose")} <span>↗</span>
              <input className="sr-only" type="file" accept="image/*" onChange={onFile} />
            </label>
          </article>
          {live && (
            <article className="passport-path">
              <span className="passport-path__index">03</span>
              <h3>{t("pp_embed_live_title")}</h3>
              <p>{t("pp_embed_live_body")}</p>
              <button className="button button--light-line" onClick={onSelfie}>
                {t("pp_open_camera")} <span>↗</span>
              </button>
            </article>
          )}
        </div>
        <p className="passport-honest">{t("pp_honest_start")}</p>
      </section>
    );
  }
  return (
    <section className="passport-start" aria-labelledby="passport-start-title">
      <div className="passport-start__head">
        <h2 id="passport-start-title">{t("pp_start_title")}</h2>
        {existing && (
          <button className="text-link" onClick={onBack}>
            {t("pp_back_to_passport")}
          </button>
        )}
      </div>
      <div className="passport-paths">
        <article className="passport-path">
          <span className="passport-path__index">01</span>
          <h3>{t("pp_path_selfie_title")}</h3>
          <p>{t("pp_path_selfie_body")}</p>
          <button className="button button--dark" onClick={onSelfie}>
            {t("pp_open_camera")} <span>↗</span>
          </button>
        </article>
        <article className="passport-path">
          <span className="passport-path__index">02</span>
          <h3>{t("pp_path_upload_title")}</h3>
          <p>{t("pp_path_upload_body")}</p>
          <label className="button button--light-line">
            {t("photo_choose")} <span>↗</span>
            <input className="sr-only" type="file" accept="image/*" onChange={onFile} />
          </label>
        </article>
        <article className="passport-path">
          <span className="passport-path__index">03</span>
          <h3>{t("pp_path_quiz_title")}</h3>
          <p>{t("pp_path_quiz_body")}</p>
          <button className="button button--light-line" onClick={onQuiz}>
            {t("pp_start_quiz")} <span>↗</span>
          </button>
        </article>
      </div>
      <p className="passport-honest">{t("pp_honest_start")}</p>
    </section>
  );
}

function SwatchOption({ hex, label, hint, active, onClick, disabled }: { hex: string; label: string; hint?: string; active: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button className={active ? "swatch-option active" : "swatch-option"} onClick={onClick} aria-pressed={active} disabled={disabled}>
      <span className="swatch-option__swatch" style={{ background: hex }} aria-hidden="true" />
      <span className="swatch-option__text">
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </span>
    </button>
  );
}

function QuizView({ onBack, onDone, busy }: { onBack: () => void; onDone: (depth: Depth, undertone: Undertone, finish: PassportFinish | null) => void; busy: boolean }) {
  const { t } = useStore();
  const [step, setStep] = useState(0);
  const [depth, setDepth] = useState<Depth | null>(null);
  const [undertone, setUndertone] = useState<Undertone | null>(null);
  const titles = [t("pp_quiz_q1"), t("pp_quiz_q2"), t("pp_quiz_q3")];
  return (
    <section className="passport-step" aria-labelledby="quiz-title">
      <div className="passport-step__head">
        <button className="text-link" onClick={() => (step === 0 ? onBack() : setStep(step - 1))}>
          {t("pp_back")}
        </button>
        <p className="eyebrow">{t("pp_quiz_eyebrow", { step: pad(step + 1) })}</p>
        <h2 id="quiz-title">{titles[step]}</h2>
        <div className="quiz-progress passport-progress" aria-hidden="true">
          <span style={{ width: `${((step + 1) / 3) * 100}%` }} />
        </div>
      </div>
      {step === 0 && (
        <div className="swatch-options" role="group" aria-label={t("pp_depth_label")}>
          {DEPTHS.map((value) => (
            <SwatchOption
              key={value}
              hex={representativeHex(value, undertone ?? "neutral")}
              label={cap(depthLabel(t, value))}
              hint={t(`depth_hint_${value}`)}
              active={depth === value}
              onClick={() => {
                setDepth(value);
                setStep(1);
              }}
            />
          ))}
        </div>
      )}
      {step === 1 && depth && (
        <>
          <p className="passport-help">{t("pp_undertone_help")}</p>
          <div className="swatch-options swatch-options--four" role="group" aria-label={t("pp_undertone")}>
            {UNDERTONES.map((value) => (
              <SwatchOption
                key={value}
                hex={representativeHex(depth, value)}
                label={cap(undertoneLabel(t, value))}
                hint={t(`undertone_hint_${value}`)}
                active={undertone === value}
                onClick={() => {
                  setUndertone(value);
                  setStep(2);
                }}
              />
            ))}
          </div>
        </>
      )}
      {step === 2 && depth && undertone && (
        <div className="choice-list" role="group" aria-label={t("pp_finish_label")}>
          {FINISHES.map((value) => (
            <button key={value} onClick={() => onDone(depth, undertone, value)} disabled={busy}>
              <b>{cap(finishLabel(t, value))}</b>
              <small>{t(`finish_hint_${value}`)}</small>
              <span aria-hidden="true">↗</span>
            </button>
          ))}
          <button className="choice-list__skip" onClick={() => onDone(depth, undertone, null)} disabled={busy}>
            <b>{t("pp_skip")}</b>
            <small>{t("pp_skip_hint")}</small>
            <span aria-hidden="true">↗</span>
          </button>
        </div>
      )}
    </section>
  );
}

function ResultView({
  shown,
  matches,
  note,
  unsaved,
  embed,
  adjusting,
  onAdjust,
  onPick,
  busy,
  actions,
  savedMessage,
  signedIn,
}: {
  shown: Passport;
  matches: Match[];
  note: string | null;
  unsaved: boolean;
  embed: boolean;
  adjusting: boolean;
  onAdjust: () => void;
  onPick: (depth: Depth, undertone: Undertone) => void;
  busy: boolean;
  actions: ReactNode;
  savedMessage: string | null;
  signedIn: boolean;
}) {
  const { t } = useStore();
  const depth = shown.depth ?? "medium";
  const undertone = shown.undertone ?? "neutral";
  const complexion = matches.filter((m) => m.kind === "complexion").sort((a, b) => (a.delta_e ?? 99) - (b.delta_e ?? 99)).slice(0, 3);
  const contour = matches.find((m) => m.kind === "contour");
  const colour = matches.filter((m) => m.kind === "colour" && (m.category === "Lips" || m.category === "Face")).slice(0, 4);
  const fromSelfie = shown.source === "selfie";
  const depthText = depthLabel(t, depth);
  const undertoneText = undertoneLabel(t, undertone);
  const eyebrow = embed ? "pp_result_embed" : unsaved ? "pp_result_unsaved" : "pp_result_saved";
  return (
    <section className="passport-result" aria-labelledby="passport-result-title">
      <div className="passport-card">
        <div className="passport-card__swatch">
          <span style={{ background: shown.skin_hex ?? representativeHex(depth, undertone) }} aria-hidden="true" />
          <small>{t(fromSelfie ? "pp_sampled" : "pp_representative")}</small>
          {shown.skin_hex && <code>{shown.skin_hex.toUpperCase()}</code>}
        </div>
        <div className="passport-card__copy">
          <p className="eyebrow">{t(eyebrow)}</p>
          <h2 id="passport-result-title">
            {t("pp_result_skin", { depth: depthText, Depth: cap(depthText) })} <em>{t("pp_result_undertone", { undertone: undertoneText, Undertone: cap(undertoneText) })}</em>
          </h2>
          {fromSelfie && shown.confidence !== null ? (
            <p className="passport-confidence">
              <b>{t("pp_confidence", { level: t(confidenceKey(shown.confidence)) })}</b> ({Math.round(shown.confidence * 100)}%). {note ? t(note) : ""}
            </p>
          ) : (
            <p className="passport-confidence">{note ? t(note) : t(shown.source === "quiz" ? "pp_from_answers" : "pp_set_by_you")}</p>
          )}
          <p className="passport-honest">{t("pp_honest_result")}</p>
          <button className="text-link" onClick={onAdjust} aria-expanded={adjusting} aria-controls="passport-adjust">
            {t("pp_adjust")}
          </button>
          {savedMessage && (embed || !unsaved) && (
            <p className="form-message form-message--success" role="status">
              {savedMessage}{" "}
              {!signedIn && !embed && (
                <>
                  <Link href="/account/login?next=/shade-passport">{t("sign_in")}</Link> {t("pp_keep_on_account")}
                </>
              )}
            </p>
          )}
          {actions}
        </div>
      </div>
      {adjusting && (
        <div className="passport-adjust" id="passport-adjust">
          <fieldset>
            <legend>{t("pp_depth")}</legend>
            <div className="swatch-row">
              {DEPTHS.map((value) => (
                <button key={value} className={value === depth ? "active" : ""} aria-pressed={value === depth} disabled={busy} onClick={() => onPick(value, undertone)}>
                  <span style={{ background: representativeHex(value, undertone) }} aria-hidden="true" />
                  {cap(depthLabel(t, value))}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>{t("pp_undertone")}</legend>
            <div className="swatch-row">
              {UNDERTONES.map((value) => (
                <button key={value} className={value === undertone ? "active" : ""} aria-pressed={value === undertone} disabled={busy} onClick={() => onPick(depth, value)}>
                  <span style={{ background: representativeHex(depth, value) }} aria-hidden="true" />
                  {cap(undertoneLabel(t, value))}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      )}
      <div className="passport-matches">
        <MatchGroup title={t("pp_matches_complexion")} matches={complexion} empty={t("pp_matches_complexion_empty")} linked={!embed} />
        {contour && <MatchGroup title={t("pp_matches_contour")} matches={[contour]} linked={!embed} />}
        <MatchGroup title={t("pp_matches_colour")} matches={colour} empty={t("pp_matches_colour_empty")} linked={!embed} />
      </div>
    </section>
  );
}

/** `linked` is off inside the app, so a tap on a match never navigates the WebView away from the flow. */
function MatchGroup({ title, matches, empty, linked }: { title: string; matches: Match[]; empty?: string; linked: boolean }) {
  const { t } = useStore();
  if (!matches.length && !empty) return null;
  return (
    <div className="match-group">
      <h3>{title}</h3>
      {matches.length ? (
        <ul>
          {matches.map((match) => (
            <li key={`${match.product_id}-${match.variant_id}`} className="passport-match">
              <span className="passport-match__swatch" style={{ background: match.shade_hex }} aria-hidden="true" />
              <div>
                {linked ? <Link href={`/product/${match.slug}`}>{match.name}</Link> : <b>{match.name}</b>}
                <p>
                  {match.shade_name} · <b>{qualityText(t, match.quality)}</b>
                  {match.available ? "" : ` · ${t("sold_out")}`}
                </p>
                <small>{match.reason}</small>
              </div>
              {linked && (
                <Link className="text-link" href={`/product/${match.slug}`} aria-label={t("pp_shop_label", { name: match.name, shade: match.shade_name })}>
                  {t("pp_shop")}
                </Link>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="match-group__empty">{empty}</p>
      )}
    </div>
  );
}

function Preferences({ prefs, onChange, dirty, onSave, busy, saveLabel }: { prefs: Prefs; onChange: (next: Prefs) => void; dirty: boolean; onSave: () => void; busy: boolean; saveLabel: string }) {
  const { t } = useStore();
  const groups = useAvoidGroups();
  const toggle = <T extends string>(list: T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  return (
    <section className="passport-prefs" id="preferences" aria-labelledby="prefs-title">
      <div className="section-head">
        <div>
          <p className="eyebrow">{t("pp_prefs_eyebrow")}</p>
          <h2 id="prefs-title">{t("pp_prefs_title")}</h2>
        </div>
      </div>
      <div className="prefs-grid">
        <fieldset className="chip-set">
          <legend>{t("pp_skin_type")}</legend>
          {SKIN_TYPES.map((value) => (
            <label key={value} className={prefs.skin_type === value ? "chip chip--on" : "chip"}>
              <input type="radio" name="skin_type" checked={prefs.skin_type === value} onChange={() => onChange({ ...prefs, skin_type: value })} />
              {cap(t(`skin_type_${value}`))}
            </label>
          ))}
          {prefs.skin_type && (
            <button type="button" className="text-link" onClick={() => onChange({ ...prefs, skin_type: null })}>
              {t("pp_clear")}
            </button>
          )}
        </fieldset>
        <fieldset className="chip-set">
          <legend>{t("pp_concerns")}</legend>
          {CONCERNS.map((item) => (
            <label key={item.value} className={prefs.concerns.includes(item.value) ? "chip chip--on" : "chip"}>
              <input type="checkbox" checked={prefs.concerns.includes(item.value)} onChange={() => onChange({ ...prefs, concerns: toggle(prefs.concerns, item.value) })} />
              {t(`concern_${item.value}`, item.label)}
            </label>
          ))}
        </fieldset>
        <fieldset className="chip-set">
          <legend>{t("pp_finish")}</legend>
          {FINISHES.map((value) => (
            <label key={value} className={prefs.finish === value ? "chip chip--on" : "chip"}>
              <input type="radio" name="finish" checked={prefs.finish === value} onChange={() => onChange({ ...prefs, finish: value })} />
              {cap(finishLabel(t, value))}
            </label>
          ))}
          {prefs.finish && (
            <button type="button" className="text-link" onClick={() => onChange({ ...prefs, finish: null })}>
              {t("pp_clear")}
            </button>
          )}
        </fieldset>
        <fieldset className="chip-set chip-set--wide">
          <legend>{t("avoid_title")}</legend>
          <p className="chip-set__hint">{t("pp_avoid_hint")}</p>
          {groups.data ? (
            groups.data.map((group) => (
              <label key={group.key} className={prefs.avoid.includes(group.key) ? "chip chip--on" : "chip"}>
                <input type="checkbox" checked={prefs.avoid.includes(group.key)} onChange={() => onChange({ ...prefs, avoid: toggle(prefs.avoid, group.key) })} />
                {group.label}
              </label>
            ))
          ) : groups.error ? (
            <p className="chip-set__hint">
              {t("pp_avoid_error")}{" "}
              <button type="button" className="text-link" onClick={groups.reload}>
                {t("retry")}
              </button>
            </p>
          ) : (
            <p className="chip-set__hint">{t("pp_avoid_loading")}</p>
          )}
        </fieldset>
      </div>
      <div className="button-row">
        <button className="button button--dark" onClick={onSave} disabled={!dirty || busy}>
          {saveLabel} <span>↗</span>
        </button>
        {!dirty && <span className="prefs-saved">{t("pp_all_saved")}</span>}
      </div>
    </section>
  );
}
