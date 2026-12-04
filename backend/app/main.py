from __future__ import annotations

import logging
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import IntegrityError

from app.api.errors import (
    api_error_handler,
    integrity_error_handler,
    validation_error_handler,
)
from app.api.routers import admin as admin_router
from app.api.routers import admin_disputes as admin_disputes_router
from app.api.routers import admin_orders as admin_orders_router
from app.api.routers import auth as auth_router
from app.api.routers import catalog as catalog_router
from app.api.routers import finance as finance_router
from app.api.routers import orders as orders_router
from app.api.routers import seller_orders as seller_orders_router
from app.api.routers.seller_products import router as seller_products_router
from app.api.routers import shops as shops_router
from app.api.routers import users as users_router
from app.core.config import get_settings
from app.core.exceptions import APIError
from pathlib import Path
from fastapi.staticfiles import StaticFiles
from app.api.routers import seller_disputes as seller_disputes_router
from app.api.routers import seller_vouchers as seller_vouchers_router
from app.api.routers import upload as upload_router
from app.api.routers import ws as ws_router
from app.api.routers import admin_vouchers as admin_vouchers_router
from app.api.routers import vouchers as vouchers_router
from app.core.schema_sync import sync_voucher_schema
from app.api.routers import chat
settings = get_settings()
logging.basicConfig(
    level=logging.DEBUG if settings.DEBUG else logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    sync_voucher_schema()
    yield

app = FastAPI(
    title=settings.APP_NAME,
    version="0.1.0",
    lifespan=lifespan,
    docs_url="/docs" if settings.DEBUG else None,
    redoc_url="/redoc" if settings.DEBUG else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    rid = request.headers.get("X-Request-Id") or f"req_{uuid.uuid4().hex[:12]}"
    request.state.request_id = rid
    response = await call_next(request)
    response.headers["X-Request-Id"] = rid
    return response


app.add_exception_handler(APIError, api_error_handler)
app.add_exception_handler(RequestValidationError, validation_error_handler)
app.add_exception_handler(IntegrityError, integrity_error_handler)


UPLOAD_DIR = Path(__file__).resolve().parents[1] / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


class CachedStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope):
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


app.mount("/uploads", CachedStaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

app.include_router(upload_router.router, prefix="/api/v1")
app.include_router(seller_vouchers_router.router, prefix="/api/v1")
app.include_router(seller_disputes_router.router, prefix="/api/v1")
app.include_router(auth_router.router, prefix="/api/v1")
app.include_router(users_router.router, prefix="/api/v1")
app.include_router(shops_router.router, prefix="/api/v1")
app.include_router(catalog_router.router, prefix="/api/v1")
app.include_router(orders_router.router, prefix="/api/v1")
app.include_router(seller_orders_router.router, prefix="/api/v1")
app.include_router(seller_products_router, prefix="/api/v1")
app.include_router(finance_router.router, prefix="/api/v1")
app.include_router(admin_router.router, prefix="/api/v1")
app.include_router(admin_orders_router.router, prefix="/api/v1")
app.include_router(admin_disputes_router.router, prefix="/api/v1")
app.include_router(ws_router.router, prefix="/api/v1")
app.include_router(admin_vouchers_router.router, prefix="/api/v1")
app.include_router(vouchers_router.router, prefix="/api/v1")
app.include_router(chat.router, prefix="/api/v1")

@app.get("/healthz", tags=["Health"])
def healthz():
    return {"success": True, "data": {"status": "ok"}}