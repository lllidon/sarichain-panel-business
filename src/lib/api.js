const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:3101/api').replace(/\/$/, '');

let accessToken = sessionStorage.getItem('business.accessToken') || '';
let refreshToken = sessionStorage.getItem('business.refreshToken') || '';
let refreshPromise = null;

export class ApiError extends Error {
  constructor(message, status = 0, payload = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

export function setTokens(session) {
  accessToken = session.accessToken || '';
  refreshToken = session.refreshToken || '';
  sessionStorage.setItem('business.accessToken', accessToken);
  sessionStorage.setItem('business.refreshToken', refreshToken);
}

export function clearTokens() {
  accessToken = '';
  refreshToken = '';
  sessionStorage.removeItem('business.accessToken');
  sessionStorage.removeItem('business.refreshToken');
}

export function hasRefreshToken() {
  return Boolean(refreshToken);
}

async function parseResponse(response) {
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  if (!response.ok) {
    const raw = payload?.message ?? payload?.error ?? 'ارتباط با سرور ناموفق بود.';
    const message = Array.isArray(raw) ? raw.join('، ') : String(raw);
    throw new ApiError(message, response.status, payload);
  }
  return payload;
}

async function refreshSession() {
  if (!refreshToken) throw new ApiError('نشست شما پایان یافته است.', 401);
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      const session = await parseResponse(response);
      setTokens(session);
      return session;
    } catch (error) {
      clearTokens();
      throw error;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function request(path, options = {}) {
  const {
    method = 'GET',
    body,
    headers = {},
    auth = true,
    retry = true,
  } = options;

  const requestHeaders = { Accept: 'application/json', ...headers };
  if (body !== undefined && !(body instanceof FormData)) {
    requestHeaders['Content-Type'] = 'application/json';
  }
  if (auth && accessToken) requestHeaders.Authorization = `Bearer ${accessToken}`;

  const response = await fetch(`${API_BASE}${path.startsWith('/') ? path : `/${path}`}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });

  if (response.status === 401 && auth && retry && refreshToken && path !== '/auth/refresh') {
    await refreshSession();
    return request(path, { ...options, retry: false });
  }
  return parseResponse(response);
}

export const api = {
  get: (path, options) => request(path, options),
  post: (path, body, options = {}) => request(path, { ...options, method: 'POST', body }),
  patch: (path, body, options = {}) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options = {}) => request(path, { ...options, method: 'DELETE' }),
  refresh: refreshSession,
};

export function getApiBase() {
  return API_BASE;
}