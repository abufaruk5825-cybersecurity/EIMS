import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CustomerProfilePage } from './CustomerProfilePage';
import { storefrontService } from '../../services/storefront.service';
import { useCustomerAuthStore } from '../../store/customerAuth.store';

vi.mock('../../services/storefront.service', () => ({
  storefrontService: {
    getProfile: vi.fn(),
    updateProfile: vi.fn(),
    createAddress: vi.fn(),
    updateAddress: vi.fn(),
    deleteAddress: vi.fn(),
  },
}));

const mockedGetProfile = vi.mocked(storefrontService.getProfile);

describe('CustomerProfilePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCustomerAuthStore.getState().clearAuth();
  });

  it('redirects unauthenticated visitors to /account/login', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/account/profile']}>
          <Routes>
            <Route path="/account/profile" element={<CustomerProfilePage />} />
            <Route path="/account/login" element={<div>Customer Login Screen</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Customer Login Screen')).toBeTruthy();
    });
  });

  it('renders profile info and saved addresses for an authenticated customer', async () => {
    useCustomerAuthStore.getState().setAuth(
      {
        id: 'acc-1',
        customerId: 'cust-1',
        email: 'selam@example.com',
        fullName: 'Selam Tadesse',
        phone: '+251911001122',
        isEmailVerified: true,
      },
      'cust-token',
    );
    mockedGetProfile.mockResolvedValue({
      id: 'acc-1',
      customerId: 'cust-1',
      email: 'selam@example.com',
      fullName: 'Selam Tadesse',
      phone: '+251911001122',
      isEmailVerified: true,
      addresses: [
        {
          id: 'addr-1',
          label: 'Home',
          recipientName: 'Selam Tadesse',
          phone: '+251911001122',
          region: 'Addis Ababa',
          city: 'Addis Ababa',
          subCity: 'Bole',
          streetAddress: 'Near Edna Mall',
          isDefault: true,
        },
      ],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/account/profile']}>
          <CustomerProfilePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('My Profile & Addresses')).toBeTruthy();
      expect(screen.getByText('Home')).toBeTruthy();
      expect(screen.getByText(/Near Edna Mall/)).toBeTruthy();
    });
  });
});
