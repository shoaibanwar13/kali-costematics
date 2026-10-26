/**
 * Screen-size questions asked from components, kept in step with the CSS breakpoints in globals.css.
 */
import { useSyncExternalStore } from "react";

/** The phone layout (as `@media (max-width: 760px)` in globals.css). */
export const PHONE_QUERY = "(max-width: 760px)";

function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True on a phone-sized screen. Rendered first as a phone (most shoppers), then corrected on larger screens. */
export function usePhone(): boolean {
  return useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE_QUERY).matches, () => true);
}
