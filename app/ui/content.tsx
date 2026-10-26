"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Fragment, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { track } from "../lib/analytics";
import { api, mediaUrl, type Banner, type Category, type ContentPage, type JournalCard as JournalCardData, type Product } from "../lib/api";
import { hasColour, quizColour, quizFinish } from "../lib/passport";
import { useApi, useStore, type PassportPatch } from "../lib/store";
import { BrandStrip } from "./brands";
import { RecentlyViewed } from "./rails";
import { WhatsAppContact } from "./whatsapp";

// Leaflet needs `window`, so the stockist map renders only in the browser.
const StoreMap = dynamic(() => import("./store-map"), { ssr: false });
import { Async, CategoryChips, Emph, EmptyState, ErrorState, FormMessage, Loading, pad, ProductArt, ProductGrid, SectionHead } from "./shared";

/** Loads a CMS page by slug and renders a 404 when the page is missing or unpublished. */
function WithPage({ slug, notFound, className, children }: { slug: string; notFound: ReactNode; className: string; children: (page: ContentPage) => ReactNode }) {
  const page = useApi(`page:${slug}`, () => api.page(slug));
  if (page.error?.status === 404) return <>{notFound}</>;
  if (!page.data) return <main className={className}>{page.error ? <ErrorState error={page.error} onRetry={page.reload} /> : <Loading />}</main>;
  return <>{children(page.data)}</>;
}

/** Renders a translated string, turning each "\n" into a line break. */
function Lines({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, index) => (
        <Fragment key={index}>
          {index > 0 && <br />}
          {line}
        </Fragment>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------------------------

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function Hero({ banners }: { banners: Banner[] }) {
  const { t } = useStore();
  const [index, setIndex] = useState(0);
  const banner = banners[index % Math.max(banners.length, 1)];
  useEffect(() => {
    if (banners.length < 2 || prefersReducedMotion()) return;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % banners.length), banner?.duration_ms ?? 6000);
    return () => clearTimeout(timer);
  }, [index, banners.length, banner?.duration_ms]);
  if (!banner) return null;
  return (
    <section className="hero" style={{ background: banner.bg_hex, color: banner.text_hex }} aria-roledescription="carousel" aria-label={t("home_hero_label")}>
      <div className="hero__copy" key={banner.id} aria-live="polite">
        {banner.eyebrow && <p className="eyebrow">{banner.eyebrow}</p>}
        <h1>
          <Emph text={banner.headline} />
        </h1>
        {banner.subhead && <p>{banner.subhead}</p>}
        <div className="button-row">
          {banner.cta_label && banner.cta_route && (
            <Link className="button button--dark" href={banner.cta_route}>
              {banner.cta_label} <span>↗</span>
            </Link>
          )}
          {banner.cta_label_2 && banner.cta_route_2 && (
            <Link className="text-link" href={banner.cta_route_2}>
              {banner.cta_label_2}
            </Link>
          )}
        </div>
        {!banner.campaign_title && (
          <div className="hero__proofs" aria-label={t("home_hero_values_label")}>
            <span>{t("home_hero_value_1")}</span>
            <span>{t("home_hero_value_2")}</span>
            <span>{t("home_hero_value_3")}</span>
          </div>
        )}
      </div>
      <div className={`hero__art ${banner.image_url ? "hero__art--campaign" : ""}`} aria-label={t("home_hero_art_label")}>
        {banner.image_url ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="hero__photo" src={mediaUrl(banner.image_url)} fetchPriority={index === 0 ? "high" : undefined} alt={banner.eyebrow ? t("home_hero_alt_named", { name: banner.eyebrow }) : t("home_hero_alt")} />
            <div className="hero__campaign-top" aria-hidden="true">
              <span>{t("home_hero_campaign")}</span>
              <span>{pad(index + 1)} / {pad(banners.length)}</span>
            </div>
            <div className="hero__campaign-card">
              <span>{banner.campaign_label || t("home_hero_card_eyebrow")}</span>
              <strong><Lines text={banner.campaign_title || t("home_hero_card_title")} /></strong>
              <small>{banner.campaign_note || t("home_hero_card_note")}</small>
            </div>
            <span className="hero__campaign-seal" aria-hidden="true">K</span>
          </>
        ) : (
          <>
            <span className="hero-stamp">
              {pad(index + 1)} / {(banner.eyebrow ?? "KALI").split("·").pop()?.trim()}
            </span>
            <span className="hero-orbit" />
            <div className="hero-product hero-product--one">
              <span>KALI</span>
              <small>AFTER DARK</small>
            </div>
            <div className="hero-product hero-product--two">
              <span>KALI</span>
              <small>NOIR LASH</small>
            </div>
            <div className="hero-product hero-product--three">
              <span>K</span>
            </div>
            <p className="hero-note">
              <Lines text={t("home_hero_note")} />
            </p>
          </>
        )}
      </div>
      <div className="hero__rail">
        {banners.map((item, i) => (
          <button key={item.id} className={i === index ? "active" : ""} onClick={() => setIndex(i)} aria-label={t("home_hero_slide", { number: i + 1 })} aria-current={i === index}>
            {pad(i + 1)}
          </button>
        ))}
      </div>
    </section>
  );
}

function CategoryTile({ category, index }: { category: Category; index: number }) {
  const { t } = useStore();
  const fallbackArt =
    category.slug === "lips" ? (
      <div className="lip-mark" />
    ) : category.slug === "face" ? (
      <div className="face-orb">
        <span />
      </div>
    ) : category.slug === "eyes" ? (
      <div className="eye-line">K</div>
    ) : /bag|purse|tote/.test(category.slug) ? (
      // A handbag in line art, until the merchant uploads a category photo.
      <svg className="category-art" viewBox="0 0 200 220" style={{ color: category.accent_hex }} aria-hidden="true">
        <path d="M64 92C64 28 136 28 136 92" />
        <path d="M76 92C76 46 124 46 124 92" />
        <path d="M30 92h140l14 100c1 9-5 14-13 14H29c-8 0-14-5-13-14z" />
        <path d="M30 92c22 44 118 44 140 0" />
        <circle cx="100" cy="128" r="8" />
        <path d="M100 136v16" />
      </svg>
    ) : /jewel|accessor/.test(category.slug) ? (
      // A solitaire ring, likewise.
      <svg className="category-art" viewBox="0 0 200 220" style={{ color: category.accent_hex }} aria-hidden="true">
        <circle cx="100" cy="146" r="56" />
        <circle cx="100" cy="146" r="46" />
        <path d="M100 24l34 26-34 42-34-42z" />
        <path d="M66 50h68M84 50l16-26 16 26M84 50l16 42 16-42" />
        <path d="M160 34v18M151 43h18M36 70v12M30 76h12" />
      </svg>
    ) : (
      <div className="category-mark" style={{ color: category.accent_hex }}>
        {category.name[0]}
      </div>
    );
  return (
    <Link href={category.route ?? `/collections/${category.slug}`} className={`category-tile category-tile--${category.slug}`} style={{ background: category.bg_hex, color: category.text_hex }}>
      <span className="category-no">{pad(index + 1)}</span>
      {category.image_url ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- CMS media is served by the API host */}
          <img
            className="category-tile__image"
            src={mediaUrl(category.image_url)}
            srcSet={[640, 1080, 1600].map((width) => `${mediaUrl(category.image_url, width)} ${width}w`).join(", ")}
            sizes="(max-width: 760px) 62vw, 34vw"
            alt=""
            loading="lazy"
          />
          <span className="category-tile__wash" style={{ background: `linear-gradient(180deg,transparent 38%,${category.bg_hex}f2 100%)` }} />
        </>
      ) : fallbackArt}
      <div>
        {category.tagline && <p>{category.tagline}</p>}
        <h2>{category.name}</h2>
        <span>{category.cta_label ?? t("home_shop_category", { name: category.name.toLowerCase() })} ↗</span>
      </div>
    </Link>
  );
}

export function JournalCard({ item, index }: { item: JournalCardData; index: number }) {
  const { t } = useStore();
  return (
    <Link href={`/journal/${item.slug}`} className="journal-card">
      <div className="journal-card__art" style={{ background: item.bg_hex, color: item.text_hex }}>
        {item.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mediaUrl(item.image_url)}
            srcSet={[640, 1080, 1600].map((width) => `${mediaUrl(item.image_url, width)} ${width}w`).join(", ")}
            sizes="(max-width: 760px) 78vw, 34vw"
            alt=""
            loading="lazy"
          />
        ) : (
          <>
            <span>{pad(index + 1)}</span>
            <i>K</i>
          </>
        )}
      </div>
      {item.tag && <p>{item.tag}</p>}
      <h3>{item.title}</h3>
      <span className="journal-arrow">{t("cms_read_story_card")} ↗</span>
    </Link>
  );
}

export function Home() {
  const { t } = useStore();
  const home = useApi("home", () => api.home());
  return (
    <main>
      <Async resource={home} loadingLabel={t("home_loading")}>
        {(data) => {
          const all = new Map<string, Product>();
          data.rails.forEach((rail) => rail.products.forEach((product) => all.set(product.slug, product)));
          const routine = ["glass-skin-serum", "velvet-veil-foundation", "flush-code-blush"].map((slug) => all.get(slug)).filter((p): p is Product => Boolean(p));
          const [edit, ...otherRails] = data.rails;
          const tickerText = data.ticker.map((item) => item.text).join(" ✦ ");
          return (
            <>
              <CategoryChips categories={data.categories} className="category-chips category-chips--home" />
              <Hero banners={data.banners} />
              {tickerText && (
                <div className="ticker" aria-hidden="true">
                  <div>
                    {tickerText} ✦ {tickerText} ✦
                  </div>
                </div>
              )}
              {edit && edit.products.length > 0 && (
                <section className="section section--products">
                  <SectionHead eyebrow={edit.eyebrow} title={edit.title} link={t("shop_all")} href={edit.route} />
                  <ProductGrid products={edit.products.slice(0, 4)} />
                </section>
              )}
              <RecentlyViewed className="section section--products section--recent" />

              {data.categories.length > 0 && (
                <section className={`category-editorial ${data.categories.length !== 3 ? `category-editorial--${[5, 6].includes(data.categories.length) ? data.categories.length : Math.min(data.categories.length, 4)}` : ""}`}>
                  {data.categories.map((category, index) => (
                    <CategoryTile key={category.id} category={category} index={index} />
                  ))}
                </section>
              )}
              <BrandStrip brands={data.brands ?? []} />
              {data.offers.length > 0 && (
                <section className="offer-strip" aria-label={t("home_offers_label")}>
                  {data.offers.map((offer) => (
                    <Link key={offer.id} href={offer.target_route ?? "/shop"} className="offer-card" style={{ background: offer.bg_hex, color: offer.text_hex }}>
                      {offer.badge && <span className="offer-card__badge" style={{ color: offer.accent_hex }}>{offer.badge}</span>}
                      <h3>{offer.title}</h3>
                      {offer.description && <p>{offer.description}</p>}
                      {offer.code && (
                        <p className="offer-card__code">
                          {t("home_offer_code")} <b>{offer.code}</b>
                        </p>
                      )}
                      <span className="offer-card__cta">{t("home_offer_explore")} ↗</span>
                    </Link>
                  ))}
                </section>
              )}
              <section className="manifesto">
                <p className="eyebrow">{t("home_manifesto_eyebrow")}</p>
                <blockquote>
                  {t("home_manifesto_1")} <em>{t("home_manifesto_em")}</em>
                  <Lines text={t("home_manifesto_2")} />
                </blockquote>
                <p className="manifesto-copy">{t("home_manifesto_body")}</p>
                <Link className="text-link text-link--light" href="/our-story">
                  {t("home_our_story")}
                </Link>
              </section>
              {routine.length === 3 && (
                <section className="routine section">
                  <SectionHead eyebrow={t("home_routine_eyebrow")} title={t("home_routine_title")} />
                  <div className="routine-grid">
                    <div className="routine-stage">
                      <div className="routine-products">
                        {routine.map((product) => (
                          <ProductArt key={product.id} product={product} large />
                        ))}
                      </div>
                      <span className="routine-caption">{t("home_routine_caption")}</span>
                    </div>
                    <ol>
                      <li>
                        <span>01</span>
                        <div>
                          <h3>{t("home_routine_1_title")}</h3>
                          <p>{t("home_routine_1_body", { name: routine[0].name })}</p>
                        </div>
                      </li>
                      <li>
                        <span>02</span>
                        <div>
                          <h3>{t("home_routine_2_title")}</h3>
                          <p>{t("home_routine_2_body", { name: routine[1].name })}</p>
                        </div>
                      </li>
                      <li>
                        <span>03</span>
                        <div>
                          <h3>{t("home_routine_3_title")}</h3>
                          <p>{t("home_routine_3_body", { name: routine[2].name })}</p>
                        </div>
                      </li>
                    </ol>
                  </div>
                </section>
              )}
              {otherRails
                .filter((rail) => rail.products.length > 0)
                .map((rail) => (
                  <section className="section section--products" key={rail.key}>
                    <SectionHead eyebrow={rail.eyebrow} title={rail.title} link={t("shop_all")} href={rail.route} />
                    <ProductGrid products={rail.products.slice(0, 4)} />
                  </section>
                ))}
              {data.journal.length > 0 && (
                <section className="journal-strip section">
                  <SectionHead eyebrow={t("home_journal_eyebrow")} title={t("home_journal_title")} link={t("home_journal_link")} href="/journal" />
                  <div className="journal-grid">
                    {data.journal.map((item, index) => (
                      <JournalCard key={item.id} item={item} index={index} />
                    ))}
                  </div>
                </section>
              )}
            </>
          );
        }}
      </Async>
    </main>
  );
}

// ---------------------------------------------------------------------------------------------
// Brand
// ---------------------------------------------------------------------------------------------

function splitQuote(body: string | null): { quote: string; by: string } | null {
  const match = body?.match(/^["“]([\s\S]+?)["”]\s*[-–—]\s*([\s\S]+)$/);
  return match ? { quote: match[1], by: match[2] } : null;
}

export function BrandPage({ slug, notFound }: { slug: "about" | "our-story"; notFound: ReactNode }) {
  const { t } = useStore();
  const story = slug === "our-story";
  return (
    <WithPage slug={slug} notFound={notFound} className="brand-page">
      {(page) => {
        const quote = splitQuote(page.body);
        const paragraphs = quote ? [] : (page.body ?? "").split(/\n{2,}/).filter(Boolean);
        return (
          <main className="brand-page">
            <section className={`brand-hero ${story ? "brand-hero--story" : ""}`}>
              <div>
                {page.eyebrow && <p className="eyebrow">{page.eyebrow}</p>}
                <h1>
                  <Emph text={page.title} />
                </h1>
              </div>
              <div className={`brand-portrait ${page.image_url ? "brand-portrait--photo" : ""}`}>
                {page.image_url ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={mediaUrl(page.image_url)} alt={t(story ? "cms_brand_alt_story" : "cms_brand_alt")} />
                    <span className="brand-portrait__mark" aria-hidden="true">K</span>
                    <div className="brand-portrait__caption">
                      <i>{t(story ? "cms_brand_cap_story" : "cms_brand_cap")}</i>
                      <b>{t(story ? "cms_brand_line_story" : "cms_brand_line")}</b>
                    </div>
                  </>
                ) : (
                  <>
                    <span>K</span>
                    <i>{t(story ? "cms_founders_note" : "cms_brand_cap")}</i>
                  </>
                )}
              </div>
            </section>
            <section className="brand-intro">
              <span className="big-index">01</span>
              <h2>{page.intro}</h2>
              <div>
                {paragraphs.map((text) => (
                  <p key={text}>{text}</p>
                ))}
              </div>
            </section>
            {page.sections.length > 0 && (
              <section className="values">
                <SectionHead eyebrow={t("cms_values_eyebrow")} title={t("cms_values_title")} />
                <div>
                  {page.sections.map((section, index) => (
                    <article key={section.title}>
                      <span>{section.eyebrow ?? pad(index + 1)}</span>
                      <h3>{section.title}</h3>
                      <p>{section.body}</p>
                    </article>
                  ))}
                </div>
              </section>
            )}
            {quote && (
              <section className="founder-note">
                <div className="founder-monogram">AK</div>
                <blockquote>“{quote.quote}”</blockquote>
                <p>{quote.by}</p>
              </section>
            )}
          </main>
        );
      }}
    </WithPage>
  );
}

export function Ingredients({ notFound }: { notFound: ReactNode }) {
  const { t } = useStore();
  return (
    <WithPage slug="ingredients" notFound={notFound} className="ingredients-page">
      {(page) => {
        const exclusions = (page.body?.split(":").slice(1).join(":") ?? "")
          .replace(/\.$/, "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
        return (
          <main className="ingredients-page">
            <section className="ingredient-hero">
              <div className="ingredient-hero__copy">
                {page.eyebrow && <p className="eyebrow">{page.eyebrow}</p>}
                <h1>
                  <Emph text={page.title} />
                </h1>
                {page.intro && <p>{page.intro}</p>}
              </div>
              {page.image_url && (
                <figure className="ingredient-hero__image">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={mediaUrl(page.image_url)} alt={t("cms_ing_alt")} />
                  <figcaption>{t("cms_ing_caption")}</figcaption>
                </figure>
              )}
            </section>
            <section className="ingredient-list">
              {page.sections.map((section, index) => (
                <article key={section.title}>
                  <span>{section.eyebrow ?? pad(index + 1)}</span>
                  <h2>{section.title}</h2>
                  <p>{section.body}</p>
                  <i>+</i>
                </article>
              ))}
            </section>
            {exclusions.length > 0 && (
              <section className="never-list">
                <p className="eyebrow">{t("cms_never_eyebrow")}</p>
                <h2>
                  {t("cms_never_title_1")}
                  <br />
                  {t("cms_never_title_2")}
                </h2>
                <div>
                  {exclusions.map((item) => (
                    <span key={item}>{item[0].toUpperCase() + item.slice(1)}</span>
                  ))}
                </div>
              </section>
            )}
          </main>
        );
      }}
    </WithPage>
  );
}

export function Sustainability({ notFound }: { notFound: ReactNode }) {
  const { t } = useStore();
  return (
    <WithPage slug="sustainability" notFound={notFound} className="impact-page">
      {(page) => {
        const lead = page.intro?.match(/^(\S+%?)\s+(.*)$/);
        const metrics = page.sections.filter((section) => section.value);
        const plan = page.sections.filter((section) => !section.value);
        return (
          <main className="impact-page">
            <section className={`impact-hero ${page.image_url ? "impact-hero--photo" : ""}`}>
              {page.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="impact-hero__image" src={mediaUrl(page.image_url)} alt={t("cms_impact_alt")} />
              )}
              <div className="impact-hero__copy">
                {page.eyebrow && <p className="eyebrow">{page.eyebrow}</p>}
                <h1>
                  <Emph text={page.title} />
                </h1>
              </div>
              {page.intro && (
                <div className="impact-hero__metric">
                  {lead ? (
                    <>
                      <span>{lead[1]}</span>
                      <p>{lead[2]}</p>
                    </>
                  ) : (
                    <p>{page.intro}</p>
                  )}
                </div>
              )}
            </section>
            {metrics.length > 0 && (
              <section className="impact-metrics">
                {metrics.map((metric) => (
                  <article key={metric.title}>
                    <b>{metric.value}</b>
                    <span>{metric.title}</span>
                  </article>
                ))}
              </section>
            )}
            {plan.length > 0 && (
              <section className="impact-plan">
                <SectionHead eyebrow={t("cms_plan_eyebrow")} title={t("cms_plan_title")} />
                <ol>
                  {plan.map((item, index) => (
                    <li key={item.title}>
                      <span>{item.eyebrow ?? pad(index + 1)}</span>
                      <h3>{item.title}</h3>
                      <b>{item.body}</b>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </main>
        );
      }}
    </WithPage>
  );
}

export function Lookbook({ notFound }: { notFound: ReactNode }) {
  const { t } = useStore();
  const products = useApi("products:lookbook", () => api.products({ limit: 4 }));
  return (
    <WithPage slug="lookbook" notFound={notFound} className="lookbook">
      {(page) => (
        <main className="lookbook">
          <header>
            {page.eyebrow && <p className="eyebrow">{page.eyebrow}</p>}
            <h1>
              <Emph text={page.title} />
            </h1>
            {page.intro && <p>{page.intro}</p>}
          </header>
          <div className="look-grid">
            {page.sections.map((look, index) => (
              <article className={`look look--${(index % 3) + 1}`} key={look.title}>
                <span>{look.eyebrow ?? t("cms_look", { number: pad(index + 1) })}</span>
                <div className="look-face">
                  <i />
                </div>
                <h2>{look.title}</h2>
                <p>{look.body}</p>
              </article>
            ))}
          </div>
          <section className="look-products">
            <SectionHead eyebrow={t("cms_looks_eyebrow")} title={t("cms_looks_title")} />
            <Async resource={products}>{(data) => <ProductGrid products={data.items} />}</Async>
          </section>
        </main>
      )}
    </WithPage>
  );
}

// ---------------------------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------------------------

// Subjects are sent to the inbox in English (the team reads them); shoppers see them translated.
const CONTACT_SUBJECTS = ["Product or shade advice", "My order", "Returns", "Press or partnerships"];

export function Contact({ notFound }: { notFound: ReactNode }) {
  const { config, user, t } = useStore();
  const [form, setForm] = useState({ name: "", email: "", subject: CONTACT_SUBJECTS[0], message: "" });
  const [status, setStatus] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [prefilledFor, setPrefilledFor] = useState<number | null>(null);
  if (user && prefilledFor !== user.id) {
    setPrefilledFor(user.id);
    setForm((current) => ({ ...current, name: current.name || user.name, email: current.email || user.email }));
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (form.message.trim().length < 10) return setStatus({ tone: "error", message: t("cms_contact_too_short") });
    setBusy(true);
    setStatus(null);
    try {
      const result = await api.contact({ ...form, name: form.name.trim(), email: form.email.trim(), message: form.message.trim() });
      setStatus({ tone: "success", message: result.message });
      setForm((current) => ({ ...current, message: "" }));
    } catch (err) {
      setStatus({ tone: "error", message: err instanceof Error ? err.message : t("cms_contact_error") });
    } finally {
      setBusy(false);
    }
  };
  const supportEmail = config?.links.support_email ?? "support@kalicosmetic.com";
  const hrefFor = (index: number) => (index === 0 ? `mailto:${supportEmail}` : index === 1 ? "#contact-form" : "/stores");
  return (
    <WithPage slug="contact" notFound={notFound} className="contact-page">
      {(page) => (
        <main className="contact-page">
          <section>
            {page.eyebrow && <p className="eyebrow">{page.eyebrow}</p>}
            <h1>{page.title}</h1>
            {page.intro && <p>{page.intro}</p>}
            {page.image_url && (
              <figure className="contact-care-photo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(page.image_url)} alt={t("cms_contact_alt")} />
                <figcaption><span>{t("cms_contact_real")}</span><b>{t("cms_contact_real_body")}</b></figcaption>
              </figure>
            )}
            <div className="contact-methods">
              {page.sections.map((method, index) => (
                <Link key={method.title} href={hrefFor(index)}>
                  <span>{method.eyebrow}</span>
                  <b>{index === 0 ? supportEmail : method.title}</b>
                  <small>{method.body.replace(/\.$/, "")} ↗</small>
                </Link>
              ))}
              <WhatsAppContact />
            </div>
          </section>
          <section id="contact-form" className="contact-form">
            <p className="eyebrow">{t("cms_contact_eyebrow")}</p>
            <h2>{t("cms_contact_title")}</h2>
            <form onSubmit={submit}>
              <label>
                {t("cms_contact_name")}
                <input placeholder={t("ph_name")} autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
              </label>
              <label>
                {t("cms_contact_email")}
                <input type="email" placeholder="you@example.com" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              </label>
              <label>
                {t("cms_contact_about")}
                <select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}>
                  {CONTACT_SUBJECTS.map((subject, index) => (
                    <option key={subject} value={subject}>
                      {t(`cms_contact_subject_${index + 1}`, subject)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("cms_contact_message")}
                <textarea rows={5} placeholder={t("cms_contact_message_ph")} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required />
              </label>
              <FormMessage message={status?.message ?? null} tone={status?.tone ?? "success"} />
              <button className="button button--dark" disabled={busy}>
                {busy ? t("sending") : t("cms_contact_send")} <span>↗</span>
              </button>
            </form>
          </section>
        </main>
      )}
    </WithPage>
  );
}

export function FAQ({ notFound }: { notFound: ReactNode }) {
  const { t } = useStore();
  const faqs = useApi("faq", () => api.faq());
  return (
    <WithPage slug="faq" notFound={notFound} className="faq-page">
      {(page) => (
        <main className="faq-page">
          <section className="page-hero page-hero--split">
            <div>
              {page.eyebrow && <p className="eyebrow">{page.eyebrow}</p>}
              <h1>{page.title}</h1>
            </div>
            <div>
              <p>{t("cms_faq_cant_find")}</p>
              <Link className="text-link" href="/contact">
                {t("cms_faq_talk")}
              </Link>
            </div>
          </section>
          <section className="faq-list">
            <Async resource={faqs}>
              {(list) =>
                list.map((faq, index) => (
                  <details key={faq.id} open={index === 0}>
                    <summary>
                      <span>{pad(index + 1)}</span>
                      {faq.question}
                      <b>+</b>
                    </summary>
                    <p>{faq.answer}</p>
                  </details>
                ))
              }
            </Async>
          </section>
        </main>
      )}
    </WithPage>
  );
}

const anchor = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export function PolicyPage({ slug, notFound }: { slug: string; notFound: ReactNode }) {
  const { t } = useStore();
  return (
    <WithPage slug={slug} notFound={notFound} className="policy-page">
      {(page) => (
        <main className="policy-page">
          <section className="page-hero">
            {page.eyebrow && <p className="eyebrow">{page.eyebrow}</p>}
            <h1>{page.title}</h1>
            {page.intro && <p>{page.intro}</p>}
          </section>
          <div className="policy-layout">
            <aside>
              <span>{t("cms_on_this_page")}</span>
              {page.sections.map((section) => (
                <Link key={section.title} href={`#${anchor(section.title)}`}>
                  {section.title}
                </Link>
              ))}
            </aside>
            <section>
              {page.sections.map((section, index) => (
                <article key={section.title} id={anchor(section.title)}>
                  <span>{pad(index + 1)}</span>
                  <div>
                    <h2>{section.title}</h2>
                    <p>{section.body}</p>
                  </div>
                </article>
              ))}
              {page.sections.length === 0 && page.body && (
                <article>
                  <span>01</span>
                  <div>
                    <p>{page.body}</p>
                  </div>
                </article>
              )}
            </section>
          </div>
        </main>
      )}
    </WithPage>
  );
}

// ---------------------------------------------------------------------------------------------
// Journal
// ---------------------------------------------------------------------------------------------

export function Journal({ notFound }: { notFound: ReactNode }) {
  const { t } = useStore();
  const articles = useApi("journal:index", () => api.journal(1, 24));
  return (
    <WithPage slug="journal" notFound={notFound} className="journal-page">
      {(page) => (
        <main className="journal-page">
          <section className="journal-hero">
            {page.eyebrow && <p className="eyebrow">{page.eyebrow}</p>}
            <h1>
              <Emph text={page.title} />
            </h1>
            {page.intro && <p>{page.intro}</p>}
          </section>
          <Async resource={articles}>
            {(data) => {
              const feature = data.items.find((item) => item.is_feature) ?? data.items[0];
              const rest = data.items.filter((item) => item !== feature);
              if (!feature) return <EmptyState title={t("cms_journal_empty_title")} body={t("cms_journal_empty_body")} />;
              return (
                <>
                  <section className="journal-feature">
                    <div className="journal-feature__art" style={{ background: feature.bg_hex, color: feature.text_hex }}>
                      {feature.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={mediaUrl(feature.image_url)} alt={feature.title} />
                      ) : (
                        <><span>{pad(data.total)}</span><i>K</i></>
                      )}
                    </div>
                    <div>
                      <p className="eyebrow">
                        {feature.tag ?? t("cms_cover_story")} · {t("cms_min_read", { count: feature.read_minutes })}
                      </p>
                      <h2>{feature.title}</h2>
                      {feature.excerpt && <p>{feature.excerpt}</p>}
                      <Link className="text-link" href={`/journal/${feature.slug}`}>
                        {t("cms_read_story")}
                      </Link>
                    </div>
                  </section>
                  <section className="journal-grid journal-grid--page">
                    {rest.map((item, index) => (
                      <JournalCard key={item.id} item={item} index={index} />
                    ))}
                  </section>
                </>
              );
            }}
          </Async>
        </main>
      )}
    </WithPage>
  );
}

function ArticleBody({ body }: { body: string }) {
  const blocks = body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  return (
    <>
      {blocks.map((block, index) => {
        if (block.startsWith("## ")) return <h2 key={index}>{block.slice(3)}</h2>;
        if (block.startsWith("> ")) return <blockquote key={index}>“{block.slice(2).replace(/^["“]|["”]$/g, "")}”</blockquote>;
        return (
          <p key={index} className={index === 0 ? "standfirst" : undefined}>
            {block}
          </p>
        );
      })}
    </>
  );
}

export function ArticlePage({ route, notFound }: { route: string; notFound: ReactNode }) {
  const slug = route.split("/").pop() ?? "";
  const { config, t, date } = useStore();
  const article = useApi(`article:${slug}`, () => api.article(slug));
  const [copied, setCopied] = useState(false);
  if (article.error?.status === 404) return <>{notFound}</>;
  if (!article.data) return <main className="article-page">{article.error ? <ErrorState error={article.error} onRetry={article.reload} /> : <Loading />}</main>;
  const item = article.data;
  const social = config?.links.social ?? [];
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  };
  return (
    <main className="article-page">
      <header>
        <p className="eyebrow">
          {item.tag} · {t("cms_min_read", { count: item.read_minutes })}
        </p>
        <h1>{item.title}</h1>
        <div>
          {item.author && <span>{t("cms_words_by", { name: item.author.toLocaleUpperCase() })}</span>}
          {item.published_at && <span>{date(item.published_at, { month: "long", day: "2-digit", year: "numeric" }).toLocaleUpperCase()}</span>}
        </div>
      </header>
      <div className="article-lead-art" style={{ background: item.bg_hex, color: item.text_hex }}>
        {item.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={mediaUrl(item.image_url)} alt="" />
        ) : (
          <>
            <span>{pad(item.sort + 1)}</span>
            <i>{t("cms_journal_mark")}</i>
          </>
        )}
      </div>
      <article>{item.body ? <ArticleBody body={item.body} /> : item.excerpt && <p className="standfirst">{item.excerpt}</p>}</article>
      <footer>
        <span>{t("cms_share")}</span>
        {social
          .filter((link) => link.label !== "TikTok")
          .map((link) => (
            <a key={link.label} href={link.url} target="_blank" rel="noreferrer">
              {link.label}
            </a>
          ))}
        <button className="share-copy" onClick={copy}>
          {copied ? t("cms_link_copied") : t("cms_copy_link")}
        </button>
      </footer>
    </main>
  );
}

// ---------------------------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------------------------

/** The Phase 1 quiz answers as a quiz Shade Passport (colour, plus finish when one was chosen). */
function quizPatch(answers: Record<string, string>): PassportPatch {
  const colour = quizColour(answers);
  const finish = quizFinish(answers.finish);
  return { ...(colour ?? {}), source: "quiz", confidence: null, ...(finish ? { finish } : {}) };
}

export function ShadeFinder() {
  const { config, configFailed, retryConfig, passport, savePassport, money, t } = useStore();
  const quiz = config?.shade_finder;
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [passportSaved, setPassportSaved] = useState<"saved" | "offer" | null>(null);
  const [result, setResult] = useState<{ shade: string; undertone: string; finish: string; product_slug: string; message: string } | null>(null);
  const product = useApi(result ? `product:${result.product_slug}` : null, () => api.product(result!.product_slug));

  if (config && config.flags.shade_finder_enabled === false)
    return (
      <main className="quiz-page">
        <EmptyState title={t("sf_paused_title")} body={t("sf_paused_body")} cta={t("sf_contact")} href="/contact" />
      </main>
    );
  if (!quiz)
    return (
      <main className="quiz-page">
        {configFailed ? <ErrorState error={new Error(t("sf_load_error"))} onRetry={retryConfig} /> : <Loading label={t("sf_loading")} />}
      </main>
    );

  const questions = quiz.questions;
  const choose = async (key: string, value: string) => {
    const next = { ...answers, [key]: value };
    setAnswers(next);
    if (step + 1 < questions.length) {
      setStep(step + 1);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const response = await api.shadeFinder(next);
      setResult(response);
      track("shade_finder_complete", { shade: response.shade, undertone: response.undertone, finish: response.finish });
      // The answers also make a quiz Shade Passport. A Passport the shopper already has (say, from a
      // selfie) is never overwritten silently: they are offered the choice instead.
      if (hasColour(passport)) setPassportSaved("offer");
      else savePassport(quizPatch(next)).then(() => setPassportSaved("saved"), () => setPassportSaved("offer"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("sf_match_error"));
    } finally {
      setSubmitting(false);
    }
  };
  const restart = () => {
    setStep(0);
    setAnswers({});
    setResult(null);
    setError(null);
    setPassportSaved(null);
  };
  const replacePassport = () => {
    savePassport(quizPatch(answers)).then(
      () => setPassportSaved("saved"),
      (err: unknown) => setError(err instanceof Error ? err.message : t("pp_err_save")),
    );
  };

  if (result) {
    const match = product.data;
    const shadeIndex = match?.shade_names.indexOf(result.shade) ?? -1;
    const swatch = match && shadeIndex >= 0 ? match.shades[shadeIndex] : undefined;
    return (
      <main className="quiz-page">
        <div className="quiz-result">
          <p className="eyebrow">{quiz.result_eyebrow}</p>
          <span className="result-swatch" style={swatch ? { background: swatch } : undefined} />
          <h1>
            {result.shade}
            <br />
            <em>{result.undertone}</em>
          </h1>
          <p>{result.message}</p>
          <Link className="button button--dark" href={`/product/${result.product_slug}`}>
            {match ? t("sf_shop_match_price", { price: money(match.price) }) : t("sf_shop_match")} <span>↗</span>
          </Link>
          <div className="quiz-passport" role="status">
            {passportSaved === "saved" ? (
              <p>
                {t("sf_saved_before")} <Link href="/shade-passport">{t("nav_passport")}</Link>
                {t("sf_saved_after")}
              </p>
            ) : passportSaved === "offer" ? (
              <p>
                {t("sf_offer_have")}{" "}
                <button className="text-link" onClick={replacePassport}>
                  {t("sf_offer_replace")}
                </button>{" "}
                {t("sf_offer_or")} <Link href="/shade-passport">{t("sf_offer_view")}</Link>.
              </p>
            ) : (
              <p>
                {t("sf_refine_before")} <Link href="/shade-passport">{t("nav_passport")}</Link>
                {t("sf_refine_after")}
              </p>
            )}
          </div>
          <FormMessage message={error} tone="error" />
          <button className="text-link" onClick={restart}>
            {quiz.restart}
          </button>
        </div>
      </main>
    );
  }

  const question = questions[step];
  return (
    <main className="quiz-page">
      <div className="quiz-progress">
        <span style={{ width: `${((step + 1) / questions.length) * 100}%` }} />
      </div>
      <div className="quiz-shell">
        <div className="quiz-model">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mediaUrl("/media/pages/shade-finder.png")} alt={t("sf_image_alt")} />
          <span>{t("sf_image_caption")}</span>
        </div>
        <div className="quiz-copy">
          <p className="eyebrow">
            {quiz.eyebrow} · {pad(step + 1)} / {pad(questions.length)}
          </p>
          <h1>{question.question}</h1>
          <p>{quiz.intro}</p>
          <p className="quiz-passport-link">
            {t("sf_new_before")} <Link href="/shade-passport">{t("nav_passport")}</Link> {t("sf_new_after")}
          </p>
          {step > 0 && (
            <button className="text-link" onClick={() => setStep(step - 1)}>
              {t("pp_back")}
            </button>
          )}
          <FormMessage message={error} tone="error" />
        </div>
        <div className="quiz-options" aria-busy={submitting}>
          {question.options.map((option, index) => (
            <button key={option.value} onClick={() => choose(question.key, option.value)} disabled={submitting} className={answers[question.key] === option.value ? "active" : ""}>
              <span>{String.fromCharCode(65 + index)}</span>
              {option.label}
              <b>↗</b>
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}

function directionsHref(store: { directions_url: string | null; lat: number | null; lng: number | null; address: string; city: string }) {
  if (store.directions_url) return store.directions_url;
  // OpenStreetMap, like the map on this page: directions to the pin, or a search for the address.
  if (store.lat !== null && store.lng !== null) return `https://www.openstreetmap.org/directions?route=%3B${store.lat}%2C${store.lng}`;
  return `https://www.openstreetmap.org/search?query=${encodeURIComponent(`${store.address}, ${store.city}`)}`;
}

export function Stores({ notFound }: { notFound: ReactNode }) {
  const { t } = useStore();
  const stores = useApi("stores", () => api.stores());
  const [selectedStoreId, setSelectedStoreId] = useState<number | null>(null);
  // "Directions" in the list starts in-page navigation on the map (a nonce so the same store can be re-requested).
  const [navigateRequest, setNavigateRequest] = useState<{ id: number; nonce: number } | null>(null);
  const selectedStore = stores.data?.find((store) => store.id === selectedStoreId) ?? stores.data?.[0];
  return (
    <WithPage slug="stores" notFound={notFound} className="stores-page">
      {(page) => (
        <main className="stores-page">
          <section className="page-hero page-hero--split">
            <div>
              {page.eyebrow && <p className="eyebrow">{page.eyebrow}</p>}
              <h1>{page.title}</h1>
            </div>
            {page.intro && <p>{page.intro}</p>}
          </section>
          <div className="store-map">
            {selectedStore?.lat != null && selectedStore.lng != null ? (
              <StoreMap stores={stores.data ?? []} selectedId={selectedStore.id} onSelect={setSelectedStoreId} directionsLabel={t("stores_directions").replace(/\s*↗$/, "")} navigateRequest={navigateRequest} />
            ) : <Loading label={t("stores_map_loading")} />}
            <div className="map-label"><span>{t("stores_live_map")}</span><b>{selectedStore?.name ?? t("stores_map_fallback")}</b></div>
          </div>
          <section className="store-list">
            <Async resource={stores}>
              {(list) =>
                list.map((store, index) => (
                  <article key={store.id} className={store.id === (selectedStore?.id ?? list[0]?.id) ? "active" : ""}>
                    <span>{pad(index + 1)}</span>
                    <div>
                      <p className="eyebrow">{store.city}</p>
                      <h2>{store.name}</h2>
                      <p>
                        {store.address}
                        {store.hours && (
                          <>
                            <br />
                            {store.hours}
                          </>
                        )}
                        {store.phone && (
                          <>
                            <br />
                            <a href={`tel:${store.phone}`}>{store.phone}</a>
                          </>
                        )}
                      </p>
                    </div>
                    <div className="store-actions">
                      <button type="button" onClick={() => setSelectedStoreId(store.id)}>{t("stores_view_map")}</button>
                      {store.lat !== null && store.lng !== null ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStoreId(store.id);
                            setNavigateRequest({ id: store.id, nonce: Date.now() });
                            document.querySelector(".store-map")?.scrollIntoView({ behavior: "smooth", block: "center" });
                          }}
                        >
                          {t("stores_directions").replace(/\s*↗$/, "")}
                        </button>
                      ) : (
                        <a href={directionsHref(store)} target="_blank" rel="noreferrer">{t("stores_directions")}</a>
                      )}
                    </div>
                  </article>
                ))
              }
            </Async>
          </section>
        </main>
      )}
    </WithPage>
  );
}

export function StyleGuide() {
  const { t } = useStore();
  const products = useApi("products:style-guide", () => api.products({ limit: 4 }));
  return (
    <main className="style-guide">
      <section className="style-intro">
        <p className="eyebrow">{t("sg_eyebrow")}</p>
        <h1>
          <Lines text={t("sg_title_1")} /> <em>{t("sg_title_em")}</em>
        </h1>
        <p>{t("sg_intro")}</p>
      </section>
      <section className="guide-section">
        <SectionHead eyebrow={t("sg_colour_eyebrow")} title={t("sg_colour_title")} />
        <div className="color-tokens">
          <article className="c-ink">
            <span>Ink</span>
            <b>#171214</b>
          </article>
          <article className="c-plum">
            <span>Kali Plum</span>
            <b>#41152F</b>
          </article>
          <article className="c-red">
            <span>Lacquer</span>
            <b>#E53255</b>
          </article>
          <article className="c-blush">
            <span>Powder</span>
            <b>#F1B7C4</b>
          </article>
          <article className="c-ivory">
            <span>Ivory</span>
            <b>#F4EFE9</b>
          </article>
          <article className="c-metal">
            <span>Metal</span>
            <b>#C7C0B9</b>
          </article>
        </div>
      </section>
      <section className="guide-section typography-sample">
        <SectionHead eyebrow={t("sg_type_eyebrow")} title={t("sg_type_title")} />
        <div>
          <span>DISPLAY / EDITORIAL</span>
          <h2>Make your own rules.</h2>
          <span>BODY / FUNCTIONAL</span>
          <p>High-performance colour and skin-first formulas, made for every version of you.</p>
          <span>LABEL / NAVIGATION</span>
          <b>KALI COSMETICS · AFTER DARK 01</b>
        </div>
      </section>
      <section className="guide-section">
        <SectionHead eyebrow={t("sg_ui_eyebrow")} title={t("sg_ui_title")} />
        <div className="component-row">
          <button className="button button--dark">
            Primary action <span>↗</span>
          </button>
          <button className="button button--light">
            Light action <span>↗</span>
          </button>
          <button className="text-link">Editorial link</button>
          <label className="demo-field">
            Email address
            <input placeholder="you@example.com" />
          </label>
          <div className="swatches">
            <button className="active" style={{ background: "#8f183d" }} aria-label="Berry swatch" />
            <button style={{ background: "#d99d74" }} aria-label="Tan swatch" />
            <button style={{ background: "#171214" }} aria-label="Ink swatch" />
          </div>
        </div>
      </section>
      <section className="guide-section">
        <SectionHead eyebrow={t("sg_commerce_eyebrow")} title={t("sg_commerce_title")} />
        <Async resource={products}>{(data) => <ProductGrid products={data.items} />}</Async>
      </section>
      <section className="guide-section page-index">
        <SectionHead eyebrow={t("sg_pages_eyebrow")} title={t("sg_pages_title")} />
        <div>
          {[
            ["Commerce", "Home · Shop · Collection · Search · Product · Wishlist · Cart · Checkout · Confirmation"],
            ["Customer", "Sign in · Register · Password reset · Account · Orders · Order detail · Guest order tracking"],
            ["Brand", "About · Our story · Ingredients · Sustainability · Lookbook · Stores"],
            ["Editorial", "Journal index · Journal article · Campaign landing"],
            ["Support", "Contact · FAQs · Shipping · Returns · Privacy · Terms · Accessibility"],
          ].map((item, index) => (
            <article key={item[0]}>
              <span>{pad(index + 1)}</span>
              <h3>{item[0]}</h3>
              <p>{item[1]}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

export function NotFound() {
  const { t } = useStore();
  return (
    <main className="not-found">
      <span>404</span>
      <div>
        <p className="eyebrow">{t("not_found_eyebrow")}</p>
        <h1>{t("not_found_title", "This page left the party.")}</h1>
        <p>{t("not_found_body", "The link may be old, or the product has moved.")}</p>
        <Link className="button button--dark" href="/">
          {t("not_found_cta", "Return home")} <span>↗</span>
        </Link>
      </div>
    </main>
  );
}
