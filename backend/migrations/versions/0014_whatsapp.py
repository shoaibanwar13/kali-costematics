"""WhatsApp: the phone number and opt-in on an order, contacts and the message log.

Revision ID: 0014
Revises: 0013
"""
import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    from app.database import Base
    from app import models  # noqa: F401
    bind = op.get_bind()
    if "phone" not in columns("orders"):
        with op.batch_alter_table("orders") as batch:
            batch.add_column(sa.Column("phone", sa.String(40), nullable=True))
            batch.add_column(sa.Column("whatsapp_opt_in", sa.Boolean, nullable=False, server_default=sa.false()))
    existing = set(sa.inspect(bind).get_table_names())
    for table in ("whatsapp_contacts", "whatsapp_messages"):
        if table not in existing: Base.metadata.create_all(bind, tables=[Base.metadata.tables[table]])


def downgrade():
    op.drop_table("whatsapp_messages")
    op.drop_table("whatsapp_contacts")
    with op.batch_alter_table("orders") as batch:
        batch.drop_column("whatsapp_opt_in"); batch.drop_column("phone")
