"""First-party analytics: an event log both apps write to, and an admin summary over it.

No third-party script is required to measure conversion. Events are validated against an
allowlist, props are size-capped, and `purchase` is accepted only from the server itself."""
import json
from datetime import timedelta
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session

from .database import get_db
from .models import AnalyticsEvent, User, now
from .money import to_amount, to_cents
from .schemas import EventBatchIn
from .security import admin_user, optional_user

analytics_router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

# Events a client may send. `purchase` is deliberately absent: checkout records it server-side.
CLIENT_EVENTS = {
    "page_view", "product_view", "select_shade", "add_to_cart", "remove_from_cart", "view_cart",
    "begin_checkout", "add_payment_info", "search", "wishlist_add", "wishlist_remove", "sign_up",
    "login", "shade_finder_complete", "newsletter_signup", "share",
    # Phase 1: promotions, reviews, stock alerts, search and returns.
    "apply_code", "remove_code", "review_submit", "review_helpful", "stock_alert_subscribe",
    "filter_apply", "search_suggest_click", "return_request",
    # Phase 3: Shade Passport, try-on, advisor, avoid list.
    "passport_saved", "try_on_open", "try_on_snapshot", "advisor_message", "advisor_add_to_bag", "avoid_list_update",
    # Phase 4: loyalty, rituals, push, localisation, theme, bag recovery.
    "loyalty_view", "points_apply", "referral_share", "ritual_reorder", "ritual_snooze", "push_permission", "push_open", "push_register_failed",
    "currency_change", "language_change", "theme_change", "bag_restored",
}
FUNNEL = ["product_view", "add_to_cart", "begin_checkout", "purchase"]
MAX_PROPS_BYTES = 2000


def clean_props(props: dict[str, Any]) -> dict[str, Any]:
    """Keeps scalar props only and drops the payload entirely if it is oversized."""
    kept = {str(key)[:40]: (value[:200] if isinstance(value, str) else value) for key, value in props.items()
            if isinstance(value, (str, int, float, bool)) or value is None}
    return kept if len(json.dumps(kept, default=str)) <= MAX_PROPS_BYTES else {}


def record_event(db: Session, name: str, *, anonymous_id: str | None = None, session_id: str | None = None,
                 user_id: int | None = None, platform: str = "server", path: str | None = None,
                 product_id: int | None = None, order_number: str | None = None, value_cents: int | None = None,
                 props: dict[str, Any] | None = None) -> None:
    """Adds an event to the session; the caller's commit persists it with the rest of its work."""
    db.add(AnalyticsEvent(name=name, anonymous_id=anonymous_id, session_id=session_id, user_id=user_id, platform=platform,
                          path=path, product_id=product_id, order_number=order_number, value_cents=value_cents,
                          props=clean_props(props or {})))


def as_int(value: Any) -> int | None:
    try: return int(value) if value is not None and not isinstance(value, bool) else None
    except (TypeError, ValueError): return None


@analytics_router.post("/events", status_code=202)
def ingest(batch: EventBatchIn, db: Db, user: User | None = Depends(optional_user)):
    accepted = 0
    for event in batch.events:
        if event.name not in CLIENT_EVENTS: continue
        props = clean_props(event.props)
        value = props.get("value")
        record_event(db, event.name, anonymous_id=batch.anonymous_id, session_id=batch.session_id,
                     user_id=user.id if user else None, platform=batch.platform, path=event.path,
                     product_id=as_int(props.get("product_id")),
                     value_cents=to_cents(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else None,
                     props=props)
        accepted += 1
    db.commit()
    return {"accepted": accepted}


@analytics_router.get("/admin/analytics/summary")
def summary(db: Db, days: int = Query(30, ge=1, le=365), _: User = Depends(admin_user)):
    """Event counts, the view-to-purchase funnel by unique visitor, revenue, and top products/searches."""
    since = now() - timedelta(days=days)
    window = AnalyticsEvent.created_at >= since
    counts = dict(db.execute(select(AnalyticsEvent.name, func.count()).where(window).group_by(AnalyticsEvent.name)).all())
    visitors = {name: db.scalar(select(func.count(distinct(AnalyticsEvent.anonymous_id)))
                                .where(window, AnalyticsEvent.name == name, AnalyticsEvent.anonymous_id.is_not(None))) or 0
                for name in FUNNEL}
    funnel = []
    for index, name in enumerate(FUNNEL):
        previous = visitors[FUNNEL[index - 1]] if index else None
        funnel.append({"step": name, "visitors": visitors[name], "events": counts.get(name, 0),
                       "rate_from_previous": round(visitors[name] / previous, 4) if previous else None})
    revenue_cents = db.scalar(select(func.coalesce(func.sum(AnalyticsEvent.value_cents), 0)).where(window, AnalyticsEvent.name == "purchase")) or 0

    def top_products(name: str) -> list[dict]:
        rows = db.execute(select(AnalyticsEvent.product_id, func.count().label("n"))
                          .where(window, AnalyticsEvent.name == name, AnalyticsEvent.product_id.is_not(None))
                          .group_by(AnalyticsEvent.product_id).order_by(func.count().desc()).limit(10)).all()
        return [{"product_id": product_id, "count": n} for product_id, n in rows]

    searches: dict[str, int] = {}
    for (props,) in db.execute(select(AnalyticsEvent.props).where(window, AnalyticsEvent.name == "search").limit(5000)).all():
        term = str((props or {}).get("query", "")).strip().lower()
        if term: searches[term] = searches.get(term, 0) + 1
    return {
        "days": days, "counts": counts, "funnel": funnel,
        "orders": counts.get("purchase", 0), "revenue": to_amount(revenue_cents),
        "top_viewed": top_products("product_view"), "top_added": top_products("add_to_cart"),
        "top_searches": [{"query": q, "count": n} for q, n in sorted(searches.items(), key=lambda item: -item[1])[:10]],
    }
