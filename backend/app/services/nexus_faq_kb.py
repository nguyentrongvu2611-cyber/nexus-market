from __future__ import annotations

from difflib import get_close_matches
import json
import os
import re
import unicodedata

# Thông điệp từ chối mặc định khi yêu cầu nằm ngoài phạm vi được cấp phép của hệ thống
UNAUTHORIZED_FALLBACK_MESSAGE = (
    "Tôi không được cấp phép để làm điều này. Mong bạn thông cảm!"
)

# Bộ từ điển đồng nghĩa / teencode / sửa lỗi gõ phím Telex-VNI hay gặp
SLANG_MAP: dict[str, str] = {
    "ko": "khong",
    "k": "khong",
    "kh": "khong",
    "dc": "duoc",
    "dk": "duoc",
    "dt": "dien thoai",
    "sp": "san pham",
    "dh": "don hang",
    "stk": "so tai khoan",
    "ck": "chuyen khoan",
    "ib": "nhan tin",
    "rep": "tra loi",
    "bn": "bao nhieu",
    "bnhieu": "bao nhieu",
    "ntn": "nhu the nao",
    "tks": "cam on",
    "thank": "cam on",
    "thanks": "cam on",
    "mk": "mat khau",
    "acc": "tai khoan",
    "ship": "van chuyen",
    "shiop": "van chuyen",
    "fs": "freeship",
    "freeshiop": "freeship",
    "haon": "hoan",
    "vocher": "voucher",
    "vourcher": "voucher",
    "escow": "escrow",
}

# 12 nhóm ý định FAQ chuẩn của sàn TMĐT Nexus Market
NEXUS_KNOWLEDGE_BASE: list[dict] = [
    {
        "intent": "GREETING",
        "priority": 1,
        "patterns": [
            "xin chao", "chao ban", "chao shop", "hello", "hi", "hey", "alo",
            "co ai o do khong", "tu van giup minh", "hoi cai nay duoc khong",
            "cho minh hoi", "toi hoi cai nay duoc khong", "ho tro minh voi",
            "can tu van", "bat dau", "start",
            "ban giup toi duoc khong", "ban giup minh duoc khong",
            "giup toi duoc khong", "giup minh duoc khong",
            "giup toi voi", "giup minh voi", "can giup do", "co the giup toi",
        ],
        "answer": (
            "Xin chào bạn! 👋 Mình là Trợ lý Hỗ trợ chính thức của Nexus Market.\n"
            "Mình được cấp phép hỗ trợ bạn về: tìm kiếm & đặt mua sản phẩm, kiểm tra đơn hàng của bạn, "
            "mã giảm giá, thanh toán ký quỹ Escrow, vận chuyển và đổi trả/hoàn tiền. Bạn cần hỗ trợ nội dung nào ạ?"
        ),
    },
    {
        "intent": "THANKS_GOODBYE",
        "priority": 1,
        "patterns": [
            "cam on", "cam on ban", "cam on shop", "ok ban", "ok shop",
            "da hieu", "tot qua", "tam biet", "bye",
        ],
        "answer": (
            "Rất vui được hỗ trợ bạn! Nếu cần tìm thêm sản phẩm hay kiểm tra đơn hàng trên Nexus Market, bạn cứ nhắn cho mình bất cứ lúc nào nhé."
        ),
    },
    {
        "intent": "IDENTITY_CAPABILITY",
        "priority": 2,
        "patterns": [
            "ban la ai", "ai dang tra loi", "bot a", "tro ly ao", "nexus la gi",
            "san nay la gi", "gioi thieu ve nexus", "ban lam duoc gi", "chuc nang cua ban",
        ],
        "answer": (
            "Mình là Trợ lý AI của sàn thương mại điện tử đa gian hàng Nexus Market.\n"
            "Phạm vi được cấp phép của mình bao gồm:\n"
            "• Tìm kiếm, so sánh giá và lên đơn nhanh các sản phẩm đang mở bán.\n"
            "• Tra cứu trạng thái đơn hàng thuộc tài khoản của bạn.\n"
            "• Giải đáp chính sách Ký quỹ Escrow, thanh toán, vận chuyển, voucher và đổi trả."
        ),
    },
    {
        "intent": "ESCROW_SECURITY",
        "priority": 3,
        "patterns": [
            "escrow", "thanh toan an toan", "ky quy", "lua dao", "uy tin khong",
            "co an toan khong", "bao ve nguoi mua", "giu tien", "mat tien",
            "so bi lua", "dam bao khong",
        ],
        "answer": (
            "Tại Nexus Market, mọi giao dịch đều được bảo vệ qua Hệ thống Ký quỹ Escrow 3 bên:\n"
            "• Tiền thanh toán của bạn được hệ thống tạm giữ an toàn, chưa giải ngân ngay cho người bán.\n"
            "• Chỉ khi bạn nhận hàng, kiểm tra đúng mô tả và xác nhận Đã nhận hàng, tiền mới chuyển về ví của Shop.\n"
            "• Nếu phát sinh hàng lỗi hoặc giao sai mẫu, bạn được hoàn tiền 100%."
        ),
    },
    {
        "intent": "PAYMENT_METHODS",
        "priority": 3,
        "patterns": [
            "phuong thuc thanh toan", "cach thanh toan", "tra tien", "chuyen khoan",
            "cod", "nhan hang tra tien", "vi nexus", "vnpay", "momo", "quet ma qr",
            "thanh toan online", "thanh toan qua dau",
        ],
        "answer": (
            "Nexus Market hiện hỗ trợ 3 phương thức thanh toán chính thức:\n"
            "1. Thanh toán khi nhận hàng (COD).\n"
            "2. Ví điện tử Nexus Wallet (xác nhận & khóa ký quỹ Escrow tức thì).\n"
            "3. Chuyển khoản ngân hàng / Quét mã QR.\n"
            "Bạn có thể chọn hình thức mong muốn ngay tại bước Thanh toán (Checkout)."
        ),
    },
    {
        "intent": "SHIPPING_DELIVERY",
        "priority": 3,
        "patterns": [
            "giao hang", "van chuyen", "bao lau nhan duoc", "phi van chuyen",
            "mien phi van chuyen", "freeship", "van chuyen bao nhieu",
            "thoi gian giao", "don vi van chuyen", "giao nhanh",
        ],
        "answer": (
            "Chính sách Vận chuyển của Nexus Market:\n"
            "• Nội thành: Giao tiêu chuẩn từ 1 – 2 ngày.\n"
            "• Liên tỉnh: Giao từ 2 – 4 ngày làm việc.\n"
            "• Phí vận chuyển: Được tính tự động theo khoảng cách của từng Shop tại trang Checkout; bạn có thể áp dụng Voucher Freeship để được giảm phí."
        ),
    },
    {
        "intent": "RETURN_REFUND",
        "priority": 3,
        "patterns": [
            "doi tra", "hoan tien", "hang loi", "giao sai", "khieu nai",
            "bao hanh", "tra hang", "khong giong hinh", "vo hong", "hang gia",
            "thieu hang", "muon tra lai", "don loi",
        ],
        "answer": (
            "Chính sách Đổi trả & Hoàn tiền (7 ngày):\n"
            "• Bạn được quyền yêu cầu Trả hàng / Hoàn tiền trong vòng 7 ngày kể từ thời điểm nhận hàng nếu sản phẩm bị lỗi kỹ thuật, hư hỏng, thiếu phụ kiện hoặc sai mô tả.\n"
            "• Vui lòng quay video mở hộp và bấm Khiếu nại / Hoàn tiền ngay trong trang Chi tiết đơn hàng để bộ phận kiểm duyệt xử lý."
        ),
    },
    {
        "intent": "VOUCHER_GUIDE",
        "priority": 3,
        "patterns": [
            "cach dung ma", "ap ma", "luu ma", "huong dan dung voucher",
        ],
        "answer": (
            "Hướng dẫn sử dụng Mã giảm giá (Voucher):\n"
            "1. Truy cập trang của từng Shop và bấm Lưu mã ngay tại thanh Voucher của gian hàng.\n"
            "2. Tại bước Thanh toán (Checkout), chọn mã giảm giá của Shop hoặc mã toàn sàn để hệ thống tự động khấu trừ vào giá trị đơn hàng."
        ),
    },
    {
        "intent": "CANCEL_EDIT_ORDER",
        "priority": 3,
        "patterns": [
            "huy don", "cach huy don", "dat nham", "doi dia chi", "sua don hang",
            "doi so dien thoai", "khong mua nua", "thay doi dia chi",
        ],
        "answer": (
            "Quy định Hủy & Thay đổi thông tin đơn hàng:\n"
            "• Bạn có thể tự Hủy đơn hàng trong mục Đơn mua của tôi khi đơn còn ở trạng thái Chờ xác nhận (PENDING / PAID).\n"
            "• Khi đơn đã chuyển sang trạng thái Đang giao hàng, hệ thống không cho phép tự hủy; bạn vui lòng nhắn trực tiếp cho Shop ở tab bên cạnh để được hỗ trợ."
        ),
    },
    {
        "intent": "ACCOUNT_SECURITY",
        "priority": 3,
        "patterns": [
            "doi mat khau", "quen mat khau", "bao mat tai khoan", "cap nhat ho so",
            "doi thong tin ca nhan", "xac minh tai khoan", "khoa tai khoan",
        ],
        "answer": (
            "Để cập nhật thông tin cá nhân hoặc đổi mật khẩu, bạn truy cập mục Tài khoản của tôi → Hồ sơ & Bảo mật trên thanh điều hướng.\n"
            "Lưu ý: Tuyệt đối không chia sẻ mật khẩu hoặc mã xác thực OTP cho bất kỳ ai."
        ),
    },
    {
        "intent": "SELLER_REGISTER",
        "priority": 3,
        "patterns": [
            "mo shop", "ban hang", "dang ky ban hang", "kenh nguoi ban", "kyc",
            "mo gian hang", "tro thanh nguoi ban",
        ],
        "answer": (
            "Để mở gian hàng trên Nexus Market, bạn chọn Kênh Người Bán ở góc trên bên trái màn hình, hoàn tất hồ sơ gian hàng và gửi giấy tờ xác thực KYC để được phê duyệt đăng bán sản phẩm."
        ),
    },
    {
        "intent": "CONTACT_SUPPORT",
        "priority": 3,
        "patterns": [
            "nhan vien ho tro", "tong dai", "hotline", "cham soc khach hang",
            "cskh", "gap nhan vien", "lien he admin", "chat voi shop",
        ],
        "answer": (
            "Bạn có thể nhắn tin trực tiếp với từng gian hàng bằng cách mở trang sản phẩm/Shop và bấm Chat ngay (hội thoại sẽ hiển thị ở danh sách bên trái khung chat này).\n"
            "Nếu cần hỗ trợ tranh chấp đơn hàng, bạn có thể gửi yêu cầu tại mục Hỗ trợ trên thanh menu."
        ),
    },
]


def normalize_vi(text: str) -> str:
    """Chuẩn hóa tiếng Việt: hạ chữ thường, bỏ dấu, chuẩn hóa từ viết tắt & lỗi gõ phím."""
    text = text.lower().strip()
    text = text.replace("đ", "d")
    text = unicodedata.normalize("NFD", text)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = re.sub(r"[^a-z0-9\s\-]", " ", text)
    text = text.replace("free ship", "freeship").replace("free shiop", "freeship")
    words = [SLANG_MAP.get(w, w) for w in text.split()]
    return " ".join(words).strip()


def match_faq_intent(user_message: str) -> dict | None:
    """So khớp câu hỏi người dùng với kho tri thức FAQ (kèm so khớp mờ chống gõ nhầm) trong <1ms."""
    norm_msg = normalize_vi(user_message)
    if not norm_msg:
        return None

    words = norm_msg.split()
    ngrams = (
        words
        + [" ".join(words[i : i + 2]) for i in range(len(words) - 1)]
        + [" ".join(words[i : i + 3]) for i in range(len(words) - 2)]
    )

    best_entry = None
    best_score = 0

    for entry in NEXUS_KNOWLEDGE_BASE:
        score = 0
        for pat in entry["patterns"]:
            if pat == norm_msg:
                score += 12
            elif re.search(rf"(^|\s){re.escape(pat)}(\s|$)", norm_msg):
                score += 6 + len(pat.split())
            elif len(pat) >= 5 and pat in norm_msg:
                score += 5
            elif len(pat) >= 6 and get_close_matches(pat, ngrams, n=1, cutoff=0.82):
                score += 6
        if score > best_score:
            best_score = score
            best_entry = entry

    return best_entry if best_score >= 6 else None


# Nạp 4,860 mẫu hội thoại thực tế từ Kaggle Bitext lên RAM lúc khởi động
_KAGGLE_JSON_PATH = os.path.join(os.path.dirname(__file__), "nexus_kaggle_kb.json")
KAGGLE_INTENTS: list[dict] = []

if os.path.exists(_KAGGLE_JSON_PATH):
    try:
        with open(_KAGGLE_JSON_PATH, mode="r", encoding="utf-8") as _kf:
            KAGGLE_INTENTS = json.load(_kf).get("intents", [])
    except Exception:
        KAGGLE_INTENTS = []


_EN_STOP_WORDS = {
    "what", "are", "your", "how", "do", "i", "can", "you", "the", "a", "an",
    "to", "for", "of", "in", "on", "is", "it", "my", "me", "please", "want",
    "need", "help", "with", "about", "get", "see", "check",
}


def match_kaggle_dataset(user_message: str) -> dict | None:
    """Đối chiếu song ngữ VI + EN trên RAM (<2ms) và trả về câu trả lời đúng ngôn ngữ người hỏi."""
    if not KAGGLE_INTENTS:
        return None
    norm_msg = normalize_vi(user_message)
    if len(norm_msg) < 4:
        return None

    all_tokens = set(norm_msg.split())
    core_tokens = all_tokens - _EN_STOP_WORDS
    best_item = None
    best_score = 0.0
    matched_lang = "vi"

    for item in KAGGLE_INTENTS:
        for lang_key, lang_code in (("patterns_vi", "vi"), ("patterns_en", "en")):
            for pat in item.get(lang_key, []):
                if pat == norm_msg or (len(pat) >= 8 and pat in norm_msg):
                    return {
                        "intent": item["intent"],
                        "nexus_action": item["nexus_action"],
                        "lang": lang_code,
                        "answer": item.get(f"answer_{lang_code}") or item.get("answer_vi"),
                    }
                pat_tokens = set(pat.split())
                if not pat_tokens:
                    continue
                overlap_all = len(all_tokens & pat_tokens) / max(len(all_tokens), len(pat_tokens))
                pat_core = pat_tokens - _EN_STOP_WORDS
                overlap_core = (
                    len(core_tokens & pat_core) / max(len(core_tokens), len(pat_core))
                    if (core_tokens and pat_core)
                    else 0.0
                )
                score = max(overlap_all, overlap_core)
                if score > best_score:
                    best_score = score
                    best_item = item
                    matched_lang = lang_code

    if best_item and best_score >= 0.65:
        return {
            "intent": best_item["intent"],
            "nexus_action": best_item["nexus_action"],
            "lang": matched_lang,
            "answer": best_item.get(f"answer_{matched_lang}") or best_item.get("answer_vi"),
        }
    return None