import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { inventoryService } from '../../services/inventory.service';
import { branchesService } from '../../services/branches.service';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Badge } from '../../components/ui/Badge';
import { StatCard } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';

export function InventoryPage() {
  const [warehouseId, setWarehouseId] = useState('');
  const [showLowStock, setShowLowStock] = useState(false);

  const { data: warehouses } = useQuery({ queryKey: ['warehouses'], queryFn: () => branchesService.getWarehouses() });
  const { data, isLoading } = useQuery({
    queryKey: ['inventory', warehouseId, showLowStock],
    queryFn: () => showLowStock
      ? inventoryService.getLowStock({ warehouseId: warehouseId || undefined, limit: 100 })
      : inventoryService.getBalances({ warehouseId: warehouseId || undefined, limit: 100 }),
  });

  const rows = data?.data ?? [];
  const lowStockCount = rows.filter((r) => r.isLowStock).length;
  const totalCost = rows.reduce((s, r) => s + parseFloat(r.costValuation || '0'), 0);

  return (
    <div>
      <PageHeader title="Stock Overview" subtitle="Current inventory levels across all warehouses" />
      <div className="mb-4 grid grid-cols-3 gap-4">
        <StatCard label="SKUs tracked" value={rows.length} color="blue" />
        <StatCard label="Low stock items" value={lowStockCount} color={lowStockCount > 0 ? 'red' : 'green'} />
        <StatCard label="Total cost value" value={`$${totalCost.toFixed(2)}`} color="gray" />
      </div>
      <div className="mb-4 flex gap-3">
        <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500">
          <option value="">All warehouses</option>
          {(warehouses?.data ?? []).map((w) => <option key={w.id} value={w.id}>{w.branch.name} — {w.name}</option>)}
        </select>
        <Button variant={showLowStock ? 'primary' : 'secondary'} size="sm" onClick={() => setShowLowStock(!showLowStock)}>
          {showLowStock ? '⚠ Low stock only' : 'Show all'}
        </Button>
      </div>
      <DataTable
        columns={[
          { key: 'sku', header: 'SKU', render: (b) => <span className="font-mono text-xs text-gray-700">{b.sku}</span> },
          { key: 'productName', header: 'Product', render: (b) => <span className="font-medium">{b.productName}</span> },
          { key: 'category', header: 'Category', render: (b) => b.category },
          { key: 'warehouse', header: 'Warehouse', render: (b) => b.warehouse },
          { key: 'onHand', header: 'On Hand', render: (b) => b.onHandQty, className: 'text-right' },
          { key: 'available', header: 'Available', render: (b) => (
            <span className={parseFloat(b.available) <= b.reorderPoint ? 'font-semibold text-red-600' : 'text-gray-900'}>{parseFloat(b.available).toFixed(0)}</span>
          ), className: 'text-right' },
          { key: 'costVal', header: 'Cost Value', render: (b) => `$${parseFloat(b.costValuation).toFixed(2)}`, className: 'text-right' },
          { key: 'status', header: '', render: (b) => b.isLowStock ? <Badge label="Low Stock" color="amber" /> : <Badge label="OK" color="green" /> },
        ]}
        data={rows}
        keyFn={(b) => `${b.variantId}-${b.warehouse}`}
        loading={isLoading}
        emptyMessage="No inventory data yet. Add products and receive stock via purchase orders."
      />
    </div>
  );
}
