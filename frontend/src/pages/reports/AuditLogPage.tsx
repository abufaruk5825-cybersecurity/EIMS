import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { reportsService } from '../../services/reports.service';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';

interface AuditEntry { id: string; actorEmail: string; action: string; entityType: string; entityId?: string; createdAt: string; }

export function AuditLogPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['audit-log', from, to, action, entityType, page],
    queryFn: () => reportsService.getAuditLog({ from: from || undefined, to: to || undefined, action: action || undefined, entityType: entityType || undefined, page, limit: 50 }),
  });

  const rows = ((data?.data as Record<string,unknown>)?.data ?? []) as AuditEntry[];
  const meta = (data?.data as Record<string,unknown>)?.meta as { total?: number; totalPages?: number } | undefined;

  return (
    <div>
      <PageHeader title="Audit Log" subtitle="Immutable record of all system actions — append-only, no entry can be deleted" />
      <div className="mb-4 flex flex-wrap gap-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-gray-600">From</label>
          <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-gray-600">To</label>
          <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-gray-600">Action contains</label>
          <input value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} placeholder="e.g. SALE_CREATED" className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-gray-600">Entity type</label>
          <input value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }} placeholder="e.g. sale" className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
        </div>
      </div>

      <DataTable<AuditEntry>
        columns={[
          { key: 'createdAt', header: 'Time', render: (e) => new Date(e.createdAt).toLocaleString() },
          { key: 'actorEmail', header: 'Actor', render: (e) => <span className="text-xs">{e.actorEmail}</span> },
          { key: 'action', header: 'Action', render: (e) => <span className="font-mono text-xs font-semibold text-blue-700">{e.action}</span> },
          { key: 'entityType', header: 'Entity', render: (e) => e.entityType },
          { key: 'entityId', header: 'ID', render: (e) => <span className="font-mono text-xs text-gray-400">{e.entityId?.substring(0, 8) ?? '—'}…</span> },
        ]}
        data={rows}
        keyFn={(e) => e.id}
        loading={isLoading}
        emptyMessage="No audit log entries in this period."
      />

      {meta && (meta.totalPages ?? 0) > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-gray-500">
          <span>Total: {meta.total} entries</span>
          <div className="flex gap-2">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded border px-3 py-1 disabled:opacity-40">← Prev</button>
            <span>Page {page} of {meta.totalPages}</span>
            <button disabled={page >= (meta.totalPages ?? 1)} onClick={() => setPage((p) => p + 1)} className="rounded border px-3 py-1 disabled:opacity-40">Next →</button>
          </div>
        </div>
      )}
    </div>
  );
}
