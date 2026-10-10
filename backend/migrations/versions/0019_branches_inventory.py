"""Create branches and seed all existing stock into the online/main location."""
from alembic import op
import sqlalchemy as sa

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "branches",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(40), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("address", sa.String(300), nullable=True),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("is_online_source", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_branches_code", "branches", ["code"], unique=True)
    op.create_table(
        "inventory_levels",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("variant_id", sa.Integer(), sa.ForeignKey("product_variants.id"), nullable=False),
        sa.Column("branch_id", sa.Integer(), sa.ForeignKey("branches.id"), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("variant_id", "branch_id"),
        sa.CheckConstraint("quantity >= 0", name="inventory_nonnegative"),
    )
    op.create_index("ix_inventory_levels_variant_id", "inventory_levels", ["variant_id"])
    op.create_index("ix_inventory_levels_branch_id", "inventory_levels", ["branch_id"])
    op.create_table(
        "inventory_movements",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("variant_id", sa.Integer(), sa.ForeignKey("product_variants.id"), nullable=False),
        sa.Column("branch_id", sa.Integer(), sa.ForeignKey("branches.id"), nullable=False),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("delta", sa.Integer(), nullable=False),
        sa.Column("quantity_after", sa.Integer(), nullable=False),
        sa.Column("reason", sa.String(40), nullable=False),
        sa.Column("reference", sa.String(100), nullable=True),
        sa.Column("note", sa.String(300), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_inventory_movements_variant_id", "inventory_movements", ["variant_id"])
    op.create_index("ix_inventory_movements_branch_id", "inventory_movements", ["branch_id"])

    bind = op.get_bind()
    bind.execute(sa.text("INSERT INTO branches (code, name, address, active, is_online_source, created_at) "
                         "VALUES ('main', 'Main location', NULL, TRUE, TRUE, CURRENT_TIMESTAMP)"))
    main_id = bind.execute(sa.text("SELECT id FROM branches WHERE code = 'main'")).scalar_one()
    bind.execute(sa.text("INSERT INTO inventory_levels (variant_id, branch_id, quantity, updated_at) "
                         "SELECT id, :branch_id, stock, CURRENT_TIMESTAMP FROM product_variants"),
                 {"branch_id": main_id})
    bind.execute(sa.text("INSERT INTO inventory_movements "
                         "(variant_id, branch_id, actor_id, delta, quantity_after, reason, reference, note, created_at) "
                         "SELECT id, :branch_id, NULL, stock, stock, 'opening', NULL, 'Existing catalog stock', CURRENT_TIMESTAMP "
                         "FROM product_variants WHERE stock > 0"), {"branch_id": main_id})


def downgrade():
    op.drop_table("inventory_movements")
    op.drop_table("inventory_levels")
    op.drop_table("branches")
