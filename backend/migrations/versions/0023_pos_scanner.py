"""Temporary paired-phone scanner sessions and idempotent scan events."""
from alembic import op
import sqlalchemy as sa

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "pos_scanner_sessions",
        sa.Column("id", sa.String(48), primary_key=True),
        sa.Column("code_hash", sa.String(64), nullable=False),
        sa.Column("branch_id", sa.Integer(), sa.ForeignKey("branches.id"), nullable=False),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("scanner_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.Integer(), nullable=False),
        sa.Column("pair_expires_at", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.Integer(), nullable=False),
        sa.Column("last_web_seen", sa.Integer(), nullable=False),
        sa.Column("closed_at", sa.Integer(), nullable=True),
    )
    op.create_index("ix_pos_scanner_sessions_code_hash", "pos_scanner_sessions", ["code_hash"], unique=True)
    op.create_index("ix_pos_scanner_sessions_branch_id", "pos_scanner_sessions", ["branch_id"])
    op.create_index("ix_pos_scanner_sessions_owner_id", "pos_scanner_sessions", ["owner_id"])
    op.create_table(
        "pos_scanner_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("session_id", sa.String(48), sa.ForeignKey("pos_scanner_sessions.id"), nullable=False),
        sa.Column("event_key", sa.String(80), nullable=False),
        sa.Column("scanner_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("item", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.Integer(), nullable=False),
        sa.UniqueConstraint("session_id", "event_key"),
    )
    op.create_index("ix_pos_scanner_events_session_id", "pos_scanner_events", ["session_id"])


def downgrade():
    op.drop_table("pos_scanner_events")
    op.drop_table("pos_scanner_sessions")
