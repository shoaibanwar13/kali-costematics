"""Admin reads and edits the original admin routes did not cover: customers, the contact inbox,
newsletter subscribers, a single product in full, and partial product edits.

The product PATCH exists because PUT /admin/products/{id} is a full replacement that also reconciles
variants: any caller (the admin MCP server in particular) that sends a partial or stale body would
retire shades or reset stock. PATCH touches only the scalar fields it is given and never variants."""
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response
from pydantic import AliasChoices, BaseModel, EmailStr, Field
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from .content import bump_version
from .database import get_db
from .models import Brand, ContactMessage, NewsletterSubscriber, Order, Product, ProductVariant, StaffMember, User
from .money import to_amount, to_cents
from .schemas import HEX, BrandRefOut, ORMModel, OrderOut, ProductDetailOut, RoutineStep, Spec, VariantOut, WearType
from .security import admin_user

admin_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]
Admin = Annotated[User, Depends(admin_user)]
ORDER_STATUSES = ("confirmed", "processing", "shipped", "delivered", "cancelled", "refunded")


class AdminVariantOut(VariantOut):
    active: bool
    sort: int


class AdminProductOut(ProductDetailOut):
    sort: int
    active: bool
    finish: str | None = None
    skin_types: list[str] = []
    tags: list[str] = []
    # Every variant, retired ones included; `variants` (inherited) stays the live list.
    all_variants: list[AdminVariantOut] = Field(default=[], validation_alias=AliasChoices("variants"))


class AdminProductPatch(BaseModel):
    slug: str | None = Field(default=None, min_length=1, max_length=160)
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = None
    product_type: str | None = Field(default=None, max_length=180)
    price: float | None = Field(default=None, gt=0)
    old_price: float | None = Field(default=None, ge=0)
    badge: str | None = Field(default=None, max_length=80)
    tone: str | None = Field(default=None, max_length=40)
    shape: str | None = Field(default=None, max_length=40)
    category: str | None = Field(default=None, min_length=1, max_length=40)
    # A brand id, slug or name from Content > Brands; null removes the brand.
    brand: str | int | None = None
    # Bags and jewellery: what it is worn as (null makes it a beauty product again) and the details table.
    wear_type: WearType | None = None
    specs: list[Spec] | None = Field(default=None, max_length=20)
    # Skincare: its step in a routine (null: worked out from the name).
    routine_step: RoutineStep | None = None
    pao_months: int | None = Field(default=None, ge=1, le=60)
    # Minis and sets: the full size this is a mini of (id or slug; null clears), the products inside a set, and
    # the credit toward the full size that buying it earns.
    mini_of: str | int | None = None
    contains: list[str | int] | None = Field(default=None, max_length=12)
    credit: float | None = Field(default=None, ge=0)
    ingredients: list[str] | None = None
    finish: str | None = Field(default=None, max_length=30)
    skin_types: list[str] | None = None
    tags: list[str] | None = None
    replenish_days: int | None = Field(default=None, ge=7, le=365)
    is_new: bool | None = None
    is_bestseller: bool | None = None
    image_url: str | None = Field(default=None, max_length=500)
    subtitle: str | None = Field(default=None, max_length=240)
    what_it_does: str | None = None
    how_to_use: str | None = None
    rating: float | None = Field(default=None, ge=0, le=5)
    review_count: int | None = Field(default=None, ge=0)
    sort: int | None = None
    active: bool | None = None


# Fields where an explicit null means "clear it"; for the rest null is rejected as meaningless.
NULLABLE_PRODUCT_FIELDS = {"old_price", "badge", "finish", "image_url", "subtitle", "what_it_does", "how_to_use", "replenish_days", "brand", "wear_type", "routine_step", "pao_months", "mini_of"}


class ProductSummaryOut(ORMModel):
    id: int
    slug: str
    name: str
    category: str
    brand: BrandRefOut | None = None
    wear_type: str | None = None
    price: float
    old_price: float | None
    badge: str | None
    active: bool
    is_new: bool
    is_bestseller: bool
    sort: int
    stock: int
    all_variants: list[AdminVariantOut] = Field(default=[], validation_alias=AliasChoices("variants"))


class AdminVariantPatch(BaseModel):
    """Everything but stock, which only moves through PATCH .../stock so a concurrent checkout's
    decrement is never overwritten by a value read a moment earlier."""
    sku: str | None = Field(default=None, min_length=1, max_length=64, pattern=r"^[A-Za-z0-9][A-Za-z0-9\-_.]*$")
    barcode: str | None = Field(default=None, min_length=3, max_length=64, pattern=r"^[A-Za-z0-9][A-Za-z0-9\-_.]*$")
    name: str | None = Field(default=None, min_length=1, max_length=80)
    shade_hex: str | None = Field(default=None, pattern=HEX)
    price: float | None = Field(default=None, gt=0)
    image_url: str | None = Field(default=None, max_length=500)
    sort: int | None = None
    active: bool | None = None


NULLABLE_VARIANT_FIELDS = {"shade_hex", "price", "image_url"}


class CustomerOut(ORMModel):
    id: int
    name: str
    email: EmailStr
    is_active: bool
    is_admin: bool
    created_at: datetime
    order_count: int = 0
    total_spent: float = 0.0


class CustomerDetailOut(CustomerOut):
    orders: list[OrderOut] = []


class CustomerPatch(BaseModel):
    is_active: bool


class ContactMessageOut(ORMModel):
    id: int
    name: str
    email: EmailStr
    subject: str
    message: str
    status: str
    created_at: datetime


class ContactMessagePatch(BaseModel):
    status: Literal["new", "open", "resolved", "spam"]


class SubscriberOut(ORMModel):
    id: int
    email: EmailStr
    active: bool
    created_at: datetime


def set_total(response: Response, db: Session, stmt) -> None:
    """Puts the unpaged row count in X-Total-Count. List bodies stay plain arrays for existing callers."""
    response.headers["X-Total-Count"] = str(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)


def product_or_404(db: Session, product_id: int) -> Product:
    product = db.get(Product, product_id)
    if not product: raise HTTPException(404, "Product not found")
    return product


@admin_router.get("/admin/product-summaries", response_model=list[ProductSummaryOut])
def admin_product_summaries(db: Db, _: Admin, q: str | None = Query(None, max_length=120), category: str | None = None,
                            active: bool | None = None, brand: str | None = Query(None, max_length=120)):
    stmt = select(Product).order_by(Product.sort, Product.id)
    if q: stmt = stmt.where(or_(Product.name.ilike(f"%{q}%"), Product.slug.ilike(f"%{q}%")))
    if category: stmt = stmt.where(Product.category == category)
    # `brand` is a slug, or "none" for products without a brand.
    if brand == "none": stmt = stmt.where(Product.brand_id.is_(None))
    elif brand: stmt = stmt.where(Product.brand_id.in_(select(Brand.id).where(Brand.slug == brand)))
    if active is not None: stmt = stmt.where(Product.active.is_(active))
    return db.scalars(stmt).all()


@admin_router.get("/admin/products/{product_id}", response_model=AdminProductOut)
def admin_product(product_id: int, db: Db, _: Admin):
    return product_or_404(db, product_id)


@admin_router.patch("/admin/products/{product_id}", response_model=AdminProductOut)
def admin_patch_product(product_id: int, data: AdminProductPatch, background: BackgroundTasks, db: Db, _: Admin):
    product = product_or_404(db, product_id)
    changes = data.model_dump(exclude_unset=True)
    if bad := sorted(key for key, value in changes.items() if value is None and key not in NULLABLE_PRODUCT_FIELDS):
        raise HTTPException(422, f"These fields cannot be null: {', '.join(bad)}")
    if changes.get("category"):
        from .catalog import resolve_category
        changes["category"] = resolve_category(db, changes["category"])
    if product.kind != "product" and changes.get("active"):
        from .api import SYSTEM_PRODUCT_ACTIVE
        raise HTTPException(422, SYSTEM_PRODUCT_ACTIVE)
    if "brand" in changes:
        from .catalog import resolve_brand
        value = changes.pop("brand")
        product.brand_id = resolve_brand(db, value).id if value is not None else None
    if "mini_of" in changes or "contains" in changes:
        from .minis import apply_links
        apply_links(db, product, mini_of=changes.pop("mini_of", ...), contains=changes.pop("contains", ...))
    for key, value in changes.items(): setattr(product, key, value)
    bump_version(db)
    try: db.commit()
    except IntegrityError: db.rollback(); raise HTTPException(409, "Slug already exists")
    db.refresh(product)
    if changes.get("active"):  # a hidden product published for the first time is announced once
        from .notifications import announce_soon
        announce_soon(background)
    return product


@admin_router.patch("/admin/variants/{variant_id}", response_model=AdminVariantOut)
def admin_patch_variant(variant_id: int, data: AdminVariantPatch, db: Db, _: Admin):
    variant = db.get(ProductVariant, variant_id)
    if not variant: raise HTTPException(404, "Variant not found")
    changes = data.model_dump(exclude_unset=True)
    if bad := sorted(key for key, value in changes.items() if value is None and key not in NULLABLE_VARIANT_FIELDS):
        raise HTTPException(422, f"These fields cannot be null: {', '.join(bad)}")
    if "price" in changes: variant.price_cents = to_cents(changes.pop("price"))
    if "barcode" in changes: changes["barcode"] = changes["barcode"].strip().upper()
    for key, value in changes.items(): setattr(variant, key, value)
    bump_version(db)
    try: db.commit()
    except IntegrityError: db.rollback(); raise HTTPException(409, "SKU or barcode already exists, or the shade is already used on this product")
    db.refresh(variant); return variant


@admin_router.get("/admin/orders/{number}", response_model=OrderOut)
def admin_order(number: str, db: Db, _: Admin):
    order = db.scalar(select(Order).options(selectinload(Order.items)).where(Order.number == number.upper()))
    if not order: raise HTTPException(404, "Order not found")
    return order


def orders_of(user: User):
    return or_(Order.user_id == user.id, func.lower(Order.email) == user.email.lower())


def with_stats(db: Session, user: User) -> CustomerOut:
    count, spent = db.execute(select(func.count(Order.id), func.coalesce(func.sum(Order.total_cents), 0))
                              .where(orders_of(user), Order.status.not_in(("cancelled", "refunded")))).one()
    return CustomerOut.model_validate(user).model_copy(update={"order_count": count, "total_spent": to_amount(spent)})


@admin_router.get("/admin/customers", response_model=list[CustomerOut])
def admin_customers(db: Db, _: Admin, response: Response, q: str | None = Query(None, max_length=120),
                    limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0)):
    stmt = select(User).order_by(User.created_at.desc(), User.id.desc())
    if q: stmt = stmt.where(or_(User.email.ilike(f"%{q}%"), User.name.ilike(f"%{q}%")))
    set_total(response, db, stmt)
    return [with_stats(db, user) for user in db.scalars(stmt.offset(offset).limit(limit)).all()]


def customer_or_404(db: Session, customer_id: int) -> User:
    user = db.get(User, customer_id)
    if not user: raise HTTPException(404, "Customer not found")
    return user


@admin_router.get("/admin/customers/{customer_id}", response_model=CustomerDetailOut)
def admin_customer(customer_id: int, db: Db, _: Admin):
    user = customer_or_404(db, customer_id)
    orders = db.scalars(select(Order).options(selectinload(Order.items)).where(orders_of(user)).order_by(Order.created_at.desc())).all()
    return CustomerDetailOut(**with_stats(db, user).model_dump(), orders=[OrderOut.model_validate(order) for order in orders])


@admin_router.patch("/admin/customers/{customer_id}", response_model=CustomerOut)
def admin_patch_customer(customer_id: int, data: CustomerPatch, db: Db, admin: Admin):
    user = customer_or_404(db, customer_id)
    if user.id == admin.id and not data.is_active: raise HTTPException(409, "You cannot deactivate your own account")
    if db.get(StaffMember, user.id): raise HTTPException(409, "Staff access is managed on the Staff page")
    user.is_active = data.is_active; db.commit(); db.refresh(user)
    return with_stats(db, user)


@admin_router.get("/admin/messages", response_model=list[ContactMessageOut])
def admin_messages(db: Db, _: Admin, response: Response, status: str | None = Query(None, max_length=30),
                   limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0)):
    stmt = select(ContactMessage).order_by(ContactMessage.created_at.desc(), ContactMessage.id.desc())
    if status: stmt = stmt.where(ContactMessage.status == status)
    set_total(response, db, stmt)
    return db.scalars(stmt.offset(offset).limit(limit)).all()


@admin_router.patch("/admin/messages/{message_id}", response_model=ContactMessageOut)
def admin_patch_message(message_id: int, data: ContactMessagePatch, db: Db, _: Admin):
    row = db.get(ContactMessage, message_id)
    if not row: raise HTTPException(404, "Message not found")
    row.status = data.status; db.commit(); db.refresh(row); return row


@admin_router.get("/admin/subscribers", response_model=list[SubscriberOut])
def admin_subscribers(db: Db, _: Admin, response: Response, active: bool | None = None,
                      limit: int = Query(500, ge=1, le=5000), offset: int = Query(0, ge=0)):
    stmt = select(NewsletterSubscriber).order_by(NewsletterSubscriber.created_at.desc(), NewsletterSubscriber.id.desc())
    if active is not None: stmt = stmt.where(NewsletterSubscriber.active.is_(active))
    set_total(response, db, stmt)
    return db.scalars(stmt.offset(offset).limit(limit)).all()
