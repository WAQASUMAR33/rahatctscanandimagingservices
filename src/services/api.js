'use client';

import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('rcsc_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const code = error.response?.data?.code;
    if (typeof window !== 'undefined' && (status === 401 || code === 'ACCOUNT_INACTIVE')) {
      if (!window.location.pathname.includes('/login')) {
        localStorage.removeItem('rcsc_token');
        localStorage.removeItem('rcsc_user');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export function getAuthFileUrl(path) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('rcsc_token') || '' : '';
  const sep = path.includes('?') ? '&' : '?';
  return `/api${path}${sep}token=${encodeURIComponent(token)}`;
}

export default api;
