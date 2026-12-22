import { useEffect, useRef } from 'react';
import axios from 'axios';
import { useAuthStore } from '../store/auth.store';

/**
 * On app boot ONLY, if a session was persisted from a previous visit,
 * silently refresh the access token.
 *
 * This runs ONCE on mount — not on every auth state change.
 * This prevents clearing the auth state right after a fresh login.
 */
export function useSilentRefresh() {
  const setAccessToken = useAuthStore((s) => s.setAccessToken);
  const clearAuth = useAuthStore((s) => s.clearAuth);

  // Read the value at mount time only — do NOT react to changes
  const wasAuthenticatedAtMount = useRef(
    useAuthStore.getState().isAuthenticated,
  );

  useEffect(() => {
    // Only try to refresh if the user was already logged in
    // from a previous session (persisted in localStorage)
    if (!wasAuthenticatedAtMount.current) return;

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
        // Refresh failed — the persisted session is expired
        // Clear auth so the user is sent to login
        if (!cancelled) clearAuth();
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Empty array — runs ONCE on mount only
}
