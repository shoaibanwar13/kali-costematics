"""Authenticity: a unique code on every unit, so a shopper can check that what they hold is genuine.

The store prints one code per unit (a QR code on the box or a sticker over the seal). Scanning it opens
/verify/{code}, which says what the unit is, its batch and best-before date, and, the part a copy cannot fake,
how many times and by how many people that code has been checked before. A counterfeiter can print a real code
on a thousand boxes, but then that one code is checked by a thousand people: past a threshold the page says so.
A code that was never issued is called out as unknown.

A signed-in shopper can register the unit as theirs and note when they opened it; with the product's
"use within N months of opening" that gives a use-by date (the freshness tracker in the account).

Codes are 12 characters from an alphabet without look-alikes (no 0/O, 1/I): 60 bits, not guessable.
"""
import csv
import io
import secrets
from datetime import date, timedelta
from typing import Annotated

import segno
from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from . import defaults
from .config import get_settings
from .content import setting
from .database import get_db
from .models import AuthBatch, AuthCode, AuthScan, ContactMessage, Product, ProductVariant, User, now
from .schemas import ProductOut
from .security import admin_user, current_user, optional_user

authenticity_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
LENGTH = 12
MAX_BATCH = 5000


def cfg(db: Session) -> dict:
    return {**defaults.AUTHENTICITY, **(setting(db, "authenticity", {}) or {})}


def enabled(db: Session) -> bool:
    flags = dict(defaults.FLAGS, **(setting(db, "flags", {}) or {}))
    return bool(flags.get("authenticity_enabled", True))


def clean(code: str) -> str:
    """The code as stored: letters and digits only, upper case. Dashes and spaces are for reading aloud."""
    return "".join(ch for ch in (code or "").upper() if ch.isalnum())[:40]


def display(code: str) -> str:
    return "-".join(code[i:i + 4] for i in range(0, len(code), 4))


def verify_url(code: str) -> str:
    return f"{get_settings().public_url.rstrip('/')}/verify/{display(code)}"


def new_codes(db: Session, quantity: int) -> list[str]:
    made: set[str] = set()
    while len(made) < quantity:
        wanted = {"".join(secrets.choice(ALPHABET) for _ in range(LENGTH)) for _ in range(quantity - len(made))}
        taken = set(db.scalars(select(AuthCode.code).where(AuthCode.code.in_(wanted))).all())
        made |= wanted - taken
    return list(made)


def add_months(day: date, months: int) -> date:
    month = day.month - 1 + months
    year, month = day.year + month // 12, month % 12 + 1
    last = (date(year + (month == 12), month % 12 + 1, 1) - timedelta(days=1)).day
    return date(year, month, min(day.day, last))


def freshness(row: AuthCode, product: Product | None) -> dict:
    """When to finish the unit by: the batch's best-before date, or sooner once it has been opened."""
    batch = row.batch
    dates = [d for d in (batch.expires_on, add_months(row.opened_on, product.pao_months) if row.opened_on and product and product.pao_months else None) if d]
    use_by = min(dates) if dates else None
    days = (use_by - now().date()).days if use_by else None
    state = None if days is None else "expired" if days < 0 else "soon" if days <= 30 else "fresh"
    return {"opened_on": row.opened_on, "use_by": use_by, "days_left": days, "state": state, "pao_months": product.pao_months if product else None}


def unit_out(row: AuthCode, db: Session) -> dict:
    batch = row.batch
    product = db.get(Product, batch.product_id)
    variant = db.get(ProductVariant, batch.variant_id) if batch.variant_id else None
    return {"code": display(row.code),
            "product": ProductOut.model_validate(product).model_dump(mode="json") if product else None,
            "variant": {"id": variant.id, "name": variant.name, "shade_hex": variant.shade_hex, "image_url": variant.image_url} if variant else None,
            "batch": {"code": batch.batch_code, "manufactured_on": batch.manufactured_on, "expires_on": batch.expires_on,
                      "expired": bool(batch.expires_on and batch.expires_on < now().date())},
            **freshness(row, product)}


# --- the public check ----------------------------------------------------------------------------------------

@authenticity_router.get("/verify/{code}")
def verify(code: str, db: Db, user: User | None = Depends(optional_user), x_anonymous_id: str | None = Header(default=None, max_length=100)):
    """Checks a code and counts the check. `status` is "genuine", "suspicious" (the same code has been checked by
    too many different people to be one unit), "void" (withdrawn by the store) or "unknown" (never issued)."""
    if not enabled(db): raise HTTPException(503, "Product verification is not available right now.")
    wanted = clean(code)
    visitor = (x_anonymous_id or "").strip()[:100] or None
    row = db.scalar(select(AuthCode).where(AuthCode.code == wanted)) if len(wanted) == LENGTH else None
    if row is None:
        db.add(AuthScan(code_id=None, raw_code=wanted[:40], visitor=visitor, user_id=user.id if user else None, result="unknown")); db.commit()
        return {"status": "unknown", "code": display(wanted) if wanted else ""}
    first = row.scan_count == 0
    moment = now()
    earlier = {"first_checked_at": row.first_scanned_at, "checks": row.scan_count}
    # The same person looking twice is one person: count people by their visitor id (or account).
    who = f"user:{user.id}" if user else visitor
    seen = set(db.scalars(select(AuthScan.visitor).where(AuthScan.code_id == row.id, AuthScan.visitor.is_not(None)).distinct()).all())
    people = len(seen | ({who} if who else set()))
    threshold = max(2, int(cfg(db).get("suspicious_after", 5) or 5))
    status = "void" if row.status == "void" or row.batch.status == "void" else "suspicious" if people > threshold else "genuine"
    row.scan_count += 1; row.last_scanned_at = moment
    if first: row.first_scanned_at = moment
    db.add(AuthScan(code_id=row.id, raw_code=row.code, visitor=who, user_id=user.id if user else None, result=status)); db.commit()
    return {"status": status, "first_check": first, "checked_before": earlier["checks"], "first_checked_at": earlier["first_checked_at"], "people": people,
            "registered": row.registered_user_id is not None, "registered_by_you": bool(user and row.registered_user_id == user.id),
            **unit_out(row, db)}


class ReportIn(BaseModel):
    code: str = Field(default="", max_length=40)
    where_bought: str = Field(min_length=2, max_length=200)
    details: str = Field(default="", max_length=2000)
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr


@authenticity_router.post("/verify/report", status_code=201)
def report(data: ReportIn, db: Db):
    """A shopper thinks they were sold a copy: it lands in the store's inbox with where they bought it."""
    if not enabled(db): raise HTTPException(503, "Product verification is not available right now.")
    body = f"Code: {display(clean(data.code)) or '(none given)'}\nBought from: {data.where_bought.strip()}\n\n{data.details.strip()}".strip()
    db.add(ContactMessage(name=data.name.strip(), email=data.email.lower(), subject="Possible counterfeit", message=body)); db.commit()
    return {"message": "Thank you. Our team will look into it and reply by email."}


# --- my products (freshness) ---------------------------------------------------------------------------------

class RegisterIn(BaseModel):
    opened_on: date | None = None


def owned(db: Session, code: str, user: User) -> AuthCode:
    row = db.scalar(select(AuthCode).where(AuthCode.code == clean(code), AuthCode.registered_user_id == user.id))
    if not row: raise HTTPException(404, "That product is not registered to you")
    return row


def checked_date(value: date | None) -> date | None:
    if value and (value > now().date() or value < now().date() - timedelta(days=365 * 6)): raise HTTPException(422, "Choose the day you opened it (not in the future).")
    return value


@authenticity_router.post("/verify/{code}/register")
def register(code: str, data: RegisterIn, db: Db, user: User = Depends(current_user)):
    """Keeps this unit in the shopper's account, with the day it was opened, to track its use-by date."""
    row = db.scalar(select(AuthCode).where(AuthCode.code == clean(code)))
    if not row or row.status == "void" or row.batch.status == "void": raise HTTPException(404, "We could not verify that code")
    if row.registered_user_id and row.registered_user_id != user.id: raise HTTPException(409, "This product is already registered to another account")
    row.registered_user_id = user.id
    row.registered_at = row.registered_at or now()
    if data.opened_on or "opened_on" in data.model_fields_set: row.opened_on = checked_date(data.opened_on)
    db.commit()
    return unit_out(row, db)


@authenticity_router.get("/account/products")
def my_products(db: Db, user: User = Depends(current_user)):
    """The shopper's registered units, the ones to finish soonest first."""
    rows = db.scalars(select(AuthCode).where(AuthCode.registered_user_id == user.id).order_by(AuthCode.registered_at.desc())).all()
    items = [unit_out(row, db) for row in rows]
    return {"items": sorted(items, key=lambda item: (item["days_left"] is None, item["days_left"] if item["days_left"] is not None else 0))}


@authenticity_router.patch("/account/products/{code}")
def update_my_product(code: str, data: RegisterIn, db: Db, user: User = Depends(current_user)):
    row = owned(db, code, user)
    row.opened_on = checked_date(data.opened_on); db.commit()
    return unit_out(row, db)


@authenticity_router.delete("/account/products/{code}", status_code=204)
def remove_my_product(code: str, db: Db, user: User = Depends(current_user)):
    row = owned(db, code, user)
    row.registered_user_id = None; row.registered_at = None; row.opened_on = None; db.commit()


# --- admin ---------------------------------------------------------------------------------------------------

class BatchIn(BaseModel):
    product_id: int
    variant_id: int | None = None
    # The maker's batch or lot number, as printed on the pack.
    batch_code: str = Field(min_length=1, max_length=40)
    manufactured_on: date | None = None
    expires_on: date | None = None
    quantity: int = Field(ge=1, le=MAX_BATCH)
    note: str | None = Field(default=None, max_length=300)


def batch_out(batch: AuthBatch, db: Session) -> dict:
    product = db.get(Product, batch.product_id)
    variant = db.get(ProductVariant, batch.variant_id) if batch.variant_id else None
    count = lambda *where: int(db.scalar(select(func.count()).select_from(AuthCode).where(AuthCode.batch_id == batch.id, *where)) or 0)
    return {"id": batch.id, "product_id": batch.product_id, "product": product.name if product else None, "variant": variant.name if variant else None,
            "batch_code": batch.batch_code, "manufactured_on": batch.manufactured_on, "expires_on": batch.expires_on, "note": batch.note,
            "status": batch.status, "created_at": batch.created_at, "codes": count(), "checked": count(AuthCode.scan_count > 0),
            "registered": count(AuthCode.registered_user_id.is_not(None))}


def batch_or_404(db: Session, batch_id: int) -> AuthBatch:
    batch = db.get(AuthBatch, batch_id)
    if not batch: raise HTTPException(404, "Batch not found")
    return batch


@authenticity_router.post("/admin/authenticity/batches", status_code=201)
def create_batch(data: BatchIn, db: Db, admin: User = Depends(admin_user)):
    """Issues `quantity` codes for one production batch of a product (or one of its shades or sizes)."""
    product = db.get(Product, data.product_id)
    if not product or product.kind != "product": raise HTTPException(404, "Product not found")
    if data.variant_id:
        variant = db.get(ProductVariant, data.variant_id)
        if not variant or variant.product_id != product.id: raise HTTPException(422, "That variant does not belong to this product")
    if data.manufactured_on and data.expires_on and data.expires_on <= data.manufactured_on: raise HTTPException(422, "The best-before date must be after the manufacture date")
    batch = AuthBatch(product_id=product.id, variant_id=data.variant_id, batch_code=data.batch_code.strip(), manufactured_on=data.manufactured_on,
                      expires_on=data.expires_on, note=(data.note or "").strip() or None, created_by=admin.id)
    db.add(batch); db.flush()
    db.add_all([AuthCode(code=code, batch_id=batch.id) for code in new_codes(db, data.quantity)])
    db.commit(); db.refresh(batch)
    return batch_out(batch, db)


@authenticity_router.get("/admin/authenticity/batches")
def list_batches(db: Db, _: User = Depends(admin_user), product_id: int | None = None):
    stmt = select(AuthBatch).order_by(AuthBatch.created_at.desc(), AuthBatch.id.desc()).limit(200)
    if product_id: stmt = stmt.where(AuthBatch.product_id == product_id)
    return [batch_out(batch, db) for batch in db.scalars(stmt).all()]


@authenticity_router.get("/admin/authenticity/batches/{batch_id}/codes.csv")
def export_codes(batch_id: int, db: Db, _: User = Depends(admin_user)):
    """Every code in the batch with its link, for the printer or label software."""
    batch = batch_or_404(db, batch_id)
    info = batch_out(batch, db)
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["code", "url", "product", "variant", "batch", "best_before"])
    for code in db.scalars(select(AuthCode.code).where(AuthCode.batch_id == batch.id).order_by(AuthCode.id)).all():
        writer.writerow([display(code), verify_url(code), info["product"] or "", info["variant"] or "", batch.batch_code, batch.expires_on or ""])
    return Response(out.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="kali-codes-batch-{batch.id}.csv"'})


@authenticity_router.get("/admin/authenticity/batches/{batch_id}/labels")
def labels(batch_id: int, db: Db, _: User = Depends(admin_user), page: int = Query(1, ge=1), per_page: int = Query(40, ge=1, le=120)):
    """A page of codes as ready-to-print QR codes (SVG)."""
    batch = batch_or_404(db, batch_id)
    total = int(db.scalar(select(func.count()).select_from(AuthCode).where(AuthCode.batch_id == batch.id)) or 0)
    codes = db.scalars(select(AuthCode.code).where(AuthCode.batch_id == batch.id).order_by(AuthCode.id).offset((page - 1) * per_page).limit(per_page)).all()
    rows = []
    for code in codes:
        buffer = io.BytesIO()
        segno.make(verify_url(code), error="m").save(buffer, kind="svg", scale=4, border=2, xmldecl=False, svgns=True, nl=False)
        rows.append({"code": display(code), "url": verify_url(code), "svg": buffer.getvalue().decode()})
    return {"batch": batch_out(batch, db), "total": total, "page": page, "per_page": per_page, "labels": rows}


class VoidIn(BaseModel):
    void: bool = True


@authenticity_router.post("/admin/authenticity/batches/{batch_id}/void")
def void_batch(batch_id: int, data: VoidIn, db: Db, _: User = Depends(admin_user)):
    """Withdraws a whole batch (a recall, stolen stock): every code in it then reads as withdrawn. Reversible."""
    batch = batch_or_404(db, batch_id)
    batch.status = "void" if data.void else "active"; db.commit()
    return batch_out(batch, db)


@authenticity_router.post("/admin/authenticity/codes/{code}/void")
def void_code(code: str, data: VoidIn, db: Db, _: User = Depends(admin_user)):
    row = db.scalar(select(AuthCode).where(AuthCode.code == clean(code)))
    if not row: raise HTTPException(404, "Code not found")
    row.status = "void" if data.void else "active"; db.commit()
    return {"code": display(row.code), "status": row.status}


@authenticity_router.delete("/admin/authenticity/batches/{batch_id}", status_code=204)
def delete_batch(batch_id: int, db: Db, _: User = Depends(admin_user)):
    """Removes a batch made by mistake. Once any code has been checked the batch can only be withdrawn."""
    batch = batch_or_404(db, batch_id)
    used = db.scalar(select(func.count()).select_from(AuthCode).where(AuthCode.batch_id == batch.id, (AuthCode.scan_count > 0) | AuthCode.registered_user_id.is_not(None)))
    if used: raise HTTPException(409, "Codes from this batch have been checked. Withdraw it instead of deleting it.")
    db.execute(delete(AuthCode).where(AuthCode.batch_id == batch.id)); db.delete(batch); db.commit()


@authenticity_router.get("/admin/authenticity")
def summary(db: Db, _: User = Depends(admin_user)):
    """The warning signs: codes checked by too many people, and codes that were never issued."""
    since = now() - timedelta(days=30)
    threshold = max(2, int(cfg(db).get("suspicious_after", 5) or 5))
    people = func.count(func.distinct(AuthScan.visitor))
    crowded = db.execute(select(AuthScan.code_id, people).where(AuthScan.code_id.is_not(None)).group_by(AuthScan.code_id).having(people > threshold).order_by(people.desc()).limit(20)).all()
    suspicious = []
    for code_id, count in crowded:
        row = db.get(AuthCode, code_id)
        if row: suspicious.append({"code": display(row.code), "people": int(count), "checks": row.scan_count, "status": row.status, "batch_id": row.batch_id,
                                   "product": batch_out(row.batch, db)["product"], "batch_code": row.batch.batch_code, "last_checked_at": row.last_scanned_at})
    unknown = db.execute(select(AuthScan.raw_code, func.count(), func.max(AuthScan.created_at)).where(AuthScan.result == "unknown", AuthScan.created_at >= since, AuthScan.raw_code != "")
                         .group_by(AuthScan.raw_code).order_by(func.count().desc()).limit(20)).all()
    base = get_settings().public_url.rstrip("/")
    host = base.split("://", 1)[-1].split("/", 1)[0].split(":", 1)[0]
    return {"enabled": enabled(db), "suspicious_after": threshold,
            # Printed codes carry this address for good, so it must be the store's real public one.
            "verify_base": f"{base}/verify/", "address_is_public": base.startswith("https://") and host not in ("localhost", "127.0.0.1"),
            "codes": int(db.scalar(select(func.count()).select_from(AuthCode)) or 0),
            "checked": int(db.scalar(select(func.count()).select_from(AuthCode).where(AuthCode.scan_count > 0)) or 0),
            "registered": int(db.scalar(select(func.count()).select_from(AuthCode).where(AuthCode.registered_user_id.is_not(None))) or 0),
            "checks_30_days": int(db.scalar(select(func.count()).select_from(AuthScan).where(AuthScan.created_at >= since)) or 0),
            "unknown_30_days": int(db.scalar(select(func.count()).select_from(AuthScan).where(AuthScan.result == "unknown", AuthScan.created_at >= since)) or 0),
            "suspicious": suspicious, "unknown": [{"code": display(code), "checks": int(count), "last_checked_at": last} for code, count, last in unknown]}


def forget(db: Session, user_id: int) -> None:
    """Account deletion: the units stay genuine, but they are nobody's any more."""
    db.execute(update(AuthCode).where(AuthCode.registered_user_id == user_id).values(registered_user_id=None, registered_at=None, opened_on=None))
    db.execute(update(AuthScan).where(AuthScan.user_id == user_id).values(user_id=None))
