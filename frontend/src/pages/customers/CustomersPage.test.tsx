import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CustomersPage } from './CustomersPage';
import { useAuthStore } from '../../store/auth.store';
import { customersService } from '../../services/customers.service';

vi.mock('../../services/customers.service', () => ({
  customersService: {
    getAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    archive: vi.fn(),
    updateCredit: vi.fn(),
    upsertCreditLimit: vi.fn(),
  },
}));

const mockedCustomers = vi.mocked(customersService);

function renderCustomers() {
  useAuthStore.getState().setAuth(
    {
      id: 'u-1',
      email: 'admin@eims.local',
      firstName: 'Admin',
      lastName: 'User',
      roles: ['ADMIN'],
      permissions: ['customers:read', 'customers:create', 'customers:edit', 'customers:credit'],
      assignedBranchIds: [],
      isGlobalScope: true,
    },
    'tok',
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CustomersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CustomersPage per-currency credit limits UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedCustomers.getAll.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'c-1',
          name: 'Dual Corp',
          type: 'WHOLESALE',
          priceTier: 'WHOLESALE',
          creditLimit: '10000.0000',
          creditCurrency: 'ETB',
          paymentTermDays: 30,
          creditLimits: [
            { id: 'cl-etb', currency: 'ETB', creditLimit: '50000.0000', paymentTermDays: 30 },
            { id: 'cl-usd', currency: 'USD', creditLimit: '2500.0000', paymentTermDays: 15 },
          ],
          isActive: true,
          isWalkIn: false,
        },
      ],
    });
  });

  it('displays separate ETB and USD credit limits and preserves legacy fields when saving via upsertCreditLimit', async () => {
    mockedCustomers.upsertCreditLimit.mockResolvedValue({
      success: true,
      data: { id: 'cl-usd', currency: 'USD', creditLimit: '3000.00', paymentTermDays: 20 },
    });

    renderCustomers();
    expect(await screen.findByText('ETB 50,000.00 · USD 2,500.00')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Credit Limits' }));
    expect(await screen.findByText(/Legacy credit limit \(preserved\)/)).toBeInTheDocument();

    const usdInput = screen.getByLabelText(/USD Credit limit/i);
    const usdTerms = screen.getByLabelText(/USD Payment terms/i);
    fireEvent.change(usdInput, { target: { value: '3000.00' } });
    fireEvent.change(usdTerms, { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save USD Limit' }));

    await waitFor(() => {
      expect(mockedCustomers.upsertCreditLimit).toHaveBeenCalledWith('c-1', {
        currency: 'USD',
        creditLimit: '3000.00',
        paymentTermDays: 20,
      });
    });
    expect(mockedCustomers.updateCredit).not.toHaveBeenCalled();
    expect(await screen.findByText(/USD credit limit saved/)).toBeInTheDocument();
  });

  it('rejects negative credit limit input before calling the API', async () => {
    renderCustomers();
    fireEvent.click(await screen.findByRole('button', { name: 'Credit Limits' }));

    fireEvent.change(screen.getByLabelText(/ETB Credit limit/i), { target: { value: '-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save ETB Limit' }));

    expect(mockedCustomers.upsertCreditLimit).not.toHaveBeenCalled();
    expect(await screen.findByText(/must be a valid number/i)).toBeInTheDocument();
  });
});
