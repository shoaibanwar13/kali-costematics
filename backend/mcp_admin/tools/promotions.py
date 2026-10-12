"""Discount codes, gift cards, VIP memberships, returns and review moderation."""
from typing import Literal

from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.exceptions import ToolError

from app.schemas import AdminDiscountIn, AdminGiftCardIn, AdminReturnUpdate, AdminReviewUpdate

from ..client import AdminAPI
from ..common import DESTRUCTIVE, EXTERNAL, READ, WRITE, confirmation, done, items, pick

ReturnStatus = Literal["requested", "approved", "rejected", "received", "refunded", "cancelled"]
ReviewStatus = Literal["pending", "approved", "rejected"]


def register(mcp: FastMCP, api: AdminAPI) -> None:

    async def find_discount(discount_id: int) -> dict:
        row = next((r for r in await api.get("/admin/discounts") if r["id"] == discount_id), None)
        if not row: raise ToolError(f"No discount with id {discount_id}")
        return row

    # --- Discount codes ---------------------------------------------------------------------------

    @mcp.tool(annotations=READ)
    async def list_discounts(active_only: bool = False) -> dict:
        """Discount codes with their rules and how many times each has been used."""
        rows = await api.get("/admin/discounts")
        return items([r for r in rows if r["active"] or not active_only])

    @mcp.tool(annotations=WRITE)
    async def create_discount(discount: AdminDiscountIn) -> dict:
        """Create a discount code. kind=percent (value 1-100), amount (value = dollars off) or free_shipping.
        Optional: min_subtotal, category (Face/Lips/Eyes/Skin), starts_at/ends_at, usage_limit, per_customer_limit."""
        return done("create_discount", await api.post("/admin/discounts", discount.model_dump(mode="json")))

    @mcp.tool(annotations=WRITE)
    async def update_discount(discount_id: int, changes: dict) -> dict:
        """Change only the given fields of a discount code (e.g. {"active": false} to switch it off, or a new ends_at)."""
        if not changes: raise ToolError("No changes given")
        current = await find_discount(discount_id)
        fields = AdminDiscountIn.model_fields
        if unknown := sorted(set(changes) - set(fields)): raise ToolError(f"Unknown discount fields: {', '.join(unknown)}")
        body = AdminDiscountIn.model_validate({**{k: v for k, v in current.items() if k in fields}, **changes})
        return done("update_discount", await api.put(f"/admin/discounts/{discount_id}", body.model_dump(mode="json")))

    @mcp.tool(annotations=DESTRUCTIVE)
    async def delete_discount(discount_id: int, confirm: bool = False) -> dict:
        """Delete a discount code; one that has already been redeemed is deactivated instead. Requires confirm=true."""
        row = await find_discount(discount_id)
        if not confirm: return confirmation("delete_discount", pick(row, "id", "code", "kind", "value", "used_count", "active"))
        await api.delete(f"/admin/discounts/{discount_id}")
        return done("delete_discount", {"discount_id": discount_id, "code": row["code"]})

    # --- Gift cards -------------------------------------------------------------------------------

    @mcp.tool(annotations=READ)
    async def list_gift_cards(active_only: bool = False) -> dict:
        """Gift cards with initial value and remaining balance: `format` "admin" (issued here), or bought in the store as
        "digital" (emailed) / "physical" (printed and shipped), with `order_number`, recipient and message. A bought card
        stays inactive until its order is paid."""
        rows = await api.get("/admin/gift-cards")
        return items([r for r in rows if r["active"] or not active_only])

    @mcp.tool(annotations=EXTERNAL)
    async def issue_gift_card(card: AdminGiftCardIn, confirm: bool = False) -> dict:
        """Issue a gift card worth `amount` dollars (max 5000). With send_email=true and a recipient_email the code is
        emailed to them. Gift cards are spendable money, so this requires confirm=true."""
        if not confirm:
            return confirmation("issue_gift_card", card.model_dump(mode="json"),
                                f"Creates ${card.amount:.2f} of store credit" + (f" and emails it to {card.recipient_email}." if card.send_email and card.recipient_email else "."))
        return done("issue_gift_card", await api.post("/admin/gift-cards", card.model_dump(mode="json")))

    @mcp.tool(annotations=DESTRUCTIVE)
    async def set_gift_card_active(card_id: int, active: bool, confirm: bool = False) -> dict:
        """Freeze (active=false) or reactivate a gift card. Requires confirm=true."""
        card = next((r for r in await api.get("/admin/gift-cards") if r["id"] == card_id), None)
        if not card: raise ToolError(f"No gift card with id {card_id}")
        if not confirm: return confirmation("set_gift_card_active", {**pick(card, "id", "code", "balance", "recipient_email", "active"), "new_active": active})
        return done("set_gift_card_active", await api.patch(f"/admin/gift-cards/{card_id}", None, active=active))

    @mcp.tool(annotations=READ)
    async def order_gift_cards(order_number: str) -> dict:
        """The gift cards an order bought, with full codes (printed cards need theirs on the card that ships)."""
        return items(await api.get(f"/admin/orders/{order_number}/gift-cards"))

    # --- VIP membership -----------------------------------------------------------------------------

    @mcp.tool(annotations=READ)
    async def list_memberships(active_only: bool = True) -> dict:
        """VIP members (paid membership): customer, start and end, bought or given, status. Price and perks are the
        `membership` setting (list_settings / update_setting)."""
        return items(await api.get("/admin/memberships", active_only=active_only))

    @mcp.tool(annotations=WRITE)
    async def grant_membership(email: str, days: int = 365, note: str | None = None, confirm: bool = False) -> dict:
        """Give a customer (by account email) VIP for `days`, extending any current membership from its end date.
        Member prices are money off, so this requires confirm=true."""
        if not confirm:
            return confirmation("grant_membership", {"email": email, "days": days, "note": note}, "Gives member prices, free shipping and bonus points for that period.")
        return done("grant_membership", await api.post("/admin/memberships", {"email": email, "days": days, "note": note}))

    @mcp.tool(annotations=DESTRUCTIVE)
    async def end_membership(membership_id: int, confirm: bool = False) -> dict:
        """End a VIP membership now (see list_memberships for ids). Requires confirm=true."""
        row = next((r for r in await api.get("/admin/memberships", active_only=False) if r["id"] == membership_id), None)
        if not row: raise ToolError(f"No membership with id {membership_id}")
        if not confirm: return confirmation("end_membership", pick(row, "id", "email", "name", "ends_at", "source"), "Member perks stop on their next bag.")
        return done("end_membership", await api.post(f"/admin/memberships/{membership_id}/cancel", None))

    # --- Returns ----------------------------------------------------------------------------------

    @mcp.tool(annotations=READ)
    async def list_returns(status: ReturnStatus | None = None) -> dict:
        """Return requests, optionally filtered by status."""
        return items(await api.get("/admin/returns", status=status))

    @mcp.tool(annotations=EXTERNAL)
    async def update_return(number: str, update: AdminReturnUpdate, confirm: bool = False) -> dict:
        """Move a return along: requested -> approved/rejected/cancelled, approved -> received/refunded/cancelled,
        received -> refunded. restock=true puts items back into stock (received/refunded only); refund_amount defaults
        to the items' value. The customer is notified, so this requires confirm=true."""
        current = next((r for r in await api.get("/admin/returns") if r["number"] == number), None)
        if not current: raise ToolError(f"No return {number}")
        if not confirm:
            return confirmation("update_return", {**pick(current, "number", "order_number", "email", "status", "refund"),
                                                  "update": update.model_dump(mode="json", exclude_none=True)},
                                f"{current['email']} will be notified." + (" Record the refund in Stripe too." if update.status == "refunded" else ""))
        return done("update_return", await api.patch(f"/admin/returns/{number}", update.model_dump(mode="json", exclude_none=True)))

    # --- Reviews ----------------------------------------------------------------------------------

    @mcp.tool(annotations=READ)
    async def list_reviews(status: ReviewStatus | None = "pending") -> dict:
        """Customer reviews for moderation, pending ones by default."""
        rows = await api.get("/admin/reviews", status=status)
        return items([pick(r, "id", "product_id", "product_name", "author_name", "rating", "title", "body", "status",
                           "verified_purchase", "reply", "created_at") for r in rows])

    @mcp.tool(annotations=WRITE)
    async def moderate_review(review_id: int, update: AdminReviewUpdate) -> dict:
        """Approve or reject a review, optionally posting a public brand reply."""
        return done("moderate_review", await api.patch(f"/admin/reviews/{review_id}", update.model_dump(mode="json", exclude_none=True)))

    @mcp.tool(annotations=DESTRUCTIVE)
    async def delete_review(review_id: int, confirm: bool = False) -> dict:
        """Permanently delete a review (rejecting hides it reversibly). Requires confirm=true."""
        if not confirm:
            review = next((r for r in await api.get("/admin/reviews", status=None) if r["id"] == review_id), None)
            if not review: raise ToolError(f"No review with id {review_id}")
            return confirmation("delete_review", pick(review, "id", "product_name", "author_name", "rating", "title"),
                                "Deletion is permanent; rejecting only hides it.")
        await api.delete(f"/admin/reviews/{review_id}")
        return done("delete_review", {"review_id": review_id})
