import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { wholesaleService, Quotation, SalesOrder, WholesaleInvoice } from '../../services/wholesale.service';
import { customersService } from '../../services/customers.service';
import { branchesService } from '../../services/branches.service';
import { productsService } from '../../services/products.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { statusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';
import { ProductImage } from '../../components/ui/ProductImage';
import { CURRENCY_OPTIONS, SupportedCurrency, formatCurrency } from '../../utils/currency';

type Tab = 'quotations' | 'orders' | 'invoices' | 'receivables';
interface QuoteLine { variantId: string; quantity: string; discountPct: string }

export function WholesalePage() {
  const qc = useQueryClient();
  const canCreate = useAuthStore((s) => s.hasPermission('wholesale:create'));
  const canEdit = useAuthStore((s) => s.hasPermission('wholesale:edit'));
  const canInvoice = useAuthStore((s) => s.hasPermission('wholesale:invoice'));
  const canPay = useAuthStore((s) => s.hasPermission('wholesale:pay'));
  const canCredit = useAuthStore((s) => s.hasPermission('wholesale:credit'));
  const canFinance = useAuthStore((s) => s.hasPermission('reports:finance'));

  const [tab, setTab] = useState<Tab>('quotations');
  const [actionError, setActionError] = useState<string | null>(null);

  // Create quotation modal
  const [showCreate, setShowCreate] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [quoteCurrency, setQuoteCurrency] = useState<SupportedCurrency>('ETB');
  const [validUntil, setValidUntil] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<QuoteLine[]>([{ variantId: '', quantity: '1', discountPct: '0' }]);

  // Fulfill order modal
  const [fulfillTarget, setFulfillTarget] = useState<SalesOrder | null>(null);
  const [fulfillWarehouseId, setFulfillWarehouseId] = useState('');

  // Record payment modal
  const [payTarget, setPayTarget] = useState<WholesaleInvoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('BANK_TRANSFER');
  const [payRef, setPayRef] = useState('');

  // Invoice detail & credit note modal
  const [invoiceDetailId, setInvoiceDetailId] = useState<string | null>(null);
  const [cnReason, setCnReason] = useState('');
  const [cnDrafts, setCnDrafts] = useState<Record<string, { selected: boolean; quantity: string; unitPrice: string }>>({});
  const [cnSuccess, setCnSuccess] = useState<string | null>(null);

  const { data: quotations, isLoading: lq, error: eq } = useQuery({
    queryKey: ['quotations'],
    queryFn: () => wholesaleService.getQuotations({ limit: 50 }),
    enabled: tab === 'quotations',
  });
  const { data: orders, isLoading: lo, error: eo } = useQuery({
    queryKey: ['orders'],
    queryFn: () => wholesaleService.getOrders({ limit: 50 }),
    enabled: tab === 'orders',
  });
  const { data: invoices, isLoading: li, error: ei } = useQuery({
    queryKey: ['w-invoices'],
    queryFn: () => wholesaleService.getInvoices({ limit: 50 }),
    enabled: tab === 'invoices',
  });
  const { data: receivables, isLoading: lr, error: er } = useQuery({
    queryKey: ['receivables'],
    queryFn: () => wholesaleService.getReceivables({ limit: 50 }),
    enabled: tab === 'receivables' && canFinance,
  });

  const { data: customersData } = useQuery({
    queryKey: ['customers-wholesale'],
    queryFn: () => customersService.getAll({ limit: 100 }),
    enabled: showCreate,
  });
  const { data: branchesData } = useQuery({
    queryKey: ['branches'],
    queryFn: branchesService.getBranches,
    enabled: showCreate,
  });
  const { data: warehousesData } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => branchesService.getWarehouses(),
    enabled: !!fulfillTarget,
  });
  const { data: variantsData } = useQuery({
    queryKey: ['pos-variants'],
    queryFn: () => productsService.getVariants({ limit: 100 }),
    enabled: showCreate,
  });
  const { data: invoiceDetailData, isLoading: invoiceDetailLoading } = useQuery({
    queryKey: ['w-invoice-detail', invoiceDetailId],
    queryFn: () => wholesaleService.getInvoice(invoiceDetailId!),
    enabled: !!invoiceDetailId,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['quotations'] });
    qc.invalidateQueries({ queryKey: ['orders'] });
    qc.invalidateQueries({ queryKey: ['w-invoices'] });
    qc.invalidateQueries({ queryKey: ['receivables'] });
    qc.invalidateQueries({ queryKey: ['inventory'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const createQuoteMutation = useMutation({
    mutationFn: () =>
      wholesaleService.createQuotation({
        customerId,
        branchId,
        currency: quoteCurrency,
        validUntil: validUntil || undefined,
        notes: notes.trim() || undefined,
        items: lines.filter((l) => l.variantId).map((l) => ({
          variantId: l.variantId,
          quantity: l.quantity,
          discountPct: parseFloat(l.discountPct || '0') > 0 ? l.discountPct : undefined,
        })),
      }),
    onSuccess: () => {
      setActionError(null);
      setShowCreate(false);
      setLines([{ variantId: '', quantity: '1', discountPct: '0' }]);
      setNotes('');
      setValidUntil('');
      invalidate();
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const sendMutation = useMutation({
    mutationFn: (id: string) => wholesaleService.sendQuotation(id),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });
  const declineMutation = useMutation({
    mutationFn: (id: string) => wholesaleService.declineQuotation(id),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });
  const convertMutation = useMutation({
    mutationFn: (id: string) => wholesaleService.convertToOrder(id),
    onSuccess: () => { setActionError(null); invalidate(); setTab('orders'); },
    onError: (err: Error) => setActionError(err.message),
  });
  const cancelOrderMutation = useMutation({
    mutationFn: (id: string) => wholesaleService.cancelOrder(id),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (err: Error) => setActionError(err.message),
  });
  const fulfillMutation = useMutation({
    mutationFn: () => wholesaleService.fulfillOrder(fulfillTarget!.id, { warehouseId: fulfillWarehouseId }),
    onSuccess: () => {
      setActionError(null);
      setFulfillTarget(null);
      invalidate();
      setTab('invoices');
    },
    onError: (err: Error) => setActionError(err.message),
  });
  const paymentMutation = useMutation({
    mutationFn: () =>
      wholesaleService.recordPayment(payTarget!.id, {
        method: payMethod,
        amount: payAmount.trim(),
        reference: payRef.trim() || undefined,
      }),
    onSuccess: () => {
      setActionError(null);
      setPayTarget(null);
      setPayAmount('');
      setPayRef('');
      invalidate();
    },
    onError: (err: Error) => setActionError(err.message),
  });
  const creditNoteMutation = useMutation({
    mutationFn: (items: { variantId: string; quantity: string; unitPrice?: string }[]) =>
      wholesaleService.issueCreditNote(invoiceDetailId!, {
        reason: cnReason.trim(),
        items,
      }),
    onSuccess: () => {
      setActionError(null);
      setCnSuccess('Credit note issued successfully.');
      setCnReason('');
      setCnDrafts({});
      qc.invalidateQueries({ queryKey: ['w-invoice-detail', invoiceDetailId] });
      invalidate();
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const invoiceDetail = invoiceDetailData?.data;

  const currentError = tab === 'quotations' ? eq : tab === 'orders' ? eo : tab === 'invoices' ? ei : er;
  const tabs: { key: Tab; label: string }[] = [
    { key: 'quotations', label: 'Quotations' },
    { key: 'orders', label: 'Sales Orders' },
    { key: 'invoices', label: 'Invoices' },
    ...(canFinance ? [{ key: 'receivables' as Tab, label: 'Receivables' }] : []),
  ];

  const handleCreateQuote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId) { setActionError('Select a customer'); return; }
    if (!branchId) { setActionError('Select a branch'); return; }
    const active = lines.filter((l) => l.variantId);
    if (active.length === 0) { setActionError('Add at least one product line'); return; }
    for (const l of active) {
      if (!/^\d+(\.\d{1,4})?$/.test(l.quantity) || parseFloat(l.quantity) <= 0) {
        setActionError('Quantities must be greater than 0');
        return;
      }
      const d = parseFloat(l.discountPct || '0');
      if (!Number.isFinite(d) || d < 0 || d > 100) {
        setActionError('Discount % must be between 0 and 100');
        return;
      }
    }
    setActionError(null);
    createQuoteMutation.mutate();
  };

  return (
    <div>
      <PageHeader
        title="Wholesale"
        subtitle="Quotations, sales orders, invoices and receivables"
        action={
          canCreate ? (
            <Button
              onClick={() => {
                setActionError(null);
                setShowCreate(true);
              }}
            >
              + New Quotation
            </Button>
          ) : undefined
        }
      />

      {actionError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}
      {currentError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load {tab}: {currentError.message}
        </div>
      )}

      <div className="mb-5 flex w-fit gap-1 rounded-xl border border-gray-200 bg-white p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => { setActionError(null); setTab(t.key); }}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              tab === t.key ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'quotations' && (
        <DataTable<Quotation>
          columns={[
            { key: 'ref', header: 'Reference', render: (q) => <span className="font-mono text-xs">{q.quotationRef}</span> },
            { key: 'customer', header: 'Customer', render: (q) => q.customer.name },
            { key: 'items', header: 'Items', render: (q) => q._count?.items ?? '—', className: 'text-center' },
            { key: 'total', header: 'Total', render: (q) => formatCurrency(q.total, q.currency), className: 'text-right font-semibold' },
            { key: 'validUntil', header: 'Valid Until', render: (q) => (q.validUntil ? new Date(q.validUntil).toLocaleDateString() : '—') },
            { key: 'status', header: 'Status', render: (q) => statusBadge(q.status) },
            {
              key: 'actions',
              header: '',
              className: 'text-right',
              render: (q) => (
                <div className="flex justify-end gap-1.5">
                  {q.status === 'DRAFT' && canEdit && (
                    <Button size="sm" variant="secondary" loading={sendMutation.isPending} onClick={() => sendMutation.mutate(q.id)}>
                      Send
                    </Button>
                  )}
                  {['DRAFT', 'SENT', 'ACCEPTED'].includes(q.status) && canCreate && (
                    <Button size="sm" loading={convertMutation.isPending} onClick={() => convertMutation.mutate(q.id)}>
                      Convert
                    </Button>
                  )}
                  {['DRAFT', 'SENT'].includes(q.status) && canEdit && (
                    <Button size="sm" variant="danger" loading={declineMutation.isPending} onClick={() => declineMutation.mutate(q.id)}>
                      Decline
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
          data={quotations?.data ?? []}
          keyFn={(q) => q.id}
          loading={lq}
          emptyIcon="📄"
          emptyTitle="No quotations yet"
          emptyMessage="Create a wholesale quotation to price bulk orders for B2B customers."
          emptyAction={
            canCreate ? (
              <Button size="sm" onClick={() => { setActionError(null); setShowCreate(true); }}>
                + New Quotation
              </Button>
            ) : undefined
          }
        />
      )}

      {tab === 'orders' && (
        <DataTable<SalesOrder>
          columns={[
            { key: 'ref', header: 'Order Ref', render: (o) => <span className="font-mono text-xs">{o.orderRef}</span> },
            { key: 'customer', header: 'Customer', render: (o) => o.customer.name },
            { key: 'total', header: 'Total', render: (o) => formatCurrency(o.total, o.currency), className: 'text-right font-semibold' },
            { key: 'terms', header: 'Terms', render: (o) => `Net ${o.paymentTermDays}` },
            { key: 'status', header: 'Status', render: (o) => statusBadge(o.status) },
            {
              key: 'actions',
              header: '',
              className: 'text-right',
              render: (o) => (
                <div className="flex justify-end gap-1.5">
                  {!['FULFILLED', 'CANCELLED'].includes(o.status) && canInvoice && (
                    <Button size="sm" onClick={() => { setActionError(null); setFulfillWarehouseId(''); setFulfillTarget(o); }}>
                      Fulfill &amp; Invoice
                    </Button>
                  )}
                  {!['FULFILLED', 'CANCELLED'].includes(o.status) && canEdit && (
                    <Button size="sm" variant="danger" loading={cancelOrderMutation.isPending} onClick={() => cancelOrderMutation.mutate(o.id)}>
                      Cancel
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
          data={orders?.data ?? []}
          keyFn={(o) => o.id}
          loading={lo}
          emptyIcon="📦"
          emptyTitle="No sales orders yet"
          emptyMessage="Convert an approved quotation to reserve stock and create a sales order."
          emptyAction={
            <Button size="sm" variant="secondary" onClick={() => setTab('quotations')}>
              View Quotations
            </Button>
          }
        />
      )}

      {tab === 'invoices' && (
        <DataTable<WholesaleInvoice>
          columns={[
            { key: 'inv', header: 'Invoice', render: (i) => <span className="font-mono text-xs">{i.invoiceNumber}</span> },
            { key: 'customer', header: 'Customer', render: (i) => i.order.customer.name },
            { key: 'total', header: 'Total', render: (i) => formatCurrency(i.total, i.currency), className: 'text-right font-semibold' },
            { key: 'paid', header: 'Paid', render: (i) => formatCurrency(i.paidAmount, i.currency), className: 'text-right' },
            {
              key: 'outstanding',
              header: 'Outstanding',
              className: 'text-right font-semibold text-amber-600',
              render: (i) => formatCurrency(parseFloat(i.total) - parseFloat(i.paidAmount), i.currency),
            },
            { key: 'dueDate', header: 'Due', render: (i) => (i.dueDate ? new Date(i.dueDate).toLocaleDateString() : '—') },
            { key: 'status', header: 'Status', render: (i) => statusBadge(i.status) },
            {
              key: 'actions',
              header: '',
              className: 'text-right',
              render: (i) => {
                const rem = parseFloat(i.total) - parseFloat(i.paidAmount);
                return (
                  <div className="flex justify-end gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setActionError(null);
                        setCnSuccess(null);
                        setCnReason('');
                        setCnDrafts({});
                        setInvoiceDetailId(i.id);
                      }}
                    >
                      View
                    </Button>
                    {!['PAID', 'VOIDED'].includes(i.status) && rem > 0 && canPay && (
                      <Button
                        size="sm"
                        onClick={() => {
                          setActionError(null);
                          setPayTarget(i);
                          setPayAmount(rem.toFixed(2));
                        }}
                      >
                        Record Payment
                      </Button>
                    )}
                  </div>
                );
              },
            },
          ]}
          data={invoices?.data ?? []}
          keyFn={(i) => i.id}
          loading={li}
          emptyIcon="🧾"
          emptyTitle="No wholesale invoices yet"
          emptyMessage="Fulfill a sales order to dispatch stock and issue a wholesale invoice."
          emptyAction={
            <Button size="sm" variant="secondary" onClick={() => setTab('orders')}>
              View Sales Orders
            </Button>
          }
        />
      )}

      {tab === 'receivables' && (
        <DataTable<WholesaleInvoice>
          columns={[
            { key: 'inv', header: 'Invoice', render: (i) => <span className="font-mono text-xs">{i.invoiceNumber}</span> },
            { key: 'customer', header: 'Customer', render: (i) => i.order.customer.name },
            {
              key: 'outstanding',
              header: 'Outstanding',
              className: 'text-right font-bold text-red-600',
              render: (i) => formatCurrency(parseFloat(i.total) - parseFloat(i.paidAmount), i.currency),
            },
            { key: 'dueDate', header: 'Due Date', render: (i) => (i.dueDate ? new Date(i.dueDate).toLocaleDateString() : '—') },
            { key: 'status', header: 'Status', render: (i) => statusBadge(i.isOverdue ? 'OVERDUE' : i.status) },
          ]}
          data={receivables?.data ?? []}
          keyFn={(i) => i.id}
          loading={lr}
          emptyIcon="✅"
          emptyTitle="No outstanding receivables"
          emptyMessage="All issued wholesale invoices are paid or no invoices have been issued yet."
        />
      )}

      {/* Create Quotation Modal */}
      <Modal open={showCreate} title="New Wholesale Quotation" onClose={() => setShowCreate(false)} size="lg">
        <form onSubmit={handleCreateQuote} noValidate className="space-y-4">
          {actionError && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</div>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Select
              label="Currency"
              required
              value={quoteCurrency}
              onChange={(e) => setQuoteCurrency(e.target.value as SupportedCurrency)}
              options={CURRENCY_OPTIONS}
            />
            <Input label="Valid Until" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
            <Input label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional quote note" />
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-700">Items *</span>
              <button
                type="button"
                className="text-xs font-semibold text-blue-600 hover:underline"
                onClick={() => setLines((p) => [...p, { variantId: '', quantity: '1', discountPct: '0' }])}
              >
                + Add line
              </button>
            </div>
            <div className="space-y-2">
              {lines.map((line, idx) => {
                const selectedVariant = (variantsData?.data ?? []).find((v) => v.id === line.variantId);
                return (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <div className="col-span-6 flex items-center gap-2">
                      <ProductImage
                        src={selectedVariant?.imageUrl || selectedVariant?.product.imageUrl}
                        alt={selectedVariant?.product.name ?? 'Selected product'}
                        size="sm"
                      />
                      <select
                        value={line.variantId}
                        onChange={(e) => setLines((p) => p.map((l, i) => (i === idx ? { ...l, variantId: e.target.value } : l)))}
                        className="min-w-0 flex-1 rounded-lg border border-gray-300 px-2.5 py-2 text-xs outline-none focus:border-blue-500"
                      >
                        <option value="">Select product variant</option>
                        {(variantsData?.data ?? []).map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.sku} — {v.product.name} ({formatCurrency(v.wholesalePrice, v.priceCurrency)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={line.quantity}
                      onChange={(e) => setLines((p) => p.map((l, i) => (i === idx ? { ...l, quantity: e.target.value } : l)))}
                      className="col-span-3 rounded-lg border border-gray-300 px-2 py-2 text-right text-xs outline-none focus:border-blue-500"
                      placeholder="Qty"
                    />
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="1"
                      value={line.discountPct}
                      onChange={(e) => setLines((p) => p.map((l, i) => (i === idx ? { ...l, discountPct: e.target.value } : l)))}
                      className="col-span-2 rounded-lg border border-gray-300 px-2 py-2 text-right text-xs outline-none focus:border-blue-500"
                      placeholder="Disc%"
                    />
                    {lines.length > 1 && (
                      <button type="button" className="col-span-1 text-red-500" onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}>
                        ✕
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button type="submit" loading={createQuoteMutation.isPending}>Create Quotation</Button>
          </div>
        </form>
      </Modal>

      {/* Fulfill Order Modal */}
      <Modal open={!!fulfillTarget} title={fulfillTarget ? `Fulfill ${fulfillTarget.orderRef}` : 'Fulfill Order'} onClose={() => setFulfillTarget(null)}>
        <div className="space-y-4">
          {actionError && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</div>}
          <Select
            label="Dispatch Warehouse"
            required
            value={fulfillWarehouseId}
            onChange={(e) => setFulfillWarehouseId(e.target.value)}
            options={[
              { value: '', label: 'Select warehouse' },
              ...(warehousesData?.data ?? []).map((w) => ({ value: w.id, label: `${w.branch.name} — ${w.name}` })),
            ]}
          />
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setFulfillTarget(null)}>Cancel</Button>
            <Button loading={fulfillMutation.isPending} disabled={!fulfillWarehouseId} onClick={() => fulfillMutation.mutate()}>
              Fulfill &amp; Issue Invoice
            </Button>
          </div>
        </div>
      </Modal>

      {/* Invoice Detail & Credit Notes Modal */}
      <Modal
        open={!!invoiceDetailId}
        title={invoiceDetail ? `Invoice — ${invoiceDetail.invoiceNumber}` : 'Invoice Detail'}
        onClose={() => setInvoiceDetailId(null)}
        size="lg"
      >
        {invoiceDetailLoading || !invoiceDetail ? (
          <div className="py-8 text-center text-sm text-gray-400">Loading invoice…</div>
        ) : (
          <div className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 p-3 text-sm">
              <div>
                <div className="font-semibold text-gray-900">{invoiceDetail.order.customer.name}</div>
                <div className="text-xs text-gray-500">Order: {invoiceDetail.order.orderRef}</div>
              </div>
              {statusBadge(invoiceDetail.status)}
            </div>

            {actionError && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</div>}
            {cnSuccess && <div className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{cnSuccess}</div>}

            <div className="overflow-hidden rounded-lg border border-gray-200">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Item</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Unit Price</th>
                    <th className="px-3 py-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(invoiceDetail.items ?? []).map((item) => (
                    <tr key={item.id} className="border-t border-gray-100">
                      <td className="px-3 py-2">
                        <div className="font-medium">{item.productNameSnapshot}</div>
                        <div className="font-mono text-xs text-gray-400">{item.skuSnapshot}</div>
                      </td>
                      <td className="px-3 py-2 text-right">{parseFloat(item.quantity).toFixed(0)}</td>
                      <td className="px-3 py-2 text-right">{formatCurrency(item.unitPriceSnapshot, invoiceDetail.currency)}</td>
                      <td className="px-3 py-2 text-right font-semibold">{formatCurrency(item.lineTotal, invoiceDetail.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap justify-between gap-3 rounded-lg bg-gray-50 p-3 text-xs">
              <div>Total: <strong>{formatCurrency(invoiceDetail.total, invoiceDetail.currency)}</strong></div>
              <div>Paid: <strong>{formatCurrency(invoiceDetail.paidAmount, invoiceDetail.currency)}</strong></div>
              <div className="text-amber-700">
                Outstanding: <strong>{formatCurrency(parseFloat(invoiceDetail.total) - parseFloat(invoiceDetail.paidAmount), invoiceDetail.currency)}</strong>
              </div>
            </div>

            {(invoiceDetail.creditNotes ?? []).length > 0 && (
              <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/40 p-3 text-xs">
                <div className="font-bold uppercase text-amber-800">Issued Credit Notes</div>
                {(invoiceDetail.creditNotes ?? []).map((cn) => (
                  <div key={cn.id} className="space-y-1 rounded bg-white p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold">{cn.creditNoteRef}</span>
                      <span className="font-bold text-amber-700">−{formatCurrency(cn.amount, invoiceDetail.currency)}</span>
                    </div>
                    <div className="text-gray-600">{cn.reason}</div>
                    {(cn.items ?? []).length > 0 && (
                      <div className="text-[11px] text-gray-500">
                        {(cn.items ?? [])
                          .map((ci) => `${parseFloat(ci.quantity)}× ${ci.productNameSnapshot} (${formatCurrency(ci.unitPriceSnapshot, invoiceDetail.currency)})`)
                          .join(', ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {canCredit && invoiceDetail.status !== 'VOIDED' && (invoiceDetail.items ?? []).length > 0 && (
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  if (cnReason.trim().length < 3) {
                    setActionError('Enter a credit note reason (at least 3 characters).');
                    return;
                  }
                  const items: { variantId: string; quantity: string; unitPrice?: string }[] = [];
                  for (const item of invoiceDetail.items ?? []) {
                    const draft = cnDrafts[item.variantId];
                    if (!draft?.selected) continue;
                    const qty = parseFloat(draft.quantity);
                    if (!Number.isFinite(qty) || qty <= 0) {
                      setActionError(`Credit quantity for ${item.skuSnapshot} must be greater than 0.`);
                      return;
                    }
                    const price = draft.unitPrice.trim();
                    if (price && (!/^\d+(\.\d{1,4})?$/.test(price) || parseFloat(price) <= 0)) {
                      setActionError(`Unit price for ${item.skuSnapshot} must be a valid positive number.`);
                      return;
                    }
                    items.push({
                      variantId: item.variantId,
                      quantity: qty.toFixed(4),
                      unitPrice: price || undefined,
                    });
                  }
                  if (items.length === 0) {
                    setActionError('Select at least one invoice line item for the credit note.');
                    return;
                  }
                  setActionError(null);
                  creditNoteMutation.mutate(items);
                }}
                className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3"
              >
                <div className="text-xs font-bold uppercase text-blue-800">Issue Credit Note</div>
                <div className="space-y-2">
                  {(invoiceDetail.items ?? []).map((item) => {
                    const draft = cnDrafts[item.variantId] ?? {
                      selected: false,
                      quantity: '1',
                      unitPrice: parseFloat(item.unitPriceSnapshot).toFixed(2),
                    };
                    return (
                      <div key={item.id} className="grid grid-cols-12 items-center gap-2 rounded bg-white p-2 text-xs">
                        <label className="col-span-6 flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={draft.selected}
                            onChange={(e) =>
                              setCnDrafts((prev) => ({
                                ...prev,
                                [item.variantId]: { ...draft, selected: e.target.checked },
                              }))
                            }
                          />
                          <span className="truncate">
                            <strong>{item.productNameSnapshot}</strong> ({item.skuSnapshot}) · sold {parseFloat(item.quantity)}
                          </span>
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          disabled={!draft.selected}
                          value={draft.quantity}
                          placeholder="Qty"
                          onChange={(e) =>
                            setCnDrafts((prev) => ({
                              ...prev,
                              [item.variantId]: { ...draft, quantity: e.target.value },
                            }))
                          }
                          className="col-span-3 rounded border border-gray-300 px-2 py-1 text-right disabled:bg-gray-50"
                        />
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          disabled={!draft.selected}
                          value={draft.unitPrice}
                          placeholder="Price"
                          onChange={(e) =>
                            setCnDrafts((prev) => ({
                              ...prev,
                              [item.variantId]: { ...draft, unitPrice: e.target.value },
                            }))
                          }
                          className="col-span-3 rounded border border-gray-300 px-2 py-1 text-right disabled:bg-gray-50"
                        />
                      </div>
                    );
                  })}
                </div>
                <Input
                  label="Reason"
                  required
                  value={cnReason}
                  onChange={(e) => setCnReason(e.target.value)}
                  placeholder="e.g. Damaged shipment or price adjustment"
                />
                <div className="flex justify-end">
                  <Button type="submit" size="sm" loading={creditNoteMutation.isPending}>
                    Issue Credit Note
                  </Button>
                </div>
              </form>
            )}

            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setInvoiceDetailId(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Record Payment Modal */}
      <Modal open={!!payTarget} title={payTarget ? `Record Payment — ${payTarget.invoiceNumber}` : 'Payment'} onClose={() => setPayTarget(null)}>
        <div className="space-y-4">
          {actionError && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</div>}
          <Select
            label="Method"
            value={payMethod}
            onChange={(e) => setPayMethod(e.target.value)}
            options={[
              { value: 'CASH', label: 'Cash' },
              { value: 'CARD', label: 'Card' },
              { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
              { value: 'MOBILE_MONEY', label: 'Mobile Money' },
              { value: 'OTHER', label: 'Other' },
            ]}
          />
          <Input label="Amount" type="number" step="0.01" min="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
          <Input label="Reference" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Optional bank/transfer ref" />
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setPayTarget(null)}>Cancel</Button>
            <Button
              loading={paymentMutation.isPending}
              onClick={() => {
                if (!/^\d+(\.\d{1,4})?$/.test(payAmount.trim()) || parseFloat(payAmount) <= 0) {
                  setActionError('Enter a valid positive payment amount');
                  return;
                }
                paymentMutation.mutate();
              }}
            >
              Save Payment
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
