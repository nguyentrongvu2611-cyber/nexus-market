from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import APIError
from app.core.security import decode_token
from app.models.identity import User
from app.models.marketplace import Shop
from app.services.auth_service import load_user_with_roles_and_shop

_bearer = HTTPBearer(auto_error=False)


@dataclass
class UserContext:
    user: User
    roles: list[str]
    shop: Optional[Shop]

    @property
    def user_id(self) -> int:
        return self.user.id

    def has_role(self, code: str) -> bool:
        return code in self.roles


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise APIError("UNAUTHORIZED", "Thiếu token xác thực.", status_code=401)

    try:
        payload = decode_token(credentials.credentials, expected_type="access")
    except Exception:
        raise APIError(
            "UNAUTHORIZED", "Token không hợp lệ hoặc đã hết hạn.", status_code=401
        )

    user_id = int(payload.get("sub", 0))
    user = load_user_with_roles_and_shop(db, user_id)
    if user is None or not user.is_active:
        raise APIError(
            "UNAUTHORIZED",
            "Người dùng không tồn tại hoặc đã bị khóa.",
            status_code=401,
        )
    return user


def get_user_context(
    user: User = Depends(get_current_user),
) -> UserContext:
    roles = [ur.role.code for ur in user.user_roles if ur.revoked_at is None]
    return UserContext(user=user, roles=roles, shop=user.shop)


def require_customer(ctx: UserContext = Depends(get_user_context)) -> UserContext:
    if "CUSTOMER" not in ctx.roles:
        raise APIError("FORBIDDEN", "Yêu cầu quyền CUSTOMER.", status_code=403)
    return ctx


def require_seller(ctx: UserContext = Depends(get_user_context)) -> UserContext:
    if "SELLER" not in ctx.roles:
        raise APIError("FORBIDDEN", "Yêu cầu quyền SELLER.", status_code=403)
    if ctx.shop is None:
        raise APIError("FORBIDDEN", "Tài khoản không sở hữu Shop.", status_code=403)
    if ctx.shop.status not in ("APPROVED", "SUSPENDED"):
        raise APIError(
            "FORBIDDEN", "Shop chưa được duyệt hoặc đã đóng.", status_code=403
        )
    return ctx


def require_seller_active(
    ctx: UserContext = Depends(require_seller),
) -> UserContext:
    assert ctx.shop is not None
    if ctx.shop.status == "SUSPENDED":
        raise APIError("SHOP_SUSPENDED", "Shop đang bị tạm ngưng.", status_code=403)
    return ctx


def require_admin(ctx: UserContext = Depends(get_user_context)) -> UserContext:
    if "ADMIN" not in ctx.roles:
        raise APIError("FORBIDDEN", "Yêu cầu quyền ADMIN.", status_code=403)
    return ctx