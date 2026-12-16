/**
 * EIMS Typed API Client
 *
 * - Centralises base URL, auth headers, and error normalisation
 * - Automatically attaches Bearer token from auth store
 * - Handles 401 → token refresh → retry once
 * - Throws ApiError with structured fields for all non-2xx responses
 */
import axios, {
  AxiosError,
  AxiosInstance,
  InternalAxiosRequestConfig,
} from 'axios';
import { useAuthStore } from '../store/auth.store';

const BASE_URL = '/api/v1';

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details: ApiErrorDetail[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function createApiClient(): AxiosInstance {
  const client = axios.create({
    baseURL: BASE_URL,
    withCredentials: true,
    timeout: 30_000,
    headers: { 'Content-Type': 'application/json' },
  });

  // ── Request interceptor — attach access token ─────────────────────────
  client.interceptors.request.use(
    (config: InternalAxiosRequestConfig) => {
      const token = useAuthStore.getState().accessToken;
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    },
  );

  // ── Response interceptor — normalise errors, handle 401 ──────────────
  let isRefreshing = false;
  let refreshQueue: Array<(token: string) => void> = [];

  client.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const original = error.config as InternalAxiosRequestConfig & {
        _retry?: boolean;
      };

      // 401 — try to refresh once
      if (error.response?.status === 401 && !original._retry) {
        original._retry = true;

        if (isRefreshing) {
          // Queue the request until refresh completes
          return new Promise((resolve) => {
            refreshQueue.push((newToken) => {
              original.headers.Authorization = `Bearer ${newToken}`;
              resolve(client(original));
            });
          });
        }

        isRefreshing = true;
        try {
          const { data } = await axios.post<{
            data: { accessToken: string; refreshToken: string };
          }>(`${BASE_URL}/auth/refresh`, {}, { withCredentials: true });

          const newToken = data.data.accessToken;
          useAuthStore.getState().setAccessToken(newToken);
          refreshQueue.forEach((cb) => cb(newToken));
          refreshQueue = [];

          original.headers.Authorization = `Bearer ${newToken}`;
          return client(original);
        } catch {
          // Refresh failed — clear auth and let the caller handle the 401
          useAuthStore.getState().clearAuth();
          refreshQueue = [];
        } finally {
          isRefreshing = false;
        }
      }

      // Normalise error response
      const responseData = error.response?.data as
        | {
            message?: string;
            error?: { code?: string; details?: ApiErrorDetail[] };
          }
        | undefined;

      throw new ApiError(
        error.response?.status ?? 0,
        responseData?.error?.code ?? 'NETWORK_ERROR',
        responseData?.message ?? error.message ?? 'Request failed',
        responseData?.error?.details ?? [],
      );
    },
  );

  return client;
}

export const api = createApiClient();

// ── Convenience wrappers ─────────────────────────────────────────────────────
export const apiGet = <T>(url: string, params?: Record<string, unknown>) =>
  api.get<{ success: boolean; data: T; meta?: Record<string, unknown> }>(url, { params })
    .then((r) => r.data);

export const apiPost = <T>(url: string, body?: unknown) =>
  api.post<{ success: boolean; data: T }>(url, body).then((r) => r.data);

export const apiPatch = <T>(url: string, body?: unknown) =>
  api.patch<{ success: boolean; data: T }>(url, body).then((r) => r.data);

export const apiDelete = <T>(url: string) =>
  api.delete<{ success: boolean; data: T }>(url).then((r) => r.data);
