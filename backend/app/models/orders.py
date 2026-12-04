from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Optional

from sqlalchemy import (
    BigInteger,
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
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin, utcnow

if TYPE_CHECKING:
    from app.models.marketplace import Shop

_PAYMENT_SUCCEEDED_EXPR = (
    "(CASE WHEN `status` = 'SUCCEEDED' THEN `parent_order_id` ELSE NULL END)"
)


# -------------------------------------------------------------- ParentOrder
class ParentOrder(TimestampMixin, Base):
    __tablename__ = "parent_orders"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    order_number: Mapped[str] = mapped_column(String(50), nullable=False)
    customer_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(30), nullable=False)
    payment_status: Mapped[str] = mapped_column(String(25), nullable=False)
    items_subtotal_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    shop_discount_total_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    platform_voucher_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    platform_discount_total_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    freeship_voucher_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    shipping_discount_total_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    shipping_total_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    grand_total_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    sub_order_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    payment_method: Mapped[str] = mapped_column(String(30), nullable=False)
    payment_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    paid_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    shipping_address_snapshot: Mapped[dict] = mapped_column(JSON, nullable=False)
    customer_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    idempotency_key: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    legacy_order_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, nullable=True, unique=True
    )
    

    sub_orders: Mapped[list["SubOrder"]] = relationship(
        back_populates="parent_order", order_by="SubOrder.id"
    )
    payments: Mapped[list["Payment"]] = relationship(
        back_populates="parent_order", order_by="Payment.id"
    )

    __table_args__ = (
        UniqueConstraint("order_number", name="uq_parent_orders_number"),
        UniqueConstraint(
            "customer_id", "idempotency_key", name="uq_parent_orders_idempotency"
        ),
        CheckConstraint(
            "status IN ('AWAITING_PAYMENT','PAID','PARTIALLY_FULFILLED',"
            "'COMPLETED','CANCELLED','PAYMENT_EXPIRED')",
            name="chk_parent_orders_status",
        ),
        CheckConstraint(
            "payment_status IN ('UNPAID','PAID','PARTIALLY_REFUNDED',"
            "'FULLY_REFUNDED','FAILED')",
            name="chk_parent_orders_payment_status",
        ),
        Index("ix_parent_orders_customer_created", "customer_id", "created_at"),
        Index("ix_parent_orders_status_expiry", "status", "payment_expires_at"),
    )


# -------------------------------------------------------------- SubOrder
class SubOrder(TimestampMixin, Base):
    __tablename__ = "sub_orders"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    sub_order_number: Mapped[str] = mapped_column(String(60), nullable=False)
    parent_order_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("parent_orders.id", ondelete="RESTRICT"), nullable=False
    )
    shop_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("shops.id", ondelete="RESTRICT"), nullable=False
    )
    voucher_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("vouchers.id", ondelete="SET NULL"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(25), nullable=False)
    items_subtotal_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    shop_discount_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    platform_discount_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    shipping_discount_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    shipping_fee_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    total_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    commission_rate_snapshot: Mapped[Decimal] = mapped_column(
        Numeric(5, 4), nullable=False
    )
    carrier: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    tracking_number: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    confirmed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    shipped_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    delivered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    complaint_deadline_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(), nullable=True
    )
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    cancelled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    cancelled_by_type: Mapped[Optional[str]] = mapped_column(String(15), nullable=True)
    cancel_reason_code: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    legacy_order_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, nullable=True, unique=True
    )

    parent_order: Mapped[ParentOrder] = relationship(back_populates="sub_orders")
    shop: Mapped["Shop"] = relationship(foreign_keys=[shop_id])
    items: Mapped[list["OrderItem"]] = relationship(
        back_populates="sub_order", order_by="OrderItem.id"
    )

    __table_args__ = (
        UniqueConstraint("sub_order_number", name="uq_sub_orders_number"),
        UniqueConstraint(
            "parent_order_id", "shop_id", name="uq_sub_orders_parent_shop"
        ),
        CheckConstraint(
            "status IN ('AWAITING_PAYMENT','CONFIRMED','PROCESSING','SHIPPED',"
            "'DELIVERED','COMPLETED','CANCELLED','RETURN_REQUESTED',"
            "'RETURNED','REFUNDED')",
            name="chk_sub_orders_status",
        ),
        Index("ix_sub_orders_shop_status_created", "shop_id", "status", "created_at"),
        Index("ix_sub_orders_parent", "parent_order_id"),
        Index("ix_sub_orders_status_deadline", "status", "complaint_deadline_at"),
    )


# -------------------------------------------------------------- OrderItem
class OrderItem(Base):
    __tablename__ = "order_items"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    sub_order_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("sub_orders.id", ondelete="RESTRICT"), nullable=False
    )
    product_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("products.id", ondelete="RESTRICT"), nullable=False
    )
    product_name_snapshot: Mapped[str] = mapped_column(String(255), nullable=False)
    sku_snapshot: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    image_snapshot: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    unit_price_amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    line_subtotal_amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    discount_allocated_amount: Mapped[int] = mapped_column(
        BigInteger, nullable=False, default=0
    )
    line_net_amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    commission_rate_snapshot: Mapped[Decimal] = mapped_column(
        Numeric(5, 4), nullable=False
    )
    legacy_item_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, nullable=True, unique=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow
    )

    sub_order: Mapped[SubOrder] = relationship(back_populates="items")

    __table_args__ = (
        CheckConstraint("quantity > 0", name="chk_order_items_quantity"),
        CheckConstraint("line_subtotal_amount >= 0", name="chk_order_items_subtotal"),
        CheckConstraint("line_net_amount >= 0", name="chk_order_items_net"),
        Index("ix_order_items_sub_order", "sub_order_id"),
        Index("ix_order_items_product", "product_id"),
    )


# -------------------------------------------------------------- VoucherUsage
class VoucherUsage(Base):
    __tablename__ = "voucher_usages"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    voucher_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("vouchers.id", ondelete="RESTRICT"), nullable=False
    )
    customer_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    sub_order_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("sub_orders.id", ondelete="RESTRICT"),
        nullable=False,
    )
    discount_amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow
    )

    __table_args__ = (
        UniqueConstraint("sub_order_id", name="uq_voucher_usages_sub_order"),
        Index("ix_voucher_usages_voucher_customer", "voucher_id", "customer_id"),
    )


# -------------------------------------------------------------- Payment
class Payment(Base):
    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    parent_order_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("parent_orders.id", ondelete="RESTRICT"), nullable=False
    )
    provider: Mapped[str] = mapped_column(String(30), nullable=False)
    provider_txn_id: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="PENDING")
    raw_response: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    paid_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow
    )

    succeeded_parent_id: Mapped[Optional[int]] = mapped_column(
        BigInteger,
        Computed(_PAYMENT_SUCCEEDED_EXPR, persisted=False),
        nullable=True,
    )

    parent_order: Mapped[ParentOrder] = relationship(back_populates="payments")

    __table_args__ = (
        UniqueConstraint(
            "provider", "provider_txn_id", name="uq_payments_provider_txn"
        ),
        UniqueConstraint(
            "succeeded_parent_id", name="uq_payments_succeeded_parent"
        ),
        CheckConstraint(
            "status IN ('PENDING','SUCCEEDED','FAILED','EXPIRED')",
            name="chk_payments_status",
        ),
        Index("ix_payments_parent_status", "parent_order_id", "status"),
    )