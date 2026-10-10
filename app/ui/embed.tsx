"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { postToApp, useAppBridge } from "../lib/embed";
import { useStore } from "../lib/store";

/**
 * The minimal top bar for standalone pages: an eyebrow, the title and a Close control. In app embed
 * mode Close tells the app to dismiss the WebView, and the page announces "ready" once it has mounted;
 * outside the app (a shared try-on link) Close is a link back to `closeHref`.
 */
export function EmbedBar({ title, eyebrow, embed, closeHref = "/" }: { title: string; eyebrow?: string; embed: boolean; closeHref?: string }) {
  const { t } = useStore();
  const bridge = useAppBridge();
  const announced = useRef(false);
  useEffect(() => {
    if (!embed || announced.current) return;
    announced.current = true;
    postToApp({ type: "ready" });
  }, [embed]);
  return (
    <>
      <header className="embed-bar">
        <div>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1>{title}</h1>
        </div>
        {embed ? (
          <button className="embed-bar__close" onClick={() => postToApp({ type: "close" })} disabled={!bridge}>
            {t("close")} ×
          </button>
        ) : (
          <Link className="embed-bar__close" href={closeHref}>
            {t("close")} ×
          </Link>
        )}
      </header>
      {embed && !bridge && (
        <p className="embed-note" role="note">
          {t("embed_open_in_app")}
        </p>
      )}
    </>
  );
}
