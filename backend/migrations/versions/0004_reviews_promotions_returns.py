"""Reviews, discount codes, gift cards, address book, returns, stock alerts and search facets.

Revision ID: 0004
Revises: 0003

New tables are created from the model metadata (as 0001 does), filtered to those missing, so a
database built from the current models passes through untouched. Column additions are guarded
the same way. The seeded placeholder ratings are reset: from now on `rating` and `review_count`
are computed from approved customer reviews only.
"""
import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

NEW_TABLES = ("discount_codes", "gift_cards", "reviews", "review_photos", "review_votes", "cart_adjustments",
              "discount_redemptions", "gift_card_transactions", "saved_addresses", "return_requests", "return_items", "stock_alerts")


def columns(table: str) -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    from app.database import Base
    from app import models  # noqa: F401
    bind = op.get_bind()
    existing = set(sa.inspect(bind).get_table_names())
    missing = [Base.metadata.tables[name] for name in NEW_TABLES if name not in existing]
    if missing: Base.metadata.create_all(bind, tables=missing)

    if "finish" not in columns("products"):
        with op.batch_alter_table("products") as batch:
            batch.add_column(sa.Column("finish", sa.String(30), nullable=True))
            batch.add_column(sa.Column("skin_types", sa.JSON, nullable=False, server_default="[]"))
            batch.add_column(sa.Column("tags", sa.JSON, nullable=False, server_default="[]"))
            batch.create_index("ix_products_finish", ["finish"])
        # No real reviews exist yet, so the seeded numbers were placeholders.
        bind.execute(sa.text("UPDATE products SET rating = 0, review_count = 0"))

    if "discount_cents" not in columns("orders"):
        with op.batch_alter_table("orders") as batch:
            batch.add_column(sa.Column("discount_cents", sa.Integer, nullable=False, server_default="0"))
            batch.add_column(sa.Column("discount_code", sa.String(40), nullable=True))
            batch.add_column(sa.Column("gift_card_cents", sa.Integer, nullable=False, server_default="0"))
            batch.add_column(sa.Column("gift_card_id", sa.Integer, nullable=True))
            batch.create_foreign_key("fk_orders_gift_card_id", "gift_cards", ["gift_card_id"], ["id"])


def downgrade():
    with op.batch_alter_table("orders") as batch:
        batch.drop_constraint("fk_orders_gift_card_id", type_="foreignkey")
        for column in ("discount_cents", "discount_code", "gift_card_cents", "gift_card_id"):
            batch.drop_column(column)
    with op.batch_alter_table("products") as batch:
        batch.drop_index("ix_products_finish")
        for column in ("finish", "skin_types", "tags"):
            batch.drop_column(column)
    for name in reversed(NEW_TABLES):
        op.drop_table(name)
