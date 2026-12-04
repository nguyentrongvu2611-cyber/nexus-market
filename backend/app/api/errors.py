from __future__ import annotations

import logging
import uuid

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

from app.core.exceptions import APIError
from app.schemas.common import ErrorDetail, ErrorEnvelope

logger = logging.getLogger(__name__)


def _request_id(request: Request) -> str:
    rid = getattr(request.state, "request_id", None)
    if rid:
        return rid
    return request.headers.get("X-Request-Id") or f"req_{uuid.uuid4().hex[:12]}"


async def api_error_handler(request: Request, exc: APIError) -> JSONResponse:
    body = ErrorEnvelope(
        error=ErrorDetail(
            code=exc.code,
            message=exc.message,
            details=exc.details,
            request_id=_request_id(request),
        )
    )
    return JSONResponse(
        status_code=exc.status_code, content=body.model_dump(mode="json")
    )


async def validation_error_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    body = ErrorEnvelope(
        error=ErrorDetail(
            code="VALIDATION_ERROR",
            message="Dữ liệu không hợp lệ.",
            details={"errors": exc.errors()},
            request_id=_request_id(request),
        )
    )
    return JSONResponse(status_code=400, content=body.model_dump(mode="json"))


async def integrity_error_handler(
    request: Request, exc: IntegrityError
) -> JSONResponse:
    logger.warning("IntegrityError: %s", exc.orig)
    body = ErrorEnvelope(
        error=ErrorDetail(
            code="CONFLICT",
            message="Dữ liệu vi phạm ràng buộc.",
            details=None,
            request_id=_request_id(request),
        )
    )
    return JSONResponse(status_code=409, content=body.model_dump(mode="json"))