"use client";

/**
 * The stockist map with in-page navigation, all on open data: OpenStreetMap tiles through Leaflet, and routes
 * from OSRM on OpenStreetMap (lib/routing). Every store with coordinates is pinned in the brand lacquer; "View
 * map" flies to a store; "Directions" (in a pin's popup or in the store list) asks for the shopper's location,
 * draws the route on this map with turn-by-turn steps, keeps a live position dot, and re-routes if they stray.
 * Nothing leaves the site. Leaflet touches `window` when imported, so it loads only in the browser.
 */
import "leaflet/dist/leaflet.css";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CircleMarker, LatLngBounds, LayerGroup, Map as LeafletMap } from "leaflet";
import { currentPosition, fetchRoute, formatDistance, formatDuration, type LatLng, type Route, type TravelMode } from "../lib/routing";

export type MapStore = { id: number; name: string; city: string; address: string; lat: number | null; lng: number | null };

type Props = {
  stores: MapStore[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  directionsLabel: string;
  /** Set by the store list's Directions button; starts navigation to that store. */
  navigateRequest?: { id: number; nonce: number } | null;
};

type Nav =
  | { state: "idle" }
  | { state: "locating" | "routing"; store: MapStore }
  | { state: "ready"; store: MapStore; route: Route }
  | { state: "error"; store: MapStore; message: string };

const PIN = "#e53255";
const STREET_ZOOM = 15;
const MAX_ROUTE_METRES = 1_000_000;
const MODES: { key: TravelMode; label: string }[] = [
  { key: "car", label: "Car" },
  { key: "foot", label: "Walk" },
  { key: "bike", label: "Bike" },
];

const ERRORS: Record<string, string> = {
  denied: "Location is blocked. Allow location for this site in your browser settings to get directions.",
  unavailable: "We couldn't find your location. Check that location is on and try again.",
  unsupported: "This browser can't share your location.",
  "no-route": "No route found from where you are. This store may be in another country.",
  "too-far": "This store is too far away for turn-by-turn directions. Try the store nearest you.",
  "route-unavailable": "Directions are unavailable right now. Please try again in a moment.",
};

/** Metres between two points (equirectangular: plenty accurate at street scale). */
function metresBetween(a: LatLng, b: LatLng): number {
  const x = ((b.lng - a.lng) * Math.PI) / 180 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  const y = ((b.lat - a.lat) * Math.PI) / 180;
  return Math.hypot(x, y) * 6371000;
}

export default function StoreMap({ stores, selectedId, onSelect, directionsLabel, navigateRequest }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const leaflet = useRef<typeof import("leaflet") | null>(null);
  const markers = useRef(new Map<number, CircleMarker>());
  const routeLayer = useRef<LayerGroup | null>(null);
  const routeBounds = useRef<LatLngBounds | null>(null);
  const panel = useRef<HTMLElement>(null);
  const youMarker = useRef<CircleMarker | null>(null);
  const watchId = useRef<number | null>(null);
  const position = useRef<LatLng | null>(null);
  const lastReroute = useRef(0);
  const select = useRef(onSelect);
  const startRef = useRef<(store: MapStore) => void>(() => undefined);
  const [nav, setNav] = useState<Nav>({ state: "idle" });
  const [mode, setMode] = useState<TravelMode>("car");
  const [showSteps, setShowSteps] = useState(true);

  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);

  const located = stores.filter((store): store is MapStore & { lat: number; lng: number } => store.lat !== null && store.lng !== null);
  const key = located.map((store) => `${store.id}:${store.lat},${store.lng}`).join("|");

  // ---- the map ---------------------------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    const markerMap = markers.current;
    void import("leaflet").then((L) => {
      if (cancelled || !element.current || map.current) return;
      leaflet.current = L;
      const instance = L.map(element.current, { scrollWheelZoom: false, zoomControl: true, attributionControl: true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      }).addTo(instance);
      routeLayer.current = L.layerGroup().addTo(instance);
      for (const store of located) {
        // Popup built from DOM nodes, never HTML strings, so store names cannot inject markup.
        const popup = document.createElement("div");
        popup.className = "store-map__popup";
        const title = document.createElement("b");
        title.textContent = store.name;
        const where = document.createElement("span");
        where.textContent = `${store.city} · ${store.address}`;
        const go = document.createElement("button");
        go.type = "button";
        go.textContent = directionsLabel;
        go.addEventListener("click", () => startRef.current(store));
        popup.append(title, where, go);
        const marker = L.circleMarker([store.lat, store.lng], { radius: 10, color: "#ffffff", weight: 3, fillColor: PIN, fillOpacity: 1 })
          .addTo(instance)
          .bindPopup(popup);
        marker.on("click", () => select.current(store.id));
        markers.current.set(store.id, marker);
      }
      const first = located.find((store) => store.id === selectedId) ?? located[0];
      if (first) instance.setView([first.lat, first.lng], STREET_ZOOM);
      else instance.setView([20, 0], 2);
      map.current = instance;
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      markerMap.clear();
    };
    // Rebuilt only when the set of stores changes; selection and navigation are handled separately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    const instance = map.current;
    const marker = selectedId !== null ? markers.current.get(selectedId) : undefined;
    if (!instance || !marker || nav.state === "ready") return;
    instance.flyTo(marker.getLatLng(), STREET_ZOOM, { duration: 0.8 });
    marker.openPopup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // ---- navigation ------------------------------------------------------------------------------------------
  const showYou = useCallback((here: LatLng) => {
    const L = leaflet.current;
    const instance = map.current;
    if (!L || !instance) return;
    if (!youMarker.current) {
      youMarker.current = L.circleMarker([here.lat, here.lng], { radius: 8, color: "#ffffff", weight: 3, fillColor: "#2563eb", fillOpacity: 1 })
        .addTo(instance)
        .bindTooltip("You are here");
    } else youMarker.current.setLatLng([here.lat, here.lng]);
  }, []);

  const draw = useCallback((route: Route) => {
    const L = leaflet.current;
    const instance = map.current;
    const layer = routeLayer.current;
    if (!L || !instance || !layer) return;
    layer.clearLayers();
    // A white casing under the lacquer line keeps the route readable over any street colour.
    L.polyline(route.coordinates, { color: "#ffffff", weight: 9, opacity: 0.9 }).addTo(layer);
    const line = L.polyline(route.coordinates, { color: PIN, weight: 5, opacity: 0.95 }).addTo(layer);
    routeBounds.current = line.getBounds();
    instance.closePopup();
  }, []);

  const route = useCallback(
    async (store: MapStore, travel: TravelMode, from?: LatLng) => {
      if (store.lat === null || store.lng === null) return;
      setNav({ state: from ? "routing" : "locating", store });
      try {
        const here = from ?? (await currentPosition());
        position.current = here;
        showYou(here);
        // A store on another continent has no useful driving route, and the router's answer would be enormous.
        if (metresBetween(here, { lat: store.lat, lng: store.lng }) > MAX_ROUTE_METRES) throw new Error("too-far");
        setNav({ state: "routing", store });
        const result = await fetchRoute(travel, here, { lat: store.lat, lng: store.lng });
        draw(result);
        setNav({ state: "ready", store, route: result });
      } catch (error) {
        const code = error instanceof Error ? error.message : "route-unavailable";
        setNav({ state: "error", store, message: ERRORS[code] ?? ERRORS["route-unavailable"] });
      }
    },
    [draw, showYou],
  );

  const start = useCallback(
    (store: MapStore) => {
      select.current(store.id);
      // Steps start open beside the map on wide screens, folded under it on phones so the route stays visible.
      setShowSteps(window.matchMedia("(min-width: 833px)").matches);
      void route(store, mode);
    },
    [mode, route],
  );

  useEffect(() => {
    startRef.current = start;
  }, [start]);

  // The list's Directions button.
  useEffect(() => {
    if (!navigateRequest) return;
    const store = stores.find((entry) => entry.id === navigateRequest.id);
    if (store) startRef.current(store);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigateRequest?.nonce]);

  // Live position while a route is shown: the dot follows, and straying far from the line re-routes (at most
  // every 20 s so a GPS wobble cannot spam the router).
  const activeStore = nav.state === "ready" ? nav.store : null;
  const activeRoute = nav.state === "ready" ? nav.route : null;
  useEffect(() => {
    if (!activeStore || !activeRoute || typeof navigator === "undefined" || !navigator.geolocation) return;
    watchId.current = navigator.geolocation.watchPosition(
      (event) => {
        const here = { lat: event.coords.latitude, lng: event.coords.longitude };
        position.current = here;
        showYou(here);
        const offBy = Math.min(...activeRoute.coordinates.map(([lat, lng]) => metresBetween(here, { lat, lng })));
        if (offBy > 80 && Date.now() - lastReroute.current > 20000) {
          lastReroute.current = Date.now();
          void route(activeStore, mode, here);
        }
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
    return () => {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    };
  }, [activeStore, activeRoute, mode, route, showYou]);

  const changeMode = (next: TravelMode) => {
    setMode(next);
    if (nav.state !== "idle") void route(nav.store, next, position.current ?? undefined);
  };

  // Frame the route once the panel has its final size: beside the panel on wide screens, above it on phones
  // (where the map also grows while navigating). stop() cancels a fly-to that may still be running.
  useEffect(() => {
    const instance = map.current;
    const bounds = routeBounds.current;
    if (!instance || !bounds || !activeRoute) return;
    instance.invalidateSize();
    instance.stop();
    const size = instance.getSize();
    const box = panel.current;
    const beside = box && box.offsetWidth < size.x * 0.6;
    instance.fitBounds(bounds, {
      paddingTopLeft: [40, 40],
      paddingBottomRight: box ? (beside ? [box.offsetWidth + 56, 40] : [40, box.offsetHeight + 30]) : [40, 40],
    });
  }, [activeRoute]);

  const navigating = nav.state !== "idle";
  useEffect(() => {
    map.current?.invalidateSize();
  }, [navigating]);

  const end = () => {
    routeBounds.current = null;
    routeLayer.current?.clearLayers();
    youMarker.current?.remove();
    youMarker.current = null;
    setNav({ state: "idle" });
  };

  return (
    <>
      <div ref={element} className="store-map__canvas" role="region" aria-label="Map of Kali stores" />
      {nav.state !== "idle" && (
        <aside ref={panel} className="store-nav" aria-live="polite">
          <div className="store-nav__head">
            <div>
              <p className="eyebrow">Directions</p>
              <h3>{nav.store.name}</h3>
            </div>
            <button type="button" className="store-nav__close" onClick={end} aria-label="End directions">
              ×
            </button>
          </div>
          <div className="store-nav__modes" role="radiogroup" aria-label="Travel mode">
            {MODES.map((item) => (
              <button key={item.key} type="button" role="radio" aria-checked={mode === item.key} className={mode === item.key ? "is-active" : ""} onClick={() => changeMode(item.key)}>
                {item.label}
              </button>
            ))}
          </div>
          {nav.state === "locating" && <p className="store-nav__status">Finding your location…</p>}
          {nav.state === "routing" && <p className="store-nav__status">Planning your route…</p>}
          {nav.state === "error" && <p className="store-nav__status store-nav__status--error">{nav.message}</p>}
          {nav.state === "ready" && (
            <>
              <p className="store-nav__summary">
                <b>{formatDuration(nav.route.duration)}</b> · {formatDistance(nav.route.distance)}
              </p>
              <button type="button" className="store-nav__toggle" onClick={() => setShowSteps((open) => !open)} aria-expanded={showSteps}>
                {showSteps ? "Hide steps" : `Show ${nav.route.steps.length} steps`}
              </button>
              {showSteps && (
                <ol className="store-nav__steps">
                  {nav.route.steps.map((step, index) => (
                    <li key={index}>
                      <span>{step.text}</span>
                      {step.distance > 0 && index < nav.route.steps.length - 1 && <small>{formatDistance(step.distance)}</small>}
                    </li>
                  ))}
                </ol>
              )}
            </>
          )}
        </aside>
      )}
    </>
  );
}
