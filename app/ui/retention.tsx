"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { track } from "../lib/analytics";
import { api, type Loyalty, type LoyaltyTier, type PointsEntry, type Ritual } from "../lib/api";
import { useApi, useStore } from "../lib/store";
import { Async, EmptyState, FormMessage, ProductArt } from "./shared";

/**
 * Kali Circle (points, tiers, referrals) and My Ritual (replenish reminders) in the account area,
 * plus the points teaser on the account overview.
 */

export function useLoyalty() {
  const { user } = useStore();
  return useApi(user ? `loyalty:${user.id}` : null, () => api.loyalty());
}

/** Share URL for a referral code, on whichever storefront origin the shopper is using. */
function referralLink(code: string): string {
  return `${window.location.origin}/account/register?ref=${encodeURIComponent(code)}`;
}

/** 0–100: how far the rolling 12-month spend has moved from this tier's floor towards the next tier. */
function tierProgress(data: Loyalty): number {
  if (!data.next_tier) return 100;
  const floor = data.tier.min_spend;
  const span = data.next_tier.min_spend - floor;
  if (span <= 0) return 100;
  return Math.max(0, Math.min(100, ((data.yearly_spend - floor) / span) * 100));
}

function TierProgress({ data }: { data: Loyalty }) {
  const { t, money } = useStore();
  const progress = tierProgress(data);
  return (
    <div className="tier-progress">
      <div className="tier-progress__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} aria-label={data.next_tier?.name ?? data.tier.name}>
        <span style={{ width: `${progress}%` }} />
      </div>
      <p>
        {data.next_tier && data.spend_to_next_tier !== null
          ? t("loyalty_progress", { amount: money(data.spend_to_next_tier), tier: data.next_tier.name })
          : t("loyalty_top_tier")}
      </p>
    </div>
  );
}

/** Account overview card: balance, tier and progress, linking to the full Kali Circle page. */
export function CircleTeaser() {
  const { t, money } = useStore();
  const loyalty = useLoyalty();
  const data = loyalty.data;
  if (!data || !data.enabled) return null;
  return (
    <Link className="circle-teaser" href="/account/loyalty">
      <div>
        <p className="eyebrow">
          {data.program_name} · {data.tier.name}
        </p>
        <b>{t("circle_teaser_points", { points: data.points })}</b>
        <small>
          {t("circle_teaser_worth", { amount: money(data.points_value) })}
          {data.pending_points > 0 ? ` · ${t("circle_teaser_pending", { points: data.pending_points })}` : ""}
        </small>
      </div>
      <div className="circle-teaser__tier">
        <div className="tier-progress__bar" aria-hidden="true">
          <span style={{ width: `${tierProgress(data)}%` }} />
        </div>
        <small>{data.next_tier && data.spend_to_next_tier !== null ? t("circle_teaser_next", { amount: money(data.spend_to_next_tier), tier: data.next_tier.name }) : t("circle_teaser_top")}</small>
        <span className="circle-teaser__cta">{t("circle_view")}</span>
      </div>
    </Link>
  );
}

function entryLabel(entry: PointsEntry, t: ReturnType<typeof useStore>["t"]) {
  // Earn actions and reviews carry an id after the colon ("action:signup", "review:12"); the note says which.
  const reason = entry.reason.split(":")[0];
  return t(`reason_${reason}`, reason.replace(/_/g, " "));
}

/** VIP membership status in the account's Kali Circle page, and the way to the rewards page. */
function VipStatus() {
  const { t, date, money, user } = useStore();
  const mine = useApi(user ? `membership:${user.id}` : null, () => api.myMembership());
  const plan = mine.data?.plan;
  if (!plan?.enabled) return null;
  return (
    <section className={mine.data?.active ? "loyalty-vip loyalty-vip--member" : "loyalty-vip"}>
      <div>
        <p className="eyebrow">{t("vip_eyebrow")}</p>
        <h3>{plan.name}</h3>
        <p>{mine.data?.active ? t("vip_member_until", { date: date(mine.data.ends_at ?? "") }) : plan.tagline}</p>
      </div>
      <div className="loyalty-vip__actions">
        <Link className="button button--dark" href="/vip">
          {mine.data?.active ? t("vip_manage") : t("vip_join", { price: money(plan.price) })} <span>↗</span>
        </Link>
        <Link className="text-link" href="/rewards">
          {t("rewards_more_ways")}
        </Link>
      </div>
    </section>
  );
}

export function ReferralBlock({ data }: { data: Loyalty }) {
  const { t } = useStore();
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const link = referralLink(data.referral_code);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // Older browsers or a denied permission: select the text so the shopper can copy it themselves.
      inputRef.current?.select();
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2400);
    track("referral_share", { method: "copy" });
  };
  const share = async () => {
    try {
      await navigator.share({ title: data.program_name, text: t("referral_share_text", { percent: data.referee_discount_percent }), url: link });
      track("referral_share", { method: "native" });
    } catch (err) {
      // AbortError means the shopper closed the share sheet; anything else falls back to copying.
      if (!(err instanceof DOMException && err.name === "AbortError")) await copy();
    }
  };
  return (
    <section className="loyalty-referral" aria-labelledby="referral-title">
      <div>
        <p className="eyebrow">{t("referral_code")}</p>
        <h3 id="referral-title">{t("referral_title", { percent: data.referee_discount_percent, points: data.referral_reward_points })}</h3>
        <p>{t("referral_body", { percent: data.referee_discount_percent, points: data.referral_reward_points })}</p>
        <p className="loyalty-referral__stats">{t("referral_stats", { total: data.referrals.total, rewarded: data.referrals.rewarded })}</p>
      </div>
      <div className="loyalty-referral__share">
        <b className="loyalty-referral__code" dir="ltr">
          {data.referral_code}
        </b>
        <label className="sr-only" htmlFor="referral-link">
          {t("referral_copy")}
        </label>
        <input id="referral-link" ref={inputRef} readOnly value={link} dir="ltr" onFocus={(event) => event.target.select()} />
        <div className="button-row">
          <button type="button" className="button button--dark" onClick={copy} aria-live="polite">
            {copied ? t("referral_copied") : t("referral_copy")} <span>{copied ? "✓" : "↗"}</span>
          </button>
          {canShare && (
            <button type="button" className="text-link" onClick={share}>
              {t("referral_share")}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function TierCard({ tier, current }: { tier: LoyaltyTier; current: boolean }) {
  const { t, money } = useStore();
  return (
    <article className={current ? "tier-card tier-card--current" : "tier-card"}>
      <p className="eyebrow">{current ? t("loyalty_current") : t("loyalty_tier_from", { amount: money(tier.min_spend) })}</p>
      <h4>{tier.name}</h4>
      <p className="tier-card__multiplier">{t("loyalty_multiplier", { multiplier: tier.multiplier })}</p>
      <ul>
        {tier.perks.map((perk) => (
          <li key={perk}>{perk}</li>
        ))}
      </ul>
      {current && tier.min_spend > 0 && <small>{t("loyalty_tier_from", { amount: money(tier.min_spend) })}</small>}
    </article>
  );
}

export function LoyaltyPage() {
  const { t, money, date } = useStore();
  const loyalty = useLoyalty();
  const viewed = useRef(false);
  const data = loyalty.data;
  useEffect(() => {
    if (!data || viewed.current) return;
    viewed.current = true;
    track("loyalty_view", { tier: data.tier.key, points: data.points, pending: data.pending_points });
  }, [data]);
  return (
    <>
      <div className="account-title">
        <p className="eyebrow">{t("loyalty_eyebrow")}</p>
        <h2>{data?.program_name ?? t("nav_loyalty")}</h2>
      </div>
      <Async resource={loyalty} loadingLabel={t("loyalty_loading")}>
        {(value) => (
          <div className="loyalty">
            <p className="loyalty__intro">{t("loyalty_intro")}</p>
            {!value.enabled && <p className="form-message form-message--success">{t("loyalty_disabled")}</p>}
            <section className="loyalty-hero">
              <div className="loyalty-points">
                <span className="eyebrow">{t("loyalty_available")}</span>
                <b>{value.points.toLocaleString()}</b>
                <small>{t("loyalty_points")}</small>
                <p>{t("loyalty_worth", { amount: money(value.points_value) })}</p>
                <p className="loyalty-points__hint">{t("loyalty_redeem_hint", { step: value.redeem_step, value: money(value.redeem_value) })}</p>
                {value.pending_points > 0 && <p className="loyalty-points__pending">{t("loyalty_pending", { points: value.pending_points })}</p>}
              </div>
              <div className="loyalty-tier">
                <p className="eyebrow">{t("loyalty_tier_eyebrow")}</p>
                <h3>{value.tier.name}</h3>
                <p className="tier-card__multiplier">{t("loyalty_multiplier", { multiplier: value.tier.multiplier })}</p>
                <ul>
                  {value.tier.perks.map((perk) => (
                    <li key={perk}>{perk}</li>
                  ))}
                </ul>
                <TierProgress data={value} />
                <small>{t("loyalty_year_spend", { amount: money(value.yearly_spend) })}</small>
              </div>
            </section>
            <VipStatus />
            {value.enabled && <ReferralBlock data={value} />}
            <section className="loyalty-tiers" aria-labelledby="tiers-title">
              <h3 id="tiers-title">{t("loyalty_tiers_title")}</h3>
              <div>
                {value.tiers.map((tier) => (
                  <TierCard key={tier.key} tier={tier} current={tier.key === value.tier.key} />
                ))}
              </div>
            </section>
            <section className="loyalty-history" aria-labelledby="history-title">
              <h3 id="history-title">{t("loyalty_history_title")}</h3>
              {value.history.length ? (
                <ul>
                  {value.history.map((entry) => {
                    const reversed = entry.status.startsWith("reversed");
                    return (
                      <li key={entry.id} className={reversed ? "is-reversed" : ""}>
                        <span>{date(entry.created_at, { month: "short", day: "numeric", year: "numeric" })}</span>
                        <span>
                          <b>{entryLabel(entry, t)}</b>
                          {entry.note && <small>{entry.note}</small>}
                        </span>
                        <span>{entry.status === "pending" ? <i>{t("entry_pending")}</i> : reversed ? <i>{t("entry_reversed")}</i> : null}</span>
                        <b className={entry.delta < 0 ? "loyalty-history__delta is-minus" : "loyalty-history__delta"} dir="ltr">
                          {entry.delta > 0 ? "+" : "−"}
                          {Math.abs(entry.delta).toLocaleString()}
                        </b>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="secure-note">{t("loyalty_history_empty")}</p>
              )}
            </section>
          </div>
        )}
      </Async>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// My Ritual
// ---------------------------------------------------------------------------------------------

function RitualRow({ ritual, onDone, onChange }: { ritual: Ritual; onDone: (id: number, message: string) => void; onChange: (next: Ritual, message: string) => void }) {
  const { t, date, addToCart, money } = useStore();
  const [busy, setBusy] = useState<"reorder" | "snooze" | "dismiss" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const product = ritual.product;
  const variant = product.variants?.find((item) => item.id === ritual.variant_id);
  const available = variant ? variant.available : product.stock > 0;
  const act = async (kind: "reorder" | "snooze" | "dismiss") => {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "reorder") {
        const shade = ritual.shade_hex && product.shades.includes(ritual.shade_hex) ? ritual.shade_hex : "Default";
        const ok = await addToCart(product, shade, 1, { variantId: ritual.variant_id });
        if (!ok) return;
        await api.ritualAction(ritual.id, { action: "reordered" });
        track("ritual_reorder", { product_id: product.id, variant_id: ritual.variant_id, status: ritual.status });
        onDone(ritual.id, t("ritual_reordered"));
      } else if (kind === "snooze") {
        const next = await api.ritualAction(ritual.id, { action: "snooze", days: 14 });
        track("ritual_snooze", { product_id: product.id, days: 14 });
        onChange(next, t("ritual_snoozed"));
      } else {
        await api.ritualAction(ritual.id, { action: "dismissed" });
        onDone(ritual.id, t("ritual_dismissed"));
      }
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t("ritual_error"));
    } finally {
      setBusy(null);
    }
  };
  const due = ritual.status === "sent";
  return (
    <article className={due ? "ritual ritual--due" : "ritual"}>
      <ProductArt product={product} />
      <div className="ritual__body">
        <p className={due ? "ritual__when ritual__when--due" : "ritual__when"}>{due ? t("running_low") : t("runs_out", { date: date(ritual.due_at, { month: "long", day: "numeric" }) })}</p>
        <h3>
          <Link href={`/product/${product.slug}`}>{product.name}</Link>
        </h3>
        {ritual.shade_name && (
          <p className="shade-chip">
            <span style={{ background: ritual.shade_hex ?? undefined }} aria-hidden="true" />
            {ritual.shade_name}
          </p>
        )}
        <FormMessage message={error} tone="error" />
      </div>
      <div className="ritual__actions">
        <button className="button button--dark" onClick={() => act("reorder")} disabled={Boolean(busy) || !available}>
          {available ? t("ritual_reorder") : t("sold_out")} <span>{money(variant?.price ?? product.price)}</span>
        </button>
        <div>
          <button className="text-link" onClick={() => act("snooze")} disabled={Boolean(busy)}>
            {t("ritual_snooze")}
          </button>
          <button className="text-link" onClick={() => act("dismiss")} disabled={Boolean(busy)}>
            {t("ritual_dismiss")}
          </button>
        </div>
      </div>
    </article>
  );
}

export function RitualsPage() {
  const { user, t, setNotice } = useStore();
  const list = useApi(user ? `rituals:${user.id}` : null, () => api.rituals());
  // Local edits on top of the loaded list, so an action updates the page without a refetch.
  const [removed, setRemoved] = useState<Set<number>>(new Set());
  const [updated, setUpdated] = useState<Record<number, Ritual>>({});
  const done = (id: number, message: string) => {
    setRemoved((current) => new Set(current).add(id));
    setNotice(message);
  };
  const change = (next: Ritual, message: string) => {
    setUpdated((current) => ({ ...current, [next.id]: next }));
    setNotice(message);
  };
  return (
    <>
      <div className="account-title">
        <p className="eyebrow">{t("rituals_eyebrow")}</p>
        <h2>{t("rituals_title")}</h2>
      </div>
      <p className="loyalty__intro">{t("rituals_intro")}</p>
      <Async resource={list} loadingLabel={t("rituals_loading")}>
        {(rituals) => {
          const visible = rituals
            .filter((ritual) => !removed.has(ritual.id))
            .map((ritual) => updated[ritual.id] ?? ritual)
            .sort((a, b) => a.due_at.localeCompare(b.due_at));
          return visible.length ? (
            <div className="rituals">
              {visible.map((ritual) => (
                <RitualRow key={`${ritual.id}:${ritual.due_at}`} ritual={ritual} onDone={done} onChange={change} />
              ))}
            </div>
          ) : (
            <EmptyState title={t("rituals_empty_title")} body={t("rituals_empty_body")} cta={t("cart_empty_cta")} href="/shop" />
          );
        }}
      </Async>
    </>
  );
}
