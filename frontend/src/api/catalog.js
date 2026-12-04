import client from './client';

export const catalogApi = {
  categories: () => client.get('/categories'),
  products: (params) => client.get('/products', { params }),
  product: (id) => client.get(`/products/${id}`),

  // Đánh giá sản phẩm
  getProductReviews: (productId) => client.get(`/products/${productId}/reviews`),
  createReview: (productId, payload) =>
    client.post(`/products/${productId}/reviews`, payload),

  shopVouchers: (shopId) => client.get(`/shops/${shopId}/vouchers`),
  collectVoucher: (voucherId) => client.post(`/vouchers/${voucherId}/collect`),
  myLoyalty: () => client.get('/vouchers/my-loyalty'),
  shopDetail: (shopId) => client.get(`/shops/${shopId}`),
};