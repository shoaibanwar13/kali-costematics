"use client";

/**
 * Category choices for admin selects (product editor, product list filter, discount codes).
 *
 * Categories are whatever the merchant created under Content > Categories. Products and discount codes
 * store the category's name; the API resolves a name or slug and rejects unknown ones (422).
 */
import { adminFetch, useAdminQuery } from "./adminApi";

export type AdminCategory = { id: number; slug: string; name: string; active: boolean; sort: number };

/** Used only when the category list cannot be loaded (the API always accepts these four). */
const BUILT_IN = ["Face", "Lips", "Eyes", "Skin"];

export function useCategories() {
  const query = useAdminQuery("admin:categories", () => adminFetch<AdminCategory[]>("/admin/categories"));
  const rows = query.data ?? [];
  return { rows, loading: query.loading, error: query.error, reload: query.reload };
}

/**
 * Select options for a category field. `current` is kept even when it is no longer in the list, so
 * editing an older product or code never silently changes its category.
 */
export function categoryOptions(rows: AdminCategory[], current: string | null | undefined, failed: boolean, label: (name: string) => string = (name) => name) {
  const sorted = [...rows].sort((a, b) => a.sort - b.sort || a.id - b.id);
  const options = sorted.map((row) => ({ value: row.name, label: row.active ? label(row.name) : `${label(row.name)} (hidden)` }));
  if (!options.length && failed) options.push(...BUILT_IN.map((name) => ({ value: name, label: label(name) })));
  if (current && !options.some((option) => option.value.toLowerCase() === current.toLowerCase())) options.unshift({ value: current, label: label(current) });
  return options;
}
