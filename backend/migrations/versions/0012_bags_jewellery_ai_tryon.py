"""Bags and jewellery (what a product is worn as, free-form details) and AI try-on records.

Revision ID: 0012
Revises: 0011
"""
import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    from app.database import Base
    from app import models  # noqa: F401
    bind = op.get_bind()
    if "wear_type" not in columns("products"):
        with op.batch_alter_table("products") as batch:
            batch.add_column(sa.Column("wear_type", sa.String(30), nullable=True))
            batch.add_column(sa.Column("specs", sa.JSON, nullable=False, server_default="[]"))
            batch.create_index("ix_products_wear_type", ["wear_type"])
    if "ai_tryons" not in set(sa.inspect(bind).get_table_names()):
        Base.metadata.create_all(bind, tables=[Base.metadata.tables["ai_tryons"]])


def downgrade():
    op.drop_table("ai_tryons")
    with op.batch_alter_table("products") as batch:
        batch.drop_index("ix_products_wear_type")
        batch.drop_column("specs"); batch.drop_column("wear_type")
