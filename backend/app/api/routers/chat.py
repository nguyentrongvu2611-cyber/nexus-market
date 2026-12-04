from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models.chat import ChatMessage
from app.models.identity import User
from app.models.marketplace import Shop
from app.services.ai_chat_service import ask_local_ai

router = APIRouter(prefix="/chat", tags=["Chat & Local AI"])


class SendChatRequest(BaseModel):
    channel: str = Field(default="AI")  # "AI" | "SHOP"
    shop_id: Optional[int] = None
    content: str = Field(min_length=1, max_length=2000)


@router.get("/conversations")
def list_shop_conversations(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Danh sách các Shop khách hàng đã nhắn tin hoặc có đơn hàng tự động gửi tin."""
    msgs = db.scalars(
        select(ChatMessage)
        .where(ChatMessage.customer_id == user.id, ChatMessage.channel == "SHOP")
        .order_by(ChatMessage.id.desc())
    ).all()

    seen = {}
    for m in msgs:
        if m.shop_id and m.shop_id not in seen:
            shop = db.get(Shop, m.shop_id)
            seen[m.shop_id] = {
                "shop_id": m.shop_id,
                "shop_name": shop.name if shop else f"Shop #{m.shop_id}",
                "last_message": m.content,
                "updated_at": m.created_at.isoformat(),
            }
    return {"data": list(seen.values())}


@router.get("/messages")
def get_messages(
    channel: str = "AI",
    shop_id: Optional[int] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(ChatMessage).where(
        ChatMessage.customer_id == user.id,
        ChatMessage.channel == channel,
    )
    if channel == "SHOP" and shop_id:
        stmt = stmt.where(ChatMessage.shop_id == shop_id)

    rows = db.scalars(stmt.order_by(ChatMessage.id.asc()).limit(100)).all()
    return {
        "data": [
            {
                "id": r.id,
                "channel": r.channel,
                "shop_id": r.shop_id,
                "sender_role": r.sender_role,
                "content": r.content,
                "attachment": r.attachment,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]
    }


@router.post("/send")
async def send_message(
    payload: SendChatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_msg = ChatMessage(
        channel=payload.channel,
        customer_id=user.id,
        shop_id=payload.shop_id if payload.channel == "SHOP" else None,
        sender_role="CUSTOMER",
        content=payload.content.strip(),
    )
    db.add(user_msg)
    db.flush()

    if payload.channel == "AI":
        ai_text, attachment = await ask_local_ai(db, user.id, payload.content)
        ai_msg = ChatMessage(
            channel="AI",
            customer_id=user.id,
            sender_role="AI",
            content=ai_text,
            attachment=attachment,
        )
        db.add(ai_msg)

    db.commit()
    return {"data": {"ok": True}}