"""Notification inbox, broadcast read state, and announcement markers.

Revision ID: 0008
Revises: 0007

Existing offers and products are marked as already announced, so upgrading never floods shoppers
with notifications about the whole catalog.
"""
from datetime import datetime, timezone

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    from app.database import Base
    from app import models  # noqa: F401
    bind = op.get_bind()
    stamp = datetime.now(timezone.utc)
    for table in ("offers", "products"):
        if "announced_at" not in columns(table):
            with op.batch_alter_table(table) as batch:
                batch.add_column(sa.Column("announced_at", sa.DateTime(timezone=True), nullable=True))
            bind.execute(sa.text(f"UPDATE {table} SET announced_at = :stamp"), {"stamp": stamp})
    existing = set(sa.inspect(bind).get_table_names())
    missing = [Base.metadata.tables[name] for name in ("user_notifications", "notification_reads") if name not in existing]
    if missing: Base.metadata.create_all(bind, tables=missing)


def downgrade():
    op.drop_table("notification_reads")
    op.drop_table("user_notifications")
    for table in ("offers", "products"):
        with op.batch_alter_table(table) as batch:
            batch.drop_column("announced_at")
