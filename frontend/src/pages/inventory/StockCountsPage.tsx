import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { inventoryService, StockCount } from '../../services/inventory.service';
import { branchesService } from '../../services/branches.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { statusBadge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';

export function StockCountsPage() {
  const qc = useQueryClient();
  const canCount = useAuthStore((s) => s.hasPermission('inventory:count'));
  const canApprove = useAuthStore((s) => s.hasPermission('inventory:approve'));

  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [showStart, setShowStart] = useState(false);
  const [startWarehouseId, setStartWarehouseId] = useState('');
  const [startNotes, setStartNotes] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [countedDraft, setCountedDraft] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: warehousesData } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => branchesService.getWarehouses(),
  });
  const warehouses = warehousesData?.data ?? [];

  const { data: countsData, isLoading, error: loadError } = useQuery({
    queryKey: ['stock-counts', warehouseFilter],
    queryFn: () =>
      inventoryService.listCounts({
        warehouseId: warehouseFilter || undefined,
        limit: 50,
      }),
  });

  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: ['stock-count-detail', selectedId],
    queryFn: () => inventoryService.getCount(selectedId!),
    enabled: !!selectedId,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['stock-counts'] });
    qc.invalidateQueries({ queryKey: ['stock-count-detail'] });
    qc.invalidateQueries({ queryKey: ['inventory'] });
  };

  const startMutation = useMutation({
    mutationFn: () =>
      inventoryService.startCount({
        warehouseId: startWarehouseId,
        notes: startNotes || undefined,
      }),
    onSuccess: (res) => {
      invalidate();
      setShowStart(false);
      setStartWarehouseId('');
      setStartNotes('');
      setSelectedId(res.data.id);
    },
  });

  const saveItemsMutation = useMutation({
    mutationFn: ({ id, items }: { id: string; items: { variantId: string; countedQty: string }[] }) =>
      inventoryService.submitCountItems(id, items),
    onSuccess: () => {
      setActionError(null);
      invalidate();
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const submitMutation = useMutation({
    mutationFn: (id: string) => inventoryService.submitCount(id),
    onSuccess: () => {
      setActionError(null);
      invalidate();
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => inventoryService.approveCount(id),
    onSuccess: () => {
      setActionError(null);
      invalidate();
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => inventoryService.rejectCount(id),
    onSuccess: () => {
      setActionError(null);
      invalidate();
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const openDetail = (c: StockCount) => {
    setActionError(null);
    setCountedDraft({});
    setSelectedId(c.id);
  };

  const detail = detailData?.data;
  const rows = countsData?.data ?? [];

  const warehouseOptions = [
    { value: '', label: 'Select warehouse' },
    ...warehouses.map((w) => ({ value: w.id, label: `${w.branch.name} — ${w.name}` })),
  ];

  const handleSaveItems = () => {
    if (!detail?.items) return;
    const items = detail.items.map((item) => ({
      variantId: item.variantId,
      countedQty: countedDraft[item.variantId] ?? String(parseFloat(item.countedQty)),
    }));
    for (const item of items) {
      if (!/^\d+(\.\d{1,4})?$/.test(item.countedQty) || parseFloat(item.countedQty) < 0) {
        setActionError('All counted quantities must be non-negative numbers.');
        return;
      }
    }
    setActionError(null);
    saveItemsMutation.mutate({ id: detail.id, items });
  };

  return (
    <div>
      <PageHeader
        title="Stock Counts"
        subtitle="Physical stocktakes, variance review, and approval posting"
        action={
          canCount ? (
            <Button
              onClick={() => {
                startMutation.reset();
                setStartWarehouseId(warehouses[0]?.id ?? '');
                setShowStart(true);
              }}
            >
              + Start Count
            </Button>
          ) : undefined
        }
      />

      {loadError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load stock counts: {loadError.message}
        </div>
      )}

      <div className="mb-4 flex gap-3">
        <select
          value={warehouseFilter}
          onChange={(e) => setWarehouseFilter(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">All warehouses</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.branch.name} — {w.name}
            </option>
          ))}
        </select>
      </div>

      <DataTable
        columns={[
          {
            key: 'id',
            header: 'Count ID',
            render: (c) => <span className="font-mono text-xs">{c.id.slice(0, 10)}…</span>,
          },
          { key: 'warehouse', header: 'Warehouse', render: (c) => c.warehouse.name },
          {
            key: 'items',
            header: 'Items',
            className: 'text-center',
            render: (c) => c._count?.items ?? 0,
          },
          {
            key: 'startedAt',
            header: 'Started',
            render: (c) => new Date(c.startedAt).toLocaleString(),
          },
          {
            key: 'completedAt',
            header: 'Completed',
            render: (c) => (c.completedAt ? new Date(c.completedAt).toLocaleString() : '—'),
          },
          { key: 'status', header: 'Status', render: (c) => statusBadge(c.status) },
          {
            key: 'actions',
            header: '',
            className: 'text-right',
            render: (c) => (
              <Button size="sm" variant="secondary" onClick={() => openDetail(c)}>
                Open
              </Button>
            ),
          },
        ]}
        data={rows}
        keyFn={(c) => c.id}
        loading={isLoading}
        emptyIcon="📋"
        emptyTitle="No stock counts yet"
        emptyMessage="Start a physical stock count to compare actual warehouse quantities against system balances."
        emptyAction={
          canCount ? (
            <Button
              size="sm"
              onClick={() => {
                startMutation.reset();
                setStartWarehouseId(warehouses[0]?.id ?? '');
                setShowStart(true);
              }}
            >
              + Start Count
            </Button>
          ) : undefined
        }
      />

      {/* Start Count Modal */}
      <Modal
        open={showStart}
        title="Start Stock Count"
        onClose={() => {
          startMutation.reset();
          setActionError(null);
          setShowStart(false);
        }}
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!startWarehouseId) {
              setActionError('Please select a warehouse');
              return;
            }
            if (startNotes.length > 500) {
              setActionError('Notes must be 500 characters or fewer');
              return;
            }
            setActionError(null);
            startMutation.mutate();
          }}
          className="space-y-4"
        >
          {(actionError || startMutation.error) && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {actionError || startMutation.error?.message}
            </div>
          )}
          <Select
            label="Warehouse"
            required
            options={warehouseOptions}
            value={startWarehouseId}
            onChange={(e) => setStartWarehouseId(e.target.value)}
          />
          <Input
            label="Notes"
            value={startNotes}
            onChange={(e) => setStartNotes(e.target.value)}
            placeholder="e.g. Monthly cycle count"
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowStart(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={startMutation.isPending} disabled={!startWarehouseId}>
              Start Count
            </Button>
          </div>
        </form>
      </Modal>

      {/* Count Detail Modal */}
      <Modal
        open={!!selectedId}
        title={detail ? `Stock Count — ${detail.warehouse.name}` : 'Stock Count'}
        onClose={() => setSelectedId(null)}
        size="lg"
      >
        {detailLoading || !detail ? (
          <div className="py-8 text-center text-sm text-gray-400">Loading count items…</div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2">
                {statusBadge(detail.status)}
                <span className="text-gray-500">
                  Started {new Date(detail.startedAt).toLocaleString()}
                </span>
              </div>
              {detail.notes && <span className="text-xs text-gray-500">{detail.notes}</span>}
            </div>

            {actionError && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</div>
            )}

            <div className="max-h-80 overflow-y-auto rounded-lg border border-gray-200">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-gray-50">
                  <tr className="border-b border-gray-200 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    <th className="px-3 py-2">SKU / Product</th>
                    <th className="px-3 py-2 text-right">Expected</th>
                    <th className="px-3 py-2 text-right">Counted</th>
                    <th className="px-3 py-2 text-right">Variance</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-center text-xs text-gray-400">
                        No stock balance items in this warehouse yet.
                      </td>
                    </tr>
                  ) : (
                    (detail.items ?? []).map((item) => {
                      const expected = parseFloat(item.expectedQty);
                      const countedVal =
                        countedDraft[item.variantId] ?? String(parseFloat(item.countedQty));
                      const variance = (parseFloat(countedVal || '0') || 0) - expected;
                      return (
                        <tr key={item.id} className="border-b border-gray-50 last:border-0">
                          <td className="px-3 py-2">
                            <div className="font-mono text-xs text-gray-700">
                              {item.variant?.sku ?? item.variantId.slice(0, 10)}
                            </div>
                            <div className="text-xs text-gray-400">
                              {item.variant?.product.name ?? ''}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right text-gray-600">
                            {expected.toFixed(0)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {detail.status === 'IN_PROGRESS' && canCount ? (
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={countedVal}
                                onChange={(e) =>
                                  setCountedDraft((prev) => ({
                                    ...prev,
                                    [item.variantId]: e.target.value,
                                  }))
                                }
                                className="w-20 rounded border border-gray-300 px-2 py-1 text-right text-xs outline-none focus:border-blue-500"
                              />
                            ) : (
                              parseFloat(item.countedQty).toFixed(0)
                            )}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-semibold ${
                              variance < 0
                                ? 'text-red-600'
                                : variance > 0
                                  ? 'text-green-600'
                                  : 'text-gray-400'
                            }`}
                          >
                            {variance > 0 ? `+${variance.toFixed(0)}` : variance.toFixed(0)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {detail.status === 'IN_PROGRESS' && canCount && (
                <>
                  <Button
                    variant="secondary"
                    loading={saveItemsMutation.isPending}
                    onClick={handleSaveItems}
                  >
                    Save Counts
                  </Button>
                  <Button
                    loading={submitMutation.isPending}
                    onClick={() => submitMutation.mutate(detail.id)}
                  >
                    Submit for Approval
                  </Button>
                </>
              )}
              {detail.status === 'PENDING_APPROVAL' && canApprove && (
                <>
                  <Button
                    variant="danger"
                    loading={rejectMutation.isPending}
                    onClick={() => rejectMutation.mutate(detail.id)}
                  >
                    Reject
                  </Button>
                  <Button
                    loading={approveMutation.isPending}
                    onClick={() => approveMutation.mutate(detail.id)}
                  >
                    Approve &amp; Post
                  </Button>
                </>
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
