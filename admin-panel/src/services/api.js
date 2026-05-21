/* ═══════════════════════════════════════════
   Admin API Service Layer
   Centralized API calls with auth headers,
   error handling, and retry logic.
   ═══════════════════════════════════════════ */

const API_BASE = '/api/admin';

class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

function getAuthHeaders() {
  const token = localStorage.getItem('admin_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

async function request(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const config = {
    headers: getAuthHeaders(),
    ...options,
  };

  try {
    const response = await fetch(url, config);

    if (response.status === 401) {
      // Don't redirect for auth endpoints — AuthContext handles those gracefully
      const isAuthEndpoint = endpoint.startsWith('/auth/');
      if (!isAuthEndpoint) {
        localStorage.removeItem('admin_token');
        localStorage.removeItem('admin_user');
        window.location.href = '/admin/login';
      }
      throw new ApiError('Session expired', 401);
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new ApiError(data.error || 'Request failed', response.status, data);
    }

    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('Network error', 0, { originalError: error.message });
  }
}

// ── Auth ──
export const authApi = {
  login: (credentials) =>
    request('/auth/login', { method: 'POST', body: JSON.stringify(credentials) }),

  logout: () =>
    request('/auth/logout', { method: 'POST' }),

  verify: () =>
    request('/auth/verify'),

  getLoginHistory: () =>
    request('/auth/login-history'),
};

// ── Dashboard ──
export const dashboardApi = {
  getOverview: () => request('/dashboard/overview'),
  getLiveStats: () => request('/dashboard/live-stats'),
  getAlerts: () => request('/dashboard/alerts'),
};

// ── Users ──
export const usersApi = {
  getAll: (params) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/users?${qs}`);
  },
  getById: (id) => request(`/users/${id}`),
  warn: (id, data) => request(`/users/${id}/warn`, { method: 'POST', body: JSON.stringify(data) }),
  mute: (id, data) => request(`/users/${id}/mute`, { method: 'POST', body: JSON.stringify(data) }),
  tempBan: (id, data) => request(`/users/${id}/temp-ban`, { method: 'POST', body: JSON.stringify(data) }),
  permaBan: (id) => request(`/users/${id}/perma-ban`, { method: 'POST' }),
  unblock: (id) => request(`/users/${id}/unblock`, { method: 'POST' }),
  unban: (id, data) => request(`/users/${id}/unban`, { method: 'POST', body: JSON.stringify(data || {}) }),
  forceDisconnect: (id) => request(`/users/${id}/force-disconnect`, { method: 'POST' }),
};

// ── Reports ──
export const reportsApi = {
  getAll: (params) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/reports?${qs}`);
  },
  getById: (id) => request(`/reports/${id}`),
  dismiss: (id, data) => request(`/reports/${id}/dismiss`, { method: 'POST', body: JSON.stringify(data || {}) }),
  warn: (id, data) => request(`/reports/${id}/warn`, { method: 'POST', body: JSON.stringify(data || {}) }),
  tempBan: (id, data) => request(`/reports/${id}/temp-ban`, { method: 'POST', body: JSON.stringify(data || {}) }),
  permaBan: (id, data) => request(`/reports/${id}/perma-ban`, { method: 'POST', body: JSON.stringify(data || {}) }),
  action: (id, data) => request(`/reports/${id}/action`, { method: 'POST', body: JSON.stringify(data) }),
  getUserHistory: (userId) => request(`/reports/user/${userId}/history`),
};

// ── Moderation ──
export const moderationApi = {
  getChats: (params) => {
    const qs = params ? new URLSearchParams(params).toString() : '';
    return request(`/moderation/chats${qs ? '?' + qs : ''}`);
  },
  getNsfw: (params) => {
    const qs = params ? new URLSearchParams(params).toString() : '';
    return request(`/moderation/nsfw${qs ? '?' + qs : ''}`);
  },
  getActiveCalls: () => request('/moderation/active-calls'),
  getFlags: () => request('/moderation/flags'),
};

// ── Analytics ──
export const analyticsApi = {
  getTraffic: (params) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/analytics/traffic?${qs}`);
  },
  getRealtime: () => request('/analytics/realtime'),
  getGeo: () => request('/analytics/geo'),
  getDevices: () => request('/analytics/devices'),
  getSettings: () => request('/analytics/settings'),
  updateSettings: (data) =>
    request('/analytics/settings', { method: 'PUT', body: JSON.stringify(data) }),
};

// ── AdSense ──
export const adsenseApi = {
  getPlacements: () => request('/adsense/placements'),
  createPlacement: (data) =>
    request('/adsense/placements', { method: 'POST', body: JSON.stringify(data) }),
  updatePlacement: (id, data) =>
    request(`/adsense/placements/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deletePlacement: (id) =>
    request(`/adsense/placements/${id}`, { method: 'DELETE' }),
  getPerformance: () => request('/adsense/performance'),
};

// ── Settings ──
export const settingsApi = {
  getAll: () => request('/settings'),
  update: (data) =>
    request('/settings', { method: 'PUT', body: JSON.stringify(data) }),
  getFeatures: () => request('/settings/features'),
  updateFeature: (key, value) =>
    request('/settings/features', { method: 'PUT', body: JSON.stringify({ key, value }) }),
};

// ── Blog / CMS ──
export const blogApi = {
  getPosts: (params) => {
    const qs = params ? new URLSearchParams(params).toString() : '';
    return request(`/blog/posts${qs ? '?' + qs : ''}`);
  },
  getPost: (id) => request(`/blog/posts/${id}`),
  createPost: (data) =>
    request('/blog/posts', { method: 'POST', body: JSON.stringify(data) }),
  updatePost: (id, data) =>
    request(`/blog/posts/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deletePost: (id) =>
    request(`/blog/posts/${id}`, { method: 'DELETE' }),
  togglePublish: (id) =>
    request(`/blog/posts/${id}/toggle-publish`, { method: 'POST' }),
  uploadThumbnail: async (formData) => {
    const token = localStorage.getItem('admin_token');
    const res = await fetch(`${API_BASE}/blog/posts/upload`, {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {})
        // No Content-Type — browser sets multipart boundary automatically
      },
      body: formData
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(data.error || 'Upload failed', res.status, data);
    return data;
  }
};

// ── Security / Audit ──
export const securityApi = {
  getAuditLogs: (params) => {
    const qs = params ? new URLSearchParams(params).toString() : '';
    return request(`/security/audit-logs${qs ? '?' + qs : ''}`);
  },
  getFailedLogins: () => request('/security/failed-logins'),
  getSuspicious: () => request('/security/suspicious'),
  getAdminActivity: () => request('/security/admin-activity'),
};

export default {
  auth: authApi,
  dashboard: dashboardApi,
  users: usersApi,
  reports: reportsApi,
  moderation: moderationApi,
  analytics: analyticsApi,
  adsense: adsenseApi,
  settings: settingsApi,
  blog: blogApi,
  security: securityApi,
};
