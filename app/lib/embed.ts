/**
 * App embed mode: website pages opened inside the Kali mobile app's WebView with `?embed=app`
 * (`/shade-passport`, `/skin-check` and `/try-on/{slug}`). Embedded pages never save anything to the website account
 * or to localStorage; results go to the app through `window.ReactNativeWebView.postMessage`.
 */
import { useSyncExternalStore } from "react";

export const EMBED_SOURCE = "kali-web";

export type PassportPayload = { skin_hex: string; depth: string | null; undertone: string | null; confidence: number | null; source: "selfie" };
/** `shade_hex` is null for products without shades (skincare from the Skin Check routine). */
export type AddToBagPayload = { slug: string; product_id: number; variant_id: number | null; shade_hex: string | null };
/** A Skin Check reading: the answers and, for a selfie, the six 0-100 scores. The app saves it to the skin diary. */
export type SkinCheckPayload = {
  source: "selfie" | "quiz";
  skin_type: string | null;
  concerns: string[];
  scores: Record<string, number>;
  confidence: number | null;
  note: string | null;
};

export type EmbedMessage =
  | { type: "passport"; payload: PassportPayload }
  | { type: "add-to-bag"; payload: AddToBagPayload }
  /** "Shop this look" from the try-on studio: every shade in the look, each an exact variant. */
  | { type: "add-many-to-bag"; payload: { items: AddToBagPayload[] } }
  /** Posted once when a Skin Check reading is ready. */
  | { type: "skin-check"; payload: SkinCheckPayload }
  | { type: "close" }
  | { type: "ready" };

declare global {
  interface Window {
    /** Injected by react-native-webview inside the Kali app. */
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

/** True when the current URL asks for app embed mode. Safe to call on the server (always false there). */
export function isEmbedded(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).get("embed") === "app";
  } catch {
    return false;
  }
}

const noopSubscribe = () => () => undefined;

/**
 * Embed mode as a hook. The server render (and hydration) always sees `false`, and the client switches
 * right after, so there is no hydration mismatch. The app keeps its spinner up until the "ready" message.
 */
export function useEmbedded(): boolean {
  return useSyncExternalStore(noopSubscribe, isEmbedded, () => false);
}

/** Whether the app's bridge is present (false when someone opens an embed URL in a normal browser). */
export function hasAppBridge(): boolean {
  return typeof window !== "undefined" && typeof window.ReactNativeWebView?.postMessage === "function";
}

export function useAppBridge(): boolean {
  return useSyncExternalStore(noopSubscribe, hasAppBridge, () => true);
}

/** Sends a message to the app. Resolves to false when there is no bridge to send it through. */
export function postToApp(message: EmbedMessage): boolean {
  if (!hasAppBridge()) return false;
  try {
    window.ReactNativeWebView?.postMessage(JSON.stringify({ source: EMBED_SOURCE, ...message }));
    return true;
  } catch {
    return false;
  }
}

/**
 * A WebView only grants getUserMedia on secure (HTTPS) origins, so embedded pages lead with the native
 * camera through a file input and offer the live camera only when it can actually start.
 */
export function liveCameraAllowed(): boolean {
  return typeof window !== "undefined" && window.isSecureContext === true && typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
}

/** liveCameraAllowed() as a hook: false on the server and during hydration, the real answer right after. */
export function useLiveCameraAllowed(): boolean {
  return useSyncExternalStore(noopSubscribe, liveCameraAllowed, () => false);
}

/** The pages the app embeds. Only these honour `?embed=app`; anywhere else it is ignored. */
export const isEmbeddablePath = (path: string) => /^\/(shade-passport|skin-check)\/?$/.test(path) || /^\/try-on(\/[^/]+)?\/?$/.test(path);

/** True on an embeddable page opened with `?embed=app` (client only). */
export function isEmbeddedPage(): boolean {
  return isEmbedded() && isEmbeddablePath(window.location.pathname);
}
