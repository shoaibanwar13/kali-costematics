"""PKCE-bound Google browser login handoffs."""
from alembic import op
import sqlalchemy as sa

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "google_browser_sessions",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("device_challenge", sa.String(43), nullable=False),
        sa.Column("oauth_verifier", sa.String(128), nullable=False),
        sa.Column("nonce", sa.String(64), nullable=False),
        sa.Column("expires_at", sa.Integer(), nullable=False),
        sa.Column("phase", sa.String(16), nullable=False),
        sa.Column("handoff_hash", sa.String(64), unique=True, nullable=True),
        sa.Column("claims", sa.JSON(), nullable=True),
        sa.Column("referral_code", sa.String(20), nullable=True),
    )
    op.create_index("ix_google_browser_sessions_expires_at", "google_browser_sessions", ["expires_at"])


def downgrade():
    op.drop_table("google_browser_sessions")
