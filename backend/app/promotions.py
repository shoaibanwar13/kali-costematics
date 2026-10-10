"""Discount codes and gift cards: validation, pricing, redemption and admin endpoints.

Pricing order (all integer cents):
    products    = subtotal - extras            extras: gift cards and memberships bought (not merchandise)
    merchandise = products - discount - member discount - points
                                               a code is capped at the eligible products; the VIP discount
                                               is a percentage of what is left
    shipping    = 0 if nothing ships, free-shipping code or VIP, products >= threshold, or only printed
                  gift cards ship (when they travel free); else flat rate
    tax         = merchandise * tax_rate       gift cards and memberships are not taxed
    total       = merchandise + extras + shipping + tax
    gift card   = min(balance, total - gift cards bought)
                                               a gift card is tender, so it never reduces tax, and it
                                               cannot buy another gift card
    amount due  = total - gift card
"""
import re
import secrets
from dataclasses import dataclass, field
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from . import emails
from .database import get_db
from .models import DiscountCode, DiscountRedemption, GiftCard, GiftCardTransaction, Product, User, now
from .money import apply_rate, to_amount, to_cents
from .schemas import AdminDiscountIn, AdminGiftCardIn, DiscountOut, GiftCardBalanceOut, GiftCardOut
from .security import admin_user
from .services import send_email

promotions_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

GIFT_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"


def normalise(code: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", code.upper())


def format_gift_code(code: str) -> str:
    return "-".join(code[i:i + 4] for i in range(0, len(code), 4))


def mask_gift_code(code: str) -> str:
    return f"•••• {code[-4:]}"


def new_gift_code(db: Session) -> str:
    while True:
        code = "".join(secrets.choice(GIFT_ALPHABET) for _ in range(16))
        if not db.scalar(select(GiftCard.id).where(GiftCard.code == code)): return code


def find_discount(db: Session, code: str) -> DiscountCode | None:
    return db.scalar(select(DiscountCode).where(func.upper(DiscountCode.code) == normalise(code))) if normalise(code) else None


def find_gift_card(db: Session, code: str) -> GiftCard | None:
    return db.scalar(select(GiftCard).where(GiftCard.code == normalise(code))) if normalise(code) else None


def as_aware(value):
    from .schemas import as_utc
    return as_utc(value)


def gift_card_problem(card: GiftCard) -> str | None:
    if not card.active: return "This gift card is no longer active."
    if card.expires_at and as_aware(card.expires_at) <= now(): return "This gift card has expired."
    if card.balance_cents <= 0: return "This gift card has no balance left."
    return None


@dataclass
class Line:
    category: str
    unit_cents: int
    quantity: int
    # "product", or a purchase that is not merchandise: "gift_card" or "membership" (purchases.py).
    kind: str = "product"
    # Needs delivering: products and printed gift cards; not e-gift cards or memberships.
    ships: bool = True
    # Which product this is, for codes that only count toward particular products (full-size credit).
    product_id: int | None = None


@dataclass
class Pricing:
    subtotal_cents: int = 0
    # The products in the subtotal; the rest (`extras_cents`) is gift cards and memberships bought.
    product_subtotal_cents: int = 0
    extras_cents: int = 0
    gift_lines_cents: int = 0
    discount_cents: int = 0
    # VIP members (or a bag buying the membership): the member discount on products, and whether it applied.
    member_discount_cents: int = 0
    member: bool = False
    # Something in the bag needs delivering; cash on delivery needs this.
    requires_shipping: bool = False
    # Loyalty points applied to this bag (signed-in shoppers only) and the money they take off.
    points_redeemed: int = 0
    points_discount_cents: int = 0
    # Informational only (never blocks checkout): why fewer points applied than requested.
    points_notice: str | None = None
    discount_code: str | None = None
    discount_id: int | None = None
    free_shipping: bool = False
    shipping_cents: int = 0
    tax_cents: int = 0
    total_cents: int = 0
    gift_card_cents: int = 0
    gift_card_id: int | None = None
    gift_card_code: str | None = None
    remaining_cents: int = 0
    notices: list[str] = field(default_factory=list)
    # A code that is attached but currently not applicable (e.g. below minimum spend).
    discount_blocked: bool = False

    @property
    def merchandise_cents(self) -> int:
        return self.product_subtotal_cents - self.discount_cents - self.member_discount_cents - self.points_discount_cents

    @property
    def amount_due_cents(self) -> int:
        return self.total_cents - self.gift_card_cents


def discount_problem(db: Session, code: DiscountCode, lines: list[Line], subtotal: int, email: str | None) -> str | None:
    if not code.active: return f"{code.code} is no longer active."
    moment = now()
    if code.starts_at and as_aware(code.starts_at) > moment: return f"{code.code} is not active yet."
    if code.ends_at and as_aware(code.ends_at) <= moment: return f"{code.code} has expired."
    if code.usage_limit is not None and code.used_count >= code.usage_limit: return f"{code.code} has reached its usage limit."
    # Credit earned on someone's order is theirs. A guest bag has no email yet, so this bites at checkout.
    if code.owner_email and email and email.lower() != code.owner_email.lower(): return f"{code.code} belongs to another account."
    eligible = eligible_cents(code, lines)
    if code.category and eligible == 0: return f"{code.code} applies to {code.category} products only."
    if code.product_ids and eligible == 0:
        names = db.scalars(select(Product.name).where(Product.id.in_(code.product_ids), Product.active.is_(True)).order_by(Product.sort, Product.id).limit(3)).all()
        return f"{code.code} is credit toward the full size of {', '.join(names) or 'the product you tried'}. Add it to your bag to use it."
    if subtotal < code.min_subtotal_cents:
        return f"Spend {emails.money(code.min_subtotal_cents - subtotal)} more to use {code.code}."
    if email and code.per_customer_limit is not None:
        used = db.scalar(select(func.count()).select_from(DiscountRedemption)
                         .where(DiscountRedemption.discount_code_id == code.id, DiscountRedemption.email == email.lower())) or 0
        if used >= code.per_customer_limit: return f"You have already used {code.code}."
    return None


def eligible_cents(code: DiscountCode, lines: list[Line]) -> int:
    return sum(line.unit_cents * line.quantity for line in lines
               if line.kind == "product" and (not code.category or line.category.lower() == code.category.lower())
               and (not code.product_ids or line.product_id in code.product_ids))


def price(db: Session, lines: list[Line], commerce: dict, discount: DiscountCode | None, gift_card: GiftCard | None,
          email: str | None = None, points_requested: int = 0, points_available: int = 0, loyalty: dict | None = None,
          member: dict | None = None, physical_ships_free: bool = True) -> Pricing:
    products = [line for line in lines if line.kind == "product"]
    result = Pricing(subtotal_cents=sum(line.unit_cents * line.quantity for line in lines),
                     product_subtotal_cents=sum(line.unit_cents * line.quantity for line in products),
                     gift_lines_cents=sum(line.unit_cents * line.quantity for line in lines if line.kind == "gift_card"),
                     requires_shipping=any(line.ships for line in lines))
    result.extras_cents = result.subtotal_cents - result.product_subtotal_cents
    if discount is not None:
        result.discount_code = discount.code
        # Codes are for products: a bag of only gift cards or a membership has nothing for them to take off.
        problem = (discount_problem(db, discount, products, result.product_subtotal_cents, email) if products
                   else "Discount codes can't be used on gift cards or memberships." if lines else None)
        if problem:
            result.notices.append(problem); result.discount_blocked = True
        elif products:
            eligible = eligible_cents(discount, products)
            if discount.kind == "percent": result.discount_cents = min(eligible, apply_rate(eligible, discount.value / 100))
            elif discount.kind == "amount": result.discount_cents = min(eligible, discount.value)
            elif discount.kind == "free_shipping": result.free_shipping = True
            result.discount_id = discount.id
    if member is not None:
        result.member = True
        if products and member.get("discount_percent"):
            result.member_discount_cents = apply_rate(result.product_subtotal_cents - result.discount_cents, member["discount_percent"] / 100)
        if member.get("free_shipping"): result.free_shipping = True
    threshold = to_cents(commerce.get("free_shipping_threshold", 60)); flat = to_cents(commerce.get("shipping_flat", 8))
    # Free shipping is judged before points, so paying with points never costs the shopper free delivery.
    before_points = result.merchandise_cents
    if points_requested and products and loyalty is not None:
        from .loyalty import redeemable
        result.points_redeemed, result.points_discount_cents, result.points_notice = redeemable(points_requested, points_available, before_points, loyalty)
    merchandise = result.merchandise_cents
    only_printed_cards = not products and result.requires_shipping and physical_ships_free
    free = not result.requires_shipping or result.free_shipping or only_printed_cards or (bool(products) and before_points >= threshold)
    result.shipping_cents = 0 if free else flat
    result.tax_cents = apply_rate(merchandise, commerce.get("tax_rate", 0.08))
    result.total_cents = merchandise + result.extras_cents + result.shipping_cents + result.tax_cents
    # How far from free shipping, as before for product bags (an empty bag shows the whole threshold); a bag of
    # only gift cards or a membership has nothing to earn it with.
    done = result.free_shipping or (bool(lines) and not products) or (bool(products) and before_points >= threshold)
    result.remaining_cents = 0 if done else max(0, threshold - before_points)
    if gift_card is not None:
        result.gift_card_code = mask_gift_code(gift_card.code)
        problem = gift_card_problem(gift_card)
        payable = result.total_cents - result.gift_lines_cents
        if not problem and payable <= 0 and lines: problem = "Gift cards can't be used to buy gift cards."
        if problem: result.notices.append(problem)
        else:
            result.gift_card_cents = min(gift_card.balance_cents, max(0, payable))
            result.gift_card_id = gift_card.id
    return result


def redeem(db: Session, pricing: Pricing, order_id: int, email: str) -> None:
    """Consumes the discount use and gift-card balance inside the checkout transaction.

    Both are conditional UPDATEs, so a code at its limit or a card spent in another tab a moment
    ago fails here instead of being over-redeemed. The caller rolls back on HTTPException."""
    if pricing.discount_id:
        taken = db.execute(update(DiscountCode).where(DiscountCode.id == pricing.discount_id,
                                                      (DiscountCode.usage_limit.is_(None)) | (DiscountCode.used_count < DiscountCode.usage_limit))
                           .values(used_count=DiscountCode.used_count + 1))
        if taken.rowcount != 1: raise HTTPException(409, f"{pricing.discount_code} has just reached its usage limit")
        db.add(DiscountRedemption(discount_code_id=pricing.discount_id, order_id=order_id, email=email.lower(), amount_cents=pricing.discount_cents))
    if pricing.gift_card_id and pricing.gift_card_cents:
        taken = db.execute(update(GiftCard).where(GiftCard.id == pricing.gift_card_id, GiftCard.balance_cents >= pricing.gift_card_cents)
                           .values(balance_cents=GiftCard.balance_cents - pricing.gift_card_cents))
        if taken.rowcount != 1: raise HTTPException(409, "Your gift card balance changed. Please review your total")
        db.add(GiftCardTransaction(gift_card_id=pricing.gift_card_id, order_id=order_id, amount_cents=-pricing.gift_card_cents, note="Order payment"))


def credit_gift_card(db: Session, card_id: int, amount_cents: int, order_id: int | None, note: str) -> None:
    db.execute(update(GiftCard).where(GiftCard.id == card_id).values(balance_cents=GiftCard.balance_cents + amount_cents))
    db.add(GiftCardTransaction(gift_card_id=card_id, order_id=order_id, amount_cents=amount_cents, note=note))


# --- public ------------------------------------------------------------------------------------------

@promotions_router.get("/gift-cards/balance", response_model=GiftCardBalanceOut)
def gift_card_balance(db: Db, code: str = Query(min_length=8, max_length=40)):
    card = find_gift_card(db, code)
    if not card: raise HTTPException(404, "Gift card not found")
    return GiftCardBalanceOut(code=mask_gift_code(card.code), balance=to_amount(card.balance_cents),
                              expires_at=card.expires_at, usable=gift_card_problem(card) is None)


# --- admin --------------------------------------------------------------------------------------------

def discount_out(code: DiscountCode) -> DiscountOut:
    return DiscountOut(id=code.id, code=code.code, description=code.description, kind=code.kind,
                       value=to_amount(code.value) if code.kind == "amount" else code.value,
                       min_subtotal=to_amount(code.min_subtotal_cents), category=code.category, starts_at=code.starts_at,
                       ends_at=code.ends_at, usage_limit=code.usage_limit, per_customer_limit=code.per_customer_limit,
                       used_count=code.used_count, active=code.active, product_ids=list(code.product_ids or []), owner_email=code.owner_email)


def apply_discount_fields(db: Session, code: DiscountCode, data: AdminDiscountIn) -> None:
    code.code = normalise(data.code); code.description = data.description; code.kind = data.kind
    code.value = to_cents(data.value) if data.kind == "amount" else int(data.value)
    code.min_subtotal_cents = to_cents(data.min_subtotal) or 0
    if data.category:
        from .catalog import resolve_category
        code.category = resolve_category(db, data.category)
    else:
        code.category = None
    code.starts_at = data.starts_at; code.ends_at = data.ends_at; code.usage_limit = data.usage_limit
    code.per_customer_limit = data.per_customer_limit; code.active = data.active


@promotions_router.get("/admin/discounts", response_model=list[DiscountOut])
def admin_discounts(db: Db, _: User = Depends(admin_user)):
    return [discount_out(code) for code in db.scalars(select(DiscountCode).order_by(DiscountCode.id.desc())).all()]


@promotions_router.post("/admin/discounts", response_model=DiscountOut, status_code=201)
def admin_create_discount(data: AdminDiscountIn, db: Db, _: User = Depends(admin_user)):
    if find_discount(db, data.code) or find_gift_card(db, data.code): raise HTTPException(409, "That code is already in use")
    code = DiscountCode(); apply_discount_fields(db, code, data); db.add(code); db.commit(); db.refresh(code)
    return discount_out(code)


@promotions_router.put("/admin/discounts/{discount_id}", response_model=DiscountOut)
def admin_update_discount(discount_id: int, data: AdminDiscountIn, db: Db, _: User = Depends(admin_user)):
    code = db.get(DiscountCode, discount_id)
    if not code: raise HTTPException(404, "Discount not found")
    clash = find_discount(db, data.code)
    if clash and clash.id != code.id: raise HTTPException(409, "That code is already in use")
    apply_discount_fields(db, code, data); db.commit(); db.refresh(code)
    return discount_out(code)


@promotions_router.delete("/admin/discounts/{discount_id}", status_code=204)
def admin_delete_discount(discount_id: int, db: Db, _: User = Depends(admin_user)):
    """Deactivates rather than deletes once redeemed, so order history keeps its reference."""
    code = db.get(DiscountCode, discount_id)
    if not code: raise HTTPException(404, "Discount not found")
    if code.used_count: code.active = False
    else:
        from .models import CartAdjustment
        db.execute(update(CartAdjustment).where(CartAdjustment.discount_code_id == code.id).values(discount_code_id=None))
        db.delete(code)
    db.commit()


def gift_card_out(card: GiftCard, order_numbers: dict[int, str] | None = None) -> GiftCardOut:
    return GiftCardOut(id=card.id, code=format_gift_code(card.code), initial=to_amount(card.initial_cents), balance=to_amount(card.balance_cents),
                       recipient_email=card.recipient_email, note=card.note, expires_at=card.expires_at, active=card.active, created_at=card.created_at,
                       format=card.format or "admin", order_number=(order_numbers or {}).get(card.order_id) if card.order_id else None,
                       purchaser_email=card.purchaser_email, recipient_name=card.recipient_name, sender_name=card.sender_name,
                       message=card.message, delivered_at=card.delivered_at)


@promotions_router.get("/admin/gift-cards", response_model=list[GiftCardOut])
def admin_gift_cards(db: Db, _: User = Depends(admin_user)):
    from .models import Order
    cards = db.scalars(select(GiftCard).order_by(GiftCard.id.desc())).all()
    order_ids = {card.order_id for card in cards if card.order_id}
    numbers = dict(db.execute(select(Order.id, Order.number).where(Order.id.in_(order_ids))).all()) if order_ids else {}
    return [gift_card_out(card, numbers) for card in cards]


@promotions_router.post("/admin/gift-cards", response_model=GiftCardOut, status_code=201)
def admin_issue_gift_card(data: AdminGiftCardIn, background: BackgroundTasks, db: Db, _: User = Depends(admin_user)):
    cents = to_cents(data.amount)
    card = GiftCard(code=new_gift_code(db), initial_cents=cents, balance_cents=cents, recipient_email=data.recipient_email,
                    note=data.note, expires_at=data.expires_at, active=True)
    db.add(card); db.flush()
    db.add(GiftCardTransaction(gift_card_id=card.id, amount_cents=cents, note="Issued"))
    db.commit(); db.refresh(card)
    if data.recipient_email and data.send_email:
        background.add_task(send_email, data.recipient_email, *emails.gift_card_issued(card, data.note))
    return gift_card_out(card)


@promotions_router.patch("/admin/gift-cards/{card_id}", response_model=GiftCardOut)
def admin_update_gift_card(card_id: int, active: bool, db: Db, _: User = Depends(admin_user)):
    card = db.get(GiftCard, card_id)
    if not card: raise HTTPException(404, "Gift card not found")
    card.active = active; db.commit(); db.refresh(card)
    return gift_card_out(card)
