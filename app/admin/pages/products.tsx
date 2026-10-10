"use client";

import type { AdminPageProps } from "../ui/AdminApp";
import { EmptyState, PageHeader } from "../ui/kit";
import ProductEditor from "./products/editor";
import ProductList from "./products/list";

/** /admin/products (list), /admin/products/new and /admin/products/{id} (editor). */
export default function ProductsPage({ segments, access }: AdminPageProps) {
  const target = segments[1];
  const canManage = access.is_admin || access.permissions.includes("catalog.manage");
  const canCreate = access.is_admin || (canManage && access.permissions.includes("inventory.adjust"));
  if (!target) return <ProductList canManage={canManage} canCreate={canCreate} />;
  if (!canManage || (target === "new" && !canCreate)) return <>
    <PageHeader title="Product access" back={{ href: "/admin/products", label: "Products" }} />
    <EmptyState title="Editing is not allowed for this role" body="You can browse the catalog from the product list." />
  </>;
  if (target === "new") return <ProductEditor key="new" id={null} />;
  const id = Number(target);
  if (!Number.isInteger(id) || id <= 0) {
    return (
      <>
        <PageHeader title="Product not found" back={{ href: "/admin/products", label: "Products" }} />
        <EmptyState title="That product link is not valid" body="Open the product from the list instead." />
      </>
    );
  }
  return <ProductEditor key={id} id={id} />;
}
