"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { track } from "../lib/analytics";
import { api, type Product, type SuggestResponse, type Suggestion } from "../lib/api";
import { usePhone } from "../lib/media";
import { useApi, useStore } from "../lib/store";
import { isWearable, sizeVariants } from "../lib/wear";
import { ChevronIcon, MenuIcon, SearchIcon } from "./icons";
import { ProductArt, shadeName } from "./shared";

type Kind = "product" | "query" | "category" | "brand";
type Option = { kind: Kind; value: string; href: string; label: string; product?: Suggestion };
/** A run of options of one kind; `start` is the index of its first option in the whole list. */
type Group = { kind: Kind; start: number; options: Option[] };

const GROUP_TITLES: Record<Kind, string> = {
  product: "search_group_products",
  query: "search_group_searches",
  category: "search_group_categories",
  brand: "search_group_brands",
};
/** The dropdown lists products first; the header panel reads left column (searches, categories, brands) then products. */
const DROPDOWN_ORDER: Kind[] = ["product", "query", "category", "brand"];
const PANEL_ORDER: Kind[] = ["query", "category", "brand", "product"];

/** The shopper's last few searches, newest first, kept on this device. */
const RECENT_KEY = "kali.recentSearches";
const RECENT_MAX = 6;
function readRecent(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}
function writeRecent(terms: string[]) {
  try {
    if (terms.length) window.localStorage.setItem(RECENT_KEY, JSON.stringify(terms.slice(0, RECENT_MAX)));
    else window.localStorage.removeItem(RECENT_KEY);
  } catch {
    /* private mode: nothing is remembered */
  }
}
export function rememberSearch(term: string) {
  const clean = term.trim().toLowerCase();
  if (clean.length < 2) return;
  writeRecent([clean, ...readRecent().filter((item) => item !== clean)]);
}

function optionsOf(kind: Kind, data: SuggestResponse): Option[] {
  if (kind === "product") return data.products.map((product) => ({ kind, value: product.slug, href: `/product/${product.slug}`, label: product.name, product }));
  if (kind === "query") return data.queries.map((query) => ({ kind, value: query, href: `/search?q=${encodeURIComponent(query)}`, label: query }));
  if (kind === "category") return data.categories.map((category) => ({ kind, value: category.name, href: category.route, label: category.name }));
  return (data.brands ?? []).map((brand) => ({ kind, value: brand.slug, href: brand.route, label: brand.name }));
}

/**
 * Live suggestions for a search input (ARIA 1.2 combobox + listbox). Suggestions are debounced against
 * /search/suggest; arrow keys move through them, Enter opens one, Escape closes the list. When no suggestion is
 * active, Enter submits the surrounding form as usual. A `persistent` list (the header panel) stays shown while
 * its panel is open, whatever has focus, and leaves Escape to the panel.
 */
function useSuggest({
  id,
  value,
  onChange,
  onNavigate,
  limit = 6,
  order = DROPDOWN_ORDER,
  persistent = false,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onNavigate?: () => void;
  limit?: number;
  order?: Kind[];
  persistent?: boolean;
}) {
  const router = useRouter();
  const { activeAvoid } = useStore();
  const avoidKey = activeAvoid.join(",");
  const [result, setResult] = useState<SuggestResponse | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const term = value.trim();

  useEffect(() => {
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api
        .suggest(term, limit, { signal: controller.signal }, avoidKey ? avoidKey.split(",") : undefined)
        .then((next) => {
          setResult(next);
          setActive(-1);
        })
        .catch(() => undefined);
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, avoidKey, limit]);

  const data = term.length >= 2 ? result : null;
  const lists = data ? order.map((kind) => ({ kind, options: optionsOf(kind, data) })) : [];
  const groups: Group[] = lists.map((list, index) => ({ ...list, start: lists.slice(0, index).reduce((sum, item) => sum + item.options.length, 0) }));
  const options = lists.flatMap((list) => list.options);
  const expanded = (persistent || open) && options.length > 0;
  const optionId = (index: number) => `${id}-option-${index}`;

  const choose = (option: Option) => {
    track("search_suggest_click", { kind: option.kind, value: option.value.slice(0, 100), query: term.slice(0, 100) });
    if (option.kind === "query") rememberSearch(option.value);
    setOpen(false);
    setActive(-1);
    onNavigate?.();
    router.push(option.href);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && options.length) {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index + 1) % options.length);
    } else if (event.key === "ArrowUp" && options.length) {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index <= 0 ? options.length - 1 : index - 1));
    } else if (event.key === "Enter" && expanded && active >= 0 && options[active]) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === "Escape" && expanded && !persistent) {
      // Close the list first; a second Escape reaches the surrounding overlay.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setActive(-1);
    }
  };

  /** Spread onto the <input>. */
  const input = {
    id,
    name: "q",
    type: "search",
    role: "combobox",
    autoComplete: "off",
    "aria-autocomplete": "list" as const,
    "aria-expanded": expanded,
    "aria-controls": `${id}-listbox`,
    "aria-activedescendant": expanded && active >= 0 ? optionId(active) : undefined,
    value,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      onChange(event.target.value);
      setOpen(true);
    },
    onFocus: () => setOpen(true),
    onBlur: () => setOpen(false),
    onKeyDown,
  };
  /** Spread onto each option element; `index` is its position in the whole list. */
  const optionProps = (option: Option, index: number) => ({
    id: optionId(index),
    role: "option",
    "aria-selected": active === index,
    onMouseDown: (event: MouseEvent) => event.preventDefault(),
    onMouseEnter: () => setActive(index),
    onClick: () => choose(option),
  });
  return { term, data, groups, options, expanded, active, input, optionProps };
}

/**
 * Search input with live suggestions in a dropdown under it (the /search page). The keyboard model and the
 * suggestions come from useSuggest; the header uses SearchPanel.
 */
export function SearchCombobox({
  id,
  value,
  onChange,
  onNavigate,
  placeholder,
  autoFocus = false,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onNavigate?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const { money, t } = useStore();
  const suggest = useSuggest({ id, value, onChange, onNavigate });
  const renderOption = (option: Option, index: number, content: ReactNode) => (
    <li key={`${option.kind}:${option.value}`} {...suggest.optionProps(option, index)} className={suggest.active === index ? "suggest-option suggest-option--active" : "suggest-option"}>
      {content}
    </li>
  );

  return (
    <div className="suggest">
      <input {...suggest.input} autoFocus={autoFocus} placeholder={placeholder} />
      <div className="suggest-panel" hidden={!suggest.expanded}>
        <ul id={`${id}-listbox`} role="listbox" aria-label={t("search_suggestions_label")}>
          {suggest.groups.map(
            (group) =>
              group.options.length > 0 && (
                <Fragment key={group.kind}>
                  <li role="presentation" className="suggest-heading">
                    {t(GROUP_TITLES[group.kind])}
                  </li>
                  {group.options.map((option, i) =>
                    renderOption(
                      option,
                      group.start + i,
                      option.product ? (
                        <>
                          <ProductArt product={option.product} />
                          <span>
                            <b>{option.product.name}</b>
                            <small>{option.product.product_type}</small>
                          </span>
                          <span className="suggest-price">{money(option.product.price)}</span>
                        </>
                      ) : (
                        <span>
                          {option.label}
                          {option.kind === "query" ? "" : " ↗"}
                        </span>
                      ),
                    ),
                  )}
                </Fragment>
              ),
          )}
        </ul>
      </div>
      <p className="sr-only" aria-live="polite">
        {suggest.expanded ? t("search_suggestions_count", { count: suggest.options.length }) : ""}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Header search panel
// ---------------------------------------------------------------------------------------------

type CarouselView = { page: number; pages: number; start: boolean; end: boolean; step: number };

/** Where a scroll-snapped rail is: its page (a screenful of cards), page count and whether it is at either end. */
function readView(rail: HTMLElement): CarouselView {
  const first = rail.firstElementChild as HTMLElement | null;
  const gap = parseFloat(getComputedStyle(rail).columnGap) || 0;
  const card = (first?.offsetWidth ?? rail.clientWidth) + gap;
  const perView = Math.max(1, Math.round((rail.clientWidth + gap) / card));
  const pages = Math.max(1, Math.ceil(rail.children.length / perView));
  // Right-to-left rails scroll into negative offsets.
  const offset = Math.abs(rail.scrollLeft);
  const max = Math.max(0, rail.scrollWidth - rail.clientWidth);
  const page = offset >= max - 2 ? pages - 1 : Math.min(pages - 1, Math.round(offset / (card * perView)));
  return { page, pages, start: offset <= 2, end: offset >= max - 2, step: card * perView };
}
const sameView = (a: CarouselView, b: CarouselView) => a.page === b.page && a.pages === b.pages && a.start === b.start && a.end === b.end && a.step === b.step;

function TrendCard({ product, onPick, onAdded }: { product: Product; onPick: (product: Product) => void; onAdded: () => void }) {
  const { addToCart, money, t } = useStore();
  const [adding, setAdding] = useState(false);
  const href = `/product/${product.slug}`;
  // Shade products lead to their page to choose one, and so do products sold in sizes; the rest go straight
  // into the bag.
  const sized = sizeVariants(product).length > 0;
  const chooseShade = product.shades.length > 1 || sized;
  const firstShade = product.shades.length ? product.shade_names?.[0] || shadeName(product, product.shades[0]) : "";
  const soldOut = product.stock <= 0;
  const add = async () => {
    setAdding(true);
    const added = await addToCart(product, product.shades[0] ?? "Default");
    setAdding(false);
    if (added) onAdded();
  };
  return (
    <li className="trend-card">
      {/* The image repeats the name link, so it stays out of the tab order. */}
      <Link href={href} className="trend-card__visual" tabIndex={-1} aria-hidden="true" onClick={() => onPick(product)}>
        <ProductArt product={product} />
      </Link>
      {product.brand && <p className="trend-card__brand">{product.brand.name}</p>}
      <Link href={href} className="trend-card__name" onClick={() => onPick(product)}>
        {product.name}
      </Link>
      <p className="trend-card__meta">{firstShade || product.product_type}</p>
      <p className="trend-card__price">
        {product.old_price ? <s className="old-price">{money(product.old_price)}</s> : null}
        {money(product.price)}
      </p>
      {chooseShade ? (
        <Link href={href} className="trend-card__cta" onClick={() => onPick(product)}>
          {sized ? t("card_choose_size") : isWearable(product) ? t("card_choose_colour") : t("search_choose_shade")}
        </Link>
      ) : (
        <button type="button" className="trend-card__cta" onClick={add} disabled={adding || soldOut}>
          {soldOut ? t("sold_out") : adding ? t("adding") : t("add_to_bag")}
        </button>
      )}
    </li>
  );
}

/** Trending products: a scroll-snapped rail (swipeable on touch) with previous/next buttons and page dots. */
function TrendingCarousel({ titleId, products, loading, onPick, onAdded }: { titleId: string; products: Product[]; loading: boolean; onPick: (product: Product) => void; onAdded: () => void }) {
  const { t, dir } = useStore();
  const rail = useRef<HTMLUListElement>(null);
  const [view, setView] = useState<CarouselView>({ page: 0, pages: 1, start: true, end: true, step: 0 });

  useEffect(() => {
    const element = rail.current;
    if (!element) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = readView(element);
        setView((before) => (sameView(before, next) ? before : next));
      });
    };
    const observer = new ResizeObserver(update);
    observer.observe(element);
    element.addEventListener("scroll", update, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      element.removeEventListener("scroll", update);
    };
  }, [products.length]);

  const go = (page: number) => {
    const element = rail.current;
    if (!element) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollTo({ left: (dir === "rtl" ? -1 : 1) * Math.max(0, page) * readView(element).step, behavior: smooth ? "smooth" : "auto" });
  };

  if (!loading && !products.length) return null;
  return (
    <section className="search-trending" aria-labelledby={titleId}>
      <div className="search-trending__head">
        <h2 className="mega-heading" id={titleId}>
          {t("search_trending_title")}
        </h2>
        {view.pages > 1 && (
          <div className="carousel-nav">
            <button type="button" onClick={() => go(view.page - 1)} disabled={view.start} aria-label={t("search_trending_prev")}>
              <ChevronIcon direction="previous" />
            </button>
            <button type="button" onClick={() => go(view.page + 1)} disabled={view.end} aria-label={t("search_trending_next")}>
              <ChevronIcon direction="next" />
            </button>
          </div>
        )}
      </div>
      <ul className="trend-rail" ref={rail} aria-busy={loading}>
        {loading
          ? [0, 1, 2, 3, 4].map((index) => <li key={index} className="trend-card trend-card--ghost" aria-hidden="true" />)
          : products.map((product) => <TrendCard key={product.id} product={product} onPick={onPick} onAdded={onAdded} />)}
      </ul>
      {!loading && view.pages > 1 && (
        <div className="carousel-dots">
          {Array.from({ length: view.pages }, (_, page) => (
            <button
              key={page}
              type="button"
              aria-label={t("search_trending_page", { page: page + 1, count: view.pages })}
              aria-current={view.page === page ? "true" : undefined}
              onClick={() => go(page)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * The header search panel, after Kylie Cosmetics: a wide input under the header; before typing, popular searches
 * and a carousel of trending products; from two characters, live results (searches, categories, brands and
 * products) in the same panel, with the combobox keyboard model of useSuggest. Enter searches everything unless
 * a result is highlighted. Escape and the close button return focus to the search icon (`toggle`); a press
 * outside the panel, a chosen result and navigation close it. The page underneath keeps scrolling.
 */
export function SearchPanel({ id, toggle, onClose }: { id: string; toggle: RefObject<HTMLButtonElement | null>; onClose: (restoreFocus: boolean) => void }) {
  const { t, money, config, activeAvoid } = useStore();
  const router = useRouter();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const [query, setQuery] = useState("");
  const inputId = `${id}-input`;
  // Phones list products first: on a narrow screen they are what people came for.
  const phone = usePhone();
  const suggest = useSuggest({ id: inputId, value: query, onChange: setQuery, onNavigate: () => onClose(false), limit: 6, order: phone ? DROPDOWN_ORDER : PANEL_ORDER, persistent: true });
  // The panel only opens after a tap, so the device's list can be read straight away.
  const [recent, setRecent] = useState<string[]>(readRecent);
  const avoid = [...activeAvoid].sort();
  const trending = useApi(`trending:${avoid.join(",")}`, () => api.trending(10, 8, avoid));

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) close.current(true);
    };
    const onPointer = (event: globalThis.PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || panel.current?.contains(target) || toggle.current?.contains(target)) return;
      close.current(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [toggle]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    rememberSearch(query);
    onClose(false);
    router.push(`/search?q=${encodeURIComponent(query.trim())}`);
  };
  const pick = (kind: "popular" | "trending" | "recent", value: string) => {
    track("search_suggest_click", { kind, value: value.slice(0, 100), query: suggest.term.slice(0, 100) });
    if (kind !== "trending") rememberSearch(value);
    onClose(false);
  };
  const clearRecent = () => {
    writeRecent([]);
    setRecent([]);
  };

  // The API's list already includes the merchant's popular searches; they stand in if it cannot be reached.
  const popular = trending.data?.queries ?? (trending.error ? (config?.search.popular ?? []).map((term) => term.toLowerCase()) : []);
  const showResults = suggest.term.length >= 2 && suggest.data !== null;
  const corrected = showResults && suggest.data?.corrected_query && suggest.data.corrected_query.toLowerCase() !== suggest.term.toLowerCase() ? suggest.data.corrected_query : null;
  const renderGroup = (kind: Kind) => {
    const group = suggest.groups.find((item) => item.kind === kind);
    if (!group || !group.options.length) return null;
    const titleId = `${inputId}-${kind}`;
    return (
      <div role="presentation" className={`search-group search-group--${kind}`} key={kind}>
        <p className="mega-heading" id={titleId} aria-hidden="true">
          {t(GROUP_TITLES[kind])}
        </p>
        <div role="group" aria-labelledby={titleId} className="search-group__options">
          {group.options.map((option, index) => {
            const position = group.start + index;
            return (
              <div
                key={`${option.kind}:${option.value}`}
                {...suggest.optionProps(option, position)}
                className={suggest.active === position ? `search-option search-option--${kind} search-option--active` : `search-option search-option--${kind}`}
              >
                {option.product ? (
                  <>
                    <span className="search-option__art">
                      <ProductArt product={option.product} />
                    </span>
                    <span className="search-option__name">{option.product.name}</span>
                    <span className="search-option__price">{money(option.product.price)}</span>
                  </>
                ) : (
                  <span>
                    {option.label}
                    {kind === "query" ? "" : " ↗"}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <>
      <div ref={panel} id={id} className="search-panel" role="dialog" aria-label={t("search_dialog_label")}>
        <form className="search-panel__bar" role="search" onSubmit={submit}>
          <SearchIcon />
          <label className="sr-only" htmlFor={inputId}>
            {t("search_prompt")}
          </label>
          <input {...suggest.input} autoFocus placeholder={t("search_panel_placeholder")} />
          <button type="button" className="search-panel__close" onClick={() => onClose(true)} aria-label={t("search_close_label")}>
            <MenuIcon open />
          </button>
        </form>
        <div className="search-results" hidden={!showResults}>
          <div id={`${inputId}-listbox`} role="listbox" aria-label={t("search_suggestions_label")} className="search-results__list">
            {phone && (
              <div role="presentation" className="search-results__products">
                {renderGroup("product")}
              </div>
            )}
            <div role="presentation" className="search-results__side">
              {renderGroup("query")}
              {renderGroup("category")}
              {renderGroup("brand")}
            </div>
            {!phone && (
              <div role="presentation" className="search-results__products">
                {renderGroup("product")}
              </div>
            )}
          </div>
          {corrected && (
            <p className="search-results__corrected">
              {t("search_did_you_mean")}{" "}
              <Link href={`/search?q=${encodeURIComponent(corrected)}`} onClick={() => pick("popular", corrected)}>
                {corrected}
              </Link>
            </p>
          )}
          {showResults && !suggest.options.length && <p className="search-results__empty">{t("search_no_suggestions", { query: suggest.term })}</p>}
          {showResults && (
            <Link className="text-link search-results__all" href={`/search?q=${encodeURIComponent(suggest.term)}`} onClick={() => onClose(false)}>
              {t("search_see_all", { query: suggest.term })} ↗
            </Link>
          )}
        </div>
        {/* Before typing, and when nothing matches: recent and popular searches and what is trending, never a dead end. */}
        {(!showResults || !suggest.options.length) && (
          <div className="search-panel__intro">
            {recent.length > 0 && !showResults && (
              <section className="search-popular search-recent" aria-labelledby={`${id}-recent`}>
                <h2 className="mega-heading" id={`${id}-recent`}>
                  {t("search_recent_title")}
                  <button type="button" className="search-recent__clear" onClick={clearRecent}>
                    {t("search_recent_clear")}
                  </button>
                </h2>
                <ul>
                  {recent.map((term) => (
                    <li key={term}>
                      <Link href={`/search?q=${encodeURIComponent(term)}`} onClick={() => pick("recent", term)}>
                        {term}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {popular.length > 0 && (
              <section className="search-popular" aria-labelledby={`${id}-popular`}>
                <h2 className="mega-heading" id={`${id}-popular`}>
                  {t("search_popular_title")}
                </h2>
                <ul>
                  {popular.map((term) => (
                    <li key={term}>
                      <Link href={`/search?q=${encodeURIComponent(term)}`} onClick={() => pick("popular", term)}>
                        {term}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <TrendingCarousel
              titleId={`${id}-trending`}
              products={trending.data?.products ?? []}
              loading={!trending.data && !trending.error}
              onPick={(product) => pick("trending", product.slug)}
              onAdded={() => onClose(false)}
            />
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {suggest.expanded ? t("search_suggestions_count", { count: suggest.options.length }) : ""}
        </p>
      </div>
      <div className="header-backdrop header-backdrop--search" aria-hidden="true" />
    </>
  );
}
