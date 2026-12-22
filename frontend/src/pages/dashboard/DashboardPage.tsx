import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../../store/auth.store';
import { reportsService } from '../../services/reports.service';
import { StatCard } from '../../components/ui/StatCard';

function fmt(v: unknown) { return v ? String(v) : '0'; }

export function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => reportsService.getDashboard(),
  });

  const kpis = (data?.data as Record<string, Record<string,unknown>>)?.kpis ?? {};

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-gray-900">
          Good day, {user?.firstName} 👋
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          EIMS — Electronics Inventory Management System
        </p>
      </div>

      {isLoading ? (
        <div className="text-sm text-gray-400">Loading dashboard data…</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard label="Retail Revenue" value={`$${parseFloat(fmt(kpis.retailRevenue)).toFixed(2)}`} sub={`${fmt(kpis.retailSaleCount)} sales`} color="blue" />
            <StatCard label="Wholesale Revenue" value={`$${parseFloat(fmt(kpis.wholesaleRevenue)).toFixed(2)}`} sub={`${fmt(kpis.wholesaleInvoiceCount)} invoices`} color="green" />
            <StatCard label="Repair Revenue" value={`$${parseFloat(fmt(kpis.repairRevenue)).toFixed(2)}`} sub={`${fmt(kpis.repairInvoiceCount)} invoices`} color="blue" />
            <StatCard label="Total Revenue" value={`$${parseFloat(fmt(kpis.totalRevenue)).toFixed(2)}`} color="green" />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard label="Open Repair Jobs" value={fmt(kpis.openRepairJobs)} color="amber" />
            <StatCard label="Low Stock Items" value={fmt(kpis.lowStockItemCount)} color={Number(kpis.lowStockItemCount) > 0 ? 'red' : 'green'} />
            <StatCard label="Overdue Invoices" value={fmt(kpis.overdueInvoiceCount)} sub={`$${parseFloat(fmt(kpis.overdueOutstanding)).toFixed(2)} outstanding`} color={Number(kpis.overdueInvoiceCount) > 0 ? 'red' : 'gray'} />
            <StatCard label="Active Customers" value={fmt(kpis.activeCustomers)} color="gray" />
          </div>
        </>
      )}

      <div className="mt-6 rounded-xl border border-gray-200 bg-white p-5">
        <div className="mb-3 text-sm font-semibold text-gray-700">Your account</div>
        <div className="text-sm text-gray-600">{user?.email}</div>
        <div className="mt-3 flex flex-wrap gap-2">
          {user?.roles.map((role) => (
            <span key={role} className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700">{role}</span>
          ))}
        </div>
        <div className="mt-2 text-xs text-gray-400">{user?.permissions.length ?? 0} permissions</div>
      </div>
    </div>
  );
}
