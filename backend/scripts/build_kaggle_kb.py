from __future__ import annotations

import csv
import glob
import json
import os
import re
import unicodedata
from collections import Counter, defaultdict

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPTS_DIR = os.path.join(BASE_DIR, "scripts")
OUT_JSON = os.path.join(BASE_DIR, "app", "services", "nexus_kaggle_kb.json")

# Ánh xạ 27 intent chuẩn của Bitext sang câu trả lời song ngữ (Tiếng Việt + Tiếng Anh)
BITEXT_INTENT_MAP: dict[str, dict] = {
    "track_order": {"nexus_action": "LOOKUP_ORDER", "answer_vi": None, "answer_en": None},
    "check_invoice": {"nexus_action": "LOOKUP_ORDER", "answer_vi": None, "answer_en": None},
    "get_invoice": {"nexus_action": "LOOKUP_ORDER", "answer_vi": None, "answer_en": None},
    "place_order": {"nexus_action": "SEARCH_PRODUCT", "answer_vi": None, "answer_en": None},
    "cancel_order": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Quy định Hủy đơn hàng tại Nexus Market:\n"
            "• Bạn có thể tự Hủy đơn hàng miễn phí trong mục Đơn mua của tôi khi đơn đang ở trạng thái Chờ xác nhận (PENDING / PAID).\n"
            "• Nếu Shop đã bàn giao cho đơn vị vận chuyển, bạn vui lòng nhắn tin trực tiếp cho Shop ở danh sách bên trái để được hỗ trợ nhé."
        ),
        "answer_en": (
            "Order Cancellation Policy on Nexus Market:\n"
            "• You can cancel your order for free in 'My Orders' while its status is still PENDING or PAID.\n"
            "• Once the Shop has handed the package over to the courier, please message the Shop directly in the left sidebar for assistance."
        ),
    },
    "change_order": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Để thay đổi thông tin đơn hàng (số lượng, phân loại, ghi chú), bạn có thể hủy đơn khi còn ở trạng thái Chờ xác nhận và đặt lại, hoặc nhắn trực tiếp cho Shop trong khung chat này để được hỗ trợ điều chỉnh."
        ),
        "answer_en": (
            "To modify your order details (quantity, variant, or notes), you can cancel the order while it is still Pending and place a new one, or message the Shop directly in this chat for adjustments."
        ),
    },
    "change_shipping_address": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Bạn có thể cập nhật địa chỉ nhận hàng tại mục Tài khoản → Sổ địa chỉ. Với đơn đã đặt nhưng chưa giao cho đơn vị vận chuyển, hãy liên hệ ngay với Shop để cập nhật địa chỉ mới."
        ),
        "answer_en": (
            "You can update your shipping address under Account → Address Book. For existing orders that have not been shipped yet, please contact the Shop immediately to update the delivery address."
        ),
    },
    "set_up_shipping_address": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Để thêm địa chỉ nhận hàng mới, bạn vào mục Hồ sơ cá nhân → Địa chỉ giao hàng, điền đầy đủ Tỉnh/Thành, Quận/Huyện, Phường/Xã và số điện thoại nhận hàng."
        ),
        "answer_en": (
            "To add a new delivery address, go to Profile → Shipping Addresses, then enter your full address details and recipient phone number."
        ),
    },
    "delivery_options": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Chính sách Vận chuyển của Nexus Market:\n"
            "• Nội thành: Giao tiêu chuẩn từ 1 – 2 ngày.\n"
            "• Liên tỉnh: Giao từ 2 – 4 ngày làm việc.\n"
            "• Phí ship hiển thị minh bạch theo từng Shop tại trang Checkout; bạn có thể dùng Voucher Freeship để được giảm phí."
        ),
        "answer_en": (
            "Nexus Market Shipping Policy:\n"
            "• Intra-city: Standard delivery within 1 – 2 business days.\n"
            "• Inter-provincial: Delivery within 2 – 4 business days.\n"
            "• Shipping fees are calculated transparently at Checkout, and you can apply a Freeship Voucher to reduce delivery costs."
        ),
    },
    "delivery_period": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Thời gian giao hàng dự kiến tại Nexus Market là 1 – 2 ngày với đơn nội thành và 2 – 4 ngày làm việc với đơn liên tỉnh (không tính Chủ nhật & ngày lễ)."
        ),
        "answer_en": (
            "Estimated delivery time on Nexus Market is 1 – 2 business days for intra-city orders and 2 – 4 business days for inter-provincial orders (excluding Sundays & public holidays)."
        ),
    },
    "get_refund": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Chính sách Hoàn tiền Ký quỹ Escrow:\n"
            "• Bạn được hoàn tiền 100% nếu sản phẩm bị lỗi, hư hỏng, thiếu hàng hoặc giao sai mẫu trong vòng 7 ngày kể từ lúc nhận.\n"
            "• Tiền hoàn sẽ được trả trực tiếp về Ví Nexus Wallet hoặc tài khoản thanh toán ban đầu sau khi xác minh."
        ),
        "answer_en": (
            "Escrow Refund Policy:\n"
            "• You are eligible for a 100% refund within 7 days of delivery if the item is defective, damaged, missing parts, or not as described.\n"
            "• Refunds are credited back to your Nexus Wallet or original payment method upon verification."
        ),
    },
    "track_refund": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Bạn có thể theo dõi tiến trình hoàn tiền ngay trong mục Đơn mua của tôi → Chi tiết đơn hàng. Thông thường tiền hoàn qua hệ thống Escrow được xử lý trong 1 – 3 ngày làm việc."
        ),
        "answer_en": (
            "You can track your refund status in 'My Orders' → Order Details. Escrow refunds are typically processed within 1 – 3 business days."
        ),
    },
    "check_refund_policy": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Nexus Market áp dụng chính sách Đổi trả & Hoàn tiền trong vòng 7 ngày kể từ khi nhận hàng đối với sản phẩm lỗi từ nhà sản xuất, hư hỏng khi vận chuyển hoặc không đúng mô tả."
        ),
        "answer_en": (
            "Nexus Market offers a 7-day Return & Refund policy from the delivery date for manufacturing defects, shipping damage, or items that do not match the description."
        ),
    },
    "payment_issue": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Nếu gặp sự cố khi thanh toán, bạn vui lòng kiểm tra lại số dư Ví Nexus Wallet hoặc hạn mức thẻ/ngân hàng. Giao dịch qua hệ thống Ký quỹ Escrow luôn được bảo vệ an toàn 100%, nếu bị trừ tiền nhưng đơn chưa cập nhật hãy liên hệ bộ phận Hỗ trợ kèm mã đơn hàng."
        ),
        "answer_en": (
            "If you encounter a payment issue, please check your Nexus Wallet balance or bank/card limit. All transactions are 100% protected by our Escrow system—if you were charged without order confirmation, please contact Support with your order number."
        ),
    },
    "check_payment_methods": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Nexus Market hỗ trợ 3 phương thức thanh toán chính thức:\n"
            "1. Thanh toán khi nhận hàng (COD).\n"
            "2. Ví điện tử Nexus Wallet (khóa ký quỹ Escrow tức thì).\n"
            "3. Chuyển khoản ngân hàng / Quét mã QR."
        ),
        "answer_en": (
            "Nexus Market supports 3 official payment methods:\n"
            "1. Cash on Delivery (COD).\n"
            "2. Nexus Wallet (instant Escrow protection).\n"
            "3. Bank Transfer / QR Code Payment."
        ),
    },
    "contact_customer_service": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Bạn có thể nhắn tin trực tiếp với từng Shop bằng nút Chat ngay trên trang sản phẩm (hội thoại hiển thị ở cột bên trái), hoặc gửi yêu cầu hỗ trợ tranh chấp tại mục Hỗ trợ trên thanh menu."
        ),
        "answer_en": (
            "You can chat directly with any Shop by clicking 'Chat Now' on the product page (conversations appear in the left sidebar), or submit a dispute ticket under 'Support' in the top menu."
        ),
    },
    "contact_human_agent": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Để trao đổi trực tiếp với nhân viên của gian hàng, bạn chọn tên Shop ở danh sách bên trái khung chat này hoặc bấm Chat ngay tại trang chi tiết sản phẩm."
        ),
        "answer_en": (
            "To speak directly with a store representative, select the Shop's name in the left sidebar of this chat window or click 'Chat Now' on any product detail page."
        ),
    },
    "complaint": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Rất tiếc vì trải nghiệm chưa trọn vẹn của bạn! Bạn vui lòng mở Chi tiết đơn hàng và bấm Khiếu nại / Trả hàng (kèm hình ảnh/video mở hộp) để hệ thống tạm giữ tiền Escrow và bảo vệ quyền lợi cho bạn."
        ),
        "answer_en": (
            "We apologize for the inconvenience! Please open your Order Details and click 'File Complaint / Return' (with unboxing photos/video) so our Escrow system holds the payment and protects your rights."
        ),
    },
    "review": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Sau khi xác nhận Đã nhận hàng, bạn có thể vào mục Đơn mua của tôi và bấm Đánh giá sản phẩm để chia sẻ trải nghiệm và nhận điểm tích lũy thành viên."
        ),
        "answer_en": (
            "Once you confirm 'Order Received', you can go to 'My Orders' and click 'Rate Product' to leave a review and earn loyalty points."
        ),
    },
    "create_account": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Bạn có thể đăng ký tài khoản Nexus Market miễn phí bằng Email ngay tại nút Đăng ký trên góc phải màn hình để bắt đầu mua sắm hoặc mở gian hàng."
        ),
        "answer_en": (
            "You can register a free Nexus Market account using your email by clicking 'Sign Up' in the top-right corner to start shopping or open a store."
        ),
    },
    "delete_account": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Để yêu cầu khóa hoặc xóa tài khoản vĩnh viễn (sau khi đã hoàn tất toàn bộ đơn hàng và số dư ví), bạn vui lòng vào mục Tài khoản → Cài đặt bảo mật."
        ),
        "answer_en": (
            "To request permanent account closure or deletion (after completing all active orders and withdrawing wallet balances), please go to Account → Security Settings."
        ),
    },
    "edit_account": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Bạn có thể cập nhật họ tên, số điện thoại và ảnh đại diện bất cứ lúc nào tại mục Tài khoản của tôi → Hồ sơ cá nhân."
        ),
        "answer_en": (
            "You can update your full name, phone number, and profile avatar anytime under My Account → Personal Profile."
        ),
    },
    "switch_account": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Để chuyển sang tài khoản khác hoặc chuyển giữa vai trò Người mua và Kênh Người Bán, bạn bấm vào biểu tượng tài khoản ở góc trên bên phải màn hình."
        ),
        "answer_en": (
            "To switch accounts or toggle between Buyer mode and Seller Center, click the account icon in the top-right corner of the screen."
        ),
    },
    "recover_password": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Nếu quên mật khẩu, bạn bấm Quên mật khẩu tại màn hình Đăng nhập và nhập Email đã đăng ký để nhận liên kết đặt lại mật khẩu mới."
        ),
        "answer_en": (
            "If you forgot your password, click 'Forgot Password' on the Login screen and enter your registered email to receive a password reset link."
        ),
    },
    "registration_problems": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Nếu gặp lỗi khi đăng ký tài khoản, bạn hãy kiểm tra lại định dạng Email (chưa từng được sử dụng trên hệ thống) và mật khẩu tối thiểu 6 ký tự nhé."
        ),
        "answer_en": (
            "If you experience issues signing up, please verify that your email format is valid, has not been registered before, and your password has at least 6 characters."
        ),
    },
    "newsletter_subscription": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Bạn có thể bật/tắt thông báo khuyến mãi và mã giảm giá mới nhất trong phần Cài đặt thông báo của tài khoản."
        ),
        "answer_en": (
            "You can enable or unsubscribe from promotional alerts and voucher notifications in your Account → Notification Settings."
        ),
    },
    "check_cancellation_fee": {
        "nexus_action": "FAQ",
        "answer_vi": (
            "Tại Nexus Market, việc hủy đơn hàng khi đơn đang ở trạng thái Chờ xác nhận là hoàn toàn miễn phí (0đ)."
        ),
        "answer_en": (
            "On Nexus Market, canceling an order while it is still in 'Pending Confirmation' status is completely free (0 VND)."
        ),
    },
}

VI_PATTERNS_BY_INTENT: dict[str, list[str]] = {
    "track_order": [
        "trang thai don hang", "kiem tra trang thai don", "don hang dang o dau",
        "khi nao nhan duoc hang", "bao gio giao toi", "theo doi don hang",
        "xem tinh trang don hang", "don hang cua toi toi dau roi",
        "thoi gian du kien giao hang", "don hang da giao chua", "tra cuu don hang",
        "kiem tra van don", "don hang dang van chuyen", "xem tien do giao hang",
        "khi nao hang ve", "don mua cua toi", "tinh hinh don hang",
        "check don hang", "xem don hang gan nhat", "don hang giao den dau roi",
        "bao lau nua giao hang", "hang dang o kho nao", "tim vi tri don hang",
        "don hang chua thay giao", "xem lich trinh giao hang"
    ],
    "check_invoice": [
        "xem hoa don", "kiem tra hoa don", "tim hoa don", "hoa don don hang",
        "hoa don thanh toan", "xem bien lai", "kiem tra bien lai thanh toan",
        "hoa don mua hang", "xem chi tiet hoa don", "tra cuu hoa don",
        "hoa don dien tu", "toi bi mat hoa don", "xem lai hoa don cu",
        "hoa don thang nay", "kiem tra phieu thu", "hoa don giao dich",
        "xem thong tin hoa don", "tim lai hoa don don hang", "check hoa don",
        "hoa don da thanh toan"
    ],
    "get_invoice": [
        "tai hoa don", "xuat hoa don", "gui hoa don cho toi", "lay hoa don",
        "tai hoa don dien tu", "gui hoa don qua email", "download hoa don",
        "xuat hoa don do", "xuat hoa don vat", "xin file hoa don",
        "lay bien lai thanh toan", "tai phieu thanh toan", "gui lai hoa don",
        "cach tai hoa don", "muon lay hoa don mua hang", "xuat file hoa don",
        "nhan hoa don qua mail", "tai hoa don pdf", "lay hoa don don hang"
    ],
    "place_order": [
        "dat hang", "mua hang", "cach dat hang", "huong dan dat hang",
        "muon mua san pham", "len don hang", "chot don", "mua do tren san",
        "dat mua san pham", "lam sao de mua hang", "toi muon dat mon",
        "mua hang nhu the nao", "dat don hang moi", "mua sam tren nexus",
        "chon mua san pham", "dat hang giup toi", "them vao gio hang",
        "tien hanh dat hang", "cach mua do"
    ],
    "cancel_order": [
        "huy don hang", "muon huy don", "cach huy don hang", "huy don mua",
        "khong muon mua nua", "huy don dat nham", "lam sao de huy don",
        "huy don hang da dat", "toi muon huy don nay", "bo don hang",
        "huy don cho xac nhan", "huy giao dich", "ngung dat don hang",
        "huy don giup toi", "khong lay hang nua", "toi doi y muon huy don",
        "xoa don hang vua dat", "huy don hang online", "muon huy don vua dat",
        "cho toi huy don"
    ],
    "change_order": [
        "sua don hang", "thay doi don hang", "chinh sua don hang",
        "doi so luong san pham", "them san pham vao don", "xoa bot san pham trong don",
        "doi mau san pham trong don", "doi size trong don hang",
        "cap nhat don hang", "dat nham phan loai", "sua thong tin don hang",
        "thay doi mon trong don", "doi san pham khac", "bo bot mon trong don",
        "sua ghi chu don hang", "chinh lai don vua dat", "thay doi chi tiet don",
        "cap nhat lai don hang"
    ],
    "change_shipping_address": [
        "doi dia chi giao hang", "sua dia chi nhan hang", "cap nhat dia chi",
        "nhap nham dia chi", "thay doi dia chi nhan hang", "doi dia chi don hang",
        "chinh sua so dia chi", "toi chuyen nha muon doi dia chi",
        "dia chi giao hang bi sai", "sua lai dia chi giao", "doi noi nhan hang",
        "cap nhat lai dia chi moi", "thay doi thong tin giao hang",
        "nham dia chi nhan hang", "doi dia chi tren don"
    ],
    "set_up_shipping_address": [
        "them dia chi giao hang", "tao dia chi moi", "nhap dia chi nhan hang",
        "cai dat dia chi giao hang", "them dia chi phu", "luu dia chi moi",
        "dang ky dia chi nhan hang", "dien dia chi giao hang",
        "them dia chi nha moi", "tao so dia chi", "them dia chi cong ty",
        "khong nhap duoc dia chi", "loi nhap dia chi giao hang",
        "cach them dia chi nhan hang", "thiet lap dia chi giao hang"
    ],
    "delivery_options": [
        "phuong thuc giao hang", "hinh thuc van chuyen", "co giao toan quoc khong",
        "co ship tinh khong", "cac lua chon giao hang", "giao hang nhanh",
        "giao hang tieu chuan", "don vi van chuyen nao", "co giao hang tan noi khong",
        "ship ve tinh khong", "cac goi van chuyen", "chinh sach van chuyen",
        "phi giao hang tinh sao", "co ho tro freeship khong", "hinh thuc ship hang",
        "co giao ngoai thanh khong", "cach thuc giao nhan"
    ],
    "delivery_period": [
        "giao hang mat bao lau", "thoi gian giao hang", "bao lau thi nhan duoc hang",
        "may ngay thi giao toi", "thoi gian van chuyen", "giao hang trong bao lau",
        "noi thanh giao may ngay", "lien tinh giao may ngay", "bao gio hang toi noi",
        "thoi gian du kien nhan hang", "giao hang co nhanh khong",
        "mat may ngay de ship", "khoang bao lau co hang", "thoi gian giao nhan"
    ],
    "get_refund": [
        "hoan tien", "yeu cau hoan tien", "lay lai tien", "hoan lai tien",
        "hang loi muon hoan tien", "cach nhan tien hoan", "toi muon duoc hoan tien",
        "tra hang hoan tien", "hoan tien qua vi", "hoan tien ve tai khoan",
        "doi hoan tien", "chinh sach hoan tien", "lam sao de hoan tien",
        "xin hoan lai tien", "hang hong muon hoan tien", "giao sai hang hoan tien",
        "hoan tien 100", "hoan tien ky quy"
    ],
    "track_refund": [
        "kiem tra hoan tien", "tien hoan da ve chua", "bao lau thi nhan duoc tien hoan",
        "trang thai hoan tien", "theo doi tien hoan", "tien hoan dang xu ly",
        "khi nao tien ve vi", "chua thay tien hoan", "tien hoan ve dau",
        "xem tien do hoan tien", "hoan tien mat may ngay", "check trang thai hoan tien",
        "dang cho hoan tien", "tien hoan da chuyen chua", "tinh trang hoan tien"
    ],
    "check_refund_policy": [
        "chinh sach doi tra", "dieu kien hoan tien", "truong hop nao duoc hoan tien",
        "quy dinh doi tra hang", "doi tra trong bao nhieu ngay",
        "bao hanh doi tra", "khi nao duoc tra hang", "chinh sach hoan tra",
        "san pham nao duoc doi tra", "co duoc tra hang khong",
        "quy dinh hoan tien cua san", "thoi han doi tra san pham",
        "dieu khoan hoan tien", "xem chinh sach doi tra"
    ],
    "payment_issue": [
        "loi thanh toan", "khong thanh toan duoc", "thanh toan that bai",
        "bi tru tien nhung don chua xac nhan", "su co thanh toan",
        "the bi tu choi", "loi chuyen khoan", "khong quet duoc ma qr",
        "vi nexus bi loi", "thanh toan bi treo", "loi giao dich",
        "chuyen tien roi ma chua len don", "bao loi thanh toan",
        "gap van de khi thanh toan", "khong tra tien duoc"
    ],
    "check_payment_methods": [
        "cac phuong thuc thanh toan", "thanh toan bang gi", "co thanh toan cod khong",
        "nhan hang tra tien duoc khong", "co ho tro chuyen khoan khong",
        "thanh toan qua vi nao", "co quet ma qr khong", "hinh thuc thanh toan",
        "san chap nhan thanh toan gi", "tra tien mat duoc khong",
        "thanh toan online bang gi", "co dung vi dien tu duoc khong",
        "cac kenh thanh toan"
    ],
    "contact_customer_service": [
        "lien he cham soc khach hang", "so hotline ho tro", "tong dai ho tro",
        "email ho tro", "gio lam viec cua cskh", "lien he bo phan ho tro",
        "kenh ho tro khach hang", "gui yeu cau ho tro", "cskh lam viec may gio",
        "so dien thoai tong dai", "lien he san nexus", "ho tro truc tuyen",
        "trung tam tro giup"
    ],
    "contact_human_agent": [
        "gap nhan vien tu van", "noi chuyen voi nguoi that", "chat voi nhan vien",
        "chuyen may cho nhan vien", "khong muon chat voi bot",
        "ket noi voi nhan vien ho tro", "chat voi shop", "nhan tin cho nguoi ban",
        "gap tu van vien", "can nguoi that ho tro", "lien he truc tiep voi shop",
        "noi chuyen voi chu shop", "ho tro truc tiep"
    ],
    "complaint": [
        "khieu nai", "gui khieu nai", "to cao shop", "phan anh dich vu",
        "shop giao hang kem chat luong", "khieu nai don hang",
        "toi khong hai long", "bao cao gian hang", "hang gia hang nhai",
        "shop lua dao", "tao khieu nai tranh chap", "mo tranh chap don hang",
        "phan nan ve don hang", "kien nghi chat luong"
    ],
    "review": [
        "danh gia san pham", "viet danh gia", "gui nhan xet", "review san pham",
        "danh gia shop", "cho sao san pham", "cach danh gia don hang",
        "gui phan hoi chat luong", "nhan xet sau khi mua", "viet binh luan san pham",
        "danh gia de nhan diem", "gop y dich vu"
    ],
    "create_account": [
        "dang ky tai khoan", "tao tai khoan moi", "lap tai khoan",
        "cach dang ky thanh vien", "mo tai khoan nexus", "toi chua co tai khoan",
        "dang ky mua hang", "tao nick moi", "dang ky bang email",
        "huong dan tao tai khoan", "lam sao de dang ky"
    ],
    "delete_account": [
        "xoa tai khoan", "khoa tai khoan", "huy tai khoan", "dong tai khoan",
        "xoa vinh vien tai khoan", "khong dung tai khoan nua",
        "cach xoa tai khoan nexus", "ngung su dung tai khoan",
        "yeu cau xoa du lieu tai khoan", "vo hieu hoa tai khoan"
    ],
    "edit_account": [
        "sua thong tin tai khoan", "cap nhat ho so", "doi ten tai khoan",
        "doi so dien thoai", "thay doi anh dai dien", "chinh sua thong tin ca nhan",
        "cap nhat email", "sua ho so ca nhan", "doi thong tin nguoi dung",
        "thay doi thong tin tai khoan"
    ],
    "switch_account": [
        "chuyen tai khoan", "doi tai khoan khac", "chuyen sang kenh nguoi ban",
        "chuyen vai tro nguoi mua", "dang nhap tai khoan khac",
        "chuyen doi ho so", "chuyen sang giao dien shop", "doi sang tai khoan ban hang"
    ],
    "recover_password": [
        "quen mat khau", "khoi phuc mat khau", "lay lai mat khau",
        "dat lai mat khau", "reset mat khau", "bi mat mat khau",
        "khong nho mat khau dang nhap", "quen pass", "cap lai mat khau moi",
        "doi mat khau bi quen"
    ],
    "registration_problems": [
        "loi dang ky tai khoan", "khong dang ky duoc", "dang ky bi bao loi",
        "email da duoc su dung", "khong tao duoc tai khoan",
        "su co khi dang ky", "loi tao tai khoan moi", "khong nhan duoc ma dang ky"
    ],
    "newsletter_subscription": [
        "dang ky nhan tin khuyen mai", "huy nhan thong bao", "tat thong bao email",
        "nhan tin uu dai", "bat thong bao ma giam gia", "huy dang ky ban tin",
        "quan ly thong bao", "khong muon nhan mail quang cao"
    ],
    "check_cancellation_fee": [
        "huy don co mat phi khong", "phi huy don hang", "huy don co ton tien khong",
        "co bi phat khi huy don khong", "phi cham dut don hang",
        "huy don mien phi khong", "huy don truoc khi giao co mat tien khong"
    ],
}


def normalize_text(text: str) -> str:
    text = text.lower().strip().replace("đ", "d")
    text = unicodedata.normalize("NFD", text)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = re.sub(r"\{\{[^}]+\}\}", "", text)
    text = re.sub(r"[^a-z0-9\s]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def build() -> None:
    csv_files = glob.glob(os.path.join(SCRIPTS_DIR, "*Bitext*.csv"))
    intent_phrases_en: dict[str, Counter] = defaultdict(Counter)
    total_rows = 0

    if csv_files:
        csv_path = csv_files[0]
        print(f"Đang đọc dữ liệu tiếng Anh từ: {csv_path}")
        with open(csv_path, mode="r", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            for row in reader:
                total_rows += 1
                intent = (row.get("intent") or "").strip()
                instruction = (row.get("instruction") or "").strip()
                if not intent or not instruction or intent not in BITEXT_INTENT_MAP:
                    continue
                norm = normalize_text(instruction)
                if len(norm) >= 4:
                    intent_phrases_en[intent][norm] += 1

    compiled_intents = []
    for intent, cfg in BITEXT_INTENT_MAP.items():
        patterns_en = [phrase for phrase, _ in intent_phrases_en[intent].most_common(180)]
        patterns_vi = list(dict.fromkeys(
            normalize_text(p) for p in VI_PATTERNS_BY_INTENT.get(intent, []) if normalize_text(p)
        ))
        compiled_intents.append({
            "intent": intent,
            "nexus_action": cfg["nexus_action"],
            "answer_vi": cfg["answer_vi"],
            "answer_en": cfg["answer_en"],
            "patterns_vi": patterns_vi,
            "patterns_en": patterns_en,
        })

    output_data = {
        "source_rows": total_rows,
        "languages": ["vi", "en"],
        "total_intents": len(compiled_intents),
        "total_patterns_vi": sum(len(x["patterns_vi"]) for x in compiled_intents),
        "total_patterns_en": sum(len(x["patterns_en"]) for x in compiled_intents),
        "intents": compiled_intents,
    }

    with open(OUT_JSON, mode="w", encoding="utf-8") as out:
        json.dump(output_data, out, ensure_ascii=False, indent=2)

    print(
        f"Hoàn tất! Đã gộp song ngữ ({output_data['total_patterns_vi']} mẫu VI + "
        f"{output_data['total_patterns_en']} mẫu EN) vào {OUT_JSON}"
    )


if __name__ == "__main__":
    build()