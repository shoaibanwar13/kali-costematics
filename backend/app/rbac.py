"""Default-deny staff permissions for the existing admin API.

The old `users.is_admin` flag means store owner and retains its historical full access.
Staff members never receive that flag; every admin request loads their current role so
revocation or role edits take effect immediately, including for existing login tokens.
"""
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Branch, StaffBranch, StaffMember, StaffRole, User


PERMISSIONS: dict[str, str] = {
    "dashboard.read": "View the dashboard",
    "orders.read": "View online orders",
    "orders.manage": "Change order status",
    "orders.fulfill": "Buy shipping labels",
    "orders.export": "Export orders",
    "catalog.read": "View the product catalog",
    "catalog.manage": "Edit products, variants, and images",
    "branches.read": "View assigned branches",
    "inventory.read": "View assigned-branch stock and history",
    "inventory.adjust": "Adjust assigned-branch stock",
    "inventory.transfer": "Transfer stock between assigned branches",
    "pos.read": "View counter receipts for assigned branches",
    "pos.sell": "Create counter sales at assigned branches",
    "pos.refund": "Record counter refunds and restocking at assigned branches",
    "pos.discount": "Apply a fixed counter discount at assigned branches",
    "pos.report": "View branch counter sales and shift reports",
    "customers.read": "View customers",
    "customers.manage": "Activate or deactivate customers",
    "loyalty.read": "View loyalty balances",
    "loyalty.manage": "Adjust loyalty points",
    "returns.read": "View returns",
    "returns.manage": "Process returns",
    "returns.refund": "Issue return refunds",
    "reviews.read": "View reviews",
    "reviews.manage": "Moderate reviews",
    "support.read": "View messages and conversations",
    "support.manage": "Reply to and manage messages",
    "content.read": "View storefront content",
    "content.manage": "Edit storefront content",
    "media.read": "View uploaded media",
    "media.manage": "Upload or remove media",
    "promotions.read": "View discounts and gift cards",
    "promotions.manage": "Manage discounts and gift cards",
    "memberships.read": "View VIP memberships",
    "memberships.manage": "Manage VIP memberships",
    "notifications.read": "View notifications",
    "notifications.manage": "Send notifications",
    "analytics.read": "View analytics and skin checks",
    "authenticity.read": "View authenticity codes",
    "authenticity.manage": "Generate or void authenticity codes",
    "authenticity.export": "Export authenticity labels and codes",
    "settings.read": "View store settings",
    "settings.manage": "Change store settings",
    "jobs.manage": "Run background jobs",
    "audit.read": "View the admin audit trail",
}

BUILTIN_ROLES: dict[str, tuple[str, ...]] = {
    "manager": tuple(key for key in PERMISSIONS if key not in {"settings.manage", "jobs.manage", "audit.read",
                                                             "returns.refund", "promotions.manage", "authenticity.export",
                                                             "orders.export", "pos.read", "pos.sell"}),
    "inventory": ("catalog.read", "branches.read", "inventory.read", "inventory.adjust", "inventory.transfer"),
    "cashier": ("branches.read", "pos.read", "pos.sell"),
    "fulfillment": ("orders.read", "orders.manage", "orders.fulfill", "branches.read", "inventory.read", "returns.read", "returns.manage"),
    "customer_care": ("orders.read", "customers.read", "loyalty.read", "returns.read", "returns.manage", "reviews.read", "reviews.manage", "support.read", "support.manage"),
    "merchandising": ("catalog.read", "catalog.manage", "branches.read", "inventory.read", "inventory.adjust", "content.read", "content.manage", "media.read", "media.manage", "promotions.read", "promotions.manage", "analytics.read"),
}


def seed_roles(db: Session) -> None:
    """Only insert missing templates: owner edits and custom roles remain authoritative."""
    known = set(db.scalars(select(StaffRole.code)))
    for code, permissions in BUILTIN_ROLES.items():
        if code not in known:
            db.add(StaffRole(code=code, name=code.replace("_", " ").title(),
                             permissions=list(permissions), is_builtin=True, active=True))
    db.commit()


def required_permissions(route_path: str, method: str) -> tuple[str, ...] | None:
    """Map route templates, not user-supplied URLs. Unknown admin routes are closed to staff."""
    if "/admin/" not in route_path:
        return None
    tail = route_path.split("/admin/", 1)[1]
    parts = tail.split("/")
    section = parts[0]
    write = method not in ("GET", "HEAD")
    if section == "access" and method == "GET":
        return ()
    if section == "staff":
        return None  # Staff and role management is owner-only, enforced separately.
    if section == "dashboard":
        return ("dashboard.read",) if not write else None
    if section == "orders":
        if method == "GET":
            if tail == "orders/export.csv": return ("orders.export",)
            if tail.endswith("/gift-cards"): return ("orders.read", "promotions.manage")
            return ("orders.read",)
        if method == "POST" and "/shipping/" in tail: return ("orders.fulfill",)
        return ("orders.manage",) if method == "PATCH" else None
    if section in {"products", "product-summaries", "variants", "product-images"}:
        if section == "variants" and tail.endswith("/stock"):
            return ("inventory.adjust",) if method == "PATCH" else None
        if method == "GET": return ("catalog.read",)
        if method == "PUT" and section in {"products", "variants"} and "/images" not in tail:
            return None  # Legacy full replacements can retire shades across every branch.
        if method == "DELETE" and section in {"products", "variants"}:
            return None  # Hard catalog deletion is reserved for owners.
        if section in {"products", "variants"} and method == "POST" and "/images" not in tail:
            return ("catalog.manage", "inventory.adjust")
        return ("catalog.manage",)
    if section == "branches":
        return ("branches.read",) if method == "GET" else None  # Owner creates/changes locations.
    if section == "inventory":
        if method == "GET": return ("inventory.read",)
        if tail == "inventory/adjust" and method == "POST": return ("inventory.adjust",)
        if tail == "inventory/transfers" and method == "POST": return ("inventory.transfer",)
        return None
    if section == "pos":
        if tail.startswith("pos/operations/returns"):
            return ("pos.refund",) if method == "POST" else ("pos.read",)
        if tail.startswith("pos/operations/report"):
            return ("pos.report",) if method == "GET" else None
        if tail.startswith("pos/operations/shifts"):
            return ("pos.sell",) if method in {"GET", "POST"} else None
        if method == "GET": return ("pos.read",) if tail.startswith("pos/sales") else ("pos.sell",)
        if method == "POST" and tail.startswith("pos/scanner/"): return ("pos.sell",)
        return ("pos.sell",) if tail in {"pos/sales", "pos/quote"} and method == "POST" else None
    if section == "customers":
        if tail.endswith("/loyalty"): return ("loyalty.read",) if method == "GET" else None
        if tail.endswith("/points"): return ("loyalty.manage",) if method == "POST" else None
        return ("customers.manage",) if write else ("customers.read",)
    if section == "returns":
        return ("returns.manage",) if write else ("returns.read",)
    if section == "reviews":
        return ("reviews.manage",) if write else ("reviews.read",)
    if section in {"messages", "whatsapp"}:
        return ("support.manage",) if write else ("support.read",)
    if section == "subscribers":
        return ("promotions.read",) if method == "GET" else None
    if section in {"banners", "offers", "announcements", "categories", "brands", "journal", "stores", "faq", "pages"}:
        return ("content.manage",) if write else ("content.read",)
    if section == "media":
        return ("media.manage",) if write else ("media.read",)
    if section in {"settings", "marketing"}:
        return ("settings.manage",) if write else ("settings.read",)
    if section == "gift-cards":
        return ("promotions.manage",)
    if section == "discounts":
        return ("promotions.manage",) if write else ("promotions.read",)
    if section == "memberships":
        return ("memberships.manage",) if write else ("memberships.read",)
    if section == "notifications":
        return ("notifications.manage",) if write else ("notifications.read",)
    if section in {"analytics", "skin-checks", "ai-tryon"}:
        return ("analytics.read",) if method == "GET" else None
    if section == "authenticity":
        if method == "GET" and (tail.endswith(".csv") or tail.endswith("/labels")):
            return ("authenticity.export",)
        return ("authenticity.manage",) if write else ("authenticity.read",)
    if section == "jobs":
        return ("jobs.manage",) if method == "POST" else None
    if section == "audit":
        return ("audit.read",) if method == "GET" else None
    return None


def active_membership(db: Session, user: User) -> StaffMember | None:
    member = db.get(StaffMember, user.id)
    return member if member and member.active and member.role.active else None


def has_permission(db: Session, user: User, permission: str) -> bool:
    if user.is_admin:
        return True
    member = active_membership(db, user)
    return bool(member and permission in (member.role.permissions or []))


def require_permission(db: Session, user: User, permission: str) -> None:
    if not has_permission(db, user, permission):
        raise HTTPException(403, f"Permission required: {permission}")


def assigned_branch_ids(db: Session, user: User) -> set[int] | None:
    """None means an unrestricted owner; an empty set means no staff branch access."""
    if user.is_admin:
        return None
    if not active_membership(db, user):
        return set()
    return set(db.scalars(select(StaffBranch.branch_id).where(StaffBranch.user_id == user.id)))


def require_branch(db: Session, user: User, branch_id: int) -> None:
    assigned = assigned_branch_ids(db, user)
    if assigned is not None and branch_id not in assigned:
        raise HTTPException(403, "Branch is not assigned to this staff account")


def require_online_branch(db: Session, user: User) -> None:
    if user.is_admin:
        return
    online_id = db.scalar(select(Branch.id).where(Branch.is_online_source.is_(True)))
    if online_id is None:
        raise HTTPException(503, "Online stock location is unavailable")
    require_branch(db, user, online_id)
