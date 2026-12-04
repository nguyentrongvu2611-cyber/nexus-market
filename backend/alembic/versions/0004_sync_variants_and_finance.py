"""sync product variants and finance schema

Revision ID: 0004
Revises: e82af45e4933
Create Date: 2026-11-18
"""
from alembic import op
import sqlalchemy as sa

revision = "0004"
down_revision = "e82af45e4933"
branch_labels = None
depends_on = None


def _drop_check_if_exists(conn, table_name: str, check_name: str) -> None:
    exists = conn.execute(
        sa.text(
            "SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS "
            "WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = :t "
            "AND CONSTRAINT_NAME = :c AND CONSTRAINT_TYPE = 'CHECK'"
        ),
        {"t": table_name, "c": check_name},
    ).scalar()
    if exists:
        op.execute(f"ALTER TABLE `{table_name}` DROP CHECK `{check_name}`")


def _drop_fk_if_exists(conn, table_name: str, fk_name: str) -> None:
    exists = conn.execute(
        sa.text(
            "SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS "
            "WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = :t "
            "AND CONSTRAINT_NAME = :c AND CONSTRAINT_TYPE = 'FOREIGN KEY'"
        ),
        {"t": table_name, "c": fk_name},
    ).scalar()
    if exists:
        op.drop_constraint(fk_name, table_name, type_="foreignkey")


def _drop_uq_if_exists(conn, table_name: str, uq_name: str) -> None:
    exists = conn.execute(
        sa.text(
            "SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS "
            "WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = :t "
            "AND CONSTRAINT_NAME = :c AND CONSTRAINT_TYPE = 'UNIQUE'"
        ),
        {"t": table_name, "c": uq_name},
    ).scalar()
    if exists:
        op.drop_constraint(uq_name, table_name, type_="unique")


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing_tables = inspector.get_table_names()

    # 1. Đồng bộ bảng products
    for chk in [
        "chk_products_reserved_lte_stock",
        "chk_products_price",
        "chk_products_stock",
        "chk_products_reserved",
        "chk_products_status",
    ]:
        _drop_check_if_exists(conn, "products", chk)

    _drop_uq_if_exists(conn, "products", "uq_products_shop_sku")

    prod_cols = [c["name"] for c in inspector.get_columns("products")]
    for col in ["sku", "price_amount", "stock_quantity", "reserved_quantity"]:
        if col in prod_cols:
            op.drop_column("products", col)

    prod_cols = [c["name"] for c in sa.inspect(conn).get_columns("products")]
    if "nexus_code" not in prod_cols:
        op.add_column("products", sa.Column("nexus_code", sa.String(50), nullable=False))
    if "brand_name" not in prod_cols:
        op.add_column("products", sa.Column("brand_name", sa.String(100), nullable=True))
    if "short_description" not in prod_cols:
        op.add_column("products", sa.Column("short_description", sa.Text(), nullable=True))
    if "seo_title" not in prod_cols:
        op.add_column("products", sa.Column("seo_title", sa.String(255), nullable=True))
    if "seo_description" not in prod_cols:
        op.add_column("products", sa.Column("seo_description", sa.Text(), nullable=True))

    prod_uqs = [u["name"] for u in sa.inspect(conn).get_unique_constraints("products")]
    if "uq_products_nexus_code" not in prod_uqs:
        op.create_unique_constraint("uq_products_nexus_code", "products", ["nexus_code"])

    op.create_check_constraint(
        "chk_products_status",
        "products",
        "status IN ('DRAFT','PENDING','ACTIVE','REJECTED','HIDDEN','DELETED')",
    )

    # 2. Tạo bảng product_attributes
    if "product_attributes" not in existing_tables:
        op.create_table(
            "product_attributes",
            sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
            sa.Column("product_id", sa.BigInteger(), sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False),
            sa.Column("name", sa.String(50), nullable=False),
            sa.Column("options", sa.JSON(), nullable=False),
            mysql_engine="InnoDB",
            mysql_charset="utf8mb4",
        )

    # 3. Tạo bảng product_variants
    if "product_variants" not in existing_tables:
        op.create_table(
            "product_variants",
            sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
            sa.Column("product_id", sa.BigInteger(), sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False),
            sa.Column("sku", sa.String(100), nullable=False),
            sa.Column("barcode", sa.String(100), nullable=True),
            sa.Column("option_values", sa.JSON(), nullable=False),
            sa.Column("price_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
            sa.Column("sale_price", sa.BigInteger(), nullable=True),
            sa.Column("cost_price", sa.BigInteger(), nullable=True),
            sa.Column("stock_quantity", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("reserved_quantity", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("weight_g", sa.Integer(), nullable=False, server_default=sa.text("500")),
            sa.Column("image_url", sa.Text(), nullable=True),
            sa.Column("status", sa.String(20), nullable=False, server_default=sa.text("'ACTIVE'")),
            sa.CheckConstraint("price_amount >= 0", name="chk_variants_price"),
            sa.CheckConstraint("stock_quantity >= 0", name="chk_variants_stock"),
            sa.CheckConstraint("reserved_quantity >= 0", name="chk_variants_reserved"),
            mysql_engine="InnoDB",
            mysql_charset="utf8mb4",
        )
        op.create_index("ix_product_variants_product", "product_variants", ["product_id"])
        op.create_index("ix_product_variants_sku", "product_variants", ["sku"])

    # 4. Đồng bộ bảng payments
    pay_cols = [c["name"] for c in sa.inspect(conn).get_columns("payments")]
    if "payment_method" in pay_cols:
        op.drop_column("payments", "payment_method")
    if "transaction_id" in pay_cols:
        op.drop_column("payments", "transaction_id")
    if "provider" not in pay_cols:
        op.add_column("payments", sa.Column("provider", sa.String(30), nullable=False))
    if "provider_txn_id" not in pay_cols:
        op.add_column("payments", sa.Column("provider_txn_id", sa.String(100), nullable=True))
    if "raw_response" not in pay_cols:
        op.add_column("payments", sa.Column("raw_response", sa.JSON(), nullable=True))
    if "succeeded_parent_id" not in pay_cols:
        op.add_column(
            "payments",
            sa.Column(
                "succeeded_parent_id",
                sa.BigInteger(),
                sa.Computed("(CASE WHEN `status` = 'SUCCEEDED' THEN `parent_order_id` ELSE NULL END)", persisted=False),
                nullable=True,
            ),
        )
    pay_uqs = [u["name"] for u in sa.inspect(conn).get_unique_constraints("payments")]
    if "uq_payments_provider_txn" not in pay_uqs:
        op.create_unique_constraint("uq_payments_provider_txn", "payments", ["provider", "provider_txn_id"])
    if "uq_payments_succeeded_parent" not in pay_uqs:
        op.create_unique_constraint("uq_payments_succeeded_parent", "payments", ["succeeded_parent_id"])

    # 5. Đồng bộ bảng payouts
    _drop_check_if_exists(conn, "payouts", "chk_payouts_status")
    _drop_uq_if_exists(conn, "payouts", "uq_payouts_number")
    _drop_fk_if_exists(conn, "payouts", "payouts_ibfk_2")

    payout_cols = [c["name"] for c in sa.inspect(conn).get_columns("payouts")]
    for col in ["payout_number", "bank_snapshot", "failure_reason", "processed_by"]:
        if col in payout_cols:
            op.drop_column("payouts", col)

    payout_cols = [c["name"] for c in sa.inspect(conn).get_columns("payouts")]
    if "bank_account_snapshot" not in payout_cols:
        op.add_column("payouts", sa.Column("bank_account_snapshot", sa.JSON(), nullable=False))
    if "journal_id" not in payout_cols:
        op.add_column("payouts", sa.Column("journal_id", sa.CHAR(36), nullable=True))

    op.create_check_constraint(
        "chk_payouts_status",
        "payouts",
        "status IN ('REQUESTED','PROCESSING','PAID','FAILED','REJECTED')",
    )


def downgrade() -> None:
    pass