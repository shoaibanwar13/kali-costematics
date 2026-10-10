"use client";

/**
 * Ways into the Skin Check from elsewhere on the site: a card on the Shade Passport page, a line on skincare
 * product pages and the "Skin diary" card on the account overview. Each renders nothing while the store's
 * `skin_check_enabled` switch is off (or not yet known), so no entry point ever leads to a closed page.
 */
import Link from "next/link";
import { api, type Product } from "../lib/api";
import { useApi, useStore } from "../lib/store";
import "./skin-check-links.css";

export const SKIN_CHECK_ROUTE = "/skin-check";
/** Categories whose products are skincare (the API's default list, backend/app/defaults.py SKIN_CHECK). */
const SKIN_CATEGORIES = new Set(["skin", "skincare", "skin care"]);

/** True once the config says the Skin Check is on. */
export function useSkinCheckEnabled(): boolean {
  const { config } = useStore();
  return Boolean(config) && config?.flags.skin_check_enabled !== false;
}

/** Skincare, not make-up, bags or jewellery. */
export const isSkincare = (product: Pick<Product, "category" | "wear_type">) => !product.wear_type && SKIN_CATEGORIES.has(product.category.trim().toLowerCase());

/** The card under the Shade Passport: the Passport matches colour, the Skin Check looks after the skin itself. */
export function SkinCheckPromo() {
  const { t } = useStore();
  if (!useSkinCheckEnabled()) return null;
  return (
    <aside className="skl-card" aria-labelledby="skl-promo-title">
      <div>
        <p className="eyebrow">{t("skc_promo_eyebrow")}</p>
        <h2 id="skl-promo-title">{t("skc_promo_title")}</h2>
        <p>{t("skc_promo_body")}</p>
      </div>
      <Link className="button button--dark" href={SKIN_CHECK_ROUTE}>
        {t("skc_promo_cta")} <span>↗</span>
      </Link>
    </aside>
  );
}

/** "Not sure it suits your skin? Take the Skin Check", on skincare product pages only. */
export function SkinCheckProductLink({ product }: { product: Pick<Product, "category" | "wear_type"> }) {
  const { t } = useStore();
  if (!useSkinCheckEnabled() || !isSkincare(product)) return null;
  return (
    <p className="skl-line">
      {t("skc_pdp_q")} <Link href={SKIN_CHECK_ROUTE}>{t("skc_pdp_link")} ↗</Link>
    </p>
  );
}

/** The skin diary on the account overview: how many readings, the latest, and the way to the page. */
export function SkinDiaryCard() {
  const { t, user, date } = useStore();
  const enabled = useSkinCheckEnabled();
  const diary = useApi(enabled && user ? `skin-checks:${user.id}` : null, () => api.skinChecks());
  if (!enabled || !user) return null;
  const checks = diary.data?.checks ?? [];
  const latest = checks[0];
  return (
    <section className="skl-card skl-card--account" aria-labelledby="skl-diary-title">
      <div>
        <p className="eyebrow">{t("skc_diary_eyebrow")}</p>
        <h3 id="skl-diary-title">{latest ? t("skc_acc_title", { count: checks.length }) : t("skc_acc_empty_title")}</h3>
        <p>{latest ? t("skc_acc_last", { date: date(latest.created_at, { month: "long", day: "numeric", year: "numeric" }) }) : t("skc_acc_body")}</p>
      </div>
      <Link className="button button--dark" href={latest ? `${SKIN_CHECK_ROUTE}#diary` : SKIN_CHECK_ROUTE}>
        {t(latest ? "skc_acc_open" : "skc_promo_cta")} <span>↗</span>
      </Link>
    </section>
  );
}
