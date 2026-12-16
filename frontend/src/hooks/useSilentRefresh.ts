import { useEffect } from 'react';
import axios from 'axios';
import { useAuthStore } from '../store/auth.store';

/**
 * On app boot, if a session was persisted but the access token is gone
 * (token intentionally not persisted), silently refresh to restore it.
 * If refresh fails, the auth store stays cleared and the user sees /login.
 */
export function useSilentRefresh() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const setAccessToken = useAuthStore((s) => s.setAccessToken);
  const clearAuth = useAuthStore((s) => s.clearAuth);

  useEffect(() => {
    if (!isAuthenticated) return;

    let cancelled = false;
    (async () => {
      try {
        const { data } = await axios.post<{
          data: { accessToken: string };
        }>('/api/v1/auth/refresh', {}, { withCredentials: true });
        if (!cancelled && data?.data?.accessToken) {
          setAccessToken(data.data.accessToken);
        }
      } catch {
        if (!cancelled) clearAuth();
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);
}
