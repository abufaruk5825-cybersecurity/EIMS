/**
 * EIMS Typed API Client
 *
 * - Centralises base URL, auth headers, and error normalisation
 * - Automatically attaches Bearer token from auth store
 * - Handles 401 → shared single-flight token refresh → retry once
 * - Throws ApiError with structured fields for all non-2xx responses
 */
import axios, {
  AxiosError,
  AxiosInstance,
  InternalAxiosRequestConfig,
} from 'axios';
import { useAuthStore } from '../store/auth.store';
import { refreshAccessToken } from './authRefresh';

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
  client.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const original = error.config as
        | (InternalAxiosRequestConfig & { _retry?: boolean })
        | undefined;
      const reqUrl = original?.url ?? '';
      const isAuthEndpoint =
        reqUrl.includes('/auth/login') || reqUrl.includes('/auth/refresh');

      // 401 — refresh once via the shared single-flight refresh mutex
      if (
        error.response?.status === 401 &&
        original &&
        !original._retry &&
        !isAuthEndpoint
      ) {
        original._retry = true;
        try {
          const newToken = await refreshAccessToken();
          original.headers.Authorization = `Bearer ${newToken}`;
          return client(original);
        } catch {
          // refreshAccessToken already cleared auth if the session didn't change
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
