"""Gift cards (digital and physical) and the paid VIP membership: what they cost, and what happens when paid.

Both are sold through the normal bag and checkout, as lines on two system products (`Product.kind` "gift_card"
and "membership", kept inactive so no catalog, search or rail ever lists them):

* A gift card line carries its format, amount and recipient in `CartItem.meta`. When the order is placed each
  unit becomes its own card (its own code), created *inactive*. When the order is paid the cards go live: an
  e-gift card is emailed to its recipient; a physical card is printed and shipped by the store (the admin order
  shows its code). Cancelling or refunding the order switches off every card that has not been used.
* A membership line makes the buyer a VIP when the order is paid, or extends a current membership. Members get
  the discount, free shipping and points multiplier from the `membership` setting on every bag; the bag that buys
  the membership already gets them.

"Paid" means card/PayPal/gift-card orders at checkout (or when Stripe confirms), and cash on delivery once the
order is marked delivered. Gift cards and memberships are not merchandise: no discount code, tax or points apply
to them, gift cards cannot pay for gift cards, and an order of only digital items cannot be paid on delivery.
"""
import math
from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import defaults, emails
from .content import absolutise, media_base, setting
from .database import get_db
from .models import CartItem, GiftCard, GiftCardTransaction, Membership, Order, Product, User, now
from .money import to_amount, to_cents
from .schemas import as_utc
from .security import admin_user, current_user

purchases_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

GIFT_CARD_SLUG = "kali-gift-card"
MEMBERSHIP_SLUG = "kali-vip-membership"
SKU_DIGITAL = "KALI-GIFT-E"
SKU_PHYSICAL = "KALI-GIFT-CARD"
SKU_VIP = "KALI-VIP"
MAX_GIFT_QUANTITY = 10


def gift_settings(db: Session) -> dict:
    return setting(db, "gift_cards", defaults.GIFT_CARDS)


def membership_settings(db: Session) -> dict:
    return setting(db, "membership", defaults.MEMBERSHIP)


def system_product(db: Session, kind: str) -> Product | None:
    slug = GIFT_CARD_SLUG if kind == "gift_card" else MEMBERSHIP_SLUG
    return db.scalar(select(Product).where(Product.slug == slug, Product.kind == kind))


# --- lines ------------------------------------------------------------------------------------------------

def line_kind(row) -> str:
    return getattr(row.product, "kind", None) or "product"


def is_digital(row) -> bool:
    """Nothing to ship: an e-gift card or a membership."""
    kind = line_kind(row)
    return kind == "membership" or (kind == "gift_card" and (row.meta or {}).get("format") == "digital")


def line_unit_cents(db: Session, row, variant) -> int:
    kind = line_kind(row)
    if kind == "gift_card": return int((row.meta or {}).get("amount_cents") or 0)
    if kind == "membership": return to_cents(membership_settings(db).get("price", 0))
    return variant.unit_price_cents if variant else row.product.price_cents


def stock_ok(row, variant, quantity: int) -> bool:
    if variant is None: return False
    if line_kind(row) == "membership": return quantity == 1
    if is_digital(row): return quantity <= MAX_GIFT_QUANTITY
    return quantity <= variant.stock


def gift_card_meta(meta: dict | None) -> dict | None:
    """The shopper-facing view of a gift card line (no internal keys)."""
    if not meta or meta.get("kind") != "gift_card": return None
    return {"format": meta.get("format"), "amount": to_amount(meta.get("amount_cents") or 0),
            "recipient_name": meta.get("recipient_name"), "recipient_email": meta.get("recipient_email"),
            "sender_name": meta.get("sender_name"), "message": meta.get("message")}


class GiftCardLineIn(BaseModel):
    format: Literal["digital", "physical"]
    amount: float = Field(gt=0, le=5000)
    quantity: int = Field(default=1, ge=1, le=MAX_GIFT_QUANTITY)
    recipient_name: str = Field(min_length=1, max_length=120)
    # Required for an e-gift card (it is emailed there); optional for a printed card.
    recipient_email: EmailStr | None = None
    sender_name: str = Field(min_length=1, max_length=120)
    message: str | None = Field(default=None, max_length=300)

    @field_validator("recipient_name", "sender_name", "message")
    @classmethod
    def _strip(cls, value: str | None) -> str | None:
        return value.strip() if isinstance(value, str) else value


def validate_gift_card_line(db: Session, data: GiftCardLineIn) -> dict:
    """The CartItem.meta for a gift card line, or 422 with a reason the shopper can act on."""
    cfg = gift_settings(db)
    if not cfg.get("enabled", True): raise HTTPException(422, "Gift cards are not available right now.")
    if not cfg.get(data.format, True):
        raise HTTPException(422, "E-gift cards are not available right now." if data.format == "digital" else "Printed gift cards are not available right now.")
    cents = to_cents(data.amount)
    amounts = [to_cents(value) for value in cfg.get("amounts") or []]
    low, high = to_cents(cfg.get("min", 10)), to_cents(cfg.get("max", 500))
    if cents not in amounts:
        if not cfg.get("custom", True): raise HTTPException(422, "Choose one of the gift card amounts.")
        if cents < low or cents > high:
            raise HTTPException(422, f"Choose an amount between {emails.money(low)} and {emails.money(high)}.")
    if cents % 100: raise HTTPException(422, "Choose a whole-dollar amount.")
    if data.format == "digital" and not data.recipient_email:
        raise HTTPException(422, "Add the recipient's email: the e-gift card is sent there.")
    if not data.recipient_name or not data.sender_name: raise HTTPException(422, "Add the recipient's name and yours.")
    return {"kind": "gift_card", "format": data.format, "amount_cents": cents, "recipient_name": data.recipient_name,
            "recipient_email": str(data.recipient_email).lower() if data.recipient_email else None,
            "sender_name": data.sender_name, "message": data.message or None}


# --- membership -------------------------------------------------------------------------------------------

def active_membership(db: Session, user_id: int | None) -> Membership | None:
    if not user_id: return None
    return db.scalar(select(Membership).where(Membership.user_id == user_id, Membership.status == "active", Membership.ends_at > now())
                     .order_by(Membership.ends_at.desc()).limit(1))


def perks(cfg: dict) -> dict:
    return {"name": cfg.get("name", "Kali Circle VIP"), "discount_percent": max(0, min(90, int(cfg.get("discount_percent", 0) or 0))),
            "free_shipping": bool(cfg.get("free_shipping", False)), "points_multiplier": max(1.0, float(cfg.get("points_multiplier", 1) or 1))}


def perks_for_bag(db: Session, key: str, rows) -> dict | None:
    """The member perks that apply to this bag: its owner is a member, or the bag is buying the membership."""
    cfg = membership_settings(db)
    if not cfg.get("enabled", True): return None
    user_id = int(key.split(":", 1)[1]) if key.startswith("user:") and key.split(":", 1)[1].isdigit() else None
    buying = any(line_kind(row) == "membership" for row in rows)
    if buying or active_membership(db, user_id): return perks(cfg)
    return None


def points_multiplier(db: Session, order: Order) -> float:
    """The VIP points multiplier for an order: its buyer is a member, or the order buys the membership."""
    cfg = membership_settings(db)
    if not cfg.get("enabled", True) or not order.user_id: return 1.0
    buying = any(item.kind == "membership" for item in order.items)
    return perks(cfg)["points_multiplier"] if buying or active_membership(db, order.user_id) else 1.0


def is_current(row: Membership) -> bool:
    return row.status == "active" and as_utc(row.ends_at) > now()


def membership_out(row: Membership) -> dict:
    return {"id": row.id, "status": row.status, "starts_at": as_utc(row.starts_at), "ends_at": as_utc(row.ends_at), "source": row.source,
            "price": to_amount(row.price_cents), "note": row.note, "active": is_current(row)}


def start_or_extend(db: Session, user_id: int, days: int, *, order_id: int | None, price_cents: int, source: str, note: str | None = None) -> Membership:
    """A new period that starts when the current one ends (so renewing early loses nothing)."""
    current = active_membership(db, user_id)
    start = as_utc(current.ends_at) if current else now()
    row = Membership(user_id=user_id, status="active", starts_at=start, ends_at=start + timedelta(days=days), order_id=order_id,
                     price_cents=price_cents, source=source, note=note)
    db.add(row); db.flush()
    return row


# --- the order lifecycle --------------------------------------------------------------------------------

def order_item_fields(db: Session, row, variant) -> dict:
    """What an order line records for a bag row (display name, shade line, price, meta)."""
    kind = line_kind(row)
    unit = line_unit_cents(db, row, variant)
    if kind == "gift_card":
        meta = dict(row.meta or {})
        name = "Kali e-gift card" if meta.get("format") == "digital" else "Kali gift card (printed)"
        return {"product_name": f"{name} {emails.money(unit)}", "shade": f"For {meta.get('recipient_name') or 'you'}"[:80],
                "unit_price_cents": unit, "meta": meta}
    if kind == "membership":
        cfg = membership_settings(db)
        return {"product_name": f"{cfg.get('name', 'Kali Circle VIP')} ({int(cfg.get('period_days', 365))} days)", "shade": "Default",
                "unit_price_cents": unit, "meta": {"kind": "membership", "period_days": int(cfg.get("period_days", 365))}}
    return {"product_name": row.product.name, "shade": row.shade, "unit_price_cents": unit, "meta": None}


def on_checkout(db: Session, order: Order) -> None:
    """Creates the order's gift cards, inactive, one per unit (each with its own code)."""
    from .promotions import new_gift_code
    for item in order.items:
        if item.kind != "gift_card": continue
        meta = item.meta or {}
        for _ in range(item.quantity):
            db.add(GiftCard(code=new_gift_code(db), initial_cents=item.unit_price_cents, balance_cents=item.unit_price_cents, active=False,
                            format=meta.get("format", "digital"), order_id=order.id, purchaser_email=order.email,
                            recipient_email=meta.get("recipient_email"), recipient_name=meta.get("recipient_name"),
                            sender_name=meta.get("sender_name"), message=meta.get("message"), note=f"Bought on {order.number}"))
            db.flush()


def fulfil(db: Session, order: Order) -> list[tuple[str, emails.Message]]:
    """Once the order is paid: switches its gift cards on and starts its membership. Safe to call repeatedly.
    Returns the emails to send after the caller commits."""
    if order.payment_status != "paid" or order.status in ("cancelled", "refunded"): return []
    outbox: list[tuple[str, emails.Message]] = []
    months = gift_settings(db).get("expires_months")
    for card in db.scalars(select(GiftCard).where(GiftCard.order_id == order.id, GiftCard.delivered_at.is_(None))).all():
        card.active = True
        card.delivered_at = now()
        if months: card.expires_at = now() + timedelta(days=int(math.ceil(float(months) * 30.44)))
        db.add(GiftCardTransaction(gift_card_id=card.id, order_id=order.id, amount_cents=card.initial_cents, note=f"Bought on {order.number}"))
        if card.format == "digital" and card.recipient_email: outbox.append((card.recipient_email, emails.gift_card_received(card)))
    if order.user_id and not db.scalar(select(Membership.id).where(Membership.order_id == order.id)):
        for item in order.items:
            if item.kind != "membership": continue
            days = int((item.meta or {}).get("period_days") or membership_settings(db).get("period_days", 365))
            row = start_or_extend(db, order.user_id, days * item.quantity, order_id=order.id, price_cents=item.unit_price_cents * item.quantity,
                                  source="purchase", note=f"Bought on {order.number}")
            user = db.get(User, order.user_id)
            if user: outbox.append((user.email, emails.membership_welcome(user, row, membership_settings(db))))
    # Minis and discovery sets: the credit toward the full size they earned.
    from .minis import issue_credits
    outbox += issue_credits(db, order)
    db.flush()
    return outbox


def revoke(db: Session, order: Order) -> None:
    """On cancel or refund: the order's gift cards stop. One that never went live (unpaid) is removed, so no later
    status change can bring it back; a live, unused one is switched off and kept on record; one already spent from
    stays live with its balance. A membership the order bought ends now."""
    for card in db.scalars(select(GiftCard).where(GiftCard.order_id == order.id)).all():
        if card.delivered_at is None: db.delete(card)
        elif card.balance_cents >= card.initial_cents: card.active = False
    for row in db.scalars(select(Membership).where(Membership.order_id == order.id, Membership.status == "active")).all():
        row.status = "cancelled"; row.note = f"{order.number} {order.status}"
    from .minis import revoke_credits
    revoke_credits(db, order)


# --- public ------------------------------------------------------------------------------------------------

@purchases_router.get("/gift-cards/options")
def gift_card_options(db: Db, request: Request):
    """What the gift card page offers: formats, preset amounts, custom range and the card's look."""
    cfg = gift_settings(db)
    product = system_product(db, "gift_card")
    physical = next((v for v in (product.variants if product else []) if v.sku == SKU_PHYSICAL and v.active), None)
    payload = {
        "enabled": bool(cfg.get("enabled", True)) and product is not None,
        "digital": bool(cfg.get("digital", True)),
        "physical": bool(cfg.get("physical", True)) and physical is not None,
        "physical_in_stock": bool(physical and physical.stock > 0),
        "amounts": [to_amount(to_cents(value)) for value in cfg.get("amounts") or []],
        "custom": bool(cfg.get("custom", True)), "min": float(cfg.get("min", 10)), "max": float(cfg.get("max", 500)),
        "physical_ships_free": bool(cfg.get("physical_ships_free", True)), "expires_months": cfg.get("expires_months"),
        "image_url": cfg.get("image_url"), "headline": cfg.get("headline"), "description": cfg.get("description"),
    }
    return absolutise(payload, media_base(request))


@purchases_router.get("/membership")
def membership_plan(db: Db):
    cfg = membership_settings(db)
    product = system_product(db, "membership")
    return {"enabled": bool(cfg.get("enabled", True)) and product is not None, "name": cfg.get("name"), "price": float(cfg.get("price", 0)),
            "period_days": int(cfg.get("period_days", 365)), "tagline": cfg.get("tagline"), "perks": list(cfg.get("perks") or []),
            **{key: value for key, value in perks(cfg).items() if key != "name"}}


@purchases_router.get("/account/membership")
def my_membership(db: Db, user: User = Depends(current_user)):
    current = active_membership(db, user.id)
    history = db.scalars(select(Membership).where(Membership.user_id == user.id).order_by(Membership.id.desc()).limit(20)).all()
    return {"plan": membership_plan(db), "active": current is not None,
            # The last day of the paid-up period, across back-to-back renewals.
            "ends_at": max((as_utc(row.ends_at) for row in history if is_current(row)), default=None),
            "since": min((as_utc(row.starts_at) for row in history if is_current(row)), default=None),
            "history": [membership_out(row) for row in history]}


# --- admin -------------------------------------------------------------------------------------------------

class AdminMembershipIn(BaseModel):
    email: EmailStr
    days: int = Field(default=365, ge=1, le=3650)
    note: str | None = Field(default=None, max_length=300)


@purchases_router.get("/admin/memberships")
def admin_memberships(db: Db, _: User = Depends(admin_user), active_only: bool = True):
    rows = db.scalars(select(Membership).order_by(Membership.id.desc()).limit(1000)).all()
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_({row.user_id for row in rows}))).all()} if rows else {}
    out = []
    for row in rows:
        item = membership_out(row)
        if active_only and not item["active"]: continue
        user = users.get(row.user_id)
        out.append({**item, "user_id": row.user_id, "name": user.name if user else None, "email": user.email if user else None})
    return out


@purchases_router.post("/admin/memberships", status_code=201)
def admin_grant_membership(data: AdminMembershipIn, db: Db, _: User = Depends(admin_user)):
    """Gives a customer VIP for `days` (a gift, a complaint, an influencer), extending any current membership."""
    user = db.scalar(select(User).where(User.email == str(data.email).lower()))
    if not user: raise HTTPException(404, "No customer account with that email")
    row = start_or_extend(db, user.id, data.days, order_id=None, price_cents=0, source="admin", note=data.note)
    db.commit(); db.refresh(row)
    return {**membership_out(row), "user_id": user.id, "name": user.name, "email": user.email}


@purchases_router.post("/admin/memberships/{membership_id}/cancel")
def admin_cancel_membership(membership_id: int, db: Db, _: User = Depends(admin_user)):
    row = db.get(Membership, membership_id)
    if not row: raise HTTPException(404, "Membership not found")
    row.status = "cancelled"; db.commit(); db.refresh(row)
    return membership_out(row)


@purchases_router.get("/admin/orders/{number}/gift-cards")
def admin_order_gift_cards(number: str, db: Db, _: User = Depends(admin_user)):
    """The cards an order bought, with full codes: printed cards need theirs on the card that ships."""
    from .promotions import format_gift_code
    order = db.scalar(select(Order).where(Order.number == number.upper()))
    if not order: raise HTTPException(404, "Order not found")
    cards = db.scalars(select(GiftCard).where(GiftCard.order_id == order.id).order_by(GiftCard.id)).all()
    return [{"id": c.id, "code": format_gift_code(c.code), "format": c.format, "amount": to_amount(c.initial_cents),
             "balance": to_amount(c.balance_cents), "active": c.active, "delivered_at": c.delivered_at,
             "recipient_name": c.recipient_name, "recipient_email": c.recipient_email, "sender_name": c.sender_name,
             "message": c.message} for c in cards]


def cart_rows_of_kind(db: Session, key: str, kind: str) -> list[CartItem]:
    return list(db.scalars(select(CartItem).join(Product, Product.id == CartItem.product_id)
                           .where(CartItem.cart_key == key, Product.kind == kind)).all())
