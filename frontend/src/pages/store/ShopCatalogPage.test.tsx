import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ShopCatalogPage } from './ShopCatalogPage';
import { storefrontService } from '../../services/storefront.service';

vi.mock('../../services/storefront.service', () => ({
  storefrontService: {
    getMeta: vi.fn(),
    listProducts: vi.fn(),
  },
}));

const mockedGetMeta = vi.mocked(storefrontService.getMeta);
const mockedListProducts = vi.mocked(storefrontService.listProducts);

function renderShop() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ShopCatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ShopCatalogPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows honest empty state and paused banner when store is disabled and has no published products', async () => {
    mockedGetMeta.mockResolvedValue({
      store: {
        enabled: false,
        currency: 'ETB',
        defaultDeliveryFee: '0',
        reservationMinutes: 30,
        bankTransferExpiryHours: 24,
        hasFulfillmentWarehouse: false,
      },
      categories: [],
      brands: [],
    });
    mockedListProducts.mockResolvedValue({
      data: [],
      meta: { total: 0, page: 1, totalPages: 1 },
    });

    renderShop();

    await waitFor(() => {
      expect(screen.getByText(/Online checkout is currently paused/i)).toBeTruthy();
      expect(screen.getByText(/No published products found/i)).toBeTruthy();
    });
  });

  it('renders published products from API with live stock badge and currency', async () => {
    mockedGetMeta.mockResolvedValue({
      store: {
        enabled: true,
        currency: 'ETB',
        defaultDeliveryFee: '150',
        reservationMinutes: 30,
        bankTransferExpiryHours: 24,
        hasFulfillmentWarehouse: true,
      },
      categories: [{ id: 'cat-1', name: 'Smartphones' }],
      brands: [{ id: 'br-1', name: 'Samsung' }],
    });
    mockedListProducts.mockResolvedValue({
      data: [
        {
          id: 'p-1',
          slug: 'galaxy-a55',
          name: 'Samsung Galaxy A55',
          shortDescription: '6.6 inch AMOLED display',
          imageUrl: null,
          category: { id: 'cat-1', name: 'Smartphones' },
          brand: { id: 'br-1', name: 'Samsung' },
          minPrice: '45000.00',
          maxPrice: '45000.00',
          variantCount: 1,
          availableStock: 4,
          isInStock: true,
        },
      ],
      meta: { total: 1, page: 1, totalPages: 1 },
    });

    renderShop();

    await waitFor(() => {
      expect(screen.getByText('Samsung Galaxy A55')).toBeTruthy();
      expect(screen.getByText('ETB 45000.00')).toBeTruthy();
      expect(screen.getByText('In Stock')).toBeTruthy();
    });
  });
});
