"use client";

/**
 * The "Mini" / "Set" label on product cards (see app/ui/minis.tsx for the rest of minis and sets). Kept apart so
 * the card in app/ui/shared.tsx can use it without pulling in the account and bag pieces.
 */
import type { Product } from "../lib/api";
import { useStore } from "../lib/store";
import "./mini-tag.css";

export type MiniLinks = Pick<Product, "mini_of" | "mini" | "set_items" | "credit">;

/** "set" for a discovery set, "mini" for a mini of something, otherwise null. */
export const miniKind = (product: MiniLinks): "mini" | "set" | null => (product.set_items?.length ? "set" : product.mini_of ? "mini" : null);

/** The label as words ("Mini", "Set"), or null for an ordinary product. */
export function useMiniLabel(product: MiniLinks): string | null {
  const { t } = useStore();
  const kind = miniKind(product);
  return kind ? t(kind === "set" ? "mns_label_set" : "mns_label_mini") : null;
}

/** The label on a card's picture. */
export function MiniTag({ product }: { product: MiniLinks }) {
  const label = useMiniLabel(product);
  return label ? <span className={`mns-tag mns-tag--${miniKind(product)}`}>{label}</span> : null;
}
