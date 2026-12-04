from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, List, Optional

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin, utcnow

if TYPE_CHECKING:
    from app.models.marketplace import Shop


# ------------------------------------------------------------------ Category
class Category(TimestampMixin, Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    slug: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    parent_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("categories.id", ondelete="SET NULL"), nullable=True
    )

    __table_args__ = (
        UniqueConstraint("name", name="uq_categories_name"),
        Index("ix_categories_parent", "parent_id"),
    )


# ------------------------------------------------------------------ Product (Sản Phẩm Mẹ)
class Product(TimestampMixin, Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    shop_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("shops.id", ondelete="RESTRICT"), nullable=False
    )
    nexus_code: Mapped[str] = mapped_column(
        String(50), nullable=False, unique=True, index=True
    )
    category_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("categories.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    brand_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    short_description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    image_urls: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)

    # SEO
    seo_title: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    seo_description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    status: Mapped[str] = mapped_column(String(20), nullable=False, default="PENDING")

    # Relationships
    shop: Mapped["Shop"] = relationship(foreign_keys=[shop_id])
    category: Mapped[Optional[Category]] = relationship()
    specifications: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    size_guide: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)

    attributes: Mapped[List["ProductAttribute"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )
    variants: Mapped[List["ProductVariant"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )

    __table_args__ = (
        CheckConstraint(
            "status IN ('DRAFT','PENDING','ACTIVE','REJECTED','HIDDEN','DELETED')",
            name="chk_products_status",
        ),
        Index("ix_products_shop_status", "shop_id", "status"),
        Index("ix_products_category_status", "category_id", "status"),
        Index("ix_products_created_at", "created_at"),
    )


# ------------------------------------------------------------------ ProductAttribute
class ProductAttribute(Base):
    """Lưu tên nhóm phân loại (VD: Màu Sắc, Kích Cỡ, Chất liệu)"""

    __tablename__ = "product_attributes"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    product_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(50), nullable=False)
    options: Mapped[list] = mapped_column(JSON, nullable=False)

    product: Mapped[Product] = relationship(back_populates="attributes")


# ------------------------------------------------------------------ ProductVariant
class ProductVariant(Base):
    """Lưu chi tiết từng SKU sản phẩm con"""

    __tablename__ = "product_variants"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    product_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    sku: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    barcode: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    option_values: Mapped[dict] = mapped_column(JSON, nullable=False)

    price_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    sale_price: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    cost_price: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)

    stock_quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    reserved_quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    weight_g: Mapped[int] = mapped_column(Integer, nullable=False, default=500)
    image_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE")

    product: Mapped[Product] = relationship(back_populates="variants")

    __table_args__ = (
        CheckConstraint("price_amount >= 0", name="chk_variants_price"),
        CheckConstraint("stock_quantity >= 0", name="chk_variants_stock"),
        CheckConstraint("reserved_quantity >= 0", name="chk_variants_reserved"),
        Index("ix_product_variants_product", "product_id"),
        Index("ix_product_variants_sku", "sku"),
    )


# ------------------------------------------------------------------ Voucher
class Voucher(TimestampMixin, Base):
    __tablename__ = "vouchers"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    # SHOP | PLATFORM | FREESHIP
    scope: Mapped[str] = mapped_column(String(20), nullable=False, default="SHOP")
    # MEMBER | SILVER | GOLD | DIAMOND
    min_tier: Mapped[str] = mapped_column(String(20), nullable=False, default="MEMBER")
    shop_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("shops.id", ondelete="RESTRICT"), nullable=True
    )
    # Danh sách ID shop / danh mục được áp dụng (NULL hoặc [] = áp dụng tất cả)
    applicable_shop_ids: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    applicable_category_ids: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)

    code: Mapped[str] = mapped_column(String(50), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    discount_type: Mapped[str] = mapped_column(String(20), nullable=False)
    discount_value: Mapped[int] = mapped_column(BigInteger, nullable=False)
    max_discount_amount: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    min_order_amount: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    usage_limit: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    used_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    per_user_limit: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE")

    __table_args__ = (
        CheckConstraint(
            "discount_type IN ('PERCENT','FIXED')", name="chk_vouchers_type"
        ),
        CheckConstraint("discount_value >= 0", name="chk_vouchers_value"),
        CheckConstraint(
            "status IN ('ACTIVE','INACTIVE','EXPIRED')", name="chk_vouchers_status"
        ),
        Index("ix_vouchers_shop_status", "shop_id", "status"),
    )


class UserVoucher(Base):
    """Ví lưu trữ các mã giảm giá người dùng đã bấm Thu thập"""
    __tablename__ = "user_vouchers"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    voucher_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("vouchers.id", ondelete="CASCADE"), nullable=False
    )
    collected_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow
    )

    __table_args__ = (
        UniqueConstraint("user_id", "voucher_id", name="uq_user_vouchers_user_voucher"),
        Index("ix_user_vouchers_user", "user_id"),
    )


# ------------------------------------------------------------------ Cart
class Cart(Base):
    __tablename__ = "carts"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow, onupdate=utcnow
    )

    items: Mapped[list["CartItem"]] = relationship(
        back_populates="cart", cascade="all, delete-orphan"
    )

    __table_args__ = (UniqueConstraint("user_id", name="uq_carts_user"),)


class CartItem(Base):
    __tablename__ = "cart_items"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    cart_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("carts.id", ondelete="CASCADE"), nullable=False
    )
    product_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("products.id", ondelete="RESTRICT"), nullable=False
    )
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(), nullable=False, default=utcnow, onupdate=utcnow
    )

    cart: Mapped[Cart] = relationship(back_populates="items")

    __table_args__ = (
        UniqueConstraint("cart_id", "product_id", name="uq_cart_items_cart_product"),
        CheckConstraint("quantity > 0", name="chk_cart_items_quantity"),
        Index("ix_cart_items_cart", "cart_id"),
    )