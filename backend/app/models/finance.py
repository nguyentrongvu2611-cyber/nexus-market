from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Optional

from sqlalchemy import (
    BigInteger,
    CHAR,
    CheckConstraint,
    Computed,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    event,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import utcnow

if TYPE_CHECKING:
    from app.models.orders import SubOrder


# ============================================================== Commissions
class Commission(Base):
    __tablename__ = "commissions"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    sub_order_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("sub_orders.id", ondelete="RESTRICT"), nullable=False
    )
    shop_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("shops.id", ondelete="RESTRICT"), nullable=False
    )
    commission_base_amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    rate_snapshot: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    commission_amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    shop_net_amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    status: Mapped[str] = mapped_column(String(15), nullable=False, default="ESTIMATED")
    confirmed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    release_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    released_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    reversed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow
    )

    sub_order: Mapped["SubOrder"] = relationship(foreign_keys=[sub_order_id])

    __table_args__ = (
        UniqueConstraint("sub_order_id", name="uq_commissions_sub_order"),
        CheckConstraint(
            "status IN ('ESTIMATED','CONFIRMED','REVERSED','VOIDED')",
            name="chk_commissions_status",
        ),
        CheckConstraint("commission_amount >= 0", name="chk_commissions_amount"),
        Index("ix_commissions_shop_status", "shop_id", "status"),
        Index("ix_commissions_status_release", "status", "release_at"),
    )


# ============================================================== ShopBalance
class ShopBalance(Base):
    __tablename__ = "shop_balances"

    shop_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("shops.id", ondelete="RESTRICT"),
        primary_key=True,
    )
    pending_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    available_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    lifetime_earned_amount: Mapped[int] = mapped_column(
        BigInteger, nullable=False, default=0
    )
    lifetime_paid_out_amount: Mapped[int] = mapped_column(
        BigInteger, nullable=False, default=0
    )
    is_payout_frozen: Mapped[bool] = mapped_column(Integer, nullable=False, default=0)
    version: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow, onupdate=utcnow
    )

    __table_args__ = (
        CheckConstraint("pending_amount >= 0", name="chk_shop_balances_pending"),
        CheckConstraint("lifetime_earned_amount >= 0", name="chk_shop_balances_earned"),
        CheckConstraint(
            "lifetime_paid_out_amount >= 0", name="chk_shop_balances_paidout"
        ),
    )


# ============================================================== TransactionLedger
LEDGER_ACCOUNT_TYPES = (
    "ESCROW",
    "SHOP_PENDING",
    "SHOP_AVAILABLE",
    "PLATFORM_REVENUE",
    "PLATFORM_SUBSIDY",
    "EXTERNAL_CUSTOMER",
    "EXTERNAL_PAYOUT",
)
LEDGER_ENTRY_TYPES = (
    "PAYMENT_RECEIVED",
    "SUB_ORDER_COMPLETED",
    "SETTLEMENT_RELEASED",
    "PAYOUT_PAID",
    "ORDER_CANCELLED_REFUND",
    "COMPLETED_REFUND",
    "RETURN_SHIPPING_CHARGE",
    "ADJUSTMENT",
)


class TransactionLedger(Base):
    __tablename__ = "transaction_ledgers"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    journal_id: Mapped[str] = mapped_column(CHAR(36), nullable=False)
    entry_type: Mapped[str] = mapped_column(String(40), nullable=False)
    account_type: Mapped[str] = mapped_column(String(25), nullable=False)
    shop_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("shops.id", ondelete="RESTRICT"), nullable=True
    )
    sub_order_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("sub_orders.id", ondelete="RESTRICT"), nullable=True
    )
    parent_order_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("parent_orders.id", ondelete="RESTRICT"), nullable=True
    )
    payout_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    refund_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    reverses_entry_id: Mapped[Optional[int]] = mapped_column(
        BigInteger,
        ForeignKey("transaction_ledgers.id", ondelete="RESTRICT"),
        nullable=True,
    )
    idempotency_key: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow
    )

    __table_args__ = (
        UniqueConstraint("idempotency_key", name="uq_ledgers_idempotency"),
        CheckConstraint("amount <> 0", name="chk_ledgers_amount_nonzero"),
        CheckConstraint(
            "account_type IN ('ESCROW','SHOP_PENDING','SHOP_AVAILABLE',"
            "'PLATFORM_REVENUE','PLATFORM_SUBSIDY','EXTERNAL_CUSTOMER','EXTERNAL_PAYOUT')",
            name="chk_ledgers_account_type",
        ),
        CheckConstraint(
            "(account_type NOT IN ('SHOP_PENDING','SHOP_AVAILABLE')) "
            "OR shop_id IS NOT NULL",
            name="chk_ledgers_shop_required",
        ),
        Index("ix_ledgers_shop_acct_created", "shop_id", "account_type", "created_at"),
        Index("ix_ledgers_journal", "journal_id"),
        Index("ix_ledgers_sub_order", "sub_order_id"),
        Index("ix_ledgers_entry_type", "entry_type"),
    )


@event.listens_for(TransactionLedger, "before_update")
def _ledger_block_update(mapper, connection, target):
    raise RuntimeError("transaction_ledgers is append-only: UPDATE forbidden")


@event.listens_for(TransactionLedger, "before_delete")
def _ledger_block_delete(mapper, connection, target):
    raise RuntimeError("transaction_ledgers is append-only: DELETE forbidden")


# ============================================================== Refunds
class Refund(Base):
    __tablename__ = "refunds"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    payment_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("payments.id", ondelete="RESTRICT"), nullable=False
    )
    sub_order_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("sub_orders.id", ondelete="RESTRICT"), nullable=False
    )
    amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    reason_code: Mapped[str] = mapped_column(String(40), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="PENDING")
    provider_refund_id: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow
    )
    processed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)

    __table_args__ = (
        CheckConstraint("amount > 0", name="chk_refunds_amount"),
        CheckConstraint(
            "status IN ('PENDING','SUCCEEDED','FAILED')", name="chk_refunds_status"
        ),
        Index("ix_refunds_sub_order", "sub_order_id"),
        Index("ix_refunds_status", "status"),
    )


# ============================================================== ReturnRequests
_OPEN_RETURN_EXPR = (
    "(CASE WHEN `status` IN "
    "('REQUESTED','APPROVED','IN_TRANSIT','RECEIVED','DISPUTED') "
    "THEN `sub_order_id` ELSE NULL END)"
)


class ReturnRequest(Base):
    __tablename__ = "return_requests"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    sub_order_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("sub_orders.id", ondelete="RESTRICT"), nullable=False
    )
    reason_type: Mapped[str] = mapped_column(String(30), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    evidence_urls: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="REQUESTED")
    return_shipping_payer: Mapped[Optional[str]] = mapped_column(
        String(10), nullable=True
    )
    return_shipping_fee_amount: Mapped[int] = mapped_column(
        BigInteger, nullable=False, default=0
    )
    refund_amount: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    resolved_by: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    resolution_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow
    )
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)

    open_return_sub_order_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, Computed(_OPEN_RETURN_EXPR, persisted=False), nullable=True
    )

    __table_args__ = (
        UniqueConstraint(
            "open_return_sub_order_id", name="uq_returns_open_sub_order"
        ),
        CheckConstraint(
            "reason_type IN ('CHANGE_OF_MIND','DEFECTIVE','WRONG_ITEM','NOT_AS_DESCRIBED')",
            name="chk_returns_reason",
        ),
        CheckConstraint(
            "status IN ('REQUESTED','APPROVED','REJECTED','IN_TRANSIT',"
            "'RECEIVED','REFUNDED','DISPUTED')",
            name="chk_returns_status",
        ),
        CheckConstraint(
            "return_shipping_payer IS NULL "
            "OR return_shipping_payer IN ('CUSTOMER','SHOP')",
            name="chk_returns_payer",
        ),
        Index("ix_returns_sub_order", "sub_order_id"),
    )


# ============================================================== Payouts
class Payout(Base):
    __tablename__ = "payouts"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    shop_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("shops.id", ondelete="RESTRICT"), nullable=False
    )
    amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="REQUESTED")
    bank_account_snapshot: Mapped[dict] = mapped_column(JSON, nullable=False)
    journal_id: Mapped[Optional[str]] = mapped_column(CHAR(36), nullable=True)
    requested_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow
    )
    processed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)

    __table_args__ = (
        CheckConstraint("amount > 0", name="chk_payouts_amount"),
        CheckConstraint(
            "status IN ('REQUESTED','PROCESSING','PAID','FAILED','REJECTED')",
            name="chk_payouts_status",
        ),
        Index("ix_payouts_shop_status", "shop_id", "status"),
    )