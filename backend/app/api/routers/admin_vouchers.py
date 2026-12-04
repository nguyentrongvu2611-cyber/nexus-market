from __future__ import annotations

from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import UserContext, require_admin
from app.core.database import get_db
from app.core.exceptions import APIError
from app.models.base import utcnow
from app.models.catalog import Category, Voucher
from app.models.marketplace import Shop
from app.schemas.common import SuccessEnvelope

router = APIRouter(prefix="/admin/vouchers", tags=["Admin Vouchers"])


class AdminCreateVoucherPayload(BaseModel):
    scope: str = Field(pattern="^(PLATFORM|FREESHIP)$")
    min_tier: str = Field(default="MEMBER", pattern="^(MEMBER|SILVER|GOLD|DIAMOND)$")
    code: str = Field(min_length=3, max_length=50)
    description: Optional[str] = Field(default=None, max_length=255)
    discount_type: str = Field(pattern="^(PERCENT|FIXED)$")
    discount_value: int = Field(gt=0)
    max_discount_amount: Optional[int] = Field(default=None, ge=0)
    min_order_amount: int = Field(default=0, ge=0)
    usage_limit: Optional[int] = Field(default=None, gt=0)
    per_user_limit: Optional[int] = Field(default=1, gt=0)
    applicable_shop_ids: Optional[list[int]] = None
    applicable_category_ids: Optional[list[int]] = None
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None


def _serialize_admin_voucher(
    v: Voucher, shop_names: dict[int, str], cat_names: dict[int, str]
) -> dict:
    s_ids = v.applicable_shop_ids or []
    c_ids = v.applicable_category_ids or []
    return {
        "id": v.id,
        "scope": v.scope,
        "code": v.code,
        "description": v.description,
        "discount_type": v.discount_type,
        "discount_value": v.discount_value,
        "max_discount_amount": v.max_discount_amount,
        "min_order_amount": v.min_order_amount,
        "usage_limit": v.usage_limit,
        "used_count": v.used_count,
        "per_user_limit": v.per_user_limit,
        "applicable_shop_ids": s_ids,
        "applicable_shop_names": [shop_names.get(i, f"Shop #{i}") for i in s_ids],
        "applicable_category_ids": c_ids,
        "applicable_category_names": [cat_names.get(i, f"DM #{i}") for i in c_ids],
        "starts_at": v.starts_at.isoformat() if v.starts_at else None,
        "ends_at": v.ends_at.isoformat() if v.ends_at else None,
        "status": v.status,
        "min_tier": v.min_tier or "MEMBER",
    }


@router.get("")
def list_platform_vouchers(
    admin: UserContext = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Voucher)
        .where(Voucher.scope.in_(["PLATFORM", "FREESHIP"]))
        .order_by(Voucher.id.desc())
    ).all()
    shop_names = {s.id: s.name for s in db.scalars(select(Shop)).all()}
    cat_names = {c.id: c.name for c in db.scalars(select(Category)).all()}
    return SuccessEnvelope(
        data=[_serialize_admin_voucher(v, shop_names, cat_names) for v in rows]
    )


@router.post("")
def create_platform_voucher(
    payload: AdminCreateVoucherPayload,
    admin: UserContext = Depends(require_admin),
    db: Session = Depends(get_db),
):
    code = payload.code.strip().upper()
    exists = db.scalar(
        select(Voucher.id).where(
            Voucher.scope.in_(["PLATFORM", "FREESHIP"]),
            Voucher.code == code,
        )
    )
    if exists:
        raise APIError("VOUCHER_EXISTS", f"Mã '{code}' đã tồn tại trên sàn.", status_code=409)

    if payload.discount_type == "PERCENT" and payload.discount_value > 100:
        raise APIError("INVALID_DISCOUNT", "Phần trăm giảm không vượt quá 100%.", status_code=400)

    now = utcnow()
    starts_at = payload.starts_at.replace(tzinfo=None) if payload.starts_at else now
    ends_at = payload.ends_at.replace(tzinfo=None) if payload.ends_at else (now + timedelta(days=30))
    if ends_at <= starts_at:
        raise APIError("INVALID_DATE_RANGE", "Ngày kết thúc phải sau ngày bắt đầu.", status_code=400)

    v = Voucher(
        scope=payload.scope,
        shop_id=None,
        applicable_shop_ids=payload.applicable_shop_ids or None,
        applicable_category_ids=payload.applicable_category_ids or None,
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
        min_tier=payload.min_tier,
        status="ACTIVE",
    )
    db.add(v)
    db.commit()
    db.refresh(v)

    shop_names = {s.id: s.name for s in db.scalars(select(Shop)).all()}
    cat_names = {c.id: c.name for c in db.scalars(select(Category)).all()}
    return SuccessEnvelope(data=_serialize_admin_voucher(v, shop_names, cat_names))


@router.post("/{voucher_id}/toggle")
def toggle_platform_voucher(
    voucher_id: int,
    admin: UserContext = Depends(require_admin),
    db: Session = Depends(get_db),
):
    v = db.scalar(
        select(Voucher).where(
            Voucher.id == voucher_id,
            Voucher.scope.in_(["PLATFORM", "FREESHIP"]),
        )
    )
    if not v:
        raise APIError("VOUCHER_NOT_FOUND", "Không tìm thấy voucher sàn.", status_code=404)

    v.status = "INACTIVE" if v.status == "ACTIVE" else "ACTIVE"
    db.commit()
    return SuccessEnvelope(data={"id": v.id, "status": v.status})