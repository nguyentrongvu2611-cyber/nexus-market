import re
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

DISPOSABLE_DOMAINS = {
    "tempmail.com", "10minutemail.com", "mailinator.com", "yopmail.com", "guerrillamail.com"
}
RESERVED_USERNAMES = {"admin", "administrator", "root", "system", "support", "nexus", "moderator"}


class RegisterRequest(BaseModel):
    username: str = Field(min_length=6, max_length=30)
    full_name: str = Field(min_length=4, max_length=100)
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6)
    password: str = Field(min_length=8, max_length=72)
    phone: Optional[str] = Field(default=None, max_length=20)

    @field_validator("username")
    @classmethod
    def _validate_username(cls, v: str) -> str:
        val = v.strip().lower()
        if not re.match(r"^[a-z0-9_]{6,30}$", val):
            raise ValueError("Tên đăng nhập phải từ 6-30 ký tự, chỉ gồm chữ thường, số và dấu gạch dưới (_).")
        if len(set(val)) < 3:
            raise ValueError("Tên đăng nhập quá đơn giản (không được lặp 1-2 ký tự).")
        if val in RESERVED_USERNAMES:
            raise ValueError("Tên đăng nhập này thuộc hệ thống, vui lòng chọn tên khác.")
        return val

    @field_validator("full_name")
    @classmethod
    def _validate_full_name(cls, v: str) -> str:
        clean = " ".join(v.strip().split())
        parts = clean.split(" ")
        if len(parts) < 2:
            raise ValueError("Họ và tên phải có đầy đủ họ và tên (ít nhất 2 từ).")
        if not re.match(r"^[A-Za-zÀ-ỹ\s]{4,100}$", clean):
            raise ValueError("Họ và tên chỉ được chứa chữ cái và khoảng trắng.")
        return clean

    @field_validator("email")
    @classmethod
    def _validate_email(cls, v: EmailStr) -> str:
        email_str = str(v).strip().lower()
        local_part, domain = email_str.split("@", 1)
        if len(local_part) < 4:
            raise ValueError("Phần tên email trước @ phải có ít nhất 4 ký tự.")
        if domain in DISPOSABLE_DOMAINS:
            raise ValueError("Không chấp nhận địa chỉ email dùng một lần.")
        return email_str

    @field_validator("otp")
    @classmethod
    def _validate_otp(cls, v: str) -> str:
        val = v.strip()
        if not re.match(r"^\d{6}$", val):
            raise ValueError("Mã OTP phải gồm đúng 6 chữ số.")
        return val

    @field_validator("password")
    @classmethod
    def _validate_password(cls, v: str) -> str:
        if not re.search(r"[A-Z]", v) or not re.search(r"[a-z]", v) or not re.search(r"\d", v):
            raise ValueError("Mật khẩu phải có ít nhất 8 ký tự, bao gồm chữ hoa, chữ thường và số.")
        return v


class LoginRequest(BaseModel):
    email: Optional[str] = None
    username: Optional[str] = None
    password: str = Field(min_length=1, max_length=72)

    @model_validator(mode="after")
    def _validate_identifier(self) -> "LoginRequest":
        if not (self.email or self.username):
            raise ValueError("Vui lòng nhập tên đăng nhập hoặc email.")
        return self


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=10)


class ShopSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    status: str
    is_platform_shop: bool


class UserPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    email: EmailStr
    full_name: str
    phone: Optional[str] = None
    roles: List[str] = Field(default_factory=list)
    shop: Optional[ShopSummary] = None
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "Bearer"
    expires_in: int
    user: UserPublic


class MeResponse(BaseModel):
    user: UserPublic


class AccountResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: Optional[str] = None
    email: EmailStr
    full_name: str
    phone: Optional[str] = None
    is_active: bool
    roles: List[str] = Field(default_factory=list)