from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import UserContext, get_user_context
from app.core.database import get_db
from app.core.exceptions import APIError
from app.core.security import decode_token
from app.models.base import utcnow
from app.models.catalog import UserVoucher, Voucher
from app.schemas.common import SuccessEnvelope
from sqlalchemy import func
from app.models.marketplace import Shop
from app.models.orders import VoucherUsage
from app.services.loyalty_service import TIER_LABELS, TIER_ORDER, get_customer_loyalty

router = APIRouter(tags=["Vouchers"])
_opt_bearer = HTTPBearer(auto_error=False)


def _optional_user_id(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(_opt_bearer),
) -> Optional[int]:
    if not creds:
        return None
    try:
        payload = decode_token(creds.credentials, expected_type="access")
        return int(payload.get("sub", 0)) or None
    except Exception:
        return None


@router.get("/shops/{shop_id}/vouchers")
def list_public_shop_vouchers(
    shop_id: int,
    user_id: Optional[int] = Depends(_optional_user_id),
    db: Session = Depends(get_db),
):
    now = utcnow()
    rows = db.scalars(
        select(Voucher)
        .where(
            Voucher.scope == "SHOP",
            Voucher.shop_id == shop_id,
            Voucher.status == "ACTIVE",
            Voucher.starts_at <= now,
            Voucher.ends_at >= now,
        )
        .order_by(Voucher.id.desc())
    ).all()

    collected_ids: set[int] = set()
    if user_id:
        collected_ids = set(
            db.scalars(
                select(UserVoucher.voucher_id).where(UserVoucher.user_id == user_id)
            ).all()
        )

    data = []
    for v in rows:
        if v.usage_limit is not None and v.used_count >= v.usage_limit:
            continue
        data.append(
            {
                "id": v.id,
                "shop_id": v.shop_id,
                "code": v.code,
                "description": v.description,
                "discount_type": v.discount_type,
                "discount_value": v.discount_value,
                "max_discount_amount": v.max_discount_amount,
                "min_order_amount": v.min_order_amount,
                "ends_at": v.ends_at.isoformat(),
                "is_collected": v.id in collected_ids,
            }
        )
    return SuccessEnvelope(data=data)


@router.post("/vouchers/{voucher_id}/collect")
def collect_voucher(
    voucher_id: int,
    ctx: UserContext = Depends(get_user_context),
    db: Session = Depends(get_db),
):
    v = db.get(Voucher, voucher_id)
    if not v or v.status != "ACTIVE":
        raise APIError("VOUCHER_NOT_FOUND", "Mã giảm giá không tồn tại hoặc đã hết hạn.", status_code=404)

    exists = db.scalar(
        select(UserVoucher.id).where(
            UserVoucher.user_id == ctx.user_id,
            UserVoucher.voucher_id == voucher_id,
        )
    )
    if not exists:
        db.add(UserVoucher(user_id=ctx.user_id, voucher_id=voucher_id))
        db.commit()

    return SuccessEnvelope(data={"voucher_id": voucher_id, "is_collected": True})

@router.get("/vouchers/my-loyalty")
def get_my_loyalty_and_vouchers(
    ctx: UserContext = Depends(get_user_context),
    db: Session = Depends(get_db),
):
    loyalty = get_customer_loyalty(db, ctx.user_id)
    now = utcnow()

    collected_ids = set(
        db.scalars(
            select(UserVoucher.voucher_id).where(UserVoucher.user_id == ctx.user_id)
        ).all()
    )

    usage_rows = db.execute(
        select(VoucherUsage.voucher_id, func.count(VoucherUsage.id))
        .where(VoucherUsage.customer_id == ctx.user_id)
        .group_by(VoucherUsage.voucher_id)
    ).all()
    used_map = {int(vid): int(cnt) for vid, cnt in usage_rows}

    # 1. Voucher Sàn & Freeship đang hiệu lực
    plat_rows = db.scalars(
        select(Voucher)
        .where(
            Voucher.scope.in_(["PLATFORM", "FREESHIP"]),
            Voucher.status == "ACTIVE",
            Voucher.starts_at <= now,
            Voucher.ends_at >= now,
        )
        .order_by(Voucher.id.desc())
    ).all()

    platform_vouchers = []
    for v in plat_rows:
        if v.usage_limit is not None and v.used_count >= v.usage_limit:
            continue
        used_by_me = used_map.get(v.id, 0)
        limit_per_user = v.per_user_limit or 1
        remaining_uses = max(0, limit_per_user - used_by_me)
        req_tier = v.min_tier or "MEMBER"
        is_unlocked = loyalty["tier_rank"] >= TIER_ORDER.get(req_tier, 0)

        platform_vouchers.append(
            {
                "id": v.id,
                "scope": v.scope,
                "code": v.code,
                "description": v.description,
                "discount_type": v.discount_type,
                "discount_value": v.discount_value,
                "max_discount_amount": v.max_discount_amount,
                "min_order_amount": v.min_order_amount,
                "min_tier": req_tier,
                "min_tier_name": TIER_LABELS.get(req_tier, "Thành viên"),
                "is_unlocked": is_unlocked,
                "is_collected": v.id in collected_ids,
                "remaining_uses": remaining_uses,
                "ends_at": v.ends_at.isoformat(),
            }
        )

    # 2. Voucher Shop người dùng đã thu thập
    shop_rows = db.execute(
        select(Voucher, Shop.name)
        .join(UserVoucher, UserVoucher.voucher_id == Voucher.id)
        .join(Shop, Shop.id == Voucher.shop_id)
        .where(
            UserVoucher.user_id == ctx.user_id,
            Voucher.scope == "SHOP",
            Voucher.status == "ACTIVE",
            Voucher.ends_at >= now,
        )
        .order_by(UserVoucher.collected_at.desc())
    ).all()

    shop_vouchers = []
    for v, shop_name in shop_rows:
        used_by_me = used_map.get(v.id, 0)
        limit_per_user = v.per_user_limit or 1
        remaining_uses = max(0, limit_per_user - used_by_me)
        if remaining_uses <= 0:
            continue
        shop_vouchers.append(
            {
                "id": v.id,
                "scope": "SHOP",
                "shop_id": v.shop_id,
                "shop_name": shop_name,
                "code": v.code,
                "description": v.description,
                "discount_type": v.discount_type,
                "discount_value": v.discount_value,
                "max_discount_amount": v.max_discount_amount,
                "min_order_amount": v.min_order_amount,
                "remaining_uses": remaining_uses,
                "ends_at": v.ends_at.isoformat(),
            }
        )

    return SuccessEnvelope(
        data={
            "loyalty": loyalty,
            "platform_vouchers": platform_vouchers,
            "shop_vouchers": shop_vouchers,
        }
    )