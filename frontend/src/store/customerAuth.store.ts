import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CustomerProfile {
  id: string;
  customerId: string;
  email: string;
  fullName: string;
  phone?: string | null;
  isEmailVerified?: boolean;
}

interface CustomerAuthState {
  customer: CustomerProfile | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  sessionVersion: number;

  setAuth: (customer: CustomerProfile, accessToken: string) => void;
  setAccessToken: (token: string) => void;
  setInitializing: (v: boolean) => void;
  clearAuth: () => void;
}

export const useCustomerAuthStore = create<CustomerAuthState>()(
  persist(
    (set) => ({
      customer: null,
      accessToken: null,
      isAuthenticated: false,
      isInitializing: false,
      sessionVersion: 0,

      setAuth: (customer, accessToken) =>
        set((s) => ({
          customer,
          accessToken,
          isAuthenticated: true,
          isInitializing: false,
          sessionVersion: s.sessionVersion + 1,
        })),

      setAccessToken: (accessToken) =>
        set({ accessToken, isAuthenticated: true, isInitializing: false }),

      setInitializing: (isInitializing) => set({ isInitializing }),

      clearAuth: () =>
        set((s) => ({
          customer: null,
          accessToken: null,
          isAuthenticated: false,
          isInitializing: false,
          sessionVersion: s.sessionVersion + 1,
        })),
    }),
    {
      name: 'eims-customer-auth',
      partialize: (s) => ({
        customer: s.customer,
        isAuthenticated: s.isAuthenticated,
      }),
      onRehydrateStorage: () => (state) => {
        if (state?.isAuthenticated && !state.accessToken) {
          state.setInitializing(true);
        }
      },
    },
  ),
);
