"use client";

import { useEffect, useRef, useState } from "react";
import { useStore } from "../lib/store";

/**
 * "Continue with Google" through Google Identity Services: Google renders its own button (its brand rules) in a
 * popup flow, and hands back an ID token that the API verifies (POST /auth/google). The button appears only
 * when the store has a Google web client ID configured; this site's origin must be listed under the client's
 * "Authorised JavaScript origins" in Google Cloud Console.
 */

type GoogleId = {
  initialize: (options: { client_id: string; callback: (response: { credential?: string }) => void; ux_mode?: "popup"; cancel_on_tap_outside?: boolean; use_fedcm_for_button?: boolean }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, string | number>) => void;
};
declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleId } };
  }
}

const SCRIPT = "https://accounts.google.com/gsi/client";
let loading: Promise<GoogleId> | null = null;

/** Loads Google's script once per page, whichever button asks first. */
function loadGoogle(): Promise<GoogleId> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  loading ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.defer = true;
    script.onload = () => (window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error("unavailable")));
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("unavailable"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export function GoogleSignInButton({ mode, onCredential }: { mode: "signin" | "signup"; onCredential: (credential: string) => void }) {
  const { config, locale, t } = useStore();
  const clientId = config?.flags.google_login_enabled ? config.auth?.google_web_client_id : null;
  const host = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    callback.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    if (!clientId || !host.current) return;
    let cancelled = false;
    const element = host.current;
    loadGoogle()
      .then((google) => {
        if (cancelled) return;
        google.initialize({
          client_id: clientId,
          callback: (response) => response.credential && callback.current(response.credential),
          ux_mode: "popup",
          cancel_on_tap_outside: true,
          use_fedcm_for_button: true,
        });
        element.replaceChildren();
        google.renderButton(element, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "rectangular",
          text: mode === "signup" ? "signup_with" : "continue_with",
          logo_alignment: "center",
          // Google allows 200-400px; match the form column.
          width: Math.max(200, Math.min(400, Math.round(element.getBoundingClientRect().width))),
          locale,
        });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [clientId, mode, locale]);

  if (!clientId) return null;
  return (
    <div className="google-signin">
      {failed ? <p className="secure-note">{t("google_unavailable")}</p> : <div ref={host} className="google-signin__button" />}
      <p className="google-signin__or" aria-hidden="true">
        <span>{t("or_email")}</span>
      </p>
    </div>
  );
}
