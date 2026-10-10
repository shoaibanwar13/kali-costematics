"""Skin Check: a product's step in a routine, and the diary of skin readings.

Revision ID: 0013
Revises: 0012
"""
import sqlalchemy as sa
from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    from app.database import Base
    from app import models  # noqa: F401
    bind = op.get_bind()
    if "routine_step" not in columns("products"):
        with op.batch_alter_table("products") as batch:
            batch.add_column(sa.Column("routine_step", sa.String(20), nullable=True))
    if "skin_checks" not in set(sa.inspect(bind).get_table_names()):
        Base.metadata.create_all(bind, tables=[Base.metadata.tables["skin_checks"]])


def downgrade():
    op.drop_table("skin_checks")
    with op.batch_alter_table("products") as batch:
        batch.drop_column("routine_step")
