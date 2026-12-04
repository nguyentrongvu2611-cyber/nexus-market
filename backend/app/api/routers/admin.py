from __future__ import annotations

from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload
from sqlalchemy import func, select
from app.api.deps import UserContext, require_admin
from app.core.database import get_db
from app.models.base import utcnow
from app.models.catalog import Product
from app.models.finance import Commission
from app.models.identity import Role, User, UserRole
from app.models.marketplace import Shop, ShopStatusHistory
from app.models.orders import SubOrder
from app.schemas.auth import AccountResponse
from app.schemas.common import SuccessEnvelope

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/dashboard-stats")
def get_dashboard_stats(
    db: Session = Depends(get_db), admin: UserContext = Depends(require_admin)
):
    total_users = db.query(func.count(User.id)).scalar()
    total_shops = (
        db.query(func.count(Shop.id)).filter(Shop.status == "APPROVED").scalar()
    )
    total_orders = db.query(func.count(SubOrder.id)).scalar()
    total_revenue = db.query(
        func.coalesce(func.sum(Commission.commission_amount), 0)
    ).scalar()

    return SuccessEnvelope(
        data={
            "total_users": total_users,
            "total_shops": total_shops,
            "total_orders": total_orders,
            "total_revenue": total_revenue,
        }
    )


@router.get("/shops/pending")
def get_pending_shops(
    db: Session = Depends(get_db), admin: UserContext = Depends(require_admin)
):
    shops = db.query(Shop).filter(Shop.status == "PENDING").all()
    return SuccessEnvelope(
        data=[
            {
                "id": s.id,
                "owner_id": s.owner_id,
                "name": s.name,
                "slug": s.slug,
                "contact_email": s.contact_email,
                "contact_phone": s.contact_phone,
                "business_info": s.business_info,
                "status": s.status,
                "created_at": s.created_at.isoformat() if s.created_at else None,
            }
            for s in shops
        ]
    )


@router.post("/shops/{shop_id}/approve")
def approve_shop(
    shop_id: int,
    db: Session = Depends(get_db),
    admin: UserContext = Depends(require_admin),
):
    shop = db.query(Shop).filter(Shop.id == shop_id).first()
    if not shop:
        raise HTTPException(404, "Shop không tồn tại.")

    shop.status = "APPROVED"
    shop.approved_at = utcnow()
    shop.approved_by = admin.user_id
    db.add(
        ShopStatusHistory(
            shop_id=shop.id,
            from_status="PENDING",
            to_status="APPROVED",
            changed_by=admin.user_id,
        )
    )

    seller_role = db.query(Role).filter(Role.code == "SELLER").first()
    if seller_role:
        ur = (
            db.query(UserRole)
            .filter_by(user_id=shop.owner_id, role_id=seller_role.id)
            .first()
        )
        if not ur:
            db.add(
                UserRole(
                    user_id=shop.owner_id,
                    role_id=seller_role.id,
                    granted_by=admin.user_id,
                )
            )
        else:
            ur.revoked_at = None
            ur.granted_at = utcnow()
            ur.granted_by = admin.user_id

    db.commit()
    return SuccessEnvelope(data={"message": "Duyệt shop thành công."})


@router.get("/shops/approved")
def get_approved_shops(
    db: Session = Depends(get_db), admin: UserContext = Depends(require_admin)
):
    shops = db.query(Shop).filter(Shop.status == "APPROVED").all()
    return SuccessEnvelope(
        data=[
            {
                "id": s.id,
                "owner_id": s.owner_id,
                "name": s.name,
                "slug": s.slug,
                "contact_email": s.contact_email,
                "contact_phone": s.contact_phone,
                "is_platform_shop": s.is_platform_shop,
                "status": s.status,
                "created_at": s.created_at.isoformat() if s.created_at else None,
            }
            for s in shops
        ]
    )


@router.get("/products/pending")
def get_pending_products(
    db: Session = Depends(get_db), admin: UserContext = Depends(require_admin)
):
    products = (
        db.query(Product)
        .filter(Product.status == "PENDING")
        .order_by(Product.id.desc())
        .all()
    )
    return SuccessEnvelope(
        data=[
            {
                "id": p.id,
                "nexus_code": p.nexus_code,
                "name": p.name,
                "shop_id": p.shop_id,
                "status": p.status,
                "created_at": p.created_at.isoformat() if p.created_at else None,
            }
            for p in products
        ]
    )


@router.post("/products/{product_id}/approve")
def approve_product(
    product_id: int,
    db: Session = Depends(get_db),
    admin: UserContext = Depends(require_admin),
):
    p = db.query(Product).filter(Product.id == product_id).first()
    if not p:
        raise HTTPException(404, "Sản phẩm không tồn tại.")
    p.status = "ACTIVE"
    db.commit()
    return SuccessEnvelope(data={"message": "Đã duyệt sản phẩm lên sàn."})


@router.get("/commissions")
def get_commissions(
    status: str = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    admin: UserContext = Depends(require_admin),
):
    query = db.query(Commission)
    if status:
        query = query.filter(Commission.status == status)
    commissions = query.order_by(Commission.id.desc()).limit(limit).all()

    return SuccessEnvelope(
        data=[
            {
                "id": c.id,
                "sub_order_id": c.sub_order_id,
                "shop_id": c.shop_id,
                "commission_base_amount": c.commission_base_amount,
                "rate_snapshot": float(c.rate_snapshot),
                "commission_amount": c.commission_amount,
                "shop_net_amount": c.shop_net_amount,
                "status": c.status,
                "release_at": c.release_at.isoformat() if c.release_at else None,
                "released_at": c.released_at.isoformat() if c.released_at else None,
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
            for c in commissions
        ]
    )


@router.get("/sub-orders")
def get_all_sub_orders(
    db: Session = Depends(get_db), admin: UserContext = Depends(require_admin)
):
    subs = db.query(SubOrder).order_by(SubOrder.id.desc()).limit(50).all()
    return SuccessEnvelope(
        data=[
            {
                "id": s.id,
                "sub_order_number": s.sub_order_number,
                "shop_id": s.shop_id,
                "status": s.status,
                "total_amount": s.total_amount,
                "created_at": s.created_at.isoformat() if s.created_at else None,
            }
            for s in subs
        ]
    )


@router.get("/accounts", response_model=SuccessEnvelope[List[AccountResponse]])
def get_all_accounts(
    db: Session = Depends(get_db), admin: UserContext = Depends(require_admin)
):
    users = (
        db.query(User)
        .options(selectinload(User.user_roles).selectinload(UserRole.role))
        .order_by(User.id.desc())
        .all()
    )

    return SuccessEnvelope(
        data=[
            AccountResponse(
                id=u.id,
                username=u.username,
                email=u.email,
                full_name=u.full_name or u.username,
                phone=u.phone or "",
                is_active=u.is_active,
                roles=[ur.role.code for ur in u.user_roles if ur.revoked_at is None],
            )
            for u in users
        ]
    )


@router.post("/accounts/{user_id}/roles")
def update_user_roles(
    user_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    admin: UserContext = Depends(require_admin),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(404, "User không tồn tại.")

    role_code = payload.get("role_code")
    action = payload.get("action")
    role = db.query(Role).filter(Role.code == role_code).first()
    if not role:
        raise HTTPException(404, "Role không tồn tại.")

    if role_code == "ADMIN" and action == "revoke" and user.id == admin.user_id:
        raise HTTPException(
            400, "Bạn không thể tự thu hồi quyền ADMIN của chính mình."
        )

    ur = db.query(UserRole).filter_by(user_id=user_id, role_id=role.id).first()
    if action == "grant":
        if not ur:
            db.add(
                UserRole(
                    user_id=user_id, role_id=role.id, granted_by=admin.user_id
                )
            )
        else:
            ur.revoked_at = None
            ur.granted_at = utcnow()
            ur.granted_by = admin.user_id
    elif action == "revoke":
        if ur:
            ur.revoked_at = utcnow()

    db.commit()
    return SuccessEnvelope(data={"message": f"Đã {action} quyền {role_code}."})

@router.get("/shops/profile-updates")
def admin_list_shop_profile_updates(
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    shops = db.scalars(select(Shop).order_by(Shop.id.desc())).all()
    pending_list = []
    for s in shops:
        b_info = s.business_info or {}
        req = b_info.get("pending_profile_update")
        if req and req.get("changes"):
            pending_list.append(
                {
                    "request_id": req.get("id"),
                    "shop_id": s.id,
                    "shop_name": s.name,
                    "slug": s.slug,
                    "requested_at": req.get("requested_at"),
                    "changes": req.get("changes"),
                }
            )
    return SuccessEnvelope(data=pending_list)


@router.post("/shops/{shop_id}/profile-updates/review")
def admin_review_shop_profile_update(
    shop_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    shop = db.get(Shop, shop_id)
    if not shop:
        raise HTTPException(status_code=404, detail="Không tìm thấy gian hàng.")

    b_info = dict(shop.business_info or {})
    pending = b_info.get("pending_profile_update")
    if not pending or not pending.get("changes"):
        raise HTTPException(status_code=400, detail="Gian hàng không có yêu cầu cập nhật nào.")

    req_id = pending.get("id")
    history = list(b_info.get("profile_update_history") or [])
    now_iso = utcnow().isoformat()

    decision = (payload.get("decision") or "").upper()
    if decision == "APPROVE":
        changes = pending["changes"]
        for field in ("name", "contact_email", "contact_phone"):
            if field in changes:
                setattr(shop, field, changes[field]["new"])
        for k in ("warehouse_contact", "warehouse_phone", "warehouse_address", "return_address"):
            if k in changes:
                b_info[k] = changes[k]["new"]

        for item in history:
            if item.get("id") == req_id or item.get("status") == "PENDING":
                item["status"] = "APPROVED"
                item["reviewed_at"] = now_iso

        b_info["profile_update_history"] = history
        b_info.pop("pending_profile_update", None)
        shop.business_info = b_info
        db.commit()
        return SuccessEnvelope(data={"message": f"Đã duyệt cập nhật hồ sơ cho {shop.name}."})

    elif decision == "REJECT":
        for item in history:
            if item.get("id") == req_id or item.get("status") == "PENDING":
                item["status"] = "REJECTED"
                item["reviewed_at"] = now_iso

        b_info["profile_update_history"] = history
        b_info.pop("pending_profile_update", None)
        shop.business_info = b_info
        db.commit()
        return SuccessEnvelope(data={"message": "Đã từ chối yêu cầu thay đổi hồ sơ."})

    raise HTTPException(status_code=400, detail="decision phải là APPROVE hoặc REJECT.")