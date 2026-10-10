"use client";

/**
 * Transport for the admin dashboard. It keeps its own session (separate from the storefront's
 * shopper session), labels every write with `X-Admin-Source: dashboard` for the audit trail, and
 * signs out on a 401 so an expired token never leaves the dashboard half-working.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE } from "../../lib/api";

export { API_BASE };
const TOKEN_KEY = "kali.adminToken";

export type AdminUser = { id: number; name: string; email: string; is_admin: boolean; role: string; permissions: string[]; branch_ids: number[] };

export class AdminApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "AdminApiError";
  }
}

let token: string | null = null;
const listeners = new Set<() => void>();

export function readToken(): string | null {
  if (token) return token;
  try {
    token = window.localStorage.getItem(TOKEN_KEY);
  } catch {
    token = null;
  }
  return token;
}

export function setToken(next: string | null) {
  token = next;
  try {
    if (next) window.localStorage.setItem(TOKEN_KEY, next);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* private mode: the session lasts for this tab only */
  }
  listeners.forEach((listener) => listener());
}

/** Subscribe to sign-in / sign-out (used by the shell). */
export function onSessionChange(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function describe(detail: unknown, fallback: string): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length) {
    return detail
      .map((item: { loc?: (string | number)[]; msg?: string }) => {
        const field = item.loc?.filter((part) => part !== "body" && part !== "query").join(" ");
        return field ? `${field}: ${item.msg}` : item.msg;
      })
      .join(". ");
  }
  return fallback;
}

type Init = Omit<RequestInit, "body"> & { json?: unknown; body?: BodyInit | null; query?: Record<string, string | number | boolean | null | undefined> };

function url(path: string, query?: Init["query"]): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  const text = params.toString();
  return `${API_BASE}${path}${text ? `?${text}` : ""}`;
}

async function send(path: string, init: Init = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  headers.set("X-Admin-Source", "dashboard");
  const current = readToken();
  if (current) headers.set("Authorization", `Bearer ${current}`);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(init.json);
  }
  let response: Response;
  try {
    response = await fetch(url(path, init.query), { ...init, headers, body });
  } catch {
    throw new AdminApiError(0, "Cannot reach the Kali API. Check that the backend is running.");
  }
  if (response.status === 401 && current) setToken(null);
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new AdminApiError(response.status, describe(payload?.detail, `Request failed (${response.status})`));
  }
  return response;
}

export async function adminFetch<T>(path: string, init: Init = {}): Promise<T> {
  const response = await send(path, init);
  if (response.status === 204) return undefined as T;
  return (await response.json().catch(() => undefined)) as T;
}

/**
 * The unpaged row count a list endpoint puts in `X-Total-Count`, or null when the header is missing
 * or unreadable (an older backend, or a proxy that strips it), so callers can fall back gracefully.
 */
export function totalCount(response: Response): number | null {
  const raw = response.headers.get("X-Total-Count");
  if (raw === null || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

/** Like adminFetch, plus the list total from the `X-Total-Count` header (null when absent). */
export async function adminFetchWithTotal<T>(path: string, init: Init = {}): Promise<{ data: T; total: number | null }> {
  const response = await send(path, init);
  const data = response.status === 204 ? (undefined as T) : ((await response.json().catch(() => undefined)) as T);
  return { data, total: totalCount(response) };
}

/** Downloads an authenticated file (e.g. the orders CSV) by fetching it as a blob. */
export async function adminDownload(path: string, filename: string, query?: Init["query"]) {
  const response = await send(path, { query });
  const blob = await response.blob();
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export async function signIn(email: string, password: string): Promise<AdminUser> {
  const result = await adminFetch<{ access_token: string; user: AdminUser }>("/auth/login", { method: "POST", json: { email, password } });
  setToken(result.access_token);
  try {
    return await adminFetch<AdminUser>("/admin/access");
  } catch (error) {
    setToken(null);
    throw error;
  }
}

/** Reuse a Google/password storefront session only after the API confirms admin access. */
export async function signInWithStoreAccount(): Promise<AdminUser> {
  const shopperToken = window.localStorage.getItem("kali.token");
  if (!shopperToken) throw new AdminApiError(401, "Sign in to the Kali store with your staff account first.");
  const response = await fetch(`${API_BASE}/admin/access`, {
    headers: { Authorization: `Bearer ${shopperToken}` },
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new AdminApiError(response.status, describe(payload?.detail, "This account does not have admin access."));
  }
  const access = (await response.json()) as AdminUser;
  setToken(shopperToken);
  return access;
}

export const signOut = () => setToken(null);

export type Query<T> = { data: T | undefined; error: AdminApiError | null; loading: boolean; reload: () => void; setData: (next: T) => void };

/**
 * Fetches on mount and whenever `key` changes; `reload()` refetches. A null key skips the request.
 * Stale responses from an older key are ignored.
 */
export function useAdminQuery<T>(key: string | null, load: () => Promise<T>): Query<T> {
  const [nonce, setNonce] = useState(0);
  // Only ever set from the request's own callbacks; "loading" is derived from which request settled.
  const [state, setState] = useState<{ request: string | null; data?: T; error: AdminApiError | null }>({ request: null, error: null });
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });
  const request = key ? `${key}#${nonce}` : null;
  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    loader
      .current()
      .then((data) => {
        if (!cancelled) setState({ request, data, error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState((current) => ({ ...current, request, error: error instanceof AdminApiError ? error : new AdminApiError(0, String(error)) }));
      });
    return () => {
      cancelled = true;
    };
  }, [request]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const setData = useCallback((data: T) => setState((current) => ({ ...current, data })), []);
  const settled = state.request === request;
  // Previous data stays visible while a new key loads, so filters and reloads do not flash empty.
  return { data: state.data, error: settled ? state.error : null, loading: Boolean(request) && !settled, reload, setData };
}

/** Wraps an async action with busy/error state for buttons and forms. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async <T,>(action: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    try {
      return await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}

export const money = (value: number | null | undefined) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(value ?? 0);

export const compactMoney = (value: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: value >= 10000 ? "compact" : "standard", maximumFractionDigits: value >= 10000 ? 1 : 0 }).format(value);

/**
 * Parses an API timestamp. The backend stores UTC but SQLite returns it without an offset
 * ("2026-10-01T09:00:00"), which JavaScript would read as local time, so a missing offset means UTC.
 */
export function parseApiDate(iso: string): Date {
  const hasOffset = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso);
  return new Date(hasOffset || !iso.includes("T") ? iso : `${iso}Z`);
}

export function formatDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "—";
  const date = parseApiDate(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", withTime ? { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric", year: "numeric" });
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "";
  const seconds = Math.round((Date.now() - parseApiDate(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const units: [number, string][] = [[60, "minute"], [3600, "hour"], [86400, "day"], [604800, "week"]];
  let label = `${Math.floor(seconds / 60)} minutes`;
  for (const [size, name] of units) if (seconds >= size) { const n = Math.floor(seconds / size); label = `${n} ${name}${n === 1 ? "" : "s"}`; }
  return seconds >= 2592000 ? formatDate(iso) : `${label} ago`;
}

/** Absolute URL for a `/media/...` path returned by the API. */
export function mediaSrc(value: string | null | undefined): string {
  if (!value) return "";
  if (/^(https?:|data:)/i.test(value)) return value;
  try {
    return new URL(value, `${new URL(API_BASE).origin}/`).toString();
  } catch {
    return value;
  }
}
