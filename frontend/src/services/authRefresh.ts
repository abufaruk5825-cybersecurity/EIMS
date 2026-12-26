/**
 * Shared single-flight refresh token manager.
 *
 * Prevents concurrent refresh-token rotation races caused by:
 *  - React 18 StrictMode double-mounting in development
 *  - Initial silent refresh racing with API 401 interceptors
 *  - Multiple browser tabs refreshing the same HttpOnly cookie simultaneously
 */
import axios from 'axios';
import { AuthUser, useAuthStore } from '../store/auth.store';

interface RefreshResponse {
  data: {
    accessToken: string;
    refreshToken?: string;
    user?: AuthUser;
  };
}

const REFRESH_LOCK_NAME = 'eims-auth-refresh';

let inFlightRefresh: Promise<string> | null = null;

async function performRefreshRequest(): Promise<string> {
  const store = useAuthStore.getState();
  const startVersion = store.sessionVersion;

  try {
    const { data } = await axios.post<RefreshResponse>(
      '/api/v1/auth/refresh',
      {},
      { withCredentials: true, timeout: 30_000 },
    );

    const payload = data?.data;
    if (!payload?.accessToken) {
      throw new Error('Refresh response did not include an access token');
    }

    // Discard result if user logged out or re-authenticated while in flight
    const current = useAuthStore.getState();
    if (current.sessionVersion !== startVersion) {
      throw new Error('Session changed during token refresh');
    }

    if (payload.user) {
      current.setAuth(payload.user, payload.accessToken);
    } else {
      current.setAccessToken(payload.accessToken);
    }

    return payload.accessToken;
  } catch (err) {
    const status = axios.isAxiosError(err) ? err.response?.status : undefined;
    // Only clear session when the server definitively rejects the refresh token (401/403).
    // Transient errors (429 rate limit, 5xx, network blips) must NOT log the user out permanently;
    // accessToken remains null in memory so protected routes remain safely gated.
    const isDefinitiveAuthRejection =
      status === 401 ||
      status === 403 ||
      (err instanceof Error && err.message === 'Refresh response did not include an access token');

    const current = useAuthStore.getState();
    if (isDefinitiveAuthRejection && current.sessionVersion === startVersion) {
      current.clearAuth();
    } else if (current.sessionVersion === startVersion) {
      current.setInitializing(false);
    }
    throw err;
  }
}

async function runWithCrossTabLock(fn: () => Promise<string>): Promise<string> {
  if (
    typeof navigator !== 'undefined' &&
    'locks' in navigator &&
    typeof navigator.locks?.request === 'function'
  ) {
    return navigator.locks.request(REFRESH_LOCK_NAME, () => fn());
  }
  return fn();
}

export function refreshAccessToken(): Promise<string> {
  if (inFlightRefresh) return inFlightRefresh;

  inFlightRefresh = runWithCrossTabLock(performRefreshRequest).finally(() => {
    inFlightRefresh = null;
  });

  return inFlightRefresh;
}

/** Test-only helper to clear module-level promise state between unit tests. */
export function _resetRefreshStateForTests(): void {
  inFlightRefresh = null;
}
