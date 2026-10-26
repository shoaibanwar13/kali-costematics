"""Minis and discovery sets, and the credit they earn toward the full size.

A mini is an ordinary product that names its full size (`mini_of_id`). A discovery set is an ordinary product that
lists what is inside it (`contains`). Either can carry a credit (`credit_cents`): once the order is paid, the
shopper gets a one-use code worth that much off the full size (for a set: off the full size of anything in it),
valid for a limited time. That turns a low-risk first purchase into a reason to come back for the real thing.

The credit is a discount code restricted to those products and to the buyer (promotions.py does the checking),
so it flows through the same bag and checkout as any other code. An order that is cancelled or refunded takes
its unused credit with it.
"""
import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import defaults, emails
from .content import setting
from .database import get_db
from .models import DiscountCode, Order, Product, User, as_ref, now
from .money import to_amount
from .schemas import as_utc
from .security import current_user

minis_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def cfg(db: Session) -> dict:
    return {**defaults.MINIS, **(setting(db, "minis", {}) or {})}


def resolve(db: Session, value: str | int) -> Product:
    """A product from its id or slug (the admin's mini-of and what's-inside fields)."""
    text = str(value).strip()
    product = db.get(Product, int(text)) if text.isdigit() else db.scalar(select(Product).where(Product.slug == text.lower()))
    if not product or product.kind != "product": raise HTTPException(422, f"No product '{value}'")
    return product


def apply_links(db: Session, product: Product, *, mini_of=..., contains=...) -> None:
    """Sets what the product is a mini of and what a set contains. `...` leaves a field alone."""
    if mini_of is not ...:
        if mini_of in (None, ""): product.mini_of_id = None
        else:
            parent = resolve(db, mini_of)
            if parent.id == product.id: raise HTTPException(422, "A product cannot be a mini of itself")
            if parent.mini_of_id: raise HTTPException(422, f"{parent.name} is itself a mini; choose the full size")
            product.mini_of_id = parent.id
    if contains is not ...:
        rows = [resolve(db, value) for value in (contains or [])]
        if any(row.id == product.id for row in rows): raise HTTPException(422, "A set cannot contain itself")
        product.contains = list(dict.fromkeys(row.id for row in rows))
    db.info.pop("minis_by_parent", None)


def targets(db: Session, product: Product) -> list[int]:
    """The full-size products this product's credit is good for."""
    if product.mini_of_id: return [product.mini_of_id]
    found = []
    for item in db.scalars(select(Product).where(Product.id.in_([i for i in (product.contains or []) if isinstance(i, int)] or [0]))).all():
        found.append(item.mini_of_id or item.id)
    return list(dict.fromkeys(found))


def new_code(db: Session, prefix: str) -> str:
    # Stored the way every code is (promotions.normalise): letters and digits only, so no dash.
    while True:
        code = prefix + "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))
        if not db.scalar(select(DiscountCode.id).where(DiscountCode.code == code)): return code


def issue_credits(db: Session, order: Order) -> list[tuple[str, emails.Message]]:
    """Once the order is paid: one code for all the credit its minis and sets earned. Safe to call repeatedly."""
    settings = cfg(db)
    if not settings.get("enabled", True) or order.payment_status != "paid" or order.status in ("cancelled", "refunded"): return []
    if db.scalar(select(DiscountCode.id).where(DiscountCode.source_order_id == order.id)): return []
    # Credit is spent by the email it belongs to; an order placed with a phone number only has nowhere to send it.
    if not order.email: return []
    total, good_for = 0, []
    for item in order.items:
        product = db.get(Product, item.product_id)
        if not product or item.kind != "product" or not product.credit_cents: continue
        where = targets(db, product)
        if not where: continue
        total += product.credit_cents * item.quantity
        good_for += where
    if total <= 0: return []
    days = max(1, int(settings.get("credit_days", 60) or 60))
    prefix = "".join(ch for ch in str(settings.get("code_prefix") or "FULL").upper() if ch.isalnum())[:8] or "FULL"
    code = DiscountCode(code=new_code(db, prefix), kind="amount", value=total, description=f"Credit toward the full size, from order {order.number}",
                        product_ids=list(dict.fromkeys(good_for)), owner_email=order.email.lower(), source_order_id=order.id,
                        usage_limit=1, ends_at=now() + timedelta(days=days), active=True)
    db.add(code); db.flush()
    products = db.scalars(select(Product).where(Product.id.in_(code.product_ids), Product.active.is_(True))).all()
    if not products: return []  # nothing to spend it on yet; the code still waits in the account
    return [(order.email, emails.full_size_credit(order, code, products))]


def revoke_credits(db: Session, order: Order) -> None:
    """On cancel or refund: credit that has not been spent goes with the order."""
    for code in db.scalars(select(DiscountCode).where(DiscountCode.source_order_id == order.id, DiscountCode.used_count == 0)).all():
        code.active = False


def credit_out(db: Session, code: DiscountCode) -> dict:
    products = db.scalars(select(Product).where(Product.id.in_(code.product_ids or [0]), Product.active.is_(True)).order_by(Product.sort, Product.id)).all()
    order = db.get(Order, code.source_order_id) if code.source_order_id else None
    return {"code": code.code, "amount": to_amount(code.value), "expires_at": code.ends_at, "order_number": order.number if order else None,
            "products": [as_ref(product) for product in products]}


@minis_router.get("/account/credits")
def my_credits(db: Db, user: User = Depends(current_user)):
    """Full-size credit the shopper has not spent yet, the soonest to expire first."""
    rows = db.scalars(select(DiscountCode).where(DiscountCode.owner_email == user.email.lower(), DiscountCode.active.is_(True), DiscountCode.used_count == 0,
                                                 DiscountCode.source_order_id.is_not(None)).order_by(DiscountCode.ends_at)).all()
    live = [code for code in rows if not code.ends_at or as_utc(code.ends_at) > now()]
    return {"credits": [credit_out(db, code) for code in live]}
