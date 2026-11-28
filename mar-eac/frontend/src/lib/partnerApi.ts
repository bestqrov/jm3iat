import axios from 'axios';

// Partner area uses its own token, separate from organization users
export const PARTNER_TOKEN_KEY = 'partnerToken';
const partnerHttp = axios.create({ baseURL: '/api/partner' });

partnerHttp.interceptors.request.use((config) => {
  const t = localStorage.getItem(PARTNER_TOKEN_KEY);
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
});
partnerHttp.interceptors.response.use((r) => r, (err) => {
  const data = err.response?.data;
  if (data && data.messageAr && (localStorage.getItem('lang') || 'ar') === 'ar') data.message = data.messageAr;
  const url = String(err.config?.url || '');
  if (err.response?.status === 401 && !url.includes('/login')) {
    localStorage.removeItem(PARTNER_TOKEN_KEY);
    window.location.href = '/partner/login';
  }
  return Promise.reject(err);
});

export const partnerApi = {
  login: (email: string, password: string) => partnerHttp.post('/login', { email, password }),
  forgotPassword: (email: string) => partnerHttp.post('/forgot-password', { email }),
  setPassword: (token: string, password: string) => partnerHttp.post('/set-password', { token, password }),
  me: () => partnerHttp.get('/me'),
  updateMe: (data: any) => partnerHttp.put('/me', data),
  summary: () => partnerHttp.get('/summary'),
  referrals: () => partnerHttp.get('/referrals'),
  commissions: () => partnerHttp.get('/commissions'),
  payouts: () => partnerHttp.get('/payouts'),
};
