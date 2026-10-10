import { ar, arLabels } from "./ar";
import { en, enLabels, type Dictionary, type MessageKey } from "./en";
import { fr, frLabels } from "./fr";
import type { Locale } from "../prefs-script";

export type { Dictionary, MessageKey };

export const DICTIONARIES: Record<Locale, Dictionary> = { en, fr, ar };
export const LABELS: Record<Locale, Record<string, string>> = { en: enLabels, fr: frLabels, ar: arLabels };

/** BCP 47 tag used for dates and numbers in each language. */
export const INTL_LOCALE: Record<Locale, string> = { en: "en-US", fr: "fr-FR", ar: "ar" };
