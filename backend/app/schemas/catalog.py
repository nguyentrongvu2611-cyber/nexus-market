from __future__ import annotations

from typing import List, Optional
from pydantic import BaseModel, ConfigDict


class CategoryBase(BaseModel):
    name: str
    slug: str
    description: Optional[str] = None


class CategoryResponse(CategoryBase):
    id: str
    model_config = ConfigDict(from_attributes=True)


class ShopBriefResponse(BaseModel):
    id: str
    name: str
    model_config = ConfigDict(from_attributes=True)


class ProductBase(BaseModel):
    name: str
    description: Optional[str] = None
    price_amount: int
    stock_quantity: int
    available_quantity: Optional[int] = None
    image_urls: Optional[List[str]] = []


class ProductResponse(ProductBase):
    id: str
    category_id: Optional[str] = None
    shop_id: str
    shop: Optional[ShopBriefResponse] = None
    category: Optional[CategoryResponse] = None

    model_config = ConfigDict(from_attributes=True)