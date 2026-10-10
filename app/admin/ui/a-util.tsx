"use client";

/**
 * Small helpers shared by the Orders, Products, Customers, Inbox and Subscribers pages:
 * URL-synced filters, the cached storefront config, client-side CSV and shared API types.
 */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { adminFetch } from "../lib/adminApi";

// ------------------------------------------------------------------------------------------ URL state

/** Reads and patches the page's query string. Empty values are removed from the URL. */
export function useUrlQuery() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const text = params.toString();
  const get = useCallback((key: string) => new URLSearchParams(text).get(key) ?? "", [text]);
  const set = useCallback(
    (patch: Record<string, string | number | null | undefined>) => {
      const next = new URLSearchParams(text);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === undefined || value === "") next.delete(key);
        else next.set(key, String(value));
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [text, router, pathname],
  );
  return { get, set, text };
}

/** A positive page number from the URL (1 when missing or invalid). */
export function pageFrom(value: string): number {
  const page = Number.parseInt(value, 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

// ------------------------------------------------------------------------------------------ config

export type AppConfig = {
  theme: { tones?: Record<string, { field?: string; halo?: string[] }>; shapes?: Record<string, unknown> };
  flags: Record<string, boolean | undefined> & { shipping_enabled?: boolean };
  commerce: Record<string, unknown>;
};

let configPromise: Promise<AppConfig> | null = null;

/** GET /app/config, fetched once per session (a failed load is retried on the next call). */
export function loadConfig(): Promise<AppConfig> {
  if (!configPromise) {
    configPromise = adminFetch<AppConfig>("/app/config").catch((error: unknown) => {
      configPromise = null;
      throw error;
    });
  }
  return configPromise;
}

// ------------------------------------------------------------------------------------------ files

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Builds a CSV from rows and hands it to the browser as a download. */
export function downloadCsv(filename: string, header: string[], rows: unknown[][]) {
  const text = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob([`﻿${text}\r\n`], { type: "text/csv;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/** Today's date as YYYY-MM-DD in local time, for file names. */
export function todayStamp(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** "cash_on_delivery" to "Cash on delivery". */
export function humanize(value: string | null | undefined): string {
  if (!value) return "—";
  const text = value.replace(/[_-]+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ------------------------------------------------------------------------------------------ API types

export type OrderItem = {
  id: number; product_id: number; variant_id: number | null; sku: string | null; product_name: string; shade: string; quantity: number; unit_price: number;
  /** "product", "gift_card" or "membership". */
  kind?: string;
};

export type Order = {
  number: string; email: string; status: string; shipping_address: Record<string, string | null | undefined>; payment_method: string; payment_status: string;
  payment_intent_id: string | null; tracking_code: string | null; tracking_url: string | null; label_url: string | null;
  /** Given at checkout for the courier; `whatsapp_opt_in` when they asked for order updates on WhatsApp there. */
  phone?: string | null; whatsapp_opt_in?: boolean;
  subtotal: number; shipping: number; tax: number; total: number; discount: number; discount_code: string | null; gift_card_amount: number; amount_due: number;
  points_discount?: number; member_discount?: number;
  created_at: string; items: OrderItem[];
};

export const PAYMENT_LABELS: Record<string, string> = { card: "Card", paypal: "PayPal", cod: "Cash on delivery", gift_card: "Gift card" };

export const itemCount = (order: Order) => order.items.reduce((sum, item) => sum + item.quantity, 0);

/** Stock state as a Badge label, or null when stock is healthy. */
export function stockLabel(stock: number): "Sold out" | "Low stock" | null {
  if (stock <= 0) return "Sold out";
  if (stock <= 5) return "Low stock";
  return null;
}
