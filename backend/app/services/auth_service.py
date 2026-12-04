from __future__ import annotations

from typing import Optional

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import APIError
from app.core.security import (
    access_token_ttl_seconds,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.models.base import utcnow
from app.models.identity import Role, User, UserRole


# ---------- Reads ----------
def load_user_with_roles_and_shop(db: Session, user_id: int) -> Optional[User]:
    stmt = (
        select(User)
        .options(
            selectinload(User.user_roles).selectinload(UserRole.role),
            selectinload(User.shop),
        )
        .where(User.id == user_id)
    )
    return db.scalar(stmt)


def _load_user_by_identifier_with_context(
    db: Session, identifier: str
) -> Optional[User]:
    stmt = (
        select(User)
        .options(
            selectinload(User.user_roles).selectinload(UserRole.role),
            selectinload(User.shop),
        )
        .where(or_(User.username == identifier, User.email == identifier))
    )
    return db.scalar(stmt)


def get_active_role_codes(db: Session, user_id: int) -> list[str]:
    stmt = (
        select(Role.code)
        .join(UserRole, UserRole.role_id == Role.id)
        .where(UserRole.user_id == user_id, UserRole.revoked_at.is_(None))
    )
    return list(db.scalars(stmt).all())


def extract_roles_from_user(user: User, db: Session) -> list[str]:
    if hasattr(user, "user_roles") and user.user_roles is not None:
        return [
            ur.role.code
            for ur in user.user_roles
            if ur.revoked_at is None and ur.role is not None
        ]
    return get_active_role_codes(db, user.id)


# ---------- Writes ----------
def register_user(
    db: Session,
    *,
    username: str,
    email: str,
    password: str,
    full_name: Optional[str] = None,
    phone: Optional[str] = None,
) -> User:
    clean_username = username.strip() if username else email.split("@")[0]
    clean_full_name = (full_name.strip() if full_name else None) or clean_username

    if db.scalar(select(User).where(User.email == email)) is not None:
        raise APIError("EMAIL_EXISTS", "Email đã được sử dụng.", status_code=409)

    if db.scalar(select(User).where(User.username == clean_username)) is not None:
        raise APIError("USERNAME_EXISTS", "Tên đăng nhập đã tồn tại.", status_code=409)

    customer_role = db.scalar(select(Role).where(Role.code == "CUSTOMER"))
    if customer_role is None:
        customer_role = Role(code="CUSTOMER", description="Khách hàng")
        db.add(customer_role)
        db.flush()

    user = User(
        username=clean_username,
        email=email,
        password_hash=hash_password(password),
        full_name=clean_full_name,
        phone=phone,
        is_active=True,
    )
    db.add(user)
    db.flush()

    db.add(
        UserRole(
            user_id=user.id,
            role_id=customer_role.id,
            granted_at=utcnow(),
        )
    )
    db.commit()

    reloaded = load_user_with_roles_and_shop(db, user.id)
    assert reloaded is not None
    return reloaded


from datetime import timedelta

def authenticate_user(db: Session, identifier: str, password: str) -> User:
    user = _load_user_by_identifier_with_context(db, identifier)
    if user is None:
        raise APIError(
            "INVALID_CREDENTIALS",
            "Tên đăng nhập/email hoặc mật khẩu không đúng.",
            status_code=401,
        )

    now = utcnow()
    # Kiểm tra tài khoản đang bị khóa tạm thời do nhập sai quá 5 lần
    if user.locked_until and user.locked_until > now:
        remain_mins = max(1, int((user.locked_until - now).total_seconds() // 60) + 1)
        raise APIError(
            "ACCOUNT_LOCKED_TEMP",
            f"Tài khoản tạm khóa do đăng nhập sai quá 5 lần. Vui lòng thử lại sau {remain_mins} phút.",
            status_code=429,
        )

    if not verify_password(password, user.password_hash):
        user.failed_login_attempts = (user.failed_login_attempts or 0) + 1
        if user.failed_login_attempts >= 5:
            user.locked_until = now + timedelta(minutes=15)
            db.commit()
            raise APIError(
                "ACCOUNT_LOCKED_TEMP",
                "Bạn đã nhập sai mật khẩu 5 lần liên tiếp. Tài khoản bị tạm khóa 15 phút để bảo vệ.",
                status_code=429,
            )
        remain = 5 - user.failed_login_attempts
        db.commit()
        raise APIError(
            "INVALID_CREDENTIALS",
            f"Mật khẩu không chính xác. Bạn còn {remain} lần thử trước khi tài khoản bị khóa tạm thời.",
            status_code=401,
        )

    if not user.is_active:
        raise APIError("ACCOUNT_INACTIVE", "Tài khoản đã bị khóa vĩnh viễn.", status_code=403)

    # Đăng nhập đúng -> reset bộ đếm sai
    if user.failed_login_attempts or user.locked_until:
        user.failed_login_attempts = 0
        user.locked_until = None
        db.commit()

    return user


# ---------- Tokens ----------
def issue_tokens_for_user(db: Session, user: User) -> dict:
    roles = extract_roles_from_user(user, db)
    return {
        "access_token": create_access_token(user.id, roles),
        "refresh_token": create_refresh_token(user.id, roles),
        "token_type": "Bearer",
        "expires_in": access_token_ttl_seconds(),
        "roles": roles,
    }


def refresh_session(db: Session, refresh_token: str) -> dict:
    try:
        payload = decode_token(refresh_token, expected_type="refresh")
    except Exception:
        raise APIError(
            "INVALID_REFRESH_TOKEN",
            "Refresh token không hợp lệ hoặc đã hết hạn.",
            status_code=401,
        )

    user_id = int(payload.get("sub", 0))
    user = load_user_with_roles_and_shop(db, user_id)
    if user is None or not user.is_active:
        raise APIError(
            "INVALID_REFRESH_TOKEN",
            "Người dùng không tồn tại hoặc đã bị khóa.",
            status_code=401,
        )
    return {"user": user, "tokens": issue_tokens_for_user(db, user)}