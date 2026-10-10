"""Branch inventory with the main location mirrored to legacy online stock."""
import secrets

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .models import Branch, InventoryLevel, InventoryMovement, ProductVariant

MAIN_CODE = "main"


def main_branch(db: Session) -> Branch:
    branch = db.scalar(select(Branch).where(Branch.code == MAIN_CODE))
    if branch is None:
        branch = Branch(code=MAIN_CODE, name="Main location", active=True, is_online_source=True)
        db.add(branch)
        db.flush()
    return branch


def ensure_variant_levels(db: Session, variant: ProductVariant) -> None:
    """Cover newly created variants, including catalog seeds on a fresh database."""
    if variant.id is None:
        db.flush()
    if not variant.barcode:
        # Do not derive new labels from row IDs: SQLite may reuse an ID after a never-sold
        # variant is deleted, which could make an old physical label scan as a new item.
        candidate = "KALI" + secrets.token_hex(8).upper()
        while db.scalar(select(ProductVariant.id).where(ProductVariant.barcode == candidate)):
            candidate = "KALI" + secrets.token_hex(8).upper()
        variant.barcode = candidate
    main = main_branch(db)
    existing = {row.branch_id for row in db.scalars(select(InventoryLevel).where(InventoryLevel.variant_id == variant.id))}
    for branch in db.scalars(select(Branch)):
        if branch.id in existing:
            continue
        quantity = variant.stock if branch.id == main.id else 0
        db.add(InventoryLevel(variant_id=variant.id, branch_id=branch.id, quantity=quantity))
        if quantity:
            db.add(InventoryMovement(variant_id=variant.id, branch_id=branch.id, delta=quantity,
                                     quantity_after=quantity, reason="opening", note="Opening stock for new variant"))
    db.flush()


def ensure_all_levels(db: Session) -> None:
    """Idempotent seed/backfill for a new database and future catalog additions."""
    main_branch(db)
    for variant in db.scalars(select(ProductVariant).order_by(ProductVariant.id)):
        ensure_variant_levels(db, variant)
    db.commit()


def reconcile_main_level(db: Session, variant: ProductVariant, *, actor_id: int | None = None,
                         reason: str = "admin_edit") -> None:
    """Mirror legacy product/variant editor stock changes into the main location."""
    ensure_variant_levels(db, variant)
    main = main_branch(db)
    level = db.scalar(select(InventoryLevel).where(InventoryLevel.variant_id == variant.id,
                                                   InventoryLevel.branch_id == main.id).with_for_update())
    delta = variant.stock - level.quantity
    if delta:
        level.quantity = variant.stock
        db.add(InventoryMovement(variant_id=variant.id, branch_id=main.id, actor_id=actor_id,
                                 delta=delta, quantity_after=variant.stock, reason=reason))


def change_stock(db: Session, variant_id: int, branch_id: int, *, stock: int | None = None,
                 delta: int | None = None, actor_id: int | None = None, reason: str = "adjustment",
                 reference: str | None = None, note: str | None = None) -> int:
    """Adjust exactly one branch under a row lock; caller owns the transaction."""
    if (stock is None) == (delta is None):
        raise HTTPException(422, "Send exactly one of stock or delta")
    branch = db.get(Branch, branch_id)
    if not branch or not branch.active:
        raise HTTPException(404, "Active branch not found")
    variant = db.scalar(select(ProductVariant).where(ProductVariant.id == variant_id).with_for_update())
    if variant is None:
        raise HTTPException(404, "Variant not found")
    # A route may have loaded the identity earlier; refresh it after acquiring
    # the lock so a concurrent checkout cannot turn a stale count into a write.
    db.refresh(variant, with_for_update=True)
    ensure_variant_levels(db, variant)
    level = db.scalar(select(InventoryLevel).where(InventoryLevel.variant_id == variant_id,
                                                   InventoryLevel.branch_id == branch_id).with_for_update())
    if branch.is_online_source and variant.stock != level.quantity:
        raise HTTPException(409, "Online stock needs reconciliation before this adjustment")
    next_quantity = stock if stock is not None else level.quantity + delta
    if next_quantity is None or next_quantity < 0:
        raise HTTPException(409, "Insufficient stock at this branch")
    difference = next_quantity - level.quantity
    if difference:
        level.quantity = next_quantity
        if branch.is_online_source:
            variant.stock = next_quantity
        db.add(InventoryMovement(variant_id=variant_id, branch_id=branch_id, actor_id=actor_id,
                                 delta=difference, quantity_after=next_quantity, reason=reason,
                                 reference=reference, note=note))
    db.flush()
    return next_quantity


def transfer_stock(db: Session, variant_id: int, source_id: int, destination_id: int, quantity: int,
                   *, actor_id: int | None = None, note: str | None = None) -> str:
    if source_id == destination_id or quantity <= 0:
        raise HTTPException(422, "Choose two different branches and a positive quantity")
    reference = "TR-" + secrets.token_hex(6).upper()
    change_stock(db, variant_id, source_id, delta=-quantity, actor_id=actor_id,
                 reason="transfer_out", reference=reference, note=note)
    change_stock(db, variant_id, destination_id, delta=quantity, actor_id=actor_id,
                 reason="transfer_in", reference=reference, note=note)
    return reference


def take_online_stock(db: Session, variant: ProductVariant, quantity: int, *, order_number: str) -> None:
    """Atomic conditional decrement of the online cache and its branch level."""
    if quantity <= 0:
        raise HTTPException(422, "Quantity must be positive")
    ensure_variant_levels(db, variant)
    main = main_branch(db)
    taken = db.execute(update(ProductVariant).where(ProductVariant.id == variant.id,
                                                    ProductVariant.stock >= quantity)
                       .values(stock=ProductVariant.stock - quantity))
    if taken.rowcount != 1:
        raise HTTPException(409, "Sold out while checking out")
    level = db.execute(update(InventoryLevel).where(InventoryLevel.variant_id == variant.id,
                                                    InventoryLevel.branch_id == main.id,
                                                    InventoryLevel.quantity >= quantity)
                       .values(quantity=InventoryLevel.quantity - quantity))
    if level.rowcount != 1:
        raise HTTPException(409, "Online stock needs reconciliation before checkout")
    remaining = db.scalar(select(InventoryLevel.quantity).where(InventoryLevel.variant_id == variant.id,
                                                                InventoryLevel.branch_id == main.id))
    db.add(InventoryMovement(variant_id=variant.id, branch_id=main.id, delta=-quantity,
                             quantity_after=remaining, reason="online_sale", reference=order_number))
