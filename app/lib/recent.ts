/**
 * Recently viewed products, kept on this device only (localStorage `kali.recentlyViewed`):
 * the last dozen product slugs, most recent first, de-duplicated.
 */
const KEY = "kali.recentlyViewed";
const MAX = 12;
const listeners = new Set<() => void>();

/** The raw stored value (a stable string, so it can back useSyncExternalStore). */
export function recentSnapshot(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function parseRecent(raw: string): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export function subscribeRecent(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function rememberViewed(slug: string) {
  const next = [slug, ...parseRecent(recentSnapshot()).filter((item) => item !== slug)].slice(0, MAX);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: nothing to remember */
  }
  listeners.forEach((listener) => listener());
}
