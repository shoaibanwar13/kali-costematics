"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { adminFetch, onSessionChange, readToken, signIn, signInWithStoreAccount, signOut, useAction, type AdminUser } from "../lib/adminApi";
import { Button, FormError, Loading, TextInput, ToastProvider } from "./kit";
import ActivityPage from "../pages/activity";
import ContentPage from "../pages/content";
import CustomersPage from "../pages/customers";
import DiscountsPage from "../pages/discounts";
import GiftCardsPage from "../pages/gift-cards";
import MembershipsPage from "../pages/memberships";
import InboxPage from "../pages/inbox";
import MediaPage from "../pages/media";
import NotificationsPage from "../pages/notifications";
import OrdersPage from "../pages/orders";
import OverviewPage from "../pages/overview";
import ProductsPage from "../pages/products";
import ReturnsPage from "../pages/returns";
import ReviewsPage from "../pages/reviews";
import SettingsPage from "../pages/settings";
import SubscribersPage from "../pages/subscribers";
import WhatsAppPage from "../pages/whatsapp";
import AuthenticityPage from "../pages/authenticity";
import BranchesPage from "../pages/branches";
import StaffPage from "../pages/staff";
import PosPage from "../pages/pos";
import SalesPage from "../pages/sales";

/** Every admin page receives the path segments after /admin (e.g. ["orders", "KALI-7K3M"]). */
export type AdminPageProps = { segments: string[]; access: AdminUser };

type Queues = { to_fulfil: number; pending_reviews: number; open_returns: number; new_messages: number };

const PAGES: Partial<Record<string, (props: AdminPageProps) => ReactNode>> = {
  "": OverviewPage,
  orders: OrdersPage,
  products: ProductsPage,
  branches: BranchesPage,
  staff: StaffPage,
  pos: PosPage,
  sales: SalesPage,
  customers: CustomersPage,
  reviews: ReviewsPage,
  returns: ReturnsPage,
  discounts: DiscountsPage,
  "gift-cards": GiftCardsPage,
  memberships: MembershipsPage,
  notifications: NotificationsPage,
  content: ContentPage,
  media: MediaPage,
  inbox: InboxPage,
  whatsapp: WhatsAppPage,
  authenticity: AuthenticityPage,
  subscribers: SubscribersPage,
  settings: SettingsPage,
  activity: ActivityPage,
};

const NAV: { group: string; items: { key: string; label: string; queue?: keyof Queues }[] }[] = [
  { group: "Store", items: [{ key: "", label: "Overview" }, { key: "pos", label: "Point of sale" }, { key: "sales", label: "Sales" }, { key: "orders", label: "Orders", queue: "to_fulfil" }, { key: "products", label: "Products" }, { key: "branches", label: "Branches & inventory" }, { key: "authenticity", label: "Authenticity codes" }, { key: "customers", label: "Customers" }, { key: "staff", label: "Staff & permissions" }] },
  { group: "Care", items: [{ key: "reviews", label: "Reviews", queue: "pending_reviews" }, { key: "returns", label: "Returns", queue: "open_returns" }, { key: "inbox", label: "Inbox", queue: "new_messages" }, { key: "whatsapp", label: "WhatsApp" }] },
  { group: "Marketing", items: [{ key: "discounts", label: "Discounts" }, { key: "gift-cards", label: "Gift cards" }, { key: "memberships", label: "VIP members" }, { key: "notifications", label: "Notifications" }, { key: "subscribers", label: "Subscribers" }] },
  { group: "Storefront", items: [{ key: "content", label: "Content" }, { key: "media", label: "Media" }, { key: "settings", label: "Settings" }, { key: "activity", label: "Activity" }] },
];

const NAV_PERMISSIONS: Record<string, string[]> = {
  "": ["dashboard.read"], pos: ["pos.sell"], sales: ["pos.read"], orders: ["orders.read"], products: ["catalog.read"],
  branches: ["branches.read", "inventory.read"], authenticity: ["authenticity.read"],
  customers: ["customers.read"], reviews: ["reviews.read"], returns: ["returns.read"],
  inbox: ["support.read"], whatsapp: ["support.read"], discounts: ["promotions.read"],
  "gift-cards": ["promotions.manage"], memberships: ["memberships.read"],
  notifications: ["notifications.read"], subscribers: ["promotions.read"],
  content: ["content.read"], media: ["media.read"], settings: ["settings.read"],
  activity: ["audit.read"],
};

function canOpen(user: AdminUser, section: string) {
  return user.is_admin || (section !== "staff" && (NAV_PERMISSIONS[section] ?? []).every((permission) => user.permissions.includes(permission)));
}

function AdminMark() {
  // eslint-disable-next-line @next/next/no-img-element -- a small static mark
  return <img src="/logo-mark-ui.png" alt="" width={30} height={34} className="adm-mark" />;
}

function useToken() {
  return useSyncExternalStore(
    (listener) => {
      const off = onSessionChange(listener);
      return () => {
        off();
      };
    },
    () => readToken(),
    () => null,
  );
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  const storeSession = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    run(() => signIn(email.trim(), password));
  };
  return (
    <main className="adm-signin">
      <form onSubmit={submit} className="adm-signin-card" aria-labelledby="adm-signin-title">
        <p className="adm-wordmark">
          <AdminMark />
          KALI <span>ADMIN</span>
        </p>
        <h1 id="adm-signin-title">Sign in to manage the store</h1>
        <TextInput label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextInput label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <FormError message={error} />
        <Button type="submit" variant="primary" busy={busy} className="adm-btn--block">
          Sign in
        </Button>
        <p className="adm-muted">Use Google? <Link href="/account/login?next=/admin">Sign in to the store</Link>, then continue here with that account.</p>
        <FormError message={storeSession.error} />
        <Button type="button" className="adm-btn--block" busy={storeSession.busy} onClick={() => storeSession.run(signInWithStoreAccount)}>
          Continue with store account
        </Button>
        <Link href="/" className="adm-signin-back">
          ← Back to the store
        </Link>
      </form>
    </main>
  );
}

function Shell({ user, segments, children }: { user: AdminUser; segments: string[]; children: ReactNode }) {
  const [queues, setQueues] = useState<Queues | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const section = segments[0] ?? "";
  useEffect(() => {
    let alive = true;
    const load = () =>
      adminFetch<{ queues: Queues }>("/admin/dashboard", { query: { days: 1 } })
        .then((body) => alive && setQueues(body.queues))
        .catch(() => undefined);
    load();
    const timer = setInterval(load, 60000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [section]);
  const [closedFor, setClosedFor] = useState(section);
  if (closedFor !== section) {
    setClosedFor(section);
    setNavOpen(false);
  }
  return (
    <div className={`adm-shell ${navOpen ? "is-nav-open" : ""}`}>
      <aside className="adm-sidebar" aria-label="Admin navigation">
        <div className="adm-sidebar-top">
          <Link href="/admin" className="adm-wordmark">
            <AdminMark />
            KALI <span>ADMIN</span>
          </Link>
          <button type="button" className="adm-icon-btn adm-nav-close" onClick={() => setNavOpen(false)} aria-label="Close menu">
            ×
          </button>
        </div>
        <nav>
          {NAV.map((group) => (
            <div key={group.group} className="adm-nav-group">
              <p>{group.group}</p>
              {group.items.filter((item) => canOpen(user, item.key)).map((item) => {
                const count = item.queue && queues ? queues[item.queue] : 0;
                return (
                  <Link key={item.key} href={item.key ? `/admin/${item.key}` : "/admin"} aria-current={section === item.key ? "page" : undefined}>
                    <span>{item.label}</span>
                    {count ? (
                      <span className="adm-nav-count" aria-label={`${count} waiting`}>
                        {count}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="adm-sidebar-foot">
          <span title={user.email}>{user.name}</span>
          <div>
            <Link href="/" target="_blank" rel="noreferrer">
              View store ↗
            </Link>
            <button type="button" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
      </aside>
      <div className="adm-main">
        <div className="adm-topbar">
          <button type="button" className="adm-icon-btn" onClick={() => setNavOpen(true)} aria-label="Open menu" aria-expanded={navOpen}>
            ☰
          </button>
          <Link href="/admin" className="adm-wordmark">
            <AdminMark />
            KALI <span>ADMIN</span>
          </Link>
        </div>
        <main id="adm-content" className="adm-content">
          {children}
        </main>
      </div>
      {navOpen && <button type="button" className="adm-scrim" aria-label="Close menu" onClick={() => setNavOpen(false)} />}
    </div>
  );
}

export default function AdminApp({ segments }: { segments: string[] }) {
  const token = useToken();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [checkedFor, setCheckedFor] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!token || checkedFor === token) return;
    let alive = true;
    adminFetch<AdminUser>("/admin/access")
      .then((me) => {
        if (!alive) return;
        setUser(me);
        setCheckedFor(token);
      })
      .catch((error: Error) => {
        if (alive) {
          setFailure(error.message);
          setCheckedFor(token);
        }
      });
    return () => {
      alive = false;
    };
  }, [token, checkedFor]);

  useEffect(() => {
    if (!token || !user || checkedFor !== token || segments[0] || canOpen(user, "")) return;
    const first = NAV.flatMap((group) => group.items).find((item) => item.key && canOpen(user, item.key));
    if (first) window.location.replace(`/admin/${first.key}`);
  }, [token, user, checkedFor, segments]);

  if (!token) return <SignIn key="signin" />;
  if (!user || checkedFor !== token) {
    return failure && checkedFor === token ? (
      <main className="adm-signin">
        <div className="adm-signin-card">
          <FormError message={failure} />
          <Button onClick={signOut}>Sign in again</Button>
        </div>
      </main>
    ) : (
      <main className="adm-signin">
        <Loading label="Opening the dashboard" />
      </main>
    );
  }
  const Page = PAGES[segments[0] ?? ""];
  const firstAllowed = NAV.flatMap((group) => group.items).find((item) => canOpen(user, item.key));
  return (
    <ToastProvider>
      <Shell user={user} segments={segments}>
        {Page && canOpen(user, segments[0] ?? "") ? (
          <Page segments={segments} access={user} />
        ) : (
          <div className="adm-empty">
            <h3>{Page ? "Access not granted" : "Page not found"}</h3>
            <p>
              {Page ? <>Choose a section available in the menu.{firstAllowed && <> <Link href={firstAllowed.key ? `/admin/${firstAllowed.key}` : "/admin"}>Open {firstAllowed.label}</Link>.</>}</> : "Choose a section available in the menu."}
            </p>
          </div>
        )}
      </Shell>
    </ToastProvider>
  );
}
