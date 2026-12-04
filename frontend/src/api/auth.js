import client from './client';

export const authApi = {
  register: (payload) => client.post('/auth/register', payload),

  login: (payload) =>
    client.post('/auth/login', {
      email: payload.email || payload.username,
      username: payload.username || payload.email,
      password: payload.password,
    }),

  refresh: (refresh_token) => client.post('/auth/refresh', { refresh_token }),
  me: () => client.get('/auth/me'),

  // OTP & Khôi phục mật khẩu
  sendOtp: (email) => client.post('/auth/send-otp', { email, purpose: 'REGISTER' }),
  sendForgotPasswordOtp: (email) =>
    client.post('/auth/send-otp', { email, purpose: 'RESET_PASSWORD' }),
  sendForgotPasswordOtp: (email) => client.post('/auth/send-otp', { email }),
  resetPassword: (payload) => client.post('/auth/reset-password', payload),

  // Hồ sơ người dùng
  getProfile: () => client.get('/users/me'),
  updateProfile: (data) => client.put('/users/me', data),
  changePassword: (data) => client.put('/users/me/password', data),
  deleteAccount: () => client.delete('/users/me'),
};