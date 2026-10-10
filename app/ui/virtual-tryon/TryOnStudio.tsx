"use client";

/**
 * The virtual try-on studio: live camera or photo, the whole makeup catalog, multi-product looks, before /
 * after, save and shop-the-look. Used full-page at /try-on and /try-on/{slug} (also inside the Kali app with
 * ?embed=app) and as a dialog from the product page.
 *
 * React only renders controls. The camera, face tracking and GPU rendering live in a TryOnSession that runs
 * its own requestAnimationFrame loop; React hears from it only when something visible changes.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import { track } from "../../lib/analytics";
import { api, type Product } from "../../lib/api";
import { liveCameraAllowed, postToApp } from "../../lib/embed";
import { useApi, useStore } from "../../lib/store";
import { useModalFocus } from "../dialog";
import { toMakeupProducts } from "../../lib/virtual-tryon/ProductMapper";
import { TryOnSession } from "../../lib/virtual-tryon/TryOnSession";
import { layerKey, type EyeshadowZone, type LayerOptions, type LookLayer, type MakeupProduct, type SessionStatus } from "../../lib/virtual-tryon/types";
import { CategoryTabs, LayerControls, ProductCard, SelectedLook, ShopTheLook, groupOf, type Group, type StudioProduct } from "./parts";
import "./studio.css";

type Props = {
  /** Preselect this product (and shade, a hex) when the studio opens. */
  initialSlug?: string | null;
  initialShade?: string | null;
  embed?: boolean;
  layout?: "page" | "dialog";
  onClose?: () => void;
};

const INITIAL_STATUS: SessionStatus = { phase: "idle", face: "searching", guide: null, lowLight: false, slowDevice: false, error: null, facing: "user", canSwitchCamera: false };

const ERROR_TEXT: Record<string, string> = {
  vto_no_face: "Face not detected. Please upload a clear front-facing photo.",
  tryon_multiple_faces: "Please make sure only one face is visible.",
  tryon_webgl: "Your browser can’t run the virtual try-on (WebGL 2 is off or unavailable). Try a recent Chrome, Safari, Edge or Firefox.",
  tryon_webgl_lost: "The try-on lost access to your graphics card. Close it and open it again.",
};

function defaults(product: MakeupProduct): LayerOptions {
  return { intensity: product.intensity, eyeliner: "thin", mascara: "volume", blush: "powder", brow: "pencil", zone: "lid", spread: 0.5, shimmer: product.category === "brows" ? 0.5 : 0.6 };
}

function debugEnabled(): boolean {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("debug") === "tryon";
}

export default function TryOnStudio({ initialSlug = null, initialShade = null, embed = false, layout = "page", onClose }: Props) {
  const { t, money, addToCart, setNotice } = useStore();
  const titleId = useId();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const debugRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const selfieRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<TryOnSession | null>(null);
  const appliedInitial = useRef(false);
  const [debug] = useState(debugEnabled);
  const dialogRef = useRef<HTMLDivElement>(null);
  // As a dialog: Escape closes it and focus stays inside until it does.
  useModalFocus(dialogRef, () => onClose?.(), layout === "dialog");

  const [status, setStatus] = useState<SessionStatus>(INITIAL_STATUS);
  const [look, setLook] = useState<LookLayer[]>([]);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  // The tab the shopper picked; until then, the tab of the product the studio was opened on.
  const [pickedGroup, setGroup] = useState<Group | null>(null);
  const [split, setSplit] = useState(0);
  const [adding, setAdding] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(true);

  // ---- catalog -----------------------------------------------------------------------------------------
  const catalog = useApi("vto:catalog", () => api.products({ limit: 100 }));
  const initial = useApi(initialSlug ? `product:${initialSlug}` : null, () => api.product(initialSlug ?? ""));
  const storeProducts = useMemo(() => {
    const map = new Map<number, Product>();
    for (const item of catalog.data?.items ?? []) map.set(item.id, item);
    if (initial.data) map.set(initial.data.id, initial.data);
    return map;
  }, [catalog.data, initial.data]);
  const products = useMemo<StudioProduct[]>(() => {
    const list: StudioProduct[] = [];
    for (const product of storeProducts.values()) {
      const shades = toMakeupProducts(product);
      if (!shades.length) continue;
      list.push({ productId: product.id, slug: product.slug, name: product.name, image: shades[0].image, price: product.price, category: shades[0].category, shades });
    }
    return list;
  }, [storeProducts]);
  const counts = useMemo(() => {
    const result: Record<Group, number> = { lips: 0, face: 0, eyes: 0, brows: 0 };
    for (const product of products) result[groupOf(product.category)] += 1;
    return result;
  }, [products]);
  const openedOn = products.find((product) => product.slug === initialSlug);
  const group: Group = pickedGroup ?? (openedOn ? groupOf(openedOn.category) : "lips");
  const visible = products.filter((product) => groupOf(product.category) === group);

  // ---- session -----------------------------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const session = new TryOnSession({ canvas, video, debugCanvas: debugRef.current, debug, onStatus: setStatus });
    sessionRef.current = session;
    return () => {
      // Closing the try-on releases the camera, stops the loop and frees the GPU context.
      session.destroy();
      sessionRef.current = null;
    };
  }, [debug]);

  useEffect(() => sessionRef.current?.setLook(look), [look]);
  useEffect(() => sessionRef.current?.setSplit(split / 100), [split]);

  useEffect(() => {
    track("try_on_open", { studio: true, embed, product: initialSlug ?? null });
  }, [embed, initialSlug]);

  // ---- look editing ------------------------------------------------------------------------------------
  // Where the next eyeshadow shade goes. Each zone is its own layer, so one palette can build a full eye look.
  const [shadowZone, setShadowZone] = useState<EyeshadowZone>("lid");
  const shadowZoneRef = useRef<EyeshadowZone>("lid");
  const pickShadowZone = (zone: EyeshadowZone) => {
    shadowZoneRef.current = zone;
    setShadowZone(zone);
  };

  /** Puts a shade on the face: it replaces whatever holds the same slot (another lipstick, the same eyeshadow zone). */
  const apply = useCallback((shade: MakeupProduct) => {
    const probe: LayerOptions = { ...defaults(shade), ...(shade.category === "eyeshadow" ? { zone: shadowZoneRef.current } : {}) };
    const key = layerKey(shade, probe);
    setLook((current) => {
      const existing = current.find((layer) => layer.key === key);
      // Keep the shopper's intensity and style when they only change the shade.
      const options = existing ? existing.options : probe;
      return [...current.filter((layer) => layer.key !== key), { key, product: shade, options }];
    });
    setActiveKey(key);
    track("try_on_shade", { product_id: shade.productId, variant_id: shade.variantId, category: shade.category, shade: shade.hex });
  }, []);

  useEffect(() => {
    if (appliedInitial.current || !products.length || !initialSlug) return;
    const product = products.find((item) => item.slug === initialSlug);
    if (!product) return;
    appliedInitial.current = true;
    const wanted = (initialShade ?? "").toLowerCase();
    const shade = product.shades.find((item) => item.hex === wanted) ?? product.shades.find((item) => item.available) ?? product.shades[0];
    apply(shade);
  }, [products, initialSlug, initialShade, apply]);

  const remove = (key: string) => {
    setLook((current) => current.filter((layer) => layer.key !== key));
    setActiveKey((current) => (current === key ? null : current));
  };

  const reset = () => {
    setLook([]);
    setActiveKey(null);
  };

  const updateOptions = (key: string, patch: Partial<LayerOptions>) => {
    setLook((current) => {
      const layer = current.find((item) => item.key === key);
      if (!layer) return current;
      const options = { ...layer.options, ...patch };
      const nextKey = layerKey(layer.product, options);
      if (nextKey !== key) setActiveKey(nextKey);
      return [...current.filter((item) => item.key !== key && item.key !== nextKey), { ...layer, key: nextKey, options }];
    });
  };

  const active = look.find((layer) => layer.key === activeKey) ?? null;

  // ---- inputs ------------------------------------------------------------------------------------------
  const startCamera = () => void sessionRef.current?.startCamera("user");
  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void sessionRef.current?.usePhoto(file);
  };

  // ---- bag ---------------------------------------------------------------------------------------------
  const addShades = async (shades: MakeupProduct[], label: string) => {
    const items = shades.filter((shade) => shade.available);
    if (!items.length) return;
    setAdding(label);
    try {
      if (embed) {
        const payload = items.map((shade) => ({ slug: shade.slug, product_id: shade.productId, variant_id: shade.variantId, shade_hex: shade.hex }));
        const sent = payload.length === 1 ? postToApp({ type: "add-to-bag", payload: payload[0] }) : postToApp({ type: "add-many-to-bag", payload: { items: payload } });
        if (sent) setNotice(t("vto_sent_to_app", "Sent to your bag in the app."));
        return;
      }
      for (const [index, shade] of items.entries()) {
        const product = storeProducts.get(shade.productId);
        if (!product) continue;
        // The exact shade: the variant id, never the parent product.
        const shadeKey = product.shades.find((hex) => hex.toLowerCase() === shade.hex) ?? (product.shades.length ? shade.hex : "Default");
        await addToCart(product, shadeKey, 1, { variantId: shade.variantId, openDrawer: index === items.length - 1 });
      }
      track("try_on_add_to_bag", { items: items.length, variant_ids: items.map((shade) => shade.variantId).join(",") });
    } finally {
      setAdding(null);
    }
  };

  // ---- capture -----------------------------------------------------------------------------------------
  const save = async () => {
    const blob = await sessionRef.current?.capture();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `kali-look-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    track("try_on_snapshot", { layers: look.length, source: status.phase });
  };

  // ---- render ------------------------------------------------------------------------------------------
  const live = status.phase === "camera";
  const hasImage = status.phase === "camera" || status.phase === "photo";
  const loading = status.phase === "loading";
  const canLive = embed ? liveCameraAllowed() : typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
  const errorKey = status.error === "tryon_no_face" ? "vto_no_face" : status.error;
  const errorText = errorKey ? t(errorKey, ERROR_TEXT[errorKey] ?? t("tryon_load_failed", "Something went wrong. Try again.")) : null;
  const blocking = status.phase === "error";

  const viewer = (
    <div className={["vto-stage", hasImage ? "has-image" : "", live && status.facing === "user" ? "is-mirrored" : ""].filter(Boolean).join(" ")}>
      {/* The video only feeds the GPU; it is never shown, stored or sent anywhere. */}
      <video ref={videoRef} className="vto-video" playsInline muted aria-hidden="true" />
      <canvas ref={canvasRef} className="vto-canvas" role="img" aria-label={t("vto_preview", "Virtual try-on preview")} />
      {debug && <canvas ref={debugRef} className="vto-debug" aria-hidden="true" />}

      {live && status.guide && (
        <div className="vto-guide" aria-hidden="true">
          <div className="vto-guide__oval" />
        </div>
      )}

      {!hasImage && !loading && !blocking && (
        <div className="vto-start">
          <p className="vto-eyebrow">{t("tryon_eyebrow", "VIRTUAL TRY-ON")}</p>
          <h2 id={titleId}>{t("vto_start_title", "See it on you")}</h2>
          <p>{t("vto_start_body", "Use your camera for a live try-on, or upload a clear, front-facing photo.")}</p>
          <div className="vto-start__actions">
            {canLive && (
              <button className="vto-btn vto-btn--light" onClick={startCamera}>
                {t("vto_use_camera", "Use camera")}
              </button>
            )}
            {embed && (
              <button className="vto-btn vto-btn--light" onClick={() => selfieRef.current?.click()}>
                {t("photo_take", "Take a photo")}
              </button>
            )}
            <button className="vto-btn vto-btn--outline-light" onClick={() => fileRef.current?.click()}>
              {t("vto_upload", "Upload photo")}
            </button>
          </div>
          {errorText && (
            <p className="vto-alert" role="alert">
              {errorText}
            </p>
          )}
          <p className="vto-privacy">{t("vto_privacy", "Your camera and photos never leave this device.")}</p>
        </div>
      )}

      {loading && (
        <div className="vto-loading" role="status">
          <span className="vto-spinner" aria-hidden="true" />
          <p>{t("vto_preparing", "Preparing Virtual Try-On…")}</p>
        </div>
      )}

      {blocking && (
        <div className="vto-start" role="alert">
          <h2>{t("vto_unavailable", "Try-on unavailable")}</h2>
          <p>{errorText}</p>
          <div className="vto-start__actions">
            {canLive && status.error?.startsWith("camera") && (
              <button className="vto-btn vto-btn--light" onClick={startCamera}>
                {t("retry", "Try again")}
              </button>
            )}
            <button className="vto-btn vto-btn--outline-light" onClick={() => fileRef.current?.click()}>
              {t("vto_upload", "Upload photo")}
            </button>
          </div>
        </div>
      )}

      {hasImage && (
        <>
          <div className="vto-toasts" aria-live="polite">
            {live && status.guide && <p className="vto-toast">{t(status.guide, "Position your face inside the frame.")}</p>}
            {!status.guide && status.face === "none" && live && <p className="vto-toast">{t("vto_no_face_live", "We can’t see your face. Face the camera.")}</p>}
            {errorText && <p className="vto-toast vto-toast--alert">{errorText}</p>}
            {status.lowLight && <p className="vto-toast">{t("vto_low_light", "For the best result, move to a brighter area.")}</p>}
            {status.slowDevice && <p className="vto-toast">{t("vto_slow", "Running in power-saving mode for this device.")}</p>}
          </div>
          <div className="vto-camera-controls">
            {layout === "dialog" || embed ? (
              <button className="vto-round" onClick={onClose} aria-label={t("close_plain", "Close")}>
                ×
              </button>
            ) : (
              <span />
            )}
            <div className="vto-camera-controls__right">
              {live && status.canSwitchCamera && (
                <button className="vto-round" onClick={() => void sessionRef.current?.switchCamera()} aria-label={t("vto_switch_camera", "Switch camera")}>
                  ⟲
                </button>
              )}
              <button
                className={split >= 100 ? "vto-round vto-round--text is-active" : "vto-round vto-round--text"}
                onClick={() => setSplit((value) => (value >= 100 ? 0 : 100))}
                aria-pressed={split >= 100}
              >
                {split >= 100 ? t("vto_before", "Before") : t("vto_after", "After")}
              </button>
            </div>
          </div>
          <div className="vto-bottom-bar">
            <label className="vto-compare">
              <span>{t("vto_before", "Before")}</span>
              <input type="range" min={0} max={100} value={split} onChange={(event) => setSplit(Number(event.target.value))} aria-label={t("tryon_split", "Before / after")} />
              <span>{t("vto_after", "After")}</span>
            </label>
            <div className="vto-bottom-bar__actions">
              {!live && canLive && (
                <button className="vto-text-btn vto-text-btn--light" onClick={startCamera}>
                  {t("vto_use_camera", "Use camera")}
                </button>
              )}
              <button className="vto-text-btn vto-text-btn--light" onClick={() => (embed ? selfieRef : fileRef).current?.click()}>
                {t("vto_new_photo", "New photo")}
              </button>
              {!embed && (
                <button className="vto-shutter" onClick={() => void save()} aria-label={t("vto_save", "Save look")} disabled={!look.length}>
                  <span />
                </button>
              )}
            </div>
          </div>
        </>
      )}
      <input ref={fileRef} className="vto-sr" type="file" accept="image/*" onChange={onFile} tabIndex={-1} aria-hidden="true" />
      {/* capture="user" opens the phone's front camera app, which works inside the app's WebView too. */}
      <input ref={selfieRef} className="vto-sr" type="file" accept="image/*" capture="user" onChange={onFile} tabIndex={-1} aria-hidden="true" />
    </div>
  );

  const panel = (
    <aside className={drawerOpen ? "vto-panel is-open" : "vto-panel"} aria-label={t("vto_products", "Products")}>
      <button className="vto-panel__handle" onClick={() => setDrawerOpen((open) => !open)} aria-expanded={drawerOpen}>
        <span />
        {drawerOpen ? t("vto_hide_products", "Hide products") : t("vto_show_products", "Show products")}
      </button>
      <div className="vto-panel__scroll">
        <SelectedLook layers={look} activeKey={activeKey} onSelect={setActiveKey} onRemove={remove} onReset={reset} t={t} />
        {active && <LayerControls layer={active} onChange={(patch) => updateOptions(active.key, patch)} t={t} />}
        <CategoryTabs group={group} onGroup={setGroup} counts={counts} t={t} />
        {group === "eyes" && (
          <div className="vto-choice vto-choice--zones">
            <span>{t("vto_shadow_to", "Eyeshadow goes on")}</span>
            <div role="radiogroup" aria-label={t("vto_shadow_to", "Eyeshadow goes on")}>
              {(["lid", "inner", "center", "outer", "crease"] as EyeshadowZone[]).map((zone) => (
                <button key={zone} role="radio" aria-checked={shadowZone === zone} className={shadowZone === zone ? "is-active" : ""} onClick={() => pickShadowZone(zone)}>
                  {t(`vto_zone_${zone}`, { lid: "Whole lid", inner: "Inner corner", center: "Centre lid", outer: "Outer corner", crease: "Crease" }[zone])}
                </button>
              ))}
            </div>
          </div>
        )}
        {catalog.error && !products.length ? (
          <p className="vto-alert">{t("vto_catalog_failed", "Products couldn’t load.")}</p>
        ) : !products.length ? (
          <p className="vto-muted">{t("loading", "Loading…")}</p>
        ) : (
          <div className="vto-cards">
            {visible.map((product) => {
              const applied = look.find((layer) => layer.product.productId === product.productId);
              return (
                <ProductCard
                  key={product.productId}
                  product={product}
                  appliedId={applied?.product.id ?? null}
                  pickedId={null}
                  onPick={apply}
                  onTry={() => apply(applied?.product ?? product.shades.find((shade) => shade.available) ?? product.shades[0])}
                  onAdd={() => void addShades([applied?.product ?? product.shades.find((shade) => shade.available) ?? product.shades[0]], String(product.productId))}
                  adding={adding === String(product.productId)}
                  money={money}
                  t={t}
                />
              );
            })}
          </div>
        )}
        <ShopTheLook layers={look} onAddAll={() => void addShades(look.map((layer) => layer.product), "all")} adding={adding === "all"} money={money} t={t} />
        {!embed && hasImage && (
          <button className="vto-btn vto-btn--line vto-btn--block" onClick={() => void save()} disabled={!look.length}>
            {t("vto_save", "Save look")} ↓
          </button>
        )}
      </div>
    </aside>
  );

  const body = (
    <div className={layout === "dialog" ? "vto vto--dialog" : "vto vto--page"} aria-labelledby={titleId}>
      {viewer}
      {panel}
    </div>
  );

  if (layout === "dialog")
    return (
      <div className="vto-overlay" role="dialog" aria-modal="true" aria-label={t("tryon_eyebrow", "Virtual try-on")} ref={dialogRef}>
        {body}
      </div>
    );
  return body;
}
