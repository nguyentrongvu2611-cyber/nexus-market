from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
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
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin, utcnow

if TYPE_CHECKING:
    from app.models.identity import User

SHOP_STATUSES = ("PENDING", "APPROVED", "REJECTED", "SUSPENDED", "CLOSED")

_PLATFORM_SHOP_UNIQUE_EXPR = (
    "(CASE WHEN `is_platform_shop` = 1 THEN _utf8mb4'Y' ELSE NULL END)"
)


class Shop(TimestampMixin, Base):
    __tablename__ = "shops"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    owner_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    slug: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    logo_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    banner_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    contact_email: Mapped[str] = mapped_column(String(255), nullable=False)
    contact_phone: Mapped[str] = mapped_column(String(20), nullable=False)
    business_info: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    payout_account: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)

    status: Mapped[str] = mapped_column(String(20), nullable=False, default="PENDING")
    status_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    resubmit_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_platform_shop: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    is_platform_shop_uk: Mapped[Optional[str]] = mapped_column(
        CHAR(1),
        Computed(_PLATFORM_SHOP_UNIQUE_EXPR, persisted=False),
        nullable=True,
    )
    override_commission_rate: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(5, 4), nullable=True
    )

    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    suspended_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    closed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(), nullable=True)
    approved_by: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    owner: Mapped["User"] = relationship(
        back_populates="shop", foreign_keys=[owner_id]
    )
    status_histories: Mapped[list["ShopStatusHistory"]] = relationship(
        back_populates="shop", order_by="ShopStatusHistory.created_at.desc()"
    )

    __table_args__ = (
        UniqueConstraint("owner_id", name="uq_shops_owner_id"),
        UniqueConstraint("slug", name="uq_shops_slug"),
        UniqueConstraint("is_platform_shop_uk", name="uq_shops_platform_shop"),
        CheckConstraint(
            "status IN ('PENDING','APPROVED','REJECTED','SUSPENDED','CLOSED')",
            name="chk_shops_status",
        ),
        CheckConstraint(
            "override_commission_rate IS NULL "
            "OR (override_commission_rate >= 0 AND override_commission_rate <= 1)",
            name="chk_shops_commission_range",
        ),
        CheckConstraint(
            "is_platform_shop = 0 "
            "OR (is_platform_shop = 1 "
            "AND override_commission_rate IS NOT NULL "
            "AND override_commission_rate = 0 "
            "AND status = 'APPROVED')",
            name="chk_shops_platform",
        ),
        Index("ix_shops_status", "status"),
        Index("ix_shops_created_at", "created_at"),
    )


class ShopStatusHistory(Base):
    __tablename__ = "shop_status_histories"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    shop_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("shops.id", ondelete="RESTRICT"), nullable=False
    )
    from_status: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    to_status: Mapped[str] = mapped_column(String(20), nullable=False)
    changed_by: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow
    )

    shop: Mapped[Shop] = relationship(back_populates="status_histories")

    __table_args__ = (
        Index("ix_shop_status_histories_shop", "shop_id", "created_at"),
    )


class SystemConfig(Base):
    __tablename__ = "system_configs"

    config_key: Mapped[str] = mapped_column(String(100), primary_key=True)
    config_value: Mapped[str] = mapped_column(String(500), nullable=False)
    value_type: Mapped[str] = mapped_column(String(20), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow, onupdate=utcnow
    )
    updated_by: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    __table_args__ = (
        CheckConstraint(
            "value_type IN ('INTEGER','DECIMAL','STRING','BOOLEAN')",
            name="chk_system_configs_type",
        ),
    )