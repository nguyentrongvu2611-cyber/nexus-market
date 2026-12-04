from sqlalchemy import text
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.identity import Role, User, UserRole
from app.models.marketplace import Shop


def seed():
    db = SessionLocal()
    try:
        # 1. Tắt kiểm tra khóa ngoại tạm thời để dọn sạch bảng user & dữ liệu liên quan
        db.execute(text("SET FOREIGN_KEY_CHECKS = 0;"))
        tables_to_clear = [
            "transaction_ledgers",
            "payouts",
            "return_requests",
            "refunds",
            "commissions",
            "shop_balances",
            "voucher_usages",
            "payments",
            "order_items",
            "sub_orders",
            "parent_orders",
            "cart_items",
            "carts",
            "vouchers",
            "product_variants",
            "product_attributes",
            "products",
            "shop_status_histories",
            "shops",
            "user_roles",
            "users",
        ]
        for tbl in tables_to_clear:
            db.execute(text(f"TRUNCATE TABLE `{tbl}`;"))
        db.execute(text("SET FOREIGN_KEY_CHECKS = 1;"))
        db.commit()

        # 2. Đảm bảo đủ 3 Roles chuẩn
        roles = {}
        for r_code, desc in [
            ("ADMIN", "Quản trị viên hệ thống"),
            ("SELLER", "Chủ gian hàng"),
            ("CUSTOMER", "Khách hàng"),
        ]:
            role = db.query(Role).filter(Role.code == r_code).first()
            if not role:
                role = Role(code=r_code, description=desc)
                db.add(role)
                db.flush()
            roles[r_code] = role
        db.commit()

        # 3. Tạo duy nhất 1 tài khoản ADMIN
        admin = User(
            username="admin",
            email="admin@gmail.com",
            password_hash=hash_password("admin123"),
            full_name="Quản Trị Viên Nexus",
            phone="0900000000",
            is_active=True,
        )
        db.add(admin)
        db.flush()
        db.add(UserRole(user_id=admin.id, role_id=roles["ADMIN"].id))

        # 4. Tạo 10 tài khoản mẫu (user01 -> user10, mật khẩu chung: 123456)
        sample_users = [
            ("user01", "user01@gmail.com", "Nguyễn Minh Anh", "0901000001", "TechZone Official", "techzone-official"),
            ("user02", "user02@gmail.com", "Trần Quốc Bảo", "0901000002", "Thời Trang Basic", "thoi-trang-basic"),
            ("user03", "user03@gmail.com", "Lê Thị Thu Hà", "0901000003", "Gia Dụng Xanh", "gia-dung-xanh"),
            ("user04", "user04@gmail.com", "Phạm Hoàng Nam", "0901000004", None, None),
            ("user05", "user05@gmail.com", "Vũ Ngọc Lan", "0901000005", None, None),
            ("user06", "user06@gmail.com", "Đặng Tuấn Kiệt", "0901000006", None, None),
            ("user07", "user07@gmail.com", "Bùi Phương Thảo", "0901000007", None, None),
            ("user08", "user08@gmail.com", "Hoàng Gia Huy", "0901000008", None, None),
            ("user09", "user09@gmail.com", "Ngô Thanh Tâm", "0901000009", None, None),
            ("user10", "user10@gmail.com", "Đỗ Văn Hùng", "0901000010", None, None),
        ]

        default_pw = hash_password("123456")

        for uname, email, fname, phone, shop_name, shop_slug in sample_users:
            u = User(
                username=uname,
                email=email,
                password_hash=default_pw,
                full_name=fname,
                phone=phone,
                is_active=True,
            )
            db.add(u)
            db.flush()

            # Ai cũng có quyền CUSTOMER
            db.add(UserRole(user_id=u.id, role_id=roles["CUSTOMER"].id))

            # Nếu có cấu hình Shop -> cấp luôn quyền SELLER và tạo Shop APPROVED
            if shop_name:
                db.add(UserRole(user_id=u.id, role_id=roles["SELLER"].id))
                db.add(
                    Shop(
                        owner_id=u.id,
                        name=shop_name,
                        slug=shop_slug,
                        contact_email=email,
                        contact_phone=phone,
                        status="APPROVED",
                        approved_by=admin.id,
                    )
                )

        db.commit()
        print("✅ Đã reset dữ liệu thành công!")
        print("👉 Tài khoản Admin : admin / admin123")
        print("👉 10 Tài khoản mẫu: user01 -> user10 / 123456 (user01..03 có sẵn Shop)")

    except Exception as e:
        db.rollback()
        print(f"❌ Lỗi seed dữ liệu: {e}")
    finally:
        db.close()


if __name__ == "__main__":
    seed()