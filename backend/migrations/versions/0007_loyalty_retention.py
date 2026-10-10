"""Loyalty ledger, referrals, push devices, bag recovery, Ritual reminders.

Revision ID: 0007
Revises: 0006

New tables are created from model metadata when missing (as in 0004); new columns are guarded.
"""
import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

NEW_TABLES = ("points_transactions", "referrals", "device_tokens", "cart_meta", "ritual_reminders")


def columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    from app.database import Base
    from app import models  # noqa: F401
    bind = op.get_bind()
    if "referral_code" not in columns("users"):
        with op.batch_alter_table("users") as batch:
            batch.add_column(sa.Column("referral_code", sa.String(20), nullable=True))
            batch.add_column(sa.Column("referred_by_id", sa.Integer, nullable=True))
            batch.add_column(sa.Column("notification_prefs", sa.JSON, nullable=True))
            batch.create_index("ix_users_referral_code", ["referral_code"], unique=True)
            batch.create_foreign_key("fk_users_referred_by_id", "users", ["referred_by_id"], ["id"])
    if "replenish_days" not in columns("products"):
        with op.batch_alter_table("products") as batch:
            batch.add_column(sa.Column("replenish_days", sa.Integer, nullable=True))
    if "points_redeemed" not in columns("orders"):
        with op.batch_alter_table("orders") as batch:
            batch.add_column(sa.Column("points_redeemed", sa.Integer, nullable=False, server_default="0"))
            batch.add_column(sa.Column("points_discount_cents", sa.Integer, nullable=False, server_default="0"))
    if "points" not in columns("cart_adjustments"):
        with op.batch_alter_table("cart_adjustments") as batch:
            batch.add_column(sa.Column("points", sa.Integer, nullable=False, server_default="0"))
    existing = set(sa.inspect(bind).get_table_names())
    missing = [Base.metadata.tables[name] for name in NEW_TABLES if name not in existing]
    if missing: Base.metadata.create_all(bind, tables=missing)


def downgrade():
    for name in reversed(NEW_TABLES): op.drop_table(name)
    with op.batch_alter_table("cart_adjustments") as batch: batch.drop_column("points")
    with op.batch_alter_table("orders") as batch:
        batch.drop_column("points_redeemed"); batch.drop_column("points_discount_cents")
    with op.batch_alter_table("products") as batch: batch.drop_column("replenish_days")
    with op.batch_alter_table("users") as batch:
        batch.drop_constraint("fk_users_referred_by_id", type_="foreignkey")
        batch.drop_index("ix_users_referral_code")
        for column in ("referral_code", "referred_by_id", "notification_prefs"): batch.drop_column(column)
