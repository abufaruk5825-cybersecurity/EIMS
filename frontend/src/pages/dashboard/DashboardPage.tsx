import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../../store/auth.store';
import { reportsService } from '../../services/reports.service';
import { branchesService } from '../../services/branches.service';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { formatCurrency, formatCurrencyBreakdown } from '../../utils/currency';

interface DashboardResponse {
  period?: { from: string; to: string };
  scope?: { type: 'global' | 'branch'; branchIds: string[] | 'all' };
  visibleKpis?: string[];
  kpis?: Record<string, string | number | boolean | null | Record<string, string>>;
}

function fmtMoney(v: unknown, byCurrency?: unknown): string {
  if (byCurrency && typeof byCurrency === 'object' && Object.keys(byCurrency).length > 0) {
    return formatCurrencyBreakdown(byCurrency as Record<string, string>, v as string | number | null);
  }
  if (v === null) {
    return 'Multiple currencies (see breakdown)';
  }
  return formatCurrency(v as string | number | null | undefined, null);
}

function fmtCount(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const canReports = hasPermission('reports:read');
  const canBranches = hasPermission('branches:read');
  const canSales = hasPermission('sales:read');
  const canWholesale = hasPermission('wholesale:read');
  const canRepair = hasPermission('repair:read');
  const canInventory = hasPermission('inventory:read');
  const canProducts = hasPermission('products:read');
  const canCustomers = hasPermission('customers:read');
  const canFinance = hasPermission('reports:finance');

  const [branchId, setBranchId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data: branchesData } = useQuery({
    queryKey: ['branches'],
    queryFn: branchesService.getBranches,
    enabled: canBranches,
  });

  const authorizedBranches = branchesData?.data ?? [];

  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', branchId, from, to],
    queryFn: () =>
      reportsService.getDashboard({
        branchId: branchId || undefined,
        from: from || undefined,
        to: to || undefined,
      }),
    enabled: canReports,
  });

  const payload = (data?.data ?? {}) as DashboardResponse;
  const kpis = payload.kpis ?? {};
  const isGlobalScope = user?.isGlobalScope ?? false;
  const hasNoBranchAssignment =
    !isGlobalScope && (user?.assignedBranchIds?.length ?? 0) === 0;

  // Build KPI cards dynamically from BOTH user permissions AND backend response
  const hasKpi = (key: string) => Object.prototype.hasOwnProperty.call(kpis, key);

  const kpiCards: Array<{
    key: string;
    label: string;
    value: string | number;
    sub?: string;
    color: 'blue' | 'green' | 'amber' | 'red' | 'gray';
    numericValue: number;
  }> = [];

  if (canSales && hasKpi('retailRevenue')) {
    const rev = kpis.retailRevenue === null ? 0 : parseFloat(String(kpis.retailRevenue ?? '0'));
    const cnt = fmtCount(kpis.retailSaleCount);
    kpiCards.push({
      key: 'retailRevenue',
      label: 'Retail Revenue',
      value: fmtMoney(kpis.retailRevenue, kpis.retailRevenueByCurrency),
      sub: `${cnt} sale${cnt === 1 ? '' : 's'}`,
      color: 'blue',
      numericValue: rev + cnt,
    });
  }

  if (canWholesale && hasKpi('wholesaleRevenue')) {
    const rev = kpis.wholesaleRevenue === null ? 0 : parseFloat(String(kpis.wholesaleRevenue ?? '0'));
    const cnt = fmtCount(kpis.wholesaleInvoiceCount);
    kpiCards.push({
      key: 'wholesaleRevenue',
      label: 'Wholesale Revenue',
      value: fmtMoney(kpis.wholesaleRevenue, kpis.wholesaleRevenueByCurrency),
      sub: `${cnt} invoice${cnt === 1 ? '' : 's'}`,
      color: 'green',
      numericValue: rev + cnt,
    });
  }

  if (canRepair && hasKpi('repairRevenue')) {
    const rev = kpis.repairRevenue === null ? 0 : parseFloat(String(kpis.repairRevenue ?? '0'));
    const cnt = fmtCount(kpis.repairInvoiceCount);
    kpiCards.push({
      key: 'repairRevenue',
      label: 'Repair Revenue',
      value: fmtMoney(kpis.repairRevenue, kpis.repairRevenueByCurrency),
      sub: `${cnt} invoice${cnt === 1 ? '' : 's'}`,
      color: 'blue',
      numericValue: rev + cnt,
    });
  }

  if ((canFinance || (canSales && canWholesale && canRepair)) && hasKpi('totalRevenue')) {
    const total = kpis.totalRevenue === null ? 0 : parseFloat(String(kpis.totalRevenue ?? '0'));
    const hasCurrencyMap =
      Boolean(
        kpis.totalRevenueByCurrency &&
          typeof kpis.totalRevenueByCurrency === 'object' &&
          Object.keys(kpis.totalRevenueByCurrency).length > 0,
      );
    kpiCards.push({
      key: 'totalRevenue',
      label: 'Total Revenue',
      value: fmtMoney(kpis.totalRevenue, kpis.totalRevenueByCurrency),
      sub: isGlobalScope ? 'All authorized channels' : 'Assigned branch scope',
      color: 'green',
      numericValue: total + (hasCurrencyMap ? 1 : 0),
    });
  }

  if (canRepair && hasKpi('openRepairJobs')) {
    const open = fmtCount(kpis.openRepairJobs);
    kpiCards.push({
      key: 'openRepairJobs',
      label: 'Open Repair Jobs',
      value: open,
      sub: 'Active service queue',
      color: open > 0 ? 'amber' : 'gray',
      numericValue: open,
    });
  }

  if (canInventory && hasKpi('lowStockItemCount')) {
    const low = fmtCount(kpis.lowStockItemCount);
    kpiCards.push({
      key: 'lowStockItemCount',
      label: 'Low Stock Items',
      value: low,
      sub: low > 0 ? 'At or below reorder point' : 'All tracked stock healthy',
      color: low > 0 ? 'red' : 'green',
      numericValue: low,
    });
  }

  if (canFinance && hasKpi('overdueInvoiceCount')) {
    const cnt = fmtCount(kpis.overdueInvoiceCount);
    const out = kpis.overdueOutstanding === null ? 0 : parseFloat(String(kpis.overdueOutstanding ?? '0'));
    kpiCards.push({
      key: 'overdueInvoiceCount',
      label: 'Overdue Invoices',
      value: cnt,
      sub: `${fmtMoney(kpis.overdueOutstanding, kpis.overdueOutstandingByCurrency)} outstanding`,
      color: cnt > 0 ? 'red' : 'gray',
      numericValue: cnt + out,
    });
  }

  if (canProducts && hasKpi('activeProductVariants')) {
    const cnt = fmtCount(kpis.activeProductVariants);
    kpiCards.push({
      key: 'activeProductVariants',
      label: 'Active Variants',
      value: cnt,
      sub: 'Sellable SKUs in catalog',
      color: 'gray',
      numericValue: cnt,
    });
  }

  if (canCustomers && hasKpi('activeCustomers')) {
    const cnt = fmtCount(kpis.activeCustomers);
    kpiCards.push({
      key: 'activeCustomers',
      label: 'Active Customers',
      value: cnt,
      sub: 'Excluding walk-in',
      color: 'gray',
      numericValue: cnt,
    });
  }

  const allKpisZero =
    !isLoading &&
    !error &&
    kpiCards.length > 0 &&
    kpiCards.every((c) => c.numericValue === 0);

  // Role-relevant Quick Actions filtered strictly by actual permissions
  const quickActions = [
    { label: 'Retail POS', to: '/app/pos', desc: 'Process direct customer sales', icon: '🛒', perm: 'sales:create' },
    { label: 'Sales History', to: '/app/pos/sales', desc: 'View receipts, voids & returns', icon: '🧾', perm: 'sales:read' },
    { label: 'Wholesale', to: '/app/wholesale', desc: 'Quotations, bulk orders & invoices', icon: '📦', perm: 'wholesale:read' },
    { label: 'Repair & Service', to: '/app/repair', desc: 'Job cards, diagnosis & parts', icon: '🔧', perm: 'repair:read' },
    { label: 'Stock Overview', to: '/app/inventory', desc: 'Balances & movement ledger', icon: '📊', perm: 'inventory:read' },
    { label: 'Stock Counts', to: '/app/inventory/counts', desc: 'Run physical stocktakes', icon: '📋', perm: 'inventory:count' },
    { label: 'Purchase Orders', to: '/app/purchasing', desc: 'Order & receive supplier stock', icon: '🛍', perm: 'purchasing:read' },
    { label: 'Suppliers', to: '/app/suppliers', desc: 'Manage supplier accounts', icon: '🏭', perm: 'suppliers:read' },
    { label: 'Products', to: '/app/products', desc: 'Catalog, images, SKUs & barcodes', icon: '📱', perm: 'products:read' },
    { label: 'Customers', to: '/app/customers', desc: 'Manage customer profiles & credit', icon: '👤', perm: 'customers:read' },
    { label: 'Sales Reports', to: '/app/reports/sales', desc: 'Detailed channel analytics', icon: '📈', perm: 'reports:read' },
    { label: 'Audit Log', to: '/app/reports/audit', desc: 'Review immutable system events', icon: '🔍', perm: 'reports:audit' },
    { label: 'Users & Roles', to: '/app/admin/users', desc: 'Staff accounts & RBAC roles', icon: '👥', perm: 'users:read' },
    { label: 'Settings', to: '/app/admin/settings', desc: 'Branches, warehouses & tax rates', icon: '⚙', perm: 'settings:read' },
  ].filter((a) => hasPermission(a.perm));

  const scopeLabel = isGlobalScope
    ? 'Global Scope (All Branches)'
    : authorizedBranches.length > 0
      ? `Branch Scope (${authorizedBranches.length} assigned)`
      : 'No Branches Assigned';

  return (
    <div>
      <PageHeader
        title={`Good day, ${user?.firstName ?? 'Team'}`}
        subtitle="Role-aware workspace — live metrics and actions reflect your assigned permissions"
        action={
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
              isGlobalScope
                ? 'bg-blue-100 text-blue-700'
                : authorizedBranches.length > 0
                  ? 'bg-cyan-100 text-cyan-700'
                  : 'bg-amber-100 text-amber-800'
            }`}
          >
            {scopeLabel}
          </span>
        }
      />

      {canReports && (
        <div className="mb-5 flex flex-wrap items-end gap-3">
          {canBranches && authorizedBranches.length > 0 && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-600">Branch</label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
              >
                <option value="">
                  {isGlobalScope ? 'All branches' : 'All assigned branches'}
                </option>
                {authorizedBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600">From</label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600">To</label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
          </div>
          {(branchId || from || to) && (
            <button
              type="button"
              onClick={() => {
                setBranchId('');
                setFrom('');
                setTo('');
              }}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Unable to load live dashboard metrics: {error.message}
        </div>
      )}

      {hasNoBranchAssignment && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Your account does not currently have any branch assignments. Branch-specific operational metrics are empty until an administrator assigns your branch.
        </div>
      )}

      {!canReports ? (
        <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50/50 p-5 text-sm text-blue-900">
          <div className="font-semibold">Operational Workspace</div>
          <p className="mt-1 text-blue-700">
            Summary KPI reports require the <span className="font-mono text-xs">reports:read</span> permission. Use the authorized quick actions below to perform your daily tasks.
          </p>
        </div>
      ) : isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-gray-200 bg-white" />
          ))}
        </div>
      ) : kpiCards.length === 0 ? (
        <div className="mb-6 rounded-xl border border-dashed border-gray-300 bg-white p-5 text-sm text-gray-600">
          No KPI cards match your current module permissions. Contact an administrator if you need access to additional modules.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {kpiCards.map((card) => (
              <StatCard
                key={card.key}
                label={card.label}
                value={card.value}
                sub={card.sub}
                color={card.color}
              />
            ))}
          </div>

          {allKpisZero && (
            <div className="mt-5 rounded-xl border border-dashed border-gray-300 bg-white p-5 text-sm">
              <div className="font-semibold text-gray-800">No business activity recorded yet</div>
              <p className="mt-1 text-gray-500">
                All figures above are live PostgreSQL values (0.00 / 0). Use the quick actions below to start recording real business operations.
              </p>
            </div>
          )}
        </>
      )}

      {quickActions.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-3 text-sm font-semibold text-gray-700">Quick Actions</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {quickActions.map((qa) => (
              <Link
                key={qa.to}
                to={qa.to}
                className="flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-4 transition-colors hover:border-blue-400 hover:bg-blue-50/40"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-base">
                  {qa.icon}
                </span>
                <div>
                  <div className="text-sm font-semibold text-gray-900">{qa.label}</div>
                  <div className="text-xs text-gray-500">{qa.desc}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 rounded-xl border border-gray-200 bg-white p-5">
        <div className="mb-2 text-sm font-semibold text-gray-700">Signed-in Account</div>
        <div className="text-sm text-gray-600">{user?.email}</div>
        <div className="mt-3 flex flex-wrap gap-2">
          {user?.roles.map((role) => (
            <span
              key={role}
              className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700"
            >
              {role}
            </span>
          ))}
        </div>
        <div className="mt-2 text-xs text-gray-400">
          {user?.permissions.length ?? 0} assigned permissions · {scopeLabel}
        </div>
      </div>
    </div>
  );
}
