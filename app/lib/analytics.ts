/**
 * First-party analytics. Events queue in memory and flush to the API's /events endpoint in small
 * batches (after a short delay, when the batch fills, or when the tab is hidden).
 *
 * - Anonymous: a random id in localStorage, no cookies, no third-party script.
 * - Respects Do Not Track and Global Privacy Control; nothing is sent when either is on.
 * - If Google Tag Manager is present (window.dataLayer), each event is mirrored there too.
 * - `purchase` is recorded by the server at checkout, never from here.
 * - The events that are also ad events (page view, product view, add to bag...) are passed to the ad pixels
 *   (lib/pixels), which decide for themselves whether they may run.
 */
import { API_BASE } from "./api";
import { pixelFromTrack } from "./pixels";

type Props = Record<string, string | number | boolean | null | undefined>;
type QueuedEvent = { name: string; path?: string; props: Props };

const ANON_KEY = "kali.anonId";
const SESSION_KEY = "kali.sessionId";
const FLUSH_MS = 4000;
const BATCH_MAX = 20;

const queue: QueuedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let enabled = true;
let authToken: string | null = null;
let listening = false;

function randomId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function stored(storage: "localStorage" | "sessionStorage", key: string): string {
  try {
    const store = window[storage];
    let value = store.getItem(key);
    if (!value) {
      value = randomId();
      store.setItem(key, value);
    }
    return value;
  } catch {
    return randomId(); // private mode: a per-page id is still better than none
  }
}

function privacySignal(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.doNotTrack === "1" || nav.globalPrivacyControl === true;
}

/** The anonymous id, sent with checkout so the server-side purchase joins the same funnel. */
export function anonymousId(): string | null {
  if (typeof window === "undefined" || !enabled || privacySignal()) return null;
  return stored("localStorage", ANON_KEY);
}

export function configureAnalytics(options: { enabled?: boolean; token?: string | null }) {
  if (options.enabled !== undefined) enabled = options.enabled;
  if (options.token !== undefined) authToken = options.token;
}

function flush(useKeepalive = false) {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!queue.length) return;
  const events = queue.splice(0, 50);
  const anon = anonymousId();
  if (!anon) return;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  // keepalive lets the request outlive the page (tab close, navigation away) like sendBeacon,
  // but unlike sendBeacon it can send JSON cross-origin with a CORS preflight.
  fetch(`${API_BASE}/events`, {
    method: "POST",
    headers,
    body: JSON.stringify({ anonymous_id: anon, session_id: stored("sessionStorage", SESSION_KEY), platform: "web", events }),
    keepalive: useKeepalive,
  }).catch(() => {
    /* analytics must never break the store */
  });
}

function listen() {
  if (listening || typeof document === "undefined") return;
  listening = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush(true);
  });
  window.addEventListener("pagehide", () => flush(true));
}

export function track(name: string, props: Props = {}) {
  if (typeof window === "undefined") return;
  // Before the store's own switch: the ad pixels are connected separately (Settings > Ad pixels).
  pixelFromTrack(name, props);
  if (!enabled || privacySignal()) return;
  listen();
  const clean: Props = {};
  for (const [key, value] of Object.entries(props)) if (value !== undefined) clean[key] = value;
  const path = window.location.pathname + window.location.search;
  queue.push({ name, path: path.slice(0, 300), props: clean });
  const layer = (window as unknown as { dataLayer?: unknown[] }).dataLayer;
  if (Array.isArray(layer)) layer.push({ event: name, ...clean });
  if (queue.length >= BATCH_MAX) flush();
  else if (!timer) timer = setTimeout(() => flush(), FLUSH_MS);
}
