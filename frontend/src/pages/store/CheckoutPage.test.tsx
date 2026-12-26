import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CheckoutPage } from './CheckoutPage';
import { storefrontService } from '../../services/storefront.service';
import { useCustomerAuthStore } from '../../store/customerAuth.store';

vi.mock('../../services/storefront.service', () => ({
  storefrontService: {
    getMeta: vi.fn(),
    getCart: vi.fn(),
    listAddresses: vi.fn(),
    checkout: vi.fn(),
    initiateChapa: vi.fn(),
  },
}));

describe('CheckoutPage (saved addresses & bank transfer instructions)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCustomerAuthStore.getState().setAuth(
      {
        id: 'acc-1',
        customerId: 'cust-1',
        email: 'buyer@example.com',
        fullName: 'Dawit Bekele',
        phone: '+251911223344',
        isEmailVerified: true,
      },
      'cust-token',
    );
  });

  it('shows saved addresses and configurable bank transfer instructions', async () => {
    vi.mocked(storefrontService.getMeta).mockResolvedValue({
      store: {
        enabled: true,
        currency: 'ETB',
        defaultDeliveryFee: '100',
        reservationMinutes: 30,
        bankTransferExpiryHours: 24,
        bankTransferInstructions: 'CBE Account 1000999888777 — EIMS Electronics',
        hasFulfillmentWarehouse: true,
      },
      categories: [],
      brands: [],
    });
    vi.mocked(storefrontService.getCart).mockResolvedValue({
      items: [
        {
          variantId: 'v-1',
          productId: 'p-1',
          slug: 'phone',
          productName: 'Pixel 9',
          sku: 'PIX-9',
          attributes: {},
          quantity: 1,
          unitPrice: '50000.00',
          lineTotal: '50000.00',
          availableStock: 3,
        },
      ],
      itemCount: 1,
      subtotal: '50000.00',
      hasStockIssues: false,
    });
    vi.mocked(storefrontService.listAddresses).mockResolvedValue([
      {
        id: 'addr-1',
        label: 'Office',
        recipientName: 'Dawit Bekele',
        phone: '+251911223344',
        region: 'Addis Ababa',
        city: 'Addis Ababa',
        subCity: 'Kirkos',
        streetAddress: 'Kazanchis Tower 4',
        isDefault: true,
      },
    ]);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <CheckoutPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Office \(Default\)/)).toBeTruthy();
      expect(screen.getByDisplayValue('Kazanchis Tower 4')).toBeTruthy();
    });

    fireEvent.click(screen.getByText('Bank Transfer'));
    await waitFor(() => {
      expect(screen.getByText(/CBE Account 1000999888777/)).toBeTruthy();
    });
  });
});
