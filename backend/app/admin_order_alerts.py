"""Private, permission-scoped alerts for newly committed online orders."""
import logging

from sqlalchemy import or_, select

from .config import get_settings
from .database import SessionLocal
from .models import DeviceToken, Order, StaffMember, User, UserNotification
from .notifications import record
from .rbac import has_permission
from .retention import deliver

log = logging.getLogger("kali.admin_order_alerts")


def notify_admin_new_order(order_id: int) -> None:
    """Runs after checkout commits. Alert owners and active staff who can read online orders.

    An inbox record survives missing push permission or a temporary Expo outage. Re-running this
    task does not send a second alert for the same order and recipient.
    """
    with SessionLocal() as db:
        try:
            order = db.get(Order, order_id)
            if order is None:
                return
            # Existing installed APKs only know the default Android channel and can open a web URL.
            # A future native build maps this trusted URL to its in-app admin order screen.
            route = f"{get_settings().public_url.rstrip('/')}/admin/orders/{order.number}"
            users = db.scalars(select(User).where(
                User.is_active.is_(True),
                or_(User.is_admin.is_(True), User.id.in_(select(StaffMember.user_id))),
            )).all()
            recipients = []
            for user in users:
                if not has_permission(db, user, "orders.read"):
                    continue
                already = db.scalar(select(UserNotification.id).where(
                    UserNotification.user_id == user.id, UserNotification.kind == "admin_order",
                    UserNotification.route.like(f"%/admin/orders/{order.number}"),
                ))
                if already:
                    continue
                record(db, user.id, "admin_order", "New online order",
                       f"Order {order.number} is ready to review.", route)
                recipients.append(user.id)
            db.commit()
            if not recipients:
                return
            devices = db.scalars(select(DeviceToken).where(
                DeviceToken.user_id.in_(recipients), DeviceToken.active.is_(True),
            )).all()
            deliver(db, list(devices), "New online order", f"Order {order.number} is ready to review.",
                    {"kind": "admin_order", "route": route, "order_number": order.number})
        except Exception:
            log.exception("admin order alert failed for order %s", order_id)
            db.rollback()
