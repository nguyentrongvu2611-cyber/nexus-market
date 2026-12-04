from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator


# ------------------------------------------------------------------ Input
class ShippingAddress(BaseModel):
    recipient_name: str = Field(min_length=1, max_length=150)
    phone: str = Field(min_length=6, max_length=20)
    address_line: str = Field(min_length=1, max_length=255)
    ward: Optional[str] = Field(default=None, max_length=100)
    district: Optional[str] = Field(default=None, max_length=100)
    city: str = Field(min_length=1, max_length=100)


class CheckoutItemInput(BaseModel):
    product_id: int = Field(gt=0)
    variant_id: Optional[int] = None
    quantity: int = Field(gt=0, le=1000)


class CheckoutRequest(BaseModel):
    source: Literal["CART", "DIRECT"]
    items: Optional[list[CheckoutItemInput]] = None
    shipping_address: ShippingAddress
    payment_method: str = Field(min_length=1, max_length=30)
    voucher_codes: Optional[dict[int, str]] = None
    platform_voucher_code: Optional[str] = None
    freeship_voucher_code: Optional[str] = None
    customer_note: Optional[str] = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def _validate_source(self) -> "CheckoutRequest":
        if self.source == "DIRECT" and not self.items:
            raise ValueError("items is required when source=DIRECT")
        return self

class CheckoutVoucherEvalRequest(BaseModel):
    items: list[CheckoutItemInput] = Field(min_length=1)
    
class PreviewVoucherRequest(BaseModel):
    shop_id: int = Field(gt=0)
    code: str = Field(min_length=1, max_length=50)
    items: list[CheckoutItemInput] = Field(min_length=1)


class PreviewVoucherResponse(BaseModel):
    shop_id: int
    code: str
    subtotal_amount: int
    discount_amount: int
    final_amount: int

# ------------------------------------------------------------------ Output
class ShopBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str


class OrderItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    product_name: str
    sku: Optional[str]
    image_url: Optional[str]
    unit_price_amount: int
    quantity: int
    line_subtotal_amount: int
    discount_allocated_amount: int
    line_net_amount: int
    commission_rate_snapshot: float


class SubOrderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sub_order_number: str
    shop: ShopBrief
    status: str
    items_subtotal_amount: int
    shop_discount_amount: int
    shipping_fee_amount: int
    total_amount: int
    voucher_code: Optional[str] = None
    commission_rate_snapshot: float
    items: list[OrderItemResponse]


class PaymentResponse(BaseModel):
    payment_id: int
    status: str
    payment_url: Optional[str] = None
    expires_at: Optional[datetime] = None


class ParentOrderResponse(BaseModel):
    id: int
    order_number: str
    status: str
    payment_status: str
    items_subtotal_amount: int
    shop_discount_total_amount: int
    shipping_total_amount: int
    grand_total_amount: int
    sub_order_count: int
    payment_method: str
    payment_expires_at: Optional[datetime]
    shipping_address_snapshot: dict
    customer_note: Optional[str]
    created_at: datetime
    sub_orders: list[SubOrderResponse]


class CheckoutResponse(BaseModel):
    parent_order: ParentOrderResponse
    payment: PaymentResponse


# =============== CUSTOMER – List/Detail ===============
class OrderItemPreview(BaseModel):
    product_name: str
    sku: Optional[str] = None
    unit_price_amount: Optional[int] = None
    quantity: int
    image_url: Optional[str] = None


class SubOrderSummary(BaseModel):
    id: int
    sub_order_number: str
    shop: ShopBrief
    status: str
    total_amount: int
    carrier: Optional[str] = None
    tracking_number: Optional[str] = None
    items_preview: list[OrderItemPreview]
    can_cancel: bool = False
    can_return: bool = False


class ParentOrderListItem(BaseModel):
    id: int
    order_number: str
    status: str
    payment_status: str
    payment_method: Optional[str] = None
    grand_total_amount: int
    sub_order_count: int
    created_at: datetime
    sub_orders: list[SubOrderSummary]


# =============== SELLER – No parent info ===============
class SellerSubOrderItem(BaseModel):
    product_id: int
    product_name_snapshot: str
    sku_snapshot: Optional[str]
    image_snapshot: Optional[str]
    unit_price_amount: int
    quantity: int
    line_subtotal_amount: int
    discount_allocated_amount: int
    line_net_amount: int


class SellerSubOrderResponse(BaseModel):
    id: int
    sub_order_number: str
    status: str
    payment_method: Optional[str] = None
    items_subtotal_amount: int
    shop_discount_amount: int
    shipping_fee_amount: int
    total_amount: int
    commission_rate_snapshot: float
    shipping_address: dict
    customer_note: Optional[str] = None
    carrier: Optional[str] = None
    tracking_number: Optional[str] = None
    confirmed_at: Optional[datetime] = None
    shipped_at: Optional[datetime] = None
    delivered_at: Optional[datetime] = None
    complaint_deadline_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    cancelled_at: Optional[datetime] = None
    cancelled_by_type: Optional[str] = None
    cancel_reason_code: Optional[str] = None
    items: list[SellerSubOrderItem]
    created_at: datetime


# =============== Finance responses ===============
class RefundResponse(BaseModel):
    id: int
    payment_id: int
    sub_order_id: int
    amount: int
    status: str
    reason_code: str
    provider_refund_id: Optional[str] = None
    created_at: datetime
    processed_at: Optional[datetime] = None


class CommissionResponse(BaseModel):
    id: int
    sub_order_id: int
    shop_id: int
    commission_base_amount: int
    rate_snapshot: float
    commission_amount: int
    shop_net_amount: int
    status: str
    confirmed_at: Optional[datetime] = None
    release_at: Optional[datetime] = None
    released_at: Optional[datetime] = None
    reversed_at: Optional[datetime] = None


class CancelSubOrderResponse(BaseModel):
    sub_order_id: int
    status: str
    cancelled_at: Optional[datetime] = None
    refund: Optional[RefundResponse] = None
    commission: Optional[CommissionResponse] = None


class CompleteSubOrderResponse(BaseModel):
    sub_order_id: int
    status: str
    completed_at: datetime
    commission: CommissionResponse


class ReleaseCommissionResponse(BaseModel):
    commission: CommissionResponse
    shop_balance: dict