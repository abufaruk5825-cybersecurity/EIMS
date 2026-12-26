import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axios from 'axios';
import App from './App';
import { useAuthStore, AuthUser } from './store/auth.store';
import { _resetRefreshStateForTests } from './services/authRefresh';

vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>();
  return {
    ...actual,
    default: {
      ...actual.default,
      post: vi.fn(),
    },
  };
});

const mockedPost = vi.mocked(axios.post);

const adminUser: AuthUser = {
  id: 'u-admin',
  email: 'admin@eims.local',
  firstName: 'System',
  lastName: 'Administrator',
  roles: ['ADMIN'],
  permissions: ['reports:read', 'inventory:read', 'products:read'],
  assignedBranchIds: [],
  isGlobalScope: true,
  mustChangePassword: false,
};

function renderApp(initialPath: string) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <React.StrictMode>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[initialPath]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>
    </React.StrictMode>,
  );
}

describe('Auth session restoration & route guards (StrictMode)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetRefreshStateForTests();
    localStorage.clear();
    useAuthStore.getState().clearAuth();
  });

  it('redirects unauthenticated users from /app to /login without calling refresh', async () => {
    renderApp('/app');
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    expect(mockedPost).not.toHaveBeenCalled();
  });

  it('restores persisted session on refresh under StrictMode with a single refresh request', async () => {
    let resolveRefresh!: (val: unknown) => void;
    mockedPost.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        }) as never,
    );

    // Simulate page reload: user & isAuthenticated hydrated from localStorage, accessToken lost in memory
    useAuthStore.setState({
      user: adminUser,
      accessToken: null,
      isAuthenticated: true,
      isInitializing: true,
    });

    renderApp('/app');

    // Must show session loader — NOT redirect to /login prematurely
    expect(screen.getByText(/restoring session/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /sign in/i })).not.toBeInTheDocument();

    resolveRefresh({
      data: {
        data: { accessToken: 'restored-token', user: adminUser },
      },
    });

    await waitFor(() => {
      expect(useAuthStore.getState().accessToken).toBe('restored-token');
      expect(useAuthStore.getState().isInitializing).toBe(false);
    });

    // StrictMode double-mounted <App />, but only ONE refresh HTTP request was sent
    expect(mockedPost).toHaveBeenCalledTimes(1);
    expect(mockedPost).toHaveBeenCalledWith(
      '/api/v1/auth/refresh',
      {},
      expect.objectContaining({ withCredentials: true }),
    );
    expect(screen.queryByRole('heading', { name: /sign in/i })).not.toBeInTheDocument();
  });

  it('redirects to /login when refresh cookie is expired or revoked (HTTP 401)', async () => {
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

    renderApp('/app/inventory');

    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  it('redirects to /login instead of hanging forever on transient HTTP 429', async () => {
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

    renderApp('/app/inventory');

    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    expect(useAuthStore.getState().isInitializing).toBe(false);
    expect(useAuthStore.getState().accessToken).toBeNull();
  });
});
