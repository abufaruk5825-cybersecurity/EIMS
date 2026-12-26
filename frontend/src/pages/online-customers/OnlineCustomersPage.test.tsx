import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OnlineCustomersPage } from './OnlineCustomersPage';
import { onlineCustomersService } from '../../services/onlineCustomers.service';
import { useAuthStore } from '../../store/auth.store';

vi.mock('../../services/onlineCustomers.service', () => ({
  onlineCustomersService: {
    list: vi.fn(),
    detail: vi.fn(),
    setStatus: vi.fn(),
    unlock: vi.fn(),
    revokeSessions: vi.fn(),
    resetPassword: vi.fn(),
  },
}));

const mockedList = vi.mocked(onlineCustomersService.list);

function renderPage(permissions: string[]) {
  useAuthStore.getState().setAuth(
    {
      id: 'staff-1',
      email: 'staff@eims.local',
      firstName: 'Staff',
      lastName: 'User',
      roles: ['AUDITOR'],
      permissions,
      assignedBranchIds: [],
      isGlobalScope: true,
      mustChangePassword: false,
    },
    'staff-token',
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <OnlineCustomersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('OnlineCustomersPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().clearAuth();
  });

  it('shows honest empty state when no online customer accounts exist', async () => {
    mockedList.mockResolvedValue({
      success: true,
      data: [],
      meta: { total: 0, page: 1, limit: 20, totalPages: 1 },
    });

    renderPage(['online-orders:read']);

    await waitFor(() => {
      expect(screen.getByText('No online customer accounts yet')).toBeTruthy();
    });
  });

  it('renders customer accounts with active and locked badges', async () => {
    mockedList.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'acc-1',
          customerId: 'cust-1',
          email: 'abebe@example.com',
          phone: '+251911223344',
          isActive: true,
          isEmailVerified: false,
          failedLoginCount: 5,
          lockedUntil: new Date(Date.now() + 60_000).toISOString(),
          lastLoginAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          customer: { id: 'cust-1', name: 'Abebe Kebede', email: 'abebe@example.com', phone: '+251911223344' },
          _count: { orders: 2, addresses: 1 },
        },
      ],
      meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
    });

    renderPage(['online-orders:read', 'online-orders:manage']);

    await waitFor(() => {
      expect(screen.getByText('Abebe Kebede')).toBeTruthy();
      expect(screen.getByText('abebe@example.com')).toBeTruthy();
      expect(screen.getByText('Locked')).toBeTruthy();
    });
  });
});
