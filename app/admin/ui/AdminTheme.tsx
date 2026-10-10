"use client";

import { useEffect } from "react";

/**
 * The dashboard is always light and left-to-right, whatever theme or language the shopper picked on
 * the storefront (the pre-paint script in app/layout.tsx does the same on a full load of /admin).
 */
export default function AdminTheme() {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", "light");
    root.setAttribute("data-admin", "");
    root.setAttribute("lang", "en");
    root.setAttribute("dir", "ltr");
  }, []);
  return null;
}
