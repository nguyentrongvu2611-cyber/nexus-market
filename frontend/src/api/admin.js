import client from './client';

export const adminApi = {
  // 1. Thống kê Dashboard & Biểu đồ
  getDashboardStats: () => client.get('/admin/dashboard-stats'),
  getStats: () => client.get('/admin/dashboard-stats'),

  // 2. Quản lý Gian hàng (Duyệt / Đã duyệt)
  getPendingShops: () => client.get('/admin/shops/pending'),
  approveShop: (shopId) => client.post(`/admin/shops/${shopId}/approve`),
  listApprovedShops: () => client.get('/admin/shops/approved'),
  getApprovedShops: () => client.get('/admin/shops/approved'),

  // 3. Duyệt Sản phẩm mới đăng
  getPendingProducts: () => client.get('/admin/products/pending'),
  approveProduct: (productId) =>
    client.post(`/admin/products/${productId}/approve`),

  // 4. Hoa hồng & Giải phóng tiền giữ (Escrow -> Available)
  listCommissions: (params) => client.get('/admin/commissions', { params }),
  getCommissions: (params) => client.get('/admin/commissions', { params }),
  releaseCommission: (id) => client.post(`/admin/commissions/${id}/release`),

  // 5. Quản lý Đơn hàng phụ & Ép hoàn thành
  listSubOrders: (params) => client.get('/admin/sub-orders', { params }),
  getSubOrders: (params) => client.get('/admin/sub-orders', { params }),
  forceComplete: (subId) => client.post(`/admin/sub-orders/${subId}/complete`),

  // 6. Quản lý Tài khoản & Phân quyền
  listAccounts: () => client.get('/admin/accounts'),
  getAccounts: () => client.get('/admin/accounts'),
  updateRole: (userId, roleCode, action) =>
    client.post(`/admin/accounts/${userId}/roles`, {
      role_code: roleCode,
      action,
    }),

  // 7. Trung tâm Phán quyết Tranh chấp 3 bên
  getDisputes: () => client.get('/admin/disputes'),
  resolveDispute: (id, action) =>
    client.post(`/admin/disputes/${id}/resolve`, { action }),

  // 8. Duyệt Chi trả Rút tiền (Payouts)
  getPayouts: (params) => client.get('/admin/payouts', { params }),
  approvePayout: (id) => client.post(`/admin/payouts/${id}/approve`),

  getVouchers: () => client.get('/admin/vouchers'),
  createVoucher: (data) => client.post('/admin/vouchers', data),
  toggleVoucher: (id) => client.post(`/admin/vouchers/${id}/toggle`),
};

export default adminApi;