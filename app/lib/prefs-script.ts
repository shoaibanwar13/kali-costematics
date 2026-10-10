/** Preference keys shared by the client store and the pre-paint script in app/layout.tsx (no React here). */
export const CURRENCY_KEY = "kali.currency";
export const LOCALE_KEY = "kali.locale";
export const THEME_KEY = "kali.theme";

/** Languages the storefront ships dictionaries for. The config's i18n.locales narrows what is offered. */
export const SUPPORTED_LOCALES = ["en", "fr", "ar"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const RTL_LOCALES: readonly string[] = ["ar"];


/**
 * The inline, render-blocking script for <head>: sets data-theme, lang and dir before paint so a dark
 * or right-to-left visit never flashes the wrong layout. The admin dashboard always stays light and LTR.
 */
export const PREFS_SCRIPT = `(function(){try{var d=document.documentElement,p=location.pathname;if(p==="/admin"||p.indexOf("/admin/")===0){d.setAttribute("data-theme","light");d.setAttribute("data-admin","");return;}var s=window.localStorage,t=s.getItem("${THEME_KEY}");if(t==="light"||t==="dark")d.setAttribute("data-theme",t);var ok=${JSON.stringify(SUPPORTED_LOCALES)},l=s.getItem("${LOCALE_KEY}");if(ok.indexOf(l)<0){l="en";var n=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||"en"];for(var i=0;i<n.length;i++){var b=String(n[i]||"").slice(0,2).toLowerCase();if(ok.indexOf(b)>=0){l=b;break;}}}d.setAttribute("lang",l);d.setAttribute("dir",${JSON.stringify(RTL_LOCALES)}.indexOf(l)>=0?"rtl":"ltr");}catch(e){}})();`;
