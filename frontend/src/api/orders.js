import client from './client';

export const ordersApi = {
  // Kiểm tra & tính thử giảm giá voucher theo từng Shop
  previewVoucher: (payload) => client.post('/orders/preview-voucher', payload),

  // Tạo đơn & Thanh toán
  checkout: (payload) => client.post('/orders', payload),
  pay: (parentId) => client.post(`/orders/${parentId}/pay`),

  // Danh sách & Chi tiết đơn hàng của Khách
  list: (params) => client.get('/orders', { params }),
  detail: (id) => client.get(`/orders/${id}`),

  // Xác nhận đã nhận hàng, Hủy đơn & Yêu cầu Trả hàng / Hoàn tiền (Khiếu nại)
  completeSub: (subId) =>
    client.post(`/orders/sub-orders/${subId}/complete`),
  cancelSub: (parentId, subId, reason) =>
    client.post(`/orders/${parentId}/sub-orders/${subId}/cancel`, { reason }),
  requestReturn: (subId, payload) =>
    client.post(`/orders/sub-orders/${subId}/return-request`, payload),

  evaluateCheckoutVouchers: (payload) => client.post('/orders/checkout-vouchers', payload),
  collectVoucher: (voucherId) => client.post(`/vouchers/${voucherId}/collect`),
};