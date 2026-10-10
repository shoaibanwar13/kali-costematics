"""Minis and discovery sets (what a product is a mini of, what a set contains, the credit it earns) and
discount codes that are credit toward particular products.

Revision ID: 0016
Revises: 0015
"""
import sqlalchemy as sa
from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    if "mini_of_id" not in columns("products"):
        with op.batch_alter_table("products") as batch:
            batch.add_column(sa.Column("mini_of_id", sa.Integer, nullable=True))
            batch.add_column(sa.Column("contains", sa.JSON, nullable=False, server_default="[]"))
            batch.add_column(sa.Column("credit_cents", sa.Integer, nullable=False, server_default="0"))
            batch.create_index("ix_products_mini_of_id", ["mini_of_id"])
    if "product_ids" not in columns("discount_codes"):
        with op.batch_alter_table("discount_codes") as batch:
            batch.add_column(sa.Column("product_ids", sa.JSON, nullable=True))
            batch.add_column(sa.Column("owner_email", sa.String(255), nullable=True))
            batch.add_column(sa.Column("source_order_id", sa.Integer, nullable=True))
            batch.create_index("ix_discount_codes_owner_email", ["owner_email"])
            batch.create_index("ix_discount_codes_source_order_id", ["source_order_id"])


def downgrade():
    with op.batch_alter_table("discount_codes") as batch:
        batch.drop_index("ix_discount_codes_source_order_id"); batch.drop_index("ix_discount_codes_owner_email")
        batch.drop_column("source_order_id"); batch.drop_column("owner_email"); batch.drop_column("product_ids")
    with op.batch_alter_table("products") as batch:
        batch.drop_index("ix_products_mini_of_id")
        batch.drop_column("credit_cents"); batch.drop_column("contains"); batch.drop_column("mini_of_id")
