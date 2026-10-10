"""Admin overview, audit trail and order export for the web dashboard (and anything else that wants them)."""
import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from .database import get_db
from .models import (AdminAction, ContactMessage, DiscountRedemption, DiscountCode, NewsletterSubscriber, Order, OrderItem,
                     Product, ProductVariant, ReturnRequest, Review, User, now)
from .money import to_amount
from .schemas import as_utc
from .security import admin_user

dashboard_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]
Admin = Annotated[User, Depends(admin_user)]

# Orders that never turned into revenue.
NOT_REVENUE = ("cancelled",)
OPEN_FULFILMENT = ("confirmed", "processing")
OPEN_RETURNS = ("requested", "approved", "received")


def order_filters(stmt, status: str | None, q: str | None, since: datetime | None, until: datetime | None):
    """Shared by the order list and the CSV export. `status` may be comma-separated."""
    if status: stmt = stmt.where(Order.status.in_([part.strip() for part in status.split(",") if part.strip()]))
    if q:
        term = f"%{q.strip().lower()}%"
        stmt = stmt.where(or_(func.lower(Order.number).like(term), func.lower(Order.email).like(term)))
    if since: stmt = stmt.where(Order.created_at >= as_utc(since))
    if until: stmt = stmt.where(Order.created_at < as_utc(until))
    return stmt


def window_totals(db: Session, start: datetime, end: datetime) -> dict:
    orders = db.scalars(select(Order).where(Order.created_at >= start, Order.created_at < end, Order.status.not_in(NOT_REVENUE))).all()
    gross = sum(o.total_cents for o in orders)
    refunded = db.scalar(select(func.coalesce(func.sum(ReturnRequest.refund_cents), 0)).where(
        ReturnRequest.status == "refunded", ReturnRequest.updated_at >= start, ReturnRequest.updated_at < end)) or 0
    discounts = sum(o.discount_cents or 0 for o in orders)
    return {"orders": orders, "gross_cents": gross, "refunded_cents": refunded, "discount_cents": discounts}


def delta(current: float, previous: float) -> float | None:
    """Relative change versus the previous period; None when there is nothing to compare against."""
    return round((current - previous) / previous, 4) if previous else None


@dashboard_router.get("/admin/dashboard")
def dashboard(db: Db, _: Admin, days: int = Query(30, ge=1, le=365), low_stock: int = Query(5, ge=0, le=100)):
    end = now(); start = end - timedelta(days=days); previous_start = start - timedelta(days=days)
    current = window_totals(db, start, end); previous = window_totals(db, previous_start, start)
    orders = current["orders"]
    order_count = len(orders); prev_count = len(previous["orders"])
    net = current["gross_cents"] - current["refunded_cents"]; prev_net = previous["gross_cents"] - previous["refunded_cents"]
    aov = current["gross_cents"] / order_count if order_count else 0
    prev_aov = previous["gross_cents"] / prev_count if prev_count else 0

    # Daily series, zero-filled, oldest first. Days are UTC calendar days.
    series: dict[str, dict] = {}
    first_day = start.astimezone(timezone.utc).date()
    for offset in range(days + 1):
        day = (first_day + timedelta(days=offset)).isoformat()
        series[day] = {"date": day, "revenue": 0.0, "orders": 0}
    for order in orders:
        day = as_utc(order.created_at).date().isoformat()
        if day in series: series[day]["revenue"] = round(series[day]["revenue"] + to_amount(order.total_cents), 2); series[day]["orders"] += 1

    order_ids = [o.id for o in orders]
    top = []
    if order_ids:
        rows = db.execute(select(OrderItem.product_id, OrderItem.product_name, func.sum(OrderItem.quantity).label("units"),
                                 func.sum(OrderItem.quantity * OrderItem.unit_price_cents).label("revenue"))
                          .where(OrderItem.order_id.in_(order_ids)).group_by(OrderItem.product_id, OrderItem.product_name)
                          .order_by(func.sum(OrderItem.quantity * OrderItem.unit_price_cents).desc()).limit(8)).all()
        top = [{"product_id": pid, "name": name, "units": int(units), "revenue": to_amount(int(revenue))} for pid, name, units, revenue in rows]

    low = db.execute(select(ProductVariant, Product).join(Product, Product.id == ProductVariant.product_id)
                     .where(ProductVariant.active.is_(True), Product.active.is_(True), ProductVariant.stock <= low_stock)
                     .order_by(ProductVariant.stock, Product.name).limit(12)).all()

    status_counts = dict(db.execute(select(Order.status, func.count()).group_by(Order.status)).all())
    codes = db.execute(select(DiscountCode.code, func.count(DiscountRedemption.id), func.coalesce(func.sum(DiscountRedemption.amount_cents), 0))
                       .join(DiscountRedemption, DiscountRedemption.discount_code_id == DiscountCode.id)
                       .where(DiscountRedemption.created_at >= start).group_by(DiscountCode.code)
                       .order_by(func.count(DiscountRedemption.id).desc()).limit(5)).all()

    from .analytics import summary as analytics_summary
    funnel = analytics_summary(db=db, days=days, _=None)["funnel"]
    return {
        "days": days,
        "kpis": {
            "net_revenue": to_amount(net), "net_revenue_delta": delta(net, prev_net),
            "orders": order_count, "orders_delta": delta(order_count, prev_count),
            "average_order": to_amount(round(aov)), "average_order_delta": delta(aov, prev_aov),
            "refunded": to_amount(current["refunded_cents"]), "discounts": to_amount(current["discount_cents"]),
            "units": sum(item.quantity for o in orders for item in o.items),
            "new_customers": db.scalar(select(func.count(User.id)).where(User.created_at >= start, User.is_admin.is_(False))) or 0,
        },
        "series": list(series.values()),
        "top_products": top,
        "low_stock": [{"variant_id": v.id, "product_id": p.id, "product": p.name, "variant": v.name if v.shade_hex else None,
                       "sku": v.sku, "stock": v.stock} for v, p in low],
        "queues": {
            "to_fulfil": sum(status_counts.get(s, 0) for s in OPEN_FULFILMENT),
            "pending_reviews": db.scalar(select(func.count(Review.id)).where(Review.status == "pending")) or 0,
            "open_returns": db.scalar(select(func.count(ReturnRequest.id)).where(ReturnRequest.status.in_(OPEN_RETURNS))) or 0,
            "new_messages": db.scalar(select(func.count(ContactMessage.id)).where(ContactMessage.status == "new")) or 0,
            "subscribers": db.scalar(select(func.count(NewsletterSubscriber.id)).where(NewsletterSubscriber.active.is_(True))) or 0,
        },
        "order_status": status_counts,
        "top_codes": [{"code": code, "uses": uses, "discount": to_amount(int(amount))} for code, uses, amount in codes],
        "funnel": funnel,
    }


@dashboard_router.get("/admin/orders/counts")
def order_counts(db: Db, _: Admin, q: str | None = Query(None, max_length=120), since: datetime | None = None, until: datetime | None = None):
    """Orders per status for the list tabs, honouring the same search and date filters (but not status)."""
    stmt = order_filters(select(Order.status, func.count(Order.id)), None, q, since, until).group_by(Order.status)
    counts = {status: count for status, count in db.execute(stmt).all()}
    return {"total": sum(counts.values()), "by_status": counts}


@dashboard_router.get("/admin/audit")
def audit(db: Db, _: Admin, limit: int = Query(100, ge=1, le=500), path: str | None = Query(None, max_length=120)):
    stmt = select(AdminAction, User.email).outerjoin(User, User.id == AdminAction.user_id).order_by(AdminAction.id.desc()).limit(limit)
    if path: stmt = stmt.where(AdminAction.path.like(f"%{path}%"))
    return [{"id": a.id, "method": a.method, "path": a.path, "status": a.status_code, "source": a.source, "user": email,
             "created_at": a.created_at} for a, email in db.execute(stmt).all()]


@dashboard_router.get("/admin/orders/export.csv")
def export_orders(db: Db, _: Admin, status: str | None = None, q: str | None = Query(None, max_length=120),
                  since: datetime | None = None, until: datetime | None = None):
    rows = db.scalars(order_filters(select(Order).options(selectinload(Order.items)), status, q, since, until).order_by(Order.created_at.desc())).all()
    buffer = io.StringIO(); writer = csv.writer(buffer)
    writer.writerow(["number", "created_at", "status", "payment_method", "payment_status", "email", "name", "city", "country",
                     "items", "subtotal", "discount", "discount_code", "shipping", "tax", "total", "gift_card", "amount_due", "tracking"])
    for o in rows:
        address = o.shipping_address or {}
        writer.writerow([o.number, as_utc(o.created_at).isoformat(), o.status, o.payment_method, o.payment_status, o.email,
                         f"{address.get('first_name', '')} {address.get('last_name', '')}".strip(), address.get("city", ""), address.get("country", ""),
                         sum(i.quantity for i in o.items), f"{o.subtotal:.2f}", f"{o.discount:.2f}", o.discount_code or "",
                         f"{o.shipping:.2f}", f"{o.tax:.2f}", f"{o.total:.2f}", f"{o.gift_card_amount:.2f}", f"{o.amount_due:.2f}",
                         o.tracking_code or ""])
    stamp = now().strftime("%Y%m%d")
    return StreamingResponse(iter([buffer.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="kali-orders-{stamp}.csv"'})
