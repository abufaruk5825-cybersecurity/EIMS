import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { salesService, SaleReturn } from '../../services/sales.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Badge, statusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';
import { printSaleReceipt } from '../../utils/receiptPrint';
import { formatCurrency, formatCurrencyBreakdown } from '../../utils/currency';

type Tab = 'sales' | 'returns';

interface ReturnDraft {
  selected: boolean;
  quantity: string;
  condition: 'RESALEABLE' | 'DAMAGED' | 'QUARANTINE';
}

export function SalesPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const canCreateSale = useAuthStore((s) => s.hasPermission('sales:create'));
  const canVoid = useAuthStore((s) => s.hasPermission('sales:void'));
  const canReturn = useAuthStore((s) => s.hasPermission('sales:return'));

  const [tab, setTab] = useState<Tab>('sales');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [showReturnForm, setShowReturnForm] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [refundMethod, setRefundMethod] = useState('CASH');
  const [returnDrafts, setReturnDrafts] = useState<Record<string, ReturnDraft>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['sales', from, to],
    queryFn: () => salesService.getSales({ from: from || undefined, to: to || undefined, limit: 50 }),
    enabled: tab === 'sales',
  });

  const { data: returnsData, isLoading: returnsLoading, error: returnsError } = useQuery({
    queryKey: ['sales-returns'],
    queryFn: () => salesService.getReturns({ limit: 50 }),
    enabled: tab === 'returns',
  });

  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: ['sale-detail', selectedId],
    queryFn: () => salesService.getSale(selectedId!),
    enabled: !!selectedId,
  });

  const voidMutation = useMutation({
    mutationFn: () => salesService.voidSale(selectedId!, voidReason.trim()),
    onSuccess: () => {
      setActionError(null);
      setVoidReason('');
      setSelectedId(null);
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const returnMutation = useMutation({
    mutationFn: (items: { variantId: string; quantity: string; condition: string }[]) =>
      salesService.createReturn({
        saleId: selectedId!,
        items,
        reason: returnReason.trim(),
        refundMethod: refundMethod || undefined,
      }),
    onSuccess: () => {
      setActionError(null);
      setActionSuccess('Return processed and stock updated.');
      setShowReturnForm(false);
      setReturnReason('');
      setReturnDrafts({});
      qc.invalidateQueries({ queryKey: ['sale-detail', selectedId] });
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['sales-returns'] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const rows = data?.data ?? [];
  const returnRows: SaleReturn[] = returnsData?.data ?? [];
  const detail = detailData?.data;
  const revenueByCurrency: Record<string, string> = {};
  for (const r of rows) {
    const key = r.currency === 'ETB' || r.currency === 'USD' ? r.currency : 'UNSPECIFIED';
    revenueByCurrency[key] = (
      (parseFloat(revenueByCurrency[key] ?? '0') || 0) + parseFloat(r.total)
    ).toFixed(4);
  }

  // Compute previously returned qty per variant for the selected sale
  const alreadyReturnedByVariant = new Map<string, number>();
  for (const r of detail?.returns ?? []) {
    if (r.status === 'REJECTED') continue;
    for (const ri of r.items ?? []) {
      alreadyReturnedByVariant.set(
        ri.variantId,
        (alreadyReturnedByVariant.get(ri.variantId) ?? 0) + parseFloat(ri.quantity),
      );
    }
  }

  const openReceipt = (id: string) => {
    setActionError(null);
    setActionSuccess(null);
    setVoidReason('');
    setShowReturnForm(false);
    setReturnReason('');
    setReturnDrafts({});
    setSelectedId(id);
  };

  const handleOpenReturnForm = () => {
    if (!detail) return;
    const nextDrafts: Record<string, ReturnDraft> = {};
    for (const item of detail.items ?? []) {
      const returned = alreadyReturnedByVariant.get(item.variantId) ?? 0;
      const returnable = Math.max(0, parseFloat(item.quantity) - returned);
      nextDrafts[item.variantId] = {
        selected: false,
        quantity: returnable > 0 ? '1' : '0',
        condition: 'RESALEABLE',
      };
    }
    setReturnDrafts(nextDrafts);
    setActionError(null);
    setActionSuccess(null);
    setShowReturnForm(true);
  };

  const handleSubmitReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    if (returnReason.trim().length < 3) {
      setActionError('Enter a return reason (at least 3 characters).');
      return;
    }
    const items: { variantId: string; quantity: string; condition: string }[] = [];
    for (const item of detail.items ?? []) {
      const draft = returnDrafts[item.variantId];
      if (!draft?.selected) continue;
      const returned = alreadyReturnedByVariant.get(item.variantId) ?? 0;
      const maxReturnable = Math.max(0, parseFloat(item.quantity) - returned);
      const qty = parseFloat(draft.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        setActionError(`Return quantity for ${item.skuSnapshot} must be greater than 0.`);
        return;
      }
      if (qty > maxReturnable) {
        setActionError(`Return quantity for ${item.skuSnapshot} exceeds returnable quantity (${maxReturnable}).`);
        return;
      }
      items.push({
        variantId: item.variantId,
        quantity: qty.toFixed(4),
        condition: draft.condition,
      });
    }
    if (items.length === 0) {
      setActionError('Select at least one item to return.');
      return;
    }
    setActionError(null);
    returnMutation.mutate(items);
  };

  return (
    <div>
      <PageHeader title="Retail Sales" subtitle="Completed POS transactions, receipts, voids, and returns" />

      <div className="mb-5 flex w-fit gap-1 rounded-xl border border-gray-200 bg-white p-1">
        <button
          onClick={() => setTab('sales')}
          className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            tab === 'sales' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          Sales History
        </button>
        <button
          onClick={() => setTab('returns')}
          className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            tab === 'returns' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          Returns
        </button>
      </div>

      {tab === 'sales' && (
        <>
          {error && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              Failed to load sales history: {error.message}
            </div>
          )}

          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-600">From</label>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-600">To</label>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
            </div>
            {(from || to) && (
              <Button size="sm" variant="secondary" onClick={() => { setFrom(''); setTo(''); }}>
                Clear
              </Button>
            )}
            <div className="ml-auto rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm">
              <span className="text-gray-500">Total revenue:</span>
              <span className="ml-2 font-bold text-blue-600">
                {formatCurrencyBreakdown(revenueByCurrency, 0)}
              </span>
            </div>
          </div>

          <DataTable
            columns={[
              { key: 'receiptNumber', header: 'Receipt', render: (s) => <span className="font-mono text-xs">{s.receiptNumber}</span> },
              { key: 'customer', header: 'Customer', render: (s) => s.customer?.name ?? <span className="text-gray-400">Walk-in</span> },
              { key: 'cashier', header: 'Cashier', render: (s) => `${s.cashier.firstName} ${s.cashier.lastName}` },
              { key: 'items', header: 'Items', render: (s) => s._count?.items ?? '—', className: 'text-center' },
              { key: 'total', header: 'Total', render: (s) => formatCurrency(s.total, s.currency), className: 'text-right font-semibold' },
              { key: 'completedAt', header: 'Date', render: (s) => new Date(s.completedAt).toLocaleString() },
              { key: 'status', header: 'Status', render: (s) => statusBadge(s.status) },
              {
                key: 'actions',
                header: '',
                className: 'text-right',
                render: (s) => (
                  <Button size="sm" variant="secondary" onClick={() => openReceipt(s.id)}>
                    Receipt
                  </Button>
                ),
              },
            ]}
            data={rows}
            keyFn={(s) => s.id}
            loading={isLoading}
            emptyIcon="🧾"
            emptyTitle="No retail sales recorded"
            emptyMessage="No sales match this date range. Complete a sale in Retail POS to generate receipts here."
            emptyAction={
              canCreateSale ? (
                <Button size="sm" onClick={() => navigate('/app/pos')}>
                  Open Retail POS
                </Button>
              ) : undefined
            }
          />
        </>
      )}

      {tab === 'returns' && (
        <>
          {returnsError && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              Failed to load returns: {returnsError.message}
            </div>
          )}
          <DataTable<SaleReturn>
            columns={[
              { key: 'receipt', header: 'Original Receipt', render: (r) => <span className="font-mono text-xs">{r.sale?.receiptNumber ?? r.saleId}</span> },
              { key: 'reason', header: 'Reason', render: (r) => r.reason },
              { key: 'items', header: 'Items', render: (r) => r.items?.length ?? 0, className: 'text-center' },
              {
                key: 'conditions',
                header: 'Conditions',
                render: (r) => (
                  <div className="flex flex-wrap gap-1">
                    {(r.items ?? []).map((item) => (
                      <Badge
                        key={item.id}
                        label={`${parseFloat(item.quantity)}× ${item.condition}`}
                        color={item.condition === 'RESALEABLE' ? 'green' : item.condition === 'QUARANTINE' ? 'amber' : 'red'}
                      />
                    ))}
                  </div>
                ),
              },
              { key: 'refundMethod', header: 'Method', render: (r) => r.refundMethod || '—' },
              { key: 'refundAmount', header: 'Refund', render: (r) => formatCurrency(r.refundAmount, r.currency), className: 'text-right font-semibold' },
              { key: 'createdAt', header: 'Date', render: (r) => new Date(r.createdAt).toLocaleString() },
              { key: 'status', header: 'Status', render: (r) => statusBadge(r.status) },
            ]}
            data={returnRows}
            keyFn={(r) => r.id}
            loading={returnsLoading}
            emptyIcon="↩"
            emptyTitle="No retail returns yet"
            emptyMessage="Open a completed sale receipt from Sales History to process a customer return."
            emptyAction={
              <Button size="sm" variant="secondary" onClick={() => setTab('sales')}>
                View Sales History
              </Button>
            }
          />
        </>
      )}

      <Modal
        open={!!selectedId}
        title={detail ? `Receipt — ${detail.receiptNumber}` : 'Sale Receipt'}
        onClose={() => setSelectedId(null)}
        size="lg"
      >
        {detailLoading || !detail ? (
          <div className="py-8 text-center text-sm text-gray-400">Loading receipt…</div>
        ) : (
          <div className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div>
                <div className="font-semibold text-gray-900">
                  {detail.customer?.name ?? 'Walk-in Customer'}
                </div>
                <div className="text-xs text-gray-500">
                  Cashier: {detail.cashier.firstName} {detail.cashier.lastName}
                  {detail.branch ? ` · ${detail.branch.name}` : ''}
                </div>
              </div>
              {statusBadge(detail.status)}
            </div>

            {actionError && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</div>
            )}
            {actionSuccess && (
              <div className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{actionSuccess}</div>
            )}

            <div className="overflow-hidden rounded-lg border border-gray-200">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Item</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Returned</th>
                    <th className="px-3 py-2 text-right">Price</th>
                    <th className="px-3 py-2 text-right">Disc %</th>
                    <th className="px-3 py-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail.items ?? []).map((item) => (
                    <tr key={item.id} className="border-t border-gray-100">
                      <td className="px-3 py-2">
                        <div className="font-medium text-gray-900">{item.productNameSnapshot}</div>
                        <div className="font-mono text-xs text-gray-400">{item.skuSnapshot}</div>
                      </td>
                      <td className="px-3 py-2 text-right">{parseFloat(item.quantity).toFixed(0)}</td>
                      <td className="px-3 py-2 text-right text-amber-600">
                        {alreadyReturnedByVariant.get(item.variantId) ?? 0}
                      </td>
                      <td className="px-3 py-2 text-right">{formatCurrency(item.unitPriceSnapshot, detail.currency)}</td>
                      <td className="px-3 py-2 text-right">{parseFloat(item.discountPct).toFixed(0)}%</td>
                      <td className="px-3 py-2 text-right font-semibold">{formatCurrency(item.lineTotal, detail.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap justify-between gap-4 rounded-lg bg-gray-50 p-3 text-sm">
              <div className="space-y-1 text-xs text-gray-600">
                <div className="font-semibold uppercase text-gray-400">Payments</div>
                {(detail.payments ?? []).map((p) => (
                  <div key={p.id}>
                    {p.method}: <strong>{formatCurrency(p.amount, p.currency ?? detail.currency)}</strong>
                    {p.reference ? ` (${p.reference})` : ''}
                  </div>
                ))}
              </div>
              <div className="space-y-1 text-right">
                <div className="text-xs text-gray-500">Subtotal: {formatCurrency(detail.subtotal, detail.currency)}</div>
                <div className="text-xs text-gray-500">Discount: −{formatCurrency(detail.discountTotal, detail.currency)}</div>
                <div className="text-base font-bold text-blue-700">Total: {formatCurrency(detail.total, detail.currency)}</div>
              </div>
            </div>

            {/* Existing returns on this sale */}
            {(detail.returns ?? []).length > 0 && (
              <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-xs">
                <div className="font-bold uppercase text-amber-800">Recorded Returns</div>
                {(detail.returns ?? []).map((ret) => (
                  <div key={ret.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white p-2">
                    <div>
                      <span className="font-semibold">{ret.reason}</span>
                      <span className="ml-2 text-gray-500">{new Date(ret.createdAt).toLocaleDateString()}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-amber-700">−{formatCurrency(ret.refundAmount, ret.currency ?? detail.currency)}</span>
                      {statusBadge(ret.status)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Process Return */}
            {detail.status === 'COMPLETED' && canReturn && (
              !showReturnForm ? (
                <div className="flex justify-end">
                  <Button size="sm" variant="secondary" onClick={handleOpenReturnForm}>
                    Process Return
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleSubmitReturn} noValidate className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-blue-800">Process Retail Return</span>
                    <button type="button" className="text-xs text-gray-500 hover:text-gray-800" onClick={() => setShowReturnForm(false)}>
                      Cancel
                    </button>
                  </div>
                  <div className="space-y-2">
                    {(detail.items ?? []).map((item) => {
                      const returned = alreadyReturnedByVariant.get(item.variantId) ?? 0;
                      const maxReturnable = Math.max(0, parseFloat(item.quantity) - returned);
                      const draft = returnDrafts[item.variantId] ?? { selected: false, quantity: '1', condition: 'RESALEABLE' as const };
                      return (
                        <div key={item.id} className="grid grid-cols-12 items-center gap-2 rounded-lg bg-white p-2 text-xs">
                          <label className="col-span-5 flex items-center gap-2">
                            <input
                              type="checkbox"
                              disabled={maxReturnable <= 0}
                              checked={draft.selected}
                              onChange={(e) =>
                                setReturnDrafts((prev) => ({
                                  ...prev,
                                  [item.variantId]: { ...draft, selected: e.target.checked },
                                }))
                              }
                            />
                            <span className="truncate">
                              <strong>{item.productNameSnapshot}</strong> ({item.skuSnapshot}) · max {maxReturnable}
                            </span>
                          </label>
                          <input
                            type="number"
                            min="1"
                            max={maxReturnable}
                            step="1"
                            disabled={!draft.selected}
                            value={draft.quantity}
                            onChange={(e) =>
                              setReturnDrafts((prev) => ({
                                ...prev,
                                [item.variantId]: { ...draft, quantity: e.target.value },
                              }))
                            }
                            className="col-span-3 rounded border border-gray-300 px-2 py-1 text-right disabled:bg-gray-50"
                          />
                          <select
                            disabled={!draft.selected}
                            value={draft.condition}
                            onChange={(e) =>
                              setReturnDrafts((prev) => ({
                                ...prev,
                                [item.variantId]: {
                                  ...draft,
                                  condition: e.target.value as ReturnDraft['condition'],
                                },
                              }))
                            }
                            className="col-span-4 rounded border border-gray-300 px-2 py-1 disabled:bg-gray-50"
                          >
                            <option value="RESALEABLE">Resaleable (→ On Hand)</option>
                            <option value="DAMAGED">Damaged (→ Damaged)</option>
                            <option value="QUARANTINE">Quarantine (→ Quarantine)</option>
                          </select>
                        </div>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <Input
                        label="Return reason"
                        required
                        placeholder="e.g. Defective screen"
                        value={returnReason}
                        onChange={(e) => setReturnReason(e.target.value)}
                      />
                    </div>
                    <Select
                      label="Refund method"
                      value={refundMethod}
                      onChange={(e) => setRefundMethod(e.target.value)}
                      options={[
                        { value: 'CASH', label: 'Cash' },
                        { value: 'CARD', label: 'Card' },
                        { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
                        { value: 'MOBILE_MONEY', label: 'Mobile Money' },
                        { value: 'OTHER', label: 'Other' },
                      ]}
                    />
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" loading={returnMutation.isPending}>
                      Submit Return
                    </Button>
                  </div>
                </form>
              )
            )}

            {detail.status === 'COMPLETED' && canVoid && (
              <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50/50 p-3 sm:flex-row sm:items-end">
                <Input
                  label="Void reason"
                  placeholder="Minimum 3 characters"
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                />
                <Button
                  variant="danger"
                  loading={voidMutation.isPending}
                  onClick={() => {
                    if (voidReason.trim().length < 3) {
                      setActionError('Enter a void reason (at least 3 characters).');
                      return;
                    }
                    voidMutation.mutate();
                  }}
                >
                  Void Sale
                </Button>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  if (!printSaleReceipt(detail)) {
                    setActionError('Allow pop-ups in your browser to print or save the PDF receipt.');
                  }
                }}
              >
                Print / PDF Receipt
              </Button>
              <Button variant="secondary" onClick={() => setSelectedId(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
