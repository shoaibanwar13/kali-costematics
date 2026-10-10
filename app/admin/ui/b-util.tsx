"use client";

/**
 * Helpers shared by the Reviews, Returns, Discounts, Gift cards, Content, Media, Settings and
 * Activity pages: URL-synced filters, datetime conversion, media upload, clipboard and small
 * presentational pieces that the kit does not cover.
 */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState, type ReactNode } from "react";
import { adminFetch, API_BASE, formatDate, mediaSrc, timeAgo } from "../lib/adminApi";
import { Badge, Button, useToast } from "./kit";

// ------------------------------------------------------------------------------------------ URL state

/** Reads and patches the page's query string. Empty values are removed from the URL. */
export function useQueryState() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const text = params.toString();
  const get = useCallback((key: string, fallback = "") => new URLSearchParams(text).get(key) ?? fallback, [text]);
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
  return { get, set };
}

export function pageNumber(value: string): number {
  const page = Number.parseInt(value, 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

// ------------------------------------------------------------------------------------------ dates

/**
 * The API serialises UTC datetimes without an offset ("2026-09-24T10:00:00"), which JavaScript
 * would read as local time. Treat any offset-less timestamp as UTC.
 */
export function utc<T extends string | null | undefined>(iso: T): T {
  if (!iso || !iso.includes("T") || /(?:[zZ]|[+-]\d\d:?\d\d)$/.test(iso)) return iso;
  return `${iso}Z` as T;
}

export const fmtDate = (iso: string | null | undefined, withTime = false) => formatDate(utc(iso), withTime);
export const ago = (iso: string | null | undefined) => timeAgo(utc(iso));
/** Milliseconds since the epoch for an API timestamp (NaN when missing). */
export const epoch = (iso: string | null | undefined) => (iso ? new Date(utc(iso)).getTime() : Number.NaN);

const pad = (n: number) => String(n).padStart(2, "0");

/** ISO (UTC) → the local "YYYY-MM-DDTHH:mm" a datetime-local input expects. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(utc(iso));
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** A datetime-local value (local time) → ISO UTC, or null when empty/invalid. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export type Schedulable = { active: boolean; starts_at?: string | null; ends_at?: string | null };

/** Where a scheduled row stands right now: Hidden, Scheduled, Expired or Live. */
export function scheduleState(row: Schedulable, at = Date.now()): "Hidden" | "Scheduled" | "Expired" | "Live" {
  if (!row.active) return "Hidden";
  if (row.starts_at && epoch(row.starts_at) > at) return "Scheduled";
  if (row.ends_at && epoch(row.ends_at) <= at) return "Expired";
  return "Live";
}

export function ScheduleBadge({ row }: { row: Schedulable }) {
  const state = scheduleState(row);
  const tone = state === "Live" ? "good" : state === "Scheduled" ? "info" : state === "Expired" ? "warn" : "neutral";
  return <Badge tone={tone}>{state}</Badge>;
}

// ------------------------------------------------------------------------------------------ media

export type MediaAsset = {
  id: number; url: string; filename: string; content_type: string; size_bytes: number;
  width: number | null; height: number | null; blurhash: string | null; alt: string | null; created_at: string;
};

/** Natural size of an image file, measured in the browser before upload (null if it cannot be decoded). */
export function imageSize(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const href = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
      URL.revokeObjectURL(href);
    };
    image.onerror = () => {
      resolve(null);
      URL.revokeObjectURL(href);
    };
    image.src = href;
  });
}

/** POST /admin/media with the file's measured dimensions. */
export async function uploadMedia(file: File, alt = ""): Promise<MediaAsset> {
  const body = new FormData();
  body.append("file", file);
  body.append("alt", alt);
  const size = await imageSize(file);
  if (size) {
    body.append("width", String(size.width));
    body.append("height", String(size.height));
  }
  return adminFetch<MediaAsset>("/admin/media", { method: "POST", body });
}

/**
 * The API returns absolute media URLs, but content rows should store the `/media/...` path so the
 * API can rewrite it for whichever origin the caller reached (a phone on the LAN, a proxy).
 */
export function storedMediaPath(url: string): string {
  try {
    const parsed = new URL(url);
    const api = new URL(API_BASE);
    if (parsed.origin === api.origin && parsed.pathname.startsWith("/media/")) return parsed.pathname;
  } catch {
    /* already relative */
  }
  return url;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** A plain <img> for admin thumbnails (media is served by the API origin, not next/image). */
export function Thumb({ src, alt, className = "", size }: { src: string | null | undefined; alt: string; className?: string; size?: number }) {
  if (!src) return <span className={`adm-b-thumb adm-b-thumb--empty ${className}`} style={size ? { width: size, height: size } : undefined} aria-hidden="true" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={`adm-b-thumb ${className}`} src={mediaSrc(src)} alt={alt} loading="lazy" style={size ? { width: size, height: size } : undefined} />
  );
}

// ------------------------------------------------------------------------------------------ clipboard

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function CopyButton({ text, label = "Copy", size = "sm" }: { text: string; label?: string; size?: "sm" | "md" }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  return (
    <Button
      size={size}
      variant="ghost"
      onClick={async () => {
        if (await copyText(text)) {
          setDone(true);
          toast("Copied to the clipboard");
          setTimeout(() => setDone(false), 1500);
        } else toast("Could not copy. Select the text and copy it by hand.", "bad");
      }}
    >
      {done ? "Copied" : label}
    </Button>
  );
}

// ------------------------------------------------------------------------------------------ bits

export function Stars({ rating }: { rating: number }) {
  return (
    <span className="adm-b-stars" role="img" aria-label={`${rating} out of 5 stars`}>
      <span aria-hidden="true">{"★".repeat(rating)}</span>
      <span aria-hidden="true" className="adm-b-stars-off">{"★".repeat(Math.max(0, 5 - rating))}</span>
    </span>
  );
}

export function Swatch({ hex, label }: { hex: string | null | undefined; label?: string }) {
  if (!hex) return null;
  return <span className="adm-b-swatch" style={{ background: hex }} title={label ?? hex} aria-hidden="true" />;
}

/** A small note row used for "this is what happens" explanations. */
export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return <p className={`adm-b-note adm-b-note--${tone}`}>{children}</p>;
}

export const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
export const ROUTE_RE = /^(?:\/[\w\-/?=&.%#]*|https:\/\/[^\s]+)$/;

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
}

/** Parses a numeric input: "" → null, otherwise a finite number or NaN. */
export function numberOrNull(value: string): number | null {
  if (value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : Number.NaN;
}
