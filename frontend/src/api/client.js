import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export class ApiError extends Error {
  constructor({ code, message, details, status }) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
    this.status = status;
  }
}

export const tokens = {
  get access() {
    return localStorage.getItem('access_token');
  },
  get refresh() {
    return localStorage.getItem('refresh_token');
  },
  set({ access_token, refresh_token }) {
    if (access_token) localStorage.setItem('access_token', access_token);
    if (refresh_token) localStorage.setItem('refresh_token', refresh_token);
  },
  clear() {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
  },
};

export const uuid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const client = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
});

// --- Request interceptor ---
client.interceptors.request.use((config) => {
  const token = tokens.access;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  // Nếu gửi FormData (upload ảnh), để trình duyệt tự set boundary
  if (config.data instanceof FormData) {
    delete config.headers['Content-Type'];
  }

  const needsIdempotency =
    config.method === 'post' &&
    (config.url === '/orders' || config.url?.startsWith('/seller/payouts'));

  if (needsIdempotency && !config.headers['Idempotency-Key']) {
    config.headers['Idempotency-Key'] = uuid();
  }
  return config;
});

// --- Response interceptor ---
let refreshing = null;
async function doRefresh() {
  if (refreshing) return refreshing;
  const rt = tokens.refresh;
  if (!rt) throw new Error('no-refresh-token');
  refreshing = axios
    .post(`${BASE_URL}/auth/refresh`, { refresh_token: rt })
    .then((r) => {
      const data = r.data?.data || {};
      tokens.set(data);
      return data.access_token;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

client.interceptors.response.use(
  (response) => response.data,
  async (error) => {
    const { response, config } = error;

    if (!response) {
      throw new ApiError({
        code: 'NETWORK_ERROR',
        message: 'Không thể kết nối tới máy chủ.',
        status: 0,
      });
    }

    const isAuthEndpoint = config?.url?.startsWith('/auth/');
    if (response.status === 401 && config && !config._retry && !isAuthEndpoint) {
      config._retry = true;
      try {
        const newAccess = await doRefresh();
        config.headers.Authorization = `Bearer ${newAccess}`;
        return client(config);
      } catch {
        tokens.clear();
      }
    }

    const env = response.data || {};
    const e = env.error || {};
    throw new ApiError({
      code: e.code || `HTTP_${response.status}`,
      message: e.message || env.detail || 'Đã xảy ra lỗi.',
      details: e.details,
      status: response.status,
    });
  }
);

// Helper upload ảnh thực tế
export const uploadFile = (file) => {
  const formData = new FormData();
  formData.append('file', file);
  return client.post('/upload', formData);
};

export default client;