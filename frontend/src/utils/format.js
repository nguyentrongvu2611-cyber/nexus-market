export function formatVND(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export const getThumbUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('/uploads/') && url.endsWith('.webp')) {
    return url.replace(/\.webp$/, '_thumb.webp');
  }
  return url;
};

export const statusLabel = {
  // ParentOrder
  AWAITING_PAYMENT: 'Chờ thanh toán',
  PAID: 'Đã thanh toán',
  PARTIALLY_FULFILLED: 'Đang giao một phần',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
  PAYMENT_EXPIRED: 'Hết hạn thanh toán',

  // SubOrder
  CONFIRMED: 'Đã xác nhận',
  PROCESSING: 'Đang chuẩn bị hàng',
  SHIPPED: 'Đang vận chuyển',
  DELIVERED: 'Đã giao hàng',
  RETURN_REQUESTED: 'Yêu cầu trả hàng',
  RETURNED: 'Đã hoàn hàng',
  REFUNDED: 'Đã hoàn tiền',

  // Payment
  UNPAID: 'Chưa thanh toán',
  PARTIALLY_REFUNDED: 'Hoàn tiền một phần',
  FULLY_REFUNDED: 'Đã hoàn tiền toàn bộ',
  FAILED: 'Thất bại',
  SUCCEEDED: 'Thành công',

  // Commission & Shop & Payout
  ESTIMATED: 'Tạm tính',
  REVERSED: 'Đã đảo bút toán',
  VOIDED: 'Đã hủy hiệu lực',
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  SUSPENDED: 'Tạm ngưng',
  CLOSED: 'Đã đóng',
  ACTIVE: 'Đang bán',
  DRAFT: 'Bản nháp',
  HIDDEN: 'Đang ẩn',
  REQUESTED: 'Chờ giải ngân',
};