from __future__ import annotations

from sqlalchemy import inspect, text
from app.core.database import Base, engine
from app.models.catalog import UserVoucher


def sync_voucher_schema() -> None:
    Base.metadata.create_all(bind=engine, tables=[UserVoucher.__table__], checkfirst=True)

    with engine.begin() as conn:
        insp = inspect(conn)

        # 1. Bảng vouchers
        v_cols = {c["name"] for c in insp.get_columns("vouchers")}
        if "min_tier" not in v_cols:
            conn.execute(
                text("ALTER TABLE vouchers ADD COLUMN min_tier VARCHAR(20) NOT NULL DEFAULT 'MEMBER'")
            )
        if "scope" not in v_cols:
            conn.execute(text("ALTER TABLE vouchers ADD COLUMN scope VARCHAR(20) NOT NULL DEFAULT 'SHOP'"))
        if "applicable_shop_ids" not in v_cols:
            conn.execute(text("ALTER TABLE vouchers ADD COLUMN applicable_shop_ids JSON NULL"))
        if "applicable_category_ids" not in v_cols:
            conn.execute(text("ALTER TABLE vouchers ADD COLUMN applicable_category_ids JSON NULL"))
        conn.execute(text("ALTER TABLE vouchers MODIFY COLUMN shop_id BIGINT NULL"))

        # 2. Bảng parent_orders
        po_cols = {c["name"] for c in insp.get_columns("parent_orders")}
        if "platform_voucher_id" not in po_cols:
            conn.execute(text("ALTER TABLE parent_orders ADD COLUMN platform_voucher_id BIGINT NULL"))
        if "platform_discount_total_amount" not in po_cols:
            conn.execute(text("ALTER TABLE parent_orders ADD COLUMN platform_discount_total_amount BIGINT NOT NULL DEFAULT 0"))
        if "freeship_voucher_id" not in po_cols:
            conn.execute(text("ALTER TABLE parent_orders ADD COLUMN freeship_voucher_id BIGINT NULL"))
        if "shipping_discount_total_amount" not in po_cols:
            conn.execute(text("ALTER TABLE parent_orders ADD COLUMN shipping_discount_total_amount BIGINT NOT NULL DEFAULT 0"))

        # 3. Bảng sub_orders
        so_cols = {c["name"] for c in insp.get_columns("sub_orders")}
        if "platform_discount_amount" not in so_cols:
            conn.execute(text("ALTER TABLE sub_orders ADD COLUMN platform_discount_amount BIGINT NOT NULL DEFAULT 0"))
        if "shipping_discount_amount" not in so_cols:
            conn.execute(text("ALTER TABLE sub_orders ADD COLUMN shipping_discount_amount BIGINT NOT NULL DEFAULT 0"))

        # 4. Cập nhật ràng buộc account_type cho transaction_ledgers
        try:
            conn.execute(text("ALTER TABLE transaction_ledgers DROP CHECK chk_ledgers_account_type"))
        except Exception:
            pass
        conn.execute(
            text(
                "ALTER TABLE transaction_ledgers ADD CONSTRAINT chk_ledgers_account_type "
                "CHECK (account_type IN ('ESCROW','SHOP_PENDING','SHOP_AVAILABLE',"
                "'PLATFORM_REVENUE','PLATFORM_SUBSIDY','EXTERNAL_CUSTOMER','EXTERNAL_PAYOUT'))"
            )
        )