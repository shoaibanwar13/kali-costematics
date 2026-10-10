"""The notification inbox, brand announcements and welcome messages.

Every push a shopper receives is also written to their inbox, so the website (which has no push)
and the app show the same history. Broadcasts -- a newly live offer, newly added products, or a
message an admin writes -- are one row with `user_id` NULL, visible to every shopper who joined
before it was sent, with read state kept per shopper.

Announcements run from the job loop and right after an admin creates or publishes something. Each
offer and product is announced once (`announced_at`); several new products in one run become a
single "New in" message rather than a burst of pushes.
"""
import logging
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from . import defaults
from .config import get_settings
from .content import setting
from .database import SessionLocal, get_db
from .models import DeviceToken, NotificationRead, Offer, Product, User, UserNotification, now
from .schemas import BroadcastIn, InboxReadIn, as_utc
from .security import admin_user, current_user

notifications_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]
log = logging.getLogger("kali.notifications")
# Which notification-preference switch each kind obeys (see retention.PREF_KEYS).
PREF_FOR_KIND = {"orders": "orders", "back_in_stock": "back_in_stock", "rituals": "rituals", "offers": "offers",
                 "new_products": "offers", "announcement": "offers", "welcome": None, "loyalty": "offers"}


# --- inbox ---------------------------------------------------------------------------------------

def record(db: Session, user_id: int | None, kind: str, title: str, body: str, route: str | None = None,
           image_url: str | None = None, source: str = "auto") -> UserNotification:
    """Adds an inbox row (the caller commits). user_id None = broadcast."""
    row = UserNotification(user_id=user_id, kind=kind, title=title[:120], body=body[:400], route=route, image_url=image_url, source=source)
    db.add(row)
    return row


def visible(user: User):
    """Personal rows plus broadcasts sent since the shopper joined."""
    return or_(UserNotification.user_id == user.id,
               (UserNotification.user_id.is_(None)) & (UserNotification.created_at >= user.created_at))


def unread_count(db: Session, user: User) -> int:
    personal = db.scalar(select(func.count(UserNotification.id)).where(UserNotification.user_id == user.id, UserNotification.read_at.is_(None))) or 0
    broadcasts = db.scalar(select(func.count(UserNotification.id)).where(
        UserNotification.user_id.is_(None), UserNotification.created_at >= user.created_at,
        UserNotification.id.not_in(select(NotificationRead.notification_id).where(NotificationRead.user_id == user.id)))) or 0
    return int(personal) + int(broadcasts)


@notifications_router.get("/account/inbox")
def inbox(db: Db, user: User = Depends(current_user), limit: int = Query(50, ge=1, le=200)):
    rows = db.scalars(select(UserNotification).where(visible(user)).order_by(UserNotification.created_at.desc(), UserNotification.id.desc()).limit(limit)).all()
    read_broadcasts = set(db.scalars(select(NotificationRead.notification_id).where(NotificationRead.user_id == user.id)).all())
    items = [{"id": r.id, "kind": r.kind, "title": r.title, "body": r.body, "route": r.route, "image_url": r.image_url,
              "created_at": r.created_at, "read": (r.read_at is not None) if r.user_id else (r.id in read_broadcasts)} for r in rows]
    return {"items": items, "unread": unread_count(db, user)}


@notifications_router.get("/account/inbox/unread")
def inbox_unread(db: Db, user: User = Depends(current_user)):
    return {"unread": unread_count(db, user)}


@notifications_router.post("/account/inbox/read")
def inbox_read(data: InboxReadIn, db: Db, user: User = Depends(current_user)):
    stmt = select(UserNotification).where(visible(user))
    if not data.all: stmt = stmt.where(UserNotification.id.in_(data.ids or [-1]))
    already = set(db.scalars(select(NotificationRead.notification_id).where(NotificationRead.user_id == user.id)).all())
    for row in db.scalars(stmt).all():
        if row.user_id is not None:
            if row.read_at is None: row.read_at = now()
        elif row.id not in already:
            db.add(NotificationRead(user_id=user.id, notification_id=row.id)); already.add(row.id)
    db.commit()
    return {"unread": unread_count(db, user)}


# --- broadcast -------------------------------------------------------------------------------------

def broadcast(db: Session, kind: str, title: str, body: str, route: str | None = None, image_url: str | None = None,
              source: str = "auto", send_push: bool = True) -> UserNotification:
    """Writes one broadcast inbox row and pushes it to every opted-in device (signed-in shoppers with
    the matching preference on, and guest devices, which opted in through the OS prompt)."""
    row = record(db, None, kind, title, body, route, image_url, source)
    db.commit(); db.refresh(row)
    if send_push and get_settings().broadcast_push_enabled:
        from .retention import deliver, prefs_of
        pref = PREF_FOR_KIND.get(kind)
        devices = db.scalars(select(DeviceToken).where(DeviceToken.active.is_(True))).all()
        users = {u.id: u for u in db.scalars(select(User).where(User.id.in_({d.user_id for d in devices if d.user_id}))).all()}
        targets = [d for d in devices if d.user_id is None or (users.get(d.user_id) and users[d.user_id].is_active
                                                               and (pref is None or prefs_of(users[d.user_id]).get(pref, True)))]
        row.recipients = deliver(db, targets, title, body, {"kind": kind, "route": route or "/", "notification_id": row.id})
        row.pushed_at = now(); db.commit()
    return row


def product_image(product: Product) -> str | None:
    return product.image_url or (product.images[0].url if product.images else None)


def run_announcements(db: Session) -> dict:
    """Announces offers that have gone live and products that were added, each exactly once."""
    flags = dict(defaults.FLAGS, **(setting(db, "flags", {}) or {}))
    moment = now(); offers_sent = 0; products_sent = 0
    live_offer = (Offer.active.is_(True), or_(Offer.starts_at.is_(None), Offer.starts_at <= moment),
                  or_(Offer.ends_at.is_(None), Offer.ends_at > moment))
    for offer in db.scalars(select(Offer).where(Offer.announced_at.is_(None), *live_offer).order_by(Offer.sort, Offer.id)).all():
        offer.announced_at = moment; db.commit()
        if not flags.get("announce_offers", True): continue
        detail = offer.description or (f"Use code {offer.code}." if offer.code else "Now live at Kali.")
        broadcast(db, "offers", offer.title, detail, offer.target_route or "/", offer.image_url)
        offers_sent += 1
    fresh = db.scalars(select(Product).where(Product.announced_at.is_(None), Product.active.is_(True)).order_by(Product.id)).all()
    if fresh:
        for product in fresh: product.announced_at = moment
        db.commit()
        if flags.get("announce_products", True):
            first = fresh[0]
            if len(fresh) == 1:
                title, body, route = f"New in: {first.name}", first.subtitle or first.product_type, f"/product/{first.slug}"
            else:
                names = ", ".join(p.name for p in fresh[:3]) + (f" and {len(fresh) - 3} more" if len(fresh) > 3 else "")
                title, body, route = f"{len(fresh)} new arrivals", names, "/collections/new"
            broadcast(db, "new_products", title, body, route, product_image(first))
            products_sent = len(fresh)
    return {"offers": offers_sent, "products": products_sent}


def announce_soon(background: BackgroundTasks) -> None:
    """Queues an announcement run after the current admin request commits (own session)."""
    def task():
        with SessionLocal() as db:
            try: run_announcements(db)
            except Exception: log.exception("announcement run failed")
    background.add_task(task)


# --- welcome --------------------------------------------------------------------------------------

def welcome(db: Session, user: User, welcome_code: str | None = None) -> None:
    """Inbox welcome for a brand-new account (pushed later, once the shopper's phone registers)."""
    body = "Your Kali Circle membership is active: earn points on every order."
    if welcome_code: body = f"Your friend's welcome gift is on your bag: code {welcome_code}. " + body
    record(db, user.id, "welcome", f"Welcome to Kali, {user.name.split()[0]}", body, "/account/loyalty")


def push_pending_welcome(db: Session, user: User) -> None:
    """Called when a device is linked to an account: sends the welcome push once."""
    row = db.scalar(select(UserNotification).where(UserNotification.user_id == user.id, UserNotification.kind == "welcome",
                                                   UserNotification.pushed_at.is_(None)))
    if not row: return
    row.pushed_at = now(); db.commit()
    from .retention import push
    push(db, user.id, "welcome", row.title, row.body, {"route": row.route or "/"}, record_inbox=False)


# --- admin ----------------------------------------------------------------------------------------

@notifications_router.post("/admin/notifications/broadcast")
def admin_broadcast(data: BroadcastIn, db: Db, _: User = Depends(admin_user)):
    row = broadcast(db, "announcement", data.title, data.body, data.route, data.image_url, source="admin", send_push=data.push)
    return {"id": row.id, "recipients": row.recipients, "pushed": row.pushed_at is not None}


@notifications_router.get("/admin/notifications")
def admin_notifications(db: Db, _: User = Depends(admin_user), limit: int = Query(50, ge=1, le=200)):
    rows = db.scalars(select(UserNotification).where(UserNotification.user_id.is_(None)).order_by(UserNotification.id.desc()).limit(limit)).all()
    return [{"id": r.id, "kind": r.kind, "title": r.title, "body": r.body, "route": r.route, "image_url": r.image_url, "source": r.source,
             "created_at": r.created_at, "pushed_at": r.pushed_at, "recipients": r.recipients} for r in rows]


@notifications_router.post("/admin/notifications/announce")
def admin_announce_now(db: Db, _: User = Depends(admin_user)):
    """Runs the announcement check immediately (it also runs with the background jobs)."""
    return run_announcements(db)
