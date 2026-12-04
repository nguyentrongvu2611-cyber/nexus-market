from __future__ import annotations

from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import UserContext, require_seller, require_seller_active
from app.core.database import get_db
from app.core.exceptions import APIError
from app.models.base import utcnow
from app.models.catalog import Voucher
from app.schemas.common import SuccessEnvelope

router = APIRouter(prefix="/seller/vouchers", tags=["Seller Vouchers"])


class CreateVoucherPayload(BaseModel):
    code: str = Field(min_length=3, max_length=50)
    description: Optional[str] = Field(default=None, max_length=255)
    discount_type: str = Field(pattern="^(PERCENT|FIXED)$")
    discount_value: int = Field(gt=0)
    max_discount_amount: Optional[int] = Field(default=None, ge=0)
    min_order_amount: int = Field(default=0, ge=0)
    usage_limit: Optional[int] = Field(default=None, gt=0)
    per_user_limit: Optional[int] = Field(default=1, gt=0)
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None


def _serialize_voucher(v: Voucher) -> dict:
    return {
        "id": v.id,
        "code": v.code,
        "description": v.description,
        "discount_type": v.discount_type,
        "discount_value": v.discount_value,
        "max_discount_amount": v.max_discount_amount,
        "min_order_amount": v.min_order_amount,
        "usage_limit": v.usage_limit,
        "used_count": v.used_count,
        "per_user_limit": v.per_user_limit,
        "starts_at": v.starts_at.isoformat() if v.starts_at else None,
        "ends_at": v.ends_at.isoformat() if v.ends_at else None,
        "status": v.status,
    }


@router.get("")
def list_shop_vouchers(
    ctx: UserContext = Depends(require_seller),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Voucher)
        .where(Voucher.shop_id == ctx.shop.id)
        .order_by(Voucher.id.desc())
    ).all()
    return SuccessEnvelope(data=[_serialize_voucher(v) for v in rows])


@router.post("")
def create_shop_voucher(
    payload: CreateVoucherPayload,
    ctx: UserContext = Depends(require_seller_active),
    db: Session = Depends(get_db),
):
    code = payload.code.strip().upper()
    exists = db.scalar(
        select(Voucher.id).where(Voucher.shop_id == ctx.shop.id, Voucher.code == code)
    )
    if exists:
        raise APIError("VOUCHER_EXISTS", f"Mã giảm giá '{code}' đã tồn tại.", status_code=409)

    if payload.discount_type == "PERCENT" and payload.discount_value > 100:
        raise APIError("INVALID_DISCOUNT", "Giảm theo phần trăm không được vượt quá 100%.", status_code=400)

    now = utcnow()
    starts_at = payload.starts_at.replace(tzinfo=None) if payload.starts_at else now
    ends_at = payload.ends_at.replace(tzinfo=None) if payload.ends_at else (now + timedelta(days=30))
    if ends_at <= starts_at:
        raise APIError("INVALID_DATE_RANGE", "Ngày kết thúc phải sau ngày bắt đầu.", status_code=400)

    v = Voucher(
        shop_id=ctx.shop.id,
        code=code,
        description=payload.description,
        discount_type=payload.discount_type,
        discount_value=payload.discount_value,
        max_discount_amount=payload.max_discount_amount,
        min_order_amount=payload.min_order_amount,
        usage_limit=payload.usage_limit,
        per_user_limit=payload.per_user_limit,
        starts_at=starts_at,
        ends_at=ends_at,
        status="ACTIVE",
    )
    db.add(v)
    db.commit()
    db.refresh(v)
    return SuccessEnvelope(data=_serialize_voucher(v))


@router.post("/{voucher_id}/toggle")
def toggle_shop_voucher(
    voucher_id: int,
    ctx: UserContext = Depends(require_seller_active),
    db: Session = Depends(get_db),
):
    v = db.scalar(
        select(Voucher).where(Voucher.id == voucher_id, Voucher.shop_id == ctx.shop.id)
    )
    if not v:
        raise APIError("VOUCHER_NOT_FOUND", "Không tìm thấy mã giảm giá.", status_code=404)

    v.status = "INACTIVE" if v.status == "ACTIVE" else "ACTIVE"
    db.commit()
    return SuccessEnvelope(data=_serialize_voucher(v))