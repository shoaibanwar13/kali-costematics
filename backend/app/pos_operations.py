"""Pilot branch till shifts, counter returns, and branch sales reporting."""
import hashlib
import json
import secrets
from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .database import get_db
from .inventory import change_stock
from .models import Branch, Order, PosReturn, PosSale, PosSaleItem, PosShift, User
from .money import to_amount, to_cents
from .pos import branch_for_sale
from .rbac import assigned_branch_ids
from .security import admin_user

operations_router = APIRouter(prefix="/admin/pos/operations")
Db = Annotated[Session, Depends(get_db)]
Staff = Annotated[User, Depends(admin_user)]


class OpenShiftIn(BaseModel):
    branch_id: int = Field(gt=0)
    opening_cash: float = Field(ge=0, le=1_000_000)


class CloseShiftIn(BaseModel):
    counted_cash: float = Field(ge=0, le=1_000_000)
    note: str | None = Field(default=None, max_length=300)


class ReturnIn(BaseModel):
    sale_number: str = Field(min_length=4, max_length=40)
    sale_item_id: int = Field(gt=0)
    quantity: int = Field(gt=0, le=1000)
    request_key: str = Field(min_length=8, max_length=80, pattern=r"^[A-Za-z0-9_-]+$")
    refund_method: Literal["cash", "card_terminal", "transfer"]
    refund_confirmed: bool
    refund_reference: str | None = Field(default=None, max_length=120)
    restock: bool
    reason: str = Field(min_length=3, max_length=300)


def pilot_branch(db: Session, staff: User, branch_id: int) -> Branch:
    branch = branch_for_sale(db, staff, branch_id)
    if not branch.pos_operations_enabled:
        raise HTTPException(409, "Daily POS operations are not enabled for this branch yet")
    return branch


def open_shift(db: Session, branch_id: int, *, lock: bool = False) -> PosShift | None:
    stmt = select(PosShift).where(PosShift.branch_id == branch_id, PosShift.closed_at.is_(None))
    return db.scalar(stmt.with_for_update() if lock else stmt)


def shift_totals(db: Session, shift: PosShift) -> dict:
    sales = db.scalars(select(PosSale).where(PosSale.shift_id == shift.id)).all()
    refunds = db.scalars(select(PosReturn).where(PosReturn.shift_id == shift.id)).all()
    cash_sales = sum(sale.total_cents for sale in sales if sale.payment_method == "cash")
    cash_refunds = sum(row.refund_cents for row in refunds if row.refund_method == "cash")
    expected = shift.opening_cents + cash_sales - cash_refunds
    return {"sale_count": len(sales), "sales": to_amount(sum(sale.total_cents for sale in sales)),
            "cash_sales": to_amount(cash_sales), "refund_count": len(refunds),
            "refunds": to_amount(sum(row.refund_cents for row in refunds)),
            "cash_refunds": to_amount(cash_refunds), "expected_cash": to_amount(expected)}


def shift_out(db: Session, shift: PosShift) -> dict:
    return {"id": shift.id, "branch_id": shift.branch_id, "opened_by": shift.opened_by,
            "closed_by": shift.closed_by, "opened_at": shift.opened_at, "closed_at": shift.closed_at,
            "opening_cash": to_amount(shift.opening_cents),
            "counted_cash": to_amount(shift.counted_cents) if shift.counted_cents is not None else None,
            "difference": to_amount(shift.difference_cents) if shift.difference_cents is not None else None,
            "note": shift.note, **shift_totals(db, shift)}


def return_out(row: PosReturn, sale: PosSale, item: PosSaleItem) -> dict:
    return {"number": row.number, "sale_number": sale.number, "sale_item_id": item.id,
            "product_name": item.product_name, "variant_name": item.variant_name,
            "branch_id": row.branch_id, "shift_id": row.shift_id, "actor_id": row.actor_id,
            "quantity": row.quantity, "refund": to_amount(row.refund_cents),
            "refund_method": row.refund_method, "refund_reference": row.refund_reference,
            "restocked": row.restocked, "reason": row.reason, "created_at": row.created_at}


def line_refundable_cents(sale: PosSale, item: PosSaleItem) -> int:
    """Allocate the receipt's fixed discount once, deterministically by variant ID."""
    items = sorted(sale.items, key=lambda row: row.variant_id)
    allocated = 0
    for index, line in enumerate(items):
        share = (sale.discount_cents * line.line_total_cents // sale.subtotal_cents
                 if index < len(items) - 1 and sale.subtotal_cents else sale.discount_cents - allocated)
        if line.id == item.id:
            return line.line_total_cents - share
        allocated += share
    raise HTTPException(404, "Receipt line not found")


def refund_quote(db: Session, sale: PosSale, item: PosSaleItem, quantity: int) -> dict:
    returned = db.scalar(select(func.coalesce(func.sum(PosReturn.quantity), 0))
                         .where(PosReturn.sale_item_id == item.id)) or 0
    if returned + quantity > item.quantity:
        raise HTTPException(409, "Return quantity exceeds units sold on this receipt")
    net = line_refundable_cents(sale, item)
    amount = net * (returned + quantity) // item.quantity - net * returned // item.quantity
    return {"sale_number": sale.number, "sale_item_id": item.id,
            "quantity": quantity, "remaining": item.quantity - returned,
            "refund_cents": amount, "refund": to_amount(amount)}


@operations_router.get("/shifts")
def shifts(db: Db, staff: Staff, branch_id: int, limit: int = Query(20, ge=1, le=100)):
    branch_for_sale(db, staff, branch_id)
    rows = db.scalars(select(PosShift).where(PosShift.branch_id == branch_id)
                      .order_by(PosShift.id.desc()).limit(limit)).all()
    return [shift_out(db, row) for row in rows]


@operations_router.post("/shifts", status_code=201)
def start_shift(data: OpenShiftIn, db: Db, staff: Staff):
    pilot_branch(db, staff, data.branch_id)
    if open_shift(db, data.branch_id):
        raise HTTPException(409, "A till shift is already open for this branch")
    shift = PosShift(branch_id=data.branch_id, opened_by=staff.id,
                     opening_cents=to_cents(data.opening_cash))
    db.add(shift)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "A till shift is already open for this branch")
    return shift_out(db, shift)


@operations_router.post("/shifts/{shift_id}/close")
def finish_shift(shift_id: int, data: CloseShiftIn, db: Db, staff: Staff):
    shift = db.scalar(select(PosShift).where(PosShift.id == shift_id).with_for_update())
    if not shift:
        raise HTTPException(404, "Till shift not found")
    pilot_branch(db, staff, shift.branch_id)
    if shift.closed_at is not None:
        raise HTTPException(409, "Till shift is already closed")
    if shift.opened_by != staff.id and not staff.is_admin:
        raise HTTPException(403, "Only the opening cashier or owner can close this shift")
    expected = shift.opening_cents + sum(sale.total_cents for sale in db.scalars(
        select(PosSale).where(PosSale.shift_id == shift.id, PosSale.payment_method == "cash")))
    expected -= sum(row.refund_cents for row in db.scalars(
        select(PosReturn).where(PosReturn.shift_id == shift.id, PosReturn.refund_method == "cash")))
    shift.expected_cents = expected
    shift.counted_cents = to_cents(data.counted_cash)
    shift.difference_cents = shift.counted_cents - expected
    shift.note = (data.note or "").strip() or None
    shift.closed_by = staff.id
    shift.closed_at = datetime.now(timezone.utc)
    db.commit()
    return shift_out(db, shift)


@operations_router.get("/returns")
def returns(db: Db, staff: Staff, branch_id: int, limit: int = Query(50, ge=1, le=200)):
    branch_for_sale(db, staff, branch_id)
    rows = db.execute(select(PosReturn, PosSale, PosSaleItem)
                      .join(PosSale, PosSale.id == PosReturn.sale_id)
                      .join(PosSaleItem, PosSaleItem.id == PosReturn.sale_item_id)
                      .where(PosReturn.branch_id == branch_id)
                      .order_by(PosReturn.id.desc()).limit(limit)).all()
    return [return_out(row, sale, item) for row, sale, item in rows]


@operations_router.get("/returns/quote")
def quote_return(db: Db, staff: Staff, sale_number: str, sale_item_id: int, quantity: int = Query(ge=1)):
    sale = db.scalar(select(PosSale).where(PosSale.number == sale_number.upper()))
    if not sale:
        raise HTTPException(404, "Counter receipt not found")
    branch_for_sale(db, staff, sale.branch_id)
    item = db.get(PosSaleItem, sale_item_id)
    if not item or item.sale_id != sale.id:
        raise HTTPException(404, "Receipt line not found")
    return refund_quote(db, sale, item, quantity)


@operations_router.post("/returns", status_code=201)
def create_return(data: ReturnIn, db: Db, staff: Staff):
    fingerprint = hashlib.sha256(json.dumps(data.model_dump(exclude={"request_key"}),
                                     sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    previous = db.scalar(select(PosReturn).where(PosReturn.request_key == data.request_key))
    if previous:
        branch_for_sale(db, staff, previous.branch_id)
        if previous.actor_id != staff.id or previous.request_fingerprint != fingerprint:
            raise HTTPException(409, "Return request key is already used")
        return return_out(previous, db.get(PosSale, previous.sale_id), db.get(PosSaleItem, previous.sale_item_id))
    if not data.refund_confirmed:
        raise HTTPException(422, "Confirm the refund was given before recording it")
    sale = db.scalar(select(PosSale).where(PosSale.number == data.sale_number.upper()))
    if not sale:
        raise HTTPException(404, "Counter receipt not found")
    pilot_branch(db, staff, sale.branch_id)
    shift = open_shift(db, sale.branch_id, lock=True)
    if not shift:
        raise HTTPException(409, "Open a till shift before recording a counter refund")
    sale = db.scalar(select(PosSale).where(PosSale.id == sale.id).with_for_update())
    item = db.get(PosSaleItem, data.sale_item_id)
    if not item or item.sale_id != sale.id:
        raise HTTPException(404, "Receipt line not found")
    quoted = refund_quote(db, sale, item, data.quantity)
    row = PosReturn(number="PR-" + secrets.token_hex(6).upper(), request_key=data.request_key,
                    request_fingerprint=fingerprint, sale_id=sale.id, sale_item_id=item.id,
                    branch_id=sale.branch_id, shift_id=shift.id, actor_id=staff.id,
                    quantity=data.quantity, refund_cents=quoted["refund_cents"],
                    refund_method=data.refund_method,
                    refund_reference=(data.refund_reference or "").strip() or None,
                    restocked=data.restock, reason=data.reason.strip())
    db.add(row)
    try:
        db.flush()
        if row.restocked:
            change_stock(db, item.variant_id, sale.branch_id, delta=data.quantity,
                         actor_id=staff.id, reason="pos_return", reference=row.number,
                         note=row.reason)
        db.commit()
    except IntegrityError:
        db.rollback()
        previous = db.scalar(select(PosReturn).where(PosReturn.request_key == data.request_key))
        if previous and previous.actor_id == staff.id and previous.request_fingerprint == fingerprint:
            branch_for_sale(db, staff, previous.branch_id)
            return return_out(previous, db.get(PosSale, previous.sale_id), db.get(PosSaleItem, previous.sale_item_id))
        raise HTTPException(409, "Return could not be saved; retry with a new request key")
    return return_out(row, sale, item)


@operations_router.get("/report")
def sales_report(db: Db, staff: Staff, branch_id: int | None = None,
                 since: datetime | None = None, until: datetime | None = None):
    if since and until and since >= until:
        raise HTTPException(422, "Report start must be before the end")
    if branch_id is None:
        if not staff.is_admin:
            raise HTTPException(403, "Only the owner can view all-branch sales")
        branches = db.scalars(select(Branch).order_by(Branch.id)).all()
    else:
        branches = [branch_for_sale(db, staff, branch_id)]
    assigned = assigned_branch_ids(db, staff)
    if assigned is not None:
        branches = [branch for branch in branches if branch.id in assigned]
    result = []
    for branch in branches:
        sales_stmt = select(PosSale).where(PosSale.branch_id == branch.id)
        returns_stmt = select(PosReturn).where(PosReturn.branch_id == branch.id)
        if since:
            sales_stmt = sales_stmt.where(PosSale.created_at >= since)
            returns_stmt = returns_stmt.where(PosReturn.created_at >= since)
        if until:
            sales_stmt = sales_stmt.where(PosSale.created_at < until)
            returns_stmt = returns_stmt.where(PosReturn.created_at < until)
        sales = db.scalars(sales_stmt).all()
        returned = db.scalars(returns_stmt).all()
        gross = sum(row.total_cents for row in sales)
        refunded = sum(row.refund_cents for row in returned)
        result.append({"branch_id": branch.id, "branch_name": branch.name,
                       "sale_count": len(sales), "gross": to_amount(gross),
                       "discounts": to_amount(sum(row.discount_cents for row in sales)),
                       "return_count": len(returned), "refunded": to_amount(refunded),
                       "net": to_amount(gross - refunded),
                       "cash": to_amount(sum(row.total_cents for row in sales if row.payment_method == "cash")),
                       "card_terminal": to_amount(sum(row.total_cents for row in sales if row.payment_method == "card_terminal")),
                       "transfer": to_amount(sum(row.total_cents for row in sales if row.payment_method == "transfer"))})
    online = None
    if branch_id is None and staff.is_admin:
        stmt = select(Order)
        if since: stmt = stmt.where(Order.created_at >= since)
        if until: stmt = stmt.where(Order.created_at < until)
        orders = db.scalars(stmt).all()
        online = {"placed_orders": len(orders), "placed_value": to_amount(sum(o.total_cents for o in orders)),
                  "note": "Website and mobile app orders share the online order queue; placed value is not collected cash."}
    return {"branches": result, "total": {"sale_count": sum(row["sale_count"] for row in result),
            "gross": round(sum(row["gross"] for row in result), 2),
            "refunded": round(sum(row["refunded"] for row in result), 2),
            "net": round(sum(row["net"] for row in result), 2)}, "online": online}
