"""initial identity & marketplace

Revision ID: 0001
Revises:
Create Date: 2024-11-24
"""
from alembic import op
import sqlalchemy as sa

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

_TS_DEFAULT = sa.text("CURRENT_TIMESTAMP")
_PLATFORM_SHOP_UNIQUE_EXPR = (
    "(CASE WHEN `is_platform_shop` = 1 THEN _utf8mb4'Y' ELSE NULL END)"
)


def upgrade() -> None:
    # ---------- ROLES ----------
    op.create_table(
        "roles",
        sa.Column("id", sa.SmallInteger(), primary_key=True, autoincrement=True),
        sa.Column("code", sa.String(30), nullable=False),
        sa.Column("description", sa.String(255), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.UniqueConstraint("code", name="uq_roles_code"),
        mysql_engine="InnoDB",
        mysql_charset="utf8mb4",
    )

    # ---------- USERS ----------
    op.create_table(
        "users",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("full_name", sa.String(150), nullable=False),
        sa.Column("phone", sa.String(20), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.UniqueConstraint("email", name="uq_users_email"),
        mysql_engine="InnoDB",
        mysql_charset="utf8mb4",
    )
    op.create_index("ix_users_created_at", "users", ["created_at"])

    # ---------- USER_ROLES ----------
    op.create_table(
        "user_roles",
        sa.Column("user_id", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="RESTRICT"), primary_key=True),
        sa.Column("role_id", sa.SmallInteger(), sa.ForeignKey("roles.id", ondelete="RESTRICT"), primary_key=True),
        sa.Column("granted_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("granted_by", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("revoked_at", sa.DateTime(), nullable=True),
        mysql_engine="InnoDB",
        mysql_charset="utf8mb4",
    )
    op.create_index("ix_user_roles_user_id", "user_roles", ["user_id"])
    op.create_index("ix_user_roles_role_id", "user_roles", ["role_id"])
    op.create_index("ix_user_roles_active", "user_roles", ["user_id", "role_id", "revoked_at"])

    # ---------- SHOPS ----------
    op.create_table(
        "shops",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("owner_id", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("name", sa.String(150), nullable=False),
        sa.Column("slug", sa.String(160), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("logo_url", sa.String(500), nullable=True),
        sa.Column("banner_url", sa.String(500), nullable=True),
        sa.Column("contact_email", sa.String(255), nullable=False),
        sa.Column("contact_phone", sa.String(20), nullable=False),
        sa.Column("business_info", sa.JSON(), nullable=True),
        sa.Column("payout_account", sa.JSON(), nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default=sa.text("'PENDING'")),
        sa.Column("status_reason", sa.Text(), nullable=True),
        sa.Column("resubmit_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("is_platform_shop", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column(
            "is_platform_shop_uk",
            sa.CHAR(1),
            sa.Computed(_PLATFORM_SHOP_UNIQUE_EXPR, persisted=False),
            nullable=True,
        ),
        sa.Column("override_commission_rate", sa.Numeric(5, 4), nullable=True),
        sa.Column("approved_at", sa.DateTime(), nullable=True),
        sa.Column("suspended_at", sa.DateTime(), nullable=True),
        sa.Column("closed_at", sa.DateTime(), nullable=True),
        sa.Column("approved_by", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.UniqueConstraint("owner_id", name="uq_shops_owner_id"),
        sa.UniqueConstraint("slug", name="uq_shops_slug"),
        sa.UniqueConstraint("is_platform_shop_uk", name="uq_shops_platform_shop"),
        sa.CheckConstraint(
            "status IN ('PENDING','APPROVED','REJECTED','SUSPENDED','CLOSED')",
            name="chk_shops_status",
        ),
        sa.CheckConstraint(
            "override_commission_rate IS NULL OR (override_commission_rate >= 0 AND override_commission_rate <= 1)",
            name="chk_shops_commission_range",
        ),
        sa.CheckConstraint(
            "is_platform_shop = 0 OR (is_platform_shop = 1 AND override_commission_rate IS NOT NULL "
            "AND override_commission_rate = 0 AND status = 'APPROVED')",
            name="chk_shops_platform",
        ),
        mysql_engine="InnoDB",
        mysql_charset="utf8mb4",
    )
    op.create_index("ix_shops_status", "shops", ["status"])
    op.create_index("ix_shops_created_at", "shops", ["created_at"])

    # ---------- SHOP_STATUS_HISTORIES ----------
    op.create_table(
        "shop_status_histories",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("shop_id", sa.BigInteger(), sa.ForeignKey("shops.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("from_status", sa.String(20), nullable=True),
        sa.Column("to_status", sa.String(20), nullable=False),
        sa.Column("changed_by", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        mysql_engine="InnoDB",
        mysql_charset="utf8mb4",
    )
    op.create_index("ix_shop_status_histories_shop", "shop_status_histories", ["shop_id", "created_at"])

    # ---------- SYSTEM_CONFIGS ----------
    op.create_table(
        "system_configs",
        sa.Column("config_key", sa.String(100), primary_key=True),
        sa.Column("config_value", sa.String(500), nullable=False),
        sa.Column("value_type", sa.String(20), nullable=False),
        sa.Column("description", sa.String(255), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("updated_by", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.CheckConstraint(
            "value_type IN ('INTEGER','DECIMAL','STRING','BOOLEAN')",
            name="chk_system_configs_type",
        ),
        mysql_engine="InnoDB",
        mysql_charset="utf8mb4",
    )

    # ---------- SEED: ROLES ----------
    roles_table = sa.table(
        "roles",
        sa.column("code", sa.String),
        sa.column("description", sa.String),
    )
    op.bulk_insert(
        roles_table,
        [
            {"code": "ADMIN", "description": "Quản trị viên hệ thống"},
            {"code": "SELLER", "description": "Người bán hàng / Chủ shop"},
            {"code": "BUYER", "description": "Người mua hàng"},
        ],
    )


def downgrade() -> None:
    op.drop_table("system_configs")
    op.drop_table("shop_status_histories")
    op.drop_table("shops")
    op.drop_table("user_roles")
    op.drop_table("users")
    op.drop_table("roles")