"""Areas 5-7 and 8's audit trail: settings, analytics, customers, the contact inbox and subscribers."""
import csv
import io
from typing import Any, Literal

from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.exceptions import ToolError

from ..client import AdminAPI
from ..common import DESTRUCTIVE, READ, WRITE, confirmation, done, items, pick

MessageStatus = Literal["new", "open", "resolved", "spam"]


def register(mcp: FastMCP, api: AdminAPI) -> None:

    # --- Area 5: settings -------------------------------------------------------------------------

    @mcp.tool(annotations=READ)
    async def list_settings(group: str | None = None) -> dict:
        """Store settings (theme, commerce rules like shipping threshold and tax rate, nav, flags, strings...),
        optionally for one group."""
        rows = await api.get("/admin/settings")
        return items([pick(r, "key", "group", "value", "updated_at") for r in rows if not group or r["group"] == group])

    @mcp.tool(annotations=DESTRUCTIVE)
    async def update_setting(key: str, value: Any, merge: bool = True, group: str | None = None, confirm: bool = False) -> dict:
        """Change a store setting. When both the current and new values are objects and merge=true, only the given
        keys change (e.g. {"free_shipping_threshold": 75} on "commerce"). Settings affect the whole live site, so
        this shows old vs new first and needs confirm=true."""
        current = next((r for r in await api.get("/admin/settings") if r["key"] == key), None)
        old = current["value"] if current else None
        new = {**old, **value} if merge and isinstance(old, dict) and isinstance(value, dict) else value
        if old == new: return done("update_setting", {"key": key, "note": "value unchanged"})
        target_group = group or (current["group"] if current else "general")
        if not confirm:
            changed = {k: {"old": old.get(k), "new": new.get(k)} for k in new if old.get(k) != new.get(k)} \
                if isinstance(old, dict) and isinstance(new, dict) else {"old": old, "new": new}
            return confirmation("update_setting", {"key": key, "group": target_group, "exists": current is not None, "changes": changed})
        row = await api.put(f"/admin/settings/{key}", {"value": new, "group": target_group})
        return done("update_setting", pick(row, "key", "group", "value"))

    # --- Area 6: analytics ------------------------------------------------------------------------

    @mcp.tool(annotations=READ)
    async def analytics_summary(days: int = 30) -> dict:
        """Visitor funnel (view -> add to cart -> checkout -> purchase) with conversion rates, event counts, tracked
        revenue, most viewed/added products and top search terms for the last `days` days (1-365)."""
        data = await api.get("/admin/analytics/summary", days=max(1, min(days, 365)))
        names = {p["id"]: p["name"] for p in await api.get("/admin/product-summaries")}
        for key in ("top_viewed", "top_added"):
            data[key] = [{**row, "product": names.get(row["product_id"])} for row in data.get(key, [])]
        return data

    # --- Area 7: customers, inbox, subscribers ----------------------------------------------------

    @mcp.tool(annotations=READ)
    async def list_customers(query: str | None = None, limit: int = 50, offset: int = 0) -> dict:
        """Customer accounts, newest first, with order count and lifetime spend. `query` matches name or email."""
        return items(await api.get("/admin/customers", q=query, limit=limit, offset=offset), offset=offset)

    @mcp.tool(annotations=READ)
    async def get_customer(customer_id: int) -> dict:
        """One customer with their full order history (orders placed as a guest with the same email included)."""
        customer = await api.get(f"/admin/customers/{customer_id}")
        customer["orders"] = [{**pick(o, "number", "status", "total", "created_at"), "items": len(o["items"])} for o in customer["orders"]]
        return customer

    @mcp.tool(annotations=DESTRUCTIVE)
    async def set_customer_active(customer_id: int, active: bool, confirm: bool = False) -> dict:
        """Block (active=false) or unblock a customer account. A blocked customer cannot sign in; their orders are kept.
        Requires confirm=true."""
        customer = await api.get(f"/admin/customers/{customer_id}")
        if customer["is_active"] == active: return done("set_customer_active", {"customer_id": customer_id, "note": "already in this state"})
        if not confirm:
            return confirmation("set_customer_active", {**pick(customer, "id", "name", "email", "order_count", "total_spent"), "active": active})
        return done("set_customer_active", pick(await api.patch(f"/admin/customers/{customer_id}", {"is_active": active}), "id", "email", "is_active"))

    @mcp.tool(annotations=READ)
    async def list_contact_messages(status: MessageStatus | None = None, limit: int = 50, offset: int = 0) -> dict:
        """Contact-form messages, newest first. New messages have status "new"."""
        return items(await api.get("/admin/messages", status=status, limit=limit, offset=offset), offset=offset)

    @mcp.tool(annotations=WRITE)
    async def set_message_status(message_id: int, status: MessageStatus) -> dict:
        """Triage a contact message: open, resolved, spam, or back to new. Replying is done by email outside the store."""
        return done("set_message_status", pick(await api.patch(f"/admin/messages/{message_id}", {"status": status}), "id", "email", "subject", "status"))

    @mcp.tool(annotations=READ)
    async def list_subscribers(active: bool | None = True, limit: int = 500, offset: int = 0) -> dict:
        """Newsletter subscribers, newest first. active=null includes unsubscribed addresses."""
        return items(await api.get("/admin/subscribers", active=active, limit=limit, offset=offset))

    @mcp.tool(annotations=READ)
    async def export_subscribers(active: bool = True) -> dict:
        """All newsletter subscribers as CSV text (email, active, subscribed_at), ready to import into an email tool."""
        rows, offset = [], 0
        while True:
            page = await api.get("/admin/subscribers", active=active, limit=5000, offset=offset)
            rows += page; offset += len(page)
            if len(page) < 5000: break
        buffer = io.StringIO(); writer = csv.writer(buffer, lineterminator="\n")
        writer.writerow(["email", "active", "subscribed_at"])
        for row in rows: writer.writerow([row["email"], row["active"], row["created_at"]])
        return {"count": len(rows), "csv": buffer.getvalue()}

    # --- Area 8: audit trail ----------------------------------------------------------------------

    @mcp.tool(annotations=READ)
    async def recent_admin_actions(limit: int = 30) -> dict:
        """The most recent changes made through this AI admin server (newest first), including failed attempts."""
        if not api.audit.path: raise ToolError("Audit logging is disabled (KALI_MCP_AUDIT_LOG is empty)")
        return items(api.audit.tail(max(1, min(limit, 500))), log_file=str(api.audit.path))
