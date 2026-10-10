"use client";

import { useState } from "react";
import { adminFetch, money, useAdminQuery } from "../../lib/adminApi";
import { stockLabel, useUrlQuery } from "../../ui/a-util";
import { Badge, Button, ButtonLink, DataTable, EmptyState, ErrorBanner, PageHeader, SearchInput, Select, Toggle, Toolbar, useToast, type Column } from "../../ui/kit";
import { useBrands } from "../../lib/brands";
import { categoryOptions, useCategories } from "../../lib/categories";
import { type ProductSummary } from "./types";

export default function ProductList({ canManage, canCreate }: { canManage: boolean; canCreate: boolean }) {
  const url = useUrlQuery();
  const toast = useToast();
  const q = url.get("q").trim();
  const category = url.get("category");
  const brand = url.get("brand");
  const showHidden = url.get("hidden") === "1";
  const categories = useCategories();
  const brands = useBrands();
  const [pending, setPending] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const list = useAdminQuery(`product-summaries:${q}|${category}|${brand}|${showHidden}`, () =>
    adminFetch<ProductSummary[]>("/admin/product-summaries", {
      query: { q: q || undefined, category: category || undefined, brand: brand || undefined, active: showHidden ? undefined : true },
    }),
  );

  const toggle = async (row: ProductSummary) => {
    setPending(row.id);
    setActionError(null);
    try {
      await adminFetch(`/admin/products/${row.id}`, { method: "PATCH", json: { active: !row.active } });
      toast(row.active ? `${row.name} is hidden from the store` : `${row.name} is live in the store`);
      list.reload();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not update the product.");
    } finally {
      setPending(null);
    }
  };

  const columns: Column<ProductSummary>[] = [
    { key: "name", header: "Product", render: (p) => p.name },
    { key: "brand", header: "Brand", secondary: true, render: (p) => p.brand?.name ?? <span className="adm-muted">None</span> },
    { key: "category", header: "Category", secondary: true, render: (p) => p.category },
    {
      key: "price",
      header: "Price",
      align: "right",
      render: (p) => (
        <span className="adm-num">
          {money(p.price)}
          {p.old_price ? (
            <>
              {" "}
              <s className="adm-muted" aria-label={`was ${money(p.old_price)}`}>
                {money(p.old_price)}
              </s>
            </>
          ) : null}
        </span>
      ),
    },
    {
      key: "stock",
      header: "Stock",
      align: "right",
      render: (p) => {
        const label = stockLabel(p.stock);
        return (
          <span className="a-inline a-inline--end">
            {label && <Badge>{label}</Badge>}
            <span className="adm-num">{p.stock}</span>
          </span>
        );
      },
    },
    { key: "status", header: "Status", secondary: true, render: (p) => <Badge>{p.active ? "Active" : "Hidden"}</Badge> },
    ...(canManage ? [{
      key: "actions",
      header: "Actions",
      align: "right",
      render: (p) => (
        <Button size="sm" variant="ghost" busy={pending === p.id} disabled={pending !== null && pending !== p.id} onClick={() => toggle(p)} aria-label={`${p.active ? "Hide" : "Show"} ${p.name}`}>
          {p.active ? "Hide" : "Show"}
        </Button>
      ),
    } satisfies Column<ProductSummary>] : []),
  ];

  const filtered = Boolean(q || category || brand);
  return (
    <>
      <PageHeader eyebrow="Store" title="Products" actions={canCreate ? <ButtonLink href="/admin/products/new" variant="primary">New product</ButtonLink> : undefined} />
      <Toolbar>
        <SearchInput value={q} onChange={(value) => url.set({ q: value.trim() })} placeholder="Name or slug" label="Search products" />
        <Select
          label="Category"
          value={category}
          onChange={(e) => url.set({ category: e.target.value })}
          options={[{ value: "", label: "All categories" }, ...categoryOptions(categories.rows, category, Boolean(categories.error))]}
        />
        <Select
          label="Brand"
          value={brand}
          onChange={(e) => url.set({ brand: e.target.value })}
          options={[
            { value: "", label: "All brands" },
            ...[...brands.rows]
              .sort((a, b) => Number(b.is_own) - Number(a.is_own) || a.sort - b.sort || a.id - b.id)
              .map((row) => ({ value: row.slug, label: row.name })),
            { value: "none", label: "No brand" },
          ]}
        />
        <Toggle label="Show hidden products" checked={showHidden} onChange={(next) => url.set({ hidden: next ? "1" : null })} />
      </Toolbar>
      <ErrorBanner error={actionError} />
      <ErrorBanner error={list.error} onRetry={list.reload} />
      <DataTable
        caption="Products"
        columns={columns}
        rows={list.data}
        rowKey={(p) => p.id}
        rowHref={canManage ? (p) => `/admin/products/${p.id}` : undefined}
        loading={list.loading}
        empty={
          filtered ? (
            <EmptyState title="No matching products" body={showHidden ? "Try another search, category or brand." : "Try another search, category or brand, or include hidden products."} />
          ) : (
            <EmptyState title="No products yet" body={canCreate ? "Add the first product to start selling." : "No products are available to browse."} action={canCreate ? <ButtonLink href="/admin/products/new" variant="primary">New product</ButtonLink> : undefined} />
          )
        }
      />
      {list.data && list.data.length > 0 && (
        <p className="adm-muted a-note a-foot">
          {list.data.length} product{list.data.length === 1 ? "" : "s"}
          {showHidden ? `, ${list.data.filter((p) => !p.active).length} hidden` : ""}. Stock counts live shades only.
        </p>
      )}
    </>
  );
}
