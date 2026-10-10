"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { track } from "../lib/analytics";
import { api, ApiError, type AdvisorCard, type AdvisorTurn } from "../lib/api";
import { hasContent, toProfileIn } from "../lib/passport";
import { useStore } from "../lib/store";
import { sizeVariants } from "../lib/wear";
import { useModalFocus } from "./dialog";
import { ProductArt } from "./shared";

/**
 * "Ask Kali": the AI beauty advisor. A floating launcher opens a chat panel (a side panel on desktop,
 * full screen on phones). The conversation lives on this device (last 24 turns); each request sends
 * the recent turns, the guest's local Shade Passport, and the product page the shopper is on.
 */

const CHAT_KEY = "kali.advisor";
const MAX_TURNS = 24;
const MAX_CHARS = 4000;
const STARTERS = ["advisor_starter_1", "advisor_starter_2", "advisor_starter_3"];

type Turn = { id: string; role: "user" | "assistant"; content: string; products?: AdvisorCard[]; refused?: boolean };

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

function readHistory(): Turn[] {
  try {
    const raw = window.localStorage.getItem(CHAT_KEY);
    const parsed = raw ? (JSON.parse(raw) as Turn[]) : [];
    return Array.isArray(parsed) ? parsed.filter((turn) => (turn.role === "user" || turn.role === "assistant") && typeof turn.content === "string").slice(-MAX_TURNS) : [];
  } catch {
    return [];
  }
}

function writeHistory(turns: Turn[]) {
  try {
    if (turns.length) window.localStorage.setItem(CHAT_KEY, JSON.stringify(turns.slice(-MAX_TURNS)));
    else window.localStorage.removeItem(CHAT_KEY);
  } catch {
    /* private mode: the chat lasts until the tab closes */
  }
}

// Internal paths the advisor mentions ("/shade-passport", "/contact") become links.
const INTERNAL_PATH = /(\/(?:shade-passport|shade-finder|contact|shop|faq|returns|shipping|account(?:\/[a-z-]+)?|collections\/[a-z-]+|product\/[a-z0-9-]+))\b/g;

function RichText({ text, onNavigate }: { text: string; onNavigate: () => void }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(INTERNAL_PATH)) {
    const index = match.index ?? 0;
    if (index > last) parts.push(text.slice(last, index));
    parts.push(
      <Link key={index} href={match[1]} onClick={onNavigate}>
        {match[1]}
      </Link>,
    );
    last = index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

export function Advisor({ route }: { route: string }) {
  const { config, user, passport, addToCart, money, setNotice, t } = useStore();
  const enabled = Boolean(config?.flags?.advisor_enabled);
  const titleId = useId();
  const noteId = useId();
  const [open, setOpen] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);

  const close = () => setOpen(false);
  useModalFocus(panelRef, close, open, inputRef);

  // Keep the newest message in view.
  useEffect(() => {
    if (!open || !logRef.current) return;
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [open, turns.length, pending, error]);

  if (!enabled) return null;

  const contextSlug = route.startsWith("/product/") ? route.split("/")[2] || null : null;

  const show = () => {
    if (!historyLoaded) {
      setTurns(readHistory());
      setHistoryLoaded(true);
    }
    setOpen(true);
  };

  const send = async (text: string) => {
    const content = text.trim().slice(0, MAX_CHARS);
    if (!content || pending) return;
    const history = [...turns, { id: newId(), role: "user" as const, content }].slice(-MAX_TURNS);
    setTurns(history);
    writeHistory(history);
    setDraft("");
    setPending(true);
    setError(null);
    const messages: AdvisorTurn[] = history.map((turn) =>
      turn.role === "assistant" ? { role: "assistant", content: turn.content, products: (turn.products ?? []).map((card) => card.slug) } : { role: "user", content: turn.content },
    );
    track("advisor_message", { turn: history.filter((turn) => turn.role === "user").length, signed_in: Boolean(user), has_passport: hasContent(passport), context: contextSlug });
    try {
      const reply = await api.advisorChat({
        messages,
        // Signed-in shoppers' saved Passport is read server-side; guests send the one on this device.
        profile: !user && hasContent(passport) ? toProfileIn(passport) : undefined,
        context_slug: contextSlug,
      });
      const next = [...history, { id: newId(), role: "assistant" as const, content: reply.reply, products: reply.products, refused: reply.refused }].slice(-MAX_TURNS);
      setTurns(next);
      writeHistory(next);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) setError(err.message || t("advisor_rate_limited"));
      else if (err instanceof ApiError && err.status === 503) setError(err.message || t("advisor_busy"));
      else setError(err instanceof Error ? err.message : t("advisor_error"));
    } finally {
      setPending(false);
      inputRef.current?.focus();
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(draft);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(draft);
    }
  };

  const reset = () => {
    setTurns([]);
    writeHistory([]);
    setError(null);
    setAdded({});
    inputRef.current?.focus();
  };

  const addCard = async (card: AdvisorCard, key: string) => {
    const product = card.product;
    const shade = card.shade_hex ?? product.variants?.find((variant) => variant.available && variant.shade_hex)?.shade_hex ?? product.shades[0] ?? "Default";
    const ok = await addToCart(product, shade, 1, { openDrawer: false });
    if (!ok) return;
    setAdded((current) => ({ ...current, [key]: true }));
    setNotice(card.shade_name ? t("advisor_added_shade", { name: product.name, shade: card.shade_name }) : t("advisor_added", { name: product.name }));
    track("advisor_add_to_bag", { product_id: product.id, slug: card.slug, shade: card.shade_hex, value: product.price });
  };

  return (
    <>
      {!open && (
        <button className="advisor-launcher" onClick={show} aria-haspopup="dialog">
          <span className="advisor-launcher__dot" aria-hidden="true" />
          {t("advisor_launcher")}
        </button>
      )}
      {open && (
        <div className="advisor" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={noteId} ref={panelRef}>
          <div className="advisor__head">
            <div>
              <p className="eyebrow">{t("advisor_eyebrow")}</p>
              <h2 id={titleId}>{t("advisor_launcher")}</h2>
            </div>
            <div className="advisor__head-actions">
              {turns.length > 0 && (
                <button className="text-link" onClick={reset} disabled={pending}>
                  {t("advisor_new_chat")}
                </button>
              )}
              <button className="advisor__close" onClick={close} aria-label={t("advisor_close_label")}>
                {t("close")} ×
              </button>
            </div>
          </div>
          <div className="advisor__log" ref={logRef} role="log" aria-live="polite" aria-relevant="additions" aria-busy={pending}>
            {turns.length === 0 && (
              <div className="advisor__intro">
                <p>{passport ? t("advisor_intro_passport") : t("advisor_intro")}</p>
                <div className="advisor__starters" role="group" aria-label={t("advisor_starters_label")}>
                  {STARTERS.map((starter) => (
                    <button key={starter} onClick={() => void send(t(starter))} disabled={pending}>
                      {t(starter)} <span aria-hidden="true">↗</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {turns.map((turn) => (
              <div key={turn.id} className={`advisor-msg advisor-msg--${turn.role}`}>
                <p className="sr-only">{turn.role === "user" ? t("advisor_you_said") : t("advisor_kali_said")}</p>
                <div className="advisor-msg__bubble">
                  {turn.role === "assistant" ? <RichText text={turn.content} onNavigate={close} /> : turn.content}
                </div>
                {turn.products && turn.products.length > 0 && (
                  <ul className="advisor-cards" aria-label={t("advisor_recommended")}>
                    {turn.products.map((card) => {
                      const key = `${turn.id}:${card.slug}`;
                      const soldOut = card.product.stock <= 0;
                      return (
                        <li key={key} className="advisor-card">
                          <ProductArt product={card.product} />
                          <div className="advisor-card__body">
                            <Link href={`/product/${card.slug}`} onClick={close} className="advisor-card__name">
                              {card.product.name}
                            </Link>
                            {card.shade_hex && (
                              <p className="advisor-card__shade">
                                <span style={{ background: card.shade_hex }} aria-hidden="true" />
                                {card.shade_name ?? t("advisor_recommended_shade")}
                              </p>
                            )}
                            {card.reason && <p className="advisor-card__reason">{card.reason}</p>}
                            <div className="advisor-card__buy">
                              <b>{money(card.product.price)}</b>
                              {sizeVariants(card.product).length > 0 ? (
                                // A size is the shopper's to choose, on the product page.
                                <Link className="advisor-card__add" href={`/product/${card.slug}`} onClick={close}>
                                  {t("card_choose_size")}
                                </Link>
                              ) : (
                                <button className="advisor-card__add" onClick={() => void addCard(card, key)} disabled={soldOut || added[key]}>
                                  {soldOut ? t("sold_out") : added[key] ? t("advisor_added_check") : t("add_to_bag")}
                                </button>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ))}
            {pending && (
              <div className="advisor-msg advisor-msg--assistant advisor-msg--typing" role="status">
                <div className="advisor-msg__bubble">
                  <span className="advisor-typing" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="sr-only">{t("advisor_thinking")}</span>
                </div>
              </div>
            )}
            {error && (
              <p className="form-message form-message--error advisor__error" role="alert">
                {error}
              </p>
            )}
          </div>
          <form className="advisor__form" onSubmit={submit}>
            <label className="sr-only" htmlFor="advisor-input">
              {t("advisor_input_label")}
            </label>
            <textarea
              id="advisor-input"
              ref={inputRef}
              rows={2}
              maxLength={MAX_CHARS}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t("advisor_placeholder")}
            />
            <button className="button button--dark" disabled={pending || !draft.trim()}>
              {pending ? "…" : t("advisor_send")} <span aria-hidden="true">↗</span>
            </button>
          </form>
          <p className="advisor__note" id={noteId}>
            {t("advisor_note")}
          </p>
        </div>
      )}
    </>
  );
}
