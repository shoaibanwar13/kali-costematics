"""Area 1: products, variants, stock and product images."""
from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from pydantic import BaseModel, Field

from app.admin import AdminProductPatch, AdminVariantPatch
from app.schemas import AdminProductIn, AdminVariantIn

from ..client import AdminAPI
from ..common import DESTRUCTIVE, READ, WRITE, confirmation, done, items, pick

# Any category name from Content > Categories (Face, Lips, Eyes, Skin, or ones the admin added).
Category = str


class StockChange(BaseModel):
    variant_id: int
    stock: int | None = Field(default=None, ge=0, description="Absolute count, e.g. after a stocktake")
    delta: int | None = Field(default=None, description="Relative change, e.g. +24 for a delivery or -2 for a write-off")


def summary(row: dict) -> dict:
    return {**pick(row, "id", "slug", "name", "category", "price", "old_price", "badge", "active", "is_new", "is_bestseller", "stock"),
            "brand": (row.get("brand") or {}).get("name"), "wear_type": row.get("wear_type"),
            "variants": [pick(v, "id", "sku", "name", "shade_hex", "stock", "active") for v in row.get("all_variants", [])]}


def register(mcp: FastMCP, api: AdminAPI) -> None:

    async def find_variant(variant_id: int) -> tuple[dict, dict]:
        for product in await api.get("/admin/product-summaries"):
            for variant in product["all_variants"]:
                if variant["id"] == variant_id: return product, variant
        raise ToolError(f"Variant {variant_id} not found")

    async def resolve_product(product_id: int | None, slug: str | None) -> int:
        if product_id: return product_id
        if not slug: raise ToolError("Give product_id or slug")
        match = next((row for row in await api.get("/admin/product-summaries", q=slug) if row["slug"] == slug), None)
        if not match: raise ToolError(f"No product with slug '{slug}'")
        return match["id"]

    @mcp.tool(annotations=READ)
    async def list_products(query: str | None = None, category: Category | None = None, active: bool | None = None,
                            brand: str | None = None) -> dict:
        """List products with brand, price, total stock, status and every variant's stock. `query` matches name or slug;
        `category` is a category name (see list_content("categories")); `brand` is a brand slug (see
        list_content("brands")) or "none"; `active=false` shows hidden products only."""
        rows = await api.get("/admin/product-summaries", q=query, category=category, active=active, brand=brand)
        return items([summary(row) for row in rows])

    @mcp.tool(annotations=READ)
    async def get_product(product_id: int | None = None, slug: str | None = None) -> dict:
        """Full product record by id or slug: copy, ingredients, images, live `variants` and `all_variants` (retired ones too)."""
        return await api.get(f"/admin/products/{await resolve_product(product_id, slug)}")

    @mcp.tool(annotations=WRITE)
    async def create_product(product: AdminProductIn) -> dict:
        """Create a product. Prices are in dollars. For shade products pass `variants` (one per shade, each with
        name, shade_hex and stock); for a shadeless product omit `variants` and set `stock`. Set active=false to
        create it hidden until it is ready. `brand` is a brand id, slug or name from list_content("brands"); without
        it the product is Kali's own label. Create a new brand first with create_content("brands", ...).
        Bags and jewellery: set `wear_type` (bag, necklace, earrings, ring, bracelet, anklet, headpiece or
        jewellery_set), which switches on the AI try-on, and `specs` for the details table ([{label: "Material",
        value: "Gold-plated brass"}]). Their variants are colours (with shade_hex) or sizes (no shade_hex, named by
        the size: "2.4", "2.6"). Leave wear_type out for makeup and skincare. Skincare: `routine_step` (cleanse,
        exfoliate, prep, treat, eye, moisturise, protect or mask) places it in the Skin Check routine; left out, the
        store reads it from the name for products in the Skin category. `pao_months` is the period after opening
        (the open-jar symbol). Minis and sets: `mini_of` (the full size's id or slug) makes this a mini,
        `contains` (ids or slugs) makes it a discovery set, and `credit` (dollars) is what buying it earns toward
        the full size."""
        created = await api.post("/admin/products", product.model_dump(mode="json", exclude_none=True))
        return done("create_product", summary({**created, "active": product.active, "all_variants": created.get("variants", [])}))

    @mcp.tool(annotations=WRITE)
    async def update_product(product_id: int, changes: AdminProductPatch) -> dict:
        """Change only the given product fields (name, copy, price, old_price for a sale, badge, flags, active to
        hide/show, brand to move it to another brand, wear_type and specs for bags and jewellery...). Never touches
        variants or stock; use the variant and stock tools for those. Set old_price to null to end a sale, wear_type
        to null to make it a beauty product again."""
        body = changes.model_dump(mode="json", exclude_unset=True)
        if not body: raise ToolError("No changes given")
        return done("update_product", summary(await api.patch(f"/admin/products/{product_id}", body)))

    @mcp.tool(annotations=DESTRUCTIVE)
    async def delete_product(product_id: int, confirm: bool = False) -> dict:
        """Permanently delete a product. Products that appear in past orders cannot be deleted; hide them
        with update_product(active=false) instead. Requires confirm=true."""
        product = await api.get(f"/admin/products/{product_id}")
        if not confirm:
            return confirmation("delete_product", pick(product, "id", "slug", "name", "stock"),
                                "Deletion is permanent. Hiding the product (active=false) is reversible.")
        await api.delete(f"/admin/products/{product_id}")
        return done("delete_product", {"deleted": product_id, "name": product["name"]})

    @mcp.tool(annotations=WRITE)
    async def create_variant(product_id: int, variant: AdminVariantIn) -> dict:
        """Add a shade/variant to a product. `price` overrides the product price for this variant only. Without a
        shade_hex the variant is a size, told apart by its name."""
        return done("create_variant", await api.post(f"/admin/products/{product_id}/variants",
                                                     variant.model_dump(mode="json", exclude_none=True, exclude={"id"})))

    @mcp.tool(annotations=WRITE)
    async def update_variant(variant_id: int, changes: AdminVariantPatch) -> dict:
        """Change a variant's name, SKU, shade hex, price override, image, sort or active flag. Stock is changed with set_stock."""
        body = changes.model_dump(mode="json", exclude_unset=True)
        if not body: raise ToolError("No changes given")
        return done("update_variant", await api.patch(f"/admin/variants/{variant_id}", body))

    @mcp.tool(annotations=DESTRUCTIVE)
    async def delete_variant(variant_id: int, confirm: bool = False) -> dict:
        """Remove a variant. One that appears in orders is retired (hidden) instead of deleted. Requires confirm=true."""
        product, variant = await find_variant(variant_id)
        if not confirm: return confirmation("delete_variant", {"product": product["name"], **pick(variant, "id", "sku", "name", "stock")})
        await api.delete(f"/admin/variants/{variant_id}")
        return done("delete_variant", {"variant_id": variant_id})

    @mcp.tool(annotations=WRITE)
    async def set_stock(changes: list[StockChange], confirm: bool = False) -> dict:
        """Set (`stock`) or adjust (`delta`) inventory for one or more variants. A single change applies at once;
        two or more return a before/after preview first and need confirm=true."""
        if not changes: raise ToolError("No changes given")
        if any((c.stock is None) == (c.delta is None) for c in changes): raise ToolError("Each change needs exactly one of stock or delta")
        if len(changes) > 1 and not confirm:
            current = {v["id"]: (p["name"], v) for p in await api.get("/admin/product-summaries") for v in p["all_variants"]}
            preview = []
            for change in changes:
                if change.variant_id not in current: raise ToolError(f"Variant {change.variant_id} not found")
                name, variant = current[change.variant_id]
                after = change.stock if change.stock is not None else max(variant["stock"] + change.delta, 0)
                preview.append({"variant_id": change.variant_id, "product": name, "variant": variant["name"], "before": variant["stock"], "after": after})
            return confirmation("set_stock", preview)
        results = [await api.patch(f"/admin/variants/{c.variant_id}/stock", c.model_dump(exclude={"variant_id"}, exclude_none=True)) for c in changes]
        return done("set_stock", [pick(r, "id", "sku", "name", "stock") for r in results])

    @mcp.tool(annotations=READ)
    async def low_stock_report(threshold: int = 5, include_inactive: bool = False) -> dict:
        """Active variants at or below `threshold` units, lowest first, so restocks can be planned."""
        rows = []
        for product in await api.get("/admin/product-summaries"):
            if not product["active"] and not include_inactive: continue
            for variant in product["all_variants"]:
                if variant["active"] and variant["stock"] <= threshold:
                    rows.append({"product_id": product["id"], "product": product["name"], **pick(variant, "id", "sku", "name", "stock")})
        return items(sorted(rows, key=lambda row: row["stock"]), threshold=threshold)

    @mcp.tool(annotations=READ)
    async def list_product_images(product_id: int) -> dict:
        """A product's gallery in display order. The first image is the card image."""
        return items(await api.get(f"/admin/products/{product_id}/images"))

    @mcp.tool(annotations=WRITE)
    async def add_product_image(product_id: int, url: str, alt: str | None = None) -> dict:
        """Attach an image to a product's gallery. Use a URL returned by upload_media, or any https URL."""
        return done("add_product_image", await api.post(f"/admin/products/{product_id}/images", {"url": url, "alt": alt, "sort": 999}))

    @mcp.tool(annotations=DESTRUCTIVE)
    async def delete_product_image(product_id: int, image_id: int, confirm: bool = False) -> dict:
        """Remove an image from a product's gallery (the file stays in the media library). Requires confirm=true."""
        image = next((row for row in await api.get(f"/admin/products/{product_id}/images") if row["id"] == image_id), None)
        if not image: raise ToolError(f"Image {image_id} is not on product {product_id}")
        if not confirm: return confirmation("delete_product_image", image)
        await api.delete(f"/admin/product-images/{image_id}")
        return done("delete_product_image", {"image_id": image_id})

    @mcp.tool(annotations=WRITE)
    async def reorder_product_images(product_id: int, image_ids: list[int]) -> dict:
        """Set gallery order; the first id becomes the product's card image."""
        return done("reorder_product_images", await api.post(f"/admin/products/{product_id}/images/reorder", {"ids": image_ids}))
