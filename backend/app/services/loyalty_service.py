from __future__ import annotations

from datetime import timedelta
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.base import utcnow
from app.models.orders import ParentOrder, SubOrder

TIER_ORDER = {"MEMBER": 0, "SILVER": 1, "GOLD": 2, "DIAMOND": 3}

TIER_CONFIG = [
    {"code": "MEMBER", "name": "Thành viên", "min_orders": 0, "min_spent": 0},
    {"code": "SILVER", "name": "Hạng Bạc", "min_orders": 3, "min_spent": 500_000},
    {"code": "GOLD", "name": "Hạng Vàng", "min_orders": 8, "min_spent": 2_000_000},
    {"code": "DIAMOND", "name": "Hạng Kim Cương", "min_orders": 15, "min_spent": 5_000_000},
]

TIER_LABELS = {t["code"]: t["name"] for t in TIER_CONFIG}


def get_customer_loyalty(db: Session, customer_id: int) -> dict:
    """Tính hạng thành viên dựa trên số đơn & chi tiêu COMPLETED trong 180 ngày gần nhất."""
    since = utcnow() - timedelta(days=180)
    row = db.execute(
        select(
            func.count(SubOrder.id),
            func.coalesce(func.sum(SubOrder.total_amount), 0),
        )
        .join(ParentOrder, ParentOrder.id == SubOrder.parent_order_id)
        .where(
            ParentOrder.customer_id == customer_id,
            SubOrder.status == "COMPLETED",
            SubOrder.completed_at >= since,
        )
    ).first()

    completed_orders = int(row[0] or 0) if row else 0
    total_spent = int(row[1] or 0) if row else 0

    current_idx = 0
    for idx, tier in enumerate(TIER_CONFIG):
        if (
            completed_orders >= tier["min_orders"]
            and total_spent >= tier["min_spent"]
        ):
            current_idx = idx

    current_tier = TIER_CONFIG[current_idx]
    next_tier = (
        TIER_CONFIG[current_idx + 1]
        if current_idx + 1 < len(TIER_CONFIG)
        else None
    )

    reset_date = (utcnow() + timedelta(days=180)).strftime("%d/%m/%Y")

    return {
        "tier_code": current_tier["code"],
        "tier_name": current_tier["name"],
        "tier_rank": TIER_ORDER[current_tier["code"]],
        "completed_orders": completed_orders,
        "total_spent": total_spent,
        "next_tier_code": next_tier["code"] if next_tier else None,
        "next_tier_name": next_tier["name"] if next_tier else None,
        "next_min_orders": next_tier["min_orders"] if next_tier else current_tier["min_orders"],
        "next_min_spent": next_tier["min_spent"] if next_tier else current_tier["min_spent"],
        "reset_date": reset_date,
        "all_tiers": TIER_CONFIG,
    }