"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { anonymousId, track } from "../lib/analytics";
import { api, ApiError, mediaUrl, type ProductDetail, type Review, type ReviewPage } from "../lib/api";
import { usePhone } from "../lib/media";
import { useApi, useStore, type Translate } from "../lib/store";
import { FormMessage, Loading, ErrorState, shadeName, Stars } from "./shared";

export const SKIN_TONES = ["fair", "light", "medium", "tan", "deep", "rich"];
export const SKIN_TYPES = ["dry", "oily", "combination", "normal", "sensitive"];
const SORTS = ["recent", "helpful", "highest", "lowest"];
const MAX_PHOTOS = 4;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const BODY_MIN = 20;
const BODY_MAX = 4000;

const cap = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
/** Skin tones and types in the shopper’s language (the Shade Passport vocabulary); unknown values as sent. */
const toneLabel = (t: Translate, tone: string) => cap(SKIN_TONES.includes(tone) ? t(`depth_${tone}`) : tone);
const typeLabel = (t: Translate, type: string) => cap(SKIN_TYPES.includes(type) ? t(`skin_type_${type}`) : type);

type Filters = { rating?: number; skin_tone?: string; with_photos: boolean; sort: string; page: number };
const INITIAL: Filters = { with_photos: false, sort: "recent", page: 1 };

export function Reviews({ product }: { product: ProductDetail }) {
  const { user, config, t, passport, passportLoaded } = useStore();
  const enabled = config?.flags?.reviews_enabled !== false;
  const [filters, setFilters] = useState<Filters>(INITIAL);
  // "Reviews from people like me": with a Shade Passport, the skin-tone filter defaults to its depth,
  // but only while at least one such review exists and until the shopper picks a tone themselves.
  const [likeMeOff, setLikeMeOff] = useState(false);
  const [writing, setWriting] = useState(false);
  const [thanks, setThanks] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ photos: string[]; index: number } | null>(null);
  // Keep the last page on screen while the next filter combination loads, so the panel does not jump.
  const [stale, setStale] = useState<ReviewPage | null>(null);
  // Phones: the summary and three reviews, then "See all", so the reviews do not bury the rest of the page.
  const phone = usePhone();
  const [allShown, setAllShown] = useState(false);
  const depth = passport?.depth ?? null;
  // The summary counts are product-wide (not filtered), so any loaded page says whether this depth has reviews.
  const depthCount = depth && stale ? (stale.summary.skin_tones[depth] ?? 0) : null;
  const likeMe = Boolean(depth) && !likeMeOff && filters.skin_tone === undefined && depthCount !== 0;
  const skinTone = filters.skin_tone ?? (likeMe && depth ? depth : undefined);
  const query = { ...filters, skin_tone: skinTone };
  // Wait for the Passport so the first request already carries the shopper's depth.
  const key = enabled && passportLoaded ? `reviews:${product.slug}:${user?.id ?? "guest"}:${JSON.stringify(query)}` : null;
  const reviews = useApi(key, () =>
    api.reviews(product.slug, {
      page: query.page,
      limit: 10,
      sort: query.sort,
      rating: query.rating,
      skin_tone: query.skin_tone,
      with_photos: query.with_photos,
    }),
  );
  if (reviews.data && reviews.data !== stale) setStale(reviews.data);
  const data = reviews.data ?? stale;

  if (!enabled) return null;

  const update = (patch: Partial<Filters>) => {
    if ("skin_tone" in patch) setLikeMeOff(true);
    setFilters((current) => ({ ...current, page: 1, ...patch }));
  };
  const showAllTones = () => {
    setLikeMeOff(true);
    setFilters((current) => ({ ...current, page: 1, skin_tone: undefined }));
  };
  const filtered = filters.rating !== undefined || Boolean(skinTone) || filters.with_photos;
  const likeMeActive = likeMe && Boolean(depthCount);
  const summary = data?.summary;
  const signInHref = `/account/login?next=${encodeURIComponent(`/product/${product.slug}#reviews`)}`;

  const cta = !data ? null : data.can_review ? (
    <button className="text-link" onClick={() => setWriting((open) => !open)} aria-expanded={writing} aria-controls="review-form">
      {writing ? t("review_cancel", "Cancel review") : t("review_write", "Write a review")}
    </button>
  ) : !user ? (
    <Link className="text-link" href={signInHref}>
      {t("review_sign_in", "Sign in to write a review")}
    </Link>
  ) : data.review_block_reason ? (
    <p className="reviews-reason">{data.review_block_reason}</p>
  ) : null;

  return (
    <section className="section reviews" id="reviews" aria-labelledby="reviews-title">
      <div className="section-head">
        <div>
          <p className="eyebrow">{t("reviews_eyebrow", "REVIEWS")}</p>
          <h2 id="reviews-title">{t("reviews_title", "In their words")}</h2>
        </div>
        {cta}
      </div>
      <FormMessage message={thanks} tone="success" />
      {writing && data?.can_review && (
        <ReviewForm
          product={product}
          onCancel={() => setWriting(false)}
          onDone={() => {
            setWriting(false);
            setThanks(t("review_thanks", "Thanks! Your review will appear once approved."));
            reviews.reload();
          }}
        />
      )}
      {!data ? (
        reviews.error ? <ErrorState error={reviews.error} onRetry={reviews.reload} /> : <Loading label={t("rv_loading")} />
      ) : summary && summary.count === 0 ? (
        <div className="reviews-empty">
          <p>{t("reviews_empty", "No reviews yet. Be the first to share how it wears.")}</p>
        </div>
      ) : (
        summary && (
          <div className="reviews-layout">
            <aside className="reviews-summary" aria-label={t("rv_summary_label")}>
              <p className="reviews-average">{summary.average.toFixed(1)}</p>
              <Stars value={summary.average} />
              <p className="reviews-count">
                {t(summary.count === 1 ? "review_count_one" : "review_count", { count: summary.count })}
              </p>
              <div className="reviews-bars">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = summary.distribution[String(star)] ?? 0;
                  const active = filters.rating === star;
                  return (
                    <button
                      key={star}
                      className={active ? "active" : ""}
                      aria-pressed={active}
                      disabled={count === 0 && !active}
                      onClick={() => update({ rating: active ? undefined : star })}
                      aria-label={t(active ? "rv_star_filter_remove" : "rv_star_filter", { star, count })}
                    >
                      <span>{star}★</span>
                      <span className="reviews-bar">
                        <span style={{ width: `${summary.count ? (count / summary.count) * 100 : 0}%` }} />
                      </span>
                      <span>{count}</span>
                    </button>
                  );
                })}
              </div>
              {Object.values(summary.skin_tones).some((count) => count > 0) && (
                <div className="reviews-tones">
                  <p className="eyebrow">{t("rv_tones")}</p>
                  <div>
                    {SKIN_TONES.filter((tone) => (summary.skin_tones[tone] ?? 0) > 0).map((tone) => {
                      const active = skinTone === tone;
                      return (
                        <button key={tone} className={active ? "active" : ""} aria-pressed={active} onClick={() => update({ skin_tone: active ? undefined : tone })}>
                          {toneLabel(t, tone)} · {summary.skin_tones[tone]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </aside>
            <div className="reviews-main">
              {likeMeActive && depth && (
                <p className="reviews-like-me" role="status">
                  {t("rv_like_me", { depth: t(`depth_${depth}`) })} ·{" "}
                  <button className="text-link" onClick={showAllTones}>
                    {t("rv_show_all")}
                  </button>
                </p>
              )}
              <div className="reviews-controls">
                <label>
                  {t("rv_rating")}
                  <select value={filters.rating ?? ""} onChange={(e) => update({ rating: e.target.value ? Number(e.target.value) : undefined })}>
                    <option value="">{t("rv_all_ratings")}</option>
                    {[5, 4, 3, 2, 1].map((star) => (
                      <option key={star} value={star}>
                        {t(star === 1 ? "rv_stars_one" : "rv_stars", { count: star })}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("rv_skin_tone")}
                  <select value={skinTone ?? ""} onChange={(e) => update({ skin_tone: e.target.value || undefined })}>
                    <option value="">{t("rv_all_tones")}</option>
                    {SKIN_TONES.map((tone) => (
                      <option key={tone} value={tone}>
                        {toneLabel(t, tone)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="reviews-check">
                  <input type="checkbox" checked={filters.with_photos} onChange={(e) => update({ with_photos: e.target.checked })} /> {t("rv_with_photos", { count: summary.with_photos })}
                </label>
                <label>
                  {t("rv_sort")}
                  <select value={filters.sort} onChange={(e) => update({ sort: e.target.value })}>
                    {SORTS.map((option) => (
                      <option key={option} value={option}>
                        {t(`rv_sort_${option}`)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div aria-live="polite" aria-busy={reviews.loading}>
                {data.items.length === 0 ? (
                  <div className="reviews-empty">
                    <p>{t("rv_no_match")}</p>
                    {filtered && (
                      <button
                        className="text-link"
                        onClick={() => {
                          setLikeMeOff(true);
                          setFilters(INITIAL);
                        }}
                      >
                        {t("clear_filters", "Clear filters")}
                      </button>
                    )}
                  </div>
                ) : (
                  (phone && !allShown ? data.items.slice(0, 3) : data.items).map((review) => (
                    <ReviewItem key={review.id} review={review} productId={product.id} onPhoto={(index) => setLightbox({ photos: review.photos, index })} />
                  ))
                )}
              </div>
              {phone && !allShown && data.items.length > 3 && (
                <button type="button" className="button reviews-more" onClick={() => setAllShown(true)}>
                  {t("rv_see_all_count", { count: data.total })} <span>↓</span>
                </button>
              )}
              {data.pages > 1 && (!phone || allShown) && (
                <nav className="pager" aria-label={t("rv_pages_label")}>
                  <button className="text-link" disabled={data.page <= 1} onClick={() => setFilters((c) => ({ ...c, page: c.page - 1 }))}>
                    {t("rv_newer")}
                  </button>
                  <span>{t("rv_page_of", { page: data.page, pages: data.pages })}</span>
                  <button className="text-link" disabled={data.page >= data.pages} onClick={() => setFilters((c) => ({ ...c, page: c.page + 1 }))}>
                    {t("rv_more")}
                  </button>
                </nav>
              )}
            </div>
          </div>
        )
      )}
      {lightbox && <PhotoViewer photos={lightbox.photos} start={lightbox.index} onClose={() => setLightbox(null)} />}
    </section>
  );
}

function ReviewItem({ review, productId, onPhoto }: { review: Review; productId: number; onPhoto: (index: number) => void }) {
  const { user, setNotice, t, date } = useStore();
  const [vote, setVote] = useState<{ count: number; voted: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const count = vote?.count ?? review.helpful_count;
  const helpful = async () => {
    setBusy(true);
    try {
      const result = await api.reviewHelpful(review.id, user ? null : anonymousId());
      setVote({ count: result.helpful_count, voted: true });
      if (result.voted) track("review_helpful", { product_id: productId, review_id: review.id });
    } catch (error) {
      setNotice(error instanceof ApiError && error.status === 409 ? t("rv_own_vote") : error instanceof Error ? error.message : t("rv_vote_error"));
    } finally {
      setBusy(false);
    }
  };
  const details = [
    review.shade_name ? { label: t("shade_label"), value: review.shade_name, hex: review.shade_hex } : null,
    review.skin_tone ? { label: t("rv_skin_tone"), value: toneLabel(t, review.skin_tone) } : null,
    review.skin_type ? { label: t("rv_skin_type"), value: typeLabel(t, review.skin_type) } : null,
  ].filter((item): item is { label: string; value: string; hex?: string | null } => item !== null);
  return (
    <article className="review">
      <div className="review__head">
        <Stars value={review.rating} />
        <h3>{review.title}</h3>
      </div>
      <p className="review__meta">
        <b>{review.author_name}</b> · {date(review.created_at, { month: "short", day: "2-digit", year: "numeric" })}
        {review.verified_purchase && <span className="review__verified">{t("rv_verified")}</span>}
      </p>
      <p className="review__body">{review.body}</p>
      {details.length > 0 && (
        <dl className="review__details">
          {details.map((item) => (
            <div key={item.label}>
              <dt>{item.label}</dt>
              <dd>
                {item.hex && <span className="review__swatch" style={{ background: item.hex }} aria-hidden="true" />}
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {review.photos.length > 0 && (
        <div className="review__photos">
          {review.photos.map((photo, index) => (
            <button key={photo} onClick={() => onPhoto(index)} aria-label={t("rv_open_photo", { index: index + 1, total: review.photos.length, name: review.author_name })}>
              {/* eslint-disable-next-line @next/next/no-img-element -- customer uploads are served by the API host */}
              <img src={mediaUrl(photo)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      {review.reply && (
        <div className="review__reply">
          <b>{t("rv_reply")}</b>
          <p>{review.reply}</p>
        </div>
      )}
      <button className="review__helpful" onClick={helpful} disabled={busy || Boolean(vote?.voted)} aria-pressed={Boolean(vote?.voted)}>
        {t("rv_helpful", { count })}
      </button>
    </article>
  );
}

function PhotoViewer({ photos, start, onClose }: { photos: string[]; start: number; onClose: () => void }) {
  const { t } = useStore();
  const [index, setIndex] = useState(start);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") setIndex((i) => (i + 1) % photos.length);
      if (event.key === "ArrowLeft") setIndex((i) => (i - 1 + photos.length) % photos.length);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [onClose, photos.length]);
  return (
    <div className="photo-viewer" role="dialog" aria-modal="true" aria-label={t("rv_photo_label")}>
      <button ref={closeRef} className="overlay-close" onClick={onClose}>
        {t("close")} ×
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={mediaUrl(photos[index])} alt={t("rv_customer_photo", { index: index + 1, total: photos.length })} />
      {photos.length > 1 && (
        <div className="photo-viewer__nav">
          <button className="text-link" onClick={() => setIndex((i) => (i - 1 + photos.length) % photos.length)}>
            {t("rv_previous")}
          </button>
          <span>
            {index + 1} / {photos.length}
          </span>
          <button className="text-link" onClick={() => setIndex((i) => (i + 1) % photos.length)}>
            {t("rv_next")}
          </button>
        </div>
      )}
    </div>
  );
}

function ReviewForm({ product, onDone, onCancel }: { product: ProductDetail; onDone: () => void; onCancel: () => void }) {
  const { t } = useStore();
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [shade, setShade] = useState("");
  const [skinTone, setSkinTone] = useState("");
  const [skinType, setSkinType] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    // Move focus into the form when it opens so keyboard and screen-reader users land on it.
    formRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, []);

  const addPhotos = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []).slice(0, MAX_PHOTOS - photos.length);
    event.target.value = "";
    if (!files.length) return;
    setError(null);
    setUploading(true);
    try {
      for (const file of files) {
        if (file.size > MAX_PHOTO_BYTES) {
          setError(t("rv_err_too_big", { name: file.name }));
          continue;
        }
        const { url } = await api.uploadReviewPhoto(file);
        setPhotos((current) => (current.length < MAX_PHOTOS ? [...current, url] : current));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("rv_err_upload"));
    } finally {
      setUploading(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (rating < 1) return setError(t("rv_err_rating"));
    if (title.trim().length < 2) return setError(t("rv_err_title"));
    if (body.trim().length < BODY_MIN) return setError(t("rv_err_body", { count: BODY_MIN }));
    setBusy(true);
    try {
      await api.createReview(product.slug, {
        rating,
        title: title.trim(),
        body: body.trim(),
        shade_hex: shade || null,
        skin_tone: skinTone || null,
        skin_type: skinType || null,
        photo_urls: photos,
      });
      track("review_submit", { product_id: product.id, rating, photos: photos.length });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("rv_err_send"));
      setBusy(false);
    }
  };

  const remaining = BODY_MIN - body.trim().length;
  return (
    <form id="review-form" ref={formRef} className="review-form" onSubmit={submit} noValidate aria-labelledby="review-form-title">
      <h3 id="review-form-title">{t("review_form_title", "Your review")}</h3>
      <fieldset className="star-input">
        <legend>{t("rv_rating")}</legend>
        {[1, 2, 3, 4, 5].map((star) => (
          <label key={star} className={star <= rating ? "on" : ""}>
            <input type="radio" name="rating" value={star} checked={rating === star} onChange={() => setRating(star)} />
            <span aria-hidden="true">★</span>
            <span className="sr-only">{t(star === 1 ? "rv_stars_one" : "rv_stars", { count: star })}</span>
          </label>
        ))}
      </fieldset>
      <div className="form-grid">
        <label className="span-2">
          {t("rv_title")}
          <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder={t("rv_title_ph")} required />
        </label>
        <label className="span-2">
          {t("rv_body")}
          <textarea
            value={body}
            maxLength={BODY_MAX}
            rows={5}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t("rv_body_ph")}
            aria-describedby="review-body-hint"
            required
          />
          <small id="review-body-hint" className="field-hint">
            {remaining > 0 ? t(remaining === 1 ? "rv_chars_left_one" : "rv_chars_left", { count: remaining }) : `${body.length} / ${BODY_MAX}`}
          </small>
        </label>
        {product.shades.length > 0 && (
          <label>
            {product.wear_type ? t("colour_label") : t("rv_shade_worn")}
            <select value={shade} onChange={(e) => setShade(e.target.value)}>
              <option value="">{t("rv_not_specified")}</option>
              {product.shades.map((hex) => (
                <option key={hex} value={hex}>
                  {shadeName(product, hex)}
                </option>
              ))}
            </select>
          </label>
        )}
        {/* Skin tone and type say nothing about a bag or a necklace. */}
        {!product.wear_type && <label>
          {t("rv_skin_tone_opt")}
          <select value={skinTone} onChange={(e) => setSkinTone(e.target.value)}>
            <option value="">{t("rv_not_specified")}</option>
            {SKIN_TONES.map((tone) => (
              <option key={tone} value={tone}>
                {toneLabel(t, tone)}
              </option>
            ))}
          </select>
        </label>}
        {!product.wear_type && <label>
          {t("rv_skin_type_opt")}
          <select value={skinType} onChange={(e) => setSkinType(e.target.value)}>
            <option value="">{t("rv_not_specified")}</option>
            {SKIN_TYPES.map((type) => (
              <option key={type} value={type}>
                {typeLabel(t, type)}
              </option>
            ))}
          </select>
        </label>}
        <div className="span-2 review-form__photos">
          <label>
            {t("rv_photos", { count: MAX_PHOTOS })}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" multiple onChange={addPhotos} disabled={uploading || photos.length >= MAX_PHOTOS} />
          </label>
          {uploading && <p className="field-hint">{t("rv_uploading")}</p>}
          {photos.length > 0 && (
            <ul>
              {photos.map((url, index) => (
                <li key={url}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={mediaUrl(url)} alt={t("rv_your_photo", { index: index + 1 })} />
                  <button type="button" className="remove" onClick={() => setPhotos((current) => current.filter((item) => item !== url))}>
                    {t("remove")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <FormMessage message={error} tone="error" />
      <div className="button-row">
        <button className="button button--dark" disabled={busy || uploading}>
          {busy ? t("sending") : t("review_submit", "Submit review")} <span>↗</span>
        </button>
        <button type="button" className="text-link" onClick={onCancel}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
