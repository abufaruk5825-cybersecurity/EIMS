import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SalesReportPage } from './SalesReportPage';
import { useAuthStore } from '../../store/auth.store';
import { reportsService } from '../../services/reports.service';

vi.mock('../../services/reports.service', () => ({
  reportsService: {
    getSalesReport: vi.fn(),
    getWholesaleReport: vi.fn(),
    getRepairReport: vi.fn(),
    getPurchaseReport: vi.fn(),
    getCustomerReport: vi.fn(),
    getSupplierReport: vi.fn(),
    getProfitability: vi.fn(),
    getBalances: vi.fn(),
  },
}));

const mockedReports = vi.mocked(reportsService);

function renderReports() {
  useAuthStore.getState().setAuth(
    {
      id: 'u-admin',
      email: 'admin@eims.local',
      firstName: 'Admin',
      lastName: 'User',
      roles: ['ADMIN'],
      permissions: ['reports:read', 'reports:finance'],
      assignedBranchIds: [],
      isGlobalScope: true,
    },
    'tok',
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <SalesReportPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('SalesReportPage (8 currency-separated report tabs)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedReports.getSalesReport.mockResolvedValue({ success: true, data: { summary: { saleCount: 0 }, data: [] } });
  });

  it('displays currency-separated profitability and balances tabs without combining ETB + USD', async () => {
    mockedReports.getProfitability.mockResolvedValue({
      success: true,
      data: {
        mixedCurrencies: true,
        disclaimer: 'Estimated margin separated by currency.',
        retail: { revenueByCurrency: { ETB: '10000.0000' }, cogsByCurrency: { ETB: '6000.0000' }, grossMarginByCurrency: { ETB: '4000.0000' } },
        wholesale: { revenueByCurrency: { USD: '1000.0000' }, cogsByCurrency: { USD: '600.0000' }, grossMarginByCurrency: { USD: '400.0000' } },
        repair: { revenueByCurrency: {}, partsCostByCurrency: {}, grossMarginByCurrency: {} },
        combined: {
          revenueByCurrency: { ETB: '10000.0000', USD: '1000.0000' },
          cogsByCurrency: { ETB: '6000.0000', USD: '600.0000' },
          grossMarginByCurrency: { ETB: '4000.0000', USD: '400.0000' },
        },
      },
    });
    mockedReports.getBalances.mockResolvedValue({
      success: true,
      data: {
        mixedCurrencies: true,
        netPositionByCurrency: { ETB: '4000.0000', USD: '-500.0000' },
        receivables: { count: 1, outstandingByCurrency: { ETB: '8000.0000' }, items: [] },
        payables: { count: 1, outstandingByCurrency: { USD: '500.0000' }, items: [] },
      },
    });

    renderReports();
    fireEvent.click(screen.getByRole('button', { name: 'profitability' }));
    expect(await screen.findByText('ETB 10,000.00 · USD 1,000.00')).toBeInTheDocument();
    expect(screen.getByText('ETB 4,000.00 · USD 400.00')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'balances' }));
    expect(await screen.findByText('ETB 4,000.00 · USD -500.00')).toBeInTheDocument();
  });
});
