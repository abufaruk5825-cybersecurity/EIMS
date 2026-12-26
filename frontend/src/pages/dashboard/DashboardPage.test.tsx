import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DashboardPage } from './DashboardPage';
import { useAuthStore, AuthUser } from '../../store/auth.store';
import { reportsService } from '../../services/reports.service';
import { branchesService } from '../../services/branches.service';

vi.mock('../../services/reports.service', () => ({
  reportsService: {
    getDashboard: vi.fn(),
  },
}));

vi.mock('../../services/branches.service', () => ({
  branchesService: {
    getBranches: vi.fn(),
  },
}));

const mockedGetDashboard = vi.mocked(reportsService.getDashboard);
const mockedGetBranches = vi.mocked(branchesService.getBranches);

function renderDashboard(user: AuthUser) {
  useAuthStore.getState().setAuth(user, 'test-token');
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DashboardPage (single shared role-aware dashboard)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().clearAuth();
    mockedGetBranches.mockResolvedValue({
      success: true,
      data: [
        { id: 'b-1', name: 'Main Branch', isActive: true, warehouses: [] },
      ],
    });
  });

  it('ADMIN sees global scope, all authorized KPIs, and admin/ops quick actions', async () => {
    mockedGetDashboard.mockResolvedValue({
      success: true,
      data: {
        scope: { type: 'global', branchIds: 'all' },
        kpis: {
          retailRevenue: '1250.0000',
          retailSaleCount: 4,
          wholesaleRevenue: '3000.0000',
          wholesaleInvoiceCount: 1,
          repairRevenue: '450.0000',
          repairInvoiceCount: 2,
          totalRevenue: '4700.0000',
          totalRevenueByCurrency: { ETB: '3200.0000', USD: '1500.0000' },
          openRepairJobs: 1,
          lowStockItemCount: 3,
          overdueInvoiceCount: 1,
          overdueOutstanding: '500.0000',
          activeProductVariants: 18,
          activeCustomers: 9,
        },
      },
    });

    renderDashboard({
      id: 'u-admin',
      email: 'admin@eims.local',
      firstName: 'System',
      lastName: 'Administrator',
      roles: ['ADMIN'],
      permissions: ['*'],
      assignedBranchIds: [],
      isGlobalScope: true,
    });

    expect(screen.getByText('Global Scope (All Branches)')).toBeInTheDocument();
    expect(await screen.findByText('ETB 3,200.00 · USD 1,500.00')).toBeInTheDocument();
    expect(screen.getByText('Retail Revenue')).toBeInTheDocument();
    expect(screen.getByText('Wholesale Revenue')).toBeInTheDocument();
    expect(screen.getByText('Repair Revenue')).toBeInTheDocument();
    expect(screen.getByText('Low Stock Items')).toBeInTheDocument();
    expect(screen.getByText('Overdue Invoices')).toBeInTheDocument();
    expect(screen.getByText('Users & Roles')).toBeInTheDocument();
    expect(screen.getByText('Settings')).toBeInTheDocument();
  });

  it('CASHIER (no reports:read) does NOT call dashboard API and sees only retail actions', async () => {
    renderDashboard({
      id: 'u-cashier',
      email: 'cashier@eims.local',
      firstName: 'Abebe',
      lastName: 'Cashier',
      roles: ['CASHIER'],
      permissions: ['branches:read', 'products:read', 'customers:read', 'inventory:read', 'sales:create', 'sales:read'],
      assignedBranchIds: ['b-1'],
      isGlobalScope: false,
    });

    expect(mockedGetDashboard).not.toHaveBeenCalled();
    expect(screen.getByText('Operational Workspace')).toBeInTheDocument();
    expect(screen.getByText('Retail POS')).toBeInTheDocument();
    expect(screen.getByText('Sales History')).toBeInTheDocument();
    expect(screen.queryByText('Retail Revenue')).not.toBeInTheDocument();
    expect(screen.queryByText('Users & Roles')).not.toBeInTheDocument();
    expect(screen.queryByText('Settings')).not.toBeInTheDocument();
  });

  it('INVENTORY_CONTROLLER sees ONLY inventory/catalog KPIs (never revenue) and empty state when zero', async () => {
    mockedGetDashboard.mockResolvedValue({
      success: true,
      data: {
        scope: { type: 'branch', branchIds: ['b-1'] },
        kpis: {
          lowStockItemCount: 0,
          activeProductVariants: 0,
          // Even if a backend response ever included revenue, UI still enforces permission gating:
          retailRevenue: '99999.0000',
        },
      },
    });

    renderDashboard({
      id: 'u-inv',
      email: 'inv@eims.local',
      firstName: 'Sara',
      lastName: 'Controller',
      roles: ['INVENTORY_CONTROLLER'],
      permissions: ['branches:read', 'products:read', 'suppliers:read', 'inventory:read', 'inventory:count', 'purchasing:read', 'reports:read'],
      assignedBranchIds: ['b-1'],
      isGlobalScope: false,
    });

    expect(await screen.findByText('Low Stock Items')).toBeInTheDocument();
    expect(screen.getByText('Active Variants')).toBeInTheDocument();
    expect(screen.queryByText('Retail Revenue')).not.toBeInTheDocument();
    expect(screen.queryByText('$99999.00')).not.toBeInTheDocument();
    expect(screen.getByText('No business activity recorded yet')).toBeInTheDocument();
    expect(screen.getByText('Stock Overview')).toBeInTheDocument();
    expect(screen.getByText('Stock Counts')).toBeInTheDocument();
    expect(screen.queryByText('Retail POS')).not.toBeInTheDocument();
  });

  it('TECHNICIAN (no reports:read) does NOT call dashboard API and sees repair/inventory actions', async () => {
    renderDashboard({
      id: 'u-tech',
      email: 'tech@eims.local',
      firstName: 'Dawit',
      lastName: 'Tech',
      roles: ['TECHNICIAN'],
      permissions: ['branches:read', 'products:read', 'customers:read', 'inventory:read', 'repair:read', 'repair:diagnose', 'repair:parts', 'repair:status'],
      assignedBranchIds: ['b-1'],
      isGlobalScope: false,
    });

    await waitFor(() => {
      expect(mockedGetDashboard).not.toHaveBeenCalled();
    });
    expect(screen.getByText('Repair & Service')).toBeInTheDocument();
    expect(screen.getByText('Stock Overview')).toBeInTheDocument();
    expect(screen.queryByText('Wholesale')).not.toBeInTheDocument();
    expect(screen.queryByText('Purchase Orders')).not.toBeInTheDocument();
    expect(screen.queryByText('Retail Revenue')).not.toBeInTheDocument();
  });
});
