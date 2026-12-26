import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { repairService, RepairJob } from '../../services/repair.service';
import { customersService } from '../../services/customers.service';
import { branchesService } from '../../services/branches.service';
import { usersService } from '../../services/users.service';
import { productsService } from '../../services/products.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Badge, statusBadge } from '../../components/ui/Badge';
import { StatCard } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';
import { CURRENCY_OPTIONS, SupportedCurrency, formatCurrency } from '../../utils/currency';

const NEXT_STATUS: Record<string, string[]> = {
  INTAKE_RECEIVED: ['AWAITING_DIAGNOSIS', 'CANCELLED'],
  AWAITING_DIAGNOSIS: ['IN_REPAIR', 'CANCELLED'],
  CUSTOMER_APPROVED: ['IN_REPAIR'],
  CUSTOMER_DECLINED: ['CANCELLED'],
  PARTS_RESERVED: ['IN_REPAIR', 'CANCELLED'],
  IN_REPAIR: ['QUALITY_CHECK'],
  QUALITY_CHECK: ['READY_FOR_COLLECTION', 'IN_REPAIR'],
};

export function RepairPage() {
  const qc = useQueryClient();
  const canCreate = useAuthStore((s) => s.hasPermission('repair:create'));
  const canEdit = useAuthStore((s) => s.hasPermission('repair:edit'));
  const canDiagnose = useAuthStore((s) => s.hasPermission('repair:diagnose'));
  const canParts = useAuthStore((s) => s.hasPermission('repair:parts'));
  const canStatus = useAuthStore((s) => s.hasPermission('repair:status'));
  const canInvoice = useAuthStore((s) => s.hasPermission('repair:invoice'));
  const canPay = useAuthStore((s) => s.hasPermission('repair:pay'));
  const canClose = useAuthStore((s) => s.hasPermission('repair:close'));

  const [statusFilter, setStatusFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create form
  const [customerId, setCustomerId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [jobCurrency, setJobCurrency] = useState<SupportedCurrency>('ETB');
  const [deviceBrand, setDeviceBrand] = useState('');
  const [deviceModel, setDeviceModel] = useState('');
  const [deviceSerial, setDeviceSerial] = useState('');
  const [reportedFault, setReportedFault] = useState('');

  // Detail action states
  const [techId, setTechId] = useState('');
  const [diagNotes, setDiagNotes] = useState('');
  const [labourCharge, setLabourCharge] = useState('0.00');
  const [partVariantId, setPartVariantId] = useState('');
  const [partWarehouseId, setPartWarehouseId] = useState('');
  const [partQty, setPartQty] = useState('1');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('CASH');
  const [warrantyExpiresAt, setWarrantyExpiresAt] = useState('');
  const [warrantyResult, setWarrantyResult] = useState<{
    warrantyStatus: string;
    isUnderWarranty: boolean;
    warrantyExpiresAt?: string | null;
    collectedAt?: string | null;
  } | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['repair-jobs', statusFilter],
    queryFn: () => repairService.getJobs({ status: statusFilter || undefined, limit: 50 }),
  });
  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: ['repair-detail', selectedId],
    queryFn: () => repairService.getJob(selectedId!),
    enabled: !!selectedId,
  });
  const { data: customersData } = useQuery({
    queryKey: ['customers-repair'],
    queryFn: () => customersService.getAll({ limit: 100 }),
    enabled: showCreate,
  });
  const { data: branchesData } = useQuery({
    queryKey: ['branches'],
    queryFn: branchesService.getBranches,
    enabled: showCreate,
  });
  const { data: usersData } = useQuery({
    queryKey: ['users-tech'],
    queryFn: () => usersService.getUsers({ limit: 100 }),
    enabled: !!selectedId && canEdit,
  });
  const { data: variantsData } = useQuery({
    queryKey: ['pos-variants'],
    queryFn: () => productsService.getVariants({ limit: 100 }),
    enabled: !!selectedId && canParts,
  });
  const { data: warehousesData } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => branchesService.getWarehouses(),
    enabled: !!selectedId && canParts,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['repair-jobs'] });
    qc.invalidateQueries({ queryKey: ['repair-detail'] });
    qc.invalidateQueries({ queryKey: ['inventory'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      repairService.createJob({
        customerId,
        branchId,
        currency: jobCurrency,
        deviceBrand: deviceBrand.trim(),
        deviceModel: deviceModel.trim(),
        deviceSerial: deviceSerial.trim() || undefined,
        reportedFault: reportedFault.trim(),
      }),
    onSuccess: (res) => {
      setActionError(null);
      setShowCreate(false);
      setDeviceBrand('');
      setDeviceModel('');
      setDeviceSerial('');
      setReportedFault('');
      invalidate();
      setSelectedId(res.data.id);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const assignMutation = useMutation({
    mutationFn: () => repairService.assignTechnician(selectedId!, techId),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });
  const diagMutation = useMutation({
    mutationFn: () => repairService.recordDiagnosis(selectedId!, { diagnosisNotes: diagNotes.trim(), labourCharge: labourCharge.trim() }),
    onSuccess: () => { setActionError(null); setDiagNotes(''); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });
  const approveMutation = useMutation({
    mutationFn: (decision: 'APPROVED' | 'DECLINED') => repairService.customerApproval(selectedId!, decision),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });
  const reservePartMutation = useMutation({
    mutationFn: () => repairService.reserveParts(selectedId!, { warehouseId: partWarehouseId, parts: [{ variantId: partVariantId, quantity: partQty }] }),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });
  const consumePartMutation = useMutation({
    mutationFn: () => repairService.consumeParts(selectedId!, { warehouseId: partWarehouseId, parts: [{ variantId: partVariantId, quantity: partQty }] }),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });
  const statusMutation = useMutation({
    mutationFn: (status: string) => repairService.updateStatus(selectedId!, status),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });
  const invoiceMutation = useMutation({
    mutationFn: () => repairService.createInvoice(selectedId!),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });
  const payMutation = useMutation({
    mutationFn: (invoiceId: string) => repairService.recordPayment(selectedId!, invoiceId, { method: payMethod, amount: payAmount.trim() }),
    onSuccess: () => { setActionError(null); setPayAmount(''); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });
  const closeMutation = useMutation({
    mutationFn: () =>
      repairService.closeJob(selectedId!, {
        warrantyExpiresAt: warrantyExpiresAt ? new Date(`${warrantyExpiresAt}T23:59:59.999Z`).toISOString() : undefined,
      }),
    onSuccess: () => {
      setActionError(null);
      setWarrantyExpiresAt('');
      setWarrantyResult(null);
      invalidate();
    },
    onError: (err: Error) => setActionError(err.message),
  });
  const warrantyMutation = useMutation({
    mutationFn: (jobId: string) => repairService.checkWarranty(jobId),
    onSuccess: (res) => {
      setActionError(null);
      setWarrantyResult(res.data);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const rows: RepairJob[] = data?.data ?? [];
  const detail = detailData?.data;
  const openCount = rows.filter((r) => !['COLLECTED', 'CANCELLED'].includes(r.status)).length;
  const readyCount = rows.filter((r) => r.status === 'READY_FOR_COLLECTION').length;
  const inRepairCount = rows.filter((r) => r.status === 'IN_REPAIR').length;

  const statuses = ['', 'INTAKE_RECEIVED', 'AWAITING_DIAGNOSIS', 'AWAITING_CUSTOMER_APPROVAL', 'CUSTOMER_APPROVED', 'CUSTOMER_DECLINED', 'PARTS_RESERVED', 'IN_REPAIR', 'QUALITY_CHECK', 'READY_FOR_COLLECTION', 'COLLECTED', 'CANCELLED'];

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || !branchId) { setActionError('Select both customer and branch'); return; }
    if (!deviceBrand.trim() || !deviceModel.trim()) { setActionError('Device brand and model are required'); return; }
    if (reportedFault.trim().length < 5) { setActionError('Reported fault must be at least 5 characters'); return; }
    setActionError(null);
    createMutation.mutate();
  };

  return (
    <div>
      <PageHeader
        title="Repair & Service"
        subtitle="Device intake, diagnosis, parts and invoicing"
        action={canCreate ? <Button onClick={() => { setActionError(null); setShowCreate(true); }}>+ New Repair Job</Button> : undefined}
      />

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load repair jobs: {error.message}
        </div>
      )}

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Open Jobs" value={openCount} color="blue" />
        <StatCard label="In Repair" value={inRepairCount} color="amber" />
        <StatCard label="Ready for Collection" value={readyCount} color="green" />
      </div>

      <div className="mb-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">All statuses</option>
          {statuses.filter(Boolean).map((s) => (
            <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
          ))}
        </select>
      </div>

      <DataTable<RepairJob>
        columns={[
          { key: 'jobNumber', header: 'Job #', render: (j) => <span className="font-mono text-xs font-semibold">{j.jobNumber}</span> },
          { key: 'customer', header: 'Customer', render: (j) => <div><div className="font-medium">{j.customer.name}</div><div className="text-xs text-gray-400">{j.customer.phone || ''}</div></div> },
          { key: 'device', header: 'Device', render: (j) => <span>{j.deviceBrand} {j.deviceModel}</span> },
          { key: 'technician', header: 'Technician', render: (j) => (j.technician ? `${j.technician.firstName} ${j.technician.lastName}` : <span className="text-gray-400">Unassigned</span>) },
          { key: 'estimate', header: 'Estimate', render: (j) => formatCurrency(j.estimatedTotal, j.currency), className: 'text-right' },
          { key: 'intakeAt', header: 'Intake', render: (j) => new Date(j.intakeAt).toLocaleDateString() },
          { key: 'status', header: 'Status', render: (j) => statusBadge(j.status) },
          {
            key: 'actions',
            header: '',
            className: 'text-right',
            render: (j) => (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setActionError(null);
                  setWarrantyResult(null);
                  setWarrantyExpiresAt('');
                  setTechId(j.technician?.id ?? '');
                  setSelectedId(j.id);
                }}
              >
                Manage
              </Button>
            ),
          },
        ]}
        data={rows}
        keyFn={(j) => j.id}
        loading={isLoading}
        emptyIcon="🔧"
        emptyTitle="No repair jobs yet"
        emptyMessage="Create a repair job card when a customer brings in a device for diagnosis or service."
        emptyAction={
          canCreate ? (
            <Button size="sm" onClick={() => { setActionError(null); setShowCreate(true); }}>
              + New Repair Job
            </Button>
          ) : undefined
        }
      />

      {/* Create Job Modal */}
      <Modal open={showCreate} title="New Repair Job Card" onClose={() => setShowCreate(false)} size="lg">
        <form onSubmit={handleCreate} noValidate className="space-y-4">
          {actionError && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</div>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Select
              label="Customer"
              required
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              options={[
                { value: '', label: 'Select customer' },
                ...(customersData?.data ?? []).map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
            <Select
              label="Branch"
              required
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              options={[
                { value: '', label: 'Select branch' },
                ...(branchesData?.data ?? []).map((b) => ({ value: b.id, label: b.name })),
              ]}
            />
            <Select
              label="Billing Currency"
              required
              value={jobCurrency}
              onChange={(e) => setJobCurrency(e.target.value as SupportedCurrency)}
              options={CURRENCY_OPTIONS}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input label="Device Brand" required value={deviceBrand} onChange={(e) => setDeviceBrand(e.target.value)} placeholder="e.g. Samsung" />
            <Input label="Device Model" required value={deviceModel} onChange={(e) => setDeviceModel(e.target.value)} placeholder="e.g. Galaxy S24" />
            <Input label="Serial / IMEI" value={deviceSerial} onChange={(e) => setDeviceSerial(e.target.value)} placeholder="Optional" />
          </div>
          <Input label="Reported Fault" required value={reportedFault} onChange={(e) => setReportedFault(e.target.value)} placeholder="Describe the issue (min 5 characters)" />
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending}>Create Job Card</Button>
          </div>
        </form>
      </Modal>

      {/* Manage Job Modal */}
      <Modal open={!!selectedId} title={detail ? `Repair Job — ${detail.jobNumber}` : 'Repair Job'} onClose={() => setSelectedId(null)} size="lg">
        {detailLoading || !detail ? (
          <div className="py-8 text-center text-sm text-gray-400">Loading job card…</div>
        ) : (
          <div className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 p-3 text-sm">
              <div>
                <div className="font-semibold text-gray-900">{detail.deviceBrand} {detail.deviceModel}</div>
                <div className="text-xs text-gray-500">Customer: {detail.customer.name} · Fault: {detail.reportedFault}</div>
              </div>
              {statusBadge(detail.status)}
            </div>

            {actionError && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</div>}

            {/* Assign Technician */}
            {canEdit && !['COLLECTED', 'CANCELLED'].includes(detail.status) && (
              <div className="flex flex-col gap-2 rounded-lg border border-gray-200 p-3 sm:flex-row sm:items-end">
                <Select
                  label="Assign Technician"
                  value={techId}
                  onChange={(e) => setTechId(e.target.value)}
                  options={[
                    { value: '', label: 'Select technician' },
                    ...(usersData?.data ?? []).map((u) => ({ value: u.id, label: `${u.firstName} ${u.lastName}` })),
                  ]}
                />
                <Button size="sm" disabled={!techId} loading={assignMutation.isPending} onClick={() => assignMutation.mutate()}>
                  Assign
                </Button>
              </div>
            )}

            {/* Diagnosis */}
            {canDiagnose && ['INTAKE_RECEIVED', 'AWAITING_DIAGNOSIS'].includes(detail.status) && (
              <div className="space-y-2 rounded-lg border border-gray-200 p-3">
                <div className="text-xs font-bold uppercase text-gray-500">Record Diagnosis</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <Input label="Diagnosis Notes" value={diagNotes} onChange={(e) => setDiagNotes(e.target.value)} placeholder="Min 5 characters" />
                  </div>
                  <Input label="Labour Charge" type="number" step="0.01" min="0" value={labourCharge} onChange={(e) => setLabourCharge(e.target.value)} />
                </div>
                <Button
                  size="sm"
                  loading={diagMutation.isPending}
                  onClick={() => {
                    if (diagNotes.trim().length < 5) { setActionError('Diagnosis notes must be at least 5 characters'); return; }
                    diagMutation.mutate();
                  }}
                >
                  Save Diagnosis &amp; Request Approval
                </Button>
              </div>
            )}

            {/* Customer Approval */}
            {canEdit && detail.status === 'AWAITING_CUSTOMER_APPROVAL' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
                <span className="font-medium text-amber-800">Awaiting customer approval of estimate (${parseFloat(detail.estimatedTotal).toFixed(2)})</span>
                <div className="flex gap-2">
                  <Button size="sm" loading={approveMutation.isPending} onClick={() => approveMutation.mutate('APPROVED')}>Approve</Button>
                  <Button size="sm" variant="danger" loading={approveMutation.isPending} onClick={() => approveMutation.mutate('DECLINED')}>Decline</Button>
                </div>
              </div>
            )}

            {/* Parts Reserve / Consume */}
            {canParts && ['CUSTOMER_APPROVED', 'PARTS_RESERVED', 'IN_REPAIR'].includes(detail.status) && (
              <div className="space-y-2 rounded-lg border border-gray-200 p-3">
                <div className="text-xs font-bold uppercase text-gray-500">Spare Parts</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Select
                    label="Part Variant"
                    value={partVariantId}
                    onChange={(e) => setPartVariantId(e.target.value)}
                    options={[
                      { value: '', label: 'Select part' },
                      ...(variantsData?.data ?? []).map((v) => ({ value: v.id, label: `${v.sku} — ${v.product.name}` })),
                    ]}
                  />
                  <Select
                    label="Warehouse"
                    value={partWarehouseId}
                    onChange={(e) => setPartWarehouseId(e.target.value)}
                    options={[
                      { value: '', label: 'Select warehouse' },
                      ...(warehousesData?.data ?? []).map((w) => ({ value: w.id, label: w.name })),
                    ]}
                  />
                  <Input label="Qty" type="number" min="1" step="1" value={partQty} onChange={(e) => setPartQty(e.target.value)} />
                </div>
                <div className="flex gap-2">
                  {['CUSTOMER_APPROVED', 'PARTS_RESERVED'].includes(detail.status) && (
                    <Button size="sm" variant="secondary" disabled={!partVariantId || !partWarehouseId} loading={reservePartMutation.isPending} onClick={() => reservePartMutation.mutate()}>
                      Reserve Part
                    </Button>
                  )}
                  {['PARTS_RESERVED', 'IN_REPAIR'].includes(detail.status) && (
                    <Button size="sm" disabled={!partVariantId || !partWarehouseId} loading={consumePartMutation.isPending} onClick={() => consumePartMutation.mutate()}>
                      Consume Part
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Status Transitions */}
            {canStatus && (NEXT_STATUS[detail.status] ?? []).length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 p-3">
                <span className="mr-2 text-xs font-bold uppercase text-gray-500">Advance Status:</span>
                {(NEXT_STATUS[detail.status] ?? []).map((next) => (
                  <Button
                    key={next}
                    size="sm"
                    variant={next === 'CANCELLED' ? 'danger' : 'secondary'}
                    loading={statusMutation.isPending}
                    onClick={() => statusMutation.mutate(next)}
                  >
                    {next.replace(/_/g, ' ')}
                  </Button>
                ))}
              </div>
            )}

            {/* Parts History (Reservations, Releases & Consumption) */}
            {(detail.parts ?? []).length > 0 && (
              <div className="space-y-2 rounded-lg border border-gray-200 p-3">
                <div className="text-xs font-bold uppercase text-gray-500">
                  Parts Movement History ({detail.parts?.length ?? 0})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-50 text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-2 py-1.5 text-left">Part / SKU</th>
                        <th className="px-2 py-1.5 text-left">Type</th>
                        <th className="px-2 py-1.5 text-right">Qty</th>
                        <th className="px-2 py-1.5 text-right">Unit Cost</th>
                        <th className="px-2 py-1.5 text-right">Recorded</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detail.parts ?? []).map((pt) => (
                        <tr key={pt.id} className="border-t border-gray-100">
                          <td className="px-2 py-1.5">
                            <span className="font-mono font-semibold">{pt.variant?.sku ?? pt.variantId}</span>
                            {pt.variant?.product?.name ? ` — ${pt.variant.product.name}` : ''}
                          </td>
                          <td className="px-2 py-1.5">
                            <Badge
                              label={pt.movementType.replace(/_/g, ' ')}
                              color={
                                pt.movementType === 'RESERVATION'
                                  ? 'cyan'
                                  : pt.movementType === 'RESERVATION_RELEASE'
                                    ? 'amber'
                                    : 'green'
                              }
                            />
                          </td>
                          <td className="px-2 py-1.5 text-right">{parseFloat(pt.quantity).toFixed(2)}</td>
                          <td className="px-2 py-1.5 text-right">{formatCurrency(pt.unitCostSnapshot, pt.unitCostCurrency)}</td>
                          <td className="px-2 py-1.5 text-right text-gray-500">
                            {new Date(pt.recordedAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Warranty Check */}
            <div className="space-y-2 rounded-lg border border-gray-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase text-gray-500">Warranty Verification</div>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={warrantyMutation.isPending}
                  onClick={() => warrantyMutation.mutate(detail.id)}
                >
                  Check Warranty
                </Button>
              </div>
              {warrantyResult && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 p-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-gray-600">Status:</span>
                    <Badge
                      label={warrantyResult.warrantyStatus.replace(/_/g, ' ')}
                      color={
                        warrantyResult.warrantyStatus === 'ACTIVE'
                          ? 'green'
                          : warrantyResult.warrantyStatus === 'EXPIRED'
                            ? 'red'
                            : 'gray'
                      }
                    />
                  </div>
                  <div className="text-gray-600">
                    {warrantyResult.warrantyExpiresAt
                      ? `Expires: ${new Date(warrantyResult.warrantyExpiresAt).toLocaleDateString()}`
                      : 'No warranty expiration date recorded.'}
                  </div>
                </div>
              )}
            </div>

            {/* Invoice & Payment & Close */}
            {detail.status === 'READY_FOR_COLLECTION' && (
              <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
                <div className="text-xs font-bold uppercase text-blue-700">Billing &amp; Collection</div>
                {(detail.invoices ?? []).length === 0 ? (
                  canInvoice && (
                    <Button size="sm" loading={invoiceMutation.isPending} onClick={() => invoiceMutation.mutate()}>
                      Generate Repair Invoice
                    </Button>
                  )
                ) : (
                  (detail.invoices ?? []).map((inv) => {
                    const rem = parseFloat(inv.total) - parseFloat(inv.paidAmount);
                    return (
                      <div key={inv.id} className="space-y-2 rounded-lg bg-white p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold">{inv.invoiceNumber}</span>
                          {statusBadge(inv.status)}
                        </div>
                        <div>Total: <strong>{formatCurrency(inv.total, inv.currency ?? detail.currency)}</strong> · Paid: {formatCurrency(inv.paidAmount, inv.currency ?? detail.currency)} · Due: <strong>{formatCurrency(rem, inv.currency ?? detail.currency)}</strong></div>
                        {inv.status !== 'PAID' && canPay && (
                          <div className="flex flex-wrap items-end gap-2">
                            <Select
                              label="Method"
                              value={payMethod}
                              onChange={(e) => setPayMethod(e.target.value)}
                              options={[{ value: 'CASH', label: 'Cash' }, { value: 'CARD', label: 'Card' }, { value: 'BANK_TRANSFER', label: 'Bank Transfer' }, { value: 'MOBILE_MONEY', label: 'Mobile Money' }]}
                            />
                            <Input label="Amount" type="number" step="0.01" min="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder={rem.toFixed(2)} />
                            <Button size="sm" loading={payMutation.isPending} onClick={() => { if (!payAmount) { setActionError('Enter payment amount'); return; } payMutation.mutate(inv.id); }}>
                              Pay
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                {canClose && (detail.invoices ?? []).length > 0 && (detail.invoices ?? []).every((i) => i.status === 'PAID') && (
                  <div className="flex flex-col gap-2 border-t border-blue-100 pt-3 sm:flex-row sm:items-end">
                    <Input
                      label="Warranty expiry date (optional)"
                      type="date"
                      value={warrantyExpiresAt}
                      onChange={(e) => setWarrantyExpiresAt(e.target.value)}
                    />
                    <Button size="sm" loading={closeMutation.isPending} onClick={() => closeMutation.mutate()}>
                      Close &amp; Mark Collected
                    </Button>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setSelectedId(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
