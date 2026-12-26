import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { purchasingService, PurchaseOrder } from '../../services/purchasing.service';
import { suppliersService } from '../../services/suppliers.service';
import { branchesService } from '../../services/branches.service';
import { productsService } from '../../services/products.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { statusBadge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';
import { formatCurrency } from '../../utils/currency';
import { SupplierInvoicesTab, SupplierReturnsTab } from './PurchasingPayablesSection';

interface DraftLine {
  variantId: string;
  orderedQty: string;
  agreedCost: string;
}

export function PurchasingPage() {
  const qc = useQueryClient();
  const canCreate = useAuthStore((s) => s.hasPermission('purchasing:create'));
  const canApprove = useAuthStore((s) => s.hasPermission('purchasing:approve'));
  const canReceive = useAuthStore((s) => s.hasPermission('purchasing:receive'));

  const [activeTab, setActiveTab] = useState<'orders' | 'invoices' | 'returns'>('orders');
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create form state
  const [supplierId, setSupplierId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [poCurrency, setPoCurrency] = useState<'' | 'ETB' | 'USD'>('');
  const [expectedDate, setExpectedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([{ variantId: '', orderedQty: '1', agreedCost: '0.00' }]);

  // Receive state
  const [receiveWarehouseId, setReceiveWarehouseId] = useState('');
  const [receiveQtyMap, setReceiveQtyMap] = useState<Record<string, string>>({});

  const { data: ordersData, isLoading, error: loadError } = useQuery({
    queryKey: ['purchase-orders', statusFilter],
    queryFn: () => purchasingService.getOrders({ status: statusFilter || undefined, limit: 50 }),
  });
  const { data: suppliersData } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => suppliersService.getAll({ limit: 100 }),
  });
  const { data: branchesData } = useQuery({
    queryKey: ['branches'],
    queryFn: branchesService.getBranches,
  });
  const { data: warehousesData } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => branchesService.getWarehouses(),
  });
  const { data: variantsData } = useQuery({
    queryKey: ['pos-variants'],
    queryFn: () => productsService.getVariants({ limit: 100 }),
  });
  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: ['purchase-order-detail', selectedId],
    queryFn: () => purchasingService.getOrder(selectedId!),
    enabled: !!selectedId,
  });

  const suppliers = suppliersData?.data ?? [];
  const branches = branchesData?.data ?? [];
  const warehouses = warehousesData?.data ?? [];
  const variants = variantsData?.data ?? [];
  const detail = detailData?.data;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    qc.invalidateQueries({ queryKey: ['purchase-order-detail'] });
    qc.invalidateQueries({ queryKey: ['inventory'] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      purchasingService.createOrder({
        supplierId,
        branchId,
        currency: poCurrency === 'ETB' || poCurrency === 'USD' ? poCurrency : undefined,
        expectedDate: expectedDate || undefined,
        notes: notes || undefined,
        items: lines.filter((l) => l.variantId),
      }),
    onSuccess: (res) => {
      invalidate();
      setShowCreate(false);
      setLines([{ variantId: '', orderedQty: '1', agreedCost: '0.00' }]);
      setPoCurrency('');
      setNotes('');
      setExpectedDate('');
      setSelectedId(res.data.id);
    },
  });

  const submitMutation = useMutation({
    mutationFn: (id: string) => purchasingService.submitOrder(id),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => purchasingService.approveOrder(id),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => purchasingService.cancelOrder(id),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });

  const receiveMutation = useMutation({
    mutationFn: (payload: {
      id: string;
      warehouseId: string;
      items: { variantId: string; acceptedQty: string }[];
    }) =>
      purchasingService.receiveOrder(payload.id, {
        warehouseId: payload.warehouseId,
        items: payload.items,
      }),
    onSuccess: () => {
      setActionError(null);
      setReceiveQtyMap({});
      invalidate();
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const openDetail = (po: PurchaseOrder) => {
    setActionError(null);
    setReceiveQtyMap({});
    setReceiveWarehouseId(warehouses[0]?.id ?? '');
    setSelectedId(po.id);
  };

  const handleVariantChange = (index: number, variantId: string) => {
    const v = variants.find((item) => item.id === variantId);
    setLines((prev) =>
      prev.map((l, i) =>
        i === index
          ? { ...l, variantId, agreedCost: v ? parseFloat(String(v.costPrice)).toFixed(2) : l.agreedCost }
          : l,
      ),
    );
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId) { setFormError('Please select a supplier'); return; }
    if (!branchId) { setFormError('Please select a branch'); return; }
    const activeLines = lines.filter((l) => l.variantId);
    if (activeLines.length === 0) { setFormError('Add at least one product variant line'); return; }
    for (const l of activeLines) {
      if (!/^\d+(\.\d{1,4})?$/.test(l.orderedQty) || parseFloat(l.orderedQty) <= 0) {
        setFormError('Each line quantity must be greater than 0');
        return;
      }
      if (!/^\d+(\.\d{1,4})?$/.test(l.agreedCost) || parseFloat(l.agreedCost) < 0) {
        setFormError('Each unit cost must be 0 or greater');
        return;
      }
    }
    setFormError(null);
    createMutation.mutate();
  };

  const handleReceive = () => {
    if (!detail?.items || !receiveWarehouseId) return;
    const rawItems = detail.items.map((item) => {
      const remaining = Math.max(0, parseFloat(item.orderedQty) - parseFloat(item.receivedQty));
      const val = receiveQtyMap[item.variantId] ?? String(remaining);
      return { item, val, remaining };
    });
    for (const r of rawItems) {
      const parsed = parseFloat(r.val || '0');
      if (!Number.isFinite(parsed) || parsed < 0) {
        setActionError('Received quantities cannot be negative.');
        return;
      }
      if (parsed > r.remaining) {
        setActionError(
          `Quantity for ${r.item.variant?.sku ?? r.item.variantId} exceeds remaining (${r.remaining}).`,
        );
        return;
      }
    }
    const items = rawItems
      .filter((r) => parseFloat(r.val || '0') > 0)
      .map((r) => ({ variantId: r.item.variantId, acceptedQty: r.val }));
    if (items.length === 0) {
      setActionError('Enter a positive quantity to receive.');
      return;
    }
    receiveMutation.mutate({ id: detail.id, warehouseId: receiveWarehouseId, items });
  };

  const statuses = ['', 'DRAFT', 'SUBMITTED', 'APPROVED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'];

  return (
    <div>
      <PageHeader
        title="Purchasing & Payables"
        subtitle="Purchase orders, goods receiving, supplier invoices, payments, and returns"
        action={
          activeTab === 'orders' && canCreate ? (
            <Button
              onClick={() => {
                createMutation.reset();
                setSupplierId(suppliers[0]?.id ?? '');
                setBranchId(branches[0]?.id ?? '');
                setShowCreate(true);
              }}
            >
              + New Purchase Order
            </Button>
          ) : undefined
        }
      />

      <div className="mb-5 flex w-fit gap-1 rounded-xl border border-gray-200 bg-white p-1">
        {([
          { id: 'orders', label: 'Purchase Orders' },
          { id: 'invoices', label: 'Supplier Invoices' },
          { id: 'returns', label: 'Supplier Returns' },
        ] as const).map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === t.id ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'invoices' && <SupplierInvoicesTab />}
      {activeTab === 'returns' && <SupplierReturnsTab />}

      {activeTab === 'orders' && loadError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load purchase orders: {loadError.message}
        </div>
      )}

      {activeTab === 'orders' && (
        <>
      <div className="mb-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">All statuses</option>
          {statuses.filter(Boolean).map((s) => (
            <option key={s} value={s}>
              {s.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
      </div>

      <DataTable
        columns={[
          {
            key: 'poNumber',
            header: 'PO #',
            render: (po) => <span className="font-mono text-xs font-semibold">{po.poNumber}</span>,
          },
          { key: 'supplier', header: 'Supplier', render: (po) => po.supplier.name },
          { key: 'branch', header: 'Branch', render: (po) => po.branch.name },
          {
            key: 'items',
            header: 'Lines',
            className: 'text-center',
            render: (po) => po._count?.items ?? 0,
          },
          {
            key: 'total',
            header: 'Total Cost',
            className: 'text-right font-semibold',
            render: (po) => formatCurrency(po.totalAmount ?? '0', po.currency ?? null),
          },
          {
            key: 'createdAt',
            header: 'Created',
            render: (po) => new Date(po.createdAt).toLocaleDateString(),
          },
          { key: 'status', header: 'Status', render: (po) => statusBadge(po.status) },
          {
            key: 'actions',
            header: '',
            className: 'text-right',
            render: (po) => (
              <Button size="sm" variant="secondary" onClick={() => openDetail(po)}>
                View
              </Button>
            ),
          },
        ]}
        data={ordersData?.data ?? []}
        keyFn={(po) => po.id}
        loading={isLoading}
        emptyIcon="🛍"
        emptyTitle="No purchase orders yet"
        emptyMessage="Create a purchase order to replenish inventory from your suppliers."
        emptyAction={
          canCreate ? (
            <Button
              size="sm"
              onClick={() => {
                createMutation.reset();
                setSupplierId(suppliers[0]?.id ?? '');
                setBranchId(branches[0]?.id ?? '');
                setShowCreate(true);
              }}
            >
              + New Purchase Order
            </Button>
          ) : undefined
        }
      />

      {/* Create PO Modal */}
      </>
      )}
      <Modal
        open={showCreate}
        title="New Purchase Order"
        onClose={() => {
          createMutation.reset();
          setFormError(null);
          setShowCreate(false);
        }}
        size="lg"
      >
        <form onSubmit={handleCreateSubmit} noValidate className="space-y-4">
          {(formError || createMutation.error) && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError || createMutation.error?.message}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Supplier"
              required
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              options={[
                { value: '', label: 'Select supplier' },
                ...suppliers.map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
            <Select
              label="Branch"
              required
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              options={[
                { value: '', label: 'Select branch' },
                ...branches.map((b) => ({ value: b.id, label: b.name })),
              ]}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Select
              label="Currency"
              value={poCurrency}
              onChange={(e) => setPoCurrency(e.target.value as '' | 'ETB' | 'USD')}
              options={[
                { value: '', label: 'Not classified' },
                { value: 'ETB', label: 'ETB (Ethiopian Birr)' },
                { value: 'USD', label: 'USD (US Dollar)' },
              ]}
            />
            <Input
              label="Expected Date"
              type="date"
              value={expectedDate}
              onChange={(e) => setExpectedDate(e.target.value)}
            />
            <Input
              label="Notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional delivery note"
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-700">Order Items *</span>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [...prev, { variantId: '', orderedQty: '1', agreedCost: '0.00' }])
                }
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                + Add line
              </button>
            </div>
            <div className="space-y-2">
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 items-center gap-2">
                  <select
                    required
                    value={line.variantId}
                    onChange={(e) => handleVariantChange(idx, e.target.value)}
                    className="col-span-6 rounded-lg border border-gray-300 px-2.5 py-2 text-xs outline-none focus:border-blue-500"
                  >
                    <option value="">Select product variant</option>
                    {variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.sku} — {v.product.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={line.orderedQty}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, orderedQty: e.target.value } : l)),
                      )
                    }
                    placeholder="Qty"
                    className="col-span-2 rounded-lg border border-gray-300 px-2 py-2 text-right text-xs outline-none focus:border-blue-500"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={line.agreedCost}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, agreedCost: e.target.value } : l)),
                      )
                    }
                    placeholder="Cost"
                    className="col-span-3 rounded-lg border border-gray-300 px-2 py-2 text-right text-xs outline-none focus:border-blue-500"
                  />
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-center text-sm text-red-500 hover:text-red-700"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={createMutation.isPending}
              disabled={!supplierId || !branchId || lines.every((l) => !l.variantId)}
            >
              Create Draft PO
            </Button>
          </div>
        </form>
      </Modal>

      {/* PO Detail & Receive Modal */}
      <Modal
        open={!!selectedId}
        title={detail ? `Purchase Order — ${detail.poNumber}` : 'Purchase Order'}
        onClose={() => setSelectedId(null)}
        size="lg"
      >
        {detailLoading || !detail ? (
          <div className="py-8 text-center text-sm text-gray-400">Loading purchase order…</div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div>
                <span className="font-semibold text-gray-900">{detail.supplier.name}</span>
                <span className="mx-2 text-gray-300">·</span>
                <span className="text-gray-600">{detail.branch.name}</span>
                <span className="mx-2 text-gray-300">·</span>
                <span className="text-xs font-medium text-gray-500">
                  {detail.currency ?? 'Currency not classified'}
                </span>
              </div>
              {statusBadge(detail.status)}
            </div>

            {actionError && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</div>
            )}

            <div className="overflow-hidden rounded-lg border border-gray-200">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Item</th>
                    <th className="px-3 py-2 text-right">Ordered</th>
                    <th className="px-3 py-2 text-right">Received</th>
                    <th className="px-3 py-2 text-right">Cost</th>
                    {['APPROVED', 'PARTIALLY_RECEIVED'].includes(detail.status) && canReceive && (
                      <th className="px-3 py-2 text-right">Receive Now</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {(detail.items ?? []).map((item) => {
                    const remaining = Math.max(
                      0,
                      parseFloat(item.orderedQty) - parseFloat(item.receivedQty),
                    );
                    return (
                      <tr key={item.id} className="border-t border-gray-100">
                        <td className="px-3 py-2">
                          <div className="font-mono text-xs">{item.variant?.sku ?? item.variantId}</div>
                          <div className="text-xs text-gray-400">{item.variant?.product.name}</div>
                        </td>
                        <td className="px-3 py-2 text-right">{parseFloat(item.orderedQty).toFixed(0)}</td>
                        <td className="px-3 py-2 text-right">{parseFloat(item.receivedQty).toFixed(0)}</td>
                        <td className="px-3 py-2 text-right">{formatCurrency(item.agreedCost, detail.currency ?? null)}</td>
                        {['APPROVED', 'PARTIALLY_RECEIVED'].includes(detail.status) && canReceive && (
                          <td className="px-3 py-2 text-right">
                            <input
                              type="number"
                              min="0"
                              max={remaining}
                              step="1"
                              value={receiveQtyMap[item.variantId] ?? String(remaining)}
                              onChange={(e) =>
                                setReceiveQtyMap((prev) => ({
                                  ...prev,
                                  [item.variantId]: e.target.value,
                                }))
                              }
                              className="w-20 rounded border border-gray-300 px-2 py-1 text-right text-xs outline-none focus:border-blue-500"
                            />
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {['APPROVED', 'PARTIALLY_RECEIVED'].includes(detail.status) && canReceive && (
              <Select
                label="Receiving Warehouse"
                options={[
                  { value: '', label: 'Select warehouse' },
                  ...warehouses.map((w) => ({
                    value: w.id,
                    label: `${w.branch.name} — ${w.name}`,
                  })),
                ]}
                value={receiveWarehouseId}
                onChange={(e) => setReceiveWarehouseId(e.target.value)}
              />
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {detail.status === 'DRAFT' && canCreate && (
                <Button
                  variant="secondary"
                  loading={submitMutation.isPending}
                  onClick={() => submitMutation.mutate(detail.id)}
                >
                  Submit
                </Button>
              )}
              {['DRAFT', 'SUBMITTED'].includes(detail.status) && canApprove && (
                <>
                  <Button
                    variant="danger"
                    loading={cancelMutation.isPending}
                    onClick={() => cancelMutation.mutate(detail.id)}
                  >
                    Cancel PO
                  </Button>
                  <Button
                    loading={approveMutation.isPending}
                    onClick={() => approveMutation.mutate(detail.id)}
                  >
                    Approve PO
                  </Button>
                </>
              )}
              {['APPROVED', 'PARTIALLY_RECEIVED'].includes(detail.status) && canReceive && (
                <Button
                  loading={receiveMutation.isPending}
                  disabled={!receiveWarehouseId}
                  onClick={handleReceive}
                >
                  Receive Goods
                </Button>
              )}
              <Button variant="secondary" onClick={() => setSelectedId(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
