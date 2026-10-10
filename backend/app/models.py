from datetime import date, datetime, timezone

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, Float, ForeignKey, Integer, JSON, String, Text, UniqueConstraint, false, select
from sqlalchemy.orm import Mapped, mapped_column, object_session, relationship

from .database import Base
from .money import to_amount, to_cents


def now() -> datetime:
    return datetime.now(timezone.utc)


class Palette:
    bg_hex: Mapped[str] = mapped_column(String(9), default="#f1b7c4")
    text_hex: Mapped[str] = mapped_column(String(9), default="#171214")
    accent_hex: Mapped[str] = mapped_column(String(9), default="#e53255")


class Art:
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    blurhash: Mapped[str | None] = mapped_column(String(120), nullable=True)
    tone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    shape: Mapped[str | None] = mapped_column(String(40), nullable=True)


class Publishable:
    sort: Mapped[int] = mapped_column(Integer, default=0, index=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    # Google's stable account id ("sub") once the shopper has signed in with Google. Accounts created that way
    # get an unguessable random password; "Forgot password" sets a real one.
    google_sub: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True, index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    # Shade Passport: skin colour (hex + Lab), depth, undertone, skin type, concerns, avoid list.
    beauty_profile: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    referral_code: Mapped[str | None] = mapped_column(String(20), unique=True, nullable=True, index=True)
    referred_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    # Which notifications the shopper wants: orders, back_in_stock, rituals, offers (all default on).
    notification_prefs: Mapped[dict | None] = mapped_column(JSON, nullable=True)


class GoogleBrowserSession(Base):
    """Short-lived, PKCE-bound requests. No customer or Google bearer tokens are stored."""
    __tablename__ = "google_browser_sessions"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    device_challenge: Mapped[str] = mapped_column(String(43))
    oauth_verifier: Mapped[str] = mapped_column(String(128))
    nonce: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[int] = mapped_column(Integer, index=True)
    phase: Mapped[str] = mapped_column(String(16), default="pending")
    handoff_hash: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    claims: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    referral_code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # Preserve the originating storefront's Google callback during a domain migration.
    callback_origin: Mapped[str | None] = mapped_column(String(255), nullable=True)


class Product(Base):
    __tablename__ = "products"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(Text)
    product_type: Mapped[str] = mapped_column(String(180))
    price_cents: Mapped[int] = mapped_column(Integer)
    old_price_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    badge: Mapped[str | None] = mapped_column(String(80), nullable=True)
    tone: Mapped[str] = mapped_column(String(40))
    shape: Mapped[str] = mapped_column(String(40))
    category: Mapped[str] = mapped_column(String(40), index=True)
    # Who makes it: Kali's own label or another brand Kali stocks (Content > Brands). New products default to
    # the own label; NULL only if an admin deliberately clears it.
    brand_id: Mapped[int | None] = mapped_column(ForeignKey("brands.id"), nullable=True, index=True)
    brand: Mapped["Brand | None"] = relationship(lazy="selectin")
    # "product" for everything in the catalog. "gift_card" and "membership" are the store's own system products
    # (purchases.py): never listed (kept inactive), bought through their own pages, fulfilled when paid.
    kind: Mapped[str] = mapped_column(String(20), default="product", server_default="product", index=True)
    # What it is worn as, for bags and jewellery: "bag", "necklace", "earrings", "ring", "bracelet", "anklet",
    # "headpiece" or "jewellery_set" (catalog.WEAR_TYPES). NULL for beauty products. It switches on the AI
    # try-on (ai_tryon.py) and tells the clients to show details instead of ingredients.
    wear_type: Mapped[str | None] = mapped_column(String(30), nullable=True, index=True)
    # Free-form details shown on the product page: [{"label": "Material", "value": "Vegan leather"}, ...].
    specs: Mapped[list] = mapped_column(JSON, default=list, server_default="[]")
    # Skincare: its place in a routine (skin.STEPS: cleanse, prep, treat, moisturise, protect...). NULL lets the
    # Skin Check read it from the product's name and type.
    routine_step: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # Period after opening: how many months it stays good once opened (the open-jar symbol on the pack). With the
    # day a shopper opened their unit it gives a use-by date (authenticity.py).
    pao_months: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Minis and discovery sets (minis.py). A mini names its full size; a set lists the product ids inside it;
    # either may earn credit toward the full size when bought.
    mini_of_id: Mapped[int | None] = mapped_column(ForeignKey("products.id"), nullable=True, index=True)
    contains: Mapped[list] = mapped_column(JSON, default=list, server_default="[]")
    credit_cents: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    ingredients: Mapped[list] = mapped_column(JSON, default=list)
    # Search facets. `finish` is one of matte/satin/natural/dewy/sheer/shimmer; `skin_types` and
    # `tags` (vegan, fragrance-free, spf, ...) are lists of lowercase slugs.
    finish: Mapped[str | None] = mapped_column(String(30), nullable=True, index=True)
    skin_types: Mapped[list] = mapped_column(JSON, default=list)
    tags: Mapped[list] = mapped_column(JSON, default=list)
    # Roughly how long one unit lasts in daily use; drives Ritual replenish reminders. NULL = no reminder.
    replenish_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Set once a new product has been announced to shoppers; existing catalog rows are pre-marked.
    announced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_new: Mapped[bool] = mapped_column(Boolean, default=False)
    is_bestseller: Mapped[bool] = mapped_column(Boolean, default=False)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    blurhash: Mapped[str | None] = mapped_column(String(120), nullable=True)
    subtitle: Mapped[str | None] = mapped_column(String(240), nullable=True)
    what_it_does: Mapped[str | None] = mapped_column(Text, nullable=True)
    how_to_use: Mapped[str | None] = mapped_column(Text, nullable=True)
    rating: Mapped[float] = mapped_column(Float, default=0.0)
    review_count: Mapped[int] = mapped_column(Integer, default=0)
    sort: Mapped[int] = mapped_column(Integer, default=0, index=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    images: Mapped[list["ProductImage"]] = relationship(order_by="ProductImage.sort", cascade="all, delete-orphan", lazy="selectin")
    variants: Mapped[list["ProductVariant"]] = relationship(order_by="(ProductVariant.sort, ProductVariant.id)", cascade="all, delete-orphan",
                                                            lazy="selectin", back_populates="product")

    # Decimal views over the cent columns, so schemas and callers keep reading `price` in dollars.
    @property
    def price(self) -> float:
        return to_amount(self.price_cents)

    @price.setter
    def price(self, value: float) -> None:
        self.price_cents = to_cents(value)

    @property
    def old_price(self) -> float | None:
        return to_amount(self.old_price_cents)

    @old_price.setter
    def old_price(self, value: float | None) -> None:
        self.old_price_cents = to_cents(value)

    @property
    def credit(self) -> float:
        return to_amount(self.credit_cents or 0)

    @credit.setter
    def credit(self, value: float | None) -> None:
        self.credit_cents = to_cents(value or 0) or 0

    @property
    def mini_of(self) -> dict | None:
        """The full size this is a mini of, while that product is on sale."""
        session = object_session(self)
        parent = session.get(Product, self.mini_of_id) if session and self.mini_of_id else None
        return as_ref(parent) if parent is not None and parent.active else None

    @property
    def mini(self) -> dict | None:
        """This product's mini, when one is on sale. All minis are read once per session, not once per product."""
        session = object_session(self)
        if session is None or self.mini_of_id or self.id is None: return None
        cache = session.info.get("minis_by_parent")
        if cache is None:
            cache = {}
            for row in session.scalars(select(Product).where(Product.mini_of_id.is_not(None), Product.active.is_(True)).order_by(Product.id)).all():
                cache.setdefault(row.mini_of_id, row)
            session.info["minis_by_parent"] = cache
        row = cache.get(self.id)
        return as_ref(row) if row is not None else None

    @property
    def set_items(self) -> list[dict]:
        """What is inside a discovery set, in the order the admin listed it."""
        ids = [value for value in (self.contains or []) if isinstance(value, int)]
        session = object_session(self)
        if session is None or not ids: return []
        rows = {row.id: row for row in session.scalars(select(Product).where(Product.id.in_(ids))).all()}
        return [as_ref(rows[value]) for value in ids if value in rows]

    # Stock and shades live on variants. These derived views keep the original API shape:
    # `shades` / `shade_names` are the active shade variants in order, `stock` is their total.
    @property
    def gallery(self) -> list[str]:
        """The first few gallery images in order (product cards swap to the second on hover)."""
        return [image.url for image in self.images[:4]]

    @property
    def live_variants(self) -> list["ProductVariant"]:
        return [variant for variant in self.variants if variant.active]

    @property
    def shades(self) -> list[str]:
        return [variant.shade_hex for variant in self.live_variants if variant.shade_hex]

    @property
    def shade_names(self) -> list[str]:
        return [variant.name for variant in self.live_variants if variant.shade_hex]

    @property
    def stock(self) -> int:
        return sum(max(variant.stock, 0) for variant in self.live_variants)


def as_ref(product: "Product") -> dict:
    """A product in brief, for links between products (a mini and its full size, what is inside a set)."""
    return {"id": product.id, "slug": product.slug, "name": product.name, "product_type": product.product_type, "price": product.price,
            "image_url": product.image_url, "credit": to_amount(product.credit_cents or 0), "active": product.active}


class ProductVariant(Base):
    """One purchasable unit: a shade of a product, or the single default unit of a shadeless one.

    Stock, SKU and an optional price override are tracked here, so one shade selling out no
    longer hides behind the rest of the product's stock."""
    __tablename__ = "product_variants"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    sku: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    barcode: Mapped[str | None] = mapped_column(String(64), unique=True, index=True, nullable=True)
    name: Mapped[str] = mapped_column(String(80))
    # NULL for the default variant of a product without shades.
    shade_hex: Mapped[str | None] = mapped_column(String(9), nullable=True)
    stock: Mapped[int] = mapped_column(Integer, default=0)
    price_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    sort: Mapped[int] = mapped_column(Integer, default=0)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    product: Mapped[Product] = relationship(back_populates="variants")

    @property
    def unit_price_cents(self) -> int:
        return self.price_cents if self.price_cents is not None else self.product.price_cents

    @property
    def price(self) -> float:
        return to_amount(self.unit_price_cents)

    @property
    def price_override(self) -> float | None:
        return to_amount(self.price_cents)

    @property
    def available(self) -> bool:
        return self.active and self.stock > 0


class Branch(Base):
    """A physical branch; the fixed main branch also supplies online orders."""
    __tablename__ = "branches"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    address: Mapped[str | None] = mapped_column(String(300), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_online_source: Mapped[bool] = mapped_column(Boolean, default=False)
    pos_operations_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class StaffRole(Base):
    """Owner-managed permission bundle. Legacy `is_admin` users remain unrestricted owners."""
    __tablename__ = "staff_roles"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    permissions: Mapped[list] = mapped_column(JSON, default=list)
    is_builtin: Mapped[bool] = mapped_column(Boolean, default=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class StaffMember(Base):
    """One role per staff account; assigned branches are stored separately."""
    __tablename__ = "staff_members"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    role_id: Mapped[int] = mapped_column(ForeignKey("staff_roles.id"), index=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    role: Mapped[StaffRole] = relationship(lazy="selectin")


class StaffBranch(Base):
    __tablename__ = "staff_branches"
    user_id: Mapped[int] = mapped_column(ForeignKey("staff_members.user_id"), primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"), primary_key=True)


class StaffInvitation(Base):
    """One-use owner-issued invitation; only a SHA-256 token digest is persisted."""
    __tablename__ = "staff_invitations"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    role_id: Mapped[int] = mapped_column(ForeignKey("staff_roles.id"))
    branch_ids: Mapped[list] = mapped_column(JSON)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class InventoryLevel(Base):
    """Physical units at one branch. Main-branch quantity mirrors ProductVariant.stock."""
    __tablename__ = "inventory_levels"
    __table_args__ = (UniqueConstraint("variant_id", "branch_id"), CheckConstraint("quantity >= 0", name="inventory_nonnegative"))
    id: Mapped[int] = mapped_column(primary_key=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey("product_variants.id"), index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"), index=True)
    quantity: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class InventoryMovement(Base):
    """Stock audit; movements for deliberately deleted, never-sold variants are removed with them."""
    __tablename__ = "inventory_movements"
    id: Mapped[int] = mapped_column(primary_key=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey("product_variants.id"), index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"), index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    delta: Mapped[int] = mapped_column(Integer)
    quantity_after: Mapped[int] = mapped_column(Integer)
    reason: Mapped[str] = mapped_column(String(40))
    reference: Mapped[str | None] = mapped_column(String(100), nullable=True)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PosSale(Base):
    """An immutable counter receipt, separate from online/shipping orders."""
    __tablename__ = "pos_sales"
    id: Mapped[int] = mapped_column(primary_key=True)
    number: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    request_key: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    request_fingerprint: Mapped[str | None] = mapped_column(String(64), nullable=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"), index=True)
    branch_name: Mapped[str] = mapped_column(String(120))
    branch_address: Mapped[str | None] = mapped_column(String(300), nullable=True)
    cashier_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    shift_id: Mapped[int | None] = mapped_column(ForeignKey("pos_shifts.id"), nullable=True, index=True)
    payment_method: Mapped[str] = mapped_column(String(20))
    payment_reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    payment_confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    subtotal_cents: Mapped[int] = mapped_column(Integer)
    discount_cents: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    total_cents: Mapped[int] = mapped_column(Integer)
    tendered_cents: Mapped[int] = mapped_column(Integer)
    change_cents: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    items: Mapped[list["PosSaleItem"]] = relationship(cascade="all, delete-orphan")


class PosSaleItem(Base):
    __tablename__ = "pos_sale_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    sale_id: Mapped[int] = mapped_column(ForeignKey("pos_sales.id"), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    variant_id: Mapped[int] = mapped_column(ForeignKey("product_variants.id"))
    product_name: Mapped[str] = mapped_column(String(160))
    variant_name: Mapped[str] = mapped_column(String(80))
    sku: Mapped[str] = mapped_column(String(64))
    barcode: Mapped[str | None] = mapped_column(String(64), nullable=True)
    quantity: Mapped[int] = mapped_column(Integer)
    unit_price_cents: Mapped[int] = mapped_column(Integer)
    line_total_cents: Mapped[int] = mapped_column(Integer)


class PosShift(Base):
    """One cashier's accountable till period at one branch."""
    __tablename__ = "pos_shifts"
    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"), index=True)
    opened_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    closed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    opening_cents: Mapped[int] = mapped_column(Integer)
    counted_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    expected_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    difference_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    opened_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class PosReturn(Base):
    """A partial or full counter refund, distinct from online RMAs."""
    __tablename__ = "pos_returns"
    id: Mapped[int] = mapped_column(primary_key=True)
    number: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    request_key: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    request_fingerprint: Mapped[str] = mapped_column(String(64))
    sale_id: Mapped[int] = mapped_column(ForeignKey("pos_sales.id"), index=True)
    sale_item_id: Mapped[int] = mapped_column(ForeignKey("pos_sale_items.id"), index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"), index=True)
    shift_id: Mapped[int | None] = mapped_column(ForeignKey("pos_shifts.id"), nullable=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    quantity: Mapped[int] = mapped_column(Integer)
    refund_cents: Mapped[int] = mapped_column(Integer)
    refund_method: Mapped[str] = mapped_column(String(20))
    refund_reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    restocked: Mapped[bool] = mapped_column(Boolean)
    reason: Mapped[str] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PosScannerSession(Base):
    """A temporary, branch-bound bridge from one authenticated phone to one web register."""
    __tablename__ = "pos_scanner_sessions"
    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    code_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"), index=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    scanner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[int] = mapped_column(Integer)
    pair_expires_at: Mapped[int] = mapped_column(Integer)
    expires_at: Mapped[int] = mapped_column(Integer)
    last_web_seen: Mapped[int] = mapped_column(Integer)
    closed_at: Mapped[int | None] = mapped_column(Integer, nullable=True)
    events: Mapped[list["PosScannerEvent"]] = relationship(cascade="all, delete-orphan")


class PosScannerEvent(Base):
    """One idempotent scan notification; it is not a sale or stock movement."""
    __tablename__ = "pos_scanner_events"
    __table_args__ = (UniqueConstraint("session_id", "event_key"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("pos_scanner_sessions.id"), index=True)
    event_key: Mapped[str] = mapped_column(String(80))
    scanner_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    item: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[int] = mapped_column(Integer)


class ProductImage(Base):
    __tablename__ = "product_images"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    url: Mapped[str] = mapped_column(String(500))
    alt: Mapped[str | None] = mapped_column(String(200), nullable=True)
    blurhash: Mapped[str | None] = mapped_column(String(120), nullable=True)
    sort: Mapped[int] = mapped_column(Integer, default=0)


class CartItem(Base):
    __tablename__ = "cart_items"
    __table_args__ = (UniqueConstraint("cart_key", "product_id", "shade"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    cart_key: Mapped[str] = mapped_column(String(100), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    variant_id: Mapped[int | None] = mapped_column(ForeignKey("product_variants.id"), nullable=True)
    shade: Mapped[str] = mapped_column(String(80), default="Default")
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    # Gift card lines: format, amount_cents, recipient and message (see purchases.py). NULL for products.
    meta: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    product: Mapped[Product] = relationship()
    variant: Mapped[ProductVariant | None] = relationship()


class WishlistItem(Base):
    __tablename__ = "wishlist_items"
    __table_args__ = (UniqueConstraint("user_id", "product_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    product: Mapped[Product] = relationship()


class Order(Base):
    __tablename__ = "orders"
    id: Mapped[int] = mapped_column(primary_key=True)
    number: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    email: Mapped[str] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(40), default="confirmed")
    shipping_address: Mapped[dict] = mapped_column(JSON)
    payment_method: Mapped[str] = mapped_column(String(40))
    payment_status: Mapped[str] = mapped_column(String(40), default="pending")
    payment_intent_id: Mapped[str | None] = mapped_column(String(120), nullable=True, unique=True)
    shipping_provider_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    tracking_code: Mapped[str | None] = mapped_column(String(120), nullable=True)
    tracking_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    label_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    subtotal_cents: Mapped[int] = mapped_column(Integer)
    shipping_cents: Mapped[int] = mapped_column(Integer)
    tax_cents: Mapped[int] = mapped_column(Integer)
    total_cents: Mapped[int] = mapped_column(Integer)
    # Discount is taken off merchandise before tax. The gift card is tender, applied after tax:
    # amount_due = total - gift_card.
    discount_cents: Mapped[int] = mapped_column(Integer, default=0)
    discount_code: Mapped[str | None] = mapped_column(String(40), nullable=True)
    gift_card_cents: Mapped[int] = mapped_column(Integer, default=0)
    gift_card_id: Mapped[int | None] = mapped_column(ForeignKey("gift_cards.id"), nullable=True)
    # Loyalty points spent on this order and the discount they bought (taken off merchandise before tax).
    points_redeemed: Mapped[int] = mapped_column(Integer, default=0)
    points_discount_cents: Mapped[int] = mapped_column(Integer, default=0)
    # Gift cards and memberships bought on this order: part of the subtotal, but not merchandise (no discount
    # codes, tax or points apply to them).
    extras_cents: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # The VIP member discount, taken off merchandise before tax like a discount code.
    member_discount_cents: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # The shopper's phone, given at checkout (for the courier), and whether they asked for order updates on
    # WhatsApp (whatsapp.py) at that number.
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    whatsapp_opt_in: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    items: Mapped[list["OrderItem"]] = relationship(cascade="all, delete-orphan")

    @property
    def discount(self) -> float:
        return to_amount(self.discount_cents or 0)

    @property
    def gift_card_amount(self) -> float:
        return to_amount(self.gift_card_cents or 0)

    @property
    def amount_due(self) -> float:
        return to_amount(self.total_cents - (self.gift_card_cents or 0))

    @property
    def points_discount(self) -> float:
        return to_amount(self.points_discount_cents or 0)

    @property
    def member_discount(self) -> float:
        return to_amount(self.member_discount_cents or 0)

    @property
    def subtotal(self) -> float:
        return to_amount(self.subtotal_cents)

    @property
    def shipping(self) -> float:
        return to_amount(self.shipping_cents)

    @property
    def tax(self) -> float:
        return to_amount(self.tax_cents)

    @property
    def total(self) -> float:
        return to_amount(self.total_cents)


class OrderItem(Base):
    __tablename__ = "order_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    variant_id: Mapped[int | None] = mapped_column(ForeignKey("product_variants.id"), nullable=True)
    sku: Mapped[str | None] = mapped_column(String(64), nullable=True)
    product_name: Mapped[str] = mapped_column(String(160))
    shade: Mapped[str] = mapped_column(String(80))
    quantity: Mapped[int] = mapped_column(Integer)
    unit_price_cents: Mapped[int] = mapped_column(Integer)
    # Copied from the cart line: {"kind": "gift_card", "format", "recipient_name", ...} or {"kind": "membership"}.
    meta: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    @property
    def unit_price(self) -> float:
        return to_amount(self.unit_price_cents)

    @property
    def kind(self) -> str:
        return str((self.meta or {}).get("kind") or "product")


class ContactMessage(Base):
    __tablename__ = "contact_messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255), index=True)
    subject: Mapped[str] = mapped_column(String(100))
    message: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(30), default="new")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class NewsletterSubscriber(Base):
    __tablename__ = "newsletter_subscribers"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PasswordReset(Base):
    __tablename__ = "password_resets"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class WebhookEvent(Base):
    __tablename__ = "webhook_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    provider: Mapped[str] = mapped_column(String(30))
    event_id: Mapped[str] = mapped_column(String(120), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Banner(Palette, Art, Publishable, Base):
    __tablename__ = "banners"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    placement: Mapped[str] = mapped_column(String(30), default="home_hero", index=True)
    eyebrow: Mapped[str | None] = mapped_column(String(120), nullable=True)
    headline: Mapped[str] = mapped_column(String(200))
    subhead: Mapped[str | None] = mapped_column(String(400), nullable=True)
    cta_label: Mapped[str | None] = mapped_column(String(60), nullable=True)
    cta_route: Mapped[str | None] = mapped_column(String(300), nullable=True)
    cta_label_2: Mapped[str | None] = mapped_column(String(60), nullable=True)
    cta_route_2: Mapped[str | None] = mapped_column(String(300), nullable=True)
    duration_ms: Mapped[int] = mapped_column(Integer, default=6000)


class Offer(Palette, Art, Publishable, Base):
    __tablename__ = "offers"
    id: Mapped[int] = mapped_column(primary_key=True)
    # Set once the offer has been announced to shoppers (inbox + push) after going live.
    announced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    badge: Mapped[str | None] = mapped_column(String(60), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(String(400), nullable=True)
    discount_type: Mapped[str] = mapped_column(String(20), default="none")
    discount_value: Mapped[float] = mapped_column(Float, default=0.0)
    code: Mapped[str | None] = mapped_column(String(40), nullable=True)
    terms: Mapped[str | None] = mapped_column(String(400), nullable=True)
    target_route: Mapped[str | None] = mapped_column(String(300), nullable=True)


class Announcement(Palette, Publishable, Base):
    __tablename__ = "announcements"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    placement: Mapped[str] = mapped_column(String(30), default="bar", index=True)
    text: Mapped[str] = mapped_column(String(240))
    route: Mapped[str | None] = mapped_column(String(300), nullable=True)


class Category(Palette, Art, Publishable, Base):
    __tablename__ = "categories"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(80))
    tagline: Mapped[str | None] = mapped_column(String(200), nullable=True)
    cta_label: Mapped[str | None] = mapped_column(String(60), nullable=True)
    route: Mapped[str | None] = mapped_column(String(300), nullable=True)


class Brand(Palette, Art, Publishable, Base):
    """A brand the store sells: Kali's own label (`is_own`) or another brand it stocks. `image_url` is the brand
    page hero and `logo_url` its mark; the palette colours the brand's tile and page. Hiding a brand (active=false)
    hides its tile and page; its products follow their own `active` flag."""
    __tablename__ = "brands"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    tagline: Mapped[str | None] = mapped_column(String(200), nullable=True)
    story: Mapped[str | None] = mapped_column(Text, nullable=True)
    logo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    origin: Mapped[str | None] = mapped_column(String(80), nullable=True)
    website: Mapped[str | None] = mapped_column(String(300), nullable=True)
    is_own: Mapped[bool] = mapped_column(Boolean, default=False, index=True)


class JournalArticle(Palette, Art, Publishable, Base):
    __tablename__ = "journal_articles"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    tag: Mapped[str | None] = mapped_column(String(80), nullable=True)
    title: Mapped[str] = mapped_column(String(240))
    excerpt: Mapped[str | None] = mapped_column(String(500), nullable=True)
    body: Mapped[str | None] = mapped_column(Text, nullable=True)
    author: Mapped[str | None] = mapped_column(String(120), nullable=True)
    read_minutes: Mapped[int] = mapped_column(Integer, default=5)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_feature: Mapped[bool] = mapped_column(Boolean, default=False)


class Store(Palette, Art, Publishable, Base):
    __tablename__ = "stores"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    city: Mapped[str] = mapped_column(String(80))
    name: Mapped[str] = mapped_column(String(120))
    address: Mapped[str] = mapped_column(String(240))
    hours: Mapped[str | None] = mapped_column(String(160), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    directions_url: Mapped[str | None] = mapped_column(String(500), nullable=True)


class FaqEntry(Publishable, Base):
    __tablename__ = "faq_entries"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    question: Mapped[str] = mapped_column(String(300))
    answer: Mapped[str] = mapped_column(Text)
    topic: Mapped[str] = mapped_column(String(60), default="General", index=True)


class ContentPage(Palette, Art, Publishable, Base):
    __tablename__ = "content_pages"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    eyebrow: Mapped[str | None] = mapped_column(String(160), nullable=True)
    title: Mapped[str] = mapped_column(String(240))
    intro: Mapped[str | None] = mapped_column(String(600), nullable=True)
    body: Mapped[str | None] = mapped_column(Text, nullable=True)
    sections: Mapped[list] = mapped_column(JSON, default=list)


class AppSetting(Base):
    __tablename__ = "app_settings"
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    value: Mapped[dict | list | str | int | float | bool | None] = mapped_column(JSON)
    group: Mapped[str] = mapped_column(String(40), default="general", index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class MediaAsset(Base):
    __tablename__ = "media_assets"
    id: Mapped[int] = mapped_column(primary_key=True)
    url: Mapped[str] = mapped_column(String(500))
    filename: Mapped[str] = mapped_column(String(200))
    content_type: Mapped[str] = mapped_column(String(60))
    size_bytes: Mapped[int] = mapped_column(Integer)
    width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    blurhash: Mapped[str | None] = mapped_column(String(120), nullable=True)
    alt: Mapped[str | None] = mapped_column(String(200), nullable=True)
    uploaded_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AnalyticsEvent(Base):
    """First-party event log. Clients post batches to /events; the server records `purchase` itself
    at checkout so revenue never depends on a client beacon arriving."""
    __tablename__ = "analytics_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(60), index=True)
    anonymous_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    session_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    platform: Mapped[str] = mapped_column(String(20), default="web")
    path: Mapped[str | None] = mapped_column(String(300), nullable=True)
    product_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    order_number: Mapped[str | None] = mapped_column(String(40), nullable=True)
    value_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    props: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)


# --- Phase 1: reviews, promotions, account, returns, stock alerts ------------------------------------

class Review(Base):
    """A customer review. Only `approved` reviews are public and count toward the product rating."""
    __tablename__ = "reviews"
    __table_args__ = (UniqueConstraint("product_id", "user_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    author_name: Mapped[str] = mapped_column(String(80))
    rating: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text)
    shade_hex: Mapped[str | None] = mapped_column(String(9), nullable=True)
    skin_tone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    skin_type: Mapped[str | None] = mapped_column(String(20), nullable=True)
    verified_purchase: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    helpful_count: Mapped[int] = mapped_column(Integer, default=0)
    reply: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    moderated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    photos: Mapped[list["ReviewPhoto"]] = relationship(order_by="ReviewPhoto.sort", cascade="all, delete-orphan", lazy="selectin")
    product: Mapped[Product] = relationship()


class ReviewPhoto(Base):
    __tablename__ = "review_photos"
    id: Mapped[int] = mapped_column(primary_key=True)
    review_id: Mapped[int] = mapped_column(ForeignKey("reviews.id"), index=True)
    url: Mapped[str] = mapped_column(String(500))
    sort: Mapped[int] = mapped_column(Integer, default=0)


class ReviewVote(Base):
    """One helpful vote per voter (user id or anonymous id) per review."""
    __tablename__ = "review_votes"
    __table_args__ = (UniqueConstraint("review_id", "voter_key"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    review_id: Mapped[int] = mapped_column(ForeignKey("reviews.id"), index=True)
    voter_key: Mapped[str] = mapped_column(String(80))


class DiscountCode(Base):
    __tablename__ = "discount_codes"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    description: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # percent: `value` is 1-100. amount: `value` is cents off. free_shipping: `value` unused.
    kind: Mapped[str] = mapped_column(String(20))
    value: Mapped[int] = mapped_column(Integer, default=0)
    min_subtotal_cents: Mapped[int] = mapped_column(Integer, default=0)
    category: Mapped[str | None] = mapped_column(String(40), nullable=True)
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    usage_limit: Mapped[int | None] = mapped_column(Integer, nullable=True)
    per_customer_limit: Mapped[int | None] = mapped_column(Integer, nullable=True)
    used_count: Mapped[int] = mapped_column(Integer, default=0)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    # Credit toward the full size (minis.py): only these products count, only this shopper may spend it, and
    # the order that earned it (so a cancelled order takes its unused credit with it).
    product_ids: Mapped[list | None] = mapped_column(JSON, nullable=True)
    owner_email: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    source_order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id"), nullable=True, index=True)


class GiftCard(Base):
    __tablename__ = "gift_cards"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    initial_cents: Mapped[int] = mapped_column(Integer)
    balance_cents: Mapped[int] = mapped_column(Integer)
    recipient_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    # "admin" (issued in the admin), or bought in the store: "digital" (emailed) or "physical" (printed and shipped).
    # A bought card is created inactive with its order and switched on when the order is paid.
    format: Mapped[str] = mapped_column(String(20), default="admin", server_default="admin")
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id"), nullable=True, index=True)
    purchaser_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    recipient_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    sender_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # When it went live (and, for an e-gift card, was emailed to the recipient).
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Membership(Base):
    """A paid VIP membership period. A shopper is a member while a row is active and `ends_at` is ahead; buying
    again while active extends the period. Rows are never deleted, so the history stays auditable."""
    __tablename__ = "memberships"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    # active | cancelled (refunded or revoked by an admin). Expiry is by date, not status.
    status: Mapped[str] = mapped_column(String(20), default="active", index=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id"), nullable=True, index=True)
    price_cents: Mapped[int] = mapped_column(Integer, default=0)
    # "purchase" or "admin" (granted by the store).
    source: Mapped[str] = mapped_column(String(20), default="purchase")
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AiTryOn(Base):
    """One AI try-on (ai_tryon.py): a shopper's photo plus a bag or piece of jewellery, sent to Leonardo AI, which
    returns a picture of them wearing it. The shopper's photo is never stored; only the result is, under an
    unguessable token, until the cleanup job removes it."""
    __tablename__ = "ai_tryons"
    id: Mapped[int] = mapped_column(primary_key=True)
    token: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    # Guests are counted by their analytics id (or cart key), so the daily limit applies to them too.
    visitor: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    variant_id: Mapped[int | None] = mapped_column(ForeignKey("product_variants.id"), nullable=True)
    # queued -> running -> done | failed
    status: Mapped[str] = mapped_column(String(20), default="queued", index=True)
    result_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    error: Mapped[str | None] = mapped_column(String(300), nullable=True)
    provider_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    credits: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AuthBatch(Base):
    """One production batch of a product for which unit codes were issued (authenticity.py)."""
    __tablename__ = "auth_batches"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    variant_id: Mapped[int | None] = mapped_column(ForeignKey("product_variants.id"), nullable=True)
    # The maker's batch or lot number, as printed on the pack.
    batch_code: Mapped[str] = mapped_column(String(40))
    manufactured_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    expires_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    # "active", or "void" when the store has withdrawn the whole batch (a recall, stolen stock).
    status: Mapped[str] = mapped_column(String(20), default="active")
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AuthCode(Base):
    """The code printed on one unit. How often, and by how many people, it has been checked is what gives a
    copied code away."""
    __tablename__ = "auth_codes"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("auth_batches.id"), index=True)
    batch: Mapped[AuthBatch] = relationship(lazy="joined")
    status: Mapped[str] = mapped_column(String(20), default="active")
    scan_count: Mapped[int] = mapped_column(Integer, default=0)
    first_scanned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_scanned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # The shopper who registered this unit as theirs, and the day they opened it (for its use-by date).
    registered_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    registered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    opened_on: Mapped[date | None] = mapped_column(Date, nullable=True)


class AuthScan(Base):
    """One check of a code, including codes that were never issued (`code_id` NULL, `raw_code` as typed)."""
    __tablename__ = "auth_scans"
    id: Mapped[int] = mapped_column(primary_key=True)
    code_id: Mapped[int | None] = mapped_column(ForeignKey("auth_codes.id"), nullable=True, index=True)
    raw_code: Mapped[str] = mapped_column(String(40), default="")
    # Who checked, as an anonymous visitor id or "user:{id}": people are counted, not checks.
    visitor: Mapped[str | None] = mapped_column(String(100), nullable=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    result: Mapped[str] = mapped_column(String(20), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)


class WhatsAppContact(Base):
    """Someone the store has talked to on WhatsApp (whatsapp.py), keyed by their number as WhatsApp gives it."""
    __tablename__ = "whatsapp_contacts"
    id: Mapped[int] = mapped_column(primary_key=True)
    wa_id: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    # They replied STOP: nothing more is sent until they write START.
    opted_out: Mapped[bool] = mapped_column(Boolean, default=False)
    # Waiting for (or talking to) a person on the team: automatic replies stay quiet.
    needs_human: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    # WhatsApp allows free-form replies only within 24 hours of this.
    last_inbound_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class WhatsAppMessage(Base):
    """One message in or out. `provider_id` is WhatsApp's id: it stops a retried webhook being answered twice and
    ties delivery receipts to what was sent."""
    __tablename__ = "whatsapp_messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    wa_id: Mapped[str] = mapped_column(String(20), index=True)
    direction: Mapped[str] = mapped_column(String(3))  # "in" or "out"
    # text, image, buttons, "template:confirmed" / "template:shipped" / "template:delivered", or the inbound type.
    kind: Mapped[str] = mapped_column(String(30), default="text")
    body: Mapped[str | None] = mapped_column(Text, nullable=True)
    provider_id: Mapped[str | None] = mapped_column(String(160), unique=True, nullable=True)
    # received (inbound); sent -> delivered -> read, or failed (outbound).
    status: Mapped[str] = mapped_column(String(20), default="sent")
    error: Mapped[str | None] = mapped_column(String(300), nullable=True)
    order_number: Mapped[str | None] = mapped_column(String(40), nullable=True)
    # Product slugs shown with this message, so the advisor keeps the thread of what it recommended.
    products: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)


class SkinCheck(Base):
    """One entry in a shopper's skin diary (skin.py). The photo is measured on the shopper's device and never
    sent: only the 0-100 scores per sign, and what the shopper said about their skin, are kept."""
    __tablename__ = "skin_checks"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    # "selfie" (scores measured from a photo) or "quiz" (answers only).
    source: Mapped[str] = mapped_column(String(20), default="selfie")
    skin_type: Mapped[str | None] = mapped_column(String(20), nullable=True)
    concerns: Mapped[list] = mapped_column(JSON, default=list)
    # {"redness": 0-100, "shine": ..., "texture": ..., "dark_spots": ..., "breakouts": ..., "dark_circles": ...}
    scores: Mapped[dict] = mapped_column(JSON, default=dict)
    # How far the photo could be trusted (0-1), and the client's note key about the light.
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    note: Mapped[str | None] = mapped_column(String(60), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)


class CartAdjustment(Base):
    """The discount code and gift card applied to a cart, re-validated every time totals are computed."""
    __tablename__ = "cart_adjustments"
    id: Mapped[int] = mapped_column(primary_key=True)
    cart_key: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    discount_code_id: Mapped[int | None] = mapped_column(ForeignKey("discount_codes.id"), nullable=True)
    gift_card_id: Mapped[int | None] = mapped_column(ForeignKey("gift_cards.id"), nullable=True)
    points: Mapped[int] = mapped_column(Integer, default=0)
    discount_code: Mapped[DiscountCode | None] = relationship()
    gift_card: Mapped[GiftCard | None] = relationship()


class DiscountRedemption(Base):
    __tablename__ = "discount_redemptions"
    id: Mapped[int] = mapped_column(primary_key=True)
    discount_code_id: Mapped[int] = mapped_column(ForeignKey("discount_codes.id"), index=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"))
    email: Mapped[str] = mapped_column(String(255), index=True)
    amount_cents: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class GiftCardTransaction(Base):
    """Ledger of gift-card movements: negative for spend, positive for issue or refund."""
    __tablename__ = "gift_card_transactions"
    id: Mapped[int] = mapped_column(primary_key=True)
    gift_card_id: Mapped[int] = mapped_column(ForeignKey("gift_cards.id"), index=True)
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id"), nullable=True)
    amount_cents: Mapped[int] = mapped_column(Integer)
    note: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class SavedAddress(Base):
    __tablename__ = "saved_addresses"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    label: Mapped[str | None] = mapped_column(String(40), nullable=True)
    first_name: Mapped[str] = mapped_column(String(80))
    last_name: Mapped[str] = mapped_column(String(80))
    address: Mapped[str] = mapped_column(String(200))
    apartment: Mapped[str | None] = mapped_column(String(120), nullable=True)
    city: Mapped[str] = mapped_column(String(100))
    region: Mapped[str] = mapped_column(String(100))
    postal_code: Mapped[str] = mapped_column(String(20))
    country: Mapped[str] = mapped_column(String(2))
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ReturnRequest(Base):
    __tablename__ = "return_requests"
    id: Mapped[int] = mapped_column(primary_key=True)
    number: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    # requested -> approved -> received -> refunded, or rejected / cancelled.
    status: Mapped[str] = mapped_column(String(20), default="requested", index=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolution_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    refund_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    refund_reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    restocked: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)
    items: Mapped[list["ReturnItem"]] = relationship(cascade="all, delete-orphan", lazy="selectin")
    order: Mapped[Order] = relationship()


class ReturnItem(Base):
    __tablename__ = "return_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    return_id: Mapped[int] = mapped_column(ForeignKey("return_requests.id"), index=True)
    order_item_id: Mapped[int] = mapped_column(ForeignKey("order_items.id"))
    quantity: Mapped[int] = mapped_column(Integer)
    reason: Mapped[str] = mapped_column(String(40))
    order_item: Mapped[OrderItem] = relationship(lazy="selectin")


class StockAlert(Base):
    __tablename__ = "stock_alerts"
    id: Mapped[int] = mapped_column(primary_key=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey("product_variants.id"), index=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    variant: Mapped[ProductVariant] = relationship()


class AdminAction(Base):
    """Audit trail: one row per admin write (POST/PUT/PATCH/DELETE under /admin), whoever made it --
    the dashboard, the MCP server or a script -- recorded by middleware in app/main.py."""
    __tablename__ = "admin_actions"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    method: Mapped[str] = mapped_column(String(10))
    path: Mapped[str] = mapped_column(String(300))
    status_code: Mapped[int] = mapped_column(Integer)
    source: Mapped[str | None] = mapped_column(String(40), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)


# --- Phase 4: loyalty, referrals, push, cart recovery, rituals ----------------------------------------

class PointsTransaction(Base):
    """Loyalty ledger. `pending` points (earned on an order not yet delivered) do not count toward the
    spendable balance; they become `available` on delivery and are reversed if the order is cancelled."""
    __tablename__ = "points_transactions"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    delta: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default="available", index=True)
    reason: Mapped[str] = mapped_column(String(40))
    note: Mapped[str | None] = mapped_column(String(200), nullable=True)
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id"), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Referral(Base):
    __tablename__ = "referrals"
    id: Mapped[int] = mapped_column(primary_key=True)
    referrer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    referee_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True)
    status: Mapped[str] = mapped_column(String(20), default="pending")
    welcome_code: Mapped[str | None] = mapped_column(String(40), nullable=True)
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    rewarded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class DeviceToken(Base):
    """An Expo push token for one app install. Guests can register too; signing in attaches the user."""
    __tablename__ = "device_tokens"
    id: Mapped[int] = mapped_column(primary_key=True)
    token: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    platform: Mapped[str] = mapped_column(String(20))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class CartMeta(Base):
    """Activity and recovery state for a bag: when it last changed, who it belongs to, and reminders sent."""
    __tablename__ = "cart_meta"
    id: Mapped[int] = mapped_column(primary_key=True)
    cart_key: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    reminders_sent: Mapped[int] = mapped_column(Integer, default=0)
    last_reminded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    recovered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    restore_token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    opted_out: Mapped[bool] = mapped_column(Boolean, default=False)


class RitualReminder(Base):
    """A replenish reminder: "you bought this N days ago; it is probably running low"."""
    __tablename__ = "ritual_reminders"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    variant_id: Mapped[int | None] = mapped_column(ForeignKey("product_variants.id"), nullable=True)
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id"), nullable=True)
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    # scheduled -> sent -> (reordered | dismissed); snoozing moves due_at and returns to scheduled.
    status: Mapped[str] = mapped_column(String(20), default="scheduled", index=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    product: Mapped[Product] = relationship()
    variant: Mapped[ProductVariant | None] = relationship()


class UserNotification(Base):
    """An inbox message. `user_id` NULL means a broadcast every shopper sees (new offer, new product,
    admin announcement); otherwise it is personal (welcome, order update, reminder)."""
    __tablename__ = "user_notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    kind: Mapped[str] = mapped_column(String(30), index=True)
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(String(400))
    route: Mapped[str | None] = mapped_column(String(300), nullable=True)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    source: Mapped[str] = mapped_column(String(20), default="auto")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    pushed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    recipients: Mapped[int] = mapped_column(Integer, default=0)


class NotificationRead(Base):
    """Per-shopper read state for broadcast notifications (personal ones use `read_at`)."""
    __tablename__ = "notification_reads"
    __table_args__ = (UniqueConstraint("user_id", "notification_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    notification_id: Mapped[int] = mapped_column(ForeignKey("user_notifications.id"), index=True)
