import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { repairService } from '../../services/repair.service';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { statusBadge } from '../../components/ui/Badge';
import { StatCard } from '../../components/ui/StatCard';

export function RepairPage() {
  const [statusFilter, setStatusFilter] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['repair-jobs', statusFilter],
    queryFn: () => repairService.getJobs({ status: statusFilter || undefined, limit: 50 }),
  });

  const rows = data?.data ?? [];
  const openCount = rows.filter((r) => !['COLLECTED', 'CANCELLED'].includes(r.status)).length;
  const readyCount = rows.filter((r) => r.status === 'READY_FOR_COLLECTION').length;
  const inRepairCount = rows.filter((r) => r.status === 'IN_REPAIR').length;

  const statuses = ['', 'INTAKE_RECEIVED', 'AWAITING_DIAGNOSIS', 'AWAITING_CUSTOMER_APPROVAL', 'CUSTOMER_APPROVED', 'PARTS_RESERVED', 'IN_REPAIR', 'QUALITY_CHECK', 'READY_FOR_COLLECTION', 'COLLECTED', 'CANCELLED'];

  return (
    <div>
      <PageHeader title="Repair & Service" subtitle="Device intake, diagnosis, parts and invoicing" />
      <div className="mb-4 grid grid-cols-3 gap-4">
        <StatCard label="Open Jobs" value={openCount} color="blue" />
        <StatCard label="In Repair" value={inRepairCount} color="amber" />
        <StatCard label="Ready for Collection" value={readyCount} color="green" />
      </div>
      <div className="mb-4">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500">
          <option value="">All statuses</option>
          {statuses.filter(Boolean).map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
        </select>
      </div>
      <DataTable
        columns={[
          { key: 'jobNumber', header: 'Job #', render: (j) => <span className="font-mono text-xs font-semibold">{j.jobNumber}</span> },
          { key: 'customer', header: 'Customer', render: (j) => <div><div className="font-medium">{j.customer.name}</div><div className="text-xs text-gray-400">{j.customer.phone || ''}</div></div> },
          { key: 'device', header: 'Device', render: (j) => <span>{j.deviceBrand} {j.deviceModel}</span> },
          { key: 'technician', header: 'Technician', render: (j) => j.technician ? `${j.technician.firstName} ${j.technician.lastName}` : <span className="text-gray-400">Unassigned</span> },
          { key: 'estimate', header: 'Estimate', render: (j) => `$${parseFloat(j.estimatedTotal).toFixed(2)}`, className: 'text-right' },
          { key: 'intakeAt', header: 'Intake', render: (j) => new Date(j.intakeAt).toLocaleDateString() },
          { key: 'status', header: 'Status', render: (j) => statusBadge(j.status) },
        ]}
        data={rows}
        keyFn={(j) => j.id}
        loading={isLoading}
        emptyMessage="No repair jobs. Create a job card when a device comes in."
      />
    </div>
  );
}
