"""catalog & orders

Revision ID: 0002
Revises: 0001
Create Date: 2024-11-24
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import mysql

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

_TS_DEFAULT = sa.text("CURRENT_TIMESTAMP")
_PAYMENT_SUCCEEDED_EXPR = (
    "(CASE WHEN `status` = 'SUCCEEDED' THEN `parent_order_id` ELSE NULL END)"
)


def upgrade() -> None:
    # ---------- CATEGORIES ----------
    op.create_table(
        "categories",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("name", sa.String(150), nullable=False),
        sa.Column("slug", sa.String(160), nullable=True),
        sa.Column("parent_id", sa.BigInteger(),
                  sa.ForeignKey("categories.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.UniqueConstraint("name", name="uq_categories_name"),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index("ix_categories_parent", "categories", ["parent_id"])

    # ---------- PRODUCTS ----------
    op.create_table(
        "products",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("shop_id", sa.BigInteger(),
                  sa.ForeignKey("shops.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("category_id", sa.BigInteger(),
                  sa.ForeignKey("categories.id", ondelete="SET NULL"), nullable=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("sku", sa.String(100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("price_amount", sa.BigInteger(), nullable=False),
        sa.Column("stock_quantity", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("reserved_quantity", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("image_urls", sa.JSON(), nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default=sa.text("'ACTIVE'")),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.UniqueConstraint("shop_id", "sku", name="uq_products_shop_sku"),
        sa.CheckConstraint("price_amount >= 0", name="chk_products_price"),
        sa.CheckConstraint("stock_quantity >= 0", name="chk_products_stock"),
        sa.CheckConstraint("reserved_quantity >= 0", name="chk_products_reserved"),
        sa.CheckConstraint(
            "reserved_quantity <= stock_quantity",
            name="chk_products_reserved_lte_stock",
        ),
        sa.CheckConstraint(
            "status IN ('ACTIVE','INACTIVE','DELETED')", name="chk_products_status"
        ),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index("ix_products_shop_status", "products", ["shop_id", "status"])
    op.create_index("ix_products_category_status", "products", ["category_id", "status"])
    op.create_index("ix_products_created_at", "products", ["created_at"])

    # ---------- VOUCHERS ----------
    op.create_table(
        "vouchers",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("shop_id", sa.BigInteger(),
                  sa.ForeignKey("shops.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("code", sa.String(50), nullable=False),
        sa.Column("description", sa.String(255), nullable=True),
        sa.Column("discount_type", sa.String(20), nullable=False),
        sa.Column("discount_value", sa.BigInteger(), nullable=False),
        sa.Column("max_discount_amount", sa.BigInteger(), nullable=True),
        sa.Column("min_order_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("usage_limit", sa.Integer(), nullable=True),
        sa.Column("used_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("per_user_limit", sa.Integer(), nullable=True),
        sa.Column("starts_at", sa.DateTime(), nullable=False),
        sa.Column("ends_at", sa.DateTime(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default=sa.text("'ACTIVE'")),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.UniqueConstraint("shop_id", "code", name="uq_vouchers_shop_code"),
        sa.CheckConstraint("discount_type IN ('PERCENT','FIXED')", name="chk_vouchers_type"),
        sa.CheckConstraint("discount_value >= 0", name="chk_vouchers_value"),
        sa.CheckConstraint(
            "status IN ('ACTIVE','INACTIVE','EXPIRED')", name="chk_vouchers_status"
        ),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index("ix_vouchers_shop_status", "vouchers", ["shop_id", "status"])

    # ---------- CARTS ----------
    op.create_table(
        "carts",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.BigInteger(),
                  sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.UniqueConstraint("user_id", name="uq_carts_user"),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )

    # ---------- CART_ITEMS ----------
    op.create_table(
        "cart_items",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("cart_id", sa.BigInteger(),
                  sa.ForeignKey("carts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", sa.BigInteger(),
                  sa.ForeignKey("products.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.UniqueConstraint("cart_id", "product_id", name="uq_cart_items_cart_product"),
        sa.CheckConstraint("quantity > 0", name="chk_cart_items_quantity"),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index("ix_cart_items_cart", "cart_items", ["cart_id"])

    # ---------- PARENT_ORDERS ----------
    op.create_table(
        "parent_orders",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("order_number", sa.String(50), nullable=False),
        sa.Column("customer_id", sa.BigInteger(),
                  sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("status", sa.String(30), nullable=False),
        sa.Column("payment_status", sa.String(25), nullable=False),
        sa.Column("items_subtotal_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("shop_discount_total_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("shipping_total_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("grand_total_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("sub_order_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("payment_method", sa.String(30), nullable=False),
        sa.Column("payment_expires_at", sa.DateTime(), nullable=True),
        sa.Column("paid_at", sa.DateTime(), nullable=True),
        sa.Column("shipping_address_snapshot", sa.JSON(), nullable=False),
        sa.Column("customer_note", sa.Text(), nullable=True),
        sa.Column("idempotency_key", sa.String(64), nullable=True),
        sa.Column("legacy_order_id", sa.BigInteger(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.UniqueConstraint("order_number", name="uq_parent_orders_number"),
        sa.UniqueConstraint(
            "customer_id", "idempotency_key", name="uq_parent_orders_idempotency"
        ),
        sa.UniqueConstraint("legacy_order_id", name="uq_parent_orders_legacy_id"),
        sa.CheckConstraint(
            "status IN ('AWAITING_PAYMENT','PAID','PARTIALLY_FULFILLED',"
            "'COMPLETED','CANCELLED','PAYMENT_EXPIRED')",
            name="chk_parent_orders_status",
        ),
        sa.CheckConstraint(
            "payment_status IN ('UNPAID','PAID','PARTIALLY_REFUNDED',"
            "'FULLY_REFUNDED','FAILED')",
            name="chk_parent_orders_payment_status",
        ),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index(
        "ix_parent_orders_customer_created",
        "parent_orders", ["customer_id", "created_at"],
    )
    op.create_index(
        "ix_parent_orders_status_expiry",
        "parent_orders", ["status", "payment_expires_at"],
    )

    # ---------- SUB_ORDERS ----------
    op.create_table(
        "sub_orders",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("sub_order_number", sa.String(60), nullable=False),
        sa.Column("parent_order_id", sa.BigInteger(),
                  sa.ForeignKey("parent_orders.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("shop_id", sa.BigInteger(),
                  sa.ForeignKey("shops.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("voucher_id", sa.BigInteger(),
                  sa.ForeignKey("vouchers.id", ondelete="SET NULL"), nullable=True),
        sa.Column("status", sa.String(25), nullable=False),
        sa.Column("items_subtotal_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("shop_discount_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("shipping_fee_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("total_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("commission_rate_snapshot", sa.Numeric(5, 4), nullable=False),
        sa.Column("carrier", sa.String(50), nullable=True),
        sa.Column("tracking_number", sa.String(100), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(), nullable=True),
        sa.Column("shipped_at", sa.DateTime(), nullable=True),
        sa.Column("delivered_at", sa.DateTime(), nullable=True),
        sa.Column("complaint_deadline_at", sa.DateTime(), nullable=True),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(), nullable=True),
        sa.Column("cancelled_by_type", sa.String(15), nullable=True),
        sa.Column("cancel_reason_code", sa.String(40), nullable=True),
        sa.Column("legacy_order_id", sa.BigInteger(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.UniqueConstraint("sub_order_number", name="uq_sub_orders_number"),
        sa.UniqueConstraint(
            "parent_order_id", "shop_id", name="uq_sub_orders_parent_shop"
        ),
        sa.UniqueConstraint("legacy_order_id", name="uq_sub_orders_legacy_id"),
        sa.CheckConstraint(
            "status IN ('AWAITING_PAYMENT','CONFIRMED','PROCESSING','SHIPPED',"
            "'DELIVERED','COMPLETED','CANCELLED','RETURN_REQUESTED',"
            "'RETURNED','REFUNDED')",
            name="chk_sub_orders_status",
        ),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index(
        "ix_sub_orders_shop_status_created",
        "sub_orders", ["shop_id", "status", "created_at"],
    )
    op.create_index("ix_sub_orders_parent", "sub_orders", ["parent_order_id"])
    op.create_index(
        "ix_sub_orders_status_deadline",
        "sub_orders", ["status", "complaint_deadline_at"],
    )

    # ---------- ORDER_ITEMS ----------
    op.create_table(
        "order_items",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("sub_order_id", sa.BigInteger(),
                  sa.ForeignKey("sub_orders.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("product_id", sa.BigInteger(),
                  sa.ForeignKey("products.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("product_name_snapshot", sa.String(255), nullable=False),
        sa.Column("sku_snapshot", sa.String(100), nullable=True),
        sa.Column("image_snapshot", sa.String(500), nullable=True),
        sa.Column("unit_price_amount", sa.BigInteger(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("line_subtotal_amount", sa.BigInteger(), nullable=False),
        sa.Column("discount_allocated_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("line_net_amount", sa.BigInteger(), nullable=False),
        sa.Column("commission_rate_snapshot", sa.Numeric(5, 4), nullable=False),
        sa.Column("legacy_item_id", sa.BigInteger(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.CheckConstraint("quantity > 0", name="chk_order_items_quantity"),
        sa.CheckConstraint("line_subtotal_amount >= 0", name="chk_order_items_subtotal"),
        sa.CheckConstraint("line_net_amount >= 0", name="chk_order_items_net"),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index("ix_order_items_sub_order", "order_items", ["sub_order_id"])
    op.create_index("ix_order_items_product", "order_items", ["product_id"])
    op.create_index(
        "uq_order_items_legacy_id", "order_items", ["legacy_item_id"], unique=True
    )

# ---------- VOUCHER_USAGES ----------
    op.create_table(
        "voucher_usages",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("voucher_id", sa.BigInteger(),
                  sa.ForeignKey("vouchers.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("customer_id", sa.BigInteger(),
                  sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("sub_order_id", sa.BigInteger(),
                  sa.ForeignKey("sub_orders.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("discount_amount", sa.BigInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.UniqueConstraint("sub_order_id", name="uq_voucher_usages_sub_order"),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index("ix_voucher_usages_voucher_customer", "voucher_usages", ["voucher_id", "customer_id"])


def downgrade() -> None:
    op.drop_table("voucher_usages")
    op.drop_table("order_items")
    op.drop_table("sub_orders")
    op.drop_table("parent_orders")
    op.drop_table("cart_items")
    op.drop_table("carts")
    op.drop_table("vouchers")
    op.drop_table("products")
    op.drop_table("categories")