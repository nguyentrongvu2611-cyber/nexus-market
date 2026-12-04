from __future__ import annotations

from datetime import datetime
from typing import Optional
from sqlalchemy import BigInteger, ForeignKey, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base
from app.models.base import utcnow


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    # Kênh: "AI" (Trợ lý AI local) hoặc "SHOP" (Chat 1-1 giữa Customer và Shop)
    channel: Mapped[str] = mapped_column(String(20), default="AI", index=True)
    customer_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id"), index=True)
    shop_id: Mapped[Optional[int]] = mapped_column(BigInteger, ForeignKey("shops.id"), nullable=True, index=True)
    # "CUSTOMER" | "AI" | "SHOP"
    sender_role: Mapped[str] = mapped_column(String(20))
    content: Mapped[str] = mapped_column(Text)
    # Đính kèm thẻ sản phẩm hoặc thẻ đơn hàng tự động (JSON)
    attachment: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)