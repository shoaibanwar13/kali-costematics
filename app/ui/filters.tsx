"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { track } from "../lib/analytics";
import { api, type BrandFacet, type CatalogParams, type Facet, type Product, type ProductPage } from "../lib/api";
import { usePhone } from "../lib/media";
import { useApi, useStore } from "../lib/store";
import { AvoidFacet, AvoidNotice } from "./avoid";
import { ErrorState, Loading, ProductGrid } from "./shared";

/**
 * Faceted browsing shared by the shop, collection and search pages. Every filter lives in the URL
 * query string (same names as the API), so a filtered view is shareable and the back button works.
 */

const MULTI = ["category", "brand", "finish", "skin_type", "tag"] as const;
type MultiKey = (typeof MULTI)[number];
const PAGE_SIZE = 24;

export type CatalogFilters = Record<MultiKey, string[]> & {
  min_price: string;
  max_price: string;
  in_stock: boolean;
  min_rating: string;
  sort: string;
  page: number;
};

export const SHOP_SORTS = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "rating", label: "Top rated" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
];
export const SEARCH_SORTS = [{ value: "relevance", label: "Best match" }, ...SHOP_SORTS.filter((sort) => sort.value !== "featured")];

const FACET_LABELS: Record<MultiKey, string> = { category: "Category", brand: "Brand", finish: "Finish", skin_type: "Skin type", tag: "Good to know" };
const FACET_KEYS: Record<MultiKey, string> = { category: "facet_category", brand: "facet_brand", finish: "facet_finish", skin_type: "facet_skin_type", tag: "facet_tag" };

export const facetLabel = (value: string) => {
  const text = value.replace(/[-_]/g, " ");
  if (value.toLowerCase() === "spf") return "SPF";
  return text.charAt(0).toUpperCase() + text.slice(1);
};

function readFilters(params: URLSearchParams, defaultSort: string): CatalogFilters {
  const list = (key: string) => (params.get(key) ?? "").split(",").map((item) => item.trim()).filter(Boolean);
  const page = Number(params.get("page") ?? "1");
  return {
    category: list("category"),
    brand: list("brand"),
    finish: list("finish"),
    skin_type: list("skin_type"),
    tag: list("tag"),
    min_price: params.get("min_price") ?? "",
    max_price: params.get("max_price") ?? "",
    in_stock: params.get("in_stock") === "true",
    min_rating: params.get("min_rating") ?? "",
    sort: params.get("sort") ?? defaultSort,
    page: Number.isFinite(page) && page > 1 ? Math.floor(page) : 1,
  };
}

function writeParams(current: URLSearchParams, filters: CatalogFilters, defaultSort: string): string {
  const next = new URLSearchParams();
  const q = current.get("q");
  if (q) next.set("q", q);
  for (const key of MULTI) if (filters[key].length) next.set(key, filters[key].join(","));
  if (filters.min_price) next.set("min_price", filters.min_price);
  if (filters.max_price) next.set("max_price", filters.max_price);
  if (filters.in_stock) next.set("in_stock", "true");
  if (filters.min_rating) next.set("min_rating", filters.min_rating);
  if (filters.sort && filters.sort !== defaultSort) next.set("sort", filters.sort);
  if (filters.page > 1) next.set("page", String(filters.page));
  return next.toString();
}

/** Which multi-select facets the page pins (a collection's category, a brand page's brand): not counted or shown. */
type Pinned = { category: boolean; brand: boolean };
const pinnedKey = (key: MultiKey, pinned: Pinned) => (key === "category" && pinned.category) || (key === "brand" && pinned.brand);

export function activeCount(filters: CatalogFilters, pinned: Pinned) {
  return (
    MULTI.reduce((sum, key) => sum + (pinnedKey(key, pinned) ? 0 : filters[key].length), 0) +
    (filters.min_price || filters.max_price ? 1 : 0) +
    (filters.in_stock ? 1 : 0) +
    (filters.min_rating ? 1 : 0)
  );
}

type Fixed = { category?: string; collection?: string; brand?: string };

/** Reads the filters from the URL, fetches the matching page and exposes a navigate() that writes them back. */
export function useCatalog({ fixed = {}, q, defaultSort }: { fixed?: Fixed; q?: string; defaultSort: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // The Passport's avoid list applies automatically (unless paused for this session). It is not a URL
  // filter: it belongs to the shopper, so a shared link shows the recipient their own view.
  // Wait until the Passport is known so avoided products never flash up before being filtered out.
  const { activeAvoid, passportLoaded } = useStore();
  const filters = useMemo(() => readFilters(new URLSearchParams(params.toString()), defaultSort), [params, defaultSort]);
  const apiParams: CatalogParams = {
    avoid: activeAvoid.length ? [...activeAvoid].sort().join(",") : undefined,
    q: q || undefined,
    collection: fixed.collection,
    category: fixed.category ?? (filters.category.join(",") || undefined),
    brand: fixed.brand ?? (filters.brand.join(",") || undefined),
    finish: filters.finish.join(",") || undefined,
    skin_type: filters.skin_type.join(",") || undefined,
    tag: filters.tag.join(",") || undefined,
    min_price: filters.min_price || undefined,
    max_price: filters.max_price || undefined,
    in_stock: filters.in_stock || undefined,
    min_rating: filters.min_rating || undefined,
    sort: filters.sort === "relevance" && !q ? "featured" : filters.sort,
    page: filters.page,
    limit: PAGE_SIZE,
  };
  const key = passportLoaded ? `catalog:${JSON.stringify(apiParams)}` : null;
  const products = useApi(key, () => api.products(apiParams));
  const [stale, setStale] = useState<ProductPage | null>(null);
  if (products.data && products.data !== stale) setStale(products.data);
  const navigate = (next: CatalogFilters) => {
    const qs = writeParams(new URLSearchParams(params.toString()), next, defaultSort);
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  return { filters, navigate, products, data: products.data ?? stale, pinned: { category: Boolean(fixed.category), brand: Boolean(fixed.brand) }, params: apiParams, key };
}

type Catalog = ReturnType<typeof useCatalog>;

export function CatalogBrowser({
  catalog,
  sorts,
  empty,
}: {
  catalog: Catalog;
  sorts: { value: string; label: string }[];
  empty: { title: string; body: string };
}) {
  const { t } = useStore();
  const { filters, navigate, products, data, pinned } = catalog;
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const count = activeCount(filters, pinned);
  // Phones: "Load more" adds the next page under the products already shown, instead of page numbers.
  const phone = usePhone();
  const [more, setMore] = useState<{ key: string; items: Product[]; page: number } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const extra = more && more.key === catalog.key ? more : null;

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>(".filter-panel__close")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    // Where the panel slides over the page (up to 900px wide), the page behind it stays still.
    const root = document.documentElement;
    const before = root.style.overflow;
    if (window.matchMedia("(max-width: 900px)").matches) root.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      root.style.overflow = before;
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    toggleRef.current?.focus();
  };
  const apply = (patch: Partial<CatalogFilters>, facet?: string, value?: string) => {
    if (facet) track("filter_apply", { facet, value: value ?? "" });
    navigate({ ...filters, page: 1, ...patch });
  };
  const toggleValue = (key: MultiKey, value: string) => {
    const selected = filters[key].includes(value);
    apply({ [key]: selected ? filters[key].filter((item) => item !== value) : [...filters[key], value] }, key, selected ? `-${value}` : value);
  };
  const clearAll = () => {
    track("filter_apply", { facet: "clear_all", value: "" });
    navigate({ ...filters, category: [], brand: [], finish: [], skin_type: [], tag: [], min_price: "", max_price: "", in_stock: false, min_rating: "", page: 1 });
  };
  const goToPage = (page: number) => {
    navigate({ ...filters, page });
    resultsRef.current?.scrollIntoView({ block: "start" });
  };

  const facets = data?.facets;
  // Brand values are slugs; the facet carries each brand's name.
  const valueLabel = (key: MultiKey, value: string) =>
    (key === "brand" ? facets?.brand?.find((option) => option.value === value)?.label : undefined) ?? facetLabel(value);
  const chips: { key: string; label: string; remove: () => void }[] = [];
  for (const key of MULTI) {
    if (pinnedKey(key, pinned)) continue;
    for (const value of filters[key]) chips.push({ key: `${key}:${value}`, label: `${t(FACET_KEYS[key], FACET_LABELS[key])}: ${valueLabel(key, value)}`, remove: () => toggleValue(key, value) });
  }
  if (filters.min_price || filters.max_price)
    chips.push({
      key: "price",
      label: t("price_chip", { min: filters.min_price || "0", max: filters.max_price || t("price_any") }),
      remove: () => apply({ min_price: "", max_price: "" }, "price", ""),
    });
  if (filters.in_stock) chips.push({ key: "stock", label: t("in_stock"), remove: () => apply({ in_stock: false }, "in_stock", "false") });
  if (filters.min_rating) chips.push({ key: "rating", label: t("rating_up", { rating: filters.min_rating }), remove: () => apply({ min_rating: "" }, "min_rating", "") });

  const total = data?.total ?? 0;
  const lastPage = extra?.page ?? data?.page ?? 1;
  const shown = data ? [...data.items, ...(extra?.items ?? []).filter((item) => !data.items.some((first) => first.id === item.id))] : [];
  const loadMore = async () => {
    if (!catalog.key) return;
    setLoadingMore(true);
    try {
      const next = await api.products({ ...catalog.params, page: lastPage + 1 });
      setMore({ key: catalog.key, items: [...(extra?.items ?? []), ...next.items], page: next.page });
    } catch {
      /* the button stays, so another tap tries again */
    } finally {
      setLoadingMore(false);
    }
  };
  return (
    <div className="catalog-browser">
      <div className="catalog-toolbar">
        <button ref={toggleRef} className="catalog-toolbar__filters" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="filter-panel">
          {t("filters", "Filters")}
          {count > 0 && <span> ({count})</span>}
        </button>
        <p className="catalog-toolbar__count" aria-live="polite">
          {!data && !products.error ? t("loading_ellipsis") : t(total === 1 ? "product_count_one" : "product_count", { count: total })}
        </p>
        <label>
          {t("sort_label", "Sort")}
          <select value={filters.sort} onChange={(event) => apply({ sort: event.target.value })}>
            {sorts.map((option) => (
              <option key={option.value} value={option.value}>
                {t(`sort_${option.value}`, option.label)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <AvoidNotice />
      {chips.length > 0 && (
        <div className="filter-chips" aria-label={t("active_filters")}>
          {chips.map((chip) => (
            <button key={chip.key} onClick={chip.remove} aria-label={t("remove_filter", { label: chip.label })}>
              {chip.label} <span aria-hidden="true">×</span>
            </button>
          ))}
          <button className="text-link" onClick={clearAll}>
            {t("clear_all", "Clear all")}
          </button>
        </div>
      )}
      <div className="catalog-layout">
        <button className={open ? "filter-scrim filter-scrim--open" : "filter-scrim"} onClick={close} aria-label={t("close_filters")} tabIndex={-1} />
        <div
          ref={panelRef}
          id="filter-panel"
          className={open ? "filter-panel filter-panel--open" : "filter-panel"}
          role="region"
          aria-label={t("filters", "Filters")}
        >
          <div className="filter-panel__head">
            <h2>{t("filters", "Filters")}</h2>
            <button className="filter-panel__close" onClick={close}>
              {t("close")} ×
            </button>
          </div>
          {!pinned.category && <FacetGroup name="category" options={facets?.category} selected={filters.category} onToggle={toggleValue} />}
          {/* Brand appears once the store sells more than one brand (a single choice filters nothing). */}
          {!pinned.brand && <FacetGroup name="brand" options={facets?.brand} selected={filters.brand} onToggle={toggleValue} minOptions={2} />}
          <FacetGroup name="finish" options={facets?.finish} selected={filters.finish} onToggle={toggleValue} />
          <FacetGroup name="skin_type" options={facets?.skin_type} selected={filters.skin_type} onToggle={toggleValue} />
          <FacetGroup name="tag" options={facets?.tag} selected={filters.tag} onToggle={toggleValue} />
          <PriceFilter
            key={`${filters.min_price}:${filters.max_price}`}
            min={filters.min_price}
            max={filters.max_price}
            bounds={facets?.price}
            onApply={(min_price, max_price) => apply({ min_price, max_price }, "price", `${min_price || 0}-${max_price || "any"}`)}
          />
          <fieldset className="facet">
            <legend>{t("facet_more")}</legend>
            <label>
              <input type="checkbox" checked={filters.in_stock} onChange={(e) => apply({ in_stock: e.target.checked }, "in_stock", String(e.target.checked))} />
              <span>{t("in_stock_only")}</span>
            </label>
            <label>
              <input type="checkbox" checked={filters.min_rating === "4"} onChange={(e) => apply({ min_rating: e.target.checked ? "4" : "" }, "min_rating", e.target.checked ? "4" : "")} />
              <span>{t("rating_up", { rating: 4 })}</span>
            </label>
          </fieldset>
          <AvoidFacet />
          <div className="filter-panel__foot">
            {count > 0 && (
              <button className="text-link" onClick={clearAll}>
                {t("clear_all", "Clear all")}
              </button>
            )}
            <button className="button button--dark" onClick={close}>
              {t(total === 1 ? "show_results_one" : "show_results", { count: total })} <span>↗</span>
            </button>
          </div>
        </div>
        <div className="catalog-results" ref={resultsRef} id="catalog-results" aria-busy={products.loading}>
          {!data ? (
            products.error ? <ErrorState error={products.error} onRetry={products.reload} /> : <Loading label={t("loading_products")} />
          ) : data.items.length ? (
            <>
              <ProductGrid products={shown} className="product-grid product-grid--catalog product-grid--faceted" />
              {phone && lastPage < data.pages && (
                <div className="load-more">
                  <p>{t("load_more_count", { shown: shown.length, total })}</p>
                  <button type="button" className="button" onClick={loadMore} disabled={loadingMore}>
                    {loadingMore ? t("loading_ellipsis") : t("load_more")}
                  </button>
                </div>
              )}
              {!phone && data.pages > 1 && (
                <nav className="pager" aria-label={t("pager_label")}>
                  <button className="text-link" disabled={data.page <= 1} onClick={() => goToPage(data.page - 1)}>
                    {t("pager_prev")}
                  </button>
                  <span>{t("pager_page", { page: data.page, pages: data.pages })}</span>
                  <button className="text-link" disabled={data.page >= data.pages} onClick={() => goToPage(data.page + 1)}>
                    {t("pager_next")}
                  </button>
                </nav>
              )}
            </>
          ) : (
            <div className="state-block">
              <h2>{empty.title}</h2>
              <p>{empty.body}</p>
              {count > 0 && (
                <button className="text-link" onClick={clearAll}>
                  {t("clear_filters", "Clear filters")}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FacetGroup({
  name,
  options = [],
  selected,
  onToggle,
  minOptions = 1,
}: {
  name: MultiKey;
  options?: (Facet | BrandFacet)[];
  selected: string[];
  onToggle: (key: MultiKey, value: string) => void;
  /** Hide the group below this many options, unless something in it is selected. */
  minOptions?: number;
}) {
  const { t } = useStore();
  // Keep a selected value visible even when the other filters leave it with no matches.
  const merged: (Facet | BrandFacet)[] = [...options, ...selected.filter((value) => !options.some((option) => option.value === value)).map((value) => ({ value, count: 0 }))];
  if (!merged.length || (merged.length < minOptions && !selected.length)) return null;
  return (
    <fieldset className="facet">
      <legend>{t(FACET_KEYS[name], FACET_LABELS[name])}</legend>
      {merged.map((option) => {
        const checked = selected.includes(option.value);
        return (
          <label key={option.value} className={option.count === 0 && !checked ? "facet--empty" : ""}>
            <input type="checkbox" checked={checked} onChange={() => onToggle(name, option.value)} disabled={option.count === 0 && !checked} />
            <span>{"label" in option ? option.label : facetLabel(option.value)}</span>
            <small>{option.count}</small>
          </label>
        );
      })}
    </fieldset>
  );
}

function PriceFilter({
  min,
  max,
  bounds,
  onApply,
}: {
  min: string;
  max: string;
  bounds?: { min: number | null; max: number | null };
  onApply: (min: string, max: string) => void;
}) {
  const { t } = useStore();
  const [low, setLow] = useState(min);
  const [high, setHigh] = useState(max);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const clean = (value: string) => (value.trim() && Number(value) >= 0 ? String(Number(value)) : "");
    let a = clean(low);
    let b = clean(high);
    if (a && b && Number(a) > Number(b)) [a, b] = [b, a];
    onApply(a, b);
  };
  return (
    <form className="facet facet--price" onSubmit={submit} aria-labelledby="price-legend">
      <p className="facet__legend" id="price-legend">
        {t("facet_price")}
      </p>
      <div>
        <label>
          <span className="sr-only">{t("price_min_label")}</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            value={low}
            onChange={(e) => setLow(e.target.value)}
            placeholder={bounds?.min != null ? t("price_min_n", { n: Math.floor(bounds.min) }) : t("price_min")}
          />
        </label>
        <span aria-hidden="true">–</span>
        <label>
          <span className="sr-only">{t("price_max_label")}</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            value={high}
            onChange={(e) => setHigh(e.target.value)}
            placeholder={bounds?.max != null ? t("price_max_n", { n: Math.ceil(bounds.max) }) : t("price_max")}
          />
        </label>
        <button>{t("apply")}</button>
      </div>
    </form>
  );
}
