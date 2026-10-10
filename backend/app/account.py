"""Customer self-service: profile, address book, returns and back-in-stock alerts, plus the admin
side of returns."""
import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, selectinload

from . import defaults, emails
from .config import get_settings
from .inventory import change_stock, main_branch
from .rbac import require_online_branch, require_permission
from .content import setting
from .database import get_db
from .models import (Order, OrderItem, ProductVariant, ReturnItem, ReturnRequest, SavedAddress, StockAlert, User, now)
from .money import to_amount, to_cents
from .schemas import (Address, AddressIn, AddressOut, AdminReturnUpdate, MessageOut, PasswordChangeIn, ProfileUpdate,
                      ReturnIn, ReturnItemOut, ReturnOut, StockAlertIn, UserOut, as_utc)
from .security import admin_user, current_user, hash_password, optional_user, verify_password
from .services import refund_payment, send_email

account_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]
MAX_ADDRESSES = 20
RETURN_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"
RETURNABLE_ORDER_STATUSES = {"shipped", "delivered"}
# Where each return status may go next. Anything not listed is terminal.
RETURN_FLOW = {
    "requested": {"approved", "rejected", "cancelled"},
    "approved": {"received", "refunded", "cancelled"},
    "received": {"refunded"},
}


# --- back in stock ---------------------------------------------------------------------------------------

def notify_restock(db: Session, variant: ProductVariant, background: BackgroundTasks) -> int:
    """Emails everyone waiting on `variant` and marks their alerts sent. Returns how many were queued."""
    alerts = db.scalars(select(StockAlert).where(StockAlert.variant_id == variant.id, StockAlert.notified_at.is_(None))).all()
    for alert in alerts:
        background.add_task(send_email, alert.email, *emails.back_in_stock(variant.product, variant))
        alert.notified_at = now()
    if alerts: db.commit()
    from .retention import push
    name = variant.product.name + (f" in {variant.name}" if variant.shade_hex else "")
    for user_id in {alert.user_id for alert in alerts if alert.user_id}:
        push(db, user_id, "back_in_stock", "It's back", f"{name} is back in stock.", {"route": f"/product/{variant.product.slug}"})
    return len(alerts)


@account_router.post("/stock-alerts", response_model=MessageOut, status_code=201)
def create_stock_alert(data: StockAlertIn, db: Db, user: User | None = Depends(optional_user)):
    variant = db.get(ProductVariant, data.variant_id)
    if not variant or not variant.active or not variant.product.active: raise HTTPException(404, "Variant not found")
    if variant.stock > 0: raise HTTPException(409, "Good news: this is in stock now")
    email = data.email.lower()
    exists = db.scalar(select(StockAlert.id).where(StockAlert.variant_id == variant.id, StockAlert.email == email, StockAlert.notified_at.is_(None)))
    if not exists: db.add(StockAlert(variant_id=variant.id, email=email, user_id=user.id if user else None)); db.commit()
    name = variant.product.name + (f" in {variant.name}" if variant.shade_hex else "")
    return {"message": f"We will email {email} when {name} is back."}


# --- profile -------------------------------------------------------------------------------------------------

@account_router.patch("/auth/me", response_model=UserOut)
def update_profile(data: ProfileUpdate, db: Db, user: User = Depends(current_user)):
    user.name = data.name.strip()
    if data.email and data.email.lower() != user.email:
        if not data.current_password or not verify_password(data.current_password, user.password_hash):
            raise HTTPException(403, "Enter your current password to change your email")
        if db.scalar(select(User.id).where(User.email == data.email.lower())): raise HTTPException(409, "That email is already registered")
        user.email = data.email.lower()
    db.commit(); db.refresh(user); return user


@account_router.post("/auth/change-password", response_model=MessageOut)
def change_password(data: PasswordChangeIn, background: BackgroundTasks, db: Db, user: User = Depends(current_user)):
    if not verify_password(data.current_password, user.password_hash): raise HTTPException(403, "Your current password is incorrect")
    user.password_hash = hash_password(data.new_password); db.commit()
    background.add_task(send_email, user.email, *emails.password_changed(user))
    return {"message": "Password updated."}


# --- address book ------------------------------------------------------------------------------------------------

def owned_address(db: Session, user: User, address_id: int) -> SavedAddress:
    row = db.scalar(select(SavedAddress).where(SavedAddress.id == address_id, SavedAddress.user_id == user.id))
    if not row: raise HTTPException(404, "Address not found")
    return row


def make_default(db: Session, user: User, row: SavedAddress) -> None:
    db.execute(update(SavedAddress).where(SavedAddress.user_id == user.id, SavedAddress.id != row.id).values(is_default=False))
    row.is_default = True


def address_rows(db: Session, user: User) -> list[SavedAddress]:
    return list(db.scalars(select(SavedAddress).where(SavedAddress.user_id == user.id)
                           .order_by(SavedAddress.is_default.desc(), SavedAddress.id.desc())).all())


@account_router.get("/account/addresses", response_model=list[AddressOut])
def list_addresses(db: Db, user: User = Depends(current_user)):
    return address_rows(db, user)


@account_router.post("/account/addresses", response_model=AddressOut, status_code=201)
def create_address(data: AddressIn, db: Db, user: User = Depends(current_user)):
    existing = address_rows(db, user)
    if len(existing) >= MAX_ADDRESSES: raise HTTPException(409, f"You can save up to {MAX_ADDRESSES} addresses")
    row = SavedAddress(user_id=user.id, **data.model_dump(exclude={"is_default"}))
    db.add(row); db.flush()
    if data.is_default or not existing: make_default(db, user, row)
    db.commit(); db.refresh(row); return row


@account_router.put("/account/addresses/{address_id}", response_model=AddressOut)
def update_address(address_id: int, data: AddressIn, db: Db, user: User = Depends(current_user)):
    row = owned_address(db, user, address_id)
    for key, value in data.model_dump(exclude={"is_default"}).items(): setattr(row, key, value)
    if data.is_default: make_default(db, user, row)
    db.commit(); db.refresh(row); return row


@account_router.delete("/account/addresses/{address_id}", status_code=204)
def delete_address(address_id: int, db: Db, user: User = Depends(current_user)):
    row = owned_address(db, user, address_id)
    was_default = row.is_default
    db.delete(row); db.flush()
    if was_default:
        successor = db.scalar(select(SavedAddress).where(SavedAddress.user_id == user.id).order_by(SavedAddress.id.desc()))
        if successor: successor.is_default = True
    db.commit()


def save_checkout_address(db: Session, user: User, address: Address) -> None:
    """Adds a checkout address to the book unless an identical one is already there."""
    fields = address.model_dump()
    for row in address_rows(db, user):
        if all(str(getattr(row, key) or "").strip().lower() == str(value or "").strip().lower() for key, value in fields.items()): return
    if len(address_rows(db, user)) >= MAX_ADDRESSES: return
    row = SavedAddress(user_id=user.id, **fields); db.add(row); db.flush()
    if len(address_rows(db, user)) == 1: row.is_default = True


# --- returns ----------------------------------------------------------------------------------------------------------

def return_out(ret: ReturnRequest) -> ReturnOut:
    return ReturnOut(number=ret.number, order_number=ret.order.number, email=ret.email, status=ret.status, notes=ret.notes,
                     resolution_note=ret.resolution_note, refund=to_amount(ret.refund_cents), created_at=ret.created_at,
                     restocked=ret.restocked, refund_reference=ret.refund_reference,
                     items=[ReturnItemOut(order_item_id=item.order_item_id, product_name=item.order_item.product_name, shade=item.order_item.shade,
                                          quantity=item.quantity, reason=item.reason) for item in ret.items])


def already_returned(db: Session, order_item_id: int) -> int:
    return db.scalar(select(func.coalesce(func.sum(ReturnItem.quantity), 0)).join(ReturnRequest, ReturnRequest.id == ReturnItem.return_id)
                     .where(ReturnItem.order_item_id == order_item_id, ReturnRequest.status.not_in(("rejected", "cancelled")))) or 0


def load_order(db: Session, number: str, email: str | None, user: User | None) -> Order:
    order = db.scalar(select(Order).options(selectinload(Order.items)).where(Order.number == number.upper()))
    owns = order is not None and ((user is not None and order.user_id == user.id) or (email is not None and order.email == email.lower()))
    if not owns: raise HTTPException(404, "Order not found")
    return order


def return_window_days(db: Session) -> int:
    return int((setting(db, "returns", defaults.RETURNS) or {}).get("window_days", 30))


@account_router.get("/returns/eligibility")
def return_eligibility(db: Db, number: str = Query(min_length=4, max_length=40), email: str | None = Query(default=None, max_length=255),
                       user: User | None = Depends(optional_user)):
    """What can still be returned from an order, so the client can render the form."""
    order = load_order(db, number, email, user)
    window = return_window_days(db)
    deadline = as_utc(order.created_at) + timedelta(days=window)
    problem = None
    if order.status not in RETURNABLE_ORDER_STATUSES: problem = "Returns open once your order has shipped."
    elif now() > deadline: problem = f"The {window}-day return window for this order has closed."
    items = [{"order_item_id": item.id, "product_name": item.product_name, "shade": item.shade, "purchased": item.quantity,
              "returnable": 0 if item.kind != "product" else max(0, item.quantity - already_returned(db, item.id)),
              "unit_price": item.unit_price} for item in order.items]
    return {"order_number": order.number, "eligible": problem is None and any(i["returnable"] for i in items), "reason": problem,
            "deadline": deadline, "window_days": window, "items": items}


@account_router.post("/returns", response_model=ReturnOut, status_code=201)
def create_return(data: ReturnIn, background: BackgroundTasks, db: Db, user: User | None = Depends(optional_user)):
    order = load_order(db, data.order_number, data.email, user)
    if order.status not in RETURNABLE_ORDER_STATUSES: raise HTTPException(409, "Returns open once your order has shipped")
    window = return_window_days(db)
    if now() > as_utc(order.created_at) + timedelta(days=window): raise HTTPException(409, f"The {window}-day return window has closed")
    items = {item.id: item for item in order.items}
    requested: dict[int, int] = {}
    for line in data.items:
        if line.order_item_id not in items: raise HTTPException(422, "That item is not part of this order")
        if items[line.order_item_id].kind != "product": raise HTTPException(422, "Gift cards and memberships can't be returned. Contact us for help.")
        requested[line.order_item_id] = requested.get(line.order_item_id, 0) + line.quantity
    for item_id, quantity in requested.items():
        if quantity > items[item_id].quantity - already_returned(db, item_id):
            raise HTTPException(409, f"Only {items[item_id].quantity - already_returned(db, item_id)} of {items[item_id].product_name} can still be returned")
    number = new_return_number(db)
    ret = ReturnRequest(number=number, order_id=order.id, user_id=order.user_id, email=order.email, notes=data.notes,
                        items=[ReturnItem(order_item_id=line.order_item_id, quantity=line.quantity, reason=line.reason) for line in data.items])
    db.add(ret); db.commit(); db.refresh(ret)
    background.add_task(send_email, ret.email, *emails.return_update(ret))
    return return_out(ret)


def new_return_number(db: Session) -> str:
    while True:
        number = "RMA-" + "".join(secrets.choice(RETURN_ALPHABET) for _ in range(8))
        if not db.scalar(select(ReturnRequest.id).where(ReturnRequest.number == number)): return number


@account_router.get("/returns", response_model=list[ReturnOut])
def my_returns(db: Db, user: User = Depends(current_user)):
    rows = db.scalars(select(ReturnRequest).where((ReturnRequest.user_id == user.id) | (ReturnRequest.email == user.email))
                      .order_by(ReturnRequest.created_at.desc())).all()
    return [return_out(row) for row in rows]


def owned_return(db: Session, number: str, email: str | None, user: User | None) -> ReturnRequest:
    ret = db.scalar(select(ReturnRequest).where(ReturnRequest.number == number.upper()))
    owns = ret is not None and ((user is not None and (ret.user_id == user.id or ret.email == user.email)) or (email is not None and ret.email == email.lower()))
    if not owns: raise HTTPException(404, "Return not found")
    return ret


@account_router.get("/returns/{number}", response_model=ReturnOut)
def get_return(number: str, db: Db, email: str | None = Query(default=None, max_length=255), user: User | None = Depends(optional_user)):
    return return_out(owned_return(db, number, email, user))


@account_router.post("/returns/{number}/cancel", response_model=ReturnOut)
def cancel_return(number: str, db: Db, email: str | None = Query(default=None, max_length=255), user: User | None = Depends(optional_user)):
    ret = owned_return(db, number, email, user)
    if ret.status != "requested": raise HTTPException(409, "Only a return that has not been reviewed yet can be cancelled")
    ret.status = "cancelled"; db.commit(); db.refresh(ret)
    return return_out(ret)


# --- admin returns ---------------------------------------------------------------------------------------------------------

def default_refund_cents(order: Order, ret: ReturnRequest) -> int:
    """The returned items' share of what the customer actually paid: merchandise after discount,
    plus the matching share of tax. Shipping is not refunded."""
    value = sum(item.order_item.unit_price_cents * item.quantity for item in ret.items)
    if not order.subtotal_cents: return 0
    paid_for_goods = order.subtotal_cents - (order.discount_cents or 0) + order.tax_cents
    return round(paid_for_goods * value / order.subtotal_cents)


def restock(db: Session, ret: ReturnRequest, background: BackgroundTasks) -> None:
    for item in ret.items:
        variant = db.get(ProductVariant, item.order_item.variant_id) if item.order_item.variant_id else None
        if variant is None: continue
        was_empty = variant.stock <= 0
        change_stock(db, variant.id, main_branch(db).id, delta=item.quantity,
                     reason="customer_return", reference=ret.number)
        db.flush()
        if was_empty and variant.active: notify_restock(db, variant, background)
    ret.restocked = True


def issue_refund(db: Session, order: Order, ret: ReturnRequest, amount_cents: int) -> str:
    """Refunds card-paid money through Stripe first, then puts any remainder back on the gift card
    that paid for it. Cash-on-delivery refunds are recorded for the team to pay out manually."""
    from . import promotions
    prior = db.scalar(select(func.coalesce(func.sum(ReturnRequest.refund_cents), 0))
                      .where(ReturnRequest.order_id == order.id, ReturnRequest.status == "refunded", ReturnRequest.id != ret.id)) or 0
    refundable = order.total_cents - prior
    if amount_cents > refundable: raise HTTPException(409, f"At most {emails.money(refundable)} is left to refund on this order")
    card_paid = order.total_cents - (order.gift_card_cents or 0)
    card_part = max(0, min(amount_cents, card_paid - min(prior, card_paid)))
    references = []
    if card_part and order.payment_method in ("card", "paypal") and order.payment_intent_id:
        if get_settings().stripe_secret_key:
            references.append(refund_payment(order.payment_intent_id, card_part, ret.number))
        else:
            references.append("manual-card")
    elif card_part:
        references.append("manual")
    gift_part = amount_cents - card_part
    if gift_part and order.gift_card_id:
        promotions.credit_gift_card(db, order.gift_card_id, gift_part, order.id, f"Refund {ret.number}")
        references.append("gift-card")
    return ",".join(references) or "none"


@account_router.get("/admin/returns", response_model=list[ReturnOut])
def admin_returns(db: Db, response: Response, status: str | None = None, _: User = Depends(admin_user)):
    stmt = select(ReturnRequest).order_by(ReturnRequest.created_at.desc())
    if status: stmt = stmt.where(ReturnRequest.status == status)
    response.headers["X-Total-Count"] = str(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)
    return [return_out(row) for row in db.scalars(stmt).all()]


@account_router.get("/admin/returns/{number}", response_model=ReturnOut)
def admin_return(number: str, db: Db, _: User = Depends(admin_user)):
    ret = db.scalar(select(ReturnRequest).where(ReturnRequest.number == number.upper()))
    if not ret: raise HTTPException(404, "Return not found")
    return return_out(ret)


@account_router.patch("/admin/returns/{number}", response_model=ReturnOut)
def admin_update_return(number: str, data: AdminReturnUpdate, background: BackgroundTasks, db: Db, _: User = Depends(admin_user)):
    ret = db.scalar(select(ReturnRequest).where(ReturnRequest.number == number.upper()))
    if not ret: raise HTTPException(404, "Return not found")
    if data.status != ret.status and data.status not in RETURN_FLOW.get(ret.status, set()):
        raise HTTPException(409, f"A {ret.status} return cannot move to {data.status}")
    order = db.scalar(select(Order).options(selectinload(Order.items)).where(Order.id == ret.order_id))
    if data.resolution_note is not None: ret.resolution_note = data.resolution_note
    if data.restock and data.status in ("received", "refunded") and not ret.restocked:
        require_permission(db, _, "inventory.adjust")
        require_online_branch(db, _)
        restock(db, ret, background)
    if data.status == "refunded" and ret.status != "refunded":
        require_permission(db, _, "returns.refund")
        amount = to_cents(data.refund_amount) if data.refund_amount is not None else default_refund_cents(order, ret)
        ret.refund_reference = issue_refund(db, order, ret, amount)
        ret.refund_cents = amount
        # The order is refunded once every unit on it has been refunded.
        refunded_units = db.scalar(select(func.coalesce(func.sum(ReturnItem.quantity), 0)).join(ReturnRequest, ReturnRequest.id == ReturnItem.return_id)
                                   .where(ReturnRequest.order_id == order.id, (ReturnRequest.status == "refunded") | (ReturnRequest.id == ret.id))) or 0
        if refunded_units >= sum(item.quantity for item in order.items) and order.status != "refunded":
            from .loyalty import on_order_status
            on_order_status(db, order, "refunded")
            order.status = "refunded"
    changed = data.status != ret.status
    ret.status = data.status
    db.commit(); db.refresh(ret)
    if changed: background.add_task(send_email, ret.email, *emails.return_update(ret))
    return return_out(ret)
