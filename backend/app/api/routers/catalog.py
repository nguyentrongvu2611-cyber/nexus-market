from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_db
from app.models.catalog import Category, Product
from sqlalchemy import func
from app.models.marketplace import Shop
from app.core.exceptions import APIError
from app.schemas.common import SuccessEnvelope
router = APIRouter(tags=["Catalog"])


def _serialize_product(p: Product) -> dict:
    variants = p.variants or []
    prices = [
        (v.sale_price if v.sale_price and v.sale_price > 0 else v.price_amount)
        for v in variants
    ]
    min_price = min(prices) if prices else 0
    total_stock = sum(v.stock_quantity for v in variants)
    total_avail = sum(max(0, v.stock_quantity - v.reserved_quantity) for v in variants)
    first_sku = variants[0].sku if variants else p.nexus_code
    

    return {
        "id": str(p.id),
        "nexus_code": p.nexus_code,
        "sku": first_sku,
        "name": p.name,
        "brand_name": p.brand_name,
        "short_description": p.short_description,
        "description": p.description,
        "price_amount": min_price,
        "stock_quantity": total_stock,
        "available_quantity": total_avail,
        "image_urls": p.image_urls or [],
        "status": p.status,
        "category_name": p.category.name if p.category else None,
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
                "option_values": v.option_values,
                "price_amount": v.price_amount,
                "sale_price": v.sale_price,
                "stock_quantity": v.stock_quantity,
                "available_quantity": max(0, v.stock_quantity - v.reserved_quantity),
                "image_url": v.image_url,
            }
            for v in variants
        ],
        "shop": {
            "id": str(p.shop_id),
            "name": p.shop.name if p.shop else "Nexus Store",
        },
    }


DEFAULT_CATEGORIES = [
    ("Thời trang Nam", "thoi-trang-nam"),
    ("Thời trang Nữ", "thoi-trang-nu"),
    ("Thời trang Unisex (Nam & Nữ)", "thoi-trang-unisex"),
    ("Giày dép", "giay-dep"),
    ("Điện thoại & Máy tính bảng", "dien-thoai-may-tinh-bang"),
    ("Laptop & Máy tính", "laptop-may-tinh"),
    ("Phụ kiện Điện thoại", "phu-kien-dien-thoai"),
    ("Mỹ phẩm & Làm đẹp", "my-pham-lam-dep"),
    ("Gia dụng & Đời sống", "gia-dung-doi-song"),
    ("Thực phẩm & Đồ uống", "thuc-pham-do-uong"),
    ("Mẹ & Bé", "me-va-be"),
]


@router.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    categories = db.scalars(select(Category).order_by(Category.id.asc())).all()
    existing_names = {c.name for c in categories}

    added = False
    for name, slug in DEFAULT_CATEGORIES:
        if name not in existing_names:
            db.add(Category(name=name, slug=slug))
            added = True

    if added:
        db.commit()
        categories = db.scalars(select(Category).order_by(Category.id.asc())).all()

    order_map = {name: idx for idx, (name, _) in enumerate(DEFAULT_CATEGORIES)}
    categories = sorted(categories, key=lambda c: (order_map.get(c.name, 999), c.id))

    return {
        "success": True,
        "data": [
            {"id": str(c.id), "name": c.name, "slug": c.slug or ""}
            for c in categories
        ],
    }


@router.get("/products")
def list_products(
    q: Optional[str] = Query(None),
    category_id: Optional[int] = Query(None),
    limit: int = Query(24, ge=1, le=100),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Product)
        .options(selectinload(Product.variants), selectinload(Product.shop))
        .where(Product.status == "ACTIVE")
    )
    if category_id:
        stmt = stmt.where(Product.category_id == category_id)
    if q and q.strip():
        stmt = stmt.where(Product.name.ilike(f"%{q.strip()}%"))

    products = db.scalars(stmt.order_by(Product.id.desc()).limit(limit)).all()
    return {"success": True, "data": [_serialize_product(p) for p in products]}


@router.get("/products/{product_id}")
def get_product_detail(product_id: int, db: Session = Depends(get_db)):
    product = db.scalar(
        select(Product)
        .options(
            selectinload(Product.variants),
            selectinload(Product.attributes),
            selectinload(Product.shop),
            
        )
        .where(Product.id == product_id, Product.status == "ACTIVE")
    )
    if not product:
        raise HTTPException(status_code=404, detail="Sản phẩm không tồn tại.")
    return {"success": True, "data": _serialize_product(product)}

@router.get("/products")
def list_products(
    q: Optional[str] = Query(None),
    category_id: Optional[int] = Query(None),
    limit: int = Query(24, ge=1, le=100),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Product)
        .options(
            selectinload(Product.variants),
            selectinload(Product.attributes),
            selectinload(Product.shop),
            selectinload(Product.category),
        )
        .where(Product.status == "ACTIVE")
    )
    if category_id:
        stmt = stmt.where(Product.category_id == category_id)
    if q and q.strip():
        stmt = stmt.where(Product.name.ilike(f"%{q.strip()}%"))

    products = db.scalars(stmt.order_by(Product.id.desc()).limit(limit)).all()
    return {"success": True, "data": [_serialize_product(p) for p in products]}


@router.get("/products/{product_id}")
def get_product_detail(product_id: int, db: Session = Depends(get_db)):
    product = db.scalar(
        select(Product)
        .options(
            selectinload(Product.variants),
            selectinload(Product.attributes),
            selectinload(Product.shop),
            selectinload(Product.category),
        )
        .where(Product.id == product_id, Product.status == "ACTIVE")
    )
    if not product:
        raise HTTPException(status_code=404, detail="Sản phẩm không tồn tại.")
    return {"success": True, "data": _serialize_product(product)}

@router.get("/shops/{shop_id}")
def get_public_shop_detail(
    shop_id: int,
    db: Session = Depends(get_db),
):
    shop = db.get(Shop, shop_id)
    if shop is None or shop.status != "APPROVED":
        raise APIError("SHOP_NOT_FOUND", "Gian hàng không tồn tại hoặc tạm ngưng.", status_code=404)

    products = db.scalars(
        select(Product)
        .options(selectinload(Product.variants))
        .where(Product.shop_id == shop_id, Product.status == "ACTIVE")
        .order_by(Product.sold_count.desc(), Product.id.desc())
    ).all()

    total_sold = sum((p.sold_count or 0) for p in products)

    items = []
    for p in products:
        active_vars = [v for v in p.variants if v.status == "ACTIVE"] or list(p.variants)
        prices = [
            v.sale_price if (v.sale_price is not None and v.sale_price > 0) else v.price_amount
            for v in active_vars
        ]
        min_price = min(prices) if prices else 0
        thumb = (
            p.image_urls[0]
            if isinstance(p.image_urls, list) and p.image_urls
            else (active_vars[0].image_url if active_vars else None)
        )
        items.append(
            {
                "id": p.id,
                "name": p.name,
                "price_amount": min_price,
                "sold_count": p.sold_count or 0,
                "rating_avg": float(p.rating_avg or 5.0),
                "image_url": thumb,
            }
        )

    return SuccessEnvelope(
        data={
            "id": shop.id,
            "name": shop.name,
            "description": getattr(shop, "description", None),
            "logo_url": getattr(shop, "logo_url", None),
            "city": getattr(shop, "city", None) or "TP. Hồ Chí Minh",
            "created_at": shop.created_at.isoformat() if shop.created_at else None,
            "product_count": len(items),
            "total_sold": total_sold,
            "products": items,
        }
    )