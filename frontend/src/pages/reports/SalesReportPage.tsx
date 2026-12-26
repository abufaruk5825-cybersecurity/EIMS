import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { reportsService } from '../../services/reports.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { DataTable } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { statusBadge } from '../../components/ui/Badge';
import { formatCurrency, formatCurrencyBreakdown } from '../../utils/currency';

type Tab =
  | 'sales'
  | 'wholesale'
  | 'repair'
  | 'purchases'
  | 'customers'
  | 'suppliers'
  | 'profitability'
  | 'balances';

interface ReportPayload {
  summary?: Record<string, string | number | null | boolean | Record<string, string>>;
  data?: Record<string, unknown>[];
}

interface ProfitabilityPayload {
  mixedCurrencies?: boolean;
  hasUnclassifiedCurrency?: boolean;
  disclaimer?: string;
  retail?: { revenueByCurrency?: Record<string, string>; cogsByCurrency?: Record<string, string>; grossMarginByCurrency?: Record<string, string>; unmatchedCostLines?: number };
  wholesale?: { revenueByCurrency?: Record<string, string>; cogsByCurrency?: Record<string, string>; grossMarginByCurrency?: Record<string, string>; missingCostSnapshotLines?: number };
  repair?: { revenueByCurrency?: Record<string, string>; labourByCurrency?: Record<string, string>; partsCostByCurrency?: Record<string, string>; grossMarginByCurrency?: Record<string, string> };
  combined?: { revenueByCurrency?: Record<string, string>; cogsByCurrency?: Record<string, string>; grossMarginByCurrency?: Record<string, string>; grossMarginPctByCurrency?: Record<string, string> };
}

interface BalancesPayload {
  mixedCurrencies?: boolean;
  netPositionByCurrency?: Record<string, string>;
  receivables?: { count?: number; outstandingByCurrency?: Record<string, string>; items?: Record<string, unknown>[] };
  payables?: { count?: number; outstandingByCurrency?: Record<string, string>; items?: Record<string, unknown>[] };
}

export function SalesReportPage() {
  const navigate = useNavigate();
  const canFinance = useAuthStore((s) => s.hasPermission('reports:finance'));
  const [tab, setTab] = useState<Tab>('sales');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data: salesRpt, isLoading: ls, error: es } = useQuery({
    queryKey: ['rpt-sales', from, to],
    queryFn: () => reportsService.getSalesReport({ from: from || undefined, to: to || undefined, limit: 50 }),
    enabled: tab === 'sales',
  });
  const { data: wholesaleRpt, isLoading: lw, error: ew } = useQuery({
    queryKey: ['rpt-wholesale', from, to],
    queryFn: () => reportsService.getWholesaleReport({ from: from || undefined, to: to || undefined, limit: 50 }),
    enabled: tab === 'wholesale',
  });
  const { data: repairRpt, isLoading: lr, error: er } = useQuery({
    queryKey: ['rpt-repair', from, to],
    queryFn: () => reportsService.getRepairReport({ from: from || undefined, to: to || undefined, limit: 50 }),
    enabled: tab === 'repair',
  });
  const { data: purchaseRpt, isLoading: lp, error: ep } = useQuery({
    queryKey: ['rpt-purchases', from, to],
    queryFn: () => reportsService.getPurchaseReport({ from: from || undefined, to: to || undefined, limit: 50 }),
    enabled: tab === 'purchases',
  });
  const { data: customerRpt, isLoading: lc, error: ec } = useQuery({
    queryKey: ['rpt-customers'],
    queryFn: () => reportsService.getCustomerReport({ limit: 50 }),
    enabled: tab === 'customers',
  });
  const { data: supplierRpt, isLoading: lsup, error: esup } = useQuery({
    queryKey: ['rpt-suppliers'],
    queryFn: () => reportsService.getSupplierReport({ limit: 50 }),
    enabled: tab === 'suppliers',
  });
  const { data: profitRpt, isLoading: lprof, error: eprof } = useQuery({
    queryKey: ['rpt-profitability', from, to],
    queryFn: () => reportsService.getProfitability({ from: from || undefined, to: to || undefined }),
    enabled: tab === 'profitability' && canFinance,
  });
  const { data: balanceRpt, isLoading: lbal, error: ebal } = useQuery({
    queryKey: ['rpt-balances', from, to],
    queryFn: () => reportsService.getBalances({ from: from || undefined, to: to || undefined }),
    enabled: tab === 'balances' && canFinance,
  });

  const salesPayload = salesRpt?.data as ReportPayload | undefined;
  const wholesalePayload = wholesaleRpt?.data as ReportPayload | undefined;
  const repairPayload = repairRpt?.data as ReportPayload | undefined;
  const purchasePayload = purchaseRpt?.data as ReportPayload | undefined;
  const customerPayload = customerRpt?.data as ReportPayload | undefined;
  const supplierPayload = supplierRpt?.data as ReportPayload | undefined;
  const profitPayload = profitRpt?.data as ProfitabilityPayload | undefined;
  const balancePayload = balanceRpt?.data as BalancesPayload | undefined;

  const activeError =
    tab === 'sales' ? es
      : tab === 'wholesale' ? ew
        : tab === 'repair' ? er
          : tab === 'purchases' ? ep
            : tab === 'customers' ? ec
              : tab === 'suppliers' ? esup
                : tab === 'profitability' ? eprof
                  : ebal;

  const tabs: Tab[] = [
    'sales',
    'wholesale',
    'repair',
    'purchases',
    'customers',
    'suppliers',
    ...(canFinance ? (['profitability', 'balances'] as Tab[]) : []),
  ];

  return (
    <div>
      <PageHeader title="Reports & Analytics" subtitle="Currency-separated operational and financial reports (ETB, USD, and unclassified kept strictly separate)" />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-gray-600">From</label>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-gray-600">To</label>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
        </div>
        {(from || to) && (
          <Button size="sm" variant="secondary" onClick={() => { setFrom(''); setTo(''); }}>
            Clear
          </Button>
        )}
      </div>

      <div className="mb-5 flex flex-wrap gap-1 rounded-xl border border-gray-200 bg-white p-1">
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium capitalize transition-colors ${
              tab === t ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {activeError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load {tab} report: {activeError.message}
        </div>
      )}

      {tab === 'sales' && (
        <>
          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="Sales Count" value={Number(salesPayload?.summary?.saleCount ?? 0)} color="blue" />
            <StatCard
              label="Total Revenue"
              value={formatCurrencyBreakdown(
                salesPayload?.summary?.revenueByCurrency as Record<string, string> | undefined,
                salesPayload?.summary?.totalRevenue as string | number | undefined,
              )}
              color="green"
            />
            <StatCard
              label="Discount Total"
              value={formatCurrencyBreakdown(
                salesPayload?.summary?.discountByCurrency as Record<string, string> | undefined,
                salesPayload?.summary?.totalDiscount as string | number | undefined,
              )}
              color="gray"
              sub="Grouped by transaction currency"
            />
          </div>
          <DataTable
            columns={[
              { key: 'receipt', header: 'Receipt', render: (r) => <span className="font-mono text-xs">{String(r.receiptNumber ?? '')}</span> },
              { key: 'customer', header: 'Customer', render: (r) => (r.customer as { name?: string } | null)?.name ?? 'Walk-in' },
              { key: 'total', header: 'Total', className: 'text-right font-semibold', render: (r) => formatCurrency(String(r.total ?? '0'), (r.currency as string | null) ?? null) },
              { key: 'margin', header: 'Est. Margin', className: 'text-right', render: (r) => formatCurrency(String(r.grossMarginEstimate ?? '0'), (r.currency as string | null) ?? null) },
              { key: 'date', header: 'Completed', render: (r) => (r.completedAt ? new Date(String(r.completedAt)).toLocaleString() : '—') },
            ]}
            data={salesPayload?.data ?? []}
            keyFn={(r) => String(r.id)}
            loading={ls}
            emptyIcon="📈"
            emptyTitle="No retail sales in this range"
            emptyMessage="Totals reflect real PostgreSQL sales records. Complete a sale in Retail POS to see revenue data."
            emptyAction={<Button size="sm" variant="secondary" onClick={() => navigate('/app/pos')}>Open Retail POS</Button>}
          />
        </>
      )}

      {tab === 'wholesale' && (
        <>
          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Invoices" value={Number(wholesalePayload?.summary?.invoiceCount ?? 0)} color="blue" />
            <StatCard
              label="Total Invoiced"
              value={formatCurrencyBreakdown(
                wholesalePayload?.summary?.invoicedByCurrency as Record<string, string> | undefined,
                wholesalePayload?.summary?.totalInvoiced as string | number | undefined,
              )}
              color="green"
            />
            <StatCard
              label="Payments Received"
              value={formatCurrencyBreakdown(
                wholesalePayload?.summary?.paidByCurrency as Record<string, string> | undefined,
                wholesalePayload?.summary?.totalPaid as string | number | undefined,
              )}
              color="blue"
            />
            <StatCard
              label="Outstanding"
              value={formatCurrencyBreakdown(
                wholesalePayload?.summary?.outstandingByCurrency as Record<string, string> | undefined,
                wholesalePayload?.summary?.totalOutstanding as string | number | undefined,
              )}
              color="amber"
            />
            <StatCard
              label="Credit Notes"
              value={formatCurrencyBreakdown(
                wholesalePayload?.summary?.creditNotesByCurrency as Record<string, string> | undefined,
                wholesalePayload?.summary?.totalCreditNotes as string | number | undefined,
              )}
              color="gray"
              sub={`${Number(wholesalePayload?.summary?.creditNoteCount ?? 0)} issued`}
            />
          </div>
          <DataTable
            columns={[
              { key: 'inv', header: 'Invoice #', render: (r) => <span className="font-mono text-xs">{String(r.invoiceNumber ?? '')}</span> },
              { key: 'customer', header: 'Customer', render: (r) => ((r.order as { customer?: { name?: string } })?.customer?.name) ?? '—' },
              { key: 'total', header: 'Total', className: 'text-right font-semibold', render: (r) => formatCurrency(String(r.total ?? '0'), (r.currency as string | null) ?? null) },
              { key: 'paid', header: 'Paid', className: 'text-right', render: (r) => formatCurrency(String(r.paidAmount ?? '0'), (r.currency as string | null) ?? null) },
              { key: 'status', header: 'Status', render: (r) => statusBadge(String(r.status ?? '')) },
            ]}
            data={wholesalePayload?.data ?? []}
            keyFn={(r) => String(r.id)}
            loading={lw}
            emptyIcon="📦"
            emptyTitle="No wholesale invoices in this range"
            emptyMessage="Fulfill a wholesale sales order to generate invoices and track receivables."
            emptyAction={<Button size="sm" variant="secondary" onClick={() => navigate('/app/wholesale')}>Go to Wholesale</Button>}
          />
        </>
      )}

      {tab === 'repair' && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard label="Jobs" value={Number(repairPayload?.summary?.jobCount ?? 0)} color="blue" />
            <StatCard
              label="Invoiced"
              value={formatCurrencyBreakdown(
                (repairPayload?.summary?.invoicedByCurrency ?? repairPayload?.summary?.revenueByCurrency) as Record<string, string> | undefined,
                repairPayload?.summary?.totalRevenue as string | number | undefined,
              )}
              color="green"
            />
            <StatCard
              label="Payments"
              value={formatCurrencyBreakdown(
                repairPayload?.summary?.paidByCurrency as Record<string, string> | undefined,
                repairPayload?.summary?.totalPaid as string | number | undefined,
              )}
              color="blue"
            />
            <StatCard
              label="Outstanding"
              value={formatCurrencyBreakdown(
                repairPayload?.summary?.outstandingByCurrency as Record<string, string> | undefined,
                repairPayload?.summary?.totalOutstanding as string | number | undefined,
              )}
              color="amber"
            />
            <StatCard
              label="Labour"
              value={formatCurrencyBreakdown(
                repairPayload?.summary?.labourByCurrency as Record<string, string> | undefined,
                repairPayload?.summary?.totalLabour as string | number | undefined,
              )}
              color="blue"
            />
            <StatCard
              label="Parts Cost"
              value={formatCurrencyBreakdown(
                repairPayload?.summary?.partsCostByCurrency as Record<string, string> | undefined,
                repairPayload?.summary?.totalPartsCost as string | number | undefined,
              )}
              color="gray"
            />
          </div>
          <DataTable
            columns={[
              { key: 'job', header: 'Job #', render: (r) => <span className="font-mono text-xs">{String(r.jobNumber ?? '')}</span> },
              { key: 'device', header: 'Device', render: (r) => `${String(r.deviceBrand ?? '')} ${String(r.deviceModel ?? '')}` },
              { key: 'labour', header: 'Labour', className: 'text-right', render: (r) => formatCurrency(String(r.labourCharge ?? '0'), (r.currency as string | null) ?? null) },
              { key: 'parts', header: 'Parts Cost', className: 'text-right', render: (r) => formatCurrency(String(r.partsConsumedCost ?? '0'), (r.currency as string | null) ?? null) },
              { key: 'invoiced', header: 'Invoiced', className: 'text-right font-semibold', render: (r) => formatCurrency(String(r.invoiceTotal ?? '0'), (r.currency as string | null) ?? null) },
              { key: 'status', header: 'Status', render: (r) => statusBadge(String(r.status ?? '')) },
            ]}
            data={repairPayload?.data ?? []}
            keyFn={(r) => String(r.id)}
            loading={lr}
            emptyIcon="🔧"
            emptyTitle="No repair jobs in this range"
            emptyMessage="Open and invoice repair job cards to analyze labour and parts cost."
            emptyAction={<Button size="sm" variant="secondary" onClick={() => navigate('/app/repair')}>Go to Repair &amp; Service</Button>}
          />
        </>
      )}

      {tab === 'purchases' && (
        <>
          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="Purchase Orders" value={Number(purchasePayload?.summary?.poCount ?? 0)} color="blue" />
            <StatCard
              label="Committed Spend"
              value={formatCurrencyBreakdown(purchasePayload?.summary?.committedByCurrency as Record<string, string> | undefined, purchasePayload?.summary?.totalCommitted as string | number | null)}
              color="amber"
              sub="Grouped by PO currency"
            />
            <StatCard
              label="Received Value"
              value={formatCurrencyBreakdown(purchasePayload?.summary?.receivedByCurrency as Record<string, string> | undefined, purchasePayload?.summary?.totalReceived as string | number | null)}
              color="green"
              sub="Grouped by receipt/PO currency"
            />
          </div>
          <DataTable
            columns={[
              { key: 'po', header: 'PO #', render: (r) => <span className="font-mono text-xs">{String(r.poNumber ?? '')}</span> },
              { key: 'supplier', header: 'Supplier', render: (r) => (r.supplier as { name?: string } | null)?.name ?? '—' },
              { key: 'committed', header: 'Committed', className: 'text-right font-semibold', render: (r) => formatCurrencyBreakdown(r.committedSpendByCurrency as Record<string, string> | undefined, r.committedSpend as string | undefined) },
              { key: 'received', header: 'Received', className: 'text-right', render: (r) => formatCurrencyBreakdown(r.receivedValueByCurrency as Record<string, string> | undefined, r.receivedValue as string | undefined) },
              { key: 'status', header: 'Status', render: (r) => statusBadge(String(r.status ?? '')) },
            ]}
            data={purchasePayload?.data ?? []}
            keyFn={(r) => String(r.id)}
            loading={lp}
            emptyIcon="🛍"
            emptyTitle="No purchase orders in this range"
            emptyMessage="Create purchase orders to monitor committed and received supplier spend."
            emptyAction={<Button size="sm" variant="secondary" onClick={() => navigate('/app/purchasing')}>Go to Purchase Orders</Button>}
          />
        </>
      )}

      {tab === 'customers' && (
        <DataTable
          columns={[
            { key: 'name', header: 'Customer', render: (r) => <span className="font-medium">{String(r.name ?? '')}</span> },
            { key: 'type', header: 'Type', render: (r) => String(r.type ?? '') },
            { key: 'retail', header: 'Retail Revenue', className: 'text-right', render: (r) => formatCurrencyBreakdown(r.retailRevenueByCurrency as Record<string, string> | undefined, r.totalRetailRevenue as string | null) },
            { key: 'wsOut', header: 'Wholesale Outstanding', className: 'text-right font-semibold', render: (r) => formatCurrencyBreakdown(r.wholesaleOutstandingByCurrency as Record<string, string> | undefined, r.wholesaleOutstanding as string | null) },
            {
              key: 'limits',
              header: 'Credit Limits',
              className: 'text-right text-xs',
              render: (r) => {
                const list = (r.creditLimits as Array<{ currency: string; creditLimit: string }> | undefined) ?? [];
                return list.length > 0
                  ? list.map((cl) => formatCurrency(cl.creditLimit, cl.currency)).join(' · ')
                  : formatCurrency(String(r.creditLimit ?? '0'), (r.creditCurrency as string | null) ?? null);
              },
            },
          ]}
          data={customerPayload?.data ?? []}
          keyFn={(r) => String(r.id)}
          loading={lc}
          emptyIcon="👤"
          emptyTitle="No customers found"
          emptyMessage="Register customers to track currency-separated revenue and credit balances."
          emptyAction={<Button size="sm" variant="secondary" onClick={() => navigate('/app/customers')}>Go to Customers</Button>}
        />
      )}

      {tab === 'suppliers' && (
        <>
          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <StatCard label="Active Suppliers" value={Number(supplierPayload?.summary?.supplierCount ?? 0)} color="blue" />
            <StatCard
              label="Total Outstanding Payables"
              value={formatCurrencyBreakdown(supplierPayload?.summary?.outstandingPayablesByCurrency as Record<string, string> | undefined, supplierPayload?.summary?.totalOutstandingPayables as string | number | null)}
              color="amber"
              sub="ETB, USD, and unclassified separated"
            />
          </div>
          <DataTable
            columns={[
              { key: 'name', header: 'Supplier', render: (r) => <span className="font-medium">{String(r.name ?? '')}</span> },
              { key: 'pos', header: 'POs', className: 'text-center', render: (r) => Number(r.poCount ?? 0) },
              { key: 'invoices', header: 'Invoices', className: 'text-center', render: (r) => Number(r.invoiceCount ?? 0) },
              { key: 'payables', header: 'Outstanding Payables', className: 'text-right font-semibold', render: (r) => formatCurrencyBreakdown(r.outstandingPayablesByCurrency as Record<string, string> | undefined, r.outstandingPayables as string | null) },
            ]}
            data={supplierPayload?.data ?? []}
            keyFn={(r) => String(r.id)}
            loading={lsup}
            emptyIcon="🏭"
            emptyTitle="No suppliers found"
            emptyMessage="Add suppliers to monitor purchase orders and currency-separated payables."
            emptyAction={<Button size="sm" variant="secondary" onClick={() => navigate('/app/suppliers')}>Go to Suppliers</Button>}
          />
        </>
      )}

      {tab === 'profitability' && canFinance && (
        <div className="space-y-4">
          {lprof ? (
            <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-400">Loading profitability…</div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <StatCard label="Combined Revenue" value={formatCurrencyBreakdown(profitPayload?.combined?.revenueByCurrency)} color="green" sub="Separated by currency" />
                <StatCard label="Combined COGS" value={formatCurrencyBreakdown(profitPayload?.combined?.cogsByCurrency)} color="amber" sub="Matched currency only" />
                <StatCard label="Gross Margin (Est.)" value={formatCurrencyBreakdown(profitPayload?.combined?.grossMarginByCurrency)} color="blue" sub="Never mixes ETB + USD" />
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-gray-200 bg-white p-4 text-sm">
                  <div className="mb-2 font-semibold text-gray-900">Retail</div>
                  <div>Revenue: {formatCurrencyBreakdown(profitPayload?.retail?.revenueByCurrency)}</div>
                  <div>COGS: {formatCurrencyBreakdown(profitPayload?.retail?.cogsByCurrency)}</div>
                  <div>Margin: {formatCurrencyBreakdown(profitPayload?.retail?.grossMarginByCurrency)}</div>
                  {Number(profitPayload?.retail?.unmatchedCostLines ?? 0) > 0 && (
                    <div className="mt-1 text-xs text-amber-700">{profitPayload?.retail?.unmatchedCostLines} cross-currency cost line(s) excluded</div>
                  )}
                </div>
                <div className="rounded-xl border border-gray-200 bg-white p-4 text-sm">
                  <div className="mb-2 font-semibold text-gray-900">Wholesale</div>
                  <div>Revenue: {formatCurrencyBreakdown(profitPayload?.wholesale?.revenueByCurrency)}</div>
                  <div>COGS: {formatCurrencyBreakdown(profitPayload?.wholesale?.cogsByCurrency)}</div>
                  <div>Margin: {formatCurrencyBreakdown(profitPayload?.wholesale?.grossMarginByCurrency)}</div>
                  {Number(profitPayload?.wholesale?.missingCostSnapshotLines ?? 0) > 0 && (
                    <div className="mt-1 text-xs text-amber-700">{profitPayload?.wholesale?.missingCostSnapshotLines} legacy line(s) without cost snapshot</div>
                  )}
                </div>
                <div className="rounded-xl border border-gray-200 bg-white p-4 text-sm">
                  <div className="mb-2 font-semibold text-gray-900">Repair &amp; Service</div>
                  <div>Revenue: {formatCurrencyBreakdown(profitPayload?.repair?.revenueByCurrency)}</div>
                  <div>Parts Cost: {formatCurrencyBreakdown(profitPayload?.repair?.partsCostByCurrency)}</div>
                  <div>Margin: {formatCurrencyBreakdown(profitPayload?.repair?.grossMarginByCurrency)}</div>
                </div>
              </div>
              {profitPayload?.disclaimer && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
                  {profitPayload.disclaimer}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'balances' && canFinance && (
        <div className="space-y-5">
          {lbal ? (
            <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-400">Loading balances…</div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <StatCard label="Receivables Outstanding" value={formatCurrencyBreakdown(balancePayload?.receivables?.outstandingByCurrency)} color="green" sub={`${Number(balancePayload?.receivables?.count ?? 0)} open invoices`} />
                <StatCard label="Payables Outstanding" value={formatCurrencyBreakdown(balancePayload?.payables?.outstandingByCurrency)} color="amber" sub={`${Number(balancePayload?.payables?.count ?? 0)} open supplier bills`} />
                <StatCard label="Net Position" value={formatCurrencyBreakdown(balancePayload?.netPositionByCurrency)} color="blue" sub="Receivables − Payables per currency" />
              </div>
              <DataTable
                columns={[
                  { key: 'inv', header: 'Wholesale Invoice', render: (r) => <span className="font-mono text-xs">{String(r.invoiceNumber ?? '')}</span> },
                  { key: 'customer', header: 'Customer', render: (r) => String(r.customer ?? '') },
                  { key: 'outstanding', header: 'Outstanding', className: 'text-right font-semibold', render: (r) => formatCurrency(String(r.outstanding ?? '0'), (r.currency as string | null) ?? null) },
                  { key: 'status', header: 'Status', render: (r) => statusBadge(String(r.status ?? '')) },
                ]}
                data={balancePayload?.receivables?.items ?? []}
                keyFn={(r) => String(r.invoiceNumber)}
                loading={false}
                emptyIcon="📥"
                emptyTitle="No open receivables"
                emptyMessage="All wholesale invoices are settled."
              />
              <DataTable
                columns={[
                  { key: 'ref', header: 'Supplier Invoice', render: (r) => <span className="font-mono text-xs">{String(r.invoiceRef ?? '')}</span> },
                  { key: 'supplier', header: 'Supplier', render: (r) => String(r.supplier ?? '') },
                  { key: 'outstanding', header: 'Outstanding', className: 'text-right font-semibold', render: (r) => formatCurrency(String(r.outstanding ?? '0'), (r.currency as string | null) ?? null) },
                  { key: 'status', header: 'Status', render: (r) => statusBadge(String(r.status ?? '')) },
                ]}
                data={balancePayload?.payables?.items ?? []}
                keyFn={(r) => String(r.invoiceRef)}
                loading={false}
                emptyIcon="📤"
                emptyTitle="No open payables"
                emptyMessage="No unpaid supplier invoices found."
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
