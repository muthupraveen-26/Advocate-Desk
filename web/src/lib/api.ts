// API client for Advocate Desk
import axios from 'axios';

export type ApiPayload = Record<string, unknown>;
export type ApiQueryParams = Record<string, unknown>;

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export const api = axios.create({
  baseURL: `${API_BASE}/api/v1`,
  headers: { 'Content-Type': 'application/json' },
});

// Administrator sessions use a separate storage namespace so signing in to one
// portal never overwrites (or leaks) the other portal's credentials.
export const ADMIN_TOKEN_KEY = 'ad_admin_access_token';
export const ADMIN_REFRESH_KEY = 'ad_admin_refresh_token';
export const ADMIN_USER_KEY = 'ad_admin_user';

const isAdminRequest = (url?: string) => String(url || '').startsWith('/admin');

export function clearAdminSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(ADMIN_TOKEN_KEY);
  localStorage.removeItem(ADMIN_REFRESH_KEY);
  localStorage.removeItem(ADMIN_USER_KEY);
}

// Attach token to every request
api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem(
      isAdminRequest(config.url) ? ADMIN_TOKEN_KEY : 'ad_access_token',
    );
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Auto-refresh on 401
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const adminRequest = isAdminRequest(original?.url);
    const url = String(original?.url || '');
    const isLoginRequest = /\/auth\/login$/.test(url) || /\/auth\/refresh$/.test(url);
    const refreshToken = typeof window !== 'undefined'
      ? localStorage.getItem(adminRequest ? ADMIN_REFRESH_KEY : 'ad_refresh_token')
      : null;
    if (error.response?.status === 401 && !original._retry && !isLoginRequest && refreshToken) {
      original._retry = true;
      try {
        const res = await axios.post(
          `${API_BASE}/api/v1/${adminRequest ? 'admin/auth/refresh' : 'auth/refresh'}`,
          {},
          { headers: { Authorization: `Bearer ${refreshToken}` } },
        );
        const { accessToken } = res.data;
        localStorage.setItem(
          adminRequest ? ADMIN_TOKEN_KEY : 'ad_access_token',
          accessToken,
        );
        if (adminRequest && res.data?.user) {
          localStorage.setItem(ADMIN_USER_KEY, JSON.stringify(res.data.user));
        }
        original.headers.Authorization = `Bearer ${accessToken}`;
        return api(original);
      } catch {
        if (adminRequest) {
          clearAdminSession();
          if (!window.location.pathname.startsWith('/admin/login')) {
            window.location.href = '/admin/login';
          }
        } else {
          localStorage.clear();
          if (!window.location.pathname.startsWith('/auth/login')) {
            window.location.href = '/auth/login';
          }
        }
      }
    }
    return Promise.reject(error);
  }
);

// ─── Auth ─────────────────────────────────────────────────
export const authAPI = {
  login: (email: string, password: string) =>
    api.post('/auth/login', { email, password }).then(r => r.data),
  register: (data: ApiPayload) =>
    api.post('/auth/register', data).then(r => r.data),
  me: () => api.get('/auth/me').then(r => r.data),
  logout: () => api.post('/auth/logout').then(r => r.data),
  forgotPassword: (email: string) =>
    api.post('/auth/password/forgot', { email }).then(r => r.data),
  resetPassword: (token: string, newPassword: string) =>
    api.post('/auth/password/reset', { token, newPassword }).then(r => r.data),
  createPassword: (token: string, newPassword: string, confirmPassword: string) =>
    api.post('/auth/password/create', { token, newPassword, confirmPassword }).then(r => r.data),
  requestEmailVerification: () =>
    api.post('/auth/email/verification/request').then(r => r.data),
  verifyEmail: (token: string) =>
    api.post('/auth/email/verification/verify', { token }).then(r => r.data),
  emailVerificationStatus: () =>
    api.get('/auth/email/verification/status').then(r => r.data),
  otpStatus: () => api.get('/auth/otp/status').then(r => r.data),
};

// ─── Dashboard ────────────────────────────────────────────
export const dashboardAPI = {
  getStats: () => api.get('/cases/stats').then(r => r.data),
  getUpcomingHearings: () => api.get('/dashboard/upcoming-hearings').then(r => r.data),
  getTodayTasks: () => api.get('/dashboard/today-tasks').then(r => r.data),
  getRecentCases: () => api.get('/dashboard/recent-cases').then(r => r.data),
  getOverdueTasks: () => api.get('/dashboard/overdue-tasks').then(r => r.data),
  getRecentActivity: () => api.get('/dashboard/activity').then(r => r.data),
};

// ─── Cases ────────────────────────────────────────────────
export const casesAPI = {
  list: (params?: ApiQueryParams) => api.get('/cases', { params }).then(r => r.data),
  get: (id: string) => api.get(`/cases/${id}`).then(r => r.data),
  create: (data: ApiPayload) => api.post('/cases', data).then(r => r.data),
  update: (id: string, data: ApiPayload) => api.put(`/cases/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`/cases/${id}`).then(r => r.data),
  byFolder: (categoryId: string) => api.get(`/cases/court-folder/${categoryId}`).then(r => r.data),
};

// ─── Courts ───────────────────────────────────────────────
export const courtsAPI = {
  categories: () => api.get('/courts/categories').then(r => r.data),
  createCategory: (data: ApiPayload) => api.post('/courts/categories', data).then(r => r.data),
  courts: (categoryId?: string) => api.get('/courts', { params: { categoryId } }).then(r => r.data),
  createCourt: (data: ApiPayload) => api.post('/courts', data).then(r => r.data),
};

// ─── Clients ──────────────────────────────────────────────
export const clientsAPI = {
  list: (params?: ApiQueryParams) => api.get('/clients', { params }).then(r => r.data),
  get: (id: string) => api.get(`/clients/${id}`).then(r => r.data),
  create: (data: ApiPayload) => api.post('/clients', data).then(r => r.data),
  update: (id: string, data: ApiPayload) => api.put(`/clients/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`/clients/${id}`).then(r => r.data),
};

// ─── Hearings ─────────────────────────────────────────────
export const hearingsAPI = {
  list: (paramsOrCaseId?: ApiPayload) =>
    api.get('/hearings', {
      params: typeof paramsOrCaseId === 'string'
        ? { caseId: paramsOrCaseId }
        : paramsOrCaseId,
    }).then(r => r.data),
  listByCase: (caseId: string) => api.get(`/hearings/case/${caseId}`).then(r => r.data),
  get: (id: string) => api.get(`/hearings/${id}`).then(r => r.data),
  create: (data: ApiPayload) => api.post('/hearings', data).then(r => r.data),
  update: (id: string, data: ApiPayload) => api.put(`/hearings/${id}`, data).then(r => r.data),
};

// ─── Documents ────────────────────────────────────────────
export const documentsAPI = {
  list: (params?: ApiQueryParams) => api.get('/documents', { params }).then(r => r.data),
  get: (id: string) => api.get(`/documents/${id}`).then(r => r.data),
  create: (data: ApiPayload) => api.post('/documents', data).then(r => r.data),
  generate: (data: ApiPayload) => api.post('/documents/generate', data).then(r => r.data),
  preview: (id: string) => api.get(`/documents/${id}/preview`).then(r => r.data),
  saveContent: (id: string, content: string) =>
    api.patch(`/documents/${id}/content`, { content }).then(r => r.data),
  saveDocx: (id: string, formData: FormData) =>
    api.patch(`/documents/${id}/docx`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),
  // Committed post-payment revision (consumes one of the two free revisions).
  reviseDocx: (id: string, formData: FormData) =>
    api.post(`/documents/${id}/revise`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),
  upload: (formData: FormData) =>
    api.post('/documents/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),
  update: (id: string, data: ApiPayload) => api.put(`/documents/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`/documents/${id}`).then(r => r.data),
  download: (id: string, format: 'docx' | 'pdf' = 'docx') =>
    api.get(`/documents/${id}/download`, { params: { format }, responseType: 'blob' }).then(r => r.data),
  downloadPdf: (id: string) =>
    api.get(`/documents/${id}/pdf`, { responseType: 'blob' }).then(r => r.data),
  versions: (id: string) => api.get(`/documents/${id}/versions`).then(r => r.data),
  downloadVersion: (id: string, versionId: string) =>
    api.get(`/documents/${id}/versions/${versionId}/download`, { responseType: 'blob' }).then(r => r.data),
  restoreVersion: (id: string, versionId: string) =>
    api.post(`/documents/${id}/versions/${versionId}/restore`).then(r => r.data),
  templates: () => api.get('/documents/templates').then(r => r.data),
  downloadTemplate: (id: string) =>
    api.get(`/documents/templates/${id}/download`, { responseType: 'blob' }).then(r => r.data),
  uploadTemplate: (formData: FormData) =>
    api.post('/documents/templates', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),
  getSettings: () => api.get('/documents/settings/me').then(r => r.data),
  saveSettings: (data: ApiPayload) => api.put('/documents/settings/me', data).then(r => r.data),
};

// ─── Legal Document Template Library ──────────────────────
export const documentTemplatesAPI = {
  categories: () => api.get('/document-templates/categories').then(r => r.data),
  list: (params?: ApiQueryParams) => api.get('/document-templates', { params }).then(r => r.data),
  get: (id: string) => api.get(`/document-templates/${id}`).then(r => r.data),
  preview: (id: string) => api.get(`/document-templates/${id}/preview`).then(r => r.data),
  placeholders: (id: string, caseId?: string) =>
    api.get(`/document-templates/${id}/placeholders`, { params: { caseId } }).then(r => r.data),
  download: (id: string) =>
    api.get(`/document-templates/${id}/download`, { responseType: 'blob' }).then(r => r.data),
  uploadPrivate: (formData: FormData) =>
    api.post('/document-templates/private', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),
  createFromDocument: (documentId: string, data: ApiPayload) =>
    api.post(`/document-templates/from-document/${documentId}`, data).then(r => r.data),
  update: (id: string, data: ApiPayload) => api.put(`/document-templates/${id}`, data).then(r => r.data),
  replace: (id: string, formData: FormData) =>
    api.post(`/document-templates/${id}/replace`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),
  delete: (id: string) => api.delete(`/document-templates/${id}`).then(r => r.data),
  versions: (id: string) => api.get(`/document-templates/${id}/versions`).then(r => r.data),
  restoreVersion: (id: string, versionId: string) =>
    api.post(`/document-templates/${id}/versions/${versionId}/restore`).then(r => r.data),
  // Marketplace visibility for the advocate's own templates.
  listOnMarketplace: (id: string) =>
    api.post(`/document-templates/${id}/list`).then(r => r.data),
  unlistFromMarketplace: (id: string) =>
    api.post(`/document-templates/${id}/unlist`).then(r => r.data),
  report: (id: string, data: { reason: string; details?: string }) =>
    api.post(`/document-templates/${id}/report`, data).then(r => r.data),
};

// ─── Marketplace (server-side search / discovery) ─────────
export const marketplaceTemplatesAPI = {
  search: (params?: {
    q?: string;
    exact?: boolean;
    categoryId?: string;
    authorType?: 'admin' | 'advocate';
  }) =>
    api.get('/document-templates', {
      params: { ...params, view: 'marketplace' },
    }).then(r => r.data),
};

// ─── Dedicated Admin Portal ──────────────────────────────
export const adminAuthAPI = {
  login: (data: { email: string; password: string; totp?: string }) =>
    api.post('/admin/auth/login', data).then(r => r.data),
  me: () => api.get('/admin/auth/me').then(r => r.data),
  logout: () => api.post('/admin/auth/logout').then(r => r.data),
  setupMfa: () => api.post('/admin/auth/mfa/setup').then(r => r.data),
  enableMfa: (code: string) => api.post('/admin/auth/mfa/enable', { code }).then(r => r.data),
  disableMfa: (password: string, code: string) =>
    api.post('/admin/auth/mfa/disable', { password, code }).then(r => r.data),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post('/admin/auth/password/change', { currentPassword, newPassword }).then(r => r.data),
  forgotPassword: (email: string) =>
    api.post('/admin/auth/password/forgot', { email }).then(r => r.data),
  resetPassword: (token: string, newPassword: string) =>
    api.post('/admin/auth/password/reset', { token, newPassword }).then(r => r.data),
};

export const adminPortalAPI = {
  systemHealth: () => api.get('/admin/system/health').then(r => r.data),
  overview: () => api.get('/admin/overview').then(r => r.data),
  permissions: () => api.get('/admin/permissions').then(r => r.data),
  security: () => api.get('/admin/security').then(r => r.data),
  auditLogs: (params?: ApiQueryParams) => api.get('/admin/audit-logs', { params }).then(r => r.data),
  securityEvents: (params?: ApiQueryParams) => api.get('/admin/security-events', { params }).then(r => r.data),
  admins: (params?: ApiQueryParams) => api.get('/admin/admins', { params }).then(r => r.data),
  adminActivity: (id: string) => api.get(`/admin/admins/${id}/activity`).then(r => r.data),
  updateAdmin: (id: string, data: ApiPayload) => api.patch(`/admin/admins/${id}`, data).then(r => r.data),
  revokeAdminSessions: (id: string) =>
    api.post(`/admin/admins/${id}/revoke-sessions`).then(r => r.data),
  revenue: (params?: ApiQueryParams) => api.get('/admin/revenue', { params }).then(r => r.data),
  payments: (params?: ApiQueryParams) => api.get('/admin/payments', { params }).then(r => r.data),
  exportPayments: (params?: ApiQueryParams) =>
    api.get('/admin/payments/export', { params, responseType: 'blob' }).then(r => r.data),
  reconcile: (orderId: string) => api.post(`/admin/payments/${orderId}/reconcile`).then(r => r.data),
  refund: (orderId: string, data?: ApiPayload) =>
    api.post(`/admin/payments/${orderId}/refund`, data || {}).then(r => r.data),
  settings: () => api.get('/admin/settings').then(r => r.data),
  updateSettings: (data: ApiPayload) => api.put('/admin/settings', data).then(r => r.data),
  advocates: (params?: ApiQueryParams) => api.get('/admin/advocates', { params }).then(r => r.data),
  updateAdvocate: (userId: string, data: ApiPayload) =>
    api.patch(`/admin/advocates/${userId}`, data).then(r => r.data),
  documents: (params?: ApiQueryParams) => api.get('/admin/documents', { params }).then(r => r.data),
  deleteDocument: (id: string) => api.delete(`/admin/documents/${id}`).then(r => r.data),
};

// ─── Admin Template Management ────────────────────────────
export const adminTemplatesAPI = {
  list: (params?: ApiQueryParams) => api.get('/admin/document-templates', { params }).then(r => r.data),
  pendingCount: () => api.get('/admin/document-templates/pending-count').then(r => r.data),
  stats: () => api.get('/admin/document-templates/stats').then(r => r.data),
  downloads: () => api.get('/admin/document-templates/downloads').then(r => r.data),
  reports: (params?: ApiQueryParams) => api.get('/admin/document-templates/reports', { params }).then(r => r.data),
  resolveReport: (id: string, data: ApiPayload) =>
    api.patch(`/admin/document-templates/reports/${id}`, data).then(r => r.data),
  moderate: (id: string, data: { action: 'approve' | 'reject'; note?: string }) =>
    api.post(`/admin/document-templates/${id}/moderate`, data).then(r => r.data),
  categories: () => api.get('/admin/document-templates/categories').then(r => r.data),
  createCategory: (data: ApiPayload) => api.post('/admin/document-templates/categories', data).then(r => r.data),
  updateCategory: (id: string, data: ApiPayload) =>
    api.put(`/admin/document-templates/categories/${id}`, data).then(r => r.data),
  deleteCategory: (id: string) =>
    api.delete(`/admin/document-templates/categories/${id}`).then(r => r.data),
  uploadGlobal: (formData: FormData) =>
    api.post('/admin/document-templates', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),
  preview: (id: string) => api.get(`/admin/document-templates/${id}/preview`).then(r => r.data),
  download: (id: string) =>
    api.get(`/admin/document-templates/${id}/download`, { responseType: 'blob' }).then(r => r.data),
  update: (id: string, data: ApiPayload) =>
    api.put(`/admin/document-templates/${id}`, data).then(r => r.data),
  replace: (id: string, formData: FormData) =>
    api.post(`/admin/document-templates/${id}/replace`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),
  delete: (id: string) => api.delete(`/admin/document-templates/${id}`).then(r => r.data),
  versions: (id: string) => api.get(`/admin/document-templates/${id}/versions`).then(r => r.data),
  restoreVersion: (id: string, versionId: string) =>
    api.post(`/admin/document-templates/${id}/versions/${versionId}/restore`).then(r => r.data),
};

// ─── ₹10 Pay-Per-Document Downloads (Razorpay) ───────────
export const documentPaymentsAPI = {
  config: () => api.get('/document-payments/config').then(r => r.data),
  createOrder: (documentId: string) =>
    api.post('/document-payments/order', { documentId }).then(r => r.data),
  verify: (data: {
    documentId: string;
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => api.post('/document-payments/verify', data).then(r => r.data),
  history: (params?: ApiQueryParams) => api.get('/document-payments/history', { params }).then(r => r.data),
  documentStatus: (documentId: string) =>
    api.get(`/document-payments/document/${documentId}`).then(r => r.data),
  // Admin marketplace operations (guarded server-side by AdminGuard).
  adminHistory: () => api.get('/admin/document-payments').then(r => r.data),
  adminSettings: () => api.get('/admin/document-payments/settings').then(r => r.data),
  adminUpdateSettings: (data: ApiPayload) =>
    api.put('/admin/document-payments/settings', data).then(r => r.data),
};

// ─── Refunds (advocate requests + admin workflow) ─────────
export const refundsAPI = {
  mine: () => api.get('/refunds/mine').then(r => r.data),
  create: (data: {
    paymentRecordId: string;
    amount?: number;
    reason: string;
    explanation?: string;
  }) => api.post('/refunds', data).then(r => r.data),
  adminList: (params?: ApiQueryParams) => api.get('/admin/refunds', { params }).then(r => r.data),
  adminStats: () => api.get('/admin/refunds/stats').then(r => r.data),
  review: (id: string, data: { action: 'REVIEW' | 'REJECT' | 'UNDER_REVIEW' | 'REJECTED'; adminNote?: string }) =>
    api.patch(`/admin/refunds/${id}/review`, data).then(r => r.data),
  approve: (id: string, data: { verified: boolean; adminNote?: string }) =>
    api.post(`/admin/refunds/${id}/approve`, data).then(r => r.data),
};

// ─── Font Management & Status ─────────────────────────────
export const fontsAPI = {
  status: () => api.get('/fonts/status').then(r => r.data),
  list: () => api.get('/fonts').then(r => r.data),
  upload: (formData: FormData) =>
    api.post('/fonts', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data),
};

// ─── Speech Recognition Logs ──────────────────────────────
export const speechAPI = {
  log: (data: ApiPayload) => api.post('/speech/log', data).then(r => r.data),
};

// ─── Tasks ────────────────────────────────────────────────
export const tasksAPI = {
  list: (params?: ApiQueryParams) => api.get('/tasks', { params }).then(r => r.data),
  get: (id: string) => api.get(`/tasks/${id}`).then(r => r.data),
  create: (data: ApiPayload) => api.post('/tasks', data).then(r => r.data),
  update: (id: string, data: ApiPayload) => api.put(`/tasks/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`/tasks/${id}`).then(r => r.data),
  complete: (id: string) => api.patch(`/tasks/${id}/complete`).then(r => r.data),
  reopen: (id: string) => api.patch(`/tasks/${id}/reopen`).then(r => r.data),
};

// ─── Reminders ────────────────────────────────────────────
export const remindersAPI = {
  list: () => api.get('/reminders').then(r => r.data),
  create: (data: ApiPayload) => api.post('/reminders', data).then(r => r.data),
  cancel: (id: string) => api.patch(`/reminders/${id}/cancel`).then(r => r.data),
};

// ─── Finance ──────────────────────────────────────────────
export const financeAPI = {
  payments: (params?: ApiQueryParams) => api.get('/finance/payments', { params }).then(r => r.data),
  addPayment: (data: ApiPayload) => api.post('/finance/payments', data).then(r => r.data),
  expenses: (params?: ApiQueryParams) => api.get('/finance/expenses', { params }).then(r => r.data),
  addExpense: (data: ApiPayload) => api.post('/finance/expenses', data).then(r => r.data),
  summary: (params?: ApiQueryParams) => api.get('/finance/summary', { params }).then(r => r.data),
};

// ─── Search ───────────────────────────────────────────────
export const searchAPI = {
  global: (query: string) => api.get('/search', { params: { q: query } }).then(r => r.data),
};

// ─── Notifications ────────────────────────────────────────
export const notificationsAPI = {
  list: () => api.get('/notifications').then(r => r.data),
  markRead: (id: string) => api.patch(`/notifications/${id}/read`).then(r => r.data),
  markAllRead: () => api.patch('/notifications/read-all').then(r => r.data),
  unreadCount: () => api.get('/notifications/unread-count').then(r => r.data),
};

// ─── Legal Library ────────────────────────────────────────
export const libraryAPI = {
  list: (params?: ApiQueryParams) => api.get('/legal-library', { params }).then(r => r.data),
  create: (data: ApiPayload) => api.post('/legal-library', data).then(r => r.data),
  update: (id: string, data: ApiPayload) => api.put(`/legal-library/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`/legal-library/${id}`).then(r => r.data),
  toggleBookmark: (id: string) => api.patch(`/legal-library/${id}/bookmark`).then(r => r.data),
  // Phase 4 — live legal research (server-side source connector)
  search: (params: ApiPayload) => api.get('/legal-library/search', { params }).then(r => r.data),
  courts: () => api.get('/legal-library/courts').then(r => r.data),
  sources: () => api.get('/legal-library/sources').then(r => r.data),
};

// ─── Calendar ─────────────────────────────────────────────
export const calendarAPI = {
  events: (params?: ApiQueryParams) => api.get('/calendar', { params }).then(r => r.data),
  create: (data: ApiPayload) => api.post('/calendar', data).then(r => r.data),
  update: (id: string, data: ApiPayload) => api.put(`/calendar/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`/calendar/${id}`).then(r => r.data),
};

// ─── Users/Settings ───────────────────────────────────────
export const usersAPI = {
  profile: () => api.get('/users/profile').then(r => r.data),
  updateProfile: (data: ApiPayload) => api.put('/users/profile', data).then(r => r.data),
  updateSettings: (data: ApiPayload) => api.put('/users/settings', data).then(r => r.data),
  changePassword: (data: ApiPayload) => api.put('/users/change-password', data).then(r => r.data),
  staff: () => api.get('/staff').then(r => r.data),
  createStaff: (data: ApiPayload) => api.post('/staff', data).then(r => r.data),
  updateStaffPermissions: (id: string, data: ApiPayload) => api.put(`/staff/${id}/permissions`, data).then(r => r.data),
};
