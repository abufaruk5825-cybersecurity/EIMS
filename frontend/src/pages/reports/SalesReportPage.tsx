import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { reportsService } from '../../services/reports.service';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';

type Tab = 'sales' | 'wholesale' | 'repair';

export function SalesReportPage() {
  const [tab, setTab] = useState<Tab>('sales');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data: salesRpt } = useQuery({ queryKey: ['rpt-sales', from, to], queryFn: () => reportsService.getSalesReport({ from: from || undefined, to: to || undefined, limit: 50 }), enabled: tab === 'sales' });
  const { data: wholesaleRpt } = useQuery({ queryKey: ['rpt-wholesale', from, to], queryFn: () => reportsService.getWholesaleReport({ from: from || undefined, to: to || undefined, limit: 50 }), enabled: tab === 'wholesale' });
  const { data: repairRpt } = useQuery({ queryKey: ['rpt-repair', from, to], queryFn: () => reportsService.getRepairReport({ from: from || undefined, to: to || undefined, limit: 50 }), enabled: tab === 'repair' });

  const salesSummary = (salesRpt?.data as Record<string,unknown>)?.summary as Record<string,string> | undefined;
  const wholesaleSummary = (wholesaleRpt?.data as Record<string,unknown>)?.summary as Record<string,string> | undefined;
  const repairSummary = (repairRpt?.data as Record<string,unknown>)?.summary as Record<string,string> | undefined;

  return (
    <div>
      <PageHeader title="Sales Reports" subtitle="Revenue across all three operations" />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-gray-600">From</label>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-gray-600">To</label>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
        </div>
      </div>
      <div className="mb-5 flex gap-1 rounded-xl border border-gray-200 bg-white p-1 w-fit">
        {(['sales', 'wholesale', 'repair'] as Tab[]).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors capitalize ${tab === t ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}>{t}</button>
        ))}
      </div>

      {tab === 'sales' && salesSummary && (
        <div className="mb-4 grid grid-cols-3 gap-4">
          <StatCard label="Sales Count" value={salesSummary.saleCount} color="blue" />
          <StatCard label="Total Revenue" value={`$${parseFloat(salesSummary.totalRevenue).toFixed(2)}`} color="green" />
          <StatCard label="Gross Margin (est.)" value={`$${parseFloat(salesSummary.grossMarginEstimate).toFixed(2)}`} color="gray" sub="Estimate — costing method pending" />
        </div>
      )}
      {tab === 'wholesale' && wholesaleSummary && (
        <div className="mb-4 grid grid-cols-3 gap-4">
          <StatCard label="Invoices" value={wholesaleSummary.invoiceCount} color="blue" />
          <StatCard label="Total Invoiced" value={`$${parseFloat(wholesaleSummary.totalInvoiced).toFixed(2)}`} color="green" />
          <StatCard label="Outstanding" value={`$${parseFloat(wholesaleSummary.totalOutstanding).toFixed(2)}`} color="amber" />
        </div>
      )}
      {tab === 'repair' && repairSummary && (
        <div className="mb-4 grid grid-cols-4 gap-4">
          <StatCard label="Jobs" value={repairSummary.jobCount} color="blue" />
          <StatCard label="Revenue" value={`$${parseFloat(repairSummary.totalRevenue).toFixed(2)}`} color="green" />
          <StatCard label="Labour" value={`$${parseFloat(repairSummary.totalLabour).toFixed(2)}`} color="blue" />
          <StatCard label="Parts Cost" value={`$${parseFloat(repairSummary.totalPartsCost).toFixed(2)}`} color="gray" />
        </div>
      )}

      {tab === 'sales' && <div className="mt-2 rounded-lg bg-blue-50 p-3 text-xs text-blue-700">Detailed line-item data available in the full report. Gross margin is an estimate using current cost price, not a confirmed costing method.</div>}
    </div>
  );
}
