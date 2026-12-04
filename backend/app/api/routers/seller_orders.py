from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import UserContext, require_seller, require_seller_active
from app.core.database import get_db
from app.models.finance import Commission, Refund
from app.models.orders import SubOrder
from app.schemas.common import Meta, SuccessEnvelope
from app.schemas.orders import (
    CancelSubOrderResponse,
    CommissionResponse,
    RefundResponse,
    SellerSubOrderItem,
    SellerSubOrderResponse,
)
from app.services.order_service import (
    cancel_sub_order,
    confirm_sub_order,
    deliver_sub_order,
    get_seller_sub_order,
    list_seller_sub_orders,
    process_sub_order,
    ship_sub_order,
)

router = APIRouter(prefix="/seller/sub-orders", tags=["Seller Orders"])


class ShipPayload(BaseModel):
    carrier: str = Field(min_length=1, max_length=50)
    tracking_number: str = Field(min_length=1, max_length=100)


class CancelPayload(BaseModel):
    reason_code: str = Field(min_length=1, max_length=40)
    reason: Optional[str] = Field(default=None, max_length=255)


def _build_sub(
    sub: SubOrder,
    shipping_address: dict,
    customer_note: Optional[str],
    payment_method: Optional[str] = None,
) -> SellerSubOrderResponse:
    return SellerSubOrderResponse(
        id=sub.id,
        sub_order_number=sub.sub_order_number,
        status=sub.status,
        payment_method=payment_method,
        items_subtotal_amount=sub.items_subtotal_amount,
        shop_discount_amount=sub.shop_discount_amount,
        shipping_fee_amount=sub.shipping_fee_amount,
        total_amount=sub.total_amount,
        commission_rate_snapshot=float(sub.commission_rate_snapshot),
        shipping_address=shipping_address,
        customer_note=customer_note,
        carrier=sub.carrier,
        tracking_number=sub.tracking_number,
        confirmed_at=sub.confirmed_at,
        shipped_at=sub.shipped_at,
        delivered_at=sub.delivered_at,
        complaint_deadline_at=sub.complaint_deadline_at,
        completed_at=sub.completed_at,
        cancelled_at=sub.cancelled_at,
        cancelled_by_type=sub.cancelled_by_type,
        cancel_reason_code=sub.cancel_reason_code,
        items=[
            SellerSubOrderItem(
                product_id=it.product_id,
                product_name_snapshot=it.product_name_snapshot,
                sku_snapshot=it.sku_snapshot,
                image_snapshot=it.image_snapshot,
                unit_price_amount=it.unit_price_amount,
                quantity=it.quantity,
                line_subtotal_amount=it.line_subtotal_amount,
                discount_allocated_amount=it.discount_allocated_amount,
                line_net_amount=it.line_net_amount,
            )
            for it in sub.items
        ],
        created_at=sub.created_at,
    )


@router.get("", response_model=SuccessEnvelope[list[SellerSubOrderResponse]])
def list_my_sub_orders(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    cursor: Optional[str] = Query(default=None),
    limit: int = Query(default=20, ge=1, le=50),
    ctx: UserContext = Depends(require_seller),
    db: Session = Depends(get_db),
):
    rows, next_cursor = list_seller_sub_orders(
        db,
        shop_id=ctx.shop.id,
        status=status_filter,
        cursor=cursor,
        limit=limit,
    )
    return SuccessEnvelope(
        data=[_build_sub(s, addr, note, pm) for s, addr, note, pm in rows],
        meta=Meta(cursor=next_cursor, limit=limit),
    )


@router.get("/{sub_id}", response_model=SuccessEnvelope[SellerSubOrderResponse])
def get_sub_order(
    sub_id: int,
    ctx: UserContext = Depends(require_seller),
    db: Session = Depends(get_db),
):
    sub, addr, note, pm = get_seller_sub_order(
        db, shop_id=ctx.shop.id, sub_order_id=sub_id
    )
    return SuccessEnvelope(data=_build_sub(sub, addr, note, pm))


@router.post("/{sub_id}/confirm", response_model=SuccessEnvelope[SellerSubOrderResponse])
def confirm(
    sub_id: int,
    ctx: UserContext = Depends(require_seller_active),
    db: Session = Depends(get_db),
):
    confirm_sub_order(db, sub_id, actor_id=ctx.user_id, require_shop_id=ctx.shop.id)
    sub, addr, note, pm = get_seller_sub_order(
        db, shop_id=ctx.shop.id, sub_order_id=sub_id
    )
    return SuccessEnvelope(data=_build_sub(sub, addr, note, pm))


@router.post("/{sub_id}/process", response_model=SuccessEnvelope[SellerSubOrderResponse])
def process(
    sub_id: int,
    ctx: UserContext = Depends(require_seller_active),
    db: Session = Depends(get_db),
):
    process_sub_order(db, sub_id, actor_id=ctx.user_id, require_shop_id=ctx.shop.id)
    sub, addr, note, pm = get_seller_sub_order(
        db, shop_id=ctx.shop.id, sub_order_id=sub_id
    )
    return SuccessEnvelope(data=_build_sub(sub, addr, note, pm))


@router.post("/{sub_id}/ship", response_model=SuccessEnvelope[SellerSubOrderResponse])
def ship(
    sub_id: int,
    payload: ShipPayload,
    ctx: UserContext = Depends(require_seller_active),
    db: Session = Depends(get_db),
):
    ship_sub_order(
        db,
        sub_id,
        actor_id=ctx.user_id,
        carrier=payload.carrier,
        tracking_number=payload.tracking_number,
        require_shop_id=ctx.shop.id,
    )
    sub, addr, note, pm = get_seller_sub_order(
        db, shop_id=ctx.shop.id, sub_order_id=sub_id
    )
    return SuccessEnvelope(data=_build_sub(sub, addr, note, pm))


@router.post("/{sub_id}/deliver", response_model=SuccessEnvelope[SellerSubOrderResponse])
def deliver(
    sub_id: int,
    ctx: UserContext = Depends(require_seller_active),
    db: Session = Depends(get_db),
):
    deliver_sub_order(db, sub_id, actor_id=ctx.user_id, require_shop_id=ctx.shop.id)
    sub, addr, note, pm = get_seller_sub_order(
        db, shop_id=ctx.shop.id, sub_order_id=sub_id
    )
    return SuccessEnvelope(data=_build_sub(sub, addr, note, pm))


@router.post("/{sub_id}/cancel", response_model=SuccessEnvelope[CancelSubOrderResponse])
def cancel(
    sub_id: int,
    payload: CancelPayload,
    ctx: UserContext = Depends(require_seller_active),
    db: Session = Depends(get_db),
):
    result = cancel_sub_order(
        db,
        sub_order_id=sub_id,
        cancelled_by_type="SHOP",
        reason_code=payload.reason_code,
        actor_id=ctx.user_id,
        require_shop_id=ctx.shop.id,
    )
    s: SubOrder = result["sub_order"]
    refund: Optional[Refund] = result["refund"]
    comm: Optional[Commission] = result["commission"]
    return SuccessEnvelope(
        data=CancelSubOrderResponse(
            sub_order_id=s.id,
            status=s.status,
            cancelled_at=s.cancelled_at,
            refund=(
                RefundResponse(
                    id=refund.id,
                    payment_id=refund.payment_id,
                    sub_order_id=refund.sub_order_id,
                    amount=refund.amount,
                    status=refund.status,
                    reason_code=refund.reason_code,
                    provider_refund_id=refund.provider_refund_id,
                    created_at=refund.created_at,
                    processed_at=refund.processed_at,
                )
                if refund
                else None
            ),
            commission=(
                CommissionResponse(
                    id=comm.id,
                    sub_order_id=comm.sub_order_id,
                    shop_id=comm.shop_id,
                    commission_base_amount=comm.commission_base_amount,
                    rate_snapshot=float(comm.rate_snapshot),
                    commission_amount=comm.commission_amount,
                    shop_net_amount=comm.shop_net_amount,
                    status=comm.status,
                    confirmed_at=comm.confirmed_at,
                    release_at=comm.release_at,
                    released_at=comm.released_at,
                    reversed_at=comm.reversed_at,
                )
                if comm
                else None
            ),
        )
    )