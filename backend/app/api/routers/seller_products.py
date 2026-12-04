from __future__ import annotations

import csv
import io
import re
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from sqlalchemy import or_
from sqlalchemy.orm import Session, selectinload

from app.api.deps import UserContext, require_seller_active
from app.core.database import get_db
from app.models.base import utcnow
from app.models.catalog import Category, Product, ProductAttribute, ProductVariant

router = APIRouter(prefix="/seller/products", tags=["Seller Products"])

CSV_HEADERS = [
    "Tên Sản Phẩm",
    "Danh Mục",
    "Thương Hiệu",
    "Nhóm Phân Loại 1",
    "Giá Trị 1",
    "Ảnh Phân Loại 1",
    "Nhóm Phân Loại 2",
    "Giá Trị 2",
    "SKU",
    "Giá Bán (VNĐ)",
    "Tồn Kho",
    "Cân Nặng (g)",
    "Ảnh Chung (ngăn cách |)",
    "Thông Số Kỹ Thuật (Tên: Giá trị | ...)",
    "Kèm Bảng Size (CÓ/KHÔNG)",
    "Mô Tả",
]

DEFAULT_SIZE_GUIDE = {
    "columns": [
        "Size",
        "Chiều rộng (cm)",
        "Vai (cm)",
        "Chiều dài (cm)",
        "Chiều cao (cm)",
        "Cân nặng (kg)",
    ],
    "rows": [
        ["M", "46.5", "42", "64", "155-165", "44-53"],
        ["L", "49.3", "44", "66", "160-170", "54-62"],
        ["XL", "52", "45", "68", "160-172", "63-69"],
        ["XXL", "54", "46.5", "70", "160-175", "70-76"],
    ],
}


def slugify_code(text: str) -> str:
    if not text:
        return "VAR"
    text = str(text).upper().strip()
    char_map = {
        "Đ": "D", "Á": "A", "À": "A", "Ả": "A", "Ã": "A", "Ạ": "A",
        "É": "E", "È": "E", "Ẻ": "E", "Ẽ": "E", "Ẹ": "E",
        "Í": "I", "Ì": "I", "Ỉ": "I", "Ĩ": "I", "Ị": "I",
        "Ó": "O", "Ò": "O", "Ỏ": "O", "Õ": "O", "Ọ": "O",
        "Ú": "U", "Ù": "U", "Ủ": "U", "Ũ": "U", "Ụ": "U",
    }
    for k, v in char_map.items():
        text = text.replace(k, v)
    text = re.sub(r"[^A-Z0-9]", "", text)
    return text[:4] if text else "VAR"


def generate_nexus_code(db: Session) -> str:
    prefix = f"NX-{utcnow().strftime('%y%m')}"
    while True:
        code = f"{prefix}-{uuid.uuid4().hex[:4].upper()}"
        if not db.query(Product.id).filter(Product.nexus_code == code).first():
            return code


def _build_styled_excel(
    sheet_title: str,
    headers: list[str],
    rows: list[list],
    col_widths: list[int],
) -> io.BytesIO:
    wb = Workbook()
    ws = wb.active
    ws.title = sheet_title

    header_font = Font(name="Times New Roman", size=13, bold=True, color="FFFFFF")
    body_font = Font(name="Times New Roman", size=13, color="1F2937")
    header_fill = PatternFill(start_color="4F46E5", end_color="4F46E5", fill_type="solid")
    zebra_fill = PatternFill(start_color="F5F7FF", end_color="F5F7FF", fill_type="solid")

    thin = Side(border_style="thin", color="D1D5DB")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    ws.append(headers)
    ws.row_dimensions[1].height = 36
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = border

    for r_idx, row_data in enumerate(rows, start=2):
        ws.append(row_data)
        ws.row_dimensions[r_idx].height = 38
        is_zebra = r_idx % 2 == 1
        for c_idx, val in enumerate(row_data, start=1):
            cell = ws.cell(row=r_idx, column=c_idx)
            cell.font = body_font
            cell.border = border
            if is_zebra:
                cell.fill = zebra_fill

            if isinstance(val, (int, float)):
                cell.alignment = Alignment(horizontal="right", vertical="center")
                cell.number_format = "#,##0"
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)

    for idx, width in enumerate(col_widths, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = width

    ws.freeze_panes = "A2"

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


@router.get("")
def get_seller_products(
    status: Optional[str] = None,
    q: Optional[str] = None,
    db: Session = Depends(get_db),
    ctx: UserContext = Depends(require_seller_active),
):
    query = (
        db.query(Product)
        .options(selectinload(Product.variants), selectinload(Product.attributes))
        .filter(Product.shop_id == ctx.shop.id, Product.status != "DELETED")
    )

    if status and status != "ALL":
        if status == "OUT_OF_STOCK":
            query = query.filter(
                Product.variants.any(ProductVariant.stock_quantity == 0)
            )
        else:
            query = query.filter(Product.status == status)

    if q and q.strip():
        kw = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Product.name.ilike(kw),
                Product.nexus_code.ilike(kw),
                Product.variants.any(ProductVariant.sku.ilike(kw)),
            )
        )

    products = query.order_by(Product.id.desc()).all()

    base_q = db.query(Product).filter(
        Product.shop_id == ctx.shop.id, Product.status != "DELETED"
    )
    stats = {
        "total": base_q.count(),
        "active": base_q.filter(Product.status == "ACTIVE").count(),
        "pending": base_q.filter(Product.status == "PENDING").count(),
        "draft": base_q.filter(Product.status == "DRAFT").count(),
        "out_of_stock": base_q.filter(
            Product.variants.any(ProductVariant.stock_quantity == 0)
        ).count(),
    }
    return {"products": products, "stats": stats}


@router.post("")
def create_product(
    payload: dict,
    db: Session = Depends(get_db),
    ctx: UserContext = Depends(require_seller_active),
):
    name = payload.get("name")
    if not name or not str(name).strip():
        raise HTTPException(status_code=422, detail="Vui lòng nhập tên sản phẩm.")

    nexus_code = generate_nexus_code(db)
    is_draft = bool(payload.get("is_draft", False))
    product_status = "DRAFT" if is_draft else "PENDING"

    images = payload.get("images") or payload.get("image_urls") or []
    if isinstance(images, str):
        images = [images]

    new_product = Product(
        shop_id=ctx.shop.id,
        nexus_code=nexus_code,
        name=name.strip(),
        brand_name=payload.get("brand_name"),
        short_description=payload.get("short_description"),
        description=payload.get("description"),
        category_id=payload.get("category_id"),
        image_urls=images,
        seo_title=payload.get("seo_title"),
        seo_description=payload.get("seo_description"),
        status=product_status,
        specifications=payload.get("specifications") or [],
        size_guide=payload.get("size_guide"),
    )
    db.add(new_product)
    db.flush()

    raw_attrs = payload.get("variation_groups") or payload.get("attributes") or []
    for attr in raw_attrs:
        attr_name = attr.get("name")
        attr_opts = attr.get("options", [])
        if attr_name and attr_opts:
            db.add(
                ProductAttribute(
                    product_id=new_product.id,
                    name=str(attr_name).strip(),
                    options=attr_opts,
                )
            )

    variants_data = payload.get("variants", [])
    if not variants_data:
        db.add(
            ProductVariant(
                product_id=new_product.id,
                sku=f"{nexus_code}-DEF",
                option_values={"Phân loại": "Mặc định"},
                price_amount=int(payload.get("price") or payload.get("price_amount") or 0),
                stock_quantity=int(payload.get("stock") or payload.get("stock_quantity") or 0),
                weight_g=int(payload.get("weight") or payload.get("weight_g") or 500),
                image_url=images[0] if images else None,
                status="ACTIVE",
            )
        )
    else:
        for idx, var in enumerate(variants_data, start=1):
            opt_vals = var.get("option_values", {})
            if var.get("sku") and str(var.get("sku")).strip():
                v_sku = str(var.get("sku")).strip()
            elif opt_vals and isinstance(opt_vals, dict):
                slugs = [slugify_code(val) for val in opt_vals.values()]
                v_sku = f"{nexus_code}-" + "-".join(slugs)
            else:
                v_sku = f"{nexus_code}-V{idx}"

            db.add(
                ProductVariant(
                    product_id=new_product.id,
                    sku=v_sku,
                    barcode=var.get("barcode"),
                    option_values=opt_vals if isinstance(opt_vals, dict) else {},
                    price_amount=int(var.get("price") or var.get("price_amount") or 0),
                    sale_price=int(var["sale_price"]) if var.get("sale_price") else None,
                    cost_price=int(var["cost_price"]) if var.get("cost_price") else None,
                    stock_quantity=int(var.get("stock") or var.get("stock_quantity") or 0),
                    weight_g=int(
                        var.get("weight")
                        or var.get("weight_g")
                        or payload.get("weight", 500)
                    ),
                    image_url=var.get("image_url") or var.get("image_preview"),
                    status="ACTIVE",
                )
            )

    db.commit()
    msg = (
        "Đã lưu bản nháp thành công!"
        if is_draft
        else "Đã gửi bài lên hệ thống! Đang chờ Admin phê duyệt."
    )
    return {
        "message": msg,
        "nexus_code": nexus_code,
        "id": new_product.id,
        "product_id": new_product.id,
    }


@router.post("/bulk-action")
def bulk_action(
    payload: dict,
    db: Session = Depends(get_db),
    ctx: UserContext = Depends(require_seller_active),
):
    action = payload.get("action")
    ids = payload.get("ids", [])
    if not ids:
        return {"message": "Chưa chọn sản phẩm nào."}

    query = db.query(Product).filter(
        Product.id.in_(ids), Product.shop_id == ctx.shop.id
    )
    if action == "SUBMIT":
        updated = (
            query.filter(Product.status == "DRAFT")
            .update({Product.status: "PENDING"}, synchronize_session=False)
        )
        db.commit()
        return {"message": f"Đã gửi duyệt {updated} sản phẩm lên Admin!"}
    elif action == "HIDE":
        query.update({"status": "HIDDEN"}, synchronize_session=False)
    elif action == "ACTIVE":
        query.update({"status": "ACTIVE"}, synchronize_session=False)
    elif action == "DELETE":
        query.update({"status": "DELETED"}, synchronize_session=False)
    else:
        raise HTTPException(status_code=400, detail="Hành động không hợp lệ.")

    db.commit()
    return {"message": f"Đã thực hiện {action} thành công!"}


@router.get("/template/csv")
def download_csv_template(
    ctx: UserContext = Depends(require_seller_active),
):
    rows = [
        [
            "Áo sơ mi nam nữ form rộng vải lụa mịn",
            "Thời trang Unisex (Nam & Nữ)",
            "NPV Fashion",
            "Màu sắc",
            "Đen",
            "https://down-vn.img.susercontent.com/file/vn-11134207-7ras8-m1gtq3tywswj26",
            "Kích cỡ",
            "L",
            "NPV-SM-DEN-L",
            65000,
            100,
            250,
            "https://down-vn.img.susercontent.com/file/vn-11134207-7r98o-lu2byzx2cjdrbb",
            "Chất liệu: Lụa mịn | Xuất xứ: Việt Nam | Phong cách: Hàn Quốc | Gửi từ: TP. Hồ Chí Minh",
            "CÓ",
            "Chất vải lụa chống nhăn, form rộng unisex dễ phối đồ.",
        ],
        [
            "Áo sơ mi nam nữ form rộng vải lụa mịn",
            "Thời trang Unisex (Nam & Nữ)",
            "NPV Fashion",
            "Màu sắc",
            "Trắng",
            "https://down-vn.img.susercontent.com/file/vn-11134207-7ras8-m1gtqa11ucvz65",
            "Kích cỡ",
            "XL",
            "NPV-SM-TRANG-XL",
            69000,
            80,
            250,
            "",
            "",
            "",
            "",
        ],
    ]
    col_widths = [36, 28, 16, 18, 14, 34, 18, 14, 18, 16, 12, 14, 36, 44, 20, 42]
    buf = _build_styled_excel("Mau_Nhap_San_Pham", CSV_HEADERS, rows, col_widths)

    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=mau_nhap_san_pham_nexus.xlsx"},
    )


@router.get("/export/csv")
def export_products_csv(
    db: Session = Depends(get_db),
    ctx: UserContext = Depends(require_seller_active),
):
    products = (
        db.query(Product)
        .options(
            selectinload(Product.variants),
            selectinload(Product.attributes),
            selectinload(Product.category),
        )
        .filter(Product.shop_id == ctx.shop.id)
        .order_by(Product.id.desc())
        .all()
    )

    headers = ["ID", "Mã Nexus", "Trạng Thái", *CSV_HEADERS]
    rows = []
    for p in products:
        cat_name = p.category.name if p.category else ""
        imgs_str = "|".join(p.image_urls or [])
        specs_str = " | ".join(
            f"{s.get('label', '')}: {s.get('value', '')}"
            for s in (p.specifications or [])
            if s.get("label") and s.get("value")
        )
        has_size = "CÓ" if p.size_guide else "KHÔNG"
        desc_clean = (p.description or "").replace("\r\n", " ").replace("\n", " ")

        attr_names = [a.name for a in (p.attributes or [])]
        t1_name = attr_names[0] if len(attr_names) >= 1 else ""
        t2_name = attr_names[1] if len(attr_names) >= 2 else ""

        for v in (p.variants or []):
            opts = v.option_values if isinstance(v.option_values, dict) else {}
            t1_val = opts.get(t1_name, "") if t1_name else ""
            t2_val = opts.get(t2_name, "") if t2_name else ""
            rows.append([
                p.id, p.nexus_code, p.status,
                p.name, cat_name, p.brand_name or "",
                t1_name, t1_val, v.image_url or "",
                t2_name, t2_val, v.sku, v.price_amount, v.stock_quantity,
                v.weight_g or 500, imgs_str, specs_str, has_size, desc_clean,
            ])

    col_widths = [8, 16, 14, 36, 28, 16, 18, 14, 34, 18, 14, 18, 16, 12, 14, 36, 44, 20, 42]
    buf = _build_styled_excel("Danh_Sach_San_Pham", headers, rows, col_widths)

    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=danh_sach_san_pham_nexus.xlsx"},
    )


@router.post("/import/csv")
async def import_products_csv(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    ctx: UserContext = Depends(require_seller_active),
):
    fname = (file.filename or "").lower()
    if not fname.endswith((".xlsx", ".csv")):
        raise HTTPException(
            status_code=400, detail="Hệ thống chỉ hỗ trợ file .xlsx hoặc .csv"
        )

    content = await file.read()
    parsed_rows: list[dict] = []

    if fname.endswith(".xlsx"):
        wb = load_workbook(io.BytesIO(content), data_only=True)
        ws = wb.active
        all_rows = list(ws.iter_rows(values_only=True))
        if all_rows:
            headers = [str(h).strip() if h is not None else "" for h in all_rows[0]]
            for r in all_rows[1:]:
                parsed_rows.append(
                    {headers[i]: (r[i] if i < len(r) else "") for i in range(len(headers))}
                )
    else:
        decoded = content.decode("utf-8-sig", errors="ignore")
        first_line = decoded.splitlines()[0] if decoded.splitlines() else ""
        delimiter = ";" if first_line.count(";") >= first_line.count(",") else ","
        parsed_rows = list(csv.DictReader(io.StringIO(decoded), delimiter=delimiter))

    grouped: dict[str, list[dict]] = {}
    for row in parsed_rows:
        name = str(row.get("Tên Sản Phẩm") or row.get("name") or "").strip()
        if not name:
            continue
        grouped.setdefault(name, []).append(row)

    cat_map = {c.name.strip().lower(): c.id for c in db.query(Category).all()}
    count = 0

    for prod_name, rows in grouped.items():
        first = rows[0]
        nexus_code = generate_nexus_code(db)
        cat_name = str(first.get("Danh Mục") or "").strip().lower()

        raw_imgs = str(
            first.get("Ảnh Chung (ngăn cách |)")
            or first.get("Ảnh (ngăn cách bằng |)")
            or first.get("Ảnh")
            or ""
        )
        image_urls = [
            u.strip()
            for u in re.split(r"[|,]", raw_imgs)
            if u.strip().startswith(("http://", "https://", "/uploads/"))
        ]

        raw_specs = str(first.get("Thông Số Kỹ Thuật (Tên: Giá trị | ...)") or "")
        specs = []
        for part in raw_specs.split("|"):
            if ":" in part:
                k, v = part.split(":", 1)
                if k.strip() and v.strip():
                    specs.append({"label": k.strip(), "value": v.strip()})

        want_size = str(first.get("Kèm Bảng Size (CÓ/KHÔNG)") or "").strip().upper()
        size_guide = DEFAULT_SIZE_GUIDE if want_size in ("CÓ", "CO", "YES", "1", "TRUE") else None

        new_prod = Product(
            shop_id=ctx.shop.id,
            nexus_code=nexus_code,
            category_id=cat_map.get(cat_name),
            name=prod_name,
            brand_name=str(first.get("Thương Hiệu") or "").strip() or None,
            description=str(first.get("Mô Tả") or "").strip() or None,
            image_urls=image_urls,
            specifications=specs,
            size_guide=size_guide,
            status="DRAFT",
        )
        db.add(new_prod)
        db.flush()

        t1_name = str(first.get("Nhóm Phân Loại 1") or "").strip()
        t2_name = str(first.get("Nhóm Phân Loại 2") or "").strip()
        t1_opts, t2_opts = [], []

        for idx, r in enumerate(rows, start=1):
            v1 = str(r.get("Giá Trị 1") or "").strip()
            v2 = str(r.get("Giá Trị 2") or "").strip()
            if t1_name and v1 and v1 not in t1_opts:
                t1_opts.append(v1)
            if t2_name and v2 and v2 not in t2_opts:
                t2_opts.append(v2)

            opt_values = {}
            if t1_name and v1:
                opt_values[t1_name] = v1
            if t2_name and v2:
                opt_values[t2_name] = v2
            if not opt_values:
                opt_values = {"Phân loại": str(r.get("Phân Loại") or "Mặc định").strip()}

            v_img = str(r.get("Ảnh Phân Loại 1") or "").strip()
            if not v_img.startswith(("http://", "https://", "/uploads/")):
                v_img = image_urls[0] if image_urls else None

            price = int(float(r.get("Giá Bán (VNĐ)") or r.get("Giá Bán") or 0))
            stock = int(float(r.get("Tồn Kho") or 0))
            weight_g = int(float(r.get("Cân Nặng (g)") or 500))
            sku = str(r.get("SKU") or "").strip() or f"{nexus_code}-V{idx}"

            db.add(
                ProductVariant(
                    product_id=new_prod.id,
                    sku=sku,
                    option_values=opt_values,
                    price_amount=price,
                    stock_quantity=stock,
                    weight_g=weight_g,
                    image_url=v_img,
                    status="ACTIVE",
                )
            )

        if t1_name and t1_opts:
            db.add(ProductAttribute(product_id=new_prod.id, name=t1_name, options=t1_opts))
        if t2_name and t2_opts:
            db.add(ProductAttribute(product_id=new_prod.id, name=t2_name, options=t2_opts))

        count += 1

    db.commit()
    return {
        "message": f"Đã nhập {count} sản phẩm vào Bản nháp! Vui lòng kiểm tra trước khi gửi duyệt."
    }


@router.get("/{product_id}")
def get_seller_product(
    product_id: int,
    db: Session = Depends(get_db),
    ctx: UserContext = Depends(require_seller_active),
):
    p = (
        db.query(Product)
        .options(selectinload(Product.variants), selectinload(Product.attributes))
        .filter(Product.id == product_id, Product.shop_id == ctx.shop.id)
        .first()
    )
    if not p:
        raise HTTPException(status_code=404, detail="Không tìm thấy sản phẩm.")

    return {
        "success": True,
        "data": {
            "id": p.id,
            "nexus_code": p.nexus_code,
            "name": p.name,
            "brand_name": p.brand_name or "",
            "category_id": p.category_id,
            "short_description": p.short_description or "",
            "description": p.description or "",
            "image_urls": p.image_urls or [],
            "status": p.status,
            "specifications": p.specifications or [],
            "size_guide": p.size_guide,
            "attributes": [
                {"id": a.id, "name": a.name, "options": a.options}
                for a in (p.attributes or [])
            ],
            "variants": [
                {
                    "id": v.id,
                    "sku": v.sku,
                    "option_values": v.option_values or {},
                    "price_amount": v.price_amount,
                    "stock_quantity": v.stock_quantity,
                    "weight_g": v.weight_g or 500,
                    "image_url": v.image_url or "",
                }
                for v in (p.variants or [])
            ],
        },
    }


@router.put("/{product_id}")
def update_product(
    product_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    ctx: UserContext = Depends(require_seller_active),
):
    p = (
        db.query(Product)
        .options(selectinload(Product.variants), selectinload(Product.attributes))
        .filter(Product.id == product_id, Product.shop_id == ctx.shop.id)
        .first()
    )
    if not p:
        raise HTTPException(status_code=404, detail="Không tìm thấy sản phẩm.")

    for field in (
        "name",
        "brand_name",
        "category_id",
        "short_description",
        "description",
        "specifications",
        "size_guide",
    ):
        if field in payload:
            setattr(p, field, payload[field])

    if "images" in payload:
        p.image_urls = payload["images"] or []
    if "is_draft" in payload:
        p.status = "DRAFT" if payload["is_draft"] else "PENDING"
    elif "status" in payload and payload["status"] in ("DRAFT", "PENDING", "ACTIVE", "HIDDEN"):
        p.status = payload["status"]

    if "variation_groups" in payload or ("price" in payload and "stock" in payload):
        db.query(ProductAttribute).filter(ProductAttribute.product_id == p.id).delete()
        db.query(ProductVariant).filter(ProductVariant.product_id == p.id).delete()
        db.flush()

        weight_g = int(payload.get("weight") or 500)
        groups = payload.get("variation_groups") or []
        variants_in = payload.get("variants") or []

        for g in groups:
            db.add(ProductAttribute(product_id=p.id, name=g["name"], options=g["options"]))

        if variants_in:
            for idx, v in enumerate(variants_in, start=1):
                db.add(
                    ProductVariant(
                        product_id=p.id,
                        sku=(v.get("sku") or f"{p.nexus_code}-V{idx}").strip(),
                        option_values=v.get("option_values") or {},
                        price_amount=int(v.get("price_amount") or 0),
                        stock_quantity=int(v.get("stock_quantity") or 0),
                        weight_g=weight_g,
                        image_url=v.get("image_url") or (p.image_urls[0] if p.image_urls else None),
                        status="ACTIVE",
                    )
                )
        else:
            db.add(
                ProductVariant(
                    product_id=p.id,
                    sku=f"{p.nexus_code}-DEF",
                    option_values={"Phân loại": "Mặc định"},
                    price_amount=int(payload.get("price") or 0),
                    stock_quantity=int(payload.get("stock") or 0),
                    weight_g=weight_g,
                    image_url=p.image_urls[0] if p.image_urls else None,
                    status="ACTIVE",
                )
            )

    db.commit()
    return {"success": True, "message": "Đã cập nhật sản phẩm thành công!", "id": p.id}


@router.delete("/{product_id}")
def delete_product(
    product_id: int,
    db: Session = Depends(get_db),
    ctx: UserContext = Depends(require_seller_active),
):
    product = (
        db.query(Product)
        .filter(Product.id == product_id, Product.shop_id == ctx.shop.id)
        .first()
    )
    if not product:
        raise HTTPException(status_code=404, detail="Không tìm thấy sản phẩm.")

    db.delete(product)
    db.commit()
    return {"message": "Đã xóa sản phẩm thành công."}