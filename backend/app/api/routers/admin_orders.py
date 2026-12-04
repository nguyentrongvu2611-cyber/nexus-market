from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import UserContext, require_admin
from app.core.database import get_db
from app.schemas.common import SuccessEnvelope
from app.schemas.orders import (
    CommissionResponse,
    CompleteSubOrderResponse,
    ReleaseCommissionResponse,
)
from app.services.order_service import complete_sub_order, release_commission

router = APIRouter(prefix="/admin", tags=["Admin Orders"])


@router.post(
    "/sub-orders/{sub_id}/complete",
    response_model=SuccessEnvelope[CompleteSubOrderResponse],
)
def admin_complete(
    sub_id: int,
    ctx: UserContext = Depends(require_admin),
    db: Session = Depends(get_db),
):
    result = complete_sub_order(db, sub_id, actor_id=ctx.user_id, force=True)
    s = result["sub_order"]
    c = result["commission"]
    return SuccessEnvelope(
        data=CompleteSubOrderResponse(
            sub_order_id=s.id,
            status=s.status,
            completed_at=s.completed_at,
            commission=CommissionResponse(
                id=c.id,
                sub_order_id=c.sub_order_id,
                shop_id=c.shop_id,
                commission_base_amount=c.commission_base_amount,
                rate_snapshot=float(c.rate_snapshot),
                commission_amount=c.commission_amount,
                shop_net_amount=c.shop_net_amount,
                status=c.status,
                confirmed_at=c.confirmed_at,
                release_at=c.release_at,
                released_at=c.released_at,
                reversed_at=c.reversed_at,
            ),
        )
    )


@router.post(
    "/commissions/{commission_id}/release",
    response_model=SuccessEnvelope[ReleaseCommissionResponse],
)
def admin_release_commission(
    commission_id: int,
    ctx: UserContext = Depends(require_admin),
    db: Session = Depends(get_db),
):
    result = release_commission(db, commission_id, actor_id=ctx.user_id)
    c = result["commission"]
    sb = result["shop_balance"]
    return SuccessEnvelope(
        data=ReleaseCommissionResponse(
            commission=CommissionResponse(
                id=c.id,
                sub_order_id=c.sub_order_id,
                shop_id=c.shop_id,
                commission_base_amount=c.commission_base_amount,
                rate_snapshot=float(c.rate_snapshot),
                commission_amount=c.commission_amount,
                shop_net_amount=c.shop_net_amount,
                status=c.status,
                confirmed_at=c.confirmed_at,
                release_at=c.release_at,
                released_at=c.released_at,
                reversed_at=c.reversed_at,
            ),
            shop_balance={
                "pending_amount": sb.pending_amount,
                "available_amount": sb.available_amount,
            },
        )
    )