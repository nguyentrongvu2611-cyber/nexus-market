from __future__ import annotations

import io
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.concurrency import run_in_threadpool
from PIL import Image, ImageOps, UnidentifiedImageError

from app.api.deps import UserContext, get_user_context
from app.core.exceptions import APIError
from app.schemas.common import SuccessEnvelope

router = APIRouter(tags=["Upload"])

UPLOAD_DIR = Path(__file__).resolve().parents[3] / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
MAX_FILE_SIZE = 5 * 1024 * 1024  # 5MB


def _process_and_save_webp(content: bytes, dest: Path, thumb_dest: Path) -> int:
    with Image.open(io.BytesIO(content)) as img:
        img = ImageOps.exif_transpose(img)
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGBA" if "transparency" in img.info else "RGB")

        # Bản đầy đủ (tối đa 1200px) cho trang chi tiết sản phẩm
        full_img = img.copy()
        full_img.thumbnail((1200, 1200), Image.Resampling.LANCZOS)
        full_img.save(dest, format="WEBP", quality=82, method=4)

        # Bản thumbnail (tối đa 400px) cho danh sách & bảng Seller
        thumb_img = img.copy()
        thumb_img.thumbnail((400, 400), Image.Resampling.LANCZOS)
        thumb_img.save(thumb_dest, format="WEBP", quality=75, method=4)

    return dest.stat().st_size


@router.post("/upload")
async def upload_image(
    file: UploadFile = File(...),
    ctx: UserContext = Depends(get_user_context),
):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise APIError(
            "INVALID_FILE_TYPE",
            "Chỉ hỗ trợ định dạng ảnh: .jpg, .jpeg, .png, .webp, .gif.",
            status_code=400,
        )

    content = await file.read()
    if len(content) > MAX_FILE_SIZE:
        raise APIError(
            "FILE_TOO_LARGE",
            "Dung lượng ảnh vượt quá giới hạn tối đa 5MB.",
            status_code=400,
        )

    base_name = f"{ctx.user_id}_{uuid.uuid4().hex[:12]}"
    dest = UPLOAD_DIR / f"{base_name}.webp"
    thumb_dest = UPLOAD_DIR / f"{base_name}_thumb.webp"

    try:
        saved_size = await run_in_threadpool(
            _process_and_save_webp, content, dest, thumb_dest
        )
    except UnidentifiedImageError:
        raise APIError(
            "INVALID_IMAGE",
            "File tải lên không phải là ảnh hợp lệ hoặc đã bị hỏng.",
            status_code=400,
        )

    return SuccessEnvelope(
        data={
            "url": f"/uploads/{base_name}.webp",
            "thumb_url": f"/uploads/{base_name}_thumb.webp",
            "filename": f"{base_name}.webp",
            "size_kb": round(saved_size / 1024, 1),
        }
    )