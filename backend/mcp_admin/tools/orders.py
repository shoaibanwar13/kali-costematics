"""Area 2: orders, fulfilment and shipping labels, plus the sales report built from orders."""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Literal

from mcp.server.fastmcp import FastMCP

from app.schemas import Address

from ..client import AdminAPI
from ..common import EXTERNAL, READ, confirmation, done, items, parse_day, pick, when

OrderStatus = Literal["confirmed", "processing", "shipped", "delivered", "cancelled", "refunded"]
NOT_REVENUE = {"cancelled", "refunded"}


def order_row(order: dict) -> dict:
    return {**pick(order, "number", "email", "status", "payment_method", "payment_status", "total", "created_at", "tracking_code"),
            "items": sum(item["quantity"] for item in order["items"])}


def register(mcp: FastMCP, api: AdminAPI) -> None:

    async def orders_between(since: str | None, until: str | None) -> list[dict]:
        start, end = parse_day(since, "since"), parse_day(until, "until")
        rows = await api.get("/admin/orders")
        return [o for o in rows if (not start or when(o) >= start) and (not end or when(o) < end)]

    @mcp.tool(annotations=READ)
    async def list_orders(status: OrderStatus | None = None, email: str | None = None, since: str | None = None,
                          until: str | None = None, limit: int = 25) -> dict:
        """Newest orders first, as compact rows. `since`/`until` take YYYY-MM-DD (until is exclusive);
        `email` matches part of the customer's address."""
        rows = [o for o in await orders_between(since, until)
                if (not status or o["status"] == status) and (not email or email.lower() in o["email"].lower())]
        return items([order_row(o) for o in rows[:max(1, min(limit, 500))]], total_matching=len(rows))

    @mcp.tool(annotations=READ)
    async def get_order(number: str) -> dict:
        """Full order: line items, address, payment, totals and tracking."""
        return await api.get(f"/admin/orders/{number}")

    @mcp.tool(annotations=EXTERNAL)
    async def update_order_status(number: str, status: OrderStatus, confirm: bool = False) -> dict:
        """Move an order to a new status. The customer is emailed about the change, so this requires confirm=true.
        Marking an order refunded does not move money; refund the payment in Stripe as well."""
        order = await api.get(f"/admin/orders/{number}")
        if order["status"] == status: return done("update_order_status", {"number": number, "status": status, "note": "already in this status"})
        if not confirm:
            return confirmation("update_order_status", {**order_row(order), "new_status": status},
                                f"{order['email']} will be emailed that the order is now {status}.")
        return done("update_order_status", order_row(await api.patch(f"/admin/orders/{number}", {"status": status})))

    @mcp.tool(annotations=EXTERNAL)
    async def get_shipping_rates(number: str, weight_oz: float, to_address: Address | None = None) -> dict:
        """Get carrier rates (EasyPost) for an order's parcel. Uses the order's shipping address unless another is given."""
        order = await api.get(f"/admin/orders/{number}")
        address = to_address.model_dump() if to_address else order["shipping_address"]
        quote = await api.post(f"/admin/orders/{number}/shipping/rates", {"to_address": address, "weight_oz": weight_oz})
        rates = sorted(({**pick(r, "id", "carrier", "service", "rate", "currency", "delivery_days")} for r in quote.get("rates", [])),
                       key=lambda r: float(r.get("rate") or 0))
        return {"shipment_id": quote["shipment_id"], "rates": rates}

    @mcp.tool(annotations=EXTERNAL)
    async def buy_shipping_label(number: str, rate_id: str, confirm: bool = False) -> dict:
        """Buy the label for a rate from get_shipping_rates. This charges the carrier account, marks the order
        shipped and emails tracking to the customer, so it requires confirm=true."""
        order = await api.get(f"/admin/orders/{number}")
        if not confirm:
            return confirmation("buy_shipping_label", {**order_row(order), "rate_id": rate_id},
                                "Buying a label charges the carrier account and emails the customer.")
        bought = await api.post(f"/admin/orders/{number}/shipping/buy", {"rate_id": rate_id})
        return done("buy_shipping_label", pick(bought, "number", "status", "tracking_code", "tracking_url", "label_url"))

    @mcp.tool(annotations=READ)
    async def sales_report(since: str | None = None, until: str | None = None, days: int = 30) -> dict:
        """Revenue, order count, average order value, revenue per day, status mix and top products by revenue.
        Uses `since`/`until` (YYYY-MM-DD) when given, otherwise the last `days` days. Cancelled and refunded
        orders are excluded from revenue."""
        if not since: since = (datetime.now(timezone.utc) - timedelta(days=days)).date().isoformat()
        rows = await orders_between(since, until)
        counted = [o for o in rows if o["status"] not in NOT_REVENUE]
        if not rows: return {"since": since, "until": until, "orders": 0, "revenue": 0}
        by_day: dict[str, float] = defaultdict(float); status_mix: dict[str, int] = defaultdict(int)
        products: dict[str, dict] = {}
        for order in rows: status_mix[order["status"]] += 1
        for order in counted:
            by_day[order["created_at"][:10]] += order["total"]
            for item in order["items"]:
                entry = products.setdefault(item["product_name"], {"product": item["product_name"], "units": 0, "revenue": 0.0})
                entry["units"] += item["quantity"]; entry["revenue"] += item["quantity"] * item["unit_price"]
        revenue = round(sum(o["total"] for o in counted), 2)
        top = sorted(products.values(), key=lambda p: -p["revenue"])[:10]
        return {"since": since, "until": until, "orders": len(counted), "revenue": revenue,
                "average_order_value": round(revenue / len(counted), 2) if counted else 0,
                "status_mix": dict(status_mix), "revenue_by_day": {day: round(v, 2) for day, v in sorted(by_day.items())},
                "top_products": [{**p, "revenue": round(p["revenue"], 2)} for p in top]}
