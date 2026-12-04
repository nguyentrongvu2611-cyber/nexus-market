from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import UserContext, get_user_context
from app.core.database import get_db
from app.core.security import hash_password, verify_password
from app.schemas.common import SuccessEnvelope

router = APIRouter(prefix="/users", tags=["Users"])


class UpdateProfilePayload(BaseModel):
    full_name: Optional[str] = Field(default=None, max_length=150)
    phone: Optional[str] = Field(default=None, max_length=20)
    gender: Optional[str] = None
    dob: Optional[str] = None
    avatar_url: Optional[str] = None
    bank_accounts: Optional[list] = None
    addresses: Optional[list] = None


class ChangePasswordPayload(BaseModel):
    old_password: str
    new_password: str = Field(min_length=6, max_length=72)


@router.get("/me")
def get_my_profile(ctx: UserContext = Depends(get_user_context)):
    u = ctx.user
    return SuccessEnvelope(
        data={
            "id": u.id,
            "username": u.username,
            "email": u.email,
            "full_name": u.full_name,
            "phone": u.phone,
            "gender": u.gender,
            "dob": u.dob,
            "avatar_url": u.avatar_url,
            "bank_accounts": u.bank_accounts or [],
            "addresses": u.addresses or [],
            "nexus_xu": u.nexus_xu,
        }
    )


@router.put("/me")
def update_my_profile(
    payload: UpdateProfilePayload,
    ctx: UserContext = Depends(get_user_context),
    db: Session = Depends(get_db),
):
    u = ctx.user
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(u, k, v)
    db.commit()
    db.refresh(u)
    return SuccessEnvelope(data={"message": "Cập nhật hồ sơ thành công."})


@router.put("/me/password")
def change_password(
    payload: ChangePasswordPayload,
    ctx: UserContext = Depends(get_user_context),
    db: Session = Depends(get_db),
):
    u = ctx.user
    if not verify_password(payload.old_password, u.password_hash):
        raise HTTPException(status_code=400, detail="Mật khẩu hiện tại không đúng.")
    u.password_hash = hash_password(payload.new_password)
    db.commit()
    return SuccessEnvelope(data={"message": "Đổi mật khẩu thành công."})


@router.delete("/me")
def delete_my_account(
    ctx: UserContext = Depends(get_user_context),
    db: Session = Depends(get_db),
):
    ctx.user.is_active = False
    db.commit()
    return SuccessEnvelope(data={"message": "Tài khoản đã được vô hiệu hóa."})