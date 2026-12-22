import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { wholesaleService } from '../../services/wholesale.service';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { statusBadge } from '../../components/ui/Badge';

type Tab = 'quotations' | 'orders' | 'invoices' | 'receivables';

export function WholesalePage() {
  const [tab, setTab] = useState<Tab>('quotations');

  const { data: quotations, isLoading: lq } = useQuery({ queryKey: ['quotations'], queryFn: () => wholesaleService.getQuotations({ limit: 50 }), enabled: tab === 'quotations' });
  const { data: orders, isLoading: lo } = useQuery({ queryKey: ['orders'], queryFn: () => wholesaleService.getOrders({ limit: 50 }), enabled: tab === 'orders' });
  const { data: invoices, isLoading: li } = useQuery({ queryKey: ['w-invoices'], queryFn: () => wholesaleService.getInvoices({ limit: 50 }), enabled: tab === 'invoices' });
  const { data: receivables, isLoading: lr } = useQuery({ queryKey: ['receivables'], queryFn: () => wholesaleService.getReceivables({ limit: 50 }), enabled: tab === 'receivables' });

  const tabs: { key: Tab; label: string }[] = [{ key: 'quotations', label: 'Quotations' }, { key: 'orders', label: 'Sales Orders' }, { key: 'invoices', label: 'Invoices' }, { key: 'receivables', label: 'Receivables' }];

  return (
    <div>
      <PageHeader title="Wholesale" subtitle="Quotations, sales orders, invoices and receivables" />
      <div className="mb-5 flex gap-1 rounded-xl border border-gray-200 bg-white p-1 w-fit">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${tab === t.key ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'quotations' && (
        <DataTable
          columns={[
            { key: 'ref', header: 'Reference', render: (q) => <span className="font-mono text-xs">{q.quotationRef}</span> },
            { key: 'customer', header: 'Customer', render: (q) => q.customer.name },
            { key: 'items', header: 'Items', render: (q) => q._count?.items ?? '—', className: 'text-center' },
            { key: 'total', header: 'Total', render: (q) => `$${parseFloat(q.total).toFixed(2)}`, className: 'text-right font-semibold' },
            { key: 'validUntil', header: 'Valid Until', render: (q) => q.validUntil ? new Date(q.validUntil).toLocaleDateString() : '—' },
            { key: 'createdAt', header: 'Created', render: (q) => new Date(q.createdAt).toLocaleDateString() },
            { key: 'status', header: 'Status', render: (q) => statusBadge(q.status) },
          ]}
          data={quotations?.data ?? []}
          keyFn={(q) => q.id}
          loading={lq}
          emptyMessage="No quotations yet."
        />
      )}

      {tab === 'orders' && (
        <DataTable
          columns={[
            { key: 'ref', header: 'Order Ref', render: (o) => <span className="font-mono text-xs">{o.orderRef}</span> },
            { key: 'customer', header: 'Customer', render: (o) => o.customer.name },
            { key: 'total', header: 'Total', render: (o) => `$${parseFloat(o.total).toFixed(2)}`, className: 'text-right font-semibold' },
            { key: 'terms', header: 'Terms', render: (o) => `Net ${o.paymentTermDays}` },
            { key: 'createdAt', header: 'Created', render: (o) => new Date(o.createdAt).toLocaleDateString() },
            { key: 'status', header: 'Status', render: (o) => statusBadge(o.status) },
          ]}
          data={orders?.data ?? []}
          keyFn={(o) => o.id}
          loading={lo}
          emptyMessage="No orders yet."
        />
      )}

      {tab === 'invoices' && (
        <DataTable
          columns={[
            { key: 'inv', header: 'Invoice', render: (i) => <span className="font-mono text-xs">{i.invoiceNumber}</span> },
            { key: 'customer', header: 'Customer', render: (i) => i.order.customer.name },
            { key: 'total', header: 'Total', render: (i) => `$${parseFloat(i.total).toFixed(2)}`, className: 'text-right font-semibold' },
            { key: 'paid', header: 'Paid', render: (i) => `$${parseFloat(i.paidAmount).toFixed(2)}`, className: 'text-right' },
            { key: 'outstanding', header: 'Outstanding', render: (i) => `$${(parseFloat(i.total) - parseFloat(i.paidAmount)).toFixed(2)}`, className: 'text-right font-semibold text-amber-600' },
            { key: 'dueDate', header: 'Due', render: (i) => i.dueDate ? new Date(i.dueDate).toLocaleDateString() : '—' },
            { key: 'status', header: 'Status', render: (i) => statusBadge(i.status) },
          ]}
          data={invoices?.data ?? []}
          keyFn={(i) => i.id}
          loading={li}
          emptyMessage="No invoices yet."
        />
      )}

      {tab === 'receivables' && (
        <DataTable
          columns={[
            { key: 'inv', header: 'Invoice', render: (i) => <span className="font-mono text-xs">{i.invoiceNumber}</span> },
            { key: 'customer', header: 'Customer', render: (i) => i.order.customer.name },
            { key: 'outstanding', header: 'Outstanding', render: (i) => `$${(parseFloat(i.total) - parseFloat(i.paidAmount)).toFixed(2)}`, className: 'text-right font-bold text-red-600' },
            { key: 'dueDate', header: 'Due Date', render: (i) => i.dueDate ? new Date(i.dueDate).toLocaleDateString() : '—' },
            { key: 'status', header: 'Status', render: (i) => statusBadge(i.status) },
          ]}
          data={receivables?.data ?? []}
          keyFn={(i) => i.id}
          loading={lr}
          emptyMessage="No outstanding receivables."
        />
      )}
    </div>
  );
}
