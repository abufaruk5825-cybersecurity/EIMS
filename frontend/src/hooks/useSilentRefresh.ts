import { useEffect } from 'react';
import { useAuthStore } from '../store/auth.store';
import { refreshAccessToken } from '../services/authRefresh';

/**
 * Restores an authenticated session on app load using the HttpOnly refresh cookie.
 *
 * Uses a shared single-flight refresh promise so React 18 StrictMode double-mounts
 * and concurrent API calls share a single refresh-token rotation instead of
 * replaying a just-revoked token and forcing a logout.
 */
export function useSilentRefresh() {
  useEffect(() => {
    const state = useAuthStore.getState();

    // Already have an active access token in memory (e.g. just logged in)
    if (state.accessToken) {
      if (state.isInitializing) state.setInitializing(false);
      return;
    }

    // No persisted session — skip refresh to avoid unnecessary 401 noise on public pages
    if (!state.isAuthenticated) {
      if (state.isInitializing) state.setInitializing(false);
      return;
    }

    if (!state.isInitializing) {
      state.setInitializing(true);
    }

    void refreshAccessToken().catch(() => {
      // refreshAccessToken clears auth state on failure when the session version matches
    });
  }, []);
}
