/**
 * Authenticity codes on the website (backend/app/authenticity.py).
 *
 * Every GET /verify/{code} is COUNTED by the server, and a code checked by more than a handful of different
 * people is flagged as printed on copies. So the page must ask exactly once per visit to a code, however often
 * it renders. `checkOnce` is the only caller of `api.verifyCode` and guards it twice:
 *
 *  - in memory, per code, for as long as the page stays loaded (it never expires): re-renders, React strict
 *    mode's double effects, a change of language or theme, signing in or out and client-side navigation away and
 *    back all get the same promise;
 *  - in sessionStorage, per code, for RESULT_LIFETIME: a full reload, or a round trip through a page that reloads
 *    (sign-in, creating an account), shows the answer that was already given.
 *
 * A second check of the same code from this browser can therefore only happen: after RESULT_LIFETIME, when the
 * page is loaded afresh; in another tab, window or browser (sessionStorage is per tab); when the browser refuses
 * sessionStorage and the page is fully reloaded; or when the shopper presses "Try again" after a failed request.
 */
import { anonymousId } from "./analytics";
import { api, type VerifyKnown, type VerifyResult } from "./api";

export const CODE_LENGTH = 12;
/** How long an answer is kept for this tab: long enough to sign in or create an account and come back. */
export const RESULT_LIFETIME = 30 * 60 * 1000;
export const VERIFY_ROUTE = "/verify";
export const MY_PRODUCTS_ROUTE = "/account/products";

/** The code as the server stores it: letters and digits only, upper case (dashes and spaces are for reading). */
export const cleanCode = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
/** As printed on the box: groups of four. */
export const displayCode = (clean: string) => clean.match(/.{1,4}/g)?.join("-") ?? "";
/** What the shopper is typing, formatted as she types: XXXX-XXXX-XXXX (lower case and spaces are accepted). */
export const formatTyped = (value: string) => displayCode(cleanCode(value).slice(0, CODE_LENGTH));
/** The page for a code. */
export const verifyHref = (code: string) => `${VERIFY_ROUTE}/${displayCode(cleanCode(code))}`;
/** Characters our codes never use (they look like one another on a box): a hint when a code is not recognised. */
export const lookalikes = (code: string) => [...new Set(cleanCode(code).match(/[01OI]/g) ?? [])];

// The same id the AI try-on uses when analytics is off (app/ui/ai-tryon.tsx), so one visitor is one person.
const VISITOR_KEY = "kali.tryonVisitor";
let fallbackVisitor: string | null = null;
/**
 * Who a guest is, for counting the different people who checked a code: the analytics id, or (analytics off, Do
 * Not Track) an id kept on this device only for this. Signed-in shoppers are counted by their account.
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

const storageKey = (code: string) => `kali.verify.${code}`;

function readStored(code: string): VerifyResult | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey(code));
    const parsed = raw ? (JSON.parse(raw) as { at?: number; result?: VerifyResult }) : null;
    if (!parsed?.result || typeof parsed.at !== "number" || Date.now() - parsed.at > RESULT_LIFETIME || Date.now() < parsed.at) {
      if (raw) window.sessionStorage.removeItem(storageKey(code));
      return null;
    }
    return typeof parsed.result.status === "string" ? parsed.result : null;
  } catch {
    return null;
  }
}

function writeStored(code: string, result: VerifyResult, at = Date.now()) {
  try {
    window.sessionStorage.setItem(storageKey(code), JSON.stringify({ at, result }));
  } catch {
    /* private mode: the in-memory guard still holds for this page */
  }
}

/** One entry per code for the life of the page. A failed request stays here too, until the shopper retries. */
const checks = new Map<string, Promise<VerifyResult>>();

/**
 * The answer for a code: the one already given on this visit when there is one, otherwise ONE request.
 * Browser only (never the server render or metadata). `code` may be typed or printed in any form.
 */
export function checkOnce(code: string): Promise<VerifyResult> {
  if (typeof window === "undefined") return Promise.reject(new Error("checkOnce runs in the browser only"));
  const clean = cleanCode(code);
  const held = checks.get(clean);
  if (held) return held;
  const stored = readStored(clean);
  const promise = stored
    ? Promise.resolve(stored)
    : api.verifyCode(displayCode(clean), visitorId()).then((result) => {
        writeStored(clean, result);
        return result;
      });
  // A rejection is handled by whoever awaits it; this keeps it from being reported as unhandled meanwhile.
  promise.catch(() => undefined);
  checks.set(clean, promise);
  return promise;
}

/** After a failed request, and only when the shopper asks: forgets the failure so the next `checkOnce` asks again. */
export function forgetFailedCheck(code: string) {
  checks.delete(cleanCode(code));
}

/**
 * Keeps what changed after the check (the unit was added to, or removed from, the shopper's products) with the
 * stored answer, so a reload shows it without asking the server about the code again.
 */
export function amendStoredCheck(code: string, patch: Partial<VerifyKnown>) {
  const clean = cleanCode(code);
  const stored = readStored(clean);
  if (!stored || stored.status === "unknown") return;
  const next = { ...stored, ...patch } as VerifyResult;
  let at = Date.now();
  try {
    at = (JSON.parse(window.sessionStorage.getItem(storageKey(clean)) ?? "{}") as { at?: number }).at ?? at;
  } catch {
    /* keep now */
  }
  writeStored(clean, next, at);
  checks.set(clean, Promise.resolve(next));
}

/** Today as YYYY-MM-DD for a date input's `max`: the earlier of the shopper's date and the server's (UTC) date. */
export function todayForInput(now = new Date()): string {
  const local = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const utc = now.toISOString().slice(0, 10);
  return local < utc ? local : utc;
}
