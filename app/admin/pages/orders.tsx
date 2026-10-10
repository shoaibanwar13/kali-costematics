"use client";

import type { AdminPageProps } from "../ui/AdminApp";
import OrderDetail from "./orders/detail";
import OrderList from "./orders/list";

/** /admin/orders (list) and /admin/orders/{number} (detail). */
export default function OrdersPage({ segments }: AdminPageProps) {
  const number = segments[1];
  return number ? <OrderDetail key={number} number={number} /> : <OrderList />;
}
