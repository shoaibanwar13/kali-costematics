/**
 * Typed client for the Kali FastAPI backend (`backend/app/api.py` and `backend/app/content.py`).
 *
 * The base URL comes from NEXT_PUBLIC_API_URL so the same build can point at a local API, a staging
 * API or production. It must include the `/api/v1` prefix.
 */

const PUBLIC_API = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1").replace(/\/+$/, "");
// Browser traffic can use a relative same-origin URL while server rendering talks directly to the
// private backend service. API_URL is server-only and is never exposed in the browser bundle.
const CONFIGURED_API = (typeof window === "undefined" ? process.env.API_URL ?? PUBLIC_API : PUBLIC_API).replace(/\/+$/, "");

const LOOPBACK = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/i;
const isLoopbackUrl = (url: string) => {
  try {
    return LOOPBACK.test(new URL(url).hostname);
  } catch {
    return false;
  }
};

/**
 * A loopback API address only works on the machine running it. When the site itself is opened from another
 * host (the public tunnel, or the Kali app's WebView on a phone), the browser uses the site's own origin
 * instead, where next.config.ts forwards /api/v1 and /media to the API. Server-side rendering always uses the
 * configured address.
 */
function browserApiBase(): string {
  if (typeof window === "undefined") return CONFIGURED_API;
  if (!isLoopbackUrl(CONFIGURED_API) || LOOPBACK.test(window.location.hostname)) return CONFIGURED_API;
  return `${window.location.origin}${new URL(CONFIGURED_API).pathname}`;
}

export const API_BASE = browserApiBase();

/** The widths the backend's resizer makes (backend/app/images.py). */
const RESIZE_WIDTHS = [320, 480, 640, 828, 1080, 1280, 1600, 1920];

/**
 * Resolve database media paths against the API host, not the Next.js frontend host. Photos (png, jpg, webp)
 * under /media come back as a resized WebP copy at most `width` pixels wide (GET /api/v1/img/{width}/...), so
 * no page downloads a camera-sized original: a 3.4 MB hero PNG becomes about 200 KB. `null` keeps the original.
 */
export function mediaUrl(value: string | null | undefined, width: number | null = 1600): string {
  // A relative "/media/..." path (product images arrive like this) becomes a relative resized path: the browser
  // resolves it against the page's own origin, and the server renders exactly the same string.
  if (width && value?.startsWith("/media/")) return resizedPath(value, width) ?? resolveMedia(value);
  const url = resolveMedia(value);
  return width ? resizedMedia(url, width) : url;
}

/** "/api/v1/img/{size}/{path}" for a raster picture under /media without a query string, else null. */
function resizedPath(pathname: string, width: number, search = ""): string | null {
  if (search || !pathname.startsWith("/media/") || !/\.(png|jpe?g|webp)$/i.test(pathname)) return null;
  // The API base is relative in the browser ("/api/v1") and internal on the server ("http://backend:8000/api/v1"),
  // so only its path is used: the result must be identical in both, or hydration keeps the server's src.
  const apiPath = new URL(API_BASE, "http://placeholder").pathname.replace(/\/$/, "");
  const size = RESIZE_WIDTHS.find((option) => option >= width) ?? RESIZE_WIDTHS[RESIZE_WIDTHS.length - 1];
  return `${apiPath}/img/${size}/${pathname.slice("/media/".length)}`;
}

function resizedMedia(url: string, width: number): string {
  try {
    // The host that serves /media also serves the API (one origin behind the gateway).
    const parsed = new URL(url);
    const path = resizedPath(parsed.pathname, width, parsed.search);
    return path ? `${parsed.origin}${path}` : url;
  } catch {
    return url;
  }
}

function resolveMedia(value: string | null | undefined): string {
  if (!value || value.startsWith("data:")) return value ?? "";
  if (/^https?:\/\//i.test(value)) {
    // The API builds absolute media links from the host it was called on; a loopback one is unreachable
    // from a phone, so it is re-homed onto the same API base the page is using.
    if (!isLoopbackUrl(value) || API_BASE === CONFIGURED_API) return value;
    const parsed = new URL(value);
    return `${new URL(API_BASE).origin}${parsed.pathname}${parsed.search}`;
  }
  try {
    return new URL(value, `${new URL(API_BASE).origin}/`).toString();
  } catch {
    return value;
  }
}

// ---------------------------------------------------------------------------------------------
// Types mirrored from backend/app/schemas.py
// ---------------------------------------------------------------------------------------------

/** One purchasable unit: a shade, or the single default unit of a shadeless product. */
export type Variant = {
  id: number;
  sku: string;
  name: string;
  shade_hex: string | null;
  stock: number;
  price: number;
  image_url: string | null;
  available: boolean;
};

/** How a bag or piece of jewellery is worn (drives the AI try-on); beauty products have none. */
export type WearType = "bag" | "necklace" | "earrings" | "ring" | "bracelet" | "anklet" | "headpiece" | "jewellery_set";
/** One row of a product's details table, e.g. Material / Dimensions / Closure / Care. */
export type ProductSpec = { label: string; value: string };

/** The brand on a product: Kali's own label (`is_own`) or a brand Kali stocks. `logo_url` may be a relative /media path. */
export type BrandRef = { id: number; slug: string; name: string; is_own: boolean; logo_url: string | null };

/** A product in brief, for links between products: a mini and its full size, what is inside a discovery set. */
export type ProductRef = { id: number; slug: string; name: string; product_type: string; price: number; image_url: string | null; credit: number; active: boolean };

export type Product = {
  id: number;
  slug: string;
  name: string;
  description: string;
  product_type: string;
  price: number;
  old_price: number | null;
  badge: string | null;
  tone: string;
  shape: string;
  category: string;
  brand?: BrandRef | null;
  shades: string[];
  shade_names?: string[];
  ingredients: string[];
  stock: number;
  is_new: boolean;
  is_bestseller: boolean;
  image_url: string | null;
  blurhash: string | null;
  /** Up to four gallery images in order; cards show the second on hover. */
  gallery?: string[];
  rating: number;
  review_count: number;
  /** matte | satin | natural | dewy | sheer | shimmer | gloss */
  finish?: string | null;
  skin_types?: string[];
  tags?: string[];
  /** Active variants in display order; `shades`, `shade_names` and `stock` are derived from these. */
  variants?: Variant[];
  /** Days until a My Ritual replenish reminder (null: no reminders for this product). */
  replenish_days?: number | null;
  /** Set for bags and jewellery; null for beauty products. */
  wear_type?: WearType | null;
  /** The details table (bags and jewellery mostly). */
  specs?: ProductSpec[];
  /** Months it stays good once opened, when the store has recorded it. */
  pao_months?: number | null;
  /**
   * Minis and discovery sets (backend/app/minis.py). `credit`: what buying this earns toward the full size.
   * `mini_of`: the full size this is a mini of. `mini`: this product's own mini. `set_items`: what a set contains.
   */
  credit?: number;
  mini_of?: ProductRef | null;
  mini?: ProductRef | null;
  set_items?: ProductRef[];
};

export type ProductImage = { id: number; url: string; alt: string | null; blurhash: string | null; sort: number };

export type ProductDetail = Product & {
  subtitle: string | null;
  what_it_does: string | null;
  how_to_use: string | null;
  shade_names: string[];
  images: ProductImage[];
  /** Present when the request carried `?avoid=`: the avoided groups this product contains. */
  avoid_conflicts?: AvoidConflict[];
};

// --- Phase 3: Shade Passport, avoid list, advisor ------------------------------------------------

export type Depth = "fair" | "light" | "medium" | "tan" | "deep" | "rich";
export type Undertone = "cool" | "neutral" | "warm" | "olive";
export type SkinType = "dry" | "oily" | "combination" | "normal" | "sensitive";
export type Concern = "redness" | "dullness" | "texture" | "dark_spots" | "fine_lines" | "breakouts" | "dehydration";
export type PassportFinish = "matte" | "satin" | "natural" | "dewy";
export type PassportSource = "selfie" | "quiz" | "manual";

/** A stored Shade Passport. The colour fields are null when only preferences have been saved. */
export type Passport = {
  skin_hex: string | null;
  lab: number[] | null;
  depth: Depth | null;
  undertone: Undertone | null;
  skin_type: SkinType | null;
  concerns: Concern[];
  avoid: string[];
  finish: PassportFinish | null;
  source: PassportSource;
  confidence: number | null;
  updated_at: string | null;
};

/** Body of PUT /account/beauty-profile (and the advisor's guest `profile`). */
export type BeautyProfileIn = {
  skin_hex?: string | null;
  depth?: Depth | null;
  undertone?: Undertone | null;
  skin_type?: SkinType | null;
  concerns?: Concern[];
  avoid?: string[];
  finish?: PassportFinish | null;
  source?: PassportSource;
  confidence?: number | null;
};
export type BeautyMatchIn = { skin_hex?: string | null; depth?: Depth | null; undertone?: Undertone | null };

export type MatchQuality = "exact" | "close" | "nearest" | "outside range" | "suits";
export type Match = {
  product_id: number;
  slug: string;
  name: string;
  category: string;
  kind: "complexion" | "contour" | "colour";
  variant_id: number;
  shade_hex: string;
  shade_name: string;
  available: boolean;
  delta_e: number | null;
  quality: MatchQuality;
  reason: string;
  alternate: { variant_id: number; shade_name: string; shade_hex: string } | null;
};
/** `profile` holds the derived colour (skin_hex, lab, depth, undertone) plus any stored preferences. */
export type BeautyResult = { profile: Partial<Passport> | null; matches: Match[] };

export type AvoidGroup = { key: string; label: string };
export type AvoidConflict = { key: string; label: string; ingredients: string[] };

export type AdvisorTurn = { role: "user" | "assistant"; content: string; products?: string[] };
export type AdvisorCard = { slug: string; reason: string; shade_hex: string | null; shade_name: string | null; product: Product };
export type AdvisorReply = { reply: string; products: AdvisorCard[]; refused: boolean };
export type AdvisorIn = { messages: AdvisorTurn[]; profile?: BeautyProfileIn | null; context_slug?: string | null };

export type Facet = { value: string; count: number };
/** Brand facet values are slugs; `label` is the brand name and `own` marks Kali's own label. */
export type BrandFacet = Facet & { label: string; own: boolean };
export type Facets = {
  category: Facet[];
  brand?: BrandFacet[];
  finish: Facet[];
  skin_type: Facet[];
  tag: Facet[];
  price: { min: number | null; max: number | null };
};
export type ProductPage = {
  items: Product[];
  page: number;
  pages: number;
  total: number;
  sort?: string;
  query?: string | null;
  corrected_query?: string | null;
  facets?: Facets;
};
/** Query parameters for GET /products. Multi-selects are comma-separated. */
export type CatalogParams = {
  category?: string;
  /** Comma-separated brand slugs. */
  brand?: string;
  /** true: only Kali's own label; false: only brands Kali stocks. */
  own?: boolean;
  collection?: string;
  q?: string;
  sort?: string;
  page?: number;
  limit?: number;
  finish?: string;
  skin_type?: string;
  tag?: string;
  min_price?: string | number;
  max_price?: string | number;
  in_stock?: boolean;
  min_rating?: string | number;
  slugs?: string;
  /** Comma-separated avoid-group keys; conflicting products are excluded. */
  avoid?: string;
};

export type Suggestion = Pick<Product, "slug" | "name" | "price" | "image_url" | "category" | "product_type" | "tone" | "shape">;
export type SuggestResponse = {
  query: string;
  products: Suggestion[];
  queries: string[];
  categories: { name: string; route: string }[];
  brands?: { name: string; slug: string; route: string; is_own: boolean }[];
  corrected_query: string | null;
};
/** The search panel before anything is typed: the most searched terms (lowercase) and trending products. */
export type Trending = { queries: string[]; products: Product[] };
export type Recommendations = { items: Product[]; strategy: string[] };

export type Review = {
  id: number;
  author_name: string;
  rating: number;
  title: string;
  body: string;
  shade_hex: string | null;
  shade_name: string | null;
  skin_tone: string | null;
  skin_type: string | null;
  verified_purchase: boolean;
  helpful_count: number;
  reply: string | null;
  created_at: string;
  photos: string[];
};
export type ReviewSummary = {
  average: number;
  count: number;
  distribution: Record<string, number>;
  with_photos: number;
  skin_tones: Record<string, number>;
};
export type ReviewPage = {
  items: Review[];
  page: number;
  pages: number;
  total: number;
  summary: ReviewSummary;
  can_review: boolean;
  review_block_reason: string | null;
};
export type ReviewParams = { page?: number; limit?: number; sort?: string; rating?: number; skin_tone?: string; with_photos?: boolean };
export type ReviewIn = {
  rating: number;
  title: string;
  body: string;
  shade_hex?: string | null;
  skin_tone?: string | null;
  skin_type?: string | null;
  photo_urls?: string[];
};

export type User = { id: number; name: string; email: string; created_at: string; is_admin: boolean };
export type TokenOut = { access_token: string; token_type: string; user: User; welcome_code?: string | null; is_new?: boolean };

export type CartLine = {
  id: number;
  product: Product;
  shade: string;
  quantity: number;
  line_total: number;
  variant_id?: number | null;
  sku?: string | null;
  /** "product", or a purchase that is not merchandise: "gift_card" / "membership". */
  kind?: "product" | "gift_card" | "membership";
  unit_price?: number;
  gift_card?: GiftCardLine | null;
};
export type Cart = {
  key: string;
  items: CartLine[];
  subtotal: number;
  shipping: number;
  estimated_tax: number;
  total: number;
  free_shipping_remaining: number;
  discount?: number;
  discount_code?: string | null;
  free_shipping?: boolean;
  gift_card?: number;
  /** Masked, e.g. "•••• ABCD". */
  gift_card_code?: string | null;
  /** What is actually charged: total minus any gift card. */
  amount_due?: number;
  /** Loyalty points applied to this bag and the money they take off. */
  points_redeemed?: number;
  points_discount?: number;
  notices?: string[];
  /** VIP perks apply to this bag (a member, or the bag buys the membership) and the discount they gave. */
  member?: boolean;
  member_discount?: number;
  /** Gift cards and memberships in the subtotal (no codes, tax or points apply to them). */
  extras?: number;
  /** Something needs delivering; false for a bag of only e-gift cards and a membership (no cash on delivery). */
  requires_shipping?: boolean;
};

/** A gift card line's details (CartLine.gift_card). */
export type GiftCardLine = {
  format: "digital" | "physical";
  amount: number;
  recipient_name: string | null;
  recipient_email: string | null;
  sender_name: string | null;
  message: string | null;
};
export type GiftCardLineIn = {
  format: "digital" | "physical";
  amount: number;
  quantity: number;
  recipient_name: string;
  recipient_email?: string | null;
  sender_name: string;
  message?: string | null;
};
export type GiftCardOptions = {
  enabled: boolean;
  digital: boolean;
  physical: boolean;
  physical_in_stock: boolean;
  amounts: number[];
  custom: boolean;
  min: number;
  max: number;
  physical_ships_free: boolean;
  expires_months: number | null;
  image_url: string | null;
  headline: string | null;
  description: string | null;
};
export type MembershipPlan = {
  enabled: boolean;
  name: string;
  price: number;
  period_days: number;
  tagline: string | null;
  perks: string[];
  discount_percent: number;
  free_shipping: boolean;
  points_multiplier: number;
};
export type MembershipPeriod = { id: number; status: string; starts_at: string; ends_at: string; source: string; price: number; active: boolean };
export type MyMembership = { plan: MembershipPlan; active: boolean; ends_at: string | null; since: string | null; history: MembershipPeriod[] };
/** A way to earn Kali Circle points. "social" ones are claimed by the shopper after following (honour system). */
export type EarnAction = { key: string; points: number; label: string; icon: string; kind: "auto" | "social"; url?: string | null; threshold?: number };
export type LoyaltyProgram = {
  enabled: boolean;
  program_name: string;
  points_per_dollar: number;
  redeem_step: number;
  redeem_value: number;
  tiers: LoyaltyTier[];
  referral_reward_points: number;
  referee_discount_percent: number;
  earn_actions: EarnAction[];
};

export type Address = {
  first_name: string;
  last_name: string;
  address: string;
  apartment?: string | null;
  city: string;
  region: string;
  postal_code: string;
  country: string;
};

export type SavedAddress = Address & { id: number; label?: string | null; phone?: string | null; is_default: boolean };
export type SavedAddressIn = Address & { label?: string | null; phone?: string | null; is_default?: boolean };

export type OrderItem = {
  id?: number;
  product_id: number;
  variant_id?: number | null;
  sku?: string | null;
  product_name: string;
  shade: string;
  quantity: number;
  unit_price: number;
  /** "product", "gift_card" or "membership". */
  kind?: string;
};
export type Order = {
  number: string;
  email: string;
  /** The phone number given at checkout (for the courier), and whether order updates go to it on WhatsApp. */
  phone?: string | null;
  whatsapp_opt_in?: boolean;
  status: string;
  shipping_address: Address;
  payment_method: string;
  payment_status: string;
  payment_intent_id: string | null;
  tracking_code: string | null;
  tracking_url: string | null;
  label_url: string | null;
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
  discount?: number;
  discount_code?: string | null;
  gift_card_amount?: number;
  amount_due?: number;
  points_redeemed?: number;
  points_discount?: number;
  member_discount?: number;
  created_at: string;
  items: OrderItem[];
};

export type ReturnReason = "wrong_shade" | "damaged" | "not_as_described" | "reaction" | "changed_mind" | "other";
export type ReturnEligibility = {
  order_number: string;
  eligible: boolean;
  reason: string | null;
  deadline: string | null;
  window_days: number;
  items: { order_item_id: number; product_name: string; shade: string; purchased: number; returnable: number; unit_price: number }[];
};
export type ReturnOut = {
  number: string;
  order_number: string;
  email: string;
  status: "requested" | "approved" | "rejected" | "received" | "refunded" | "cancelled";
  notes: string | null;
  resolution_note: string | null;
  refund: number | null;
  created_at: string;
  items: { order_item_id: number; product_name: string; shade: string; quantity: number; reason: ReturnReason }[];
};
export type GiftCardBalance = { code: string; balance: number; expires_at: string | null; usable: boolean };

export type PaymentIntent = { payment_intent_id: string; client_secret: string; amount: number; currency: string };

export type ShadeResult = { shade: string; undertone: string; finish: string; product_slug: string; message: string };

type Publishable = {
  id: number;
  slug: string;
  sort: number;
  active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  bg_hex: string;
  text_hex: string;
  accent_hex: string;
};
type Art = Publishable & { image_url: string | null; blurhash: string | null; tone: string | null; shape: string | null };

export type Banner = Art & {
  placement: string;
  eyebrow: string | null;
  headline: string;
  subhead: string | null;
  campaign_label: string | null;
  campaign_title: string | null;
  campaign_note: string | null;
  cta_label: string | null;
  cta_route: string | null;
  cta_label_2: string | null;
  cta_route_2: string | null;
  duration_ms: number;
};
export type Offer = Art & {
  badge: string | null;
  title: string;
  description: string | null;
  discount_type: string;
  discount_value: number;
  code: string | null;
  terms: string | null;
  target_route: string | null;
};
export type Announcement = Publishable & { placement: string; text: string; route: string | null };
export type Category = Art & { name: string; tagline: string | null; cta_label: string | null; route: string | null };
/** A brand the store sells. `image_url` is the brand page hero, `logo_url` its mark; the palette colours its tile and page. */
export type Brand = Art & {
  name: string;
  tagline: string | null;
  story: string | null;
  logo_url: string | null;
  origin: string | null;
  website: string | null;
  is_own: boolean;
  product_count: number;
};
export type JournalCard = Art & {
  tag: string | null;
  title: string;
  excerpt: string | null;
  author: string | null;
  read_minutes: number;
  published_at: string | null;
  is_feature: boolean;
};
export type JournalArticle = JournalCard & { body: string | null };
export type JournalPage = { items: JournalCard[]; page: number; pages: number; total: number };
export type Store = Art & {
  city: string;
  name: string;
  address: string;
  hours: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  directions_url: string | null;
};
export type Faq = { id: number; slug: string; sort: number; active: boolean; question: string; answer: string; topic: string };
export type PageSection = { title: string; body: string; eyebrow?: string | null; value?: string | null };
export type ContentPageCard = { id: number; slug: string; title: string; eyebrow: string | null; sort: number };
export type ContentPage = Art & { eyebrow: string | null; title: string; intro: string | null; body: string | null; sections: PageSection[] };

export type Rail = { key: string; eyebrow: string; title: string; route: string; products: Product[] };
export type Home = {
  banners: Banner[];
  announcements: Announcement[];
  ticker: Announcement[];
  offers: Offer[];
  categories: Category[];
  /** Live brands with products, own label first. */
  brands?: Brand[];
  rails: Rail[];
  journal: JournalCard[];
  content_version: number;
};

export type NavLink = { label: string; route: string };

/**
 * Optional merchant override for the header mega menus (`nav.mega` in the app config). Without it the menus are
 * built from the catalog: one Shop column per category, sub-links that are searches known to return products,
 * and the CMS images. Each part below replaces only its own default, so a merchant can override just the promo.
 * Image paths may be /media paths. Labels are shown as written (known English labels are translated).
 *
 *   "mega": {
 *     "shop": {                                   // the panel on the nav item whose route is /shop
 *       "columns": [{ "title": "Lips", "route": "/collections/lips", "image_url": "/media/categories/lips.webp",
 *                     "links": [{ "label": "Lipstick", "route": "/search?q=lipstick&category=Lips" }] }],
 *       "featured": [{ "label": "New arrivals", "route": "/collections/new" }],
 *       "promo": { "title": "Make your own rules.", "route": "/collections/new", "image_url": "/media/…",
 *                  "eyebrow": "NEW", "cta_label": "Shop the collection" }     // null hides the promo
 *     },
 *     "discover": {                               // the Discover panel
 *       "tiles": [{ "label": "Our story", "route": "/our-story", "image_url": "/media/…" }],
 *       "promos": [{ "title": "Virtual try-on", "route": "/try-on", "image_url": "/media/…" }]
 *     }
 *   }
 */
export type MegaLink = NavLink & { image_url?: string | null };
export type MegaPromo = { title: string; route: string; image_url?: string | null; eyebrow?: string | null; cta_label?: string | null };
export type MegaColumn = { title: string; route?: string | null; image_url?: string | null; links: NavLink[] };
export type MegaConfig = {
  shop?: { columns?: MegaColumn[]; featured?: NavLink[]; promo?: MegaPromo | null };
  discover?: { tiles?: MegaLink[]; promos?: MegaPromo[] };
};
export type ShippingMethod ={ key: string; label: string; detail: string; available: boolean; unavailable_note?: string };
export type ShadeQuestion = { key: string; question: string; options: { value: string; label: string }[] };
// --- Phase 4: Kali Circle loyalty, My Ritual, languages and currencies -----------------------------

export type LoyaltyTier = { key: string; name: string; min_spend: number; multiplier: number; perks: string[] };
export type LoyaltyConfig = {
  enabled: boolean;
  program_name: string;
  points_per_dollar: number;
  redeem_step: number;
  redeem_value: number;
  max_redeem_ratio: number;
  referral_reward_points: number;
  referee_discount_percent: number;
  tiers: LoyaltyTier[];
};
export type PointsEntry = {
  id: number;
  delta: number;
  status: "available" | "pending" | "reversed" | "reversed_after_use" | string;
  reason: "order" | "redeemed" | "restored" | "referral" | "adjustment" | "reversed" | string;
  note: string | null;
  created_at: string;
};
export type Loyalty = {
  program_name: string;
  enabled: boolean;
  points: number;
  pending_points: number;
  points_value: number;
  redeem_step: number;
  redeem_value: number;
  tier: LoyaltyTier;
  next_tier: LoyaltyTier | null;
  yearly_spend: number;
  spend_to_next_tier: number | null;
  tiers: LoyaltyTier[];
  referral_code: string;
  referral_reward_points: number;
  referee_discount_percent: number;
  referrals: { total: number; rewarded: number };
  history: PointsEntry[];
  /** Ways to earn, and the ones this shopper has already been given (e.g. "signup", "instagram"). */
  earn_actions?: EarnAction[];
  earned_actions?: string[];
};
export type ReferralOffer = { code: string; referrer_first_name: string; discount_percent: number };
export type Ritual = {
  id: number;
  status: "scheduled" | "sent";
  due_at: string;
  sent_at: string | null;
  variant_id: number | null;
  shade_hex: string | null;
  shade_name: string | null;
  product: Product;
};
export type RitualAction = { action: "snooze"; days?: number } | { action: "dismissed" } | { action: "reordered" };

// --- AI try-on for bags and jewellery (backend/app/ai_tryon.py) -------------------------------------

/** GET /tryon/ai: whether it is on, who may use it, what is left today and the photo tip per wear type. */
export type AiTryOnInfo = {
  enabled: boolean;
  require_login: boolean;
  signed_in: boolean;
  daily_limit: number;
  remaining: number;
  /** Results are deleted after this many days. */
  keep_days: number;
  wear_types: string[];
  tips: Record<string, string>;
};
export type AiTryOnStatus = "queued" | "running" | "done" | "failed" | "deleted";
/** One try-on. `image_url` is set once `status` is "done"; `error` once it is "failed". */
export type AiTryOnJob = {
  id: string;
  status: AiTryOnStatus;
  image_url: string | null;
  error: string | null;
  product: { id: number; slug: string; name: string } | null;
  /** Only on the response that starts a try-on. */
  remaining?: number;
};

// --- Skin Check (backend/app/skin.py) ----------------------------------------------------------------

/** What the photo can show; each is scored 0-100 on the shopper's device (app/lib/skin.ts). */
export type SkinSignKey = "redness" | "shine" | "texture" | "dark_spots" | "breakouts" | "dark_circles";
export type SkinScoresIn = Partial<Record<SkinSignKey, number>>;
/** A concern in a routine: the Passport's concerns, plus dark circles when the photo shows them. */
export type RoutineConcern = Concern | "dark_circles";
export type RoutineStep = "cleanse" | "exfoliate" | "prep" | "treat" | "eye" | "moisturise" | "protect" | "mask";
/** Why a product was picked. The sentence is composed here from the dictionary; `label` is the ingredient's name. */
export type RoutineReason =
  | { type: "active"; key: string; label: string; helps: RoutineConcern[] }
  | { type: "skin_type"; skin_type: SkinType }
  | { type: "spf" }
  | { type: "step" };
export type RoutinePick = { product: Product; variant_id: number | null; reasons: RoutineReason[] };
export type RoutineRow = RoutinePick & { step: RoutineStep; alternate: RoutinePick | null };
export type RoutinePriority = { key: RoutineConcern; weight: number; source: "you" | "photo" | "both"; score: number | null; level: "low" | "moderate" | "high" | null };
export type SkinRoutine = {
  skin_type: SkinType | null;
  /** What the photo suggests when the shopper gave no skin type (from shine); a suggestion, never a decision. */
  skin_type_hint: SkinType | null;
  concerns: RoutinePriority[];
  am: RoutineRow[];
  pm: RoutineRow[];
  weekly: RoutineRow[];
  /** Concerns nothing in the catalogue addresses yet. */
  uncovered: RoutineConcern[];
  items: { product_id: number; variant_id: number | null }[];
  total: number;
};
export type SkinRoutineIn = { skin_type: SkinType | null; concerns: Concern[]; scores: SkinScoresIn | null; avoid: string[] };
export type SkinCheckSource = "selfie" | "quiz";
/** One reading in the skin diary. `note` is a dictionary key about how reliable the photo was. */
export type SkinCheck = {
  id: number;
  created_at: string;
  source: SkinCheckSource;
  skin_type: SkinType | null;
  concerns: Concern[];
  scores: SkinScoresIn;
  confidence: number | null;
  note: string | null;
};
export type SkinCheckIn = SkinRoutineIn & { source: SkinCheckSource; confidence: number | null; note: string | null; update_profile: boolean };

// --- Authenticity codes and "My products" (backend/app/authenticity.py) -----------------------------

/** How close a unit is to its use-by date: more than 30 days, 30 days or fewer, or past it. */
export type FreshState = "fresh" | "soon" | "expired";
/** One unit (the box in the shopper's hand): what it is, its batch and when to finish it by. Dates are YYYY-MM-DD. */
export type AuthUnit = {
  /** As printed: XXXX-XXXX-XXXX. */
  code: string;
  product: Product | null;
  variant: { id: number; name: string; shade_hex: string | null; image_url: string | null } | null;
  batch: { code: string; manufactured_on: string | null; expires_on: string | null; expired: boolean };
  opened_on: string | null;
  use_by: string | null;
  days_left: number | null;
  state: FreshState | null;
  pao_months: number | null;
};
/**
 * The answer to a check. `first_check`, `checked_before` and `first_checked_at` describe the checks made before
 * this one; `people` counts the different people who have checked the code, this one included.
 */
export type VerifyKnown = AuthUnit & {
  status: "genuine" | "suspicious" | "void";
  first_check: boolean;
  checked_before: number;
  first_checked_at: string | null;
  people: number;
  registered: boolean;
  registered_by_you: boolean;
};
export type VerifyResult = { status: "unknown"; code: string } | VerifyKnown;
export type CounterfeitReportIn = { code: string; where_bought: string; details: string; name: string; email: string };

// --- Minis and sets: credit toward the full size (backend/app/minis.py) -----------------------------

/** Unspent credit: a one-use code worth `amount` off the listed full-size products, for its owner only. */
export type Credit = { code: string; amount: number; expires_at: string | null; order_number: string | null; products: ProductRef[] };

// --- Notification inbox (backend/app/notifications.py) ---------------------------------------------

export type InboxKind = "welcome" | "orders" | "back_in_stock" | "rituals" | "offers" | "new_products" | "announcement" | "loyalty";
export type InboxItem = {
  id: number;
  /** One of InboxKind; unknown kinds from a newer server fall back to the generic icon. */
  kind: InboxKind | (string & {});
  title: string;
  body: string;
  route: string | null;
  image_url: string | null;
  created_at: string;
  read: boolean;
};
export type Inbox = { items: InboxItem[]; unread: number };
export type InboxReadIn = { ids: number[] } | { all: true };
export type LocaleOption = { code: string; label: string; dir: "ltr" | "rtl" };
export type CurrencyOption = { code: string; symbol: string; rate: number; locale: string };

export type AppConfig = {
  flags: Record<string, boolean>;
  commerce: {
    currency: string;
    symbol: string;
    locale: string;
    free_shipping_threshold: number;
    shipping_flat: number;
    tax_rate: number;
    max_quantity: number;
    shipping: { methods: ShippingMethod[] };
  };
  /** `mega`: optional overrides for the header mega menus (see MegaConfig). */
  nav: { primary: NavLink[]; footer: { title: string; links: NavLink[] }[]; mega?: MegaConfig };
  /** `whatsapp`: the store's chat link (https://wa.me/<digits>, null until a number is set) and the messages to start it with. */
  links: { support_email: string; social: { label: string; url: string }[]; copyright: string; whatsapp?: { link: string | null; prefill: string; product_prefill: string } } & Record<string, unknown>;
  search: { placeholder: string; popular: string[]; empty_title: string; empty_body: string };
  strings: Record<string, string>;
  payments: { methods: { key: string; label: string }[]; stripe_publishable_key: string | null };
  shade_finder: {
    questions: ShadeQuestion[];
    eyebrow: string;
    intro: string;
    result_eyebrow: string;
    restart: string;
  };
  /** `minis.credit_days`: how long the credit earned by a mini or a set lasts. */
  product: { perks: string[]; minis?: { enabled: boolean; credit_days: number } };
  content_version: number;
  loyalty?: LoyaltyConfig;
  /** The store's ad pixels (lib/pixels): ids are null until set in Admin > Settings > Ad pixels. */
  marketing?: { meta_pixel_id: string | null; tiktok_pixel_id: string | null; require_consent: boolean };
  i18n?: { default_locale: string; locales: LocaleOption[] };
  currency?: { base: string; currencies: CurrencyOption[] };
  locale?: string | null;
  /** Public OAuth client IDs; Google sign-in shows when `flags.google_login_enabled` and the web ID is set. */
  auth?: { google_web_client_id: string | null; google_ios_client_id: string | null };
};

// ---------------------------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------------------------

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
  get unreachable() {
    return this.status === 0;
  }
}

/** Session credentials the store registers so every request carries them automatically. */
const session: { token: string | null; cartKey: string | null } = { token: null, cartKey: null };
export function setSession(next: Partial<typeof session>) {
  Object.assign(session, next);
}

function describe(detail: unknown, fallback: string): string {
  if (typeof detail === "string") return detail;
  // FastAPI validation errors: [{ loc: [...], msg: "..." }]
  if (Array.isArray(detail) && detail.length) {
    return detail
      .map((item: { loc?: (string | number)[]; msg?: string }) => {
        const field = item.loc?.filter((part) => part !== "body").join(" ");
        return field ? `${field}: ${item.msg}` : item.msg;
      })
      .join(". ");
  }
  return fallback;
}

export async function request<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (session.token) headers.set("Authorization", `Bearer ${session.token}`);
  if (session.cartKey) headers.set("X-Cart-ID", session.cartKey);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(init.json);
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers, body });
  } catch {
    throw new ApiError(0, "We could not reach the Kali API. Check that the backend is running.");
  }
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, describe(payload?.detail, `Request failed (${response.status})`));
  }
  return payload as T;
}

function query(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== "" && value !== false) search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
}

// ---------------------------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------------------------

export const api = {
  // Content layer
  /** With `locale`, `strings` carries the merchant's overrides for that language layered over the base strings. */
  config: (locale?: string) => request<AppConfig>(`/app/config${query({ locale: locale && locale !== "en" ? locale : undefined })}`),
  home: () => request<Home>("/app/home"),
  banners: (placement: string) => request<Banner[]>(`/app/banners${query({ placement })}`),
  announcements: (placement: "bar" | "ticker") => request<Announcement[]>(`/app/announcements${query({ placement })}`),
  journal: (page = 1, limit = 12) => request<JournalPage>(`/app/journal${query({ page, limit })}`),
  article: (slug: string) => request<JournalArticle>(`/app/journal/${encodeURIComponent(slug)}`),
  /** Every published category (the four built-ins plus whatever the merchant added). */
  categories: () => request<Category[]>("/app/categories"),
  // Gift cards, VIP membership, rewards
  giftCardOptions: () => request<GiftCardOptions>("/gift-cards/options"),
  addGiftCard: (body: GiftCardLineIn) => request<Cart>("/cart/gift-cards", { method: "POST", json: body }),
  membership: () => request<MembershipPlan>("/membership"),
  addMembership: () => request<Cart>("/cart/membership", { method: "POST" }),
  myMembership: () => request<MyMembership>("/account/membership"),
  loyaltyProgram: () => request<LoyaltyProgram>("/loyalty/program"),
  claimEarnAction: (key: string) => request<{ awarded: number; already: boolean; points: number }>(`/account/loyalty/actions/${encodeURIComponent(key)}`, { method: "POST" }),
  /** Published brands, own label first, each with its count of active products. */
  brands: () => request<Brand[]>("/app/brands"),
  brand: (slug: string) => request<Brand>(`/app/brands/${encodeURIComponent(slug)}`),
  stores: () => request<Store[]>("/app/stores"),
  faq: () => request<Faq[]>("/app/faq"),
  page: (slug: string) => request<ContentPage>(`/app/pages/${encodeURIComponent(slug)}`),

  // Catalog
  products: (params: CatalogParams = {}) => request<ProductPage>(`/products${query(params)}`),
  /** Exactly these products, in this order (recently viewed). */
  productsBySlugs: (slugs: string[]) => request<ProductPage>(`/products${query({ slugs: slugs.join(","), limit: slugs.length })}`),
  /** With `avoid`, the response names the avoided ingredient groups the product contains. */
  product: (slug: string, avoid?: string[]) =>
    request<ProductDetail>(`/products/${encodeURIComponent(slug)}${query({ avoid: avoid?.length ? avoid.join(",") : undefined })}`),
  recommendations: (slug: string, limit = 4) => request<Recommendations>(`/products/${encodeURIComponent(slug)}/recommendations${query({ limit })}`),
  suggest: (q: string, limit = 6, init: RequestInit = {}, avoid?: string[]) =>
    request<SuggestResponse>(`/search/suggest${query({ q, limit, avoid: avoid?.length ? avoid.join(",") : undefined })}`, init),
  /** Popular searches and trending products for the search panel; `avoid` drops products the shopper avoids. */
  trending: (limit = 10, queries = 8, avoid?: string[], init: RequestInit = {}) =>
    request<Trending>(`/search/trending${query({ limit, queries, avoid: avoid?.length ? avoid.join(",") : undefined })}`, init),

  // Reviews
  reviews: (slug: string, params: ReviewParams = {}) => request<ReviewPage>(`/products/${encodeURIComponent(slug)}/reviews${query(params)}`),
  createReview: (slug: string, body: ReviewIn) => request<Review>(`/products/${encodeURIComponent(slug)}/reviews`, { method: "POST", json: body }),
  uploadReviewPhoto: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<{ url: string }>("/reviews/photos", { method: "POST", body });
  },
  reviewHelpful: (id: number, anonymousId?: string | null) =>
    request<{ helpful_count: number; voted: boolean }>(`/reviews/${id}/helpful`, {
      method: "POST",
      headers: anonymousId ? { "X-Anonymous-ID": anonymousId } : undefined,
    }),

  // Back in stock
  stockAlert: (variant_id: number, email: string) => request<{ message: string }>("/stock-alerts", { method: "POST", json: { variant_id, email } }),

  // Auth
  register: (body: { name: string; email: string; password: string; referral_code?: string | null }) => request<TokenOut>("/auth/register", { method: "POST", json: body }),
  login: (body: { email: string; password: string }) => request<TokenOut>("/auth/login", { method: "POST", json: body }),
  /** Sign in (or sign up) with a Google ID token; links an existing account with the same verified email. */
  googleLogin: (body: { credential: string; referral_code?: string | null }) => request<TokenOut>("/auth/google", { method: "POST", json: body }),
  me: () => request<User>("/auth/me"),
  forgotPassword: (email: string) => request<{ message: string }>("/auth/forgot-password", { method: "POST", json: { email } }),
  resetPassword: (token: string, password: string) =>
    request<{ message: string }>("/auth/reset-password", { method: "POST", json: { token, password } }),
  /** Emails a deletion link to the account's address; the answer is the same whether or not the address has an account. */
  requestAccountDeletion: (email: string) => request<{ message: string }>("/auth/delete-request", { method: "POST", json: { email } }),
  /** The emailed link, confirmed: the account is erased. */
  confirmAccountDeletion: (token: string) => request<void>("/auth/delete-confirm", { method: "POST", json: { token } }),
  updateMe: (body: { name: string; email?: string; current_password?: string }) => request<User>("/auth/me", { method: "PATCH", json: body }),
  changePassword: (current_password: string, new_password: string) =>
    request<{ message: string }>("/auth/change-password", { method: "POST", json: { current_password, new_password } }),

  // Address book
  addresses: () => request<SavedAddress[]>("/account/addresses"),
  createAddress: (body: SavedAddressIn) => request<SavedAddress>("/account/addresses", { method: "POST", json: body }),
  updateAddress: (id: number, body: SavedAddressIn) => request<SavedAddress>(`/account/addresses/${id}`, { method: "PUT", json: body }),
  deleteAddress: (id: number) => request<void>(`/account/addresses/${id}`, { method: "DELETE" }),

  // Cart
  cart: () => request<Cart>("/cart"),
  addToCart: (body: { product_id: number; quantity: number; shade: string; variant_id?: number | null }) => request<Cart>("/cart/items", { method: "POST", json: body }),
  updateCartItem: (id: number, quantity: number) => request<Cart>(`/cart/items/${id}`, { method: "PATCH", json: { quantity } }),
  removeCartItem: (id: number) => request<Cart>(`/cart/items/${id}`, { method: "DELETE" }),
  mergeCart: (cart_key: string) => request<Cart>("/cart/merge", { method: "POST", json: { cart_key } }),
  /** One box for both promo codes and gift cards; the server decides which it is. */
  applyCode: (code: string) => request<Cart>("/cart/codes", { method: "POST", json: { code } }),
  removeDiscount: () => request<Cart>("/cart/discount", { method: "DELETE" }),
  removeGiftCard: () => request<Cart>("/cart/gift-card", { method: "DELETE" }),
  giftCardBalance: (code: string) => request<GiftCardBalance>(`/gift-cards/balance${query({ code })}`),
  /** Loyalty points on the signed-in shopper's bag, in whole redeem steps (0 removes them). */
  applyPoints: (points: number) => request<Cart>("/cart/points", { method: "POST", json: { points } }),
  removePoints: () => request<Cart>("/cart/points", { method: "DELETE" }),
  /** Bag recovery: who this bag belongs to (checkout step one). 204. */
  cartEmail: (email: string) => request<void>("/cart/email", { method: "POST", json: { email } }),
  restoreCart: (token: string) => request<Cart>("/cart/restore", { method: "POST", json: { token } }),
  stopCartReminders: (token: string) => request<{ message: string }>("/cart/reminders/opt-out", { method: "POST", json: { token } }),

  // Wishlist
  wishlist: () => request<Product[]>("/wishlist"),
  addWishlist: (productId: number) => request<{ message: string }>(`/wishlist/${productId}`, { method: "POST" }),
  removeWishlist: (productId: number) => request<{ message: string }>(`/wishlist/${productId}`, { method: "DELETE" }),

  // Checkout and orders
  paymentIntent: (body: { cart_key: string; email: string }) => request<PaymentIntent>("/payments/intents", { method: "POST", json: body }),
  checkout: (body: {
    cart_key: string;
    /** Optional: cash-on-delivery orders need only the phone number. */
    email?: string;
    shipping_address: Address;
    payment_method: "card" | "paypal" | "cod" | "gift_card";
    payment_intent_id?: string | null;
    anonymous_id?: string | null;
    save_address?: boolean;
    /** For the courier; with `whatsapp_updates`, where order updates go. */
    phone?: string | null;
    whatsapp_updates?: boolean;
    /** Sent only while an ad pixel is running in this browser (lib/pixels); the server then reports the purchase too. */
    marketing?: { fbp?: string; fbc?: string; ttp?: string; ttclid?: string; url?: string } | null;
  }) => request<Order>("/checkout", { method: "POST", json: body }),
  orders: () => request<Order[]>("/orders"),
  order: (number: string) => request<Order>(`/orders/${encodeURIComponent(number)}`),
  lookupOrder: (number: string, email: string) => request<Order>(`/orders/lookup${query({ number, email })}`),

  // Returns
  returnEligibility: (number: string, email?: string | null) => request<ReturnEligibility>(`/returns/eligibility${query({ number, email })}`),
  createReturn: (body: { order_number: string; email?: string | null; items: { order_item_id: number; quantity: number; reason: ReturnReason }[]; notes?: string | null }) =>
    request<ReturnOut>("/returns", { method: "POST", json: body }),
  returns: () => request<ReturnOut[]>("/returns"),
  getReturn: (number: string, email?: string | null) => request<ReturnOut>(`/returns/${encodeURIComponent(number)}${query({ email })}`),
  cancelReturn: (number: string, email?: string | null) => request<ReturnOut>(`/returns/${encodeURIComponent(number)}/cancel${query({ email })}`, { method: "POST" }),

  // Forms
  contact: (body: { name: string; email: string; subject: string; message: string }) =>
    request<{ message: string }>("/contact", { method: "POST", json: body }),
  newsletter: (email: string) => request<{ message: string }>("/newsletter", { method: "POST", json: { email } }),
  shadeFinder: (answers: Record<string, string>) => request<ShadeResult>("/shade-finder", { method: "POST", json: answers }),

  // Shade Passport and the ingredient avoid list
  avoidGroups: () => request<AvoidGroup[]>("/beauty/avoid-groups"),
  /** Matches for a colour without saving anything (guests, and previews before saving). */
  beautyMatch: (body: BeautyMatchIn) => request<BeautyResult>("/beauty/match", { method: "POST", json: body }),
  beautyProfile: () => request<BeautyResult>("/account/beauty-profile"),
  saveBeautyProfile: (body: BeautyProfileIn) => request<BeautyResult>("/account/beauty-profile", { method: "PUT", json: body }),
  deleteBeautyProfile: () => request<void>("/account/beauty-profile", { method: "DELETE" }),

  // Kali Circle and My Ritual
  loyalty: () => request<Loyalty>("/account/loyalty"),
  referral: (code: string) => request<ReferralOffer>(`/referrals/${encodeURIComponent(code)}`),
  rituals: () => request<Ritual[]>("/account/rituals"),
  ritualAction: (id: number, body: RitualAction) => request<Ritual>(`/account/rituals/${id}`, { method: "PATCH", json: body }),

  // Notification inbox (signed-in shoppers)
  inbox: (limit = 50) => request<Inbox>(`/account/inbox${query({ limit })}`),
  inboxUnread: () => request<{ unread: number }>("/account/inbox/unread"),
  markInboxRead: (body: InboxReadIn) => request<{ unread: number }>("/account/inbox/read", { method: "POST", json: body }),

  // AI try-on (bags and jewellery). `visitor` identifies a guest for the daily limit (X-Anonymous-ID).
  aiTryOnInfo: (visitor?: string | null) => request<AiTryOnInfo>("/tryon/ai", { headers: visitor ? { "X-Anonymous-ID": visitor } : undefined }),
  aiTryOnStart: (input: { photo: Blob; filename?: string; productId: number; variantId?: number | null }, visitor?: string | null, init: RequestInit = {}) => {
    const body = new FormData();
    body.append("photo", input.photo, input.filename ?? "photo.jpg");
    body.append("product_id", String(input.productId));
    if (input.variantId != null) body.append("variant_id", String(input.variantId));
    body.append("consent", "true");
    return request<AiTryOnJob>("/tryon/ai", { ...init, method: "POST", body, headers: visitor ? { "X-Anonymous-ID": visitor } : undefined });
  },
  aiTryOn: (id: string, init: RequestInit = {}) => request<AiTryOnJob>(`/tryon/ai/${encodeURIComponent(id)}`, init),
  deleteAiTryOn: (id: string) => request<void>(`/tryon/ai/${encodeURIComponent(id)}`, { method: "DELETE" }),

  // Skin Check: the routine for a reading (public), and the signed-in shopper's skin diary. No photo is ever sent.
  skinRoutine: (body: SkinRoutineIn) => request<SkinRoutine>("/skin/routine", { method: "POST", json: body }),
  skinChecks: () => request<{ checks: SkinCheck[] }>("/account/skin-checks"),
  saveSkinCheck: (body: SkinCheckIn) => request<{ check: SkinCheck; routine: SkinRoutine }>("/account/skin-checks", { method: "POST", json: body }),
  deleteSkinCheck: (id: number) => request<void>(`/account/skin-checks/${id}`, { method: "DELETE" }),
  clearSkinChecks: () => request<void>("/account/skin-checks", { method: "DELETE" }),

  // Authenticity. `verifyCode` is COUNTED by the server every time it is called (a code checked by many people
  // reads as a copy), so nothing but app/lib/verify.ts calls it, once per visit to a code's page.
  verifyCode: (code: string, visitor?: string | null) =>
    request<VerifyResult>(`/verify/${encodeURIComponent(code)}`, { cache: "no-store", headers: visitor ? { "X-Anonymous-ID": visitor } : undefined }),
  /** Keeps the unit in the signed-in shopper's products. `opened_on` (YYYY-MM-DD) is sent only when given. */
  registerUnit: (code: string, opened_on?: string | null) =>
    request<AuthUnit>(`/verify/${encodeURIComponent(code)}/register`, { method: "POST", json: opened_on ? { opened_on } : {} }),
  myProducts: () => request<{ items: AuthUnit[] }>("/account/products"),
  updateMyProduct: (code: string, opened_on: string | null) => request<AuthUnit>(`/account/products/${encodeURIComponent(code)}`, { method: "PATCH", json: { opened_on } }),
  removeMyProduct: (code: string) => request<void>(`/account/products/${encodeURIComponent(code)}`, { method: "DELETE" }),
  reportCounterfeit: (body: CounterfeitReportIn) => request<{ message: string }>("/verify/report", { method: "POST", json: body }),

  // Minis and sets: the signed-in shopper's unspent credit toward full sizes (spent with applyCode).
  credits: () => request<{ credits: Credit[] }>("/account/credits"),

  // AI beauty advisor
  advisorStatus: () => request<{ enabled: boolean }>("/advisor/status"),
  advisorChat: (body: AdvisorIn, init: RequestInit = {}) => request<AdvisorReply>("/advisor/chat", { ...init, method: "POST", json: body }),
};
