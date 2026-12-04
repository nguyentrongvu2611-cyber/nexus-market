import client from './client';

export const sellerApi = {
  // Gian hàng (Shop)
  registerShop: (data) => client.post('/shops', data),
  getMyShop: () => client.get('/shops/me'),
  updateMyShop: (data) => client.put('/shops/me', data),
  getProduct: (id) => client.get(`/seller/products/${id}`),

  // Quản lý Đơn hàng Seller
  listSubOrders: (params) => client.get('/seller/sub-orders', { params }),
  getSubOrder: (id) => client.get(`/seller/sub-orders/${id}`),
  confirm: (id) => client.post(`/seller/sub-orders/${id}/confirm`),
  process: (id) => client.post(`/seller/sub-orders/${id}/process`),
  ship: (id, payload) => client.post(`/seller/sub-orders/${id}/ship`, payload),
  deliver: (id) => client.post(`/seller/sub-orders/${id}/deliver`),
  cancel: (id, payload) => client.post(`/seller/sub-orders/${id}/cancel`, payload),

  // Quản lý Sản phẩm
  listProducts: (params) => client.get('/seller/products', { params }),
  createProduct: (data) => client.post('/seller/products', data),
  updateProduct: (id, data) => client.put(`/seller/products/${id}`, data),
  deleteProduct: (id) => client.delete(`/seller/products/${id}`),
  bulkAction: (ids, action) =>
    client.post('/seller/products/bulk-action', { ids, action }),

  // Marketing & Voucher của Shop
  listVouchers: () => client.get('/seller/vouchers'),
  createVoucher: (data) => client.post('/seller/vouchers', data),
  toggleVoucher: (id) => client.post(`/seller/vouchers/${id}/toggle`),

  // Khiếu nại & Trả hàng phía Shop
  listDisputes: () => client.get('/seller/disputes'),
  respondDispute: (id, payload) =>
    client.post(`/seller/disputes/${id}/respond`, payload),

  // Tài chính, Sổ cái & Rút tiền (Payout)
  getFinance: () => client.get('/seller/finance'),
  getLedgers: (params) => client.get('/seller/ledgers', { params }),
  requestPayout: (payload) => client.post('/seller/payouts', payload),
};

export default sellerApi;