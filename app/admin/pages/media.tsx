"use client";

import { useRef, useState, type DragEvent } from "react";
import { adminFetch, adminFetchWithTotal, useAdminQuery } from "../lib/adminApi";
import type { AdminPageProps } from "../ui/AdminApp";
import { CopyButton, fmtDate, formatBytes, type MediaAsset, pageNumber, Thumb, uploadMedia, useQueryState } from "../ui/b-util";
import { Badge, Button, ConfirmButton, EmptyState, ErrorBanner, Loading, PageHeader, Pagination, useToast } from "../ui/kit";

const PAGE_SIZE = 48;
const ACCEPT = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"];

type Upload = { id: number; name: string; size: number; state: "queued" | "uploading" | "done" | "failed"; error?: string };

export default function MediaPage({ segments }: AdminPageProps) {
  void segments;
  const url = useQueryState();
  const toast = useToast();
  const page = pageNumber(url.get("page"));
  const query = useAdminQuery(`media:${page}`, () => adminFetchWithTotal<MediaAsset[]>("/admin/media", { query: { page, limit: PAGE_SIZE } }));
  const assets = query.data?.data;
  // Null when the API does not send X-Total-Count: Pagination then falls back to "a full page means more".
  const total = query.data?.total ?? null;
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const counter = useRef(0);

  const patch = (id: number, next: Partial<Upload>) => setUploads((current) => current.map((item) => (item.id === id ? { ...item, ...next } : item)));

  const start = async (files: File[]) => {
    if (!files.length) return;
    const batch = files.map((file) => {
      counter.current += 1;
      const wrongType = file.type && !ACCEPT.includes(file.type);
      return {
        file,
        item: {
          id: counter.current, name: file.name, size: file.size,
          state: wrongType ? "failed" : "queued",
          error: wrongType ? "Not a JPEG, PNG, WebP, AVIF or GIF image" : undefined,
        } as Upload,
      };
    });
    setUploads((current) => [...batch.map((b) => b.item), ...current.filter((item) => item.state !== "done")]);
    let ok = 0;
    // One at a time keeps the server and the progress list calm.
    for (const { file, item } of batch) {
      if (item.state === "failed") continue;
      patch(item.id, { state: "uploading" });
      try {
        await uploadMedia(file);
        patch(item.id, { state: "done" });
        ok += 1;
      } catch (error) {
        patch(item.id, { state: "failed", error: error instanceof Error ? error.message : "Upload failed" });
      }
    }
    if (ok) {
      toast(`${ok} image${ok === 1 ? "" : "s"} uploaded`);
      if (page !== 1) url.set({ page: null });
      else query.reload();
    }
    if (input.current) input.current.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    void start(Array.from(event.dataTransfer.files));
  };

  const remove = async (asset: MediaAsset) => {
    setDeleting(asset.id);
    try {
      await adminFetch(`/admin/media/${asset.id}`, { method: "DELETE" });
      toast("Image deleted");
      if (query.data) query.setData({ data: query.data.data.filter((item) => item.id !== asset.id), total: query.data.total === null ? null : Math.max(0, query.data.total - 1) });
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete the image", "bad");
    } finally {
      setDeleting(null);
    }
  };

  const active = uploads.some((item) => item.state === "uploading" || item.state === "queued");

  return (
    <>
      <PageHeader eyebrow="Storefront" title="Media" actions={<Button variant="primary" busy={active} onClick={() => input.current?.click()}>Upload images</Button>} />
      <div
        className={`adm-b-dropzone ${dragging ? "is-over" : ""}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <input ref={input} type="file" multiple accept={ACCEPT.join(",")} hidden onChange={(event) => start(Array.from(event.target.files ?? []))} />
        <p>
          Drag images here, or <button type="button" className="adm-b-linkbtn" onClick={() => input.current?.click()}>choose files</button>.
        </p>
        <p className="adm-muted adm-b-small">JPEG, PNG, WebP, AVIF or GIF, up to 5 MB each unless the server allows more. Uploaded images can be used in content, products and settings.</p>
      </div>
      {uploads.length > 0 && (
        <ul className="adm-b-uploads" aria-live="polite" aria-label="Uploads">
          {uploads.map((item) => (
            <li key={item.id}>
              <span className="adm-b-upload-name">{item.name}</span>
              <span className="adm-muted adm-num">{formatBytes(item.size)}</span>
              <Badge tone={item.state === "done" ? "good" : item.state === "failed" ? "bad" : item.state === "uploading" ? "info" : "neutral"}>
                {item.state === "done" ? "Uploaded" : item.state === "failed" ? "Failed" : item.state === "uploading" ? "Uploading" : "Waiting"}
              </Badge>
              {item.error && <span className="adm-field-error">{item.error}</span>}
            </li>
          ))}
          {!active && (
            <li>
              <Button size="sm" variant="ghost" onClick={() => setUploads([])}>Clear list</Button>
            </li>
          )}
        </ul>
      )}
      <ErrorBanner error={query.error} onRetry={query.reload} />
      {!assets ? (
        query.loading ? <Loading label="Loading media" /> : null
      ) : assets.length === 0 ? (
        <EmptyState title={page > 1 ? "No more images" : "No images yet"} body={page > 1 ? undefined : "Upload images to use them across the storefront."} />
      ) : (
        <ul className={`adm-b-media-grid ${query.loading ? "is-loading" : ""}`} aria-label="Media library">
          {assets.map((asset) => (
            <li key={asset.id} className="adm-b-media-tile">
              <a href={asset.url} target="_blank" rel="noreferrer" className="adm-b-media-thumb" aria-label={`Open ${asset.filename} in a new tab`}>
                <Thumb src={asset.url} alt={asset.alt || asset.filename} />
              </a>
              <div className="adm-b-media-info">
                <strong title={asset.filename}>{asset.filename}</strong>
                <span className="adm-muted adm-num">
                  {formatBytes(asset.size_bytes)}
                  {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ""}
                </span>
                <span className="adm-muted">{fmtDate(asset.created_at)}</span>
              </div>
              <div className="adm-b-row-actions">
                <CopyButton text={asset.url} label="Copy URL" />
                <ConfirmButton size="sm" confirmLabel="Delete" busy={deleting === asset.id} onConfirm={() => remove(asset)}>Delete</ConfirmButton>
              </div>
            </li>
          ))}
        </ul>
      )}
      {assets && assets.length > 0 && total !== null && (
        <p className="adm-muted adm-b-small adm-num">
          Showing {((page - 1) * PAGE_SIZE + 1).toLocaleString("en-US")}–{((page - 1) * PAGE_SIZE + assets.length).toLocaleString("en-US")} of {total.toLocaleString("en-US")} images
        </p>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} count={assets?.length ?? 0} total={total ?? undefined} onPage={(next) => url.set({ page: next === 1 ? null : next })} />
      <p className="adm-muted adm-b-small">Deleting an image removes the file. Anything still pointing at it will show the fallback art.</p>
    </>
  );
}
