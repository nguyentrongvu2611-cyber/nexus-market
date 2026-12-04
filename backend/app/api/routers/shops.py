from __future__ import annotations

import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import UserContext, get_user_context
from app.core.database import get_db
from app.models.base import utcnow
from app.models.marketplace import Shop
from app.schemas.common import SuccessEnvelope

router = APIRouter(prefix="/shops", tags=["Shops"])


def _serialize_shop(s: Shop) -> dict:
    b_info = dict(s.business_info or {})
    return {
        "id": s.id,
        "name": s.name,
        "slug": s.slug,
        "description": s.description,
        "logo_url": s.logo_url,
        "banner_url": s.banner_url,
        "contact_email": s.contact_email,
        "contact_phone": s.contact_phone,
        "business_info": b_info,
        "pending_profile_update": b_info.get("pending_profile_update"),
        "profile_update_history": b_info.get("profile_update_history") or [],
        "payout_account": s.payout_account,
        "status": s.status,
        "status_reason": s.status_reason,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def register_shop(
    payload: dict,
    db: Session = Depends(get_db),
    ctx: UserContext = Depends(get_user_context),
):
    existing_shop = db.scalar(select(Shop).where(Shop.owner_id == ctx.user_id))
    if existing_shop:
        raise HTTPException(
            status_code=400,
            detail="Bạn đã gửi yêu cầu hoặc đã sở hữu Gian hàng rồi.",
        )

    b_info = dict(payload.get("business_info") or {})
    if payload.get("warehouse_address"):
        b_info["warehouse_address"] = payload.get("warehouse_address")
        b_info["warehouse_contact"] = payload.get("warehouse_contact") or payload.get("name")
        b_info["warehouse_phone"] = payload.get("warehouse_phone") or payload.get("contact_phone")
        b_info["same_return_address"] = True
        b_info["return_address"] = payload.get("warehouse_address")

    new_shop = Shop(
        owner_id=ctx.user_id,
        name=payload.get("name"),
        slug=payload.get("slug"),
        contact_email=payload.get("contact_email"),
        contact_phone=payload.get("contact_phone"),
        business_info=b_info,
        status="PENDING",
    )
    db.add(new_shop)
    db.commit()
    db.refresh(new_shop)

    return SuccessEnvelope(
        data={
            "message": "Đã gửi yêu cầu đăng ký shop & địa chỉ kho thành công. Vui lòng chờ Admin duyệt.",
            "id": new_shop.id,
        }
    )


@router.get("/me")
def get_my_shop(ctx: UserContext = Depends(get_user_context)):
    if not ctx.shop:
        raise HTTPException(status_code=404, detail="Bạn chưa có gian hàng.")
    return SuccessEnvelope(data=_serialize_shop(ctx.shop))


@router.put("/me")
def update_my_shop(
    payload: dict,
    db: Session = Depends(get_db),
    ctx: UserContext = Depends(get_user_context),
):
    if not ctx.shop:
        raise HTTPException(status_code=404, detail="Bạn chưa có gian hàng.")

    shop = ctx.shop
    b_info = dict(shop.business_info or {})

    # 1. Các trường vận hành mềm & hình ảnh được cập nhật trực tiếp ngay lập tức
    for field in ("description", "logo_url", "banner_url", "payout_account"):
        if field in payload and payload[field] is not None:
            setattr(shop, field, payload[field])

    incoming_b_info = payload.get("business_info")
    if isinstance(incoming_b_info, dict):
        soft_keys = (
            "allow_cod",
            "enabled_carriers",
            "prep_time",
            "low_stock_threshold",
            "vacation_mode",
            "vacation_note",
            "same_return_address",
        )
        for k in soft_keys:
            if k in incoming_b_info:
                b_info[k] = incoming_b_info[k]

    # 2. Các trường định danh nhạy cảm (Tên Shop, Email, SĐT, Địa chỉ kho) -> Tạo phiếu chờ Admin duyệt
    sensitive_changes = {}
    for field in ("name", "contact_email", "contact_phone"):
        if field in payload and payload[field] is not None:
            new_val = str(payload[field]).strip()
            old_val = str(getattr(shop, field) or "").strip()
            if new_val and new_val != old_val:
                sensitive_changes[field] = {"old": old_val, "new": new_val}

    if isinstance(incoming_b_info, dict):
        # Chỉ tracking warehouse_address (return_address tự đồng bộ theo)
        for k in ("warehouse_address", "warehouse_location"):
            if k in incoming_b_info and incoming_b_info[k] is not None:
                if k == "warehouse_location":
                    b_info["pending_warehouse_location"] = incoming_b_info[k]
                    continue
                new_val = str(incoming_b_info[k]).strip()
                old_val = str(b_info.get(k) or "").strip()
                if new_val != old_val:
                    if not old_val:
                        b_info[k] = new_val
                        b_info["return_address"] = new_val
                    else:
                        sensitive_changes[k] = {"old": old_val, "new": new_val}

    msg = "Cập nhật thông tin gian hàng thành công."
    if sensitive_changes:
        now_iso = utcnow().isoformat()
        history = list(b_info.get("profile_update_history") or [])

        # Đánh dấu các phiếu PENDING cũ thành REPLACED để không mất lịch sử
        for item in history:
            if item.get("status") == "PENDING":
                item["status"] = "REPLACED"
                item["reviewed_at"] = now_iso

        req_id = f"UPD-{uuid.uuid4().hex[:6].upper()}"
        b_info["pending_profile_update"] = {
            "id": req_id,
            "requested_at": now_iso,
            "changes": sensitive_changes,
        }
        history.insert(
            0,
            {
                "id": req_id,
                "status": "PENDING",
                "requested_at": now_iso,
                "reviewed_at": None,
                "changes": sensitive_changes,
            },
        )

        b_info["profile_update_history"] = history[:20]
        msg = "Đã gửi yêu cầu thay đổi thông tin. Vui lòng chờ Admin phê duyệt!"

    shop.business_info = b_info
    db.commit()
    db.refresh(shop)

    return SuccessEnvelope(
        data={
            "message": msg,
            "pending_approval": bool(sensitive_changes),
            "shop": _serialize_shop(shop),
        }
    )

@router.get("/{shop_id}")
def get_public_shop_detail(
    shop_id: int,
    db: Session = Depends(get_db),
):
    shop = db.get(Shop, shop_id)
    if not shop or shop.status != "APPROVED":
        raise APIError("SHOP_NOT_FOUND", "Gian hàng không tồn tại hoặc chưa được duyệt.", status_code=404)

    product_count = (
        db.scalar(
            select(func.count())
            .select_from(Product)
            .where(Product.shop_id == shop.id, Product.status == "ACTIVE")
        )
        or 0
    )

    return SuccessEnvelope(
        data={
            "id": shop.id,
            "name": shop.name,
            "slug": shop.slug,
            "description": getattr(shop, "description", None),
            "logo_url": getattr(shop, "logo_url", None),
            "banner_url": getattr(shop, "banner_url", None),
            "address": getattr(shop, "address", None),
            "city": getattr(shop, "city", None),
            "phone": getattr(shop, "phone", None),
            "status": shop.status,
            "product_count": product_count,
            "created_at": shop.created_at.isoformat() if shop.created_at else None,
        }
    )