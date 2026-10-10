/**
 * Shopper display preferences kept on this device: currency, language and theme. Read through
 * useSyncExternalStore so the server render (and hydration) uses the defaults and the stored values
 * take over right after, without a hydration mismatch. The inline script in app/layout.tsx applies
 * the theme and the language direction to <html> before first paint, from the same keys.
 */
import { useSyncExternalStore } from "react";

import { CURRENCY_KEY, LOCALE_KEY, SUPPORTED_LOCALES, THEME_KEY, type Locale } from "./prefs-script";

export { CURRENCY_KEY, LOCALE_KEY, RTL_LOCALES, SUPPORTED_LOCALES, THEME_KEY, type Locale } from "./prefs-script";
export type ThemePref = "system" | "light" | "dark";

const listeners = new Set<() => void>();
const memory = new Map<string, string | null>();

function read(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  let value: string | null = null;
  try {
    value = window.localStorage.getItem(key);
  } catch {
    value = null;
  }
  memory.set(key, value);
  return value;
}

export function writePref(key: string, value: string | null) {
  memory.set(key, value);
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* private mode: the choice lasts for this tab */
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key && [CURRENCY_KEY, LOCALE_KEY, THEME_KEY].includes(event.key)) {
      memory.delete(event.key);
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function isLocale(value: string | null | undefined): value is Locale {
  return Boolean(value) && (SUPPORTED_LOCALES as readonly string[]).includes(value as string);
}

/** The browser's preferred language when the storefront supports it, else English. */
export function detectLocale(): Locale {
  try {
    const candidates = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const tag of candidates) {
      const base = (tag ?? "").slice(0, 2).toLowerCase();
      if (isLocale(base)) return base;
    }
  } catch {
    /* no navigator */
  }
  return "en";
}

function clientLocale(): Locale {
  const stored = read(LOCALE_KEY);
  return isLocale(stored) ? stored : detectLocale();
}

function clientTheme(): ThemePref {
  const stored = read(THEME_KEY);
  return stored === "light" || stored === "dark" ? stored : "system";
}

export function useLocalePref(): Locale {
  return useSyncExternalStore(subscribe, clientLocale, () => "en");
}

export function useCurrencyPref(): string | null {
  return useSyncExternalStore(subscribe, () => read(CURRENCY_KEY), () => null);
}

export function useThemePref(): ThemePref {
  return useSyncExternalStore(subscribe, clientTheme, () => "system");
}

/** Applies the theme to <html>: an explicit light/dark, or nothing (follow the system) for "system". */
export function applyTheme(pref: ThemePref) {
  const root = document.documentElement;
  if (pref === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", pref);
}
