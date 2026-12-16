import { describe, it, expect, beforeEach } from 'vitest';
import { useAuthStore } from './auth.store';

describe('auth store', () => {
  beforeEach(() => {
    useAuthStore.getState().clearAuth();
  });

  it('starts unauthenticated with no user', () => {
    const s = useAuthStore.getState();
    expect(s.isAuthenticated).toBe(false);
    expect(s.user).toBeNull();
    expect(s.accessToken).toBeNull();
  });

  it('setAuth stores the user and token', () => {
    useAuthStore.getState().setAuth(
      {
        id: 'u1',
        email: 'a@eims.local',
        firstName: 'Ama',
        lastName: 'B',
        roles: ['CASHIER'],
        permissions: ['sales:create'],
        assignedBranchIds: ['b1'],
        isGlobalScope: false,
      },
      'token-1',
    );
    const s = useAuthStore.getState();
    expect(s.isAuthenticated).toBe(true);
    expect(s.user?.roles).toContain('CASHIER');
    expect(s.accessToken).toBe('token-1');
  });

  it('hasPermission reflects the user permissions', () => {
    useAuthStore.getState().setAuth(
      {
        id: 'u1',
        email: 'a@eims.local',
        firstName: 'Ama',
        lastName: 'B',
        roles: ['CASHIER'],
        permissions: ['sales:create'],
        assignedBranchIds: [],
        isGlobalScope: false,
      },
      't',
    );
    const s = useAuthStore.getState();
    expect(s.hasPermission('sales:create')).toBe(true);
    expect(s.hasPermission('users:read')).toBe(false);
  });

  it('clearAuth resets the state', () => {
    useAuthStore.getState().setAuth(
      {
        id: 'u1',
        email: 'a@eims.local',
        firstName: 'Ama',
        lastName: 'B',
        roles: [],
        permissions: [],
        assignedBranchIds: [],
        isGlobalScope: false,
      },
      't',
    );
    useAuthStore.getState().clearAuth();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });
});
