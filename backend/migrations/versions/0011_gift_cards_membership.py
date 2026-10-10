"""Buying gift cards (digital and physical) and the paid VIP membership.

Revision ID: 0011
Revises: 0010

System products get `kind`; cart and order lines carry the gift card details in `meta`; orders record the
non-merchandise part of the subtotal and the member discount; gift cards remember the order that bought them.
The system products themselves are created by seed.seed_system_products.
"""
import sqlalchemy as sa
from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    from app.database import Base
    from app import models  # noqa: F401
    bind = op.get_bind()
    if "kind" not in columns("products"):
        with op.batch_alter_table("products") as batch:
            batch.add_column(sa.Column("kind", sa.String(20), nullable=False, server_default="product"))
            batch.create_index("ix_products_kind", ["kind"])
    if "meta" not in columns("cart_items"):
        with op.batch_alter_table("cart_items") as batch:
            batch.add_column(sa.Column("meta", sa.JSON, nullable=True))
    if "meta" not in columns("order_items"):
        with op.batch_alter_table("order_items") as batch:
            batch.add_column(sa.Column("meta", sa.JSON, nullable=True))
    if "extras_cents" not in columns("orders"):
        with op.batch_alter_table("orders") as batch:
            batch.add_column(sa.Column("extras_cents", sa.Integer, nullable=False, server_default="0"))
            batch.add_column(sa.Column("member_discount_cents", sa.Integer, nullable=False, server_default="0"))
    if "format" not in columns("gift_cards"):
        with op.batch_alter_table("gift_cards") as batch:
            batch.add_column(sa.Column("format", sa.String(20), nullable=False, server_default="admin"))
            batch.add_column(sa.Column("order_id", sa.Integer, nullable=True))
            batch.add_column(sa.Column("purchaser_email", sa.String(255), nullable=True))
            batch.add_column(sa.Column("recipient_name", sa.String(120), nullable=True))
            batch.add_column(sa.Column("sender_name", sa.String(120), nullable=True))
            batch.add_column(sa.Column("message", sa.String(500), nullable=True))
            batch.add_column(sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True))
            batch.create_index("ix_gift_cards_order_id", ["order_id"])
            batch.create_foreign_key("fk_gift_cards_order_id", "orders", ["order_id"], ["id"])
    if "memberships" not in set(sa.inspect(bind).get_table_names()):
        Base.metadata.create_all(bind, tables=[Base.metadata.tables["memberships"]])


def downgrade():
    op.drop_table("memberships")
    with op.batch_alter_table("gift_cards") as batch:
        batch.drop_constraint("fk_gift_cards_order_id", type_="foreignkey")
        batch.drop_index("ix_gift_cards_order_id")
        for column in ("format", "order_id", "purchaser_email", "recipient_name", "sender_name", "message", "delivered_at"):
            batch.drop_column(column)
    with op.batch_alter_table("orders") as batch:
        batch.drop_column("extras_cents"); batch.drop_column("member_discount_cents")
    with op.batch_alter_table("order_items") as batch: batch.drop_column("meta")
    with op.batch_alter_table("cart_items") as batch: batch.drop_column("meta")
    with op.batch_alter_table("products") as batch:
        batch.drop_index("ix_products_kind"); batch.drop_column("kind")
