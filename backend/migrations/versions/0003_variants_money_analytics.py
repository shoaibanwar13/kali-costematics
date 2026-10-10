"""Product variants, integer-cent money columns and the analytics event log.

Revision ID: 0003
Revises: 0002

* ``product_variants``: one row per shade (or a single default unit), each with its own SKU and
  stock. Existing products are split into variants from their ``shades`` / ``shade_names`` JSON.
  The old product-level ``stock`` is divided evenly across the new shade variants so the total on
  hand is unchanged (any remainder goes to the first shades).
* Money moves from Float dollars to Integer cents on products, orders and order items.
* ``cart_items`` and ``order_items`` gain ``variant_id``; order items also snapshot the ``sku``.
* ``analytics_events``: the first-party event log.

Like 0002, every step checks the live schema, so a database created from the current models
(already containing all of this) passes through untouched. Backfills run in Python rather than
SQL ``ROUND`` so rounding is identical on SQLite and PostgreSQL.
"""
import json
import re
from decimal import ROUND_HALF_UP, Decimal

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def cents(value) -> int | None:
    if value is None: return None
    return int((Decimal(str(value)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def as_list(value) -> list:
    if value is None: return []
    if isinstance(value, str):
        try: value = json.loads(value)
        except ValueError: return []
    return list(value) if isinstance(value, list) else []


def sku_for(slug: str, index: int | None) -> str:
    base = re.sub(r"[^A-Z0-9]+", "-", slug.upper()).strip("-")[:56] or "KALI"
    return f"{base}-{'STD' if index is None else f'{index + 1:02d}'}"


def columns(table: str) -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns(table)}


def tables() -> set[str]:
    return set(sa.inspect(op.get_bind()).get_table_names())


def upgrade():
    bind = op.get_bind()

    if "product_variants" not in tables():
        op.create_table(
            "product_variants",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("product_id", sa.Integer, sa.ForeignKey("products.id"), nullable=False),
            sa.Column("sku", sa.String(64), nullable=False),
            sa.Column("name", sa.String(80), nullable=False),
            sa.Column("shade_hex", sa.String(9), nullable=True),
            sa.Column("stock", sa.Integer, nullable=False, server_default="0"),
            sa.Column("price_cents", sa.Integer, nullable=True),
            sa.Column("image_url", sa.String(500), nullable=True),
            sa.Column("sort", sa.Integer, nullable=False, server_default="0"),
            sa.Column("active", sa.Boolean, nullable=False, server_default=sa.true()),
        )
        op.create_index("ix_product_variants_product_id", "product_variants", ["product_id"])
        op.create_index("ix_product_variants_sku", "product_variants", ["sku"], unique=True)

    if "analytics_events" not in tables():
        op.create_table(
            "analytics_events",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("name", sa.String(60), nullable=False),
            sa.Column("anonymous_id", sa.String(64), nullable=True),
            sa.Column("session_id", sa.String(64), nullable=True),
            sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id"), nullable=True),
            sa.Column("platform", sa.String(20), nullable=False, server_default="web"),
            sa.Column("path", sa.String(300), nullable=True),
            sa.Column("product_id", sa.Integer, nullable=True),
            sa.Column("order_number", sa.String(40), nullable=True),
            sa.Column("value_cents", sa.Integer, nullable=True),
            sa.Column("props", sa.JSON, nullable=False, server_default="{}"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        for column in ("name", "anonymous_id", "user_id", "product_id", "created_at"):
            op.create_index(f"ix_analytics_events_{column}", "analytics_events", [column])

    # --- products: cents + variants ---------------------------------------------------------------
    if "price_cents" not in columns("products"):
        op.add_column("products", sa.Column("price_cents", sa.Integer, nullable=True))
        op.add_column("products", sa.Column("old_price_cents", sa.Integer, nullable=True))
        rows = bind.execute(sa.text("SELECT id, slug, price, old_price, stock, shades, shade_names FROM products")).mappings().all()
        existing_skus = {row[0] for row in bind.execute(sa.text("SELECT sku FROM product_variants"))}
        has_variants = {row[0] for row in bind.execute(sa.text("SELECT DISTINCT product_id FROM product_variants"))}
        insert = sa.text("INSERT INTO product_variants (product_id, sku, name, shade_hex, stock, sort, active) "
                         "VALUES (:product_id, :sku, :name, :shade_hex, :stock, :sort, :active)")
        for row in rows:
            bind.execute(sa.text("UPDATE products SET price_cents = :p, old_price_cents = :o WHERE id = :id"),
                         {"p": cents(row["price"]) or 0, "o": cents(row["old_price"]), "id": row["id"]})
            if row["id"] in has_variants: continue
            shades, names, stock = as_list(row["shades"]), as_list(row["shade_names"]), max(int(row["stock"] or 0), 0)
            units = [(None, "Default")] if not shades else [
                (hex_value, names[i] if i < len(names) and names[i] else f"Shade {i + 1:02d}") for i, hex_value in enumerate(shades)]
            share, remainder = divmod(stock, len(units))
            for index, (hex_value, name) in enumerate(units):
                sku = sku_for(row["slug"], index if hex_value else None)
                if sku in existing_skus: sku = f"{sku[:54]}-P{row['id']}"
                existing_skus.add(sku)
                bind.execute(insert, {"product_id": row["id"], "sku": sku, "name": name, "shade_hex": hex_value,
                                      "stock": share + (1 if index < remainder else 0), "sort": index, "active": True})
        with op.batch_alter_table("products") as batch:
            for column in ("price", "old_price", "stock", "shades", "shade_names"):
                batch.drop_column(column)
            batch.alter_column("price_cents", existing_type=sa.Integer, nullable=False)

    variants = bind.execute(sa.text("SELECT id, product_id, sku, shade_hex FROM product_variants ORDER BY sort, id")).mappings().all()

    def match(product_id: int, shade: str | None):
        own = [v for v in variants if v["product_id"] == product_id]
        wanted = (shade or "").lower()
        hit = next((v for v in own if (v["shade_hex"] or "").lower() == wanted), None)
        if hit is None and wanted in ("", "default"): hit = next((v for v in own if v["shade_hex"] is None), None)
        return hit or (own[0] if own else None)

    # --- cart items --------------------------------------------------------------------------------
    if "variant_id" not in columns("cart_items"):
        with op.batch_alter_table("cart_items") as batch:
            batch.add_column(sa.Column("variant_id", sa.Integer, nullable=True))
            batch.create_foreign_key("fk_cart_items_variant_id", "product_variants", ["variant_id"], ["id"])
        for row in bind.execute(sa.text("SELECT id, product_id, shade FROM cart_items")).mappings().all():
            hit = match(row["product_id"], row["shade"])
            if hit: bind.execute(sa.text("UPDATE cart_items SET variant_id = :v WHERE id = :id"), {"v": hit["id"], "id": row["id"]})

    # --- orders --------------------------------------------------------------------------------------
    if "total_cents" not in columns("orders"):
        with op.batch_alter_table("orders") as batch:
            for column in ("subtotal_cents", "shipping_cents", "tax_cents", "total_cents"):
                batch.add_column(sa.Column(column, sa.Integer, nullable=True))
        for row in bind.execute(sa.text("SELECT id, subtotal, shipping, tax, total FROM orders")).mappings().all():
            bind.execute(sa.text("UPDATE orders SET subtotal_cents = :s, shipping_cents = :sh, tax_cents = :t, total_cents = :tot WHERE id = :id"),
                         {"s": cents(row["subtotal"]) or 0, "sh": cents(row["shipping"]) or 0, "t": cents(row["tax"]) or 0,
                          "tot": cents(row["total"]) or 0, "id": row["id"]})
        with op.batch_alter_table("orders") as batch:
            for column in ("subtotal", "shipping", "tax", "total"):
                batch.drop_column(column)
            for column in ("subtotal_cents", "shipping_cents", "tax_cents", "total_cents"):
                batch.alter_column(column, existing_type=sa.Integer, nullable=False)

    # --- order items ---------------------------------------------------------------------------------
    if "unit_price_cents" not in columns("order_items"):
        with op.batch_alter_table("order_items") as batch:
            batch.add_column(sa.Column("unit_price_cents", sa.Integer, nullable=True))
            batch.add_column(sa.Column("variant_id", sa.Integer, nullable=True))
            batch.add_column(sa.Column("sku", sa.String(64), nullable=True))
            batch.create_foreign_key("fk_order_items_variant_id", "product_variants", ["variant_id"], ["id"])
        for row in bind.execute(sa.text("SELECT id, product_id, shade, unit_price FROM order_items")).mappings().all():
            hit = match(row["product_id"], row["shade"])
            bind.execute(sa.text("UPDATE order_items SET unit_price_cents = :p, variant_id = :v, sku = :sku WHERE id = :id"),
                         {"p": cents(row["unit_price"]) or 0, "v": hit["id"] if hit else None, "sku": hit["sku"] if hit else None, "id": row["id"]})
        with op.batch_alter_table("order_items") as batch:
            batch.drop_column("unit_price")
            batch.alter_column("unit_price_cents", existing_type=sa.Integer, nullable=False)


def downgrade():
    bind = op.get_bind()

    with op.batch_alter_table("order_items") as batch:
        batch.add_column(sa.Column("unit_price", sa.Float, nullable=True))
    bind.execute(sa.text("UPDATE order_items SET unit_price = unit_price_cents / 100.0"))
    with op.batch_alter_table("order_items") as batch:
        batch.drop_constraint("fk_order_items_variant_id", type_="foreignkey")
        for column in ("unit_price_cents", "variant_id", "sku"):
            batch.drop_column(column)
        batch.alter_column("unit_price", existing_type=sa.Float, nullable=False)

    with op.batch_alter_table("orders") as batch:
        for column in ("subtotal", "shipping", "tax", "total"):
            batch.add_column(sa.Column(column, sa.Float, nullable=True))
    bind.execute(sa.text("UPDATE orders SET subtotal = subtotal_cents / 100.0, shipping = shipping_cents / 100.0, "
                         "tax = tax_cents / 100.0, total = total_cents / 100.0"))
    with op.batch_alter_table("orders") as batch:
        for column in ("subtotal_cents", "shipping_cents", "tax_cents", "total_cents"):
            batch.drop_column(column)
        for column in ("subtotal", "shipping", "tax", "total"):
            batch.alter_column(column, existing_type=sa.Float, nullable=False)

    with op.batch_alter_table("cart_items") as batch:
        batch.drop_constraint("fk_cart_items_variant_id", type_="foreignkey")
        batch.drop_column("variant_id")

    with op.batch_alter_table("products") as batch:
        batch.add_column(sa.Column("price", sa.Float, nullable=True))
        batch.add_column(sa.Column("old_price", sa.Float, nullable=True))
        batch.add_column(sa.Column("stock", sa.Integer, nullable=False, server_default="0"))
        batch.add_column(sa.Column("shades", sa.JSON, nullable=False, server_default="[]"))
        batch.add_column(sa.Column("shade_names", sa.JSON, nullable=False, server_default="[]"))
    variants = bind.execute(sa.text("SELECT product_id, name, shade_hex, stock, active FROM product_variants ORDER BY sort, id")).mappings().all()
    for (product_id,) in bind.execute(sa.text("SELECT id FROM products")).all():
        own = [v for v in variants if v["product_id"] == product_id and v["active"]]
        shaded = [v for v in own if v["shade_hex"]]
        bind.execute(sa.text("UPDATE products SET price = price_cents / 100.0, old_price = old_price_cents / 100.0, stock = :stock, "
                             "shades = :shades, shade_names = :names WHERE id = :id"),
                     {"stock": sum(max(v["stock"], 0) for v in own), "shades": json.dumps([v["shade_hex"] for v in shaded]),
                      "names": json.dumps([v["name"] for v in shaded]), "id": product_id})
    with op.batch_alter_table("products") as batch:
        batch.drop_column("price_cents")
        batch.drop_column("old_price_cents")
        batch.alter_column("price", existing_type=sa.Float, nullable=False)

    op.drop_table("analytics_events")
    op.drop_table("product_variants")
