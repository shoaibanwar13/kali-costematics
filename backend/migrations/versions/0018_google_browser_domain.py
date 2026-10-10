"""Keep in-flight Google browser logins bound to their original storefront domain."""
from alembic import op
import sqlalchemy as sa

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("google_browser_sessions", sa.Column("callback_origin", sa.String(255), nullable=True))


def downgrade():
    op.drop_column("google_browser_sessions", "callback_origin")
