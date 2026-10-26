import hashlib
import math
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated

import stripe
from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query, Request
from dataclasses import dataclass

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from . import defaults, emails, loyalty, marketing, minis, promotions, purchases, retention, whatsapp
from .contact import customer_key, matches as matches_contact
from .account import notify_restock, save_checkout_address
from .content import live, setting
from .database import get_db
from .analytics import record_event
from .beauty import clean_avoid, conflicts
from .catalog import own_brand, resolve_brand, resolve_category, resolve_variant, shade_key, sku_for, specs_from_shades, sync_variants, unique_sku
from .inventory import change_stock, ensure_variant_levels, main_branch, reconcile_main_level, take_online_stock
from .rbac import require_online_branch, require_permission
from .models import (CartAdjustment, CartItem, CartMeta, ContactMessage, InventoryLevel, InventoryMovement, JournalArticle, NewsletterSubscriber, Order, OrderItem, PosSaleItem,
                     PasswordReset, Product, ProductVariant, Store, User, WebhookEvent, WishlistItem)
from .money import apply_rate, to_amount, to_cents
from .schemas import (CartEmailIn, CartPointsIn, CartRestoreIn, CodeIn, AdminOrderUpdate, AdminProductIn, AdminVariantIn, AdminVariantStockIn, CartItemIn, CartItemUpdate, CartLine, CartMergeIn, CartOut,
                      CheckoutIn, ContactIn, ForgotPasswordIn, LoginIn, MessageOut, NewsletterIn,
                      OrderOut, PaymentIntentIn, ProductDetailOut, ProductOut, RegisterIn, ResetPasswordIn,
                      ShadeAnswers, ShippingPurchaseIn, ShippingQuoteIn, TokenOut, UserOut, VariantOut)
from .security import admin_user, create_token, current_user, hash_password, optional_user, verify_password
from .services import create_payment_intent, easypost_request, send_email, verify_payment
from .config import get_settings

router = APIRouter()
Db = Annotated[Session, Depends(get_db)]
CartId = Annotated[str, Header(alias="X-Cart-ID")]


def product_or_404(db: Session, product_id: int) -> Product:
    product = db.get(Product, product_id)
    if not product:
        raise HTTPException(404, "Product not found")
    return product


def cart_key_for(key: str, user: User | None) -> str:
    """`user:{id}` keys are server-issued and guessable, so ownership is what gates them -- the
    length floor applies only to client-chosen guest keys, and exists because the header used to
    default to a single shared value that every client without one landed in."""
    if key.startswith("user:"):
        if not user or key != f"user:{user.id}": raise HTTPException(403, "Cart is not yours")
        return key
    if len(key) < 8:
        raise HTTPException(422, "X-Cart-ID must be at least 8 characters")
    return key


# Order numbers: 8 characters from an alphabet without look-alikes (0/O, 1/I/L, U). 30^8 is about
# 6.5e11 combinations, so collisions stay negligible at any realistic volume, unlike the old
# five-digit range that could only ever hold 90,000 orders.
ORDER_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"


def new_order_number(db: Session) -> str:
    while True:
        number = "KALI-" + "".join(secrets.choice(ORDER_ALPHABET) for _ in range(8))
        if not db.scalar(select(Order.id).where(Order.number == number)): return number


def line_variant(row: CartItem) -> ProductVariant | None:
    """The variant a cart row points at. Rows written before variants existed are resolved by shade."""
    if row.variant is not None and row.variant.active: return row.variant
    try: return resolve_variant(row.product, row.shade)
    except HTTPException: return None


@dataclass
class CartState:
    key: str
    rows: list[CartItem]
    variants: list[ProductVariant | None]
    pricing: promotions.Pricing

    # Kept as attributes so callers that predate promotions still read the same names.
    @property
    def subtotal_cents(self) -> int: return self.pricing.subtotal_cents
    @property
    def shipping_cents(self) -> int: return self.pricing.shipping_cents
    @property
    def tax_cents(self) -> int: return self.pricing.tax_cents
    @property
    def total_cents(self) -> int: return self.pricing.total_cents
    @property
    def amount_due_cents(self) -> int: return self.pricing.amount_due_cents

    units: list[int]

    def out(self) -> CartOut:
        lines = []
        for row, variant, unit in zip(self.rows, self.variants, self.units):
            lines.append(CartLine(id=row.id, product=ProductOut.model_validate(row.product), shade=row.shade, quantity=row.quantity,
                                  variant_id=variant.id if variant else None, sku=variant.sku if variant else None,
                                  line_total=to_amount(unit * row.quantity), kind=purchases.line_kind(row), unit_price=to_amount(unit),
                                  gift_card=purchases.gift_card_meta(row.meta)))
        p = self.pricing
        return CartOut(key=self.key, items=lines, subtotal=to_amount(p.subtotal_cents), shipping=to_amount(p.shipping_cents),
                       estimated_tax=to_amount(p.tax_cents), total=to_amount(p.total_cents),
                       free_shipping_remaining=to_amount(p.remaining_cents), discount=to_amount(p.discount_cents),
                       discount_code=p.discount_code, free_shipping=p.free_shipping, gift_card=to_amount(p.gift_card_cents),
                       gift_card_code=p.gift_card_code, amount_due=to_amount(p.amount_due_cents), notices=p.notices,
                       points_redeemed=p.points_redeemed, points_discount=to_amount(p.points_discount_cents), points_notice=p.points_notice,
                       member=p.member, member_discount=to_amount(p.member_discount_cents), extras=to_amount(p.extras_cents),
                       requires_shipping=p.requires_shipping or not self.rows)


def cart_adjustment(db: Session, key: str) -> CartAdjustment | None:
    return db.scalar(select(CartAdjustment).where(CartAdjustment.cart_key == key))


def cart_state(db: Session, key: str, email: str | None = None) -> CartState:
    rows = db.scalars(select(CartItem).options(selectinload(CartItem.product), selectinload(CartItem.variant))
                      .where(CartItem.cart_key == key).order_by(CartItem.id)).all()
    variants = [line_variant(row) for row in rows]
    units = [purchases.line_unit_cents(db, row, variant) for row, variant in zip(rows, variants)]
    # Read from settings so the app's optimistic totals and this calculation can never diverge.
    commerce = setting(db, "commerce", defaults.COMMERCE)
    lines = [promotions.Line(category=row.product.category, unit_cents=unit, quantity=row.quantity, kind=purchases.line_kind(row),
                             ships=not purchases.is_digital(row), product_id=row.product_id) for row, unit in zip(rows, units)]
    adjustment = cart_adjustment(db, key)
    # Points only apply to a signed-in shopper's own bag (`user:{id}`), against their available balance.
    points, available, loyalty_cfg = 0, 0, None
    if adjustment and adjustment.points and key.startswith("user:"):
        user_id = int(key.split(":", 1)[1])
        points, available, loyalty_cfg = adjustment.points, loyalty.balance(db, user_id), loyalty.config(db)
    pricing = promotions.price(db, lines, commerce, adjustment.discount_code if adjustment else None,
                               adjustment.gift_card if adjustment else None, email, points, available, loyalty_cfg,
                               member=purchases.perks_for_bag(db, key, rows),
                               physical_ships_free=bool(purchases.gift_settings(db).get("physical_ships_free", True)))
    return CartState(key=key, rows=list(rows), variants=variants, pricing=pricing, units=units)


def cart_response(db: Session, key: str) -> CartOut:
    return cart_state(db, key).out()


@router.get("/health")
def health():
    return {"status": "ok", "service": "kali-api"}


@router.post("/auth/register", response_model=TokenOut, status_code=201)
def register(data: RegisterIn, background: BackgroundTasks, db: Db):
    email = data.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists")
    user = User(name=data.name.strip(), email=email, password_hash=hash_password(data.password))
    db.add(user)
    db.flush()
    welcome = loyalty.apply_referral(db, user, data.referral_code)
    loyalty.award(db, user.id, "signup")
    from .notifications import welcome as welcome_inbox
    welcome_inbox(db, user, welcome)
    db.commit()
    db.refresh(user)
    background.add_task(send_email, user.email, *emails.welcome(user, welcome))
    return TokenOut(access_token=create_token(user.id), user=UserOut.model_validate(user), welcome_code=welcome, is_new=True)


@router.post("/auth/login", response_model=TokenOut)
def login(data: LoginIn, db: Db):
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Incorrect email or password")
    # A blocked account gets no token (every authenticated route already refuses it; this says so up front).
    if not user.is_active: raise HTTPException(403, "This account has been disabled. Contact us if you think this is a mistake.")
    return TokenOut(access_token=create_token(user.id), user=UserOut.model_validate(user))


@router.get("/auth/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user


@router.post("/auth/forgot-password", response_model=MessageOut)
def forgot_password(data: ForgotPasswordIn, background: BackgroundTasks, db: Db):
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if user:
        raw = secrets.token_urlsafe(32)
        db.add(PasswordReset(user_id=user.id, token_hash=hashlib.sha256(raw.encode()).hexdigest(), expires_at=datetime.now(timezone.utc) + timedelta(minutes=30)))
        db.commit()
        link = f"{get_settings().public_url}/account/reset-password?token={raw}"
        background.add_task(send_email, user.email, *emails.password_reset(link))
    return {"message": "If that account exists, a reset link has been sent."}


@router.post("/auth/reset-password", response_model=MessageOut)
def reset_password(data: ResetPasswordIn, background: BackgroundTasks, db: Db):
    digest = hashlib.sha256(data.token.encode()).hexdigest()
    reset = db.scalar(select(PasswordReset).where(PasswordReset.token_hash == digest, PasswordReset.used_at.is_(None)))
    expiry = reset.expires_at.replace(tzinfo=timezone.utc) if reset and reset.expires_at.tzinfo is None else (reset.expires_at if reset else None)
    if not reset or expiry < datetime.now(timezone.utc):
        raise HTTPException(400, "Reset token is invalid or expired")
    user = db.get(User, reset.user_id); user.password_hash = hash_password(data.password); reset.used_at = datetime.now(timezone.utc)
    db.commit()
    # Security notice: a reset the owner did not make should not go unnoticed.
    background.add_task(send_email, user.email, *emails.password_changed(user))
    return {"message": "Password updated. You can now sign in."}


# GET /products (search, facets, recently viewed) lives in app/search.py.


@router.get("/products/{slug}", response_model=ProductDetailOut)
def product_detail(slug: str, db: Db, avoid: str | None = Query(None, max_length=300)):
    """`avoid=fragrance,silicones` adds `avoid_conflicts` naming which of those the product contains."""
    product = db.scalar(select(Product).where(Product.slug == slug))
    if not product: raise HTTPException(404, "Product not found")
    keys = clean_avoid((avoid or "").split(","))
    if not keys: return product
    return ProductDetailOut.model_validate(product).model_copy(update={"avoid_conflicts": conflicts(product, keys)})


@router.get("/cart", response_model=CartOut)
def get_cart(db: Db, x_cart_id: CartId = "anonymous-cart", user: User | None = Depends(optional_user)):
    return cart_response(db, cart_key_for(x_cart_id, user))


@router.post("/cart/items", response_model=CartOut, status_code=201)
def add_cart_item(data: CartItemIn, db: Db, x_cart_id: CartId = "anonymous-cart", user: User | None = Depends(optional_user)):
    key = cart_key_for(x_cart_id, user)
    product = product_or_404(db, data.product_id)
    if product.kind != "product": raise HTTPException(422, "Choose gift cards and memberships on their own pages.")
    variant = resolve_variant(product, data.shade, data.variant_id)
    shade = shade_key(variant)
    row = db.scalar(select(CartItem).where(CartItem.cart_key == key, CartItem.product_id == data.product_id, CartItem.shade == shade))
    new_quantity = data.quantity + (row.quantity if row else 0)
    if new_quantity > variant.stock:
        raise HTTPException(409, f"{variant.name} is sold out" if variant.stock <= 0 else "Requested quantity exceeds stock")
    if row: row.quantity = new_quantity; row.variant_id = variant.id
    else: db.add(CartItem(cart_key=key, product_id=data.product_id, variant_id=variant.id, shade=shade, quantity=data.quantity))
    retention.touch_cart(db, key, user=user)
    db.commit()
    return cart_response(db, key)


@router.patch("/cart/items/{item_id}", response_model=CartOut)
def update_cart_item(item_id: int, data: CartItemUpdate, db: Db, x_cart_id: CartId = "anonymous-cart", user: User | None = Depends(optional_user)):
    key = cart_key_for(x_cart_id, user)
    row = db.scalar(select(CartItem).where(CartItem.id == item_id, CartItem.cart_key == key))
    if not row: raise HTTPException(404, "Cart item not found")
    if data.quantity == 0: db.delete(row)
    else:
        variant = line_variant(row)
        if not purchases.stock_ok(row, variant, data.quantity):
            raise HTTPException(409, "A membership is bought one at a time" if purchases.line_kind(row) == "membership" else "Requested quantity exceeds stock")
        row.quantity = data.quantity; row.variant_id = variant.id
    retention.touch_cart(db, key, user=user)
    db.commit()
    return cart_response(db, key)


@router.delete("/cart/items/{item_id}", response_model=CartOut)
def remove_cart_item(item_id: int, db: Db, x_cart_id: CartId = "anonymous-cart", user: User | None = Depends(optional_user)):
    key = cart_key_for(x_cart_id, user)
    row = db.scalar(select(CartItem).where(CartItem.id == item_id, CartItem.cart_key == key))
    if not row: raise HTTPException(404, "Cart item not found")
    db.delete(row); retention.touch_cart(db, key, user=user); db.commit()
    return cart_response(db, key)


@router.post("/cart/gift-cards", response_model=CartOut, status_code=201)
def add_gift_card(data: purchases.GiftCardLineIn, db: Db, x_cart_id: CartId = "anonymous-cart", user: User | None = Depends(optional_user)):
    """A gift card for the bag: each call is its own line (its own recipient and message), paid with the order."""
    key = cart_key_for(x_cart_id, user)
    meta = purchases.validate_gift_card_line(db, data)
    product = purchases.system_product(db, "gift_card")
    sku = purchases.SKU_DIGITAL if data.format == "digital" else purchases.SKU_PHYSICAL
    variant = next((v for v in (product.variants if product else []) if v.sku == sku and v.active), None)
    if variant is None: raise HTTPException(422, "Gift cards are not available right now.")
    if data.format == "physical" and data.quantity > variant.stock:
        raise HTTPException(409, "Printed gift cards are sold out right now. An e-gift card arrives in minutes." if variant.stock <= 0
                            else f"Only {variant.stock} printed gift cards are left.")
    db.add(CartItem(cart_key=key, product_id=product.id, variant_id=variant.id, shade=f"gift:{secrets.token_hex(6)}", quantity=data.quantity, meta=meta))
    retention.touch_cart(db, key, user=user)
    db.commit()
    return cart_response(db, key)


@router.post("/cart/membership", response_model=CartOut, status_code=201)
def add_membership(db: Db, x_cart_id: CartId = "anonymous-cart", user: User | None = Depends(optional_user)):
    """The VIP membership for the bag (one per bag; buying while a member extends the membership)."""
    if user is None: raise HTTPException(401, "Sign in to join: the membership belongs to your account.")
    key = cart_key_for(x_cart_id, user)
    if not purchases.membership_settings(db).get("enabled", True): raise HTTPException(422, "The membership is not available right now.")
    product = purchases.system_product(db, "membership")
    variant = next((v for v in (product.variants if product else []) if v.sku == purchases.SKU_VIP and v.active), None)
    if variant is None: raise HTTPException(422, "The membership is not available right now.")
    if not purchases.cart_rows_of_kind(db, key, "membership"):
        db.add(CartItem(cart_key=key, product_id=product.id, variant_id=variant.id, shade="membership", quantity=1, meta={"kind": "membership"}))
        retention.touch_cart(db, key, user=user)
        db.commit()
    return cart_response(db, key)


@router.post("/cart/merge", response_model=CartOut)
def merge_cart(data: CartMergeIn, db: Db, user: User = Depends(current_user)):
    """Moves a guest cart onto the signed-in user's key. The client then reads CartOut.key back and
    sends it as X-Cart-ID from that point on. Explicit rather than implicit, because /checkout takes
    cart_key in the body -- a silent header-level switch would desync the bag shown from the bag ordered."""
    target = f"user:{user.id}"
    # `user:{id}` keys are guessable, so only guest keys can be merged in: another account's key is
    # ignored rather than rejected, and the caller simply gets their own cart back to adopt.
    if data.cart_key == target or data.cart_key.startswith("user:"): return cart_response(db, target)
    existing = {(row.product_id, row.shade): row for row in db.scalars(select(CartItem).where(CartItem.cart_key == target)).all()}
    for row in db.scalars(select(CartItem).options(selectinload(CartItem.product)).where(CartItem.cart_key == data.cart_key)).all():
        match = existing.get((row.product_id, row.shade))
        variant = line_variant(row)
        if match: match.quantity = min(match.quantity + row.quantity, variant.stock if variant else 0, 20) or match.quantity; db.delete(row)
        else: row.cart_key = target; existing[(row.product_id, row.shade)] = row
    guest_codes, own_codes = cart_adjustment(db, data.cart_key), cart_adjustment(db, target)
    if guest_codes and not own_codes: guest_codes.cart_key = target
    elif guest_codes and own_codes:
        own_codes.discount_code_id = own_codes.discount_code_id or guest_codes.discount_code_id
        own_codes.gift_card_id = own_codes.gift_card_id or guest_codes.gift_card_id
        db.delete(guest_codes)
    db.commit()
    return cart_response(db, target)


@router.post("/cart/codes", response_model=CartOut)
def apply_code(data: CodeIn, db: Db, x_cart_id: CartId = "anonymous-cart", user: User | None = Depends(optional_user)):
    """One box for both: a discount code replaces any code already applied, a gift card replaces any card."""
    key = cart_key_for(x_cart_id, user)
    adjustment = cart_adjustment(db, key) or CartAdjustment(cart_key=key)
    discount = promotions.find_discount(db, data.code)
    if discount:
        state = cart_state(db, key, user.email if user else None)
        lines = [promotions.Line(row.product.category, v.unit_price_cents if v else row.product.price_cents, row.quantity, product_id=row.product_id)
                 for row, v in zip(state.rows, state.variants)]
        problem = promotions.discount_problem(db, discount, lines, state.subtotal_cents, user.email if user else None)
        # A minimum-spend miss is kept on the bag (with its notice) so it applies once the bag qualifies.
        if problem and not problem.startswith("Spend "): raise HTTPException(422, problem)
        adjustment.discount_code_id = discount.id
    else:
        card = promotions.find_gift_card(db, data.code)
        if not card: raise HTTPException(404, "That code is not valid")
        problem = promotions.gift_card_problem(card)
        if problem: raise HTTPException(422, problem)
        adjustment.gift_card_id = card.id
    db.add(adjustment); db.commit()
    return cart_state(db, key, user.email if user else None).out()


@router.delete("/cart/discount", response_model=CartOut)
def remove_discount(db: Db, x_cart_id: CartId = "anonymous-cart", user: User | None = Depends(optional_user)):
    key = cart_key_for(x_cart_id, user)
    adjustment = cart_adjustment(db, key)
    if adjustment: adjustment.discount_code_id = None; db.commit()
    return cart_response(db, key)


@router.delete("/cart/gift-card", response_model=CartOut)
def remove_gift_card(db: Db, x_cart_id: CartId = "anonymous-cart", user: User | None = Depends(optional_user)):
    key = cart_key_for(x_cart_id, user)
    adjustment = cart_adjustment(db, key)
    if adjustment: adjustment.gift_card_id = None; db.commit()
    return cart_response(db, key)


@router.post("/cart/points", response_model=CartOut)
def apply_points(data: CartPointsIn, db: Db, user: User = Depends(current_user)):
    """Sets how many loyalty points to spend on the signed-in shopper's bag (0 removes them). The bag
    shows how many actually applied and why fewer, via `points_redeemed` and the pricing notice."""
    key = f"user:{user.id}"
    adjustment = cart_adjustment(db, key) or CartAdjustment(cart_key=key)
    adjustment.points = data.points
    db.add(adjustment); db.commit()
    return cart_response(db, key)


@router.delete("/cart/points", response_model=CartOut)
def remove_points(db: Db, user: User = Depends(current_user)):
    key = f"user:{user.id}"
    adjustment = cart_adjustment(db, key)
    if adjustment: adjustment.points = 0; db.commit()
    return cart_response(db, key)


@router.post("/cart/email", status_code=204)
def cart_email(data: CartEmailIn, db: Db, x_cart_id: CartId = "anonymous-cart", user: User | None = Depends(optional_user)):
    """Checkout step one tells us whose bag this is, so an unfinished checkout can be recovered by email."""
    retention.touch_cart(db, cart_key_for(x_cart_id, user), email=data.email, user=user); db.commit()


@router.post("/cart/restore", response_model=CartOut)
def cart_restore(data: CartRestoreIn, db: Db, x_cart_id: CartId = "anonymous-cart", user: User | None = Depends(optional_user)):
    """The "Return to my bag" link from a reminder email: brings those lines back into the current bag."""
    key = cart_key_for(x_cart_id, user)
    retention.restore_into(db, data.token, key); db.commit()
    return cart_response(db, key)


@router.get("/wishlist", response_model=list[ProductOut])
def wishlist(db: Db, user: User = Depends(current_user)):
    rows = db.scalars(select(WishlistItem).options(selectinload(WishlistItem.product)).where(WishlistItem.user_id == user.id)).all()
    return [row.product for row in rows]


@router.post("/wishlist/{product_id}", response_model=MessageOut, status_code=201)
def add_wishlist(product_id: int, db: Db, user: User = Depends(current_user)):
    product_or_404(db, product_id)
    if not db.scalar(select(WishlistItem).where(WishlistItem.user_id == user.id, WishlistItem.product_id == product_id)):
        db.add(WishlistItem(user_id=user.id, product_id=product_id)); db.commit()
    return {"message": "Added to wishlist"}


@router.delete("/wishlist/{product_id}", response_model=MessageOut)
def remove_wishlist(product_id: int, db: Db, user: User = Depends(current_user)):
    db.execute(delete(WishlistItem).where(WishlistItem.user_id == user.id, WishlistItem.product_id == product_id)); db.commit()
    return {"message": "Removed from wishlist"}


@router.post("/checkout", response_model=OrderOut, status_code=201)
def checkout(data: CheckoutIn, request: Request, background: BackgroundTasks, db: Db, user: User | None = Depends(optional_user)):
    key = cart_key_for(data.cart_key, user)
    # Who is buying, for "once per customer" codes and credit that belongs to someone: the email, else the phone.
    customer = customer_key(data.email, data.phone)
    cart = cart_state(db, key, customer)
    if not cart.rows: raise HTTPException(422, "Cart is empty")
    # A code that stopped applying (expired, limit reached, already used by this email) must not
    # silently change the price the shopper agreed to: stop and let them review.
    if cart.pricing.notices: raise HTTPException(409, cart.pricing.notices[0])
    for row, variant in zip(cart.rows, cart.variants):
        if not purchases.stock_ok(row, variant, row.quantity):
            raise HTTPException(409, f"Insufficient stock for {row.product.name}" + (f" ({variant.name})" if variant and variant.shade_hex else ""))
        if purchases.line_kind(row) == "membership" and user is None: raise HTTPException(401, "Sign in to buy the membership.")
    due = cart.amount_due_cents
    method = "gift_card" if due == 0 else data.payment_method
    if method == "gift_card" and due > 0: raise HTTPException(422, "The gift card does not cover the full total")
    if method == "cod" and not cart.pricing.requires_shipping:
        raise HTTPException(422, "Cash on delivery needs something to deliver. Pay by card for e-gift cards and memberships.")
    if method in ("card", "paypal"):
        if not data.payment_intent_id: raise HTTPException(422, "payment_intent_id is required")
        verify_payment(data.payment_intent_id, due)
    order = Order(number=new_order_number(db), user_id=user.id if user else None, email=(data.email or "").lower(), status="confirmed",
                  shipping_address=data.shipping_address.model_dump(), payment_method=method,
                  payment_status="pending" if method == "cod" else "paid", payment_intent_id=data.payment_intent_id if method != "gift_card" else None,
                  subtotal_cents=cart.subtotal_cents, shipping_cents=cart.shipping_cents, tax_cents=cart.tax_cents, total_cents=cart.total_cents,
                  discount_cents=cart.pricing.discount_cents, discount_code=cart.pricing.discount_code if cart.pricing.discount_id else None,
                  gift_card_cents=cart.pricing.gift_card_cents, gift_card_id=cart.pricing.gift_card_id,
                  points_redeemed=cart.pricing.points_redeemed, points_discount_cents=cart.pricing.points_discount_cents,
                  extras_cents=cart.pricing.extras_cents, member_discount_cents=cart.pricing.member_discount_cents,
                  phone=(data.phone or "").strip() or None, whatsapp_opt_in=bool(data.whatsapp_updates and (data.phone or "").strip()))
    for row, variant in zip(cart.rows, cart.variants):
        # Conditional decrement: two shoppers racing for the last unit cannot both get it, because
        # the second UPDATE matches no row once the first has taken the stock. E-gift cards and memberships
        # have no stock.
        if not purchases.is_digital(row):
            try:
                take_online_stock(db, variant, row.quantity, order_number=order.number)
            except HTTPException:
                db.rollback(); raise
        order.items.append(OrderItem(product_id=row.product_id, variant_id=variant.id, sku=variant.sku, quantity=row.quantity,
                                     **purchases.order_item_fields(db, row, variant)))
    db.add(order); db.flush()
    try:
        promotions.redeem(db, cart.pricing, order.id, customer or "")
        loyalty.record_checkout(db, order, cart.pricing.points_redeemed)
        purchases.on_checkout(db, order)
        outbox = purchases.fulfil(db, order)
    except HTTPException: db.rollback(); raise
    if user and data.save_address: save_checkout_address(db, user, data.shipping_address)
    retention.schedule_rituals(db, order)
    db.execute(delete(CartItem).where(CartItem.cart_key == key)); db.execute(delete(CartAdjustment).where(CartAdjustment.cart_key == key))
    db.execute(delete(CartMeta).where(CartMeta.cart_key == key))
    record_event(db, "purchase", anonymous_id=data.anonymous_id, user_id=user.id if user else None, platform="server",
                 order_number=order.number, value_cents=order.total_cents,
                 props={"items": sum(row.quantity for row in cart.rows), "payment_method": method,
                        "discount_code": order.discount_code, "discount": to_amount(order.discount_cents)})
    db.commit(); db.refresh(order)
    from .admin_order_alerts import notify_admin_new_order
    background.add_task(notify_admin_new_order, order.id)
    background.add_task(send_email, order.email, *emails.order_confirmation(order), channel="orders")
    for to, message in outbox: background.add_task(send_email, to, *message)
    background.add_task(whatsapp.notify_order, order.id, "confirmed")
    # The ad platforms hear about the sale from the server too, when this shopper's browser had the pixels running.
    background.add_task(marketing.send_purchase, order.id, marketing.context_from(request, data.marketing))
    return order


@router.post("/payments/intents")
def payment_intent(data: PaymentIntentIn, db: Db):
    cart = cart_state(db, data.cart_key, data.email)
    if not cart.rows: raise HTTPException(422, "Cart is empty")
    if cart.amount_due_cents <= 0: raise HTTPException(422, "Nothing to pay: your gift card covers this order")
    return create_payment_intent(cart.amount_due_cents, data.cart_key, data.email)


@router.post("/payments/webhook", include_in_schema=False)
async def stripe_webhook(request: Request, db: Db, stripe_signature: str = Header(alias="Stripe-Signature")):
    settings = get_settings()
    if not settings.stripe_webhook_secret: raise HTTPException(503, "Stripe webhook is not configured")
    try: event = stripe.Webhook.construct_event(await request.body(), stripe_signature, settings.stripe_webhook_secret)
    except (ValueError, stripe.SignatureVerificationError): raise HTTPException(400, "Invalid webhook")
    if db.scalar(select(WebhookEvent).where(WebhookEvent.event_id == event.id)): return {"received": True}
    db.add(WebhookEvent(provider="stripe", event_id=event.id))
    outbox = []
    if event.type in ("payment_intent.succeeded", "payment_intent.payment_failed"):
        intent = event.data.object
        order = db.scalar(select(Order).where(Order.payment_intent_id == intent.id))
        if order:
            order.payment_status = "paid" if event.type.endswith("succeeded") else "failed"
            outbox = purchases.fulfil(db, order)
    db.commit()
    for to, message in outbox: send_email(to, *message)
    return {"received": True}


@router.get("/orders", response_model=list[OrderOut])
def orders(db: Db, user: User = Depends(current_user)):
    return db.scalars(select(Order).options(selectinload(Order.items)).where(Order.user_id == user.id).order_by(Order.created_at.desc())).all()


@router.get("/orders/lookup", response_model=OrderOut)
def order_lookup(db: Db, number: str = Query(min_length=4, max_length=40), email: str | None = Query(default=None, max_length=255),
                 phone: str | None = Query(default=None, max_length=40)):
    """Guests can check out but cannot authenticate, so without this their own order is unreachable.
    Requires the order number and the email or phone number it was placed with, which are not enumerable together.
    `email` also accepts a phone number, for clients with a single "email or phone" field."""
    order = db.scalar(select(Order).options(selectinload(Order.items)).where(Order.number == number.upper()))
    if not order or not (matches_contact(order, email) or matches_contact(order, phone)): raise HTTPException(404, "Order not found")
    return order


@router.get("/orders/{number}", response_model=OrderOut)
def order_detail(number: str, db: Db, user: User = Depends(current_user)):
    order = db.scalar(select(Order).options(selectinload(Order.items)).where(Order.number == number, Order.user_id == user.id))
    if not order: raise HTTPException(404, "Order not found")
    return order


@router.post("/contact", response_model=MessageOut, status_code=201)
def contact(data: ContactIn, background: BackgroundTasks, db: Db):
    db.add(ContactMessage(**data.model_dump())); db.commit()
    background.add_task(send_email, data.email, *emails.contact_received(data.name, data.subject, data.message))
    return {"message": "Thanks — customer care will reply within one business day."}


@router.post("/newsletter", response_model=MessageOut, status_code=201)
def newsletter(data: NewsletterIn, background: BackgroundTasks, db: Db):
    email = data.email.lower(); subscriber = db.scalar(select(NewsletterSubscriber).where(NewsletterSubscriber.email == email))
    # Welcome only on a new (or returning) subscription, never again for someone already on the list.
    joined = subscriber is None or not subscriber.active
    if subscriber: subscriber.active = True
    else: db.add(NewsletterSubscriber(email=email))
    # Kali Circle points for email sign-up go to the account with this address (once per account).
    member = db.scalar(select(User).where(User.email == email))
    if member: loyalty.award(db, member.id, "newsletter")
    db.commit()
    if joined: background.add_task(send_email, email, *emails.newsletter_welcome(email))
    return {"message": "You're on the Kali list."}


@router.post("/shade-finder")
def shade_finder(data: ShadeAnswers):
    depth = {"burn-easily": "Light 03", "burn-then-tan": "Light-Medium 05", "tan-gradually": "Medium 07", "tan-deeply": "Deep 12"}[data.sun_reaction]
    undertone = {"silver": "cool", "gold": "golden", "both": "neutral", "unsure": "neutral"}[data.jewelry]
    return {"shade": depth, "undertone": undertone, "finish": data.finish, "product_slug": "velvet-veil-foundation", "message": f"Velvet Veil in {depth} is your closest starting point."}


@router.get("/content")
def content_index(db: Db):
    """Legacy shape consumed by the Next.js storefront -- keys must stay exactly as they were."""
    articles = db.scalars(live(select(JournalArticle), JournalArticle)).all()
    stores = db.scalars(live(select(Store), Store)).all()
    return {"journal": [{"slug": row.slug, "tag": row.tag, "title": row.title} for row in articles],
            "stores": [{"city": row.city, "name": row.name, "address": row.address} for row in stores]}


@router.get("/admin/products", response_model=list[ProductOut])
def admin_products(db: Db, _: User = Depends(admin_user)):
    return db.scalars(select(Product).order_by(Product.id)).all()


PRODUCT_DERIVED = {"shades", "shade_names", "stock", "variants", "brand", "mini_of", "contains"}
SYSTEM_PRODUCT_ACTIVE = ("Gift cards and the membership are sold on their own pages and stay hidden from the catalog. "
                         "Manage them under Settings (gift_cards, membership); stock printed cards on this product's variant.")


def variant_specs(data: AdminProductIn) -> tuple[list[dict], bool]:
    """The admin payload as variant specs, and whether unmatched variants should be retired."""
    if data.variants is not None:
        return [{**variant.model_dump(exclude={"price"}, exclude_none=True), "shade_hex": variant.shade_hex,
                 "price_cents": to_cents(variant.price), "image_url": variant.image_url} for variant in data.variants], True
    return specs_from_shades(data.shades, data.shade_names, data.stock), True


@router.post("/admin/products", response_model=ProductOut, status_code=201)
def admin_create_product(data: AdminProductIn, background: BackgroundTasks, db: Db, _: User = Depends(admin_user)):
    require_online_branch(db, _)
    if db.scalar(select(Product).where(Product.slug == data.slug)): raise HTTPException(409, "Slug already exists")
    data.category = resolve_category(db, data.category)
    product = Product(**data.model_dump(exclude=PRODUCT_DERIVED))
    brand = resolve_brand(db, data.brand) if data.brand is not None else own_brand(db)
    product.brand_id = brand.id if brand else None
    specs, _retire = variant_specs(data)
    sync_variants(db, product, [{**spec, "stock": spec.get("stock", spec.get("stock_for_new"))} for spec in specs])
    db.add(product); db.flush()
    for variant in product.variants: reconcile_main_level(db, variant, actor_id=_.id, reason="opening")
    minis.apply_links(db, product, mini_of=data.mini_of, contains=data.contains)
    try: db.commit()
    except IntegrityError: db.rollback(); raise HTTPException(409, "Slug, SKU or barcode already exists")
    db.refresh(product)
    from .notifications import announce_soon
    announce_soon(background)
    return product


@router.put("/admin/products/{product_id}", response_model=ProductOut)
def admin_update_product(product_id: int, data: AdminProductIn, background: BackgroundTasks, db: Db, _: User = Depends(admin_user)):
    require_online_branch(db, _)
    product = product_or_404(db, product_id)
    data.category = resolve_category(db, data.category)
    if product.kind != "product" and data.active: raise HTTPException(422, SYSTEM_PRODUCT_ACTIVE)
    for key, value in data.model_dump(exclude=PRODUCT_DERIVED).items(): setattr(product, key, value)
    if data.brand is not None: product.brand_id = resolve_brand(db, data.brand).id
    minis.apply_links(db, product, mini_of=data.mini_of, contains=data.contains)
    specs, retire = variant_specs(data)
    sync_variants(db, product, specs, deactivate_missing=retire)
    db.flush()
    for variant in product.variants: reconcile_main_level(db, variant, actor_id=_.id)
    try: db.commit()
    except IntegrityError: db.rollback(); raise HTTPException(409, "Slug, SKU or barcode already exists")
    db.refresh(product)
    from .notifications import announce_soon
    announce_soon(background)
    return product


@router.delete("/admin/products/{product_id}", status_code=204)
def admin_delete_product(product_id: int, db: Db, _: User = Depends(admin_user)):
    product = product_or_404(db, product_id)
    if (db.scalar(select(OrderItem.id).where(OrderItem.product_id == product_id).limit(1)) or
            db.scalar(select(PosSaleItem.id).where(PosSaleItem.product_id == product_id).limit(1))):
        raise HTTPException(409, "This product is on past orders, so it cannot be deleted. Hide it instead (set active to false).")
    variant_ids = [variant.id for variant in product.variants]
    db.execute(delete(CartItem).where(CartItem.product_id == product_id))
    if variant_ids:
        # A product without sales keeps the original hard-delete behavior; its stock rows have no lasting order.
        db.execute(delete(InventoryMovement).where(InventoryMovement.variant_id.in_(variant_ids)))
        db.execute(delete(InventoryLevel).where(InventoryLevel.variant_id.in_(variant_ids)))
    db.delete(product); db.commit()


def variant_or_404(db: Session, variant_id: int) -> ProductVariant:
    variant = db.get(ProductVariant, variant_id)
    if not variant: raise HTTPException(404, "Variant not found")
    return variant


@router.get("/admin/products/{product_id}/variants", response_model=list[VariantOut])
def admin_variants(product_id: int, db: Db, _: User = Depends(admin_user)):
    return product_or_404(db, product_id).variants


@router.post("/admin/products/{product_id}/variants", response_model=VariantOut, status_code=201)
def admin_create_variant(product_id: int, data: AdminVariantIn, db: Db, _: User = Depends(admin_user)):
    require_online_branch(db, _)
    product = product_or_404(db, product_id)
    if data.shade_hex and any((v.shade_hex or "").lower() == data.shade_hex.lower() for v in product.variants):
        raise HTTPException(409, "This product already has a variant with that shade")
    # Without a colour it is a size: its name tells the sizes apart.
    if not data.shade_hex and any(not v.shade_hex and v.name.strip().lower() == data.name.strip().lower() for v in product.variants):
        raise HTTPException(409, f"This product already has a variant named {data.name}")
    taken = {v.sku for v in product.variants}
    wanted = data.sku or sku_for(product.slug, len(product.variants) if data.shade_hex else None)
    if data.sku and db.scalar(select(ProductVariant.id).where(ProductVariant.sku == data.sku)): raise HTTPException(409, "SKU already exists")
    variant = ProductVariant(product_id=product.id, sku=data.sku or unique_sku(db, wanted, taken), name=data.name, shade_hex=data.shade_hex,
                             barcode=(data.barcode or "").strip().upper() or None,
                             stock=data.stock, price_cents=to_cents(data.price), image_url=data.image_url, active=data.active,
                             sort=data.sort if data.sort is not None else len(product.variants))
    try:
        db.add(variant); db.flush(); ensure_variant_levels(db, variant); db.commit()
    except IntegrityError:
        db.rollback(); raise HTTPException(409, "SKU or barcode already exists")
    db.refresh(variant); return variant


@router.put("/admin/variants/{variant_id}", response_model=VariantOut)
def admin_update_variant(variant_id: int, data: AdminVariantIn, background: BackgroundTasks, db: Db, _: User = Depends(admin_user)):
    require_online_branch(db, _)
    variant = variant_or_404(db, variant_id)
    was_empty = variant.stock <= 0
    if data.sku and data.sku != variant.sku and db.scalar(select(ProductVariant.id).where(ProductVariant.sku == data.sku)):
        raise HTTPException(409, "SKU already exists")
    variant.name = data.name; variant.shade_hex = data.shade_hex; variant.stock = data.stock
    variant.price_cents = to_cents(data.price); variant.image_url = data.image_url; variant.active = data.active
    if data.sku: variant.sku = data.sku
    if data.barcode: variant.barcode = data.barcode.strip().upper()
    if data.sort is not None: variant.sort = data.sort
    reconcile_main_level(db, variant, actor_id=_.id)
    try: db.commit()
    except IntegrityError: db.rollback(); raise HTTPException(409, "SKU or barcode already exists")
    db.refresh(variant)
    if was_empty and variant.stock > 0 and variant.active: notify_restock(db, variant, background)
    return variant


@router.patch("/admin/variants/{variant_id}/stock", response_model=VariantOut)
def admin_adjust_stock(variant_id: int, data: AdminVariantStockIn, background: BackgroundTasks, db: Db, _: User = Depends(admin_user)):
    """Set an absolute count (`stock`) after a stocktake, or apply a relative `delta` for a delivery or
    write-off. The delta is applied in SQL so it cannot clobber a checkout that ran in between."""
    require_online_branch(db, _)
    variant = variant_or_404(db, variant_id)
    was_empty = variant.stock <= 0
    if (data.stock is None) == (data.delta is None): raise HTTPException(422, "Send exactly one of stock or delta")
    change_stock(db, variant_id, main_branch(db).id, stock=data.stock, delta=data.delta,
                 actor_id=_.id, reason="admin_adjustment")
    db.commit(); db.refresh(variant)
    if was_empty and variant.stock > 0: notify_restock(db, variant, background)
    return variant


@router.delete("/admin/variants/{variant_id}", status_code=204)
def admin_delete_variant(variant_id: int, db: Db, _: User = Depends(admin_user)):
    """Deletes a variant nothing references; otherwise retires it so order history stays intact."""
    variant = variant_or_404(db, variant_id)
    if (db.scalar(select(OrderItem.id).where(OrderItem.variant_id == variant_id).limit(1)) or
            db.scalar(select(PosSaleItem.id).where(PosSaleItem.variant_id == variant_id).limit(1))):
        variant.active = False
    else:
        db.execute(delete(CartItem).where(CartItem.variant_id == variant_id))
        db.execute(delete(InventoryMovement).where(InventoryMovement.variant_id == variant_id))
        db.execute(delete(InventoryLevel).where(InventoryLevel.variant_id == variant_id))
        db.delete(variant)
    db.commit()


@router.get("/admin/orders", response_model=list[OrderOut])
def admin_orders(db: Db, _: User = Depends(admin_user), status: str | None = None, q: str | None = Query(None, max_length=120),
                 since: datetime | None = None, until: datetime | None = None,
                 limit: int | None = Query(None, ge=1, le=500), offset: int = Query(0, ge=0)):
    """All orders, newest first. Every filter is optional so existing callers keep getting the full list;
    `status` may be comma-separated and `q` matches the order number or email."""
    from .dashboard import order_filters
    stmt = order_filters(select(Order).options(selectinload(Order.items)), status, q, since, until).order_by(Order.created_at.desc()).offset(offset)
    if limit: stmt = stmt.limit(limit)
    return db.scalars(stmt).all()


@router.patch("/admin/orders/{number}", response_model=OrderOut)
def admin_update_order(number: str, data: AdminOrderUpdate, background: BackgroundTasks, db: Db, _: User = Depends(admin_user)):
    if data.status == "refunded":
        require_permission(db, _, "returns.refund")
    statement = select(Order).options(selectinload(Order.items)).where(Order.number == number.upper())
    order = db.scalar(statement.with_for_update() if data.expected_status is not None else statement)
    if not order: raise HTTPException(404, "Order not found")
    if data.expected_status is not None and order.status != data.expected_status:
        raise HTTPException(409, "Order status changed. Refresh before taking another action.")
    notes = loyalty.on_order_status(db, order, data.status) if data.status != order.status else []
    order.status = data.status
    # Cash on delivery: the courier collected the money when it arrived.
    if data.status == "delivered" and order.payment_method == "cod" and order.payment_status == "pending": order.payment_status = "paid"
    if data.status in ("cancelled", "refunded"): purchases.revoke(db, order); outbox = []
    else: outbox = purchases.fulfil(db, order)
    db.commit(); db.refresh(order)
    background.add_task(send_email, order.email, *emails.order_status(order, data.status), channel="orders")
    for to, message in outbox: background.add_task(send_email, to, *message)
    background.add_task(whatsapp.notify_order, order.id, data.status)
    notify_order(db, order, data.status, notes)
    return order


ORDER_PUSH = {"processing": "We're packing your order.", "shipped": "Your order is on its way.", "delivered": "Your order has arrived. Enjoy!",
              "cancelled": "Your order was cancelled.", "refunded": "Your refund is on its way."}


def notify_order(db: Session, order: Order, status: str, notes: list[tuple[int, str, str]]) -> None:
    """Pushes an order update to the customer's devices, plus any loyalty notices (e.g. referral points)."""
    if status in ORDER_PUSH:
        retention.push(db, order.user_id, "orders", f"Order {order.number}", ORDER_PUSH[status], {"route": f"/account/orders/{order.number}"})
    for user_id, title, body in notes:
        retention.push(db, user_id, "offers", title, body, {"route": "/account/loyalty"})


@router.post("/admin/orders/{number}/shipping/rates")
def shipping_rates(number: str, data: ShippingQuoteIn, db: Db, _: User = Depends(admin_user)):
    order = db.scalar(select(Order).where(Order.number == number))
    if not order: raise HTTPException(404, "Order not found")
    address = data.to_address.model_dump()
    shipment = easypost_request("POST", "/shipments", {"shipment": {"to_address": {"name": f"{address['first_name']} {address['last_name']}", "street1": address["address"], "street2": address.get("apartment"), "city": address["city"], "state": address["region"], "zip": address["postal_code"], "country": address["country"], "email": order.email}, "from_address": {"company": "Kali Cosmetics", "street1": "44 Mercer Street", "city": "New York", "state": "NY", "zip": "10013", "country": "US"}, "parcel": {"weight": data.weight_oz}}})
    order.shipping_provider_id = shipment["id"]; db.commit()
    return {"shipment_id": shipment["id"], "rates": shipment.get("rates", [])}


@router.post("/admin/orders/{number}/shipping/buy")
def buy_shipping(number: str, data: ShippingPurchaseIn, background: BackgroundTasks, db: Db, _: User = Depends(admin_user)):
    order = db.scalar(select(Order).options(selectinload(Order.items)).where(Order.number == number))
    if not order or not order.shipping_provider_id: raise HTTPException(404, "Shipping quote not found")
    shipment = easypost_request("POST", f"/shipments/{order.shipping_provider_id}/buy", {"rate": {"id": data.rate_id}})
    order.status = "shipped"; order.tracking_code = shipment.get("tracking_code"); order.tracking_url = (shipment.get("tracker") or {}).get("public_url"); order.label_url = (shipment.get("postage_label") or {}).get("label_url")
    db.commit(); db.refresh(order)
    background.add_task(send_email, order.email, *emails.order_shipped(order), channel="orders")
    background.add_task(whatsapp.notify_order, order.id, "shipped")
    notify_order(db, order, "shipped", [])
    return order
