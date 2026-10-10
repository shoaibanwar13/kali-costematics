"""Branch-scoped counter sales. Payment is recorded, never charged by this API."""
import secrets
import hashlib
import json
from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from .database import get_db
from .inventory import change_stock
from .models import Branch, InventoryLevel, PosSale, PosSaleItem, PosShift, Product, ProductVariant, User
from .money import to_amount, to_cents
from .rbac import has_permission, require_branch
from .security import admin_user

pos_router = APIRouter(prefix="/admin/pos")
Db = Annotated[Session, Depends(get_db)]
Staff = Annotated[User, Depends(admin_user)]


class SaleLineIn(BaseModel):
    variant_id: int = Field(gt=0)
    quantity: int = Field(gt=0, le=1000)


class SaleIn(BaseModel):
    branch_id: int = Field(gt=0)
    request_key: str = Field(min_length=8, max_length=80, pattern=r"^[A-Za-z0-9_-]+$")
    payment_method: Literal["cash", "card_terminal", "transfer"]
    expected_total_cents: int = Field(ge=0)
    discount_cents: int = Field(default=0, ge=0)
    payment_confirmed: bool = False
    payment_reference: str | None = Field(default=None, max_length=120)
    # Cash received; terminal and transfer payments are only recorded after confirmation.
    tendered: float | None = Field(default=None, ge=0)
    items: list[SaleLineIn] = Field(min_length=1, max_length=100)


class QuoteIn(BaseModel):
    branch_id: int = Field(gt=0)
    discount_cents: int = Field(default=0, ge=0)
    items: list[SaleLineIn] = Field(min_length=1, max_length=100)


def request_fingerprint(data: SaleIn) -> str:
    payload = data.model_dump(exclude={"request_key"})
    payload["items"] = sorted(payload["items"], key=lambda item: item["variant_id"])
    return hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def unique_lines(items: list[SaleLineIn]) -> list[SaleLineIn]:
    if len({line.variant_id for line in items}) != len(items):
        raise HTTPException(422, "Combine duplicate variants into one line")
    return sorted(items, key=lambda item: item.variant_id)


def priced_lines(db: Session, items: list[SaleLineIn], *, lock: bool = False) -> list[dict]:
    result = []
    for line in unique_lines(items):
        statement = select(ProductVariant).where(ProductVariant.id == line.variant_id)
        variant = db.scalar(statement.with_for_update() if lock else statement)
        if not variant or not variant.active or not variant.product.active:
            raise HTTPException(409, f"Variant {line.variant_id} is no longer on sale")
        if lock:
            db.refresh(variant, with_for_update=True)
        result.append({"variant": variant, "quantity": line.quantity, "price_cents": variant.unit_price_cents})
    return result


def branch_for_sale(db: Session, staff: User, branch_id: int) -> Branch:
    require_branch(db, staff, branch_id)
    branch = db.get(Branch, branch_id)
    if not branch or not branch.active:
        raise HTTPException(404, "Active branch not found")
    return branch


def variant_out(variant: ProductVariant, product: Product, quantity: int) -> dict:
    return {"variant_id": variant.id, "product_id": product.id, "product_name": product.name,
            "variant_name": variant.name, "sku": variant.sku, "barcode": variant.barcode,
            "price": to_amount(variant.unit_price_cents), "image_url": variant.image_url or product.image_url,
            "branch_stock": quantity}


def sale_out(sale: PosSale) -> dict:
    return {"id": sale.id, "number": sale.number, "branch_id": sale.branch_id, "branch_name": sale.branch_name,
            "branch_address": sale.branch_address, "cashier_id": sale.cashier_id, "shift_id": sale.shift_id,
            "payment_method": sale.payment_method, "payment_reference": sale.payment_reference,
            "payment_confirmed_at": sale.payment_confirmed_at,
            "subtotal": to_amount(sale.subtotal_cents), "discount": to_amount(sale.discount_cents),
            "total": to_amount(sale.total_cents), "tendered": to_amount(sale.tendered_cents),
            "change": to_amount(sale.change_cents), "created_at": sale.created_at,
            "items": [{"id": item.id, "variant_id": item.variant_id, "product_name": item.product_name,
                       "variant_name": item.variant_name, "sku": item.sku, "barcode": item.barcode,
                       "quantity": item.quantity, "unit_price": to_amount(item.unit_price_cents),
                       "line_total": to_amount(item.line_total_cents)} for item in sale.items]}


@pos_router.get("/lookup")
def lookup_variant(db: Db, staff: Staff, branch_id: int, code: str = Query(min_length=1, max_length=120)):
    branch_for_sale(db, staff, branch_id)
    value = code.strip()
    if not value:
        raise HTTPException(422, "Enter a barcode or SKU")
    row = db.execute(select(ProductVariant, Product, InventoryLevel.quantity)
                     .join(Product, ProductVariant.product_id == Product.id)
                     .outerjoin(InventoryLevel, (InventoryLevel.variant_id == ProductVariant.id) &
                                (InventoryLevel.branch_id == branch_id))
                     .where(ProductVariant.barcode == value.upper(), ProductVariant.active.is_(True),
                            Product.active.is_(True))).first()
    if row is not None:
        conflicting_sku = db.scalar(select(ProductVariant.id).where(ProductVariant.sku == value,
                              ProductVariant.id != row[0].id, ProductVariant.active.is_(True)))
        if conflicting_sku:
            raise HTTPException(409, "This code is both a barcode and another variant's SKU. Ask a catalog manager to resolve it.")
    if row is None:
        row = db.execute(select(ProductVariant, Product, InventoryLevel.quantity)
                         .join(Product, ProductVariant.product_id == Product.id)
                         .outerjoin(InventoryLevel, (InventoryLevel.variant_id == ProductVariant.id) &
                                    (InventoryLevel.branch_id == branch_id))
                         .where(ProductVariant.sku == value, ProductVariant.active.is_(True),
                                Product.active.is_(True))).first()
    if row is None:
        raise HTTPException(404, "No active variant matches this barcode or SKU")
    return variant_out(row[0], row[1], row[2] or 0)


@pos_router.get("/search")
def search_variants(db: Db, staff: Staff, branch_id: int, q: str = Query(min_length=1, max_length=120)):
    branch_for_sale(db, staff, branch_id)
    term = f"%{q.strip()}%"
    if term == "%%":
        return []
    rows = db.execute(select(ProductVariant, Product, InventoryLevel.quantity)
                      .join(Product, ProductVariant.product_id == Product.id)
                      .outerjoin(InventoryLevel, (InventoryLevel.variant_id == ProductVariant.id) &
                                 (InventoryLevel.branch_id == branch_id))
                      .where(ProductVariant.active.is_(True), Product.active.is_(True),
                             or_(Product.name.ilike(term), ProductVariant.name.ilike(term),
                                 ProductVariant.sku.ilike(term), ProductVariant.barcode.ilike(term)))
                      .order_by(Product.name, ProductVariant.sort).limit(30)).all()
    return [variant_out(variant, product, quantity or 0) for variant, product, quantity in rows]


@pos_router.post("/quote")
def quote_sale(data: QuoteIn, db: Db, staff: Staff):
    branch = branch_for_sale(db, staff, data.branch_id)
    if data.discount_cents and not has_permission(db, staff, "pos.discount"):
        raise HTTPException(403, "Permission required: pos.discount")
    rows = priced_lines(db, data.items)
    result = []
    for row in rows:
        variant = row["variant"]
        stock = db.scalar(select(InventoryLevel.quantity).where(InventoryLevel.branch_id == branch.id,
                           InventoryLevel.variant_id == variant.id)) or 0
        if stock < row["quantity"]:
            raise HTTPException(409, f"Insufficient stock for {variant.product.name} / {variant.name} at {branch.name}")
        result.append({"variant_id": variant.id, "product_name": variant.product.name,
                       "variant_name": variant.name, "sku": variant.sku,
                       "quantity": row["quantity"], "unit_price_cents": row["price_cents"],
                       "unit_price": to_amount(row["price_cents"]),
                       "line_total_cents": row["price_cents"] * row["quantity"],
                       "line_total": to_amount(row["price_cents"] * row["quantity"])})
    subtotal_cents = sum(item["line_total_cents"] for item in result)
    if data.discount_cents > subtotal_cents:
        raise HTTPException(422, "Discount cannot exceed the subtotal")
    total_cents = subtotal_cents - data.discount_cents
    return {"branch_id": branch.id, "branch_name": branch.name, "items": result,
            "subtotal_cents": subtotal_cents, "discount_cents": data.discount_cents,
            "total_cents": total_cents, "subtotal": to_amount(subtotal_cents),
            "discount": to_amount(data.discount_cents), "total": to_amount(total_cents)}


@pos_router.post("/sales", status_code=201)
def create_sale(data: SaleIn, db: Db, staff: Staff):
    branch = branch_for_sale(db, staff, data.branch_id)
    if data.discount_cents and not has_permission(db, staff, "pos.discount"):
        raise HTTPException(403, "Permission required: pos.discount")
    fingerprint = request_fingerprint(data)
    previous = db.scalar(select(PosSale).options(selectinload(PosSale.items)).where(PosSale.request_key == data.request_key))
    if previous:
        if previous.cashier_id != staff.id or previous.branch_id != data.branch_id or previous.request_fingerprint != fingerprint:
            raise HTTPException(409, "Sale request key is already used")
        return sale_out(previous)
    if data.payment_method != "cash" and not data.payment_confirmed:
        raise HTTPException(422, "Confirm the external payment was received before recording the sale")
    if data.payment_method == "cash" and data.payment_confirmed:
        raise HTTPException(422, "Cash does not use external payment confirmation")
    if data.payment_method != "cash" and data.tendered is not None:
        raise HTTPException(422, "Do not enter cash received for an external payment")
    if data.payment_method == "cash" and data.payment_reference:
        raise HTTPException(422, "Payment reference is only for external payments")
    shift = None
    if branch.pos_operations_enabled:
        shift = db.scalar(select(PosShift).where(PosShift.branch_id == branch.id,
                          PosShift.closed_at.is_(None)).with_for_update())
        if not shift:
            raise HTTPException(409, "Open a till shift before selling at this branch")
    sale = PosSale(number="POS-" + secrets.token_hex(6).upper(), request_key=data.request_key,
                   request_fingerprint=fingerprint, branch_id=data.branch_id, branch_name=branch.name,
                   branch_address=branch.address, cashier_id=staff.id, shift_id=shift.id if shift else None,
                   payment_method=data.payment_method,
                   payment_reference=data.payment_reference.strip() if data.payment_reference else None,
                   payment_confirmed_at=datetime.now(timezone.utc) if data.payment_confirmed else None,
                   subtotal_cents=0, discount_cents=data.discount_cents,
                   total_cents=0, tendered_cents=0, change_cents=0)
    # Lock and process in stable order; the amount is always calculated from current server prices.
    for row in priced_lines(db, data.items, lock=True):
        variant, price, quantity = row["variant"], row["price_cents"], row["quantity"]
        sale.items.append(PosSaleItem(product_id=variant.product_id, variant_id=variant.id,
                                      product_name=variant.product.name, variant_name=variant.name,
                                      sku=variant.sku, barcode=variant.barcode, quantity=quantity,
                                      unit_price_cents=price, line_total_cents=price * quantity))
        sale.subtotal_cents += price * quantity
    if sale.discount_cents > sale.subtotal_cents:
        raise HTTPException(422, "Discount cannot exceed the subtotal")
    sale.total_cents = sale.subtotal_cents - sale.discount_cents
    if sale.total_cents != data.expected_total_cents:
        raise HTTPException(409, "Price changed since review. Review the current server total before charging.")
    if data.payment_method == "cash":
        if data.tendered is None:
            raise HTTPException(422, "Enter cash received")
        sale.tendered_cents = to_cents(data.tendered)
        if sale.tendered_cents < sale.total_cents:
            raise HTTPException(422, "Cash received is less than the total")
        sale.change_cents = sale.tendered_cents - sale.total_cents
    else:
        sale.tendered_cents = sale.total_cents
    db.add(sale)
    try:
        db.flush()
        for item in sale.items:
            change_stock(db, item.variant_id, data.branch_id, delta=-item.quantity,
                         actor_id=staff.id, reason="pos_sale", reference=sale.number)
        db.commit()
    except IntegrityError:
        db.rollback()
        previous = db.scalar(select(PosSale).options(selectinload(PosSale.items)).where(PosSale.request_key == data.request_key))
        if previous and previous.cashier_id == staff.id and previous.branch_id == data.branch_id and previous.request_fingerprint == fingerprint:
            return sale_out(previous)
        raise HTTPException(409, "Sale could not be saved; retry with a new request key")
    db.refresh(sale)
    return sale_out(sale)


@pos_router.get("/sales")
def list_sales(db: Db, staff: Staff, branch_id: int, mine: bool = False,
               before_id: int | None = Query(None, ge=1), limit: int = Query(30, ge=1, le=100)):
    branch_for_sale(db, staff, branch_id)
    stmt = select(PosSale).options(selectinload(PosSale.items)).where(PosSale.branch_id == branch_id)
    if mine:
        stmt = stmt.where(PosSale.cashier_id == staff.id)
    if before_id is not None:
        stmt = stmt.where(PosSale.id < before_id)
    sales = db.scalars(stmt.order_by(PosSale.id.desc()).limit(limit)).all()
    return [sale_out(sale) for sale in sales]


@pos_router.get("/sales/{number}")
def get_sale(number: str, db: Db, staff: Staff):
    sale = db.scalar(select(PosSale).options(selectinload(PosSale.items)).where(PosSale.number == number.upper()))
    if not sale:
        raise HTTPException(404, "Receipt not found")
    branch_for_sale(db, staff, sale.branch_id)
    return sale_out(sale)
