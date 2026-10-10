"""Admin-only branch setup, stock counts, transfers and inventory history."""
import re
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .database import get_db
from .inventory import change_stock, main_branch, transfer_stock
from .models import Branch, InventoryLevel, InventoryMovement, PosShift, Product, ProductVariant, User
from .rbac import assigned_branch_ids, require_branch
from .security import admin_user, owner_user

branches_router = APIRouter(prefix="/admin")
Db = Annotated[Session, Depends(get_db)]
Admin = Annotated[User, Depends(admin_user)]
Owner = Annotated[User, Depends(owner_user)]


class BranchIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    address: str | None = Field(default=None, max_length=300)


class BranchPatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    address: str | None = Field(default=None, max_length=300)
    active: bool | None = None
    pos_operations_enabled: bool | None = None


class StockChangeIn(BaseModel):
    variant_id: int
    branch_id: int
    stock: int | None = Field(default=None, ge=0)
    delta: int | None = None
    reason: Literal["correction", "received", "recount", "damaged", "loss", "other"]
    note: str | None = Field(default=None, max_length=300)


class StockTransferIn(BaseModel):
    variant_id: int
    source_branch_id: int
    destination_branch_id: int
    quantity: int = Field(gt=0)
    note: str | None = Field(default=None, max_length=300)


def branch_out(db: Session, branch: Branch) -> dict:
    units = db.scalar(select(func.coalesce(func.sum(InventoryLevel.quantity), 0))
                      .where(InventoryLevel.branch_id == branch.id)) or 0
    return {"id": branch.id, "code": branch.code, "name": branch.name, "address": branch.address,
            "active": branch.active, "is_online_source": branch.is_online_source,
            "pos_operations_enabled": branch.pos_operations_enabled, "stock_units": units}


def branch_or_404(db: Session, branch_id: int) -> Branch:
    branch = db.get(Branch, branch_id)
    if not branch:
        raise HTTPException(404, "Branch not found")
    return branch


@branches_router.get("/branches")
def list_branches(db: Db, admin: Admin):
    main_branch(db)
    stmt = select(Branch).order_by(Branch.id)
    assigned = assigned_branch_ids(db, admin)
    if assigned is not None:
        stmt = stmt.where(Branch.id.in_(assigned))
    return [branch_out(db, branch) for branch in db.scalars(stmt)]


@branches_router.post("/branches", status_code=201)
def create_branch(data: BranchIn, db: Db, _: Owner):
    base = re.sub(r"[^a-z0-9]+", "-", data.name.lower()).strip("-")[:32] or "branch"
    code = base
    counter = 2
    while db.scalar(select(Branch.id).where(Branch.code == code)):
        code = f"{base[:30]}-{counter}"
        counter += 1
    branch = Branch(code=code, name=data.name.strip(), address=(data.address or "").strip() or None,
                    active=True, is_online_source=False)
    db.add(branch)
    try:
        db.flush()
        db.add_all(InventoryLevel(variant_id=variant_id, branch_id=branch.id, quantity=0)
                   for variant_id in db.scalars(select(ProductVariant.id)))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Branch name/code is already in use")
    return branch_out(db, branch)


@branches_router.patch("/branches/{branch_id}")
def update_branch(branch_id: int, data: BranchPatch, db: Db, _: Owner):
    branch = branch_or_404(db, branch_id)
    changes = data.model_dump(exclude_unset=True)
    if "name" in changes:
        if changes["name"] is None or not changes["name"].strip():
            raise HTTPException(422, "Branch name is required")
        branch.name = changes["name"].strip()
    if "address" in changes:
        branch.address = (changes["address"] or "").strip() or None
    if "active" in changes:
        if changes["active"] is None:
            raise HTTPException(422, "Active must be true or false")
        if branch.is_online_source and changes["active"] is False:
            raise HTTPException(409, "The online/main location cannot be deactivated")
        if changes["active"] is False and db.scalar(select(func.coalesce(func.sum(InventoryLevel.quantity), 0))
                                                        .where(InventoryLevel.branch_id == branch.id)):
            raise HTTPException(409, "Move or adjust this branch's stock before deactivating it")
        branch.active = changes["active"]
    if "pos_operations_enabled" in changes:
        if changes["pos_operations_enabled"] is None:
            raise HTTPException(422, "POS operations enabled must be true or false")
        if not changes["pos_operations_enabled"] and branch.pos_operations_enabled and db.scalar(
            select(PosShift.id).where(PosShift.branch_id == branch.id, PosShift.closed_at.is_(None))
        ):
            raise HTTPException(409, "Close the branch's till shift before disabling daily POS operations")
        branch.pos_operations_enabled = changes["pos_operations_enabled"]
    db.commit()
    return branch_out(db, branch)


@branches_router.get("/inventory")
def list_inventory(db: Db, admin: Admin, branch_id: int, q: str | None = Query(None, max_length=120),
                   limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0)):
    require_branch(db, admin, branch_id)
    branch_or_404(db, branch_id)
    stmt = (select(ProductVariant, Product, InventoryLevel.quantity)
            .join(Product, ProductVariant.product_id == Product.id)
            .outerjoin(InventoryLevel, (InventoryLevel.variant_id == ProductVariant.id) &
                       (InventoryLevel.branch_id == branch_id)))
    if q:
        term = f"%{q.strip()}%"
        stmt = stmt.where(or_(Product.name.ilike(term), ProductVariant.name.ilike(term), ProductVariant.sku.ilike(term), ProductVariant.barcode.ilike(term)))
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    rows = db.execute(stmt.order_by(Product.name, ProductVariant.sort, ProductVariant.id).offset(offset).limit(limit)).all()
    ids = [variant.id for variant, _, _ in rows]
    assigned = assigned_branch_ids(db, admin)
    totals_stmt = select(InventoryLevel.variant_id, func.sum(InventoryLevel.quantity)).where(InventoryLevel.variant_id.in_(ids))
    if assigned is not None:
        totals_stmt = totals_stmt.where(InventoryLevel.branch_id.in_(assigned))
    totals = dict(db.execute(totals_stmt.group_by(InventoryLevel.variant_id)).all()) if ids else {}
    online_visible = assigned is None or db.scalar(select(Branch.id).where(Branch.is_online_source.is_(True))) in assigned
    return {"total": total, "items": [
        {"variant_id": variant.id, "product_id": product.id, "product_name": product.name,
         "variant_name": variant.name, "sku": variant.sku, "barcode": variant.barcode, "image_url": variant.image_url or product.image_url,
         "active": variant.active and product.active, "branch_stock": quantity or 0,
         "online_stock": variant.stock if online_visible else None, "total_stock": totals.get(variant.id, 0)}
        for variant, product, quantity in rows]}


@branches_router.post("/inventory/adjust")
def adjust_inventory(data: StockChangeIn, db: Db, admin: Admin):
    require_branch(db, admin, data.branch_id)
    if (data.stock is None) == (data.delta is None):
        raise HTTPException(422, "Send exactly one of stock or delta")
    quantity = change_stock(db, data.variant_id, data.branch_id, stock=data.stock, delta=data.delta,
                            actor_id=admin.id, reason=data.reason, note=data.note)
    db.commit()
    return {"variant_id": data.variant_id, "branch_id": data.branch_id, "stock": quantity}


@branches_router.post("/inventory/transfers", status_code=201)
def transfer_inventory(data: StockTransferIn, db: Db, admin: Admin):
    require_branch(db, admin, data.source_branch_id)
    require_branch(db, admin, data.destination_branch_id)
    reference = transfer_stock(db, data.variant_id, data.source_branch_id, data.destination_branch_id,
                               data.quantity, actor_id=admin.id, note=data.note)
    db.commit()
    return {"reference": reference, "variant_id": data.variant_id, "quantity": data.quantity,
            "source_branch_id": data.source_branch_id, "destination_branch_id": data.destination_branch_id}


@branches_router.get("/inventory/movements")
def inventory_movements(db: Db, admin: Admin, branch_id: int | None = None, variant_id: int | None = None,
                        limit: int = Query(50, ge=1, le=200)):
    assigned = assigned_branch_ids(db, admin)
    if branch_id is not None:
        require_branch(db, admin, branch_id)
    stmt = select(InventoryMovement).order_by(InventoryMovement.id.desc()).limit(limit)
    if branch_id is not None:
        stmt = stmt.where(InventoryMovement.branch_id == branch_id)
    elif assigned is not None:
        stmt = stmt.where(InventoryMovement.branch_id.in_(assigned))
    if variant_id is not None:
        stmt = stmt.where(InventoryMovement.variant_id == variant_id)
    return [{"id": row.id, "variant_id": row.variant_id, "branch_id": row.branch_id,
             "actor_id": row.actor_id, "delta": row.delta, "quantity_after": row.quantity_after,
             "reason": row.reason, "reference": row.reference, "note": row.note,
             "created_at": row.created_at} for row in db.scalars(stmt)]
