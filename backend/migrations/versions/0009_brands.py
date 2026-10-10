"""Brands: Kali's own label and the other brands it stocks; every product belongs to one.

Revision ID: 0009
Revises: 0008

The own label ("Kali Cosmetics") is created here and every existing product is assigned to it, so the catalog
reads the same after upgrading. A fresh database gets the same row from seed.seed_brands.
"""
from datetime import datetime, timezone

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    from app.database import Base
    from app import models  # noqa: F401
    from app.seed import OWN_BRAND
    bind = op.get_bind()
    if "brands" not in set(sa.inspect(bind).get_table_names()):
        Base.metadata.create_all(bind, tables=[Base.metadata.tables["brands"]])
    if "brand_id" not in columns("products"):
        with op.batch_alter_table("products") as batch:
            batch.add_column(sa.Column("brand_id", sa.Integer, nullable=True))
            batch.create_index("ix_products_brand_id", ["brand_id"])
            batch.create_foreign_key("fk_products_brand_id", "brands", ["brand_id"], ["id"])
    own = bind.execute(sa.text("SELECT id FROM brands WHERE is_own = :yes ORDER BY sort, id LIMIT 1"), {"yes": True}).scalar()
    if own is None:
        brands = Base.metadata.tables["brands"]
        bind.execute(brands.insert().values(**OWN_BRAND, updated_at=datetime.now(timezone.utc)))
        own = bind.execute(sa.text("SELECT id FROM brands WHERE slug = :slug"), {"slug": OWN_BRAND["slug"]}).scalar()
    bind.execute(sa.text("UPDATE products SET brand_id = :own WHERE brand_id IS NULL"), {"own": own})


def downgrade():
    with op.batch_alter_table("products") as batch:
        batch.drop_constraint("fk_products_brand_id", type_="foreignkey")
        batch.drop_index("ix_products_brand_id")
        batch.drop_column("brand_id")
    op.drop_table("brands")
