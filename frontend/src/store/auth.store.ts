import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  permissions: string[];
  assignedBranchIds: string[];
  isGlobalScope: boolean;
  mustChangePassword?: boolean;
}

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  /** True while restoring a persisted session via the HttpOnly refresh cookie. */
  isInitializing: boolean;
  /** Monotonic counter invalidated on login/logout so stale refreshes cannot resurrect a session. */
  sessionVersion: number;

  setAuth: (user: AuthUser, accessToken: string) => void;
  setAccessToken: (token: string) => void;
  setInitializing: (isInitializing: boolean) => void;
  clearMustChangePassword: () => void;
  clearAuth: () => void;
  hasPermission: (permission: string) => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isInitializing: false,
      sessionVersion: 0,

      setAuth: (user, accessToken) =>
        set((state) => ({
          user,
          accessToken,
          isAuthenticated: true,
          isInitializing: false,
          sessionVersion: state.sessionVersion + 1,
        })),

      setAccessToken: (accessToken) =>
        set({
          accessToken,
          isAuthenticated: true,
          isInitializing: false,
        }),

      setInitializing: (isInitializing) => set({ isInitializing }),

      clearMustChangePassword: () =>
        set((state) => ({
          user: state.user ? { ...state.user, mustChangePassword: false } : null,
        })),

      clearAuth: () =>
        set((state) => ({
          user: null,
          accessToken: null,
          isAuthenticated: false,
          isInitializing: false,
          sessionVersion: state.sessionVersion + 1,
        })),

      hasPermission: (permission) => {
        const { user } = get();
        if (!user) return false;
        return user.permissions.includes('*') || user.permissions.includes(permission);
      },
    }),
    {
      name: 'eims-auth',
      // Only persist non-sensitive user metadata — never persist the access token
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
      onRehydrateStorage: () => (state) => {
        // Wait for silent refresh before allowing route guards to render or redirect
        if (state?.isAuthenticated && !state.accessToken) {
          state.setInitializing(true);
        }
      },
    },
  ),
);
