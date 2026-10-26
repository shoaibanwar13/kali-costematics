from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

HEX = r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$"
ROUTE = r"^(?:/[\w\-/?=&.%#]*|https://[^\s]+)$"


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class VariantOut(ORMModel):
    id: int
    sku: str
    barcode: str | None = None
    name: str
    shade_hex: str | None
    stock: int
    price: float
    # The variant's own price when it overrides the product price; null when it inherits it.
    price_override: float | None = None
    image_url: str | None = None
    available: bool


WearType = Literal["bag", "necklace", "earrings", "ring", "bracelet", "anklet", "headpiece", "jewellery_set"]


class Spec(BaseModel):
    """One line of a product's details table ("Material": "Vegan leather")."""
    label: str = Field(min_length=1, max_length=60)
    value: str = Field(min_length=1, max_length=300)


RoutineStep = Literal["cleanse", "exfoliate", "prep", "treat", "eye", "moisturise", "protect", "mask"]


class BrandRefOut(ORMModel):
    """The brand on a product: enough for a card label, a link to /brands/{slug} and an own-label badge."""
    id: int
    slug: str
    name: str
    is_own: bool = False
    logo_url: str | None = None


class ProductOut(ORMModel):
    id: int
    slug: str
    name: str
    description: str
    product_type: str
    price: float
    old_price: float | None
    badge: str | None
    tone: str
    shape: str
    category: str
    brand: BrandRefOut | None = None
    shades: list[str]
    # Parallel to `shades`, so a cart or order line can name the hex it stores ("Rebel Rose").
    shade_names: list[str] = []
    ingredients: list[str]
    stock: int
    is_new: bool
    is_bestseller: bool
    image_url: str | None = None
    blurhash: str | None = None
    # Up to four gallery image URLs in display order: cards show the second on hover.
    gallery: list[str] = []
    # Bags and jewellery: what it is worn as (null for beauty products) and its details table.
    wear_type: str | None = None
    specs: list[dict] = []
    # Skincare: the step an admin gave it in a routine (null: read from its name by the Skin Check).
    routine_step: str | None = None
    # Months it stays good once opened (the open-jar symbol), when the store has recorded it.
    pao_months: int | None = None
    # Minis and sets (minis.py): credit toward the full size earned by buying this; the full size this is a mini
    # of; this product's own mini; and what is inside a discovery set. Each a brief product ref or null/empty.
    credit: float = 0
    mini_of: dict | None = None
    mini: dict | None = None
    set_items: list[dict] = []
    rating: float = 0.0
    review_count: int = 0
    finish: str | None = None
    skin_types: list[str] = []
    tags: list[str] = []
    replenish_days: int | None = None
    # Filled only when the request passes `avoid=...`: which avoid groups this product hits.
    avoid_conflicts: list[dict] = []
    # Active variants in display order. `shades`, `shade_names` and `stock` above are derived from these.
    variants: list[VariantOut] = Field(default=[], validation_alias=AliasChoices("live_variants", "variants"))


class ProductImageOut(ORMModel):
    id: int
    url: str
    alt: str | None
    blurhash: str | None
    sort: int


class ProductDetailOut(ProductOut):
    subtitle: str | None = None
    what_it_does: str | None = None
    how_to_use: str | None = None
    images: list[ProductImageOut] = []


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    # A friend's referral code: links the accounts and puts a welcome discount on the new bag.
    referral_code: str | None = Field(default=None, max_length=20)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(ORMModel):
    id: int
    name: str
    email: EmailStr
    created_at: datetime
    is_admin: bool


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut
    # Set only on registration with a valid referral code.
    welcome_code: str | None = None
    # True when this sign-in created the account (Google sign-in; registration always creates one).
    is_new: bool = False


class CartItemIn(BaseModel):
    product_id: int
    quantity: int = Field(default=1, ge=1, le=20)
    shade: str = Field(default="Default", max_length=80)
    variant_id: int | None = None


class CartItemUpdate(BaseModel):
    quantity: int = Field(ge=0, le=20)


class CartLine(BaseModel):
    id: int
    product: ProductOut
    shade: str
    variant_id: int | None = None
    sku: str | None = None
    quantity: int
    line_total: float
    # "product", "gift_card" or "membership" (purchases.py). Gift card lines carry their details; unit_price is
    # the per-unit price (a gift card's amount, the membership price).
    kind: str = "product"
    unit_price: float = 0
    gift_card: dict | None = None


class CartOut(BaseModel):
    key: str
    items: list[CartLine]
    subtotal: float
    shipping: float
    estimated_tax: float
    total: float
    free_shipping_remaining: float
    discount: float = 0
    discount_code: str | None = None
    free_shipping: bool = False
    gift_card: float = 0
    gift_card_code: str | None = None
    amount_due: float = 0
    points_redeemed: int = 0
    points_discount: float = 0
    # Why fewer points applied than requested (informational; never blocks checkout).
    points_notice: str | None = None
    # Human-readable reasons a code on the bag is not applying right now ("Spend $12 more ...").
    notices: list[str] = []
    # VIP perks on this bag (the shopper is a member, or the bag buys the membership) and the discount they gave.
    member: bool = False
    member_discount: float = 0
    # Gift cards and memberships in the subtotal (not merchandise: no codes, tax or points).
    extras: float = 0
    # Something needs delivering. False for a bag of only e-gift cards and memberships: no cash on delivery.
    requires_shipping: bool = True


class Address(BaseModel):
    first_name: str
    last_name: str
    address: str
    apartment: str | None = None
    city: str
    region: str
    postal_code: str
    country: str


class MarketingIn(BaseModel):
    """What the browser's ad pixels know this shopper by: their own first-party cookies and the ad click, if any."""
    fbp: str | None = Field(default=None, max_length=200)
    fbc: str | None = Field(default=None, max_length=300)
    ttp: str | None = Field(default=None, max_length=200)
    ttclid: str | None = Field(default=None, max_length=300)
    url: str | None = Field(default=None, max_length=500)


class CheckoutIn(BaseModel):
    cart_key: str
    # Optional: a cash-on-delivery order needs a phone number for the courier, not an email (see the check below).
    email: EmailStr | None = None
    shipping_address: Address
    payment_method: Literal["card", "paypal", "cod", "gift_card"] = "card"
    payment_intent_id: str | None = None
    # Signed-in shoppers only: add this address to the address book.
    save_address: bool = False
    # Sent only when the ad pixels were running in this shopper's browser (not blocked by Do Not Track, and
    # agreed to where the store asks). Only then is the purchase also reported from the server (marketing.py).
    marketing: MarketingIn | None = None

    @model_validator(mode="after")
    def reachable(self):
        """Someone has to be able to reach the customer about the order: a phone number or an email."""
        from .contact import MIN_DIGITS, phone_digits
        if not self.email and len(phone_digits(self.phone)) < MIN_DIGITS:
            raise ValueError("Add a phone number so the courier can reach you (or an email).")
        return self
    # For the courier, and for order updates on WhatsApp when the shopper asks for them.
    phone: str | None = Field(default=None, max_length=40)
    whatsapp_updates: bool = False
    # The client's analytics id, so the server-recorded purchase joins the same funnel.
    anonymous_id: str | None = Field(default=None, max_length=64)


class OrderItemOut(ORMModel):
    id: int
    product_id: int
    variant_id: int | None = None
    sku: str | None = None
    product_name: str
    shade: str
    quantity: int
    unit_price: float
    # "product", "gift_card" or "membership".
    kind: str = "product"


class OrderOut(ORMModel):
    number: str
    # Empty for an order placed with a phone number only (cash on delivery needs no email).
    email: str
    phone: str | None = None
    whatsapp_opt_in: bool = False
    status: str
    shipping_address: dict
    payment_method: str
    payment_status: str
    payment_intent_id: str | None
    tracking_code: str | None
    tracking_url: str | None
    label_url: str | None
    subtotal: float
    shipping: float
    tax: float
    total: float
    discount: float = 0
    discount_code: str | None = None
    gift_card_amount: float = 0
    amount_due: float = 0
    points_redeemed: int = 0
    points_discount: float = 0
    member_discount: float = 0
    created_at: datetime
    items: list[OrderItemOut]


class ContactIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    subject: Literal["Product or shade advice", "My order", "Returns", "Press or partnerships"]
    message: str = Field(min_length=10, max_length=5000)


class NewsletterIn(BaseModel):
    email: EmailStr


class ShadeAnswers(BaseModel):
    sun_reaction: Literal["burn-easily", "burn-then-tan", "tan-gradually", "tan-deeply"]
    jewelry: Literal["silver", "gold", "both", "unsure"]
    finish: Literal["natural-satin", "fresh-glow", "soft-matte", "barely-there"]


class MessageOut(BaseModel):
    message: str


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    token: str
    password: str = Field(min_length=8, max_length=128)


class PaymentIntentIn(BaseModel):
    cart_key: str
    email: EmailStr | None = None


class AdminVariantIn(BaseModel):
    id: int | None = None
    sku: str | None = Field(default=None, min_length=1, max_length=64, pattern=r"^[A-Za-z0-9][A-Za-z0-9\-_.]*$")
    barcode: str | None = Field(default=None, min_length=3, max_length=64, pattern=r"^[A-Za-z0-9][A-Za-z0-9\-_.]*$")
    name: str = Field(min_length=1, max_length=80)
    shade_hex: str | None = Field(default=None, pattern=HEX)
    stock: int = Field(default=0, ge=0)
    price: float | None = Field(default=None, gt=0)
    image_url: str | None = Field(default=None, max_length=500)
    sort: int | None = None
    active: bool = True


class AdminProductIn(BaseModel):
    slug: str
    name: str
    description: str
    product_type: str
    price: float = Field(gt=0)
    old_price: float | None = None
    badge: str | None = None
    tone: str
    shape: str
    # Any category that exists under Content -> Categories (checked in the endpoint).
    category: str = Field(min_length=1, max_length=40)
    # A brand id, slug or name from Content -> Brands. Omitted: Kali's own label on create, unchanged on update.
    brand: str | int | None = None
    # Bags and jewellery: what it is worn as (switches on the AI try-on) and the details table. Null/empty for beauty.
    wear_type: WearType | None = None
    specs: list[Spec] = Field(default=[], max_length=20)
    # Skincare: its step in a routine. Null lets the Skin Check work it out from the name and type.
    routine_step: RoutineStep | None = None
    # Period after opening, in months (the open-jar symbol on the pack: 6M, 12M, 24M).
    pao_months: int | None = Field(default=None, ge=1, le=60)
    # Minis and sets: the full size this is a mini of (id or slug), the products inside a discovery set, and the
    # credit toward the full size (dollars) that buying this earns.
    mini_of: str | int | None = None
    contains: list[str | int] = Field(default=[], max_length=12)
    credit: float = Field(default=0, ge=0)
    shades: list[str] = []
    ingredients: list[str] = []
    stock: int = Field(default=0, ge=0)
    is_new: bool = False
    is_bestseller: bool = False
    image_url: str | None = None
    blurhash: str | None = None
    subtitle: str | None = None
    what_it_does: str | None = None
    how_to_use: str | None = None
    shade_names: list[str] = []
    finish: Literal["matte", "satin", "natural", "dewy", "sheer", "shimmer", "gloss"] | None = None
    skin_types: list[Literal["dry", "oily", "combination", "normal", "sensitive", "all"]] = []
    tags: list[str] = Field(default=[], max_length=12)
    replenish_days: int | None = Field(default=None, ge=7, le=365)
    rating: float = Field(default=0, ge=0, le=5)
    review_count: int = Field(default=0, ge=0)
    sort: int = 0
    active: bool = True
    # When given, the exact variant list (stock per shade). When omitted, variants are derived from
    # `shades` / `shade_names` / `stock` as before -- see catalog.specs_from_shades.
    variants: list[AdminVariantIn] | None = None


class AdminOrderUpdate(BaseModel):
    status: Literal["confirmed", "processing", "shipped", "delivered", "cancelled", "refunded"]
    # Optional compare-and-swap guard for mobile staff actions; older web clients keep working.
    expected_status: Literal["confirmed", "processing", "shipped", "delivered", "cancelled", "refunded"] | None = None


class ShippingPurchaseIn(BaseModel):
    rate_id: str


class ShippingQuoteIn(BaseModel):
    to_address: Address
    weight_oz: float = Field(gt=0, le=1120)


class AdminVariantStockIn(BaseModel):
    stock: int | None = Field(default=None, ge=0)
    delta: int | None = Field(default=None, ge=-100000, le=100000)


class EventIn(BaseModel):
    name: str = Field(pattern=r"^[a-z][a-z0-9_]{1,59}$")
    path: str | None = Field(default=None, max_length=300)
    props: dict[str, Any] = {}


class EventBatchIn(BaseModel):
    anonymous_id: str = Field(min_length=8, max_length=64)
    session_id: str | None = Field(default=None, max_length=64)
    platform: Literal["web", "ios", "android"] = "web"
    events: list[EventIn] = Field(min_length=1, max_length=50)


class CartMergeIn(BaseModel):
    cart_key: str = Field(min_length=8, max_length=100)


class ReorderIn(BaseModel):
    ids: list[int]


def as_utc(value: datetime | None) -> datetime | None:
    """SQLite stores DateTime(timezone=True) as an ISO string and compares lexicographically, so a
    naive value ('...12:00:00') and an aware one ('...12:00:00+00:00') sort inconsistently. Normalising
    every inbound datetime to aware UTC keeps the banner-window comparison in content.live() correct."""
    if value is None: return None
    return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)


class PublishableIn(BaseModel):
    sort: int = 0
    active: bool = True
    starts_at: datetime | None = None
    ends_at: datetime | None = None

    @field_validator("starts_at", "ends_at")
    @classmethod
    def _normalise_window(cls, value: datetime | None) -> datetime | None:
        return as_utc(value)


class PaletteIn(BaseModel):
    bg_hex: str = Field(default="#f1b7c4", pattern=HEX)
    text_hex: str = Field(default="#171214", pattern=HEX)
    accent_hex: str = Field(default="#e53255", pattern=HEX)


class ArtIn(BaseModel):
    image_url: str | None = Field(default=None, max_length=500)
    blurhash: str | None = Field(default=None, max_length=120)
    tone: str | None = Field(default=None, max_length=40)
    shape: str | None = Field(default=None, max_length=40)


class PublishableOut(ORMModel):
    id: int
    slug: str
    sort: int
    active: bool
    starts_at: datetime | None
    ends_at: datetime | None
    bg_hex: str
    text_hex: str
    accent_hex: str


class ArtOut(PublishableOut):
    image_url: str | None
    blurhash: str | None
    tone: str | None
    shape: str | None


class BannerIn(PaletteIn, ArtIn, PublishableIn):
    slug: str = Field(min_length=1, max_length=120)
    placement: str = Field(default="home_hero", max_length=30)
    eyebrow: str | None = Field(default=None, max_length=120)
    headline: str = Field(min_length=1, max_length=200)
    subhead: str | None = Field(default=None, max_length=400)
    campaign_label: str | None = Field(default=None, max_length=80)
    campaign_title: str | None = Field(default=None, max_length=120)
    campaign_note: str | None = Field(default=None, max_length=160)
    cta_label: str | None = Field(default=None, max_length=60)
    cta_route: str | None = Field(default=None, pattern=ROUTE, max_length=300)
    cta_label_2: str | None = Field(default=None, max_length=60)
    cta_route_2: str | None = Field(default=None, pattern=ROUTE, max_length=300)
    duration_ms: int = Field(default=6000, ge=1500, le=60000)


class BannerOut(ArtOut):
    placement: str
    eyebrow: str | None
    headline: str
    subhead: str | None
    campaign_label: str | None
    campaign_title: str | None
    campaign_note: str | None
    cta_label: str | None
    cta_route: str | None
    cta_label_2: str | None
    cta_route_2: str | None
    duration_ms: int


class OfferIn(PaletteIn, ArtIn, PublishableIn):
    slug: str = Field(min_length=1, max_length=120)
    badge: str | None = Field(default=None, max_length=60)
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=400)
    discount_type: Literal["none", "percent", "amount", "shipping", "gift"] = "none"
    discount_value: float = Field(default=0, ge=0)
    code: str | None = Field(default=None, max_length=40)
    terms: str | None = Field(default=None, max_length=400)
    target_route: str | None = Field(default=None, pattern=ROUTE, max_length=300)


class OfferOut(ArtOut):
    badge: str | None
    title: str
    description: str | None
    discount_type: str
    discount_value: float
    code: str | None
    terms: str | None
    target_route: str | None


class AnnouncementIn(PaletteIn, PublishableIn):
    slug: str = Field(min_length=1, max_length=120)
    placement: Literal["bar", "ticker"] = "bar"
    text: str = Field(min_length=1, max_length=240)
    route: str | None = Field(default=None, pattern=ROUTE, max_length=300)


class AnnouncementOut(PublishableOut):
    placement: str
    text: str
    route: str | None


class CategoryIn(PaletteIn, ArtIn, PublishableIn):
    slug: str = Field(min_length=1, max_length=120)
    name: str = Field(min_length=1, max_length=80)
    tagline: str | None = Field(default=None, max_length=200)
    cta_label: str | None = Field(default=None, max_length=60)
    route: str | None = Field(default=None, pattern=ROUTE, max_length=300)


class CategoryOut(ArtOut):
    name: str
    tagline: str | None
    cta_label: str | None
    route: str | None


class BrandIn(PaletteIn, ArtIn, PublishableIn):
    slug: str = Field(min_length=1, max_length=120, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    name: str = Field(min_length=1, max_length=120)
    tagline: str | None = Field(default=None, max_length=200)
    story: str | None = Field(default=None, max_length=5000)
    logo_url: str | None = Field(default=None, max_length=500)
    origin: str | None = Field(default=None, max_length=80)
    website: str | None = Field(default=None, pattern=r"^https?://[^\s]+$", max_length=300)
    # Kali's own label (products made by Kali) rather than a brand Kali stocks.
    is_own: bool = False


class BrandOut(ArtOut):
    name: str
    tagline: str | None
    story: str | None
    logo_url: str | None
    origin: str | None
    website: str | None
    is_own: bool
    # Active products of this brand (filled on the storefront endpoints; 0 in admin lists).
    product_count: int = 0


class JournalArticleIn(PaletteIn, ArtIn, PublishableIn):
    slug: str = Field(min_length=1, max_length=160)
    tag: str | None = Field(default=None, max_length=80)
    title: str = Field(min_length=1, max_length=240)
    excerpt: str | None = Field(default=None, max_length=500)
    body: str | None = None
    author: str | None = Field(default=None, max_length=120)
    read_minutes: int = Field(default=5, ge=1, le=120)
    published_at: datetime | None = None
    is_feature: bool = False

    @field_validator("published_at")
    @classmethod
    def _normalise_published(cls, value: datetime | None) -> datetime | None:
        return as_utc(value)


class JournalCardOut(ArtOut):
    tag: str | None
    title: str
    excerpt: str | None
    author: str | None
    read_minutes: int
    published_at: datetime | None
    is_feature: bool


class JournalArticleOut(JournalCardOut):
    body: str | None


class StoreIn(PaletteIn, ArtIn, PublishableIn):
    slug: str = Field(min_length=1, max_length=120)
    city: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=120)
    address: str = Field(min_length=1, max_length=240)
    hours: str | None = Field(default=None, max_length=160)
    phone: str | None = Field(default=None, max_length=40)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    directions_url: str | None = Field(default=None, pattern=ROUTE, max_length=500)


class StoreOut(ArtOut):
    city: str
    name: str
    address: str
    hours: str | None
    phone: str | None
    lat: float | None
    lng: float | None
    directions_url: str | None


class FaqIn(PublishableIn):
    slug: str = Field(min_length=1, max_length=160)
    question: str = Field(min_length=1, max_length=300)
    answer: str = Field(min_length=1)
    topic: str = Field(default="General", max_length=60)


class FaqOut(ORMModel):
    id: int
    slug: str
    sort: int
    active: bool
    question: str
    answer: str
    topic: str
    starts_at: datetime | None = None
    ends_at: datetime | None = None


class PageSection(BaseModel):
    title: str = Field(max_length=200)
    body: str = Field(max_length=4000)
    eyebrow: str | None = Field(default=None, max_length=120)
    value: str | None = Field(default=None, max_length=120)


class ContentPageIn(PaletteIn, ArtIn, PublishableIn):
    slug: str = Field(min_length=1, max_length=160)
    eyebrow: str | None = Field(default=None, max_length=160)
    title: str = Field(min_length=1, max_length=240)
    intro: str | None = Field(default=None, max_length=600)
    body: str | None = None
    sections: list[PageSection] = []


class ContentPageCardOut(ORMModel):
    id: int
    slug: str
    title: str
    eyebrow: str | None
    sort: int


class ContentPageOut(ArtOut):
    eyebrow: str | None
    title: str
    intro: str | None
    body: str | None
    sections: list[dict]


class MediaOut(ORMModel):
    id: int
    url: str
    filename: str
    content_type: str
    size_bytes: int
    width: int | None
    height: int | None
    blurhash: str | None
    alt: str | None
    created_at: datetime


class ProductImageIn(BaseModel):
    url: str = Field(min_length=1, max_length=500)
    alt: str | None = Field(default=None, max_length=200)
    blurhash: str | None = Field(default=None, max_length=120)
    sort: int = 0


class ProductImageAltIn(BaseModel):
    alt: str | None = Field(default=None, max_length=200)


class SettingIn(BaseModel):
    value: Any = None
    group: str = Field(default="general", max_length=40)


class SettingOut(ORMModel):
    key: str
    value: Any
    group: str
    updated_at: datetime


class RailOut(BaseModel):
    key: str
    eyebrow: str
    title: str
    route: str
    products: list[ProductOut]


class HomeOut(BaseModel):
    banners: list[BannerOut]
    announcements: list[AnnouncementOut]
    ticker: list[AnnouncementOut]
    offers: list[OfferOut]
    categories: list[CategoryOut]
    # Live brands with products, own label first. Clients show a "shop by brand" strip once there are two.
    brands: list[BrandOut] = []
    rails: list[RailOut]
    journal: list[JournalCardOut]
    content_version: int


class ConfigOut(BaseModel):
    theme: dict
    flags: dict
    commerce: dict
    tabs: list[dict]
    nav: dict
    links: dict
    search: dict
    strings: dict
    payments: dict
    shade_finder: dict
    product: dict
    version: dict
    content_version: int
    loyalty: dict = {}
    # The store's ad pixel ids and whether to ask before loading them (marketing.py).
    marketing: dict = {}
    i18n: dict = {}
    currency: dict = {}
    locale: str | None = None
    auth: dict = {}


# --- Phase 1 ------------------------------------------------------------------------------------------

SKIN_TONES = ("fair", "light", "medium", "tan", "deep", "rich")
SKIN_TYPES = ("dry", "oily", "combination", "normal", "sensitive")
RETURN_REASONS = ("wrong_shade", "damaged", "not_as_described", "reaction", "changed_mind", "other")
SkinTone = Literal["fair", "light", "medium", "tan", "deep", "rich"]
SkinType = Literal["dry", "oily", "combination", "normal", "sensitive"]


class CodeIn(BaseModel):
    code: str = Field(min_length=2, max_length=40)


class AdminDiscountIn(BaseModel):
    code: str = Field(min_length=3, max_length=40, pattern=r"^[A-Za-z0-9\-]+$")
    description: str | None = Field(default=None, max_length=200)
    kind: Literal["percent", "amount", "free_shipping"]
    # percent: 1-100. amount: dollars off. free_shipping: ignored.
    value: float = Field(default=0, ge=0)
    min_subtotal: float = Field(default=0, ge=0)
    category: str | None = Field(default=None, min_length=1, max_length=40)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    usage_limit: int | None = Field(default=None, ge=1)
    per_customer_limit: int | None = Field(default=None, ge=1)
    active: bool = True

    @field_validator("starts_at", "ends_at")
    @classmethod
    def _utc(cls, value: datetime | None) -> datetime | None:
        return as_utc(value)

    @field_validator("value")
    @classmethod
    def _percent_range(cls, value: float, info) -> float:
        if info.data.get("kind") == "percent" and not 1 <= value <= 100: raise ValueError("percent must be between 1 and 100")
        return value


class DiscountOut(BaseModel):
    id: int
    code: str
    description: str | None
    kind: str
    value: float
    min_subtotal: float
    category: str | None
    starts_at: datetime | None
    ends_at: datetime | None
    usage_limit: int | None
    per_customer_limit: int | None
    used_count: int
    active: bool
    # Full-size credit only: the products it counts toward and whose it is.
    product_ids: list[int] = []
    owner_email: str | None = None


class AdminGiftCardIn(BaseModel):
    amount: float = Field(gt=0, le=10_000_000)
    recipient_email: EmailStr | None = None
    note: str | None = Field(default=None, max_length=300)
    expires_at: datetime | None = None
    send_email: bool = True


class GiftCardOut(BaseModel):
    id: int
    code: str
    initial: float
    balance: float
    recipient_email: str | None
    note: str | None
    expires_at: datetime | None
    active: bool
    created_at: datetime
    # "admin", or bought in the store: "digital" / "physical" (with the order and the people on it).
    format: str = "admin"
    order_number: str | None = None
    purchaser_email: str | None = None
    recipient_name: str | None = None
    sender_name: str | None = None
    message: str | None = None
    delivered_at: datetime | None = None


class GiftCardBalanceOut(BaseModel):
    code: str
    balance: float
    expires_at: datetime | None
    usable: bool


class ReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    title: str = Field(min_length=2, max_length=120)
    body: str = Field(min_length=20, max_length=4000)
    shade_hex: str | None = Field(default=None, pattern=HEX)
    skin_tone: SkinTone | None = None
    skin_type: SkinType | None = None
    photo_urls: list[str] = Field(default=[], max_length=4)


class ReviewOut(BaseModel):
    id: int
    author_name: str
    rating: int
    title: str
    body: str
    shade_hex: str | None
    shade_name: str | None = None
    skin_tone: str | None
    skin_type: str | None
    verified_purchase: bool
    helpful_count: int
    reply: str | None
    created_at: datetime
    photos: list[str] = []


class ReviewSummary(BaseModel):
    average: float
    count: int
    distribution: dict[str, int]
    with_photos: int
    skin_tones: dict[str, int]


class ReviewPage(BaseModel):
    items: list[ReviewOut]
    page: int
    pages: int
    total: int
    summary: ReviewSummary
    # Whether the signed-in viewer may write one, and why not when they may not.
    can_review: bool = False
    review_block_reason: str | None = None


class AdminReviewOut(ReviewOut):
    status: str
    product_id: int
    product_name: str
    user_id: int


class AdminReviewUpdate(BaseModel):
    status: Literal["pending", "approved", "rejected"]
    reply: str | None = Field(default=None, max_length=2000)


class ProfileUpdate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr | None = None
    # Required when changing the email address.
    current_password: str | None = None


class PasswordChangeIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class AddressIn(Address):
    label: str | None = Field(default=None, max_length=40)
    phone: str | None = Field(default=None, max_length=40)
    is_default: bool = False


class AddressOut(ORMModel):
    id: int
    label: str | None
    first_name: str
    last_name: str
    address: str
    apartment: str | None
    city: str
    region: str
    postal_code: str
    country: str
    phone: str | None
    is_default: bool


class ReturnItemIn(BaseModel):
    order_item_id: int
    quantity: int = Field(ge=1, le=20)
    reason: Literal["wrong_shade", "damaged", "not_as_described", "reaction", "changed_mind", "other"]


class ReturnIn(BaseModel):
    order_number: str = Field(min_length=4, max_length=40)
    # Guests prove ownership with the email or the phone number the order was placed with; signed-in owners may omit it.
    email: str | None = Field(default=None, max_length=255)
    items: list[ReturnItemIn] = Field(min_length=1, max_length=30)
    notes: str | None = Field(default=None, max_length=2000)


class ReturnItemOut(BaseModel):
    order_item_id: int
    product_name: str
    shade: str
    quantity: int
    reason: str


class ReturnOut(BaseModel):
    number: str
    order_number: str
    email: str
    status: str
    notes: str | None
    resolution_note: str | None
    refund: float | None
    created_at: datetime
    items: list[ReturnItemOut]
    # Whether returned units have been put back into stock, and how the refund was paid
    # (comma-separated: a Stripe refund id, "gift-card", "manual", "manual-card").
    restocked: bool = False
    refund_reference: str | None = None


class AdminReturnUpdate(BaseModel):
    status: Literal["requested", "approved", "rejected", "received", "refunded", "cancelled"]
    resolution_note: str | None = Field(default=None, max_length=2000)
    # Only for status=refunded. Defaults to the value of the returned items.
    refund_amount: float | None = Field(default=None, ge=0)
    # Only for status=received or refunded: put the items back into sellable stock.
    restock: bool = False


class StockAlertIn(BaseModel):
    variant_id: int
    email: EmailStr


# --- Phase 3: Shade Passport, avoid list, advisor ------------------------------------------------------

Depth = Literal["fair", "light", "medium", "tan", "deep", "rich"]
Undertone = Literal["cool", "neutral", "warm", "olive"]


class BeautyMatchIn(BaseModel):
    skin_hex: str | None = Field(default=None, pattern=HEX)
    depth: Depth | None = None
    undertone: Undertone | None = None


class BeautyProfileIn(BeautyMatchIn):
    skin_type: Literal["dry", "oily", "combination", "normal", "sensitive"] | None = None
    concerns: list[Literal["redness", "dullness", "texture", "dark_spots", "fine_lines", "breakouts", "dehydration"]] = Field(default=[], max_length=7)
    avoid: list[str] = Field(default=[], max_length=20)
    finish: Literal["matte", "satin", "natural", "dewy"] | None = None
    source: Literal["selfie", "quiz", "manual"] = "manual"
    confidence: float | None = Field(default=None, ge=0, le=1)


class AdvisorTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)
    # Slugs the advisor recommended on this assistant turn, so the next request keeps that context.
    products: list[str] = Field(default=[], max_length=8)


class AdvisorIn(BaseModel):
    messages: list[AdvisorTurn] = Field(min_length=1, max_length=24)
    # Guests send their locally stored Passport; signed-in shoppers' saved profile takes precedence.
    profile: BeautyProfileIn | None = None
    # The product page the shopper is on, if any.
    context_slug: str | None = Field(default=None, max_length=160)


# --- Phase 4: loyalty, push, recovery, rituals -----------------------------------------------------

class AdminPointsIn(BaseModel):
    delta: int = Field(ge=-100000, le=100000)
    note: str = Field(min_length=2, max_length=200)


class CartPointsIn(BaseModel):
    points: int = Field(ge=0, le=1000000)


class CartEmailIn(BaseModel):
    email: EmailStr


class CartRestoreIn(BaseModel):
    token: str = Field(min_length=10, max_length=64)


class DeviceIn(BaseModel):
    token: str = Field(min_length=10, max_length=200, pattern=r"^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$")
    platform: Literal["ios", "android"]


class NotificationPrefsIn(BaseModel):
    orders: bool = True
    back_in_stock: bool = True
    rituals: bool = True
    offers: bool = True


class RitualActionIn(BaseModel):
    action: Literal["snooze", "dismissed", "reordered"]
    days: int | None = Field(default=None, ge=1, le=120)


class InboxReadIn(BaseModel):
    ids: list[int] = Field(default=[], max_length=200)
    all: bool = False


class BroadcastIn(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    body: str = Field(min_length=2, max_length=400)
    route: str | None = Field(default=None, pattern=ROUTE, max_length=300)
    image_url: str | None = Field(default=None, max_length=500)
    push: bool = True
