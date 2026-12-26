import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { inventoryService } from '../../services/inventory.service';
import { branchesService } from '../../services/branches.service';
import { productsService } from '../../services/products.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Badge } from '../../components/ui/Badge';
import { StatCard } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';
import { formatCurrency, formatCurrencyBreakdown } from '../../utils/currency';

type Tab = 'balances' | 'movements';

export function InventoryPage() {
  const qc = useQueryClient();
  const canAdjust = useAuthStore((s) => s.hasPermission('inventory:adjust'));

  const [tab, setTab] = useState<Tab>('balances');
  const [warehouseId, setWarehouseId] = useState('');
  const [showLowStock, setShowLowStock] = useState(false);

  // Manual adjustment modal
  const [showAdjust, setShowAdjust] = useState(false);
  const [adjVariantId, setAdjVariantId] = useState('');
  const [adjWarehouseId, setAdjWarehouseId] = useState('');
  const [adjQty, setAdjQty] = useState('');
  const [adjReason, setAdjReason] = useState('OPENING_BALANCE');
  const [adjNotes, setAdjNotes] = useState('');
  const [adjError, setAdjError] = useState<string | null>(null);

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => branchesService.getWarehouses(),
  });
  const { data: variantsData } = useQuery({
    queryKey: ['pos-variants'],
    queryFn: () => productsService.getVariants({ limit: 100 }),
    enabled: showAdjust,
  });

  const { data, isLoading, error: balanceError } = useQuery({
    queryKey: ['inventory', warehouseId, showLowStock],
    queryFn: () =>
      showLowStock
        ? inventoryService.getLowStock({ warehouseId: warehouseId || undefined, limit: 100 })
        : inventoryService.getBalances({ warehouseId: warehouseId || undefined, limit: 100 }),
    enabled: tab === 'balances',
  });

  const { data: movementsData, isLoading: movLoading, error: movError } = useQuery({
    queryKey: ['inventory-movements', warehouseId],
    queryFn: () =>
      inventoryService.getMovements({
        warehouseId: warehouseId || undefined,
        limit: 100,
      }),
    enabled: tab === 'movements',
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      inventoryService.createAdjustment({
        variantId: adjVariantId,
        warehouseId: adjWarehouseId,
        quantity: adjQty.trim(),
        reasonCode: adjReason.trim(),
        notes: adjNotes.trim() || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory'] });
      qc.invalidateQueries({ queryKey: ['inventory-movements'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setShowAdjust(false);
      setAdjQty('');
      setAdjNotes('');
      setAdjError(null);
    },
    onError: (err: Error) => setAdjError(err.message),
  });

  const rows = data?.data ?? [];
  const lowStockCount = rows.filter((r) => r.isLowStock).length;
  const costValuationByCurrency: Record<string, string> = {};
  for (const r of rows) {
    const rawCur = r.variant.costCurrency ?? r.variant.priceCurrency ?? null;
    const key = rawCur === 'ETB' || rawCur === 'USD' ? rawCur : 'UNSPECIFIED';
    const prev = parseFloat(costValuationByCurrency[key] ?? '0') || 0;
    costValuationByCurrency[key] = (prev + parseFloat(r.costValuation || '0')).toFixed(4);
  }

  const handleAdjustSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjVariantId) { setAdjError('Please select a product variant'); return; }
    if (!adjWarehouseId) { setAdjError('Please select a warehouse'); return; }
    if (!/^-?\d{1,12}(\.\d{1,4})?$/.test(adjQty.trim()) || parseFloat(adjQty) === 0) {
      setAdjError('Enter a non-zero signed quantity (e.g. 10 or -2)');
      return;
    }
    if (!adjReason.trim()) { setAdjError('Reason code is required'); return; }
    setAdjError(null);
    adjustMutation.mutate();
  };

  return (
    <div>
      <PageHeader
        title="Stock Overview"
        subtitle="Current inventory levels and movement ledger across all warehouses"
        action={
          canAdjust ? (
            <Button
              onClick={() => {
                setAdjError(null);
                setAdjWarehouseId(warehouseId || warehouses?.data?.[0]?.id || '');
                setShowAdjust(true);
              }}
            >
              + Stock Adjustment
            </Button>
          ) : undefined
        }
      />

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="SKUs tracked" value={rows.length} color="blue" />
        <StatCard label="Low stock items" value={lowStockCount} color={lowStockCount > 0 ? 'red' : 'green'} />
        <StatCard label="Total cost value" value={rows.length === 0 ? '0.00' : formatCurrencyBreakdown(costValuationByCurrency, 0)} color="gray" />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-xl border border-gray-200 bg-white p-1">
          <button
            onClick={() => setTab('balances')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'balances' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            Balances
          </button>
          <button
            onClick={() => setTab('movements')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'movements' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            Movement Ledger
          </button>
        </div>

        <select
          value={warehouseId}
          onChange={(e) => setWarehouseId(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">All warehouses</option>
          {(warehouses?.data ?? []).map((w) => (
            <option key={w.id} value={w.id}>
              {w.branch.name} — {w.name}
            </option>
          ))}
        </select>

        {tab === 'balances' && (
          <Button
            variant={showLowStock ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setShowLowStock(!showLowStock)}
          >
            {showLowStock ? 'Low stock only' : 'Show all'}
          </Button>
        )}
      </div>

      {tab === 'balances' && balanceError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load stock balances: {balanceError.message}
        </div>
      )}
      {tab === 'movements' && movError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load stock movements: {movError.message}
        </div>
      )}

      {tab === 'balances' ? (
        <DataTable
          columns={[
            { key: 'sku', header: 'SKU', render: (b) => <span className="font-mono text-xs text-gray-700">{b.variant.sku}</span> },
            { key: 'productName', header: 'Product', render: (b) => <span className="font-medium">{b.variant.product.name}</span> },
            { key: 'category', header: 'Category', render: (b) => b.variant.product.category.name },
            { key: 'warehouse', header: 'Warehouse', render: (b) => b.warehouse.name },
            { key: 'onHand', header: 'On Hand', render: (b) => parseFloat(b.onHandQty).toFixed(0), className: 'text-right' },
            {
              key: 'available',
              header: 'Available',
              render: (b) => (
                <span className={parseFloat(b.available) <= b.variant.reorderPoint ? 'font-semibold text-red-600' : 'text-gray-900'}>
                  {parseFloat(b.available).toFixed(0)}
                </span>
              ),
              className: 'text-right',
            },
            { key: 'costVal', header: 'Cost Value', render: (b) => formatCurrency(b.costValuation || '0', b.variant.costCurrency ?? b.variant.priceCurrency), className: 'text-right' },
            {
              key: 'status',
              header: '',
              render: (b) =>
                b.isOutOfStock ? (
                  <Badge label="Out of Stock" color="red" />
                ) : b.isLowStock ? (
                  <Badge label="Low Stock" color="amber" />
                ) : (
                  <Badge label="OK" color="green" />
                ),
            },
          ]}
          data={rows}
          keyFn={(b) => `${b.variantId}-${b.warehouseId}`}
          loading={isLoading}
          emptyIcon="📊"
          emptyTitle="No stock balances yet"
          emptyMessage="Add products and record opening stock via a manual adjustment or receive a purchase order."
          emptyAction={
            canAdjust ? (
              <Button
                size="sm"
                onClick={() => {
                  setAdjError(null);
                  setAdjWarehouseId(warehouseId || warehouses?.data?.[0]?.id || '');
                  setShowAdjust(true);
                }}
              >
                + Stock Adjustment
              </Button>
            ) : undefined
          }
        />
      ) : (
        <DataTable
          columns={[
            { key: 'createdAt', header: 'Time', render: (m) => new Date(m.createdAt).toLocaleString() },
            { key: 'sku', header: 'SKU', render: (m) => <span className="font-mono text-xs">{m.variant.sku}</span> },
            { key: 'product', header: 'Product', render: (m) => m.variant.product.name },
            { key: 'warehouse', header: 'Warehouse', render: (m) => m.warehouse.name },
            { key: 'type', header: 'Type', render: (m) => <Badge label={m.movementType} color="blue" /> },
            {
              key: 'qty',
              header: 'Qty',
              className: 'text-right font-semibold',
              render: (m) => {
                const q = parseFloat(m.quantity);
                return (
                  <span className={q < 0 ? 'text-red-600' : 'text-green-700'}>
                    {q > 0 ? `+${q.toFixed(0)}` : q.toFixed(0)}
                  </span>
                );
              },
            },
            { key: 'actor', header: 'Actor', render: (m) => <span className="text-xs text-gray-500">{m.actorEmail}</span> },
          ]}
          data={movementsData?.data ?? []}
          keyFn={(m) => m.id}
          loading={movLoading}
          emptyIcon="📜"
          emptyTitle="No stock movements recorded"
          emptyMessage="Every sale, return, purchase receipt, repair part usage, and adjustment is logged here automatically."
        />
      )}

      {/* Manual Stock Adjustment Modal */}
      <Modal
        open={showAdjust}
        title="Manual Stock Adjustment"
        onClose={() => { setShowAdjust(false); setAdjError(null); }}
      >
        <form onSubmit={handleAdjustSubmit} noValidate className="space-y-4">
          {adjError && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{adjError}</div>
          )}
          <Select
            label="Product Variant"
            required
            value={adjVariantId}
            onChange={(e) => setAdjVariantId(e.target.value)}
            options={[
              { value: '', label: 'Select variant' },
              ...(variantsData?.data ?? []).map((v) => ({
                value: v.id,
                label: `${v.sku} — ${v.product.name}`,
              })),
            ]}
          />
          <Select
            label="Warehouse"
            required
            value={adjWarehouseId}
            onChange={(e) => setAdjWarehouseId(e.target.value)}
            options={[
              { value: '', label: 'Select warehouse' },
              ...(warehouses?.data ?? []).map((w) => ({
                value: w.id,
                label: `${w.branch.name} — ${w.name}`,
              })),
            ]}
          />
          <Input
            label="Quantity (+ add / - remove)"
            type="number"
            step="1"
            required
            placeholder="e.g. 10 or -2"
            value={adjQty}
            onChange={(e) => setAdjQty(e.target.value)}
          />
          <Select
            label="Reason Code"
            required
            value={adjReason}
            onChange={(e) => setAdjReason(e.target.value)}
            options={[
              { value: 'OPENING_BALANCE', label: 'Opening Balance' },
              { value: 'COUNT_CORRECTION', label: 'Count Correction' },
              { value: 'DAMAGE_CORRECTION', label: 'Damage Correction' },
              { value: 'RETURN_CORRECTION', label: 'Return Correction' },
              { value: 'OTHER', label: 'Other' },
            ]}
          />
          <Input
            label="Notes"
            value={adjNotes}
            onChange={(e) => setAdjNotes(e.target.value)}
            placeholder="Optional explanation"
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowAdjust(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={adjustMutation.isPending}>
              Post Adjustment
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
