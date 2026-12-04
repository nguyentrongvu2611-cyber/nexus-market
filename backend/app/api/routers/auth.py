from __future__ import annotations

import logging
import random
import re
from datetime import timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import UserContext, get_user_context
from app.core.database import Base, engine, get_db
from app.core.exceptions import APIError
from app.core.security import hash_password
from app.models.base import utcnow
from app.models.identity import RegistrationOTP, User
from app.schemas.auth import (
    AuthResponse,
    LoginRequest,
    MeResponse,
    RefreshRequest,
    RegisterRequest,
    ShopSummary,
    UserPublic,
)
from app.schemas.common import SuccessEnvelope
from app.services import auth_service
from app.services.email_service import send_otp_email

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["Auth"])

# Đảm bảo bảng registration_otps luôn tồn tại trong DB
Base.metadata.create_all(bind=engine, tables=[RegistrationOTP.__table__], checkfirst=True)


def _to_user_public(user, roles: list[str], shop) -> UserPublic:
    shop_summary = None
    if shop is not None:
        shop_summary = ShopSummary(
            id=shop.id,
            name=shop.name,
            status=shop.status,
            is_platform_shop=shop.is_platform_shop,
        )
    safe_username = user.username or (user.email.split("@")[0] if user.email else "user")
    return UserPublic(
        id=user.id,
        username=safe_username,
        email=user.email,
        full_name=user.full_name or safe_username,
        phone=user.phone,
        roles=roles,
        shop=shop_summary,
        created_at=user.created_at,
    )


def _to_auth_response(user, tokens: dict) -> AuthResponse:
    shop_obj = user.shop if "shop" in user.__dict__ else None
    return AuthResponse(
        access_token=tokens["access_token"],
        refresh_token=tokens["refresh_token"],
        token_type=tokens["token_type"],
        expires_in=tokens["expires_in"],
        user=_to_user_public(user, tokens["roles"], shop_obj),
    )


def _verify_and_consume_otp(db: Session, email: str, otp: str) -> None:
    """Hàm xác thực OTP dùng chung cho cả Đăng ký và Quên mật khẩu."""
    clean_email = email.strip().lower()
    clean_otp = (otp or "").strip()

    if not clean_otp or len(clean_otp) != 6 or not clean_otp.isdigit():
        raise APIError("INVALID_OTP", "Vui lòng nhập đầy đủ mã OTP gồm 6 chữ số.", status_code=400)

    now = utcnow()
    reg_otp = db.get(RegistrationOTP, clean_email)

    if reg_otp is None:
        raise APIError(
            "OTP_NOT_FOUND",
            "Bạn chưa yêu cầu gửi mã OTP cho email này. Vui lòng bấm 'Lấy mã OTP' trước.",
            status_code=400,
        )

    if reg_otp.expires_at < now:
        db.delete(reg_otp)
        db.commit()
        raise APIError(
            "OTP_EXPIRED",
            "Mã OTP đã hết hạn (quá 5 phút). Vui lòng lấy mã mới.",
            status_code=400,
        )

    if reg_otp.otp_code != clean_otp:
        reg_otp.attempts += 1
        if reg_otp.attempts >= 5:
            db.delete(reg_otp)
            db.commit()
            raise APIError(
                "OTP_MAX_ATTEMPTS",
                "Bạn đã nhập sai OTP quá 5 lần. Mã đã bị hủy, vui lòng lấy mã mới.",
                status_code=400,
            )
        remain = 5 - reg_otp.attempts
        db.commit()
        raise APIError(
            "OTP_INCORRECT",
            f"Mã OTP không chính xác. Bạn còn {remain} lần thử.",
            status_code=400,
        )

    # Khớp chính xác -> xóa mã OTP ngay lập tức để chống dùng lại
    db.delete(reg_otp)
    db.flush()


@router.get("/check-username")
def check_username_available(username: str, db: Session = Depends(get_db)):
    clean = username.strip().lower()
    if len(clean) < 6 or not clean.replace("_", "").isalnum():
        return SuccessEnvelope(data={"available": False})
    exists = db.scalar(select(User.id).where(User.username == clean))
    return SuccessEnvelope(data={"available": exists is None})


@router.post("/send-otp")
def send_otp(payload: dict, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    email = (payload.get("email") or "").strip().lower()
    purpose = (payload.get("purpose") or "REGISTER").strip().upper()

    if not email or "@" not in email or len(email.split("@")[0]) < 4:
        raise APIError(
            "INVALID_EMAIL",
            "Địa chỉ email không hợp lệ (tối thiểu 4 ký tự trước @).",
            status_code=400,
        )

    existing_user = db.scalar(select(User).where(User.email == email))

    if purpose == "REGISTER" and existing_user is not None:
        raise APIError(
            "EMAIL_ALREADY_EXISTS",
            "Email này đã được sử dụng cho một tài khoản khác. Vui lòng đăng nhập hoặc dùng email mới.",
            status_code=409,
        )

    if purpose == "RESET_PASSWORD" and existing_user is None:
        raise APIError(
            "EMAIL_NOT_REGISTERED",
            "Email này chưa được đăng ký tài khoản trên hệ thống.",
            status_code=404,
        )

    now = utcnow()
    otp = f"{random.randint(100000, 999999)}"

    reg_otp = db.get(RegistrationOTP, email)
    if reg_otp:
        elapsed = (now - reg_otp.last_sent_at).total_seconds()
        if elapsed < 60:
            raise APIError(
                "OTP_RATE_LIMIT",
                f"Vui lòng đợi {int(60 - elapsed)} giây trước khi gửi lại mã OTP.",
                status_code=429,
            )
        if elapsed > 3600:
            reg_otp.send_count = 0
        if reg_otp.send_count >= 5:
            raise APIError(
                "OTP_HOURLY_LIMIT",
                "Email này đã yêu cầu OTP quá 5 lần/giờ. Vui lòng thử lại sau.",
                status_code=429,
            )
        reg_otp.otp_code = otp
        reg_otp.attempts = 0
        reg_otp.send_count += 1
        reg_otp.last_sent_at = now
        reg_otp.expires_at = now + timedelta(minutes=5)
    else:
        db.add(
            RegistrationOTP(
                email=email,
                otp_code=otp,
                attempts=0,
                send_count=1,
                last_sent_at=now,
                expires_at=now + timedelta(minutes=5),
            )
        )

    db.commit()

    purpose_label = "Quên mật khẩu" if purpose == "RESET_PASSWORD" else "Đăng ký tài khoản"
    background_tasks.add_task(send_otp_email, to_email=email, otp_code=otp, purpose=purpose_label)

    return SuccessEnvelope(
        data={
            "message": f"Mã xác thực 6 số đang được gửi tới hộp thư {email}. Vui lòng kiểm tra Gmail!"
        }
    )


@router.post(
    "/register",
    response_model=SuccessEnvelope[AuthResponse],
    status_code=status.HTTP_201_CREATED,
)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    _verify_and_consume_otp(db, payload.email, payload.otp)

    user = auth_service.register_user(
        db=db,
        username=payload.username,
        email=payload.email,
        password=payload.password,
        full_name=payload.full_name,
        phone=payload.phone,
    )
    tokens = auth_service.issue_tokens_for_user(db, user)
    return SuccessEnvelope(data=_to_auth_response(user, tokens))


@router.post("/reset-password")
def reset_password(payload: dict, db: Session = Depends(get_db)):
    email = (payload.get("email") or "").strip().lower()
    otp = payload.get("otp") or ""
    new_password = payload.get("new_password") or ""

    if (
        len(new_password) < 8
        or not re.search(r"[A-Z]", new_password)
        or not re.search(r"[a-z]", new_password)
        or not re.search(r"\d", new_password)
    ):
        raise APIError(
            "WEAK_PASSWORD",
            "Mật khẩu mới phải từ 8 ký tự trở lên, bao gồm chữ hoa, chữ thường và chữ số.",
            status_code=400,
        )

    # Xác thực OTP đồng bộ
    _verify_and_consume_otp(db, email, otp)

    user = db.scalar(select(User).where(User.email == email))
    if not user:
        raise APIError("USER_NOT_FOUND", "Không tìm thấy tài khoản với email này.", status_code=404)

    user.password_hash = hash_password(new_password)
    user.failed_login_attempts = 0
    user.locked_until = None
    db.commit()
    return SuccessEnvelope(data={"message": "Đặt lại mật khẩu thành công."})


@router.post("/login", response_model=SuccessEnvelope[AuthResponse])
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    identifier = payload.username or payload.email
    user = auth_service.authenticate_user(db, identifier, payload.password)
    tokens = auth_service.issue_tokens_for_user(db, user)
    return SuccessEnvelope(data=_to_auth_response(user, tokens))


@router.post("/refresh", response_model=SuccessEnvelope[AuthResponse])
def refresh(payload: RefreshRequest, db: Session = Depends(get_db)):
    result = auth_service.refresh_session(db, payload.refresh_token)
    return SuccessEnvelope(
        data=_to_auth_response(result["user"], result["tokens"])
    )


@router.get("/me", response_model=SuccessEnvelope[MeResponse])
def me(ctx: UserContext = Depends(get_user_context)):
    return SuccessEnvelope(
        data=MeResponse(user=_to_user_public(ctx.user, ctx.roles, ctx.shop))
    )