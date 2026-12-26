import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inventoryService, StockTransfer } from '../../services/inventory.service';
import { branchesService } from '../../services/branches.service';
import { productsService } from '../../services/products.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';
import { statusBadge } from '../../components/ui/Badge';

interface DraftLine {
  variantId: string;
  requestedQty: string;
}

export function StockTransfersPage() {
  const qc = useQueryClient();
  const canTransfer = useAuthStore((s) => s.hasPermission('inventory:transfer'));

  const [statusFilter, setStatusFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create form
  const [fromWarehouseId, setFromWarehouseId] = useState('');
  const [toWarehouseId, setToWarehouseId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ variantId: '', requestedQty: '1' }]);

  // Receive form
  const [receiveQtyMap, setReceiveQtyMap] = useState<Record<string, string>>({});
  const [discrepancyMap, setDiscrepancyMap] = useState<Record<string, string>>({});

  const { data: transfersData, isLoading, error: loadError } = useQuery({
    queryKey: ['stock-transfers', statusFilter],
    queryFn: () => inventoryService.listTransfers({ status: statusFilter || undefined, limit: 50 }),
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
    queryKey: ['stock-transfer-detail', selectedId],
    queryFn: () => inventoryService.getTransfer(selectedId!),
    enabled: !!selectedId,
  });

  const warehouses = warehousesData?.data ?? [];
  const variants = variantsData?.data ?? [];
  const detail = detailData?.data;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['stock-transfers'] });
    qc.invalidateQueries({ queryKey: ['stock-transfer-detail'] });
    qc.invalidateQueries({ queryKey: ['inventory'] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      inventoryService.createTransfer({
        fromWarehouseId,
        toWarehouseId,
        notes: notes.trim() || undefined,
        items: lines.filter((l) => l.variantId),
      }),
    onSuccess: (res) => {
      invalidate();
      setShowCreate(false);
      setLines([{ variantId: '', requestedQty: '1' }]);
      setNotes('');
      setErrorMsg(null);
      setSelectedId(res.data.id);
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const confirmMutation = useMutation({
    mutationFn: (id: string) => inventoryService.confirmTransfer(id),
    onSuccess: () => { setErrorMsg(null); invalidate(); },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const dispatchMutation = useMutation({
    mutationFn: (id: string) => inventoryService.dispatchTransfer(id),
    onSuccess: () => { setErrorMsg(null); invalidate(); },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const receiveMutation = useMutation({
    mutationFn: (payload: {
      id: string;
      items: { variantId: string; receivedQty: string; discrepancyNotes?: string }[];
    }) => inventoryService.receiveTransfer(payload.id, { items: payload.items }),
    onSuccess: () => { setErrorMsg(null); invalidate(); },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => inventoryService.cancelTransfer(id),
    onSuccess: () => { setErrorMsg(null); invalidate(); },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const openDetail = (tr: StockTransfer) => {
    setErrorMsg(null);
    const qtyDefaults: Record<string, string> = {};
    tr.items?.forEach((i) => {
      qtyDefaults[i.variantId] = String(i.dispatchedQty ?? i.requestedQty);
    });
    setReceiveQtyMap(qtyDefaults);
    setDiscrepancyMap({});
    setSelectedId(tr.id);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromWarehouseId || !toWarehouseId) {
      setErrorMsg('Select both source and destination warehouses.');
      return;
    }
    if (fromWarehouseId === toWarehouseId) {
      setErrorMsg('Source and destination warehouses must be different.');
      return;
    }
    const validLines = lines.filter((l) => l.variantId);
    if (validLines.length === 0) {
      setErrorMsg('Add at least one product variant line.');
      return;
    }
    if (validLines.some((l) => !/^\d+(\.\d{1,4})?$/.test(l.requestedQty) || parseFloat(l.requestedQty) <= 0)) {
      setErrorMsg('Each requested quantity must be greater than zero.');
      return;
    }
    setErrorMsg(null);
    createMutation.mutate();
  };

  const handleReceive = () => {
    if (!detail) return;
    const items = detail.items.map((item) => ({
      variantId: item.variantId,
      receivedQty: receiveQtyMap[item.variantId] ?? String(item.dispatchedQty ?? item.requestedQty),
      discrepancyNotes: discrepancyMap[item.variantId]?.trim() || undefined,
    }));
    receiveMutation.mutate({ id: detail.id, items });
  };

  return (
    <div>
      <PageHeader
        title="Stock Transfers"
        subtitle="Move inventory between warehouses with full dispatch, in-transit, and discrepancy tracking"
        action={
          canTransfer ? (
            <Button
              onClick={() => {
                setErrorMsg(null);
                setFromWarehouseId(warehouses[0]?.id ?? '');
                setToWarehouseId(warehouses[1]?.id ?? '');
                setShowCreate(true);
              }}
            >
              + New Transfer
            </Button>
          ) : undefined
        }
      />

      {loadError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load stock transfers: {loadError.message}
        </div>
      )}

      <div className="mb-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">All statuses</option>
          {['DRAFT', 'CONFIRMED', 'DISPATCHED', 'RECEIVED', 'CANCELLED'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      <DataTable
        columns={[
          { key: 'id', header: 'Transfer', render: (t) => <span className="font-mono text-xs">{t.id.slice(0, 10)}</span> },
          { key: 'from', header: 'From', render: (t) => t.fromWarehouse.name },
          { key: 'to', header: 'To', render: (t) => t.toWarehouse.name },
          { key: 'items', header: 'Items', className: 'text-center', render: (t) => t._count?.items ?? t.items.length },
          { key: 'date', header: 'Requested', render: (t) => new Date(t.requestedAt).toLocaleDateString() },
          { key: 'status', header: 'Status', render: (t) => statusBadge(t.status) },
          {
            key: 'actions',
            header: '',
            className: 'text-right',
            render: (t) => (
              <Button size="sm" variant="secondary" onClick={() => openDetail(t)}>View</Button>
            ),
          },
        ]}
        data={transfersData?.data ?? []}
        keyFn={(t) => t.id}
        loading={isLoading}
        emptyIcon="🔁"
        emptyTitle="No stock transfers yet"
        emptyMessage="Create a warehouse stock transfer to move inventory safely across branches or stores."
      />

      <Modal open={showCreate} title="New Stock Transfer" onClose={() => setShowCreate(false)} size="lg">
        <form onSubmit={handleCreate} noValidate className="space-y-4">
          {errorMsg && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMsg}</div>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Source Warehouse"
              required
              value={fromWarehouseId}
              onChange={(e) => setFromWarehouseId(e.target.value)}
              options={[{ value: '', label: 'Select source' }, ...warehouses.map((w) => ({ value: w.id, label: w.name }))]}
            />
            <Select
              label="Destination Warehouse"
              required
              value={toWarehouseId}
              onChange={(e) => setToWarehouseId(e.target.value)}
              options={[{ value: '', label: 'Select destination' }, ...warehouses.map((w) => ({ value: w.id, label: w.name }))]}
            />
          </div>
          <Input label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional transfer reason" />
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-700">Items *</span>
              <button
                type="button"
                onClick={() => setLines((prev) => [...prev, { variantId: '', requestedQty: '1' }])}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                + Add line
              </button>
            </div>
            <div className="space-y-2">
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 items-center gap-2">
                  <select
                    value={line.variantId}
                    onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, variantId: e.target.value } : l)))}
                    className="col-span-8 rounded-lg border border-gray-300 px-2.5 py-2 text-xs"
                  >
                    <option value="">Select product variant</option>
                    {variants.map((v) => (
                      <option key={v.id} value={v.id}>{v.sku} — {v.product.name}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0.0001"
                    step="any"
                    value={line.requestedQty}
                    onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, requestedQty: e.target.value } : l)))}
                    className="col-span-3 rounded-lg border border-gray-300 px-2 py-2 text-right text-xs"
                  />
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-center text-xs text-red-500"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending}>Create Draft Transfer</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!selectedId} title="Stock Transfer Detail" onClose={() => setSelectedId(null)} size="lg">
        {detailLoading || !detail ? (
          <div className="py-8 text-center text-sm text-gray-400">Loading transfer…</div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div>
                <span className="font-semibold">{detail.fromWarehouse.name}</span>
                <span className="mx-2 text-gray-400">→</span>
                <span className="font-semibold">{detail.toWarehouse.name}</span>
              </div>
              {statusBadge(detail.status)}
            </div>
            {errorMsg && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMsg}</div>}
            <div className="overflow-hidden rounded-lg border border-gray-200">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-[11px] font-semibold uppercase text-gray-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Item</th>
                    <th className="px-3 py-2 text-right">Requested</th>
                    <th className="px-3 py-2 text-right">Dispatched</th>
                    <th className="px-3 py-2 text-right">Received</th>
                    {detail.status === 'DISPATCHED' && canTransfer && (
                      <th className="px-3 py-2 text-left">Discrepancy Note</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {detail.items.map((item) => (
                    <tr key={item.id} className="border-t border-gray-100">
                      <td className="px-3 py-2">
                        <div className="font-mono text-xs">{item.variant?.sku ?? item.variantId}</div>
                        <div className="text-xs text-gray-400">{item.variant?.product.name}</div>
                      </td>
                      <td className="px-3 py-2 text-right">{Number(item.requestedQty).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right">{item.dispatchedQty ? Number(item.dispatchedQty).toFixed(2) : '—'}</td>
                      <td className="px-3 py-2 text-right">
                        {detail.status === 'DISPATCHED' && canTransfer ? (
                          <input
                            type="number"
                            min="0"
                            max={String(item.dispatchedQty ?? item.requestedQty)}
                            step="any"
                            value={receiveQtyMap[item.variantId] ?? String(item.dispatchedQty ?? item.requestedQty)}
                            onChange={(e) => setReceiveQtyMap((p) => ({ ...p, [item.variantId]: e.target.value }))}
                            className="w-20 rounded border border-gray-300 px-2 py-1 text-right text-xs"
                          />
                        ) : (
                          item.receivedQty ? Number(item.receivedQty).toFixed(2) : '—'
                        )}
                      </td>
                      {detail.status === 'DISPATCHED' && canTransfer && (
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            placeholder="Optional note if short"
                            value={discrepancyMap[item.variantId] ?? ''}
                            onChange={(e) => setDiscrepancyMap((p) => ({ ...p, [item.variantId]: e.target.value }))}
                            className="w-full rounded border border-gray-300 px-2 py-1 text-xs"
                          />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {canTransfer && (
              <div className="flex flex-wrap justify-end gap-2">
                {['DRAFT', 'CONFIRMED'].includes(detail.status) && (
                  <Button size="sm" variant="danger" loading={cancelMutation.isPending} onClick={() => cancelMutation.mutate(detail.id)}>
                    Cancel
                  </Button>
                )}
                {detail.status === 'DRAFT' && (
                  <Button size="sm" loading={confirmMutation.isPending} onClick={() => confirmMutation.mutate(detail.id)}>
                    Confirm
                  </Button>
                )}
                {detail.status === 'CONFIRMED' && (
                  <Button size="sm" loading={dispatchMutation.isPending} onClick={() => dispatchMutation.mutate(detail.id)}>
                    Dispatch Stock
                  </Button>
                )}
                {detail.status === 'DISPATCHED' && (
                  <Button size="sm" loading={receiveMutation.isPending} onClick={handleReceive}>
                    Receive Transfer
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
