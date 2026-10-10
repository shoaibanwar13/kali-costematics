"""Kali Circle: loyalty points, tiers and referrals.

Points are a ledger (`points_transactions`), never a counter, so every balance is auditable:
- Earning: on checkout a signed-in shopper gets `pending` points for the merchandise they paid for
  (after discounts), multiplied by their tier. They become `available` when the order is delivered
  and are reversed if it is cancelled or refunded.
- Redeeming: available points buy money off in steps (100 points = $5 by default), capped at a share
  of the merchandise, taken before tax. Points spent on an order that is later cancelled come back.
- Tiers: rolling 12-month spend decides the tier and its earning multiplier.
- Referrals: every shopper has a code. A new customer who signs up with it gets a single-use welcome
  discount; the referrer earns points when that customer's first order is delivered.
- Ways to earn (`earn_actions`): points for creating an account, email sign-up, approved reviews, a big
  order, and following the store on social media (claimed by the shopper). Each is awarded once (reviews
  once per review, the big-order bonus once per order, travelling with that order's points).
- VIP members (purchases.py) earn at their tier rate times the membership's points multiplier.
"""
import math
import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import defaults
from .content import setting
from .database import get_db
from .models import CartAdjustment, DiscountCode, Order, PointsTransaction, Referral, User, now
from .money import to_amount, to_cents
from .schemas import AdminPointsIn
from .security import admin_user, current_user

loyalty_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]
CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"
NOT_SPEND = ("cancelled", "refunded")


def config(db: Session) -> dict:
    return setting(db, "loyalty", defaults.LOYALTY)


def balance(db: Session, user_id: int) -> int:
    return int(db.scalar(select(func.coalesce(func.sum(PointsTransaction.delta), 0))
                         .where(PointsTransaction.user_id == user_id, PointsTransaction.status == "available")) or 0)


def pending(db: Session, user_id: int) -> int:
    return int(db.scalar(select(func.coalesce(func.sum(PointsTransaction.delta), 0))
                         .where(PointsTransaction.user_id == user_id, PointsTransaction.status == "pending")) or 0)


def merchandise_cents(order: Order) -> int:
    """What the shopper paid for products: gift cards and memberships bought are not spend, and earn nothing."""
    return max(0, order.subtotal_cents - (order.extras_cents or 0) - (order.discount_cents or 0) - (order.member_discount_cents or 0)
               - (order.points_discount_cents or 0))


def earn_action(cfg: dict, key: str) -> dict | None:
    """The configured way to earn `key`, if it is on (points above zero)."""
    action = next((a for a in cfg.get("earn_actions") or [] if a.get("key") == key), None)
    return action if action and int(action.get("points") or 0) > 0 else None


def award(db: Session, user_id: int | None, key: str, *, reason: str | None = None, note: str | None = None) -> int:
    """Grants the points for an earn action once: `reason` (default "action:{key}") is the once-only marker.
    Returns the points granted (0 when off, already granted or the program is paused)."""
    cfg = config(db)
    action = earn_action(cfg, key)
    if not user_id or not action or not cfg.get("enabled", True): return 0
    marker = reason or f"action:{key}"
    if db.scalar(select(PointsTransaction.id).where(PointsTransaction.user_id == user_id, PointsTransaction.reason == marker).limit(1)): return 0
    points = int(action["points"])
    db.add(PointsTransaction(user_id=user_id, delta=points, status="available", reason=marker[:40], note=(note or action.get("label") or key)[:200]))
    return points


def yearly_spend_cents(db: Session, user_id: int, exclude_order_id: int | None = None) -> int:
    stmt = select(Order).where(Order.user_id == user_id, Order.status.not_in(NOT_SPEND), Order.created_at >= now() - timedelta(days=365))
    if exclude_order_id is not None: stmt = stmt.where(Order.id != exclude_order_id)
    orders = db.scalars(stmt).all()
    return sum(merchandise_cents(order) for order in orders)


def tier_for(spend_cents: int, cfg: dict) -> tuple[dict, dict | None]:
    tiers = sorted(cfg.get("tiers") or defaults.LOYALTY["tiers"], key=lambda t: t["min_spend"])
    current = tiers[0]
    for tier in tiers:
        if spend_cents >= to_cents(tier["min_spend"]): current = tier
    later = [t for t in tiers if to_cents(t["min_spend"]) > spend_cents]
    return current, (later[0] if later else None)


def points_value_cents(points: int, cfg: dict) -> int:
    step = int(cfg.get("redeem_step", 100))
    return (points // step) * to_cents(cfg.get("redeem_value", 5.0))


def redeemable(points_requested: int, available: int, merchandise: int, cfg: dict) -> tuple[int, int, str | None]:
    """How many of the requested points can be used on this bag, their value, and why fewer if so."""
    if points_requested <= 0: return 0, 0, None
    step = int(cfg.get("redeem_step", 100)); per_step = to_cents(cfg.get("redeem_value", 5.0))
    cap_steps = int((merchandise * float(cfg.get("max_redeem_ratio", 0.5))) // per_step) if per_step else 0
    steps = min(points_requested // step, available // step, cap_steps)
    notice = None
    if steps * step < points_requested:
        notice = ("You don't have that many points available." if available // step < points_requested // step
                  else "Points can cover up to half of your bag.")
    return steps * step, steps * per_step, notice


def ensure_referral_code(db: Session, user: User) -> str:
    if not user.referral_code:
        while True:
            code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))
            if not db.scalar(select(User.id).where(User.referral_code == code)): break
        user.referral_code = code
        db.flush()
    return user.referral_code


def apply_referral(db: Session, user: User, code: str | None) -> str | None:
    """Links a brand-new account to its referrer and gives it a single-use welcome code (on its bag)."""
    cfg = config(db)
    if not code or not cfg.get("enabled", True): return None
    referrer = db.scalar(select(User).where(User.referral_code == code.strip().upper()))
    if not referrer or referrer.id == user.id: return None
    user.referred_by_id = referrer.id
    percent = int(cfg.get("referee_discount_percent", 15))
    welcome = None
    if percent > 0:
        while True:
            welcome = "WELCOME" + "".join(secrets.choice(CODE_ALPHABET) for _ in range(6))
            if not db.scalar(select(DiscountCode.id).where(DiscountCode.code == welcome)): break
        discount = DiscountCode(code=welcome, description=f"Referral welcome from {referrer.name.split()[0]}", kind="percent",
                                value=percent, usage_limit=1, per_customer_limit=1, active=True)
        db.add(discount); db.flush()
        key = f"user:{user.id}"
        adjustment = db.scalar(select(CartAdjustment).where(CartAdjustment.cart_key == key)) or CartAdjustment(cart_key=key)
        adjustment.discount_code_id = discount.id
        db.add(adjustment)
    db.add(Referral(referrer_id=referrer.id, referee_id=user.id, welcome_code=welcome))
    return welcome


def record_checkout(db: Session, order: Order, points_redeemed: int) -> None:
    """Called inside the checkout transaction for signed-in shoppers."""
    if not order.user_id: return
    cfg = config(db)
    if points_redeemed:
        if balance(db, order.user_id) < points_redeemed:
            raise HTTPException(409, "Your points balance changed. Please review your total")
        db.add(PointsTransaction(user_id=order.user_id, delta=-points_redeemed, status="available", reason="redeemed", order_id=order.id,
                                 note=f"Redeemed on {order.number}"))
    if not cfg.get("enabled", True): return
    # The tier comes from spend before this order: an order earns at the rate the shopper had when placing it.
    tier, _ = tier_for(yearly_spend_cents(db, order.user_id, exclude_order_id=order.id), cfg)
    from .purchases import points_multiplier
    vip = points_multiplier(db, order)
    earned = math.floor(merchandise_cents(order) / 100 * float(cfg.get("points_per_dollar", 1)) * float(tier.get("multiplier", 1)) * vip)
    if earned > 0:
        db.add(PointsTransaction(user_id=order.user_id, delta=earned, status="pending", reason="order", order_id=order.id,
                                 note=f"Earned on {order.number} ({tier['name']}{', VIP' if vip > 1 else ''})"))
    # The big-order bonus: pending with the order's points, so it arrives (or is reversed) with them.
    big = earn_action(cfg, "big_order")
    if big and merchandise_cents(order) >= to_cents(big.get("threshold", 100)):
        db.add(PointsTransaction(user_id=order.user_id, delta=int(big["points"]), status="pending", reason="bonus", order_id=order.id,
                                 note=f"{big.get('label') or 'Big order bonus'} ({order.number})"[:200]))


def on_order_status(db: Session, order: Order, status: str) -> list[tuple[int, str, str]]:
    """Moves points when an order is delivered, cancelled or refunded. Returns (user_id, title, body)
    notifications for the caller to push after committing."""
    notes: list[tuple[int, str, str]] = []
    if not order.user_id: return notes
    earned = db.scalars(select(PointsTransaction).where(PointsTransaction.order_id == order.id, PointsTransaction.reason.in_(("order", "bonus")))).all()
    if status == "delivered":
        for row in earned:
            if row.status == "pending": row.status = "available"
        notes += reward_referrer(db, order)
    elif status in ("cancelled", "refunded"):
        for row in earned:
            if row.status == "pending": row.status = "reversed"
            elif row.status == "available":
                db.add(PointsTransaction(user_id=order.user_id, delta=-row.delta, status="available", reason="reversed", order_id=order.id,
                                         note=f"Reversed: {order.number} {status}"))
                row.status = "reversed_after_use"
        spent = db.scalar(select(PointsTransaction).where(PointsTransaction.order_id == order.id, PointsTransaction.reason == "redeemed"))
        already = db.scalar(select(PointsTransaction.id).where(PointsTransaction.order_id == order.id, PointsTransaction.reason == "restored"))
        if spent and not already:
            db.add(PointsTransaction(user_id=order.user_id, delta=-spent.delta, status="available", reason="restored", order_id=order.id,
                                     note=f"Points returned: {order.number} {status}"))
    return notes


def reward_referrer(db: Session, order: Order) -> list[tuple[int, str, str]]:
    referral = db.scalar(select(Referral).where(Referral.referee_id == order.user_id, Referral.status == "pending"))
    if not referral: return []
    points = int(config(db).get("referral_reward_points", 500))
    referral.status = "rewarded"; referral.order_id = order.id; referral.rewarded_at = now()
    if points > 0:
        db.add(PointsTransaction(user_id=referral.referrer_id, delta=points, status="available", reason="referral", order_id=order.id,
                                 note="A friend you referred placed their first order"))
    return [(referral.referrer_id, "You earned referral points", f"Your friend's first order arrived: {points} points are yours.")]


def history(db: Session, user_id: int, limit: int = 50) -> list[dict]:
    rows = db.scalars(select(PointsTransaction).where(PointsTransaction.user_id == user_id)
                      .order_by(PointsTransaction.id.desc()).limit(limit)).all()
    return [{"id": r.id, "delta": r.delta, "status": r.status, "reason": r.reason, "note": r.note, "created_at": r.created_at} for r in rows]


def summary(db: Session, user: User) -> dict:
    cfg = config(db)
    spend = yearly_spend_cents(db, user.id)
    tier, upcoming = tier_for(spend, cfg)
    available = balance(db, user.id)
    referrals = db.scalars(select(Referral).where(Referral.referrer_id == user.id)).all()
    return {
        "program_name": cfg.get("program_name", "Kali Circle"), "enabled": bool(cfg.get("enabled", True)),
        "points": available, "pending_points": pending(db, user.id), "points_value": to_amount(points_value_cents(available, cfg)),
        "redeem_step": int(cfg.get("redeem_step", 100)), "redeem_value": float(cfg.get("redeem_value", 5.0)),
        "tier": tier, "next_tier": upcoming, "yearly_spend": to_amount(spend),
        "spend_to_next_tier": to_amount(max(0, to_cents(upcoming["min_spend"]) - spend)) if upcoming else None,
        "tiers": cfg.get("tiers") or defaults.LOYALTY["tiers"],
        "referral_code": ensure_referral_code(db, user),
        "referral_reward_points": int(cfg.get("referral_reward_points", 500)),
        "referee_discount_percent": int(cfg.get("referee_discount_percent", 15)),
        "referrals": {"total": len(referrals), "rewarded": sum(1 for r in referrals if r.status == "rewarded")},
        "history": history(db, user.id),
        "earn_actions": public_actions(db, cfg),
        # Earn actions this shopper has already been given (so "Follow us" shows as done).
        "earned_actions": sorted({reason.split(":", 1)[1] for (reason,) in db.execute(
            select(PointsTransaction.reason).where(PointsTransaction.user_id == user.id, PointsTransaction.reason.like("action:%"))).all()}),
    }


def public_actions(db: Session, cfg: dict) -> list[dict]:
    """The rewards page's "ways to earn": spending first, then every earn action that is on. Social actions
    get their link (the action's own `url`, else the matching links.social entry)."""
    social = {str(link.get("label", "")).lower(): link.get("url") for link in (setting(db, "links", defaults.LINKS) or {}).get("social", [])}
    rows = [{"key": "spend", "points": float(cfg.get("points_per_dollar", 1)), "label": "Spend $1", "icon": "dollar", "kind": "auto"}]
    for action in cfg.get("earn_actions") or []:
        if int(action.get("points") or 0) <= 0: continue
        row = {"key": action["key"], "points": int(action["points"]), "label": action.get("label") or action["key"],
               "icon": action.get("icon") or action["key"], "kind": action.get("kind") or "auto"}
        if action.get("threshold") is not None: row["threshold"] = float(action["threshold"])
        if row["kind"] == "social": row["url"] = action.get("url") or social.get(action["key"])
        rows.append(row)
    return rows


@loyalty_router.get("/loyalty/program")
def program(db: Db):
    """Public: the rewards page (how points work, ways to earn, tiers, referral and redemption rules)."""
    cfg = config(db)
    return {"enabled": bool(cfg.get("enabled", True)), "program_name": cfg.get("program_name", "Kali Circle"),
            "points_per_dollar": float(cfg.get("points_per_dollar", 1)), "redeem_step": int(cfg.get("redeem_step", 100)),
            "redeem_value": float(cfg.get("redeem_value", 5.0)), "tiers": cfg.get("tiers") or defaults.LOYALTY["tiers"],
            "referral_reward_points": int(cfg.get("referral_reward_points", 500)),
            "referee_discount_percent": int(cfg.get("referee_discount_percent", 15)), "earn_actions": public_actions(db, cfg)}


@loyalty_router.post("/account/loyalty/actions/{key}")
def claim_action(key: str, db: Db, user: User = Depends(current_user)):
    """Claims a social earn action ("Follow us on Instagram") after the shopper has followed: an honour system,
    once per account. Other actions are awarded automatically and cannot be claimed here."""
    cfg = config(db)
    action = earn_action(cfg, key)
    if not action or action.get("kind") != "social": raise HTTPException(404, "There are no points to claim for that")
    points = award(db, user.id, key)
    db.commit()
    return {"awarded": points, "already": points == 0, "points": balance(db, user.id)}


@loyalty_router.get("/account/loyalty")
def my_loyalty(db: Db, user: User = Depends(current_user)):
    data = summary(db, user)
    db.commit()  # persists a freshly generated referral code
    return data


@loyalty_router.get("/referrals/{code}")
def referral_offer(code: str, db: Db):
    """Public: what a referral link offers, for the sign-up page ("Maya gave you 15% off")."""
    cfg = config(db)
    referrer = db.scalar(select(User).where(User.referral_code == code.strip().upper()))
    if not referrer or not cfg.get("enabled", True): raise HTTPException(404, "That referral link is not valid")
    return {"code": referrer.referral_code, "referrer_first_name": referrer.name.split()[0],
            "discount_percent": int(cfg.get("referee_discount_percent", 15))}


@loyalty_router.get("/admin/customers/{customer_id}/loyalty")
def admin_customer_loyalty(customer_id: int, db: Db, _: User = Depends(admin_user)):
    user = db.get(User, customer_id)
    if not user: raise HTTPException(404, "Customer not found")
    data = summary(db, user); db.commit()
    return data


@loyalty_router.post("/admin/customers/{customer_id}/points")
def admin_adjust_points(customer_id: int, data: AdminPointsIn, db: Db, _: User = Depends(admin_user)):
    user = db.get(User, customer_id)
    if not user: raise HTTPException(404, "Customer not found")
    if data.delta < 0 and balance(db, user.id) + data.delta < 0: raise HTTPException(409, "That would take the balance below zero")
    db.add(PointsTransaction(user_id=user.id, delta=data.delta, status="available", reason="adjustment", note=data.note))
    db.commit()
    return {"points": balance(db, user.id)}
