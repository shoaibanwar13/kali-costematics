"""Bringing shoppers back: push notifications, abandoned-bag recovery and Ritual replenish reminders.

Background jobs (`run_cart_recovery`, `run_rituals`) are plain functions over a session, run every
`jobs_interval_minutes` by the scheduler in main.py and on demand via POST /admin/jobs/{name}/run.
Each is idempotent: it only acts on rows whose state says they are due, then records that it acted.
"""
import logging
import secrets
from datetime import timedelta
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, selectinload

from . import defaults, emails
from .config import get_settings
from .content import setting
from .database import get_db
from .models import (CartItem, CartMeta, DeviceToken, DiscountCode, Order, Product, RitualReminder, User, now)
from .schemas import DeviceIn, NotificationPrefsIn, RitualActionIn, as_utc
from .security import admin_user, current_user, optional_user
from .services import send_email

retention_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]
log = logging.getLogger("kali.retention")
PREF_KEYS = ("orders", "back_in_stock", "rituals", "offers")
CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"


# --- push ------------------------------------------------------------------------------------------

def prefs_of(user: User | None) -> dict:
    stored = (user.notification_prefs or {}) if user else {}
    return {key: bool(stored.get(key, True)) for key in PREF_KEYS}


def _post_expo(messages: list[dict]) -> list[dict]:
    """Sends a batch to Expo and returns its tickets. Isolated so tests can replace it."""
    settings = get_settings()
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    if settings.expo_access_token: headers["Authorization"] = f"Bearer {settings.expo_access_token}"
    response = httpx.post(settings.expo_push_url, json=messages, headers=headers, timeout=15)
    response.raise_for_status()
    return response.json().get("data", [])


def deliver(db: Session, devices: list[DeviceToken], title: str, body: str, data: dict[str, Any],
            *, sound: str = "default", channel_id: str | None = None) -> int:
    """Sends one message to each device via Expo and returns how many accepted it. Devices Expo reports
    as unregistered are deactivated. Never raises: a push failure must not break its caller."""
    if not devices: return 0
    messages = [{"to": d.token, "title": title, "body": body, "data": data, "sound": sound,
                 **({"channelId": channel_id} if channel_id else {})} for d in devices]
    reached = 0
    try:
        for start in range(0, len(messages), 100):
            tickets = _post_expo(messages[start:start + 100])
            for device, ticket in zip(devices[start:start + 100], tickets):
                if ticket.get("status") == "ok": reached += 1
                elif (ticket.get("details") or {}).get("error") == "DeviceNotRegistered": device.active = False
        db.commit()
    except Exception as error:  # network, Expo outage, bad token format
        log.warning("push failed: %s", error)
        db.rollback()
    return reached


def push(db: Session, user_id: int | None, kind: str, title: str, body: str, data: dict[str, Any] | None = None,
         record_inbox: bool = True) -> int:
    """Notifies one shopper: always into their inbox, and to their devices if `kind` is switched on.
    Returns devices reached."""
    if not user_id: return 0
    user = db.get(User, user_id)
    if not user: return 0
    if record_inbox:
        from .notifications import record
        record(db, user_id, kind, title, body, (data or {}).get("route")); db.commit()
    pref = {"welcome": None}.get(kind, kind)
    if pref and not prefs_of(user).get(pref, True): return 0
    devices = db.scalars(select(DeviceToken).where(DeviceToken.user_id == user_id, DeviceToken.active.is_(True))).all()
    return deliver(db, list(devices), title, body, {"kind": kind, **(data or {})})


@retention_router.post("/devices", status_code=201)
def register_device(data: DeviceIn, db: Db, user: User | None = Depends(optional_user)):
    device = db.scalar(select(DeviceToken).where(DeviceToken.token == data.token))
    if device is None: device = DeviceToken(token=data.token, platform=data.platform); db.add(device)
    device.platform = data.platform; device.active = True; device.last_seen_at = now()
    # A guest refresh must never leave a previous staff account attached to this physical phone.
    device.user_id = user.id if user else None
    db.commit()
    if user:
        from .notifications import push_pending_welcome
        push_pending_welcome(db, user)
    return {"registered": True}


@retention_router.delete("/devices/{token}", status_code=204)
def unregister_device(token: str, db: Db):
    """Called on sign-out: the device stops receiving this account's notifications."""
    device = db.scalar(select(DeviceToken).where(DeviceToken.token == token))
    if device: device.user_id = None; db.commit()


@retention_router.get("/account/notifications")
def get_prefs(user: User = Depends(current_user)):
    return prefs_of(user)


@retention_router.put("/account/notifications")
def put_prefs(data: NotificationPrefsIn, db: Db, user: User = Depends(current_user)):
    user.notification_prefs = data.model_dump(); db.commit()
    return prefs_of(user)


# --- abandoned bags -----------------------------------------------------------------------------------

def touch_cart(db: Session, key: str, email: str | None = None, user: User | None = None) -> CartMeta:
    """Records bag activity. Called by every cart mutation; the caller commits."""
    meta = db.scalar(select(CartMeta).where(CartMeta.cart_key == key))
    if meta is None:
        meta = CartMeta(cart_key=key, restore_token=secrets.token_urlsafe(24)); db.add(meta)
    meta.updated_at = now(); meta.recovered_at = None
    if email: meta.email = email.lower()
    if user: meta.user_id = user.id; meta.email = meta.email or user.email
    return meta


def recovery_config(db: Session) -> dict:
    return setting(db, "cart_recovery", defaults.CART_RECOVERY)


def single_use_code(db: Session, percent: int, prefix: str, description: str) -> str:
    while True:
        code = prefix + "".join(secrets.choice(CODE_ALPHABET) for _ in range(6))
        if not db.scalar(select(DiscountCode.id).where(DiscountCode.code == code)): break
    db.add(DiscountCode(code=code, description=description, kind="percent", value=percent, usage_limit=1, per_customer_limit=1,
                        active=True, ends_at=now() + timedelta(days=7)))
    return code


def run_cart_recovery(db: Session) -> dict:
    cfg = recovery_config(db)
    if not cfg.get("enabled", True): return {"sent": 0, "skipped": "disabled"}
    moment = now(); sent = 0
    first = timedelta(hours=float(cfg.get("first_delay_hours", 2))); second = timedelta(hours=float(cfg.get("second_delay_hours", 24)))
    candidates = db.scalars(select(CartMeta).where(CartMeta.email.is_not(None), CartMeta.opted_out.is_(False), CartMeta.recovered_at.is_(None),
                                                   CartMeta.reminders_sent < int(cfg.get("max_reminders", 2)))).all()
    for meta in candidates:
        idle = moment - as_utc(meta.updated_at)
        due = (meta.reminders_sent == 0 and idle >= first) or (meta.reminders_sent == 1 and idle >= second and
                                                               (meta.last_reminded_at is None or moment - as_utc(meta.last_reminded_at) >= second - first))
        if not due: continue
        items = db.scalars(select(CartItem).options(selectinload(CartItem.product)).where(CartItem.cart_key == meta.cart_key)).all()
        if not items: continue
        code = None
        if meta.reminders_sent == 1 and int(cfg.get("second_discount_percent", 0)) > 0:
            code = single_use_code(db, int(cfg["second_discount_percent"]), "COMEBACK", "Abandoned bag, second reminder")
        restore = f"{get_settings().public_url.rstrip('/')}/cart?restore={meta.restore_token}"
        try:
            send_email(meta.email, *emails.cart_reminder(items, restore, code, second=meta.reminders_sent == 1,
                                                        percent=int(cfg.get("second_discount_percent", 10))))
        except Exception as error:
            log.warning("cart reminder email failed: %s", error); continue
        meta.reminders_sent += 1; meta.last_reminded_at = moment; sent += 1
        db.commit()
        push(db, meta.user_id, "offers", "Your bag is waiting", "Still thinking it over? Your picks are saved." + (f" Use {code} for {cfg['second_discount_percent']}% off." if code else ""),
             {"route": "/cart"})
    return {"sent": sent}


def restore_into(db: Session, token: str, target_key: str) -> int:
    """Copies an abandoned bag's lines into the current bag (merging quantities). Returns lines restored."""
    meta = db.scalar(select(CartMeta).where(CartMeta.restore_token == token))
    if not meta: raise HTTPException(404, "That bag link has expired")
    restored = 0
    if meta.cart_key != target_key:
        existing = {(row.product_id, row.shade): row for row in db.scalars(select(CartItem).where(CartItem.cart_key == target_key)).all()}
        for row in db.scalars(select(CartItem).where(CartItem.cart_key == meta.cart_key)).all():
            match = existing.get((row.product_id, row.shade))
            if match: match.quantity = min(20, max(match.quantity, row.quantity))
            else: db.add(CartItem(cart_key=target_key, product_id=row.product_id, variant_id=row.variant_id, shade=row.shade, quantity=row.quantity))
            restored += 1
    else:
        restored = db.scalar(select(func.count(CartItem.id)).where(CartItem.cart_key == target_key)) or 0
    meta.recovered_at = now()
    return restored


@retention_router.post("/cart/reminders/opt-out")
def opt_out(data: dict, db: Db):
    meta = db.scalar(select(CartMeta).where(CartMeta.restore_token == str(data.get("token", ""))))
    if not meta: raise HTTPException(404, "That link has expired")
    meta.opted_out = True; db.commit()
    return {"message": "We won't send reminders about this bag."}


# --- Ritual replenish reminders -------------------------------------------------------------------------

def schedule_rituals(db: Session, order: Order) -> None:
    """After a signed-in checkout: one reminder per product with a replenish time, due when it should run out."""
    if not order.user_id: return
    for item in order.items:
        product = db.get(Product, item.product_id)
        if not product or not product.replenish_days: continue
        due = as_utc(order.created_at or now()) + timedelta(days=min(365, product.replenish_days * max(1, item.quantity)))
        reminder = db.scalar(select(RitualReminder).where(RitualReminder.user_id == order.user_id, RitualReminder.product_id == product.id,
                                                          RitualReminder.status.in_(("scheduled", "sent"))))
        if reminder is None:
            reminder = RitualReminder(user_id=order.user_id, product_id=product.id); db.add(reminder)
        reminder.variant_id = item.variant_id; reminder.order_id = order.id; reminder.due_at = due; reminder.status = "scheduled"; reminder.sent_at = None


def run_rituals(db: Session) -> dict:
    due = db.scalars(select(RitualReminder).options(selectinload(RitualReminder.product))
                     .where(RitualReminder.status == "scheduled", RitualReminder.due_at <= now())).all()
    by_user: dict[int, list[RitualReminder]] = {}
    for reminder in due: by_user.setdefault(reminder.user_id, []).append(reminder)
    sent = 0
    for user_id, reminders in by_user.items():
        user = db.get(User, user_id)
        if not user or not user.is_active: continue
        if prefs_of(user).get("rituals", True):
            try: send_email(user.email, *emails.ritual_reminder(user, reminders))
            except Exception as error: log.warning("ritual email failed: %s", error); continue
        for reminder in reminders: reminder.status = "sent"; reminder.sent_at = now()
        db.commit(); sent += len(reminders)
        names = ", ".join(r.product.name for r in reminders[:2]) + (" and more" if len(reminders) > 2 else "")
        push(db, user_id, "rituals", "Time for a top-up?", f"{names} may be running low.", {"route": "/account/rituals"})
    return {"sent": sent}


def ritual_out(reminder: RitualReminder) -> dict:
    from .schemas import ProductOut
    return {"id": reminder.id, "status": reminder.status, "due_at": reminder.due_at, "sent_at": reminder.sent_at,
            "variant_id": reminder.variant_id, "shade_hex": reminder.variant.shade_hex if reminder.variant else None,
            "shade_name": reminder.variant.name if reminder.variant and reminder.variant.shade_hex else None,
            "product": ProductOut.model_validate(reminder.product).model_dump(mode="json")}


@retention_router.get("/account/rituals")
def my_rituals(db: Db, user: User = Depends(current_user)):
    rows = db.scalars(select(RitualReminder).where(RitualReminder.user_id == user.id, RitualReminder.status.in_(("scheduled", "sent")))
                      .order_by(RitualReminder.due_at)).all()
    return [ritual_out(row) for row in rows]


@retention_router.patch("/account/rituals/{reminder_id}")
def act_on_ritual(reminder_id: int, data: RitualActionIn, db: Db, user: User = Depends(current_user)):
    reminder = db.scalar(select(RitualReminder).where(RitualReminder.id == reminder_id, RitualReminder.user_id == user.id))
    if not reminder: raise HTTPException(404, "Reminder not found")
    if data.action == "snooze":
        reminder.due_at = now() + timedelta(days=data.days or 14); reminder.status = "scheduled"; reminder.sent_at = None
    else:
        reminder.status = data.action  # "dismissed" or "reordered"
    db.commit(); db.refresh(reminder)
    return ritual_out(reminder)


# --- jobs ----------------------------------------------------------------------------------------

def run_announcements_job(db: Session) -> dict:
    from .notifications import run_announcements
    return run_announcements(db)


def run_ai_tryon_cleanup(db: Session) -> dict:
    from .ai_tryon import cleanup
    return cleanup(db)


JOBS = {"cart_recovery": run_cart_recovery, "rituals": run_rituals, "announcements": run_announcements_job,
        "ai_tryon_cleanup": run_ai_tryon_cleanup}


def run_all(db: Session) -> dict:
    results = {}
    for name, job in JOBS.items():
        try: results[name] = job(db)
        except Exception as error:
            log.exception("job %s failed", name); db.rollback(); results[name] = {"error": str(error)}
    return results


@retention_router.post("/admin/jobs/{name}/run")
def run_job(name: str, db: Db, _: User = Depends(admin_user)):
    if name == "all": return run_all(db)
    job = JOBS.get(name)
    if not job: raise HTTPException(404, f"Unknown job. Choose one of: {', '.join(JOBS)}, all")
    return job(db)
