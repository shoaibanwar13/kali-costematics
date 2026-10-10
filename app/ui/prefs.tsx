"use client";

import { useId } from "react";
import { useStore } from "../lib/store";
import type { ThemePref } from "../lib/prefs";

/**
 * Display preferences: currency, language and theme. The header carries compact currency and
 * language pickers; the footer (and the mobile menu) carries all three with labels.
 */
export function CurrencySelect({ compact = false }: { compact?: boolean }) {
  const { currencies, currency, setCurrency, t } = useStore();
  const id = useId();
  if (currencies.length < 2) return null;
  return (
    <span className={compact ? "pref-field pref-field--compact" : "pref-field"}>
      <label htmlFor={id} className={compact ? "sr-only" : undefined}>
        {t("prefs_currency")}
      </label>
      <select id={id} value={currency.code} onChange={(event) => setCurrency(event.target.value)}>
        {currencies.map((option) => (
          <option key={option.code} value={option.code}>
            {compact ? option.code : `${option.code} · ${option.symbol}`}
          </option>
        ))}
      </select>
    </span>
  );
}

export function LanguageSelect({ compact = false }: { compact?: boolean }) {
  const { locales, locale, setLocale, t } = useStore();
  const id = useId();
  if (locales.length < 2) return null;
  return (
    <span className={compact ? "pref-field pref-field--compact" : "pref-field"}>
      <label htmlFor={id} className={compact ? "sr-only" : undefined}>
        {t("prefs_language")}
      </label>
      <select id={id} value={locale} onChange={(event) => setLocale(event.target.value)}>
        {locales.map((option) => (
          <option key={option.code} value={option.code} lang={option.code}>
            {compact ? option.code.toUpperCase() : option.label}
          </option>
        ))}
      </select>
    </span>
  );
}

const THEMES: ThemePref[] = ["system", "light", "dark"];

export function ThemeControl() {
  const { theme, setTheme, t } = useStore();
  const id = useId();
  return (
    <div className="pref-field pref-theme" role="radiogroup" aria-labelledby={id}>
      <span id={id}>{t("prefs_theme")}</span>
      <div>
        {THEMES.map((option) => (
          <button key={option} type="button" role="radio" aria-checked={theme === option} className={theme === option ? "active" : ""} onClick={() => setTheme(option)}>
            {t(`theme_${option}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PrefsPanel({ className = "" }: { className?: string }) {
  const { t } = useStore();
  return (
    <div className={`prefs-panel ${className}`} role="group" aria-label={t("prefs_label")}>
      <CurrencySelect />
      <LanguageSelect />
      <ThemeControl />
    </div>
  );
}
