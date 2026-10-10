"use client";

import { useSyncExternalStore } from "react";
import { api } from "../lib/api";
import { parseRecent, recentSnapshot, subscribeRecent } from "../lib/recent";
import { useApi, useStore } from "../lib/store";
import { ProductGrid, SectionHead } from "./shared";

/** "Recently viewed" rail from this device's history. Renders nothing until there is history to show. */
export function RecentlyViewed({ exclude, limit = 4, className = "section related" }: { exclude?: string; limit?: number; className?: string }) {
  const { t } = useStore();
  const raw = useSyncExternalStore(subscribeRecent, recentSnapshot, () => "");
  const slugs = parseRecent(raw)
    .filter((slug) => slug !== exclude)
    .slice(0, limit);
  const products = useApi(slugs.length ? `recent:${slugs.join(",")}` : null, () => api.productsBySlugs(slugs));
  const items = products.data?.items ?? [];
  if (!slugs.length || !items.length) return null;
  return (
    <section className={className} aria-label={t("recent_title")}>
      <SectionHead eyebrow={t("recent_eyebrow")} title={t("recent_title")} />
      <ProductGrid products={items} />
    </section>
  );
}
