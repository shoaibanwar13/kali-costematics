"""Pilot counter shifts, partial returns, and branch operations flag."""
from alembic import op
import sqlalchemy as sa

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("branches", sa.Column("pos_operations_enabled", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_table(
        "pos_shifts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("branch_id", sa.Integer(), sa.ForeignKey("branches.id"), nullable=False),
        sa.Column("opened_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("closed_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("opening_cents", sa.Integer(), nullable=False),
        sa.Column("counted_cents", sa.Integer(), nullable=True),
        sa.Column("expected_cents", sa.Integer(), nullable=True),
        sa.Column("difference_cents", sa.Integer(), nullable=True),
        sa.Column("note", sa.String(300), nullable=True),
        sa.Column("opened_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_pos_shifts_branch_id", "pos_shifts", ["branch_id"])
    op.create_index("ux_pos_shifts_open_branch", "pos_shifts", ["branch_id"], unique=True,
                    postgresql_where=sa.text("closed_at IS NULL"), sqlite_where=sa.text("closed_at IS NULL"))
    op.add_column("pos_sales", sa.Column("shift_id", sa.Integer(), sa.ForeignKey("pos_shifts.id"), nullable=True))
    op.add_column("pos_sales", sa.Column("discount_cents", sa.Integer(), nullable=False, server_default="0"))
    op.create_index("ix_pos_sales_shift_id", "pos_sales", ["shift_id"])
    op.create_table(
        "pos_returns",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("number", sa.String(40), nullable=False, unique=True),
        sa.Column("request_key", sa.String(80), nullable=False, unique=True),
        sa.Column("request_fingerprint", sa.String(64), nullable=False),
        sa.Column("sale_id", sa.Integer(), sa.ForeignKey("pos_sales.id"), nullable=False),
        sa.Column("sale_item_id", sa.Integer(), sa.ForeignKey("pos_sale_items.id"), nullable=False),
        sa.Column("branch_id", sa.Integer(), sa.ForeignKey("branches.id"), nullable=False),
        sa.Column("shift_id", sa.Integer(), sa.ForeignKey("pos_shifts.id"), nullable=True),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("refund_cents", sa.Integer(), nullable=False),
        sa.Column("refund_method", sa.String(20), nullable=False),
        sa.Column("refund_reference", sa.String(120), nullable=True),
        sa.Column("restocked", sa.Boolean(), nullable=False),
        sa.Column("reason", sa.String(300), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    for column in ("number", "request_key", "sale_id", "sale_item_id", "branch_id"):
        op.create_index(f"ix_pos_returns_{column}", "pos_returns", [column])


def downgrade():
    op.drop_table("pos_returns")
    op.drop_index("ix_pos_sales_shift_id", "pos_sales")
    op.drop_column("pos_sales", "discount_cents")
    op.drop_column("pos_sales", "shift_id")
    op.drop_table("pos_shifts")
    op.drop_column("branches", "pos_operations_enabled")
