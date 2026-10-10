"use client";

import { useRef, useState, type FormEvent } from "react";
import { adminFetch, mediaSrc, useAction, useAdminQuery } from "../../lib/adminApi";
import { Button, ConfirmButton, EmptyState, ErrorBanner, FormError, TextInput, useToast } from "../../ui/kit";
import { portableMediaUrl, type ProductImage } from "./types";

const MAX_BYTES = 10 * 1024 * 1024;

/** The product gallery: upload (media library first, then attach), reorder and delete. The first image is the card image. */
export default function ProductImages({ productId, productName }: { productId: number; productName: string }) {
  const toast = useToast();
  const images = useAdminQuery(`product-images:${productId}`, () => adminFetch<ProductImage[]>(`/admin/products/${productId}/images`));
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const upload = useAction();
  const change = useAction();
  const rows = images.data ?? [];
  const [editing, setEditing] = useState<{ id: number; alt: string } | null>(null);
  const saveAlt = async () => {
    if (!editing) return;
    const saved = await change.run(() => adminFetch<ProductImage>(`/admin/product-images/${editing.id}`, { method: "PATCH", json: { alt: editing.alt } }));
    if (saved) {
      toast("Alt text saved");
      setEditing(null);
      images.reload();
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return upload.setError("Choose an image to upload.");
    if (!file.type.startsWith("image/")) return upload.setError("Only image files can be uploaded (JPEG, PNG, WebP, AVIF or GIF).");
    if (file.size > MAX_BYTES) return upload.setError("That image is larger than 10 MB. Resize it and try again.");
    const text = alt.trim() || productName;
    const added = await upload.run(async () => {
      const form = new FormData();
      form.append("file", file);
      form.append("alt", text);
      const media = await adminFetch<{ url: string }>("/admin/media", { method: "POST", body: form });
      return adminFetch<ProductImage>(`/admin/products/${productId}/images`, { method: "POST", json: { url: portableMediaUrl(media.url), alt: text, sort: rows.length } });
    });
    if (added) {
      toast("Image added");
      setFile(null);
      setAlt("");
      if (fileRef.current) fileRef.current.value = "";
      images.reload();
    }
  };

  const move = async (index: number, by: number) => {
    const ids = rows.map((row) => row.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + by, 0, moved);
    const next = await change.run(() => adminFetch<ProductImage[]>(`/admin/products/${productId}/images/reorder`, { method: "POST", json: { ids } }));
    if (next) {
      images.setData(next);
      toast(index + by === 0 ? "Card image updated" : "Order saved");
    }
  };

  const remove = async (image: ProductImage) => {
    const done = await change.run(async () => {
      await adminFetch(`/admin/product-images/${image.id}`, { method: "DELETE" });
      return true;
    });
    if (done) {
      toast("Image removed");
      images.reload();
    }
  };

  return (
    <>
      <ErrorBanner error={images.error} onRetry={images.reload} />
      <FormError message={change.error} />
      {rows.length ? (
        <ol className="a-gallery">
          {rows.map((image, index) => (
            <li key={image.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- admin preview of an API-hosted file */}
              <img src={mediaSrc(image.url)} alt={image.alt ?? ""} loading="lazy" />
              <div className="a-gallery-meta">
                {editing?.id === image.id ? (
                  <span className="a-gallery-alt" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input
                      className="adm-input a-input-sm"
                      value={editing.alt}
                      maxLength={200}
                      aria-label={`Alt text for image ${index + 1}`}
                      autoFocus
                      onChange={(e) => setEditing({ id: image.id, alt: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") { e.preventDefault(); saveAlt(); }
                        if (e.key === "Escape") setEditing(null);
                      }}
                    />
                    <Button size="sm" variant="primary" onClick={saveAlt} busy={change.busy}>Save</Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                  </span>
                ) : (
                  <span className="a-gallery-alt">
                    {index === 0 && <strong>Card image · </strong>}
                    {image.alt ? image.alt : <span className="adm-muted">No alt text</span>}{" "}
                    <Button size="sm" variant="ghost" onClick={() => setEditing({ id: image.id, alt: image.alt ?? "" })} aria-label={`Edit alt text for image ${index + 1}`}>
                      Edit
                    </Button>
                  </span>
                )}
                <span className="a-gallery-actions">
                  <Button size="sm" variant="ghost" onClick={() => move(index, -1)} disabled={index === 0 || change.busy} aria-label={`Move image ${index + 1} earlier`}>
                    ↑
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => move(index, 1)} disabled={index === rows.length - 1 || change.busy} aria-label={`Move image ${index + 1} later`}>
                    ↓
                  </Button>
                  <ConfirmButton size="sm" confirmLabel="Remove" onConfirm={() => remove(image)} disabled={change.busy}>
                    Remove
                  </ConfirmButton>
                </span>
              </div>
            </li>
          ))}
        </ol>
      ) : images.loading ? null : (
        <EmptyState title="No images yet" body="Without images the store shows the product's drawn art (tone and shape)." />
      )}
      <form className="adm-form a-upload" onSubmit={submit}>
        <div className="adm-form-row">
          <div className="adm-field">
            <label htmlFor={`upload-${productId}`}>Image file</label>
            <input
              ref={fileRef}
              id={`upload-${productId}`}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
              className="adm-input"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <TextInput label="Alt text" value={alt} maxLength={200} onChange={(e) => setAlt(e.target.value)} placeholder={productName} hint="Describe the image for screen readers. You can edit it later." />
        </div>
        <FormError message={upload.error} />
        <div className="adm-form-actions">
          <Button type="submit" busy={upload.busy} disabled={!file}>
            Upload image
          </Button>
        </div>
      </form>
    </>
  );
}
