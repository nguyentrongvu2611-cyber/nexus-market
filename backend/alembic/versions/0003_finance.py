"""finance: commissions, balances, ledgers, payments, refunds, returns, payouts

Revision ID: 0003
Revises: 0002
Create Date: 2024-11-24
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import mysql

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

_TS_DEFAULT = sa.text("CURRENT_TIMESTAMP")
_OPEN_RETURN_EXPR = (
    "(CASE WHEN `status` IN "
    "('REQUESTED','APPROVED','IN_TRANSIT','RECEIVED','DISPUTED') "
    "THEN `sub_order_id` ELSE NULL END)"
)


def upgrade() -> None:
    # ---------- COMMISSIONS ----------
    op.create_table(
        "commissions",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("sub_order_id", sa.BigInteger(),
                  sa.ForeignKey("sub_orders.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("shop_id", sa.BigInteger(),
                  sa.ForeignKey("shops.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("commission_base_amount", sa.BigInteger(), nullable=False),
        sa.Column("rate_snapshot", sa.Numeric(5, 4), nullable=False),
        sa.Column("commission_amount", sa.BigInteger(), nullable=False),
        sa.Column("shop_net_amount", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(15), nullable=False, server_default=sa.text("'ESTIMATED'")),
        sa.Column("confirmed_at", sa.DateTime(), nullable=True),
        sa.Column("release_at", sa.DateTime(), nullable=True),
        sa.Column("released_at", sa.DateTime(), nullable=True),
        sa.Column("reversed_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.UniqueConstraint("sub_order_id", name="uq_commissions_sub_order"),
        sa.CheckConstraint(
            "status IN ('ESTIMATED','CONFIRMED','REVERSED','VOIDED')",
            name="chk_commissions_status",
        ),
        sa.CheckConstraint("commission_amount >= 0", name="chk_commissions_amount"),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index("ix_commissions_shop_status", "commissions", ["shop_id", "status"])
    op.create_index("ix_commissions_status_release", "commissions", ["status", "release_at"])

    # ---------- SHOP_BALANCES ----------
    op.create_table(
        "shop_balances",
        sa.Column("shop_id", sa.BigInteger(),
                  sa.ForeignKey("shops.id", ondelete="RESTRICT"), primary_key=True),
        sa.Column("pending_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("available_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("lifetime_earned_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("lifetime_paid_out_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("is_payout_frozen", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("version", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.CheckConstraint("pending_amount >= 0", name="chk_shop_balances_pending"),
        sa.CheckConstraint("lifetime_earned_amount >= 0", name="chk_shop_balances_earned"),
        sa.CheckConstraint("lifetime_paid_out_amount >= 0", name="chk_shop_balances_paidout"),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )

    # ---------- PAYMENTS (TẠO TRƯỚC REFUNDS) ----------
    op.create_table(
        "payments",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("parent_order_id", sa.BigInteger(),
                  sa.ForeignKey("parent_orders.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("payment_method", sa.String(30), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default=sa.text("'PENDING'")),
        sa.Column("transaction_id", sa.String(100), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("paid_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("amount > 0", name="chk_payments_amount"),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index("ix_payments_parent_order", "payments", ["parent_order_id"])

    # ---------- TRANSACTION_LEDGERS ----------
    op.create_table(
        "transaction_ledgers",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("journal_id", sa.CHAR(36), nullable=False),
        sa.Column("entry_type", sa.String(40), nullable=False),
        sa.Column("account_type", sa.String(25), nullable=False),
        sa.Column("shop_id", sa.BigInteger(),
                  sa.ForeignKey("shops.id", ondelete="RESTRICT"), nullable=True),
        sa.Column("sub_order_id", sa.BigInteger(),
                  sa.ForeignKey("sub_orders.id", ondelete="RESTRICT"), nullable=True),
        sa.Column("parent_order_id", sa.BigInteger(),
                  sa.ForeignKey("parent_orders.id", ondelete="RESTRICT"), nullable=True),
        sa.Column("payout_id", sa.BigInteger(), nullable=True),
        sa.Column("refund_id", sa.BigInteger(), nullable=True),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("reverses_entry_id", sa.BigInteger(),
                  sa.ForeignKey("transaction_ledgers.id", ondelete="RESTRICT"), nullable=True),
        sa.Column("idempotency_key", sa.String(100), nullable=False),
        sa.Column("description", sa.String(255), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.UniqueConstraint("idempotency_key", name="uq_ledgers_idempotency"),
        sa.CheckConstraint("amount <> 0", name="chk_ledgers_amount_nonzero"),
        sa.CheckConstraint(
            "account_type IN ('ESCROW','SHOP_PENDING','SHOP_AVAILABLE',"
            "'PLATFORM_REVENUE','EXTERNAL_CUSTOMER','EXTERNAL_PAYOUT')",
            name="chk_ledgers_account_type",
        ),
        sa.CheckConstraint(
            "(account_type NOT IN ('SHOP_PENDING','SHOP_AVAILABLE')) "
            "OR shop_id IS NOT NULL",
            name="chk_ledgers_shop_required",
        ),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index("ix_ledgers_shop_acct_created", "transaction_ledgers",
                    ["shop_id", "account_type", "created_at"])
    op.create_index("ix_ledgers_journal", "transaction_ledgers", ["journal_id"])
    op.create_index("ix_ledgers_sub_order", "transaction_ledgers", ["sub_order_id"])
    op.create_index("ix_ledgers_entry_type", "transaction_ledgers", ["entry_type"])

    # ---------- REFUNDS ----------
    op.create_table(
        "refunds",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("payment_id", sa.BigInteger(),
                  sa.ForeignKey("payments.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("sub_order_id", sa.BigInteger(),
                  sa.ForeignKey("sub_orders.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("reason_code", sa.String(40), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default=sa.text("'PENDING'")),
        sa.Column("provider_refund_id", sa.String(100), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("processed_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("amount > 0", name="chk_refunds_amount"),
        sa.CheckConstraint(
            "status IN ('PENDING','SUCCEEDED','FAILED')", name="chk_refunds_status"
        ),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index("ix_refunds_sub_order", "refunds", ["sub_order_id"])
    op.create_index("ix_refunds_status", "refunds", ["status"])

    # ---------- RETURN_REQUESTS ----------
    op.create_table(
        "return_requests",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("sub_order_id", sa.BigInteger(),
                  sa.ForeignKey("sub_orders.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("reason_type", sa.String(30), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("evidence_urls", sa.JSON(), nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default=sa.text("'REQUESTED'")),
        sa.Column("return_shipping_payer", sa.String(10), nullable=True),
        sa.Column("return_shipping_fee_amount", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("refund_amount", sa.BigInteger(), nullable=True),
        sa.Column("resolved_by", sa.BigInteger(),
                  sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("resolution_note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("resolved_at", sa.DateTime(), nullable=True),
        sa.Column(
            "open_return_uk",
            sa.BigInteger(),
            sa.Computed(_OPEN_RETURN_EXPR, persisted=False),
            nullable=True,
        ),
        sa.UniqueConstraint("open_return_uk", name="uq_return_requests_open_sub_order"),
        sa.CheckConstraint(
            "status IN ('REQUESTED','APPROVED','REJECTED','IN_TRANSIT','RECEIVED','COMPLETED','DISPUTED','CANCELLED')",
            name="chk_return_requests_status",
        ),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index("ix_return_requests_sub_order", "return_requests", ["sub_order_id"])
    op.create_index("ix_return_requests_status", "return_requests", ["status"])

    # ---------- PAYOUTS ----------
    op.create_table(
        "payouts",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("payout_number", sa.String(50), nullable=False),
        sa.Column("shop_id", sa.BigInteger(),
                  sa.ForeignKey("shops.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default=sa.text("'REQUESTED'")),
        sa.Column("bank_snapshot", sa.JSON(), nullable=False),
        sa.Column("failure_reason", sa.Text(), nullable=True),
        sa.Column("requested_at", sa.DateTime(), nullable=False, server_default=_TS_DEFAULT),
        sa.Column("processed_at", sa.DateTime(), nullable=True),
        sa.Column("processed_by", sa.BigInteger(),
                  sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.UniqueConstraint("payout_number", name="uq_payouts_number"),
        sa.CheckConstraint("amount > 0", name="chk_payouts_amount"),
        sa.CheckConstraint(
            "status IN ('REQUESTED','PROCESSING','SUCCEEDED','FAILED','CANCELLED')",
            name="chk_payouts_status",
        ),
        mysql_engine="InnoDB", mysql_charset="utf8mb4",
    )
    op.create_index("ix_payouts_shop_status", "payouts", ["shop_id", "status"])


def downgrade() -> None:
    op.drop_table("payouts")
    op.drop_table("return_requests")
    op.drop_table("refunds")
    op.drop_table("transaction_ledgers")
    op.drop_table("payments")
    op.drop_table("shop_balances")
    op.drop_table("commissions")