from typing import Any, Generic, Optional, TypeVar
from pydantic import BaseModel

T = TypeVar("T")


class Meta(BaseModel):
    cursor: Optional[str] = None
    limit: Optional[int] = None
    total: Optional[int] = None


class SuccessEnvelope(BaseModel, Generic[T]):
    success: bool = True
    data: T
    meta: Optional[Meta] = None


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: Optional[dict[str, Any]] = None
    request_id: str


class ErrorEnvelope(BaseModel):
    success: bool = False
    error: ErrorDetail