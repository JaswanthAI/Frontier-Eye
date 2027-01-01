/**
 * Base API client — thin wrapper around fetch that:
 * - Prepends the backend base URL (configured via VITE_API_URL env var)
 * - Adds Accept/Content-Type headers
 * - Throws a structured ApiError on non-2xx responses
 * - Attaches Authorization token from localStorage when available
 */

// In dev, use the Vite proxy (/api → http://localhost:8000) to avoid CORS.
// In production (Docker + Nginx), VITE_API_URL should be set to '' (empty) so
// Nginx's own /api proxy handles it. Only override if explicitly set.
export const API_BASE_URL = import.meta.env.VITE_API_URL ?? '/api';

/** Resolve a backend-served image through the same API proxy as JSON requests. */
export function apiAssetUrl(path: string | null | undefined): string {
  if (!path || /^(?:https?:|data:|blob:)/i.test(path)) return path ?? '';
  if (path.startsWith('/api/')) return path;
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

function getToken(): string | null {
  return localStorage.getItem('surv_token');
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    Accept: 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    signal: options.signal ?? AbortSignal.timeout(12000),
    headers,
  });

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const body = await response.json();
      if (typeof body.detail === 'string') {
        message = body.detail;
      } else if (Array.isArray(body.detail)) {
        message = body.detail
          .map((d: any) => `${d.loc ? d.loc[d.loc.length - 1] + ': ' : ''}${d.msg || JSON.stringify(d)}`)
          .join('; ');
      } else if (body.detail) {
        message = JSON.stringify(body.detail);
      } else if (body.message) {
        message = String(body.message);
      }
    } catch {
      // ignore parse errors
    }
    throw new ApiError(response.status, message);
  }

  // Handle 204 No Content
  if (response.status === 204) {
    return undefined as unknown as T;
  }

  return response.json() as Promise<T>;
}

const getInFlight = new Map<string, Promise<unknown>>();
const getCache = new Map<string, { expires: number; value: unknown }>();

function cachedGet<T>(path: string): Promise<T> {
  const cached = getCache.get(path);
  if (cached && cached.expires > Date.now()) return Promise.resolve(cached.value as T);
  const pending = getInFlight.get(path);
  if (pending) return pending as Promise<T>;
  const request = apiFetch<T>(path)
    .then(value => {
      getCache.set(path, { expires: Date.now() + 3000, value });
      return value;
    })
    .finally(() => getInFlight.delete(path));
  getInFlight.set(path, request);
  return request;
}

function invalidateGetCache() {
  getCache.clear();
}

export const api = {
  get: <T>(path: string): Promise<T> =>
    cachedGet<T>(path),
  post: <T>(path: string, body: unknown) => {
    invalidateGetCache();
    return apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) });
  },
  patch: <T>(path: string, body: unknown) => {
    invalidateGetCache();
    return apiFetch<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
  },
  delete: <T = void>(path: string) => {
    invalidateGetCache();
    return apiFetch<T>(path, { method: 'DELETE' });
  },
};
