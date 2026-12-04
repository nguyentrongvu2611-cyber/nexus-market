const TRANSLATION_CACHE_KEY = 'nexus_vi_en_cache_v1';

const DICTIONARY_VI_TO_EN = {
  // Header & Footer
  'Kênh Người Bán': 'Seller Centre',
  'Đăng ký Mở Shop': 'Open a Shop',
  'Trang chủ': 'Home',
  'Kết nối': 'Follow us',
  'Thông báo': 'Notifications',
  'Thông báo mới nhận': 'Recent Notifications',
  'Chưa có thông báo nào.': 'No notifications yet.',
  'Hỗ trợ': 'Help',
  'Tài khoản của tôi': 'My Account',
  'Đơn mua': 'My Purchases',
  'Đăng xuất': 'Logout',
  'Đăng nhập': 'Login',
  'Đăng ký': 'Sign Up',
  'Chính sách bảo mật': 'Privacy Policy',
  'Trung tâm hỗ trợ': 'Help Centre',
  'Đăng ký bán hàng': 'Sell on Nexus',

  // Trang chủ & Sản phẩm
  'SÀN TMĐT ĐA GIAN HÀNG': 'MULTI-VENDOR MARKETPLACE',
  'Mua Sắm Thông Minh': 'Smart Shopping',
  'Thanh Toán An Toàn': 'Safe Payment',
  'Khám phá ngay': 'Explore Now',
  'Shop Xác Thực KYC': 'KYC Verified Shops',
  'Kiểm duyệt pháp lý chặt chẽ': 'Strict legal verification',
  'Bảo vệ Escrow': 'Escrow Protection',
  'Hoàn tiền 100% nếu có tranh chấp': '100% refund on valid disputes',
  'DANH MỤC NGÀNH HÀNG': 'PRODUCT CATEGORIES',
  'Tất cả': 'All',
  'GỢI Ý HÔM NAY': "TODAY'S PICKS",
  'Bán chạy': 'Best Seller',
  'Đã bán': 'Sold',
  'Còn hàng': 'In Stock',
  'Hết hàng': 'Out of Stock',
  'Thêm vào giỏ hàng': 'Add to Cart',
  'Mua ngay': 'Buy Now',
  'Thông số kỹ thuật sản phẩm': 'Product Specifications',
  'Danh mục': 'Category',
  'Thương hiệu': 'Brand',
  'Kho hàng': 'Stock',
  'Gửi từ': 'Ships From',
  'Xem Shop': 'View Shop',
  'Mô tả sản phẩm': 'Product Description',
  'Đánh giá sản phẩm': 'Product Reviews',

  // Tài khoản, Ví, Ngân hàng, Địa chỉ
  'Hồ sơ cá nhân': 'Personal Profile',
  'Hồ sơ của tôi': 'My Profile',
  'Tên đăng nhập': 'Username',
  'Họ và tên': 'Full Name',
  'Số điện thoại': 'Phone Number',
  'Giới tính': 'Gender',
  'Nam': 'Male',
  'Nữ': 'Female',
  'Khác': 'Other',
  'Ngày sinh': 'Date of Birth',
  'Lưu thay đổi': 'Save Changes',
  'Ví & Hoàn tiền': 'Wallet & Refunds',
  'Ngân hàng': 'Bank Accounts',
  'Sổ địa chỉ': 'Address Book',
  'Đổi mật khẩu': 'Change Password',
  'Kho Voucher': 'Voucher Wallet',
  'Xóa tài khoản': 'Delete Account',
  'Nạp tiền vào Ví': 'Top Up Wallet',
  'Rút tiền về Ngân hàng': 'Withdraw to Bank',
  'Làm mới': 'Refresh',

  // Giỏ hàng, Checkout & Đơn mua
  'Giỏ hàng': 'Shopping Cart',
  'Đặt Hàng': 'Place Order',
  'Tóm tắt đơn hàng': 'Order Summary',
  'Tạm tính tiền hàng': 'Items Subtotal',
  'Giảm phí vận chuyển': 'Shipping Discount',
  'Tổng thanh toán': 'Total Payment',
  'Địa chỉ nhận hàng': 'Shipping Address',
  'Thêm địa chỉ mới': 'Add New Address',
  'Mặc định': 'Default',
  'Chờ xác nhận': 'To Confirm',
  'Đang chuẩn bị': 'Preparing',
  'Đang giao': 'Shipping',
  'Đã giao': 'Delivered',
  'Hoàn thành': 'Completed',
  'Đã hủy / Hoàn trả': 'Cancelled / Refunded',
  'Đã Nhận Được Hàng': 'Order Received',
  'Mua Lại': 'Buy Again',
  'Xem Chi Tiết': 'View Details',
  'Hủy Đơn Hàng': 'Cancel Order',
  'Yêu Cầu Trả Hàng / Hoàn Tiền': 'Request Return / Refund',
};

// Nạp cache dịch tự động từ localStorage
let persistedCache = {};
try {
  persistedCache = JSON.parse(localStorage.getItem(TRANSLATION_CACHE_KEY) || '{}');
} catch {
  persistedCache = {};
}

const pendingTexts = new Set();
let flushTimer = null;
let currentLang = 'Tiếng Việt';

const ORIGINAL_TEXT_MAP = new WeakMap();
const ORIGINAL_PLACEHOLDER_MAP = new WeakMap();

// Kiểm tra chuỗi có chứa dấu tiếng Việt không
const VIETNAMESE_REGEX =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/;

function saveCache() {
  try {
    localStorage.setItem(TRANSLATION_CACHE_KEY, JSON.stringify(persistedCache));
  } catch {
    // ignore quota error
  }
}

async function translateBatchViaApi(texts) {
  await Promise.all(
    texts.map(async (raw) => {
      try {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=vi&tl=en&dt=t&q=${encodeURIComponent(
          raw
        )}`;
        const res = await fetch(url);
        if (!res.ok) return;
        const data = await res.json();
        const translated = Array.isArray(data?.[0])
          ? data[0].map((seg) => seg?.[0] || '').join('')
          : '';
        if (translated) {
          persistedCache[raw] = translated;
        }
      } catch {
        // Bỏ qua nếu lỗi mạng
      } finally {
        pendingTexts.delete(raw);
      }
    })
  );
  saveCache();
  if (currentLang === 'English') {
    applyPageLanguage('English');
    // Nếu vẫn còn chuỗi đang chờ trong hàng đợi -> dịch tiếp đợt kế tiếp ngay
    if (pendingTexts.size > 0) {
      const nextBatch = Array.from(pendingTexts).slice(0, 30);
      translateBatchViaApi(nextBatch);
    }
  }
}

function queueTranslate(trimmedText) {
  if (pendingTexts.has(trimmedText)) return;
  pendingTexts.add(trimmedText);

  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    const batch = Array.from(pendingTexts).slice(0, 30);
    if (batch.length > 0) {
      translateBatchViaApi(batch);
    }
  }, 80);
}

function lookupEnglish(str) {
  if (!str) return str;
  const trimmed = str.trim();
  if (!trimmed) return str;

  // Bỏ qua mã đơn hàng, SKU, số tiền
  if (/^(ORD-|NX-|#|[0-9.,\sđ₫%+-]+$)/.test(trimmed)) {
    return str;
  }

  if (DICTIONARY_VI_TO_EN[trimmed]) {
    return str.replace(trimmed, DICTIONARY_VI_TO_EN[trimmed]);
  }
  if (persistedCache[trimmed]) {
    return str.replace(trimmed, persistedCache[trimmed]);
  }

  if (VIETNAMESE_REGEX.test(trimmed)) {
    queueTranslate(trimmed);
  }
  return str;
}

export function applyPageLanguage(targetLang) {
  currentLang = targetLang;
  const container = document.body;
  if (!container) return;

  // 1. Dịch toàn bộ Text Nodes trên toàn trang (bao gồm cả Modal/Portal)
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
  let node;
  while ((node = walker.nextNode())) {
    const parentTag = node.parentElement?.tagName;
    if (
      parentTag === 'SCRIPT' ||
      parentTag === 'STYLE' ||
      parentTag === 'TEXTAREA' ||
      parentTag === 'CODE'
    ) {
      continue;
    }

    if (!ORIGINAL_TEXT_MAP.has(node)) {
      ORIGINAL_TEXT_MAP.set(node, node.nodeValue);
    }

    const baseText = ORIGINAL_TEXT_MAP.get(node) || node.nodeValue;
    const nextText =
      targetLang === 'English' ? lookupEnglish(baseText) : baseText;

    if (node.nodeValue !== nextText) {
      node.nodeValue = nextText;
    }
  }

  // 2. Dịch toàn bộ Placeholder của Input & Textarea
  container
    .querySelectorAll('input[placeholder], textarea[placeholder]')
    .forEach((el) => {
      if (!ORIGINAL_PLACEHOLDER_MAP.has(el)) {
        ORIGINAL_PLACEHOLDER_MAP.set(el, el.getAttribute('placeholder'));
      }
      const basePh = ORIGINAL_PLACEHOLDER_MAP.get(el);
      const nextPh =
        targetLang === 'English' ? lookupEnglish(basePh) : basePh;
      if (el.getAttribute('placeholder') !== nextPh) {
        el.setAttribute('placeholder', nextPh);
      }
    });
}