"use client";

/**
 * Brand choices for admin selects (product editor, product list filter).
 *
 * Brands are whatever the merchant created under Content > Brands: Kali's own label and the brands it stocks.
 * Products store the brand's slug in the form; the API accepts an id, slug or name and rejects unknown ones (422).
 */
import { adminFetch, useAdminQuery } from "./adminApi";

export type AdminBrand = { id: number; slug: string; name: string; is_own: boolean; active: boolean; sort: number };

export function useBrands() {
  const query = useAdminQuery("admin:brands", () => adminFetch<AdminBrand[]>("/admin/brands"));
  const rows = query.data ?? [];
  return { rows, loading: query.loading, error: query.error, reload: query.reload };
}

/**
 * Select options for a product's brand, own label first. `blank` labels the empty choice: on a new product the
 * API gives it the own label, on an existing one it removes the brand. `current` is kept even when it is no
 * longer in the list, so editing a product never silently changes its brand.
 */
export function brandOptions(rows: AdminBrand[], current: string, blank: string) {
  const sorted = [...rows].sort((a, b) => Number(b.is_own) - Number(a.is_own) || a.sort - b.sort || a.id - b.id);
  const options = [
    { value: "", label: blank },
    ...sorted.map((row) => ({ value: row.slug, label: `${row.name}${row.is_own ? " (own label)" : ""}${row.active ? "" : " (hidden)"}` })),
  ];
  if (current && !options.some((option) => option.value === current)) options.push({ value: current, label: current });
  return options;
}
