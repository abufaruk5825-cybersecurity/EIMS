import { describe, it, expect, beforeEach, vi } from 'vitest';
import axios from 'axios';
import { useAuthStore, AuthUser } from '../store/auth.store';
import {
  refreshAccessToken,
  _resetRefreshStateForTests,
} from './authRefresh';

vi.mock('axios', () => ({
  default: {
    post: vi.fn(),
    isAxiosError: (err: unknown) => Boolean((err as { isAxiosError?: boolean })?.isAxiosError),
  },
}));

const mockedPost = vi.mocked(axios.post);

const adminUser: AuthUser = {
  id: 'u-admin',
  email: 'admin@eims.local',
  firstName: 'System',
  lastName: 'Admin',
  roles: ['ADMIN'],
  permissions: ['users:read', 'reports:read'],
  assignedBranchIds: [],
  isGlobalScope: true,
  mustChangePassword: false,
};

describe('refreshAccessToken (single-flight session restoration)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetRefreshStateForTests();
    useAuthStore.getState().clearAuth();
  });

  it('deduplicates concurrent refresh calls (StrictMode double-mount & 401 races)', async () => {
    let resolvePost!: (val: unknown) => void;
    mockedPost.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePost = resolve;
        }) as never,
    );

    useAuthStore.setState({
      user: adminUser,
      accessToken: null,
      isAuthenticated: true,
      isInitializing: true,
    });

    const p1 = refreshAccessToken();
    const p2 = refreshAccessToken();
    const p3 = refreshAccessToken();

    resolvePost({
      data: {
        data: {
          accessToken: 'new-access-token',
          user: adminUser,
        },
      },
    });

    const [t1, t2, t3] = await Promise.all([p1, p2, p3]);
    expect(mockedPost).toHaveBeenCalledTimes(1);
    expect(t1).toBe('new-access-token');
    expect(t2).toBe('new-access-token');
    expect(t3).toBe('new-access-token');

    const s = useAuthStore.getState();
    expect(s.isAuthenticated).toBe(true);
    expect(s.isInitializing).toBe(false);
    expect(s.accessToken).toBe('new-access-token');
    expect(s.user?.email).toBe('admin@eims.local');
  });

  it('supports backwards-compatible refresh response without user field', async () => {
    mockedPost.mockResolvedValue({
      data: { data: { accessToken: 'token-only' } },
    });

    useAuthStore.setState({
      user: adminUser,
      accessToken: null,
      isAuthenticated: true,
      isInitializing: true,
    });

    const token = await refreshAccessToken();
    expect(token).toBe('token-only');
    expect(useAuthStore.getState().accessToken).toBe('token-only');
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().isInitializing).toBe(false);
  });

  it('clears auth and finishes initialization when refresh fails with 401 (expired/revoked)', async () => {
    mockedPost.mockRejectedValue({
      isAxiosError: true,
      response: { status: 401 },
      message: 'Unauthorized',
    });

    useAuthStore.setState({
      user: adminUser,
      accessToken: null,
      isAuthenticated: true,
      isInitializing: true,
    });

    await expect(refreshAccessToken()).rejects.toBeDefined();

    const s = useAuthStore.getState();
    expect(s.isAuthenticated).toBe(false);
    expect(s.isInitializing).toBe(false);
    expect(s.accessToken).toBeNull();
    expect(s.user).toBeNull();
  });

  it('preserves session metadata on transient 429 rate-limit without granting access token', async () => {
    mockedPost.mockRejectedValue({
      isAxiosError: true,
      response: { status: 429 },
      message: 'Too Many Requests',
    });

    useAuthStore.setState({
      user: adminUser,
      accessToken: null,
      isAuthenticated: true,
      isInitializing: true,
    });

    await expect(refreshAccessToken()).rejects.toBeDefined();

    const s = useAuthStore.getState();
    expect(s.isAuthenticated).toBe(true);
    expect(s.isInitializing).toBe(false);
    expect(s.accessToken).toBeNull();
    expect(s.user?.email).toBe('admin@eims.local');
  });

  it('does not resurrect a session if logout occurred while refresh was in flight', async () => {
    let resolvePost!: (val: unknown) => void;
    mockedPost.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePost = resolve;
        }) as never,
    );

    useAuthStore.setState({
      user: adminUser,
      accessToken: null,
      isAuthenticated: true,
      isInitializing: true,
    });

    const pending = refreshAccessToken();

    // User clicks logout while refresh request is still in flight
    useAuthStore.getState().clearAuth();

    resolvePost({
      data: {
        data: { accessToken: 'stale-token', user: adminUser },
      },
    });

    await expect(pending).rejects.toThrow('Session changed');

    const s = useAuthStore.getState();
    expect(s.isAuthenticated).toBe(false);
    expect(s.accessToken).toBeNull();
    expect(s.user).toBeNull();
  });
});
