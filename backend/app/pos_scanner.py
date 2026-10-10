"""A phone can send scans to a paired web register without creating a sale."""
import hashlib
import secrets
import time
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .database import get_db
from .models import PosScannerEvent, PosScannerSession, User
from .pos import branch_for_sale, lookup_variant
from .security import admin_user

scanner_router = APIRouter(prefix="/admin/pos/scanner")
Db = Annotated[Session, Depends(get_db)]
Staff = Annotated[User, Depends(admin_user)]
PAIR_SECONDS = 5 * 60
SESSION_SECONDS = 12 * 60 * 60
ONLINE_SECONDS = 30


class NewSession(BaseModel):
    branch_id: int = Field(gt=0)


class JoinSession(BaseModel):
    code: str = Field(pattern=r"^[0-9]{8}$")


class ScanIn(BaseModel):
    code: str = Field(min_length=1, max_length=120)
    event_key: str = Field(min_length=8, max_length=80, pattern=r"^[A-Za-z0-9_-]+$")


def clock() -> int:
    return int(time.time())


def code_hash(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


def active_session(db: Session, session_id: str, staff: User, *, owner: bool = False,
                   scanner: bool = False, lock: bool = False) -> PosScannerSession:
    stmt = select(PosScannerSession).where(PosScannerSession.id == session_id)
    session = db.scalar(stmt.with_for_update() if lock else stmt)
    if not session:
        raise HTTPException(404, "Scanner pairing not found")
    branch_for_sale(db, staff, session.branch_id)
    if owner and session.owner_id != staff.id:
        raise HTTPException(403, "This register belongs to another staff member")
    if scanner and session.scanner_id != staff.id:
        raise HTTPException(403, "This phone is not paired with that register")
    if session.closed_at is not None or session.expires_at <= clock():
        raise HTTPException(410, "Scanner pairing has ended. Pair again at the register.")
    return session


def session_out(db: Session, session: PosScannerSession) -> dict:
    scanner = db.get(User, session.scanner_id) if session.scanner_id else None
    return {"session_id": session.id, "branch_id": session.branch_id,
            "scanner_name": scanner.name if scanner else None, "paired": scanner is not None,
            "web_online": session.last_web_seen >= clock() - ONLINE_SECONDS,
            "pair_expires_at": session.pair_expires_at, "expires_at": session.expires_at}


@scanner_router.post("/sessions", status_code=201)
def create_session(data: NewSession, db: Db, staff: Staff):
    branch_for_sale(db, staff, data.branch_id)
    now = clock()
    # Keep the bridge ephemeral: old scans are not sales or audit records.
    expired = select(PosScannerSession.id).where(PosScannerSession.expires_at < now - 86400)
    db.execute(delete(PosScannerEvent).where(PosScannerEvent.session_id.in_(expired)))
    db.execute(delete(PosScannerSession).where(PosScannerSession.expires_at < now - 86400))
    previous = db.scalars(select(PosScannerSession).where(PosScannerSession.owner_id == staff.id,
                          PosScannerSession.closed_at.is_(None), PosScannerSession.expires_at > now)
                          .with_for_update()).all()
    for row in previous:
        row.closed_at = now
    code = f"{secrets.randbelow(100_000_000):08d}"
    digest = code_hash(code)
    while db.scalar(select(PosScannerSession.id).where(PosScannerSession.code_hash == digest)):
        code = f"{secrets.randbelow(100_000_000):08d}"
        digest = code_hash(code)
    session = PosScannerSession(id=secrets.token_urlsafe(24), code_hash=digest,
                                branch_id=data.branch_id, owner_id=staff.id,
                                created_at=now, pair_expires_at=now + PAIR_SECONDS,
                                expires_at=now + SESSION_SECONDS, last_web_seen=now)
    db.add(session)
    db.commit()
    return {**session_out(db, session), "code": code}


@scanner_router.post("/join")
def join_session(data: JoinSession, db: Db, staff: Staff):
    session = db.scalar(select(PosScannerSession).where(PosScannerSession.code_hash == code_hash(data.code)).with_for_update())
    if not session:
        raise HTTPException(404, "Pairing code not found")
    branch_for_sale(db, staff, session.branch_id)
    now = clock()
    if session.closed_at is not None or session.expires_at <= now or session.pair_expires_at <= now:
        raise HTTPException(410, "Pairing code expired. Show a new code on the register.")
    if session.last_web_seen < now - ONLINE_SECONDS:
        raise HTTPException(409, "The register is offline. Open it before pairing.")
    if session.scanner_id is not None and session.scanner_id != staff.id:
        raise HTTPException(409, "Another phone is already paired with this register")
    session.scanner_id = staff.id
    db.commit()
    return session_out(db, session)


@scanner_router.get("/sessions/{session_id}")
def get_session(session_id: str, db: Db, staff: Staff):
    session = active_session(db, session_id, staff, scanner=True)
    return session_out(db, session)


@scanner_router.post("/sessions/{session_id}/heartbeat")
def heartbeat(session_id: str, db: Db, staff: Staff):
    session = active_session(db, session_id, staff, owner=True)
    session.last_web_seen = clock()
    db.commit()
    return session_out(db, session)


@scanner_router.get("/sessions/{session_id}/events")
def events(session_id: str, db: Db, staff: Staff, after: int = Query(0, ge=0)):
    session = active_session(db, session_id, staff, owner=True)
    rows = db.scalars(select(PosScannerEvent).where(PosScannerEvent.session_id == session.id,
                      PosScannerEvent.id > after).order_by(PosScannerEvent.id).limit(100)).all()
    return {**session_out(db, session), "events": [
        {"id": row.id, "item": row.item["item"], "scanned_at": row.created_at} for row in rows],
        "next_cursor": rows[-1].id if rows else after}


@scanner_router.post("/sessions/{session_id}/scan", status_code=201)
def scan(session_id: str, data: ScanIn, db: Db, staff: Staff):
    session = active_session(db, session_id, staff, scanner=True, lock=True)
    value = data.code.strip()
    if not value:
        raise HTTPException(422, "Scan a barcode or enter a SKU")
    previous = db.scalar(select(PosScannerEvent).where(PosScannerEvent.session_id == session.id,
                         PosScannerEvent.event_key == data.event_key))
    if previous:
        if previous.item["code"] != value:
            raise HTTPException(409, "Scan request key was already used for another barcode")
        return {"id": previous.id, "item": previous.item["item"], "delivered": True}
    if session.last_web_seen < clock() - ONLINE_SECONDS:
        raise HTTPException(409, "Register is offline. Keep this barcode and retry when it reconnects.")
    item = lookup_variant(db, staff, session.branch_id, value)
    if item["branch_stock"] < 1:
        raise HTTPException(409, "This variant is out of stock at the paired branch")
    event = PosScannerEvent(session_id=session.id, event_key=data.event_key,
                            scanner_id=staff.id, item={"code": value, "item": item}, created_at=clock())
    db.add(event)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        previous = db.scalar(select(PosScannerEvent).where(PosScannerEvent.session_id == session.id,
                             PosScannerEvent.event_key == data.event_key))
        if previous and previous.item["code"] == value:
            return {"id": previous.id, "item": previous.item["item"], "delivered": True}
        raise HTTPException(409, "Scan request key was already used")
    return {"id": event.id, "item": item, "delivered": True}


@scanner_router.post("/sessions/{session_id}/close")
def close_session(session_id: str, db: Db, staff: Staff):
    session = active_session(db, session_id, staff, owner=True)
    session.closed_at = clock()
    db.commit()
    return {"closed": True}
