"use client";

/**
 * The advertising question (app/lib/pixels.ts). Shown only when the store has an ad pixel connected AND has
 * chosen to ask first (Admin > Settings > Ad pixels > "Ask shoppers before loading"). The answer is kept on
 * this device; agreeing starts the pixels on the page the shopper is on, declining keeps them off.
 * A browser that already says no (Do Not Track, Global Privacy Control) is never asked.
 */
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { consentNeeded, setConsent, subscribeConsent } from "../lib/pixels";
import { useStore } from "../lib/store";
import "./consent.css";

export function ConsentBanner() {
  const { t } = useStore();
  const asking = useSyncExternalStore(subscribeConsent, consentNeeded, () => false);
  if (!asking) return null;
  return (
    <section className="cns" aria-label={t("cns_label")}>
      <p className="cns__text">
        {t("cns_text")}{" "}
        <Link className="cns__more" href="/privacy" prefetch={false}>
          {t("cns_more")}
        </Link>
      </p>
      <div className="cns__actions">
        <button type="button" className="cns__button" onClick={() => setConsent("denied")}>
          {t("cns_decline")}
        </button>
        <button type="button" className="cns__button cns__button--primary" onClick={() => setConsent("granted")}>
          {t("cns_accept")}
        </button>
      </div>
    </section>
  );
}
