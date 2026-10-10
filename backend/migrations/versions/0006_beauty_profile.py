"""Shade Passport on users.

Revision ID: 0006
Revises: 0005
"""
import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade():
    if "beauty_profile" in {c["name"] for c in sa.inspect(op.get_bind()).get_columns("users")}: return
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("beauty_profile", sa.JSON, nullable=True))


def downgrade():
    with op.batch_alter_table("users") as batch:
        batch.drop_column("beauty_profile")
