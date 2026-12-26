import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { purchasingService, SupplierInvoice } from '../../services/purchasing.service';
import { suppliersService } from '../../services/suppliers.service';
import { branchesService } from '../../services/branches.service';
import { productsService } from '../../services/products.service';
import { useAuthStore } from '../../store/auth.store';
import { DataTable } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';
import { statusBadge } from '../../components/ui/Badge';
import { CURRENCY_OPTIONS, formatCurrency } from '../../utils/currency';

export function SupplierInvoicesTab() {
  const qc = useQueryClient();
  const canInvoice = useAuthStore((s) => s.hasPermission('purchasing:invoice'));
  const canPay = useAuthStore((s) => s.hasPermission('purchasing:pay'));

  const [showCreate, setShowCreate] = useState(false);
  const [payingInvoice, setPayingInvoice] = useState<SupplierInvoice | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [supplierId, setSupplierId] = useState('');
  const [poId, setPoId] = useState('');
  const [invoiceRef, setInvoiceRef] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<'' | 'ETB' | 'USD'>('ETB');
  const [dueDate, setDueDate] = useState('');

  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('BANK_TRANSFER');
  const [payRef, setPayRef] = useState('');

  const { data: invoicesData, isLoading } = useQuery({
    queryKey: ['supplier-invoices'],
    queryFn: () => purchasingService.listInvoices({ limit: 50 }),
  });
  const { data: suppliersData } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => suppliersService.getAll({ limit: 100 }),
  });
  const { data: ordersData } = useQuery({
    queryKey: ['purchase-orders', ''],
    queryFn: () => purchasingService.getOrders({ limit: 100 }),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['supplier-invoices'] });
    qc.invalidateQueries({ queryKey: ['rpt-suppliers'] });
    qc.invalidateQueries({ queryKey: ['rpt-balances'] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      purchasingService.createInvoice({
        supplierId,
        poId: poId || undefined,
        invoiceRef: invoiceRef.trim(),
        amount: amount.trim(),
        currency: currency === 'ETB' || currency === 'USD' ? currency : undefined,
        dueDate: dueDate || undefined,
      }),
    onSuccess: () => {
      invalidate();
      setShowCreate(false);
      setInvoiceRef('');
      setAmount('');
      setPoId('');
      setDueDate('');
      setErrorMsg(null);
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const payMutation = useMutation({
    mutationFn: () =>
      purchasingService.recordInvoicePayment(payingInvoice!.id, {
        amount: payAmount.trim(),
        currency: payingInvoice!.currency ?? undefined,
        method: payMethod,
        reference: payRef.trim() || undefined,
      }),
    onSuccess: () => {
      invalidate();
      setPayingInvoice(null);
      setPayAmount('');
      setPayRef('');
      setErrorMsg(null);
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const suppliers = suppliersData?.data ?? [];
  const orders = ordersData?.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        {canInvoice && (
          <Button
            onClick={() => {
              setErrorMsg(null);
              setSupplierId(suppliers[0]?.id ?? '');
              setShowCreate(true);
            }}
          >
            + New Supplier Invoice
          </Button>
        )}
      </div>

      <DataTable
        columns={[
          { key: 'ref', header: 'Invoice Ref', render: (i) => <span className="font-mono text-xs font-semibold">{i.invoiceRef}</span> },
          { key: 'supplier', header: 'Supplier', render: (i) => i.supplier.name },
          { key: 'po', header: 'PO', render: (i) => i.po?.poNumber ?? '—' },
          { key: 'amount', header: 'Total', className: 'text-right', render: (i) => formatCurrency(i.amount, i.currency) },
          { key: 'paid', header: 'Paid', className: 'text-right', render: (i) => formatCurrency(i.paidAmount, i.currency) },
          { key: 'out', header: 'Outstanding', className: 'text-right font-semibold', render: (i) => formatCurrency(i.outstanding, i.currency) },
          { key: 'status', header: 'Status', render: (i) => statusBadge(i.status) },
          {
            key: 'actions',
            header: '',
            className: 'text-right',
            render: (i) =>
              canPay && i.status !== 'PAID' ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setErrorMsg(null);
                    setPayingInvoice(i);
                    setPayAmount(i.outstanding);
                  }}
                >
                  Record Payment
                </Button>
              ) : null,
          },
        ]}
        data={invoicesData?.data ?? []}
        keyFn={(i) => i.id}
        loading={isLoading}
        emptyIcon="🧾"
        emptyTitle="No supplier invoices yet"
        emptyMessage="Record supplier bills to track ETB and USD accounts payable separately."
      />

      <Modal open={showCreate} title="New Supplier Invoice" onClose={() => setShowCreate(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!supplierId || !invoiceRef.trim() || !amount.trim()) {
              setErrorMsg('Supplier, invoice reference, and amount are required.');
              return;
            }
            createMutation.mutate();
          }}
          className="space-y-3"
        >
          {errorMsg && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMsg}</div>}
          <Select
            label="Supplier"
            required
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            options={[{ value: '', label: 'Select supplier' }, ...suppliers.map((s) => ({ value: s.id, label: s.name }))]}
          />
          <Select
            label="Linked PO (optional)"
            value={poId}
            onChange={(e) => setPoId(e.target.value)}
            options={[
              { value: '', label: 'None' },
              ...orders.filter((o) => !supplierId || o.supplier.id === supplierId).map((o) => ({ value: o.id, label: `${o.poNumber} (${o.currency ?? 'Unclassified'})` })),
            ]}
          />
          <Input label="Supplier Invoice Ref" required value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Amount" required type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <Select
              label="Currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as '' | 'ETB' | 'USD')}
              options={[{ value: '', label: 'Inherit / Unclassified' }, ...CURRENCY_OPTIONS]}
            />
          </div>
          <Input label="Due Date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending}>Create Invoice</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!payingInvoice} title={payingInvoice ? `Pay ${payingInvoice.invoiceRef}` : 'Record Payment'} onClose={() => setPayingInvoice(null)}>
        {payingInvoice && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              payMutation.mutate();
            }}
            className="space-y-3"
          >
            <div className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
              Outstanding: <span className="font-semibold">{formatCurrency(payingInvoice.outstanding, payingInvoice.currency)}</span>
            </div>
            {errorMsg && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMsg}</div>}
            <Input label="Payment Amount" required type="number" min="0.01" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
            <Select
              label="Method"
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
              options={[
                { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
                { value: 'CASH', label: 'Cash' },
                { value: 'CARD', label: 'Card' },
                { value: 'MOBILE_MONEY', label: 'Mobile Money' },
                { value: 'OTHER', label: 'Other' },
              ]}
            />
            <Input label="Reference" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Optional receipt / wire ref" />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" type="button" onClick={() => setPayingInvoice(null)}>Cancel</Button>
              <Button type="submit" loading={payMutation.isPending}>Save Payment</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function SupplierReturnsTab() {
  const qc = useQueryClient();
  const canReturn = useAuthStore((s) => s.hasPermission('purchasing:return'));

  const [showCreate, setShowCreate] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [supplierId, setSupplierId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [currency, setCurrency] = useState<'' | 'ETB' | 'USD'>('ETB');
  const [reason, setReason] = useState('');
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitCost, setUnitCost] = useState('0.00');
  const [fromState, setFromState] = useState<'ON_HAND' | 'DAMAGED'>('ON_HAND');

  const { data: returnsData, isLoading } = useQuery({
    queryKey: ['supplier-returns'],
    queryFn: () => purchasingService.listReturns({ limit: 50 }),
  });
  const { data: suppliersData } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => suppliersService.getAll({ limit: 100 }),
  });
  const { data: warehousesData } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => branchesService.getWarehouses(),
  });
  const { data: variantsData } = useQuery({
    queryKey: ['pos-variants'],
    queryFn: () => productsService.getVariants({ limit: 100 }),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['supplier-returns'] });
    qc.invalidateQueries({ queryKey: ['inventory'] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      purchasingService.createReturn({
        supplierId,
        warehouseId,
        currency: currency === 'ETB' || currency === 'USD' ? currency : undefined,
        reason: reason.trim(),
        items: [{ variantId, quantity, unitCost, fromState }],
      }),
    onSuccess: () => {
      invalidate();
      setShowCreate(false);
      setReason('');
      setErrorMsg(null);
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => purchasingService.approveReturn(id),
    onSuccess: () => { setErrorMsg(null); invalidate(); },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => purchasingService.cancelReturn(id),
    onSuccess: () => { setErrorMsg(null); invalidate(); },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const suppliers = suppliersData?.data ?? [];
  const warehouses = warehousesData?.data ?? [];
  const variants = variantsData?.data ?? [];

  return (
    <div className="space-y-4">
      {errorMsg && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMsg}</div>}
      <div className="flex justify-end">
        {canReturn && (
          <Button
            onClick={() => {
              setErrorMsg(null);
              setSupplierId(suppliers[0]?.id ?? '');
              setWarehouseId(warehouses[0]?.id ?? '');
              setShowCreate(true);
            }}
          >
            + New Supplier Return
          </Button>
        )}
      </div>

      <DataTable
        columns={[
          { key: 'id', header: 'Return', render: (r) => <span className="font-mono text-xs">{r.id.slice(0, 10)}</span> },
          { key: 'supplier', header: 'Supplier', render: (r) => r.supplier.name },
          { key: 'reason', header: 'Reason', render: (r) => r.reason },
          { key: 'total', header: 'Value', className: 'text-right font-semibold', render: (r) => formatCurrency(r.totalAmount ?? '0', r.currency) },
          { key: 'status', header: 'Status', render: (r) => statusBadge(r.status) },
          {
            key: 'actions',
            header: '',
            className: 'text-right',
            render: (r) =>
              canReturn && r.status === 'PENDING' ? (
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="danger" loading={cancelMutation.isPending} onClick={() => cancelMutation.mutate(r.id)}>
                    Cancel
                  </Button>
                  <Button size="sm" loading={approveMutation.isPending} onClick={() => approveMutation.mutate(r.id)}>
                    Approve &amp; Deduct
                  </Button>
                </div>
              ) : null,
          },
        ]}
        data={returnsData?.data ?? []}
        keyFn={(r) => r.id}
        loading={isLoading}
        emptyIcon="↩"
        emptyTitle="No supplier returns yet"
        emptyMessage="Create a supplier return to send defective or excess goods back to vendors."
      />

      <Modal open={showCreate} title="New Supplier Return" onClose={() => setShowCreate(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!supplierId || !warehouseId || !variantId || !reason.trim()) {
              setErrorMsg('Supplier, warehouse, variant, and reason are required.');
              return;
            }
            createMutation.mutate();
          }}
          className="space-y-3"
        >
          {errorMsg && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMsg}</div>}
          <Select label="Supplier" required value={supplierId} onChange={(e) => setSupplierId(e.target.value)} options={[{ value: '', label: 'Select supplier' }, ...suppliers.map((s) => ({ value: s.id, label: s.name }))]} />
          <Select label="Source Warehouse" required value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} options={[{ value: '', label: 'Select warehouse' }, ...warehouses.map((w) => ({ value: w.id, label: w.name }))]} />
          <Select label="Variant" required value={variantId} onChange={(e) => setVariantId(e.target.value)} options={[{ value: '', label: 'Select variant' }, ...variants.map((v) => ({ value: v.id, label: `${v.sku} — ${v.product.name}` }))]} />
          <div className="grid grid-cols-3 gap-2">
            <Input label="Qty" required type="number" min="0.0001" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            <Input label="Unit Cost" required type="number" min="0" step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
            <Select label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value as '' | 'ETB' | 'USD')} options={[{ value: '', label: 'Unclassified' }, ...CURRENCY_OPTIONS]} />
          </div>
          <Select label="Stock State" value={fromState} onChange={(e) => setFromState(e.target.value as 'ON_HAND' | 'DAMAGED')} options={[{ value: 'ON_HAND', label: 'On Hand' }, { value: 'DAMAGED', label: 'Damaged' }]} />
          <Input label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Defective units / wrong shipment" />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending}>Create Return</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
