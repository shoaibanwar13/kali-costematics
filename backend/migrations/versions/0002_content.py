"""Content/CMS tables, media assets and product media columns.

Revision ID: 0002
Revises: 0001

Revision 0001 is metadata-driven (``Base.metadata.create_all``), so on a database
created *after* these models landed it already produced every table below. On a
database migrated *before* they landed it produced only the original ten. This
revision therefore guards each create/add against the live schema so both paths
converge on the same result. ``downgrade`` is explicit and exact.

Every NOT NULL column added to the existing ``products`` table carries a
``server_default``: SQLite's ALTER TABLE ADD COLUMN rejects NOT NULL without one
on a non-empty table, and PostgreSQL would backfill NULL and fail the constraint.
``sa.true()`` is used rather than a literal so it renders as ``1`` on SQLite and
``true`` on PostgreSQL.
"""
import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

NEW_TABLES = ("banners", "offers", "announcements", "categories", "journal_articles", "stores",
              "faq_entries", "content_pages", "product_images", "app_settings", "media_assets")

PRODUCT_COLUMNS = [
    ("image_url", lambda: sa.Column("image_url", sa.String(500), nullable=True)),
    ("blurhash", lambda: sa.Column("blurhash", sa.String(120), nullable=True)),
    ("subtitle", lambda: sa.Column("subtitle", sa.String(240), nullable=True)),
    ("what_it_does", lambda: sa.Column("what_it_does", sa.Text, nullable=True)),
    ("how_to_use", lambda: sa.Column("how_to_use", sa.Text, nullable=True)),
    ("shade_names", lambda: sa.Column("shade_names", sa.JSON, nullable=False, server_default="[]")),
    ("rating", lambda: sa.Column("rating", sa.Float, nullable=False, server_default="0")),
    ("review_count", lambda: sa.Column("review_count", sa.Integer, nullable=False, server_default="0")),
    ("sort", lambda: sa.Column("sort", sa.Integer, nullable=False, server_default="0")),
    ("active", lambda: sa.Column("active", sa.Boolean, nullable=False, server_default=sa.true())),
]


def palette():
    return [sa.Column("bg_hex", sa.String(9), nullable=False, server_default="#f1b7c4"),
            sa.Column("text_hex", sa.String(9), nullable=False, server_default="#171214"),
            sa.Column("accent_hex", sa.String(9), nullable=False, server_default="#e53255")]


def art():
    return [sa.Column("image_url", sa.String(500)), sa.Column("blurhash", sa.String(120)),
            sa.Column("tone", sa.String(40)), sa.Column("shape", sa.String(40))]


def publishable():
    return [sa.Column("sort", sa.Integer, nullable=False, server_default="0"),
            sa.Column("active", sa.Boolean, nullable=False, server_default=sa.true()),
            sa.Column("starts_at", sa.DateTime(timezone=True)), sa.Column("ends_at", sa.DateTime(timezone=True)),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())]


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    def create(name: str, *columns):
        if name not in existing_tables:
            op.create_table(name, *columns)

    create("banners",
           sa.Column("id", sa.Integer, primary_key=True),
           sa.Column("slug", sa.String(120), nullable=False, unique=True),
           sa.Column("placement", sa.String(30), nullable=False, server_default="home_hero"),
           sa.Column("eyebrow", sa.String(120)), sa.Column("headline", sa.String(200), nullable=False),
           sa.Column("subhead", sa.String(400)), sa.Column("cta_label", sa.String(60)),
           sa.Column("cta_route", sa.String(300)), sa.Column("cta_label_2", sa.String(60)),
           sa.Column("cta_route_2", sa.String(300)),
           sa.Column("duration_ms", sa.Integer, nullable=False, server_default="6000"),
           *palette(), *art(), *publishable())

    create("offers",
           sa.Column("id", sa.Integer, primary_key=True),
           sa.Column("slug", sa.String(120), nullable=False, unique=True),
           sa.Column("badge", sa.String(60)), sa.Column("title", sa.String(200), nullable=False),
           sa.Column("description", sa.String(400)),
           sa.Column("discount_type", sa.String(20), nullable=False, server_default="none"),
           sa.Column("discount_value", sa.Float, nullable=False, server_default="0"),
           sa.Column("code", sa.String(40)), sa.Column("terms", sa.String(400)),
           sa.Column("target_route", sa.String(300)),
           *palette(), *art(), *publishable())

    create("announcements",
           sa.Column("id", sa.Integer, primary_key=True),
           sa.Column("slug", sa.String(120), nullable=False, unique=True),
           sa.Column("placement", sa.String(30), nullable=False, server_default="bar"),
           sa.Column("text", sa.String(240), nullable=False), sa.Column("route", sa.String(300)),
           *palette(), *publishable())

    create("categories",
           sa.Column("id", sa.Integer, primary_key=True),
           sa.Column("slug", sa.String(120), nullable=False, unique=True),
           sa.Column("name", sa.String(80), nullable=False), sa.Column("tagline", sa.String(200)),
           sa.Column("cta_label", sa.String(60)), sa.Column("route", sa.String(300)),
           *palette(), *art(), *publishable())

    create("journal_articles",
           sa.Column("id", sa.Integer, primary_key=True),
           sa.Column("slug", sa.String(160), nullable=False, unique=True),
           sa.Column("tag", sa.String(80)), sa.Column("title", sa.String(240), nullable=False),
           sa.Column("excerpt", sa.String(500)), sa.Column("body", sa.Text),
           sa.Column("author", sa.String(120)),
           sa.Column("read_minutes", sa.Integer, nullable=False, server_default="5"),
           sa.Column("published_at", sa.DateTime(timezone=True)),
           sa.Column("is_feature", sa.Boolean, nullable=False, server_default=sa.false()),
           *palette(), *art(), *publishable())

    create("stores",
           sa.Column("id", sa.Integer, primary_key=True),
           sa.Column("slug", sa.String(120), nullable=False, unique=True),
           sa.Column("city", sa.String(80), nullable=False), sa.Column("name", sa.String(120), nullable=False),
           sa.Column("address", sa.String(240), nullable=False), sa.Column("hours", sa.String(160)),
           sa.Column("phone", sa.String(40)), sa.Column("lat", sa.Float), sa.Column("lng", sa.Float),
           sa.Column("directions_url", sa.String(500)),
           *palette(), *art(), *publishable())

    create("faq_entries",
           sa.Column("id", sa.Integer, primary_key=True),
           sa.Column("slug", sa.String(160), nullable=False, unique=True),
           sa.Column("question", sa.String(300), nullable=False), sa.Column("answer", sa.Text, nullable=False),
           sa.Column("topic", sa.String(60), nullable=False, server_default="General"),
           *publishable())

    create("content_pages",
           sa.Column("id", sa.Integer, primary_key=True),
           sa.Column("slug", sa.String(160), nullable=False, unique=True),
           sa.Column("eyebrow", sa.String(160)), sa.Column("title", sa.String(240), nullable=False),
           sa.Column("intro", sa.String(600)), sa.Column("body", sa.Text),
           sa.Column("sections", sa.JSON, nullable=False, server_default="[]"),
           *palette(), *art(), *publishable())

    create("product_images",
           sa.Column("id", sa.Integer, primary_key=True),
           sa.Column("product_id", sa.Integer, sa.ForeignKey("products.id"), nullable=False),
           sa.Column("url", sa.String(500), nullable=False), sa.Column("alt", sa.String(200)),
           sa.Column("blurhash", sa.String(120)),
           sa.Column("sort", sa.Integer, nullable=False, server_default="0"))

    create("app_settings",
           sa.Column("id", sa.Integer, primary_key=True),
           sa.Column("key", sa.String(80), nullable=False, unique=True),
           sa.Column("value", sa.JSON),
           sa.Column("group", sa.String(40), nullable=False, server_default="general"),
           sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()))

    create("media_assets",
           sa.Column("id", sa.Integer, primary_key=True),
           sa.Column("url", sa.String(500), nullable=False), sa.Column("filename", sa.String(200), nullable=False),
           sa.Column("content_type", sa.String(60), nullable=False),
           sa.Column("size_bytes", sa.Integer, nullable=False),
           sa.Column("width", sa.Integer), sa.Column("height", sa.Integer),
           sa.Column("blurhash", sa.String(120)), sa.Column("alt", sa.String(200)),
           sa.Column("uploaded_by", sa.Integer, sa.ForeignKey("users.id")),
           sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()))

    refreshed = set(sa.inspect(bind).get_table_names())
    indexed = {("banners", "placement"), ("banners", "sort"), ("banners", "active"), ("banners", "slug"),
               ("offers", "sort"), ("offers", "active"), ("offers", "slug"),
               ("announcements", "placement"), ("announcements", "sort"), ("announcements", "active"), ("announcements", "slug"),
               ("categories", "sort"), ("categories", "active"), ("categories", "slug"),
               ("journal_articles", "sort"), ("journal_articles", "active"), ("journal_articles", "slug"),
               ("stores", "sort"), ("stores", "active"), ("stores", "slug"),
               ("faq_entries", "sort"), ("faq_entries", "active"), ("faq_entries", "topic"), ("faq_entries", "slug"),
               ("content_pages", "sort"), ("content_pages", "active"), ("content_pages", "slug"),
               ("product_images", "product_id"), ("app_settings", "key"), ("app_settings", "group")}
    for table, column in sorted(indexed):
        if table not in refreshed: continue
        name = f"ix_{table}_{column}"
        if name in {index["name"] for index in sa.inspect(bind).get_indexes(table)}: continue
        op.create_index(name, table, [column])

    product_columns = {column["name"] for column in sa.inspect(bind).get_columns("products")}
    for name, build in PRODUCT_COLUMNS:
        if name not in product_columns:
            op.add_column("products", build())
    for column in ("sort", "active"):
        name = f"ix_products_{column}"
        if name not in {index["name"] for index in sa.inspect(bind).get_indexes("products")}:
            op.create_index(name, "products", [column])


def downgrade():
    for column in ("active", "sort"):
        op.drop_index(f"ix_products_{column}", table_name="products")
    for name, _ in reversed(PRODUCT_COLUMNS):
        op.drop_column("products", name)
    for table in reversed(NEW_TABLES):
        op.drop_table(table)
