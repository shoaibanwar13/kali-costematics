"""Sign in with Google: the Google account id on users.

Revision ID: 0010
Revises: 0009
"""
import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade():
    if "google_sub" in {c["name"] for c in sa.inspect(op.get_bind()).get_columns("users")}: return
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("google_sub", sa.String(64), nullable=True))
        batch.create_index("ix_users_google_sub", ["google_sub"], unique=True)


def downgrade():
    with op.batch_alter_table("users") as batch:
        batch.drop_index("ix_users_google_sub")
        batch.drop_column("google_sub")
