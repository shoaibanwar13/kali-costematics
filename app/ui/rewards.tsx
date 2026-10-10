"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { track } from "../lib/analytics";
import { api, mediaUrl, type EarnAction, type LoyaltyProgram } from "../lib/api";
import { useApi, useStore } from "../lib/store";
import { ReferralBlock, useLoyalty } from "./retention";
import { ErrorState, Loading } from "./shared";

/**
 * /rewards: the Kali Circle rewards page (the public face of the loyalty program). How it works, every way to
 * earn (from the loyalty setting's earn_actions, so the merchant controls it), tiers, the referral link and the
 * VIP membership. Signed-in shoppers see their balance and can claim the social actions ("Follow us on
 * Instagram" opens the account, then the points are added: an honour system, once per account).
 */

const HERO_IMAGE = "/media/pages/auth-membership.png";

export function RewardsPage() {
  const { t } = useStore();
  const program = useApi("loyalty-program", () => api.loyaltyProgram());
  if (!program.data) return <main className="rewards-page">{program.error ? <ErrorState error={program.error} onRetry={program.reload} /> : <Loading label={t("rewards_loading")} />}</main>;
  return <Rewards program={program.data} />;
}

function Rewards({ program }: { program: LoyaltyProgram }) {
  const { t, money, user } = useStore();
  const loyalty = useLoyalty();
  const vip = useApi("membership-plan", () => api.membership());
  const earned = new Set(loyalty.data?.earned_actions ?? []);
  const points = program.points_per_dollar;

  return (
    <main className="rewards-page">
      <section className="rewards-hero">
        {/* eslint-disable-next-line @next/next/no-img-element -- CMS media is served by the API host */}
        <img className="rewards-hero__image" src={mediaUrl(HERO_IMAGE)} alt="" />
        <div className="rewards-hero__copy">
          <h1>
            <span>{program.program_name}</span> {t("rewards_word")}
          </h1>
          <p>{t("rewards_tagline")}</p>
          {user && loyalty.data ? (
            <div className="rewards-hero__me">
              <b>{t("rewards_my_points", { points: loyalty.data.points.toLocaleString() })}</b>
              <span>{t("rewards_my_tier", { tier: loyalty.data.tier.name })}</span>
              <Link className="button button--light" href="/account/loyalty">
                {t("rewards_view_mine")} <span>↗</span>
              </Link>
            </div>
          ) : (
            <div className="rewards-hero__actions">
              <Link className="button button--outline-light" href="/account/register?next=/rewards">
                {t("rewards_join")}
              </Link>
              <Link className="button button--light" href="/account/login?next=/rewards">
                {t("rewards_sign_in")}
              </Link>
            </div>
          )}
        </div>
      </section>

      <section className="rewards-section rewards-steps">
        <h2>{t("rewards_how_title")}</h2>
        <ol>
          <li>
            <span>1</span>
            <h3>{t("rewards_step_1")}</h3>
            <p>{t("rewards_step_1_body")}</p>
          </li>
          <li>
            <span>2</span>
            <h3>{t("rewards_step_2")}</h3>
            <p>{t(points === 1 ? "rewards_step_2_body_one" : "rewards_step_2_body", { points })}</p>
          </li>
          <li>
            <span>3</span>
            <h3>{t("rewards_step_3")}</h3>
            <p>{t("rewards_step_3_body", { points: program.redeem_step, amount: money(program.redeem_value) })}</p>
          </li>
        </ol>
      </section>

      <section className="rewards-section rewards-earn" aria-labelledby="earn-title">
        <h2 id="earn-title">{t("rewards_earn_title")}</h2>
        {/* Full rows only: three across when the count divides by three (and not by four), otherwise four. */}
        <div className="earn-grid" style={{ ["--earn-columns" as string]: program.earn_actions.length % 4 !== 0 && program.earn_actions.length % 3 === 0 ? 3 : 4 }}>
          {program.earn_actions.map((action) => (
            <EarnTile key={action.key} action={action} done={earned.has(action.key)} signedIn={Boolean(user)} onClaimed={loyalty.reload} />
          ))}
        </div>
      </section>

      <section className="rewards-section rewards-tiers" aria-labelledby="tiers-title">
        <h2 id="tiers-title">{t("rewards_tiers_title")}</h2>
        <div className="rewards-tiers__grid">
          {program.tiers.map((tier) => (
            <div key={tier.key} className={loyalty.data?.tier.key === tier.key ? "rewards-tier rewards-tier--mine" : "rewards-tier"}>
              <p className="eyebrow">{tier.min_spend > 0 ? t("rewards_tier_spend", { amount: money(tier.min_spend) }) : t("rewards_tier_start")}</p>
              <h3>{tier.name}</h3>
              <ul>
                {tier.perks.map((perk) => (
                  <li key={perk}>{perk}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="rewards-section rewards-refer" id="refer" aria-labelledby="refer-title">
        <h2 id="refer-title">{t("rewards_refer_title")}</h2>
        {user && loyalty.data ? (
          <ReferralBlock data={loyalty.data} />
        ) : (
          <div className="rewards-refer__guest">
            <p>{t("rewards_refer_body", { percent: program.referee_discount_percent, points: program.referral_reward_points })}</p>
            <Link className="button button--dark" href="/account/login?next=/rewards%23refer">
              {t("rewards_refer_cta")} <span>↗</span>
            </Link>
          </div>
        )}
      </section>

      {vip.data?.enabled && (
        <section className="rewards-vip">
          <div>
            <p className="eyebrow">{t("vip_eyebrow")}</p>
            <h2>{vip.data.name}</h2>
            <p>{vip.data.tagline}</p>
          </div>
          <Link className="button button--light" href="/vip">
            {t("rewards_vip_cta", { price: money(vip.data.price) })} <span>↗</span>
          </Link>
        </section>
      )}
    </main>
  );
}

function EarnTile({ action, done, signedIn, onClaimed }: { action: EarnAction; done: boolean; signedIn: boolean; onClaimed: () => void }) {
  const { t, setNotice } = useStore();
  const [busy, setBusy] = useState(false);
  const social = action.kind === "social" && Boolean(action.url);
  const headline = action.key === "spend" ? t(action.points === 1 ? "rewards_points_one" : "rewards_points", { points: action.points }) : t("rewards_points", { points: action.points });
  const label = action.key === "spend" ? t("rewards_spend_label", { points: action.points }) : action.label;

  const claim = async () => {
    if (!action.url) return;
    // Open the account first (the shopper follows there), then add the points.
    window.open(action.url, "_blank", "noopener,noreferrer");
    if (!signedIn) return;
    setBusy(true);
    try {
      const result = await api.claimEarnAction(action.key);
      track("earn_action_claim", { key: action.key, awarded: result.awarded });
      if (result.awarded > 0) setNotice(t("rewards_claimed", { points: result.awarded }));
      onClaimed();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : t("err_generic"));
    } finally {
      setBusy(false);
    }
  };

  const body: ReactNode = (
    <>
      <EarnIcon name={action.icon} />
      <b>{headline}</b>
      <span>{label}</span>
      {done && <small className="earn-tile__done">{t("rewards_done")}</small>}
      {social && !done && signedIn && <small className="earn-tile__cta">{t("rewards_follow_claim", { points: action.points })}</small>}
    </>
  );
  // Signed out: hovering (or tapping, or tabbing into) any tile turns it into the invitation to join.
  if (!signedIn) {
    return (
      <div className="earn-tile earn-tile--guest" tabIndex={0}>
        {body}
        <div className="earn-tile__join">
          <Link className="button button--dark" href="/account/register?next=/rewards">
            {t("rewards_sign_up")}
          </Link>
          <p>
            {t("rewards_already_member")} <Link href="/account/login?next=/rewards">{t("rewards_log_in")}</Link>
          </p>
        </div>
      </div>
    );
  }
  return social && !done ? (
    <button type="button" className="earn-tile earn-tile--action" onClick={() => void claim()} disabled={busy}>
      {body}
    </button>
  ) : (
    <div className={done ? "earn-tile earn-tile--done" : "earn-tile"}>{body}</div>
  );
}

/** Line icons for the ways to earn (keyed by the action's `icon`); decorative. */
function EarnIcon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    dollar: <path d="M12 3v18M16.5 7.5c-.6-1.4-2.3-2.2-4.5-2.2-2.6 0-4.3 1.3-4.3 3.1 0 4.4 9 2.3 9 6.8 0 1.9-1.9 3.3-4.7 3.3-2.3 0-4.1-.9-4.8-2.5" />,
    account: <><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6" /></>,
    star: <path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1-4.5-4.3 6.1-.8z" />,
    camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="1" /><path d="m3 6 9 7 9-7" /></>,
    bag: <><path d="M5 8h14l-1 13H6z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></>,
    instagram: <><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.3" cy="6.7" r=".6" /></>,
    tiktok: <path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5M14 3c.5 2.6 2.2 4.2 5 4.5" />,
    facebook: <path d="M14 21v-7.5h2.7l.4-3H14V8.7c0-.9.3-1.5 1.6-1.5h1.6V4.5c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.1H8.4v3H11V21" />,
  };
  return (
    <svg className="earn-tile__icon" viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name] ?? paths.star}
    </svg>
  );
}
