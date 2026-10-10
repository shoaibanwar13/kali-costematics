"""Authenticity codes (batches, one code per unit, the check log) and a product's period after opening.

Revision ID: 0015
Revises: 0014
"""
import sqlalchemy as sa
from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None

TABLES = ("auth_batches", "auth_codes", "auth_scans")


def columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    from app.database import Base
    from app import models  # noqa: F401
    bind = op.get_bind()
    if "pao_months" not in columns("products"):
        with op.batch_alter_table("products") as batch:
            batch.add_column(sa.Column("pao_months", sa.Integer, nullable=True))
    existing = set(sa.inspect(bind).get_table_names())
    for table in TABLES:
        if table not in existing: Base.metadata.create_all(bind, tables=[Base.metadata.tables[table]])


def downgrade():
    for table in reversed(TABLES): op.drop_table(table)
    with op.batch_alter_table("products") as batch:
        batch.drop_column("pao_months")
