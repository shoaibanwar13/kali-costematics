/**
 * In-page directions on open data: OSRM routing on OpenStreetMap, served by FOSSGIS at routing.openstreetmap.de
 * (the service behind openstreetmap.org's own directions). No API key, car / foot / bike profiles, CORS open.
 * For heavy production traffic, self-host OSRM and change ROUTER; the response format is the same.
 */
export type TravelMode = "car" | "foot" | "bike";
export type LatLng = { lat: number; lng: number };
export type RouteStep = { text: string; distance: number };
export type Route = { coordinates: [number, number][]; distance: number; duration: number; steps: RouteStep[] };

const ROUTER = "https://routing.openstreetmap.de";

type OsrmStep = {
  distance: number;
  name: string;
  ref?: string;
  maneuver: { type: string; modifier?: string; exit?: number };
};

const turn = (modifier?: string) =>
  ({
    left: "Turn left",
    right: "Turn right",
    "slight left": "Bear left",
    "slight right": "Bear right",
    "sharp left": "Turn sharp left",
    "sharp right": "Turn sharp right",
    straight: "Continue straight",
    uturn: "Make a U-turn",
  })[modifier ?? ""] ?? "Continue";

/** A plain-language instruction for one OSRM step. */
export function instruction(step: OsrmStep, isLast: boolean): string {
  const road = step.name || step.ref || "";
  const onto = road ? ` onto ${road}` : "";
  const { type, modifier, exit } = step.maneuver;
  if (isLast || type === "arrive") return "Arrive at the store";
  switch (type) {
    case "depart":
      return road ? `Head out on ${road}` : "Start";
    case "roundabout":
    case "rotary":
      return `At the roundabout, take exit ${exit ?? 1}${onto}`;
    case "merge":
      return `Merge${onto}`;
    case "on ramp":
      return `Take the ramp${onto}`;
    case "off ramp":
      return `Take the exit${onto}`;
    case "fork":
      return `Keep ${modifier?.includes("left") ? "left" : "right"} at the fork${onto}`;
    case "end of road":
      return `${turn(modifier)} at the end of the road${onto}`;
    case "continue":
    case "new name":
      return road ? `Continue on ${road}` : "Continue";
    default:
      return `${turn(modifier)}${onto}`;
  }
}

export async function fetchRoute(mode: TravelMode, from: LatLng, to: LatLng, signal?: AbortSignal): Promise<Route> {
  const url = `${ROUTER}/routed-${mode}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("route-unavailable");
  const data = (await response.json()) as { code: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { steps: OsrmStep[] }[] }[] };
  const best = data.code === "Ok" ? data.routes?.[0] : undefined;
  if (!best) throw new Error("no-route");
  const steps = best.legs.flatMap((leg) => leg.steps);
  return {
    coordinates: best.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    distance: best.distance,
    duration: best.duration,
    steps: steps.map((step, index) => ({ text: instruction(step, index === steps.length - 1), distance: step.distance })).filter((step, index, all) => index === 0 || step.text !== all[index - 1].text || step.distance > 30),
  };
}

export function formatDistance(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(metres >= 10000 ? 0 : 1)} km` : `${Math.max(10, Math.round(metres / 10) * 10)} m`;
}

export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${minutes % 60} min`;
}

/** The browser's position, as a promise. Rejects with a readable reason. */
export function currentPosition(): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return reject(new Error("unsupported"));
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      (error) => reject(new Error(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable")),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  });
}
