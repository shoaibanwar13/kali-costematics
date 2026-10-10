/**
 * Field specs for the storefront content editor. Each mirrors the matching `*In` schema in
 * backend/app/schemas.py (BannerIn, OfferIn, AnnouncementIn, CategoryIn, BrandIn, JournalArticleIn, StoreIn,
 * FaqIn, ContentPageIn). The shared parts (slug, active, schedule, palette, art) are added by
 * `fieldsFor` from the type's flags, the same way the schemas inherit PublishableIn, PaletteIn and ArtIn.
 */

export type ContentType = "banners" | "offers" | "announcements" | "categories" | "brands" | "journal" | "stores" | "faq" | "pages";

export type FieldKind = "text" | "route" | "textarea" | "markdown" | "select" | "color" | "datetime" | "image" | "bool" | "number" | "sections";

export type Option = { value: string; label: string };

export type FieldSpec = {
  key: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  /** Max length for text, or max value for numbers. */
  max?: number;
  min?: number;
  integer?: boolean;
  options?: Option[];
  hint?: string;
  placeholder?: string;
  default?: string | number | boolean;
};

export type Group = { title: string; fields: FieldSpec[] };

export type TypeSpec = {
  key: ContentType;
  label: string;
  singular: string;
  description: string;
  /** The field used as the row's title in lists (and to suggest a slug). */
  titleKey: string;
  subtitle?: (row: Record<string, unknown>) => string | null;
  palette: boolean;
  art: boolean;
  /** FaqOut does not return starts_at/ends_at, so FAQ entries are edited without a schedule. */
  schedule: boolean;
  preview?: "banner" | "offer" | "announcement";
  groups: Group[];
  slugMax: number;
};

const ROUTE_HINT = "A site path like /shop or /collections/new, or a full https:// link.";
const MARKDOWN_HINT = "Plain text with light Markdown: blank lines for paragraphs, ## for headings, **bold**, - for lists.";

export const TONES = ["porcelain", "berry", "ink", "carbon", "chrome", "coral", "milk", "blush"];
export const SHAPES = ["bottle", "stick", "tube", "jar", "compact", "dropper"];

const str = (value: unknown) => (typeof value === "string" && value ? value : null);

export const TYPES: TypeSpec[] = [
  {
    key: "banners", label: "Banners", singular: "banner", description: "Hero slides on the home page and the shop banner.", titleKey: "headline",
    subtitle: (row) => (row.placement === "home_hero" ? "Home hero" : row.placement === "shop_banner" ? "Shop banner" : str(row.placement)),
    palette: true, art: true, schedule: true, preview: "banner", slugMax: 120,
    groups: [
      {
        title: "Content",
        fields: [
          { key: "placement", label: "Placement", kind: "select", default: "home_hero", options: [{ value: "home_hero", label: "Home hero (slideshow)" }, { value: "shop_banner", label: "Shop banner" }] },
          { key: "eyebrow", label: "Eyebrow", kind: "text", max: 120, placeholder: "NEW · AFTER DARK 01" },
          { key: "headline", label: "Headline", kind: "text", required: true, max: 200 },
          { key: "subhead", label: "Subhead", kind: "textarea", max: 400 },
        ],
      },
      {
        title: "Buttons",
        fields: [
          { key: "cta_label", label: "Primary button label", kind: "text", max: 60 },
          { key: "cta_route", label: "Primary button link", kind: "route", max: 300, hint: ROUTE_HINT },
          { key: "cta_label_2", label: "Secondary button label", kind: "text", max: 60 },
          { key: "cta_route_2", label: "Secondary button link", kind: "route", max: 300 },
          { key: "duration_ms", label: "Slide duration (ms)", kind: "number", integer: true, min: 1500, max: 60000, default: 6000, hint: "How long this slide shows before the next, 1500 to 60000." },
        ],
      },
    ],
  },
  {
    key: "offers", label: "Offers", singular: "offer", description: "Promotion cards, optionally tied to a discount code.", titleKey: "title",
    subtitle: (row) => (row.code ? `Code ${row.code}` : str(row.badge)), palette: true, art: true, schedule: true, preview: "offer", slugMax: 120,
    groups: [
      {
        title: "Content",
        fields: [
          { key: "badge", label: "Badge", kind: "text", max: 60, placeholder: "LIMITED" },
          { key: "title", label: "Title", kind: "text", required: true, max: 200 },
          { key: "description", label: "Description", kind: "textarea", max: 400 },
          { key: "terms", label: "Terms", kind: "textarea", max: 400 },
          { key: "target_route", label: "Link", kind: "route", max: 300, hint: ROUTE_HINT },
        ],
      },
      {
        title: "Discount",
        fields: [
          {
            key: "discount_type", label: "Discount type", kind: "select", default: "none", options: [
              { value: "none", label: "None (information only)" }, { value: "percent", label: "Percent off" }, { value: "amount", label: "Amount off" },
              { value: "shipping", label: "Free shipping" }, { value: "gift", label: "Gift with purchase" },
            ],
          },
          { key: "discount_value", label: "Discount value", kind: "number", min: 0, default: 0, hint: "Percent or dollars, for display. The code itself is set up under Discounts." },
          { key: "code", label: "Code", kind: "text", max: 40, hint: "Must match an active discount code to work at checkout." },
        ],
      },
    ],
  },
  {
    key: "announcements", label: "Announcements", singular: "announcement", description: "The top bar and the scrolling ticker.", titleKey: "text",
    subtitle: (row) => (row.placement === "ticker" ? "Ticker" : "Top bar"), palette: true, art: false, schedule: true, preview: "announcement", slugMax: 120,
    groups: [
      {
        title: "Content",
        fields: [
          { key: "placement", label: "Placement", kind: "select", default: "bar", options: [{ value: "bar", label: "Top bar" }, { value: "ticker", label: "Ticker" }] },
          { key: "text", label: "Text", kind: "text", required: true, max: 240 },
          { key: "route", label: "Link", kind: "route", max: 300, hint: ROUTE_HINT },
        ],
      },
    ],
  },
  {
    key: "categories", label: "Categories", singular: "category", description: "Category tiles on the home page.", titleKey: "name",
    subtitle: (row) => str(row.tagline), palette: true, art: true, schedule: true, slugMax: 120,
    groups: [
      {
        title: "Content",
        fields: [
          { key: "name", label: "Name", kind: "text", required: true, max: 80 },
          { key: "tagline", label: "Tagline", kind: "text", max: 200 },
          { key: "cta_label", label: "Button label", kind: "text", max: 60 },
          { key: "route", label: "Link", kind: "route", max: 300, hint: ROUTE_HINT, placeholder: "/collections/lips" },
        ],
      },
    ],
  },
  {
    key: "brands", label: "Brands", singular: "brand",
    description: "Kali's own label and the other brands you stock. Each product belongs to one (set it in the product editor).", titleKey: "name",
    subtitle: (row) => (row.is_own ? "Own label" : [str(row.origin), str(row.tagline)].filter(Boolean).join(" · ") || null),
    palette: true, art: true, schedule: true, slugMax: 120,
    groups: [
      {
        title: "Brand",
        fields: [
          { key: "name", label: "Name", kind: "text", required: true, max: 120 },
          { key: "is_own", label: "Kali's own label", kind: "bool", default: false, hint: "On for products Kali makes itself; off for a brand you stock." },
          { key: "tagline", label: "Tagline", kind: "text", max: 200, hint: "One line on the brand tile and at the top of its page." },
          { key: "story", label: "Story", kind: "textarea", max: 5000, hint: "The brand page introduction. Blank lines start new paragraphs." },
          { key: "logo_url", label: "Logo", kind: "image", max: 500, hint: "A square logo, ideally a transparent PNG. Without one, the brand's initial is shown." },
          { key: "origin", label: "Country of origin", kind: "text", max: 80, placeholder: "South Korea" },
          { key: "website", label: "Website", kind: "text", max: 300, placeholder: "https://", hint: "Optional. Shown as a link on the brand page." },
        ],
      },
    ],
  },
  {
    key: "journal", label: "Journal", singular: "article", description: "Editorial articles.", titleKey: "title",
    subtitle: (row) => [str(row.tag), str(row.author)].filter(Boolean).join(" · ") || null, palette: true, art: true, schedule: true, slugMax: 160,
    groups: [
      {
        title: "Article",
        fields: [
          { key: "title", label: "Title", kind: "text", required: true, max: 240 },
          { key: "tag", label: "Tag", kind: "text", max: 80, placeholder: "COVER STORY" },
          { key: "excerpt", label: "Excerpt", kind: "textarea", max: 500, hint: "Shown on cards and in search results." },
          { key: "body", label: "Body", kind: "markdown", hint: MARKDOWN_HINT },
        ],
      },
      {
        title: "Byline",
        fields: [
          { key: "author", label: "Author", kind: "text", max: 120 },
          { key: "read_minutes", label: "Reading time (minutes)", kind: "number", integer: true, min: 1, max: 120, default: 5 },
          { key: "published_at", label: "Published", kind: "datetime", hint: "The date shown on the article. Your local time." },
          { key: "is_feature", label: "Feature this article", kind: "bool", default: false, hint: "Featured articles lead the journal page." },
        ],
      },
    ],
  },
  {
    key: "stores", label: "Stores", singular: "store", description: "Stockists and boutiques.", titleKey: "name",
    subtitle: (row) => str(row.city), palette: true, art: true, schedule: true, slugMax: 120,
    groups: [
      {
        title: "Store",
        fields: [
          { key: "name", label: "Name", kind: "text", required: true, max: 120 },
          { key: "city", label: "City", kind: "text", required: true, max: 80 },
          { key: "address", label: "Address", kind: "textarea", required: true, max: 240 },
          { key: "hours", label: "Hours", kind: "text", max: 160, placeholder: "Mon–Sat 10–7, Sun 11–5" },
          { key: "phone", label: "Phone", kind: "text", max: 40 },
        ],
      },
      {
        title: "Map",
        fields: [
          { key: "lat", label: "Latitude", kind: "number", min: -90, max: 90 },
          { key: "lng", label: "Longitude", kind: "number", min: -180, max: 180 },
          { key: "directions_url", label: "Directions link", kind: "route", max: 500, hint: "A https:// maps link." },
        ],
      },
    ],
  },
  {
    key: "faq", label: "FAQ", singular: "question", description: "Help centre questions and answers.", titleKey: "question",
    subtitle: (row) => str(row.topic), palette: false, art: false, schedule: false, slugMax: 160,
    groups: [
      {
        title: "Question",
        fields: [
          { key: "topic", label: "Topic", kind: "text", max: 60, default: "General", hint: "Questions are grouped by topic." },
          { key: "question", label: "Question", kind: "text", required: true, max: 300 },
          { key: "answer", label: "Answer", kind: "markdown", required: true },
        ],
      },
    ],
  },
  {
    key: "pages", label: "Pages", singular: "page", description: "Our story, shipping, returns and other info pages.", titleKey: "title",
    subtitle: (row) => (row.slug ? `/${row.slug}` : null), palette: true, art: true, schedule: true, slugMax: 160,
    groups: [
      {
        title: "Page",
        fields: [
          { key: "eyebrow", label: "Eyebrow", kind: "text", max: 160 },
          { key: "title", label: "Title", kind: "text", required: true, max: 240 },
          { key: "intro", label: "Intro", kind: "textarea", max: 600 },
          { key: "body", label: "Body", kind: "markdown", hint: MARKDOWN_HINT },
        ],
      },
      { title: "Sections", fields: [{ key: "sections", label: "Sections", kind: "sections", hint: "Blocks shown under the body, such as values, steps or facts." }] },
    ],
  },
];

export const TYPE_MAP = Object.fromEntries(TYPES.map((spec) => [spec.key, spec])) as Record<ContentType, TypeSpec>;

/** Every field in the form, including the shared schedule, palette and art fields. */
export function groupsFor(spec: TypeSpec): Group[] {
  const groups: Group[] = [...spec.groups];
  if (spec.art) {
    groups.push({
      title: "Artwork",
      fields: [
        { key: "image_url", label: "Image", kind: "image", max: 500, hint: "Upload, or paste a /media/... path or https:// URL. Changes publish dynamically to web and mobile; without an image the fallback artwork is used." },
        { key: "tone", label: "Tone", kind: "select", options: [{ value: "", label: "None" }, ...TONES.map((t) => ({ value: t, label: t }))], hint: "Background field colour for the product art." },
        { key: "shape", label: "Shape", kind: "select", options: [{ value: "", label: "None" }, ...SHAPES.map((s) => ({ value: s, label: s }))] },
      ],
    });
  }
  if (spec.palette) {
    groups.push({
      title: "Colours",
      fields: [
        { key: "bg_hex", label: "Background", kind: "color", default: "#f1b7c4", required: true },
        { key: "text_hex", label: "Text", kind: "color", default: "#171214", required: true },
        { key: "accent_hex", label: "Accent", kind: "color", default: "#e53255", required: true },
      ],
    });
  }
  groups.push({
    title: "Publishing",
    fields: [
      { key: "slug", label: "Slug", kind: "text", required: true, max: spec.slugMax, hint: "Unique. Lowercase letters, numbers and dashes." },
      { key: "active", label: "Visible", kind: "bool", default: true, hint: "Hidden rows never show, whatever the schedule." },
      ...(spec.schedule
        ? ([
            { key: "starts_at", label: "Show from", kind: "datetime", hint: "Empty shows immediately. Your local time." },
            { key: "ends_at", label: "Show until", kind: "datetime", hint: "Empty never expires." },
          ] as FieldSpec[])
        : []),
    ],
  });
  return groups;
}
