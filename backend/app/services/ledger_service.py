from __future__ import annotations

from dataclasses import dataclass
from typing import Optional
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import APIError
from app.models.finance import LEDGER_ACCOUNT_TYPES, TransactionLedger


@dataclass(frozen=True)
class LedgerLine:
    entry_type: str
    account_type: str
    amount: int
    shop_id: Optional[int] = None
    sub_order_id: Optional[int] = None
    parent_order_id: Optional[int] = None
    payout_id: Optional[int] = None
    refund_id: Optional[int] = None
    description: Optional[str] = None


def post_journal(
    db: Session,
    *,
    lines: list[LedgerLine],
    idempotency_prefix: str,
    journal_id: Optional[UUID] = None,
) -> UUID:
    """
    Ghi một journal bút toán kép – BẮT BUỘC Σ amount = 0.
    Caller phải gọi db.commit() sau hàm này.
    """
    if not lines:
        raise APIError("LEDGER_EMPTY", "Journal không có bút toán.", status_code=500)

    total = sum(line.amount for line in lines)
    if total != 0:
        raise APIError(
            "LEDGER_NOT_BALANCED",
            f"Journal không cân bằng (sum={total}).",
            status_code=500,
        )

    for line in lines:
        if line.amount == 0:
            raise APIError(
                "LEDGER_ZERO_AMOUNT",
                "Bút toán không được bằng 0.",
                status_code=500,
            )
        if line.account_type not in LEDGER_ACCOUNT_TYPES:
            raise APIError(
                "LEDGER_INVALID_ACCOUNT",
                f"account_type '{line.account_type}' không hợp lệ.",
                status_code=500,
            )
        if (
            line.account_type in ("SHOP_PENDING", "SHOP_AVAILABLE")
            and line.shop_id is None
        ):
            raise APIError(
                "LEDGER_SHOP_REQUIRED",
                f"shop_id bắt buộc cho account_type {line.account_type}.",
                status_code=500,
            )

    jid = journal_id or uuid4()
    jid_str = str(jid)

    for idx, line in enumerate(lines):
        key = f"{idempotency_prefix}:{idx}"
        existing = db.scalar(
            select(TransactionLedger.id).where(
                TransactionLedger.idempotency_key == key
            )
        )
        if existing is not None:
            raise APIError(
                "LEDGER_IDEMPOTENT_DUPLICATE",
                f"Bút toán đã tồn tại với key '{key}'.",
                status_code=409,
            )
        db.add(
            TransactionLedger(
                journal_id=jid_str,
                entry_type=line.entry_type,
                account_type=line.account_type,
                shop_id=line.shop_id,
                sub_order_id=line.sub_order_id,
                parent_order_id=line.parent_order_id,
                payout_id=line.payout_id,
                refund_id=line.refund_id,
                amount=line.amount,
                idempotency_key=key,
                description=line.description,
            )
        )

    db.flush()
    return jid