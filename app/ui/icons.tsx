/**
 * Header line icons, drawn on the same 24 grid and 1.5 stroke as the inbox bell (and the app's tab icons),
 * so the header reads as one set. Decorative: the button around each one carries the spoken label.
 */
function Icon({ children, size = 20 }: { children: React.ReactNode; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export function SearchIcon() {
  return (
    <Icon>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5" />
    </Icon>
  );
}

export function AccountIcon() {
  return (
    <Icon>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20c.8-3.5 3.6-5.5 7-5.5s6.2 2 7 5.5" />
    </Icon>
  );
}

/** The bag (cart): a zipped pouch, matching the app's bag icon. */
export function BagIcon() {
  return (
    <Icon>
      <path d="M4 10h16v8.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5V10Z" />
      <path d="M4 10l2.2-4h11.6L20 10" />
      <path d="M10 13.5h4" />
    </Icon>
  );
}

export function MenuIcon({ open }: { open: boolean }) {
  return <Icon>{open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}</Icon>;
}

/** Carousel arrows. Drawn for left-to-right; right-to-left pages mirror them in CSS (`.carousel-nav`). */
export function ChevronIcon({ direction }: { direction: "previous" | "next" }) {
  return <Icon size={16}>{direction === "next" ? <path d="m9 5 7 7-7 7" /> : <path d="m15 5-7 7 7 7" />}</Icon>;
}
