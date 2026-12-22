import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { salesService } from '../../services/sales.service';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { statusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

export function SalesPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['sales', from, to],
    queryFn: () => salesService.getSales({ from: from || undefined, to: to || undefined, limit: 50 }),
  });

  const rows = data?.data ?? [];
  const totalRevenue = rows.reduce((s, r) => s + parseFloat(r.total), 0);

  return (
    <div>
      <PageHeader title="Retail Sales" subtitle="Completed POS transactions, returns and voids" />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-gray-600">From</label>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-gray-600">To</label>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500" />
        </div>
        {(from || to) && <Button size="sm" variant="secondary" onClick={() => { setFrom(''); setTo(''); }}>Clear</Button>}
        <div className="ml-auto rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm">
          <span className="text-gray-500">Total revenue:</span>
          <span className="ml-2 font-bold text-blue-600">${totalRevenue.toFixed(2)}</span>
        </div>
      </div>
      <DataTable
        columns={[
          { key: 'receiptNumber', header: 'Receipt', render: (s) => <span className="font-mono text-xs">{s.receiptNumber}</span> },
          { key: 'customer', header: 'Customer', render: (s) => s.customer?.name ?? <span className="text-gray-400">Walk-in</span> },
          { key: 'cashier', header: 'Cashier', render: (s) => `${s.cashier.firstName} ${s.cashier.lastName}` },
          { key: 'items', header: 'Items', render: (s) => s._count?.items ?? '—', className: 'text-center' },
          { key: 'total', header: 'Total', render: (s) => `$${parseFloat(s.total).toFixed(2)}`, className: 'text-right font-semibold' },
          { key: 'completedAt', header: 'Date', render: (s) => new Date(s.completedAt).toLocaleString() },
          { key: 'status', header: 'Status', render: (s) => statusBadge(s.status) },
        ]}
        data={rows}
        keyFn={(s) => s.id}
        loading={isLoading}
        emptyMessage="No sales in this period. Use the POS to record a sale."
      />
    </div>
  );
}
