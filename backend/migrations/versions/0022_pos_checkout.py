"""Snapshot the selling branch and externally confirmed POS payment."""
from alembic import op
import sqlalchemy as sa

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("pos_sales", sa.Column("request_fingerprint", sa.String(64), nullable=True))
    op.add_column("pos_sales", sa.Column("branch_name", sa.String(120), nullable=False, server_default=""))
    op.add_column("pos_sales", sa.Column("branch_address", sa.String(300), nullable=True))
    op.add_column("pos_sales", sa.Column("payment_reference", sa.String(120), nullable=True))
    op.add_column("pos_sales", sa.Column("payment_confirmed_at", sa.DateTime(timezone=True), nullable=True))
    op.execute(sa.text("UPDATE pos_sales SET branch_name = (SELECT name FROM branches WHERE branches.id = pos_sales.branch_id), branch_address = (SELECT address FROM branches WHERE branches.id = pos_sales.branch_id)"))


def downgrade():
    op.drop_column("pos_sales", "payment_confirmed_at")
    op.drop_column("pos_sales", "payment_reference")
    op.drop_column("pos_sales", "branch_address")
    op.drop_column("pos_sales", "branch_name")
    op.drop_column("pos_sales", "request_fingerprint")
