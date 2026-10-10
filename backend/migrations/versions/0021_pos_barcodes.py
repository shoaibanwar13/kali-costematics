"""Unique variant barcodes and branch counter receipts."""
from alembic import op
import sqlalchemy as sa

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("product_variants", sa.Column("barcode", sa.String(64), nullable=True))
    connection = op.get_bind()
    ids = connection.execute(sa.text("SELECT id FROM product_variants")).scalars().all()
    for variant_id in ids:
        connection.execute(sa.text("UPDATE product_variants SET barcode = :barcode WHERE id = :id"),
                           {"id": variant_id, "barcode": f"KALI{variant_id:010d}"})
    op.create_index("ix_product_variants_barcode", "product_variants", ["barcode"], unique=True)
    op.create_table(
        "pos_sales",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("number", sa.String(40), nullable=False),
        sa.Column("request_key", sa.String(80), nullable=False),
        sa.Column("branch_id", sa.Integer(), sa.ForeignKey("branches.id"), nullable=False),
        sa.Column("cashier_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("payment_method", sa.String(20), nullable=False),
        sa.Column("subtotal_cents", sa.Integer(), nullable=False),
        sa.Column("total_cents", sa.Integer(), nullable=False),
        sa.Column("tendered_cents", sa.Integer(), nullable=False),
        sa.Column("change_cents", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_pos_sales_number", "pos_sales", ["number"], unique=True)
    op.create_index("ix_pos_sales_request_key", "pos_sales", ["request_key"], unique=True)
    op.create_index("ix_pos_sales_branch_id", "pos_sales", ["branch_id"])
    op.create_table(
        "pos_sale_items",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("sale_id", sa.Integer(), sa.ForeignKey("pos_sales.id"), nullable=False),
        sa.Column("product_id", sa.Integer(), sa.ForeignKey("products.id"), nullable=False),
        sa.Column("variant_id", sa.Integer(), sa.ForeignKey("product_variants.id"), nullable=False),
        sa.Column("product_name", sa.String(160), nullable=False),
        sa.Column("variant_name", sa.String(80), nullable=False),
        sa.Column("sku", sa.String(64), nullable=False),
        sa.Column("barcode", sa.String(64), nullable=True),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("unit_price_cents", sa.Integer(), nullable=False),
        sa.Column("line_total_cents", sa.Integer(), nullable=False),
    )
    op.create_index("ix_pos_sale_items_sale_id", "pos_sale_items", ["sale_id"])


def downgrade():
    op.drop_table("pos_sale_items")
    op.drop_table("pos_sales")
    op.drop_index("ix_product_variants_barcode", table_name="product_variants")
    op.drop_column("product_variants", "barcode")
