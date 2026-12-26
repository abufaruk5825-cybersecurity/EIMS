import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { onlineOrdersService } from '../../services/onlineOrders.service';
import { OnlineOrderRecord } from '../../services/storefront.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';

type BadgeColor = 'blue' | 'green' | 'amber' | 'red' | 'gray';

const ORDER_STATUS_TABS = [
  { value: '', label: 'All Orders' },
  { value: 'PENDING_PAYMENT', label: 'Pending Payment' },
  { value: 'PENDING_CONFIRMATION', label: 'Pending Confirmation' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'PROCESSING', label: 'Processing' },
  { value: 'READY_FOR_PICKUP', label: 'Ready for Pickup' },
  { value: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'REFUNDED', label: 'Refunded' },
];

const NEXT_STATUSES: Array<{
  value:
    | 'CONFIRMED'
    | 'PROCESSING'
    | 'READY_FOR_PICKUP'
    | 'OUT_FOR_DELIVERY'
    | 'DELIVERED'
    | 'CANCELLED';
  label: string;
}> = [
  { value: 'CONFIRMED', label: 'Confirm Order' },
  { value: 'PROCESSING', label: 'Mark Processing' },
  { value: 'READY_FOR_PICKUP', label: 'Ready for Pickup' },
  { value: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { value: 'DELIVERED', label: 'Mark Delivered' },
  { value: 'CANCELLED', label: 'Cancel Order' },
];

function statusColor(status: string): BadgeColor {
  switch (status) {
    case 'DELIVERED':
    case 'CONFIRMED':
    case 'PAID':
      return 'green';
    case 'PENDING_PAYMENT':
    case 'PENDING_CONFIRMATION':
    case 'AWAITING_VERIFICATION':
    case 'PARTIALLY_REFUNDED':
      return 'amber';
    case 'PROCESSING':
    case 'READY_FOR_PICKUP':
    case 'OUT_FOR_DELIVERY':
      return 'blue';
    case 'CANCELLED':
    case 'FAILED':
    case 'EXPIRED':
    case 'REFUNDED':
      return 'red';
    default:
      return 'gray';
  }
}

function formatMoney(amount: string | number | undefined, currency = 'ETB') {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return `${currency} 0.00`;
  return `${currency} ${num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function OnlineOrdersPage() {
  const qc = useQueryClient();
  const canManage = useAuthStore((s) => s.hasPermission('online-orders:manage'));
  const canVerifyPayment = useAuthStore((s) => s.hasPermission('online-orders:verify-payment'));
  const canRefund = useAuthStore((s) => s.hasPermission('online-orders:refund'));

  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Payment verification note
  const [verifyNote, setVerifyNote] = useState('');
  // Status transition form
  const [nextStatus, setNextStatus] = useState<
    'CONFIRMED' | 'PROCESSING' | 'READY_FOR_PICKUP' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED'
  >('CONFIRMED');
  const [statusNote, setStatusNote] = useState('');
  // Refund form
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundRef, setRefundRef] = useState('');
  const [restockCondition, setRestockCondition] = useState<'NONE' | 'RESALEABLE' | 'DAMAGED'>('NONE');
  // Authenticated private receipt blob preview
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [receiptMime, setReceiptMime] = useState<string>('');
  const [receiptLoading, setReceiptLoading] = useState(false);

  useEffect(() => {
    return () => {
      if (receiptUrl) URL.revokeObjectURL(receiptUrl);
    };
  }, [receiptUrl]);

  const clearReceipt = () => {
    if (receiptUrl) URL.revokeObjectURL(receiptUrl);
    setReceiptUrl(null);
    setReceiptMime('');
  };

  const { data: listResp, isLoading, error: loadError } = useQuery({
    queryKey: ['online-orders', statusFilter, search, page],
    queryFn: () =>
      onlineOrdersService.list({
        status: statusFilter || undefined,
        search: search.trim() || undefined,
        page,
        limit: 20,
      }),
  });

  const { data: detailResp, isLoading: detailLoading } = useQuery({
    queryKey: ['online-order-detail', selectedId],
    queryFn: () => onlineOrdersService.detail(selectedId!),
    enabled: !!selectedId,
  });

  const rows: OnlineOrderRecord[] = listResp?.data ?? [];
  const metaPage = Number(listResp?.meta?.page ?? page);
  const metaTotalPages = Number(listResp?.meta?.totalPages ?? 1);
  const detail = detailResp?.data;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['online-orders'] });
    if (selectedId) qc.invalidateQueries({ queryKey: ['online-order-detail', selectedId] });
    qc.invalidateQueries({ queryKey: ['inventory'] });
  };

  const verifyMutation = useMutation({
    mutationFn: (decision: 'APPROVE' | 'REJECT') =>
      onlineOrdersService.verifyPayment(selectedId!, {
        decision,
        note: verifyNote.trim() || undefined,
      }),
    onSuccess: (_, decision) => {
      setActionError(null);
      setActionSuccess(decision === 'APPROVE' ? 'Payment approved and order confirmed.' : 'Payment rejected.');
      setVerifyNote('');
      invalidate();
    },
    onError: (err: Error) => {
      setActionSuccess(null);
      setActionError(err.message);
    },
  });

  const statusMutation = useMutation({
    mutationFn: () =>
      onlineOrdersService.updateStatus(selectedId!, {
        status: nextStatus,
        note: statusNote.trim() || undefined,
      }),
    onSuccess: () => {
      setActionError(null);
      setActionSuccess(`Order status updated to ${nextStatus.replace(/_/g, ' ')}.`);
      setStatusNote('');
      invalidate();
    },
    onError: (err: Error) => {
      setActionSuccess(null);
      setActionError(err.message);
    },
  });

  const refundMutation = useMutation({
    mutationFn: () =>
      onlineOrdersService.createRefund(selectedId!, {
        amount: refundAmount.trim(),
        reason: refundReason.trim(),
        providerRefundRef: refundRef.trim() || undefined,
        restockCondition,
      }),
    onSuccess: () => {
      setActionError(null);
      setActionSuccess('Refund recorded successfully.');
      setRefundAmount('');
      setRefundReason('');
      setRefundRef('');
      setRestockCondition('NONE');
      invalidate();
    },
    onError: (err: Error) => {
      setActionSuccess(null);
      setActionError(err.message);
    },
  });

  const handleOpenReceipt = async (orderId: string, paymentId: string) => {
    setActionError(null);
    setReceiptLoading(true);
    clearReceipt();
    try {
      const blob = await onlineOrdersService.fetchReceiptBlob(orderId, paymentId);
      const url = URL.createObjectURL(blob);
      setReceiptMime(blob.type || 'image/jpeg');
      setReceiptUrl(url);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not load payment receipt.');
    } finally {
      setReceiptLoading(false);
    }
  };

  const openOrder = (id: string) => {
    setSelectedId(id);
    setActionError(null);
    setActionSuccess(null);
    setVerifyNote('');
    setStatusNote('');
    setRefundAmount('');
    setRefundReason('');
    setRefundRef('');
    clearReceipt();
  };

  const closeOrder = () => {
    setSelectedId(null);
    setActionError(null);
    setActionSuccess(null);
    clearReceipt();
  };

  return (
    <div>
      <PageHeader
        title="Online Orders"
        subtitle="Manage public storefront orders, bank transfer verification, fulfillment, and refunds"
      />

      {loadError ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load online orders: {loadError.message}
        </div>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {ORDER_STATUS_TABS.map((tab) => (
              <button
                key={tab.value || 'ALL'}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.value);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === tab.value
                    ? 'bg-blue-600 text-white'
                    : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by order number, customer name, or email…"
              className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
            {metaTotalPages > 1 && (
              <div className="flex items-center gap-2 text-xs text-gray-600">
                <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <span>
                  Page {metaPage} of {metaTotalPages}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= metaTotalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </div>

          <DataTable
            columns={[
              {
                key: 'orderNumber',
                header: 'Order #',
                render: (o) => (
                  <div>
                    <div className="font-mono font-semibold text-gray-900">{o.orderNumber}</div>
                    <div className="text-[11px] text-gray-400">
                      {new Date(o.createdAt).toLocaleString()}
                    </div>
                  </div>
                ),
              },
              {
                key: 'customer',
                header: 'Customer',
                render: (o) => (
                  <div>
                    <div className="font-medium text-gray-900">{o.customer?.name || 'Guest'}</div>
                    <div className="text-xs text-gray-500">{o.customer?.phone || o.customer?.email || '—'}</div>
                  </div>
                ),
              },
              {
                key: 'channel',
                header: 'Delivery / Payment',
                render: (o) => (
                  <div className="space-y-0.5 text-xs">
                    <div>{o.deliveryMethod.replace(/_/g, ' ')}</div>
                    <div className="text-gray-500">{o.paymentMethod.replace(/_/g, ' ')}</div>
                  </div>
                ),
              },
              {
                key: 'total',
                header: 'Total',
                className: 'text-right',
                render: (o) => (
                  <span className="font-semibold text-gray-900">{formatMoney(o.total, o.currency)}</span>
                ),
              },
              {
                key: 'paymentStatus',
                header: 'Payment',
                render: (o) => (
                  <Badge label={o.paymentStatus.replace(/_/g, ' ')} color={statusColor(o.paymentStatus)} />
                ),
              },
              {
                key: 'status',
                header: 'Fulfillment',
                render: (o) => <Badge label={o.status.replace(/_/g, ' ')} color={statusColor(o.status)} />,
              },
              {
                key: 'actions',
                header: '',
                className: 'text-right',
                render: (o) => (
                  <Button size="sm" variant="secondary" onClick={() => openOrder(o.id)}>
                    Manage
                  </Button>
                ),
              },
            ]}
            data={rows}
            keyFn={(o) => o.id}
            loading={isLoading}
            emptyIcon="🛍"
            emptyTitle="No online orders yet"
            emptyMessage="When customers place orders through the public storefront (/shop), they will appear here for verification and fulfillment."
          />
        </>
      )}

      <Modal
        open={!!selectedId}
        title={detail ? `Online Order — ${detail.orderNumber}` : 'Order Detail'}
        onClose={closeOrder}
        size="lg"
      >
        {detailLoading || !detail ? (
          <div className="py-10 text-center text-sm text-gray-400">Loading order details…</div>
        ) : (
          <div className="space-y-5 text-sm">
            {actionError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {actionError}
              </div>
            )}
            {actionSuccess && (
              <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-700">
                {actionSuccess}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-gray-50 p-4 sm:grid-cols-4">
              <div>
                <span className="block text-[11px] font-semibold uppercase text-gray-400">Status</span>
                <Badge label={detail.status.replace(/_/g, ' ')} color={statusColor(detail.status)} />
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase text-gray-400">Payment</span>
                <Badge label={detail.paymentStatus.replace(/_/g, ' ')} color={statusColor(detail.paymentStatus)} />
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase text-gray-400">Warehouse</span>
                <span className="font-medium text-gray-900">{detail.warehouse?.name || '—'}</span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase text-gray-400">Total</span>
                <span className="font-bold text-gray-900">{formatMoney(detail.total, detail.currency)}</span>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-gray-200 p-3.5">
                <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-gray-500">Customer</h3>
                <div className="font-semibold text-gray-900">{detail.customer?.name || 'Guest'}</div>
                <div className="text-xs text-gray-600">{detail.customer?.phone || 'No phone'}</div>
                <div className="text-xs text-gray-600">{detail.customer?.email || 'No email'}</div>
              </div>
              <div className="rounded-xl border border-gray-200 p-3.5">
                <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-gray-500">
                  {detail.deliveryMethod === 'STORE_PICKUP' ? 'Store Pickup' : 'Delivery Address'}
                </h3>
                {detail.deliveryMethod === 'STORE_PICKUP' ? (
                  <p className="text-xs text-gray-600">
                    Customer will collect at <strong>{detail.warehouse?.name || 'assigned warehouse'}</strong>.
                  </p>
                ) : detail.shippingAddressSnapshot ? (
                  <div className="space-y-0.5 text-xs text-gray-700">
                    <div className="font-medium">{String(detail.shippingAddressSnapshot.recipientName ?? '')}</div>
                    <div>{String(detail.shippingAddressSnapshot.phone ?? '')}</div>
                    <div>
                      {[
                        detail.shippingAddressSnapshot.streetAddress,
                        detail.shippingAddressSnapshot.subCity,
                        detail.shippingAddressSnapshot.city,
                        detail.shippingAddressSnapshot.region,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </div>
                  </div>
                ) : (
                  <span className="text-xs text-gray-400">No shipping address recorded.</span>
                )}
              </div>
            </div>

            {/* Line Items */}
            <div className="overflow-hidden rounded-xl border border-gray-200">
              <div className="bg-gray-50 px-4 py-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                Items ({detail.items?.length ?? 0})
              </div>
              <table className="w-full text-xs">
                <thead className="border-b border-gray-100 text-left text-gray-400">
                  <tr>
                    <th className="px-4 py-2">Product</th>
                    <th className="px-4 py-2">SKU</th>
                    <th className="px-4 py-2 text-right">Qty</th>
                    <th className="px-4 py-2 text-right">Unit Price</th>
                    <th className="px-4 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {(detail.items ?? []).map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-2 font-medium text-gray-900">{item.productNameSnapshot}</td>
                      <td className="px-4 py-2 font-mono text-gray-500">{item.skuSnapshot}</td>
                      <td className="px-4 py-2 text-right">{item.quantity}</td>
                      <td className="px-4 py-2 text-right">{formatMoney(item.unitPriceSnapshot, detail.currency)}</td>
                      <td className="px-4 py-2 text-right font-semibold">
                        {formatMoney(item.lineTotal, detail.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex flex-wrap justify-end gap-6 border-t border-gray-100 bg-gray-50 px-4 py-2.5 text-xs">
                <span>Subtotal: {formatMoney(detail.subtotal ?? detail.total, detail.currency)}</span>
                <span>Delivery: {formatMoney(detail.shippingFee ?? '0', detail.currency)}</span>
                <span className="font-bold text-gray-900">
                  Grand Total: {formatMoney(detail.total, detail.currency)}
                </span>
              </div>
            </div>

            {/* Payments & Private Bank Receipt Verification */}
            <div className="rounded-xl border border-gray-200 p-4">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                Payments &amp; Receipts
              </h3>
              {(detail.payments ?? []).length === 0 ? (
                <p className="text-xs text-gray-400">No payment attempts recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {(detail.payments ?? []).map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-gray-900">{p.provider}</span>{' '}
                        <span className="text-gray-500">· {formatMoney(p.amount, p.currency)}</span>
                        {p.providerTxRef && (
                          <div className="font-mono text-[11px] text-gray-400">Ref: {p.providerTxRef}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge label={p.status} color={statusColor(p.status)} />
                        {(p.hasBankReceipt || p.bankReceiptPath) && canVerifyPayment && (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={receiptLoading}
                            onClick={() => handleOpenReceipt(detail.id, p.id)}
                          >
                            View Receipt
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {receiptUrl && (
                <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-blue-800">Uploaded Payment Receipt (Private)</span>
                    <div className="flex items-center gap-2">
                      <a
                        href={receiptUrl}
                        download={`receipt-${detail.orderNumber}`}
                        className="text-xs font-medium text-blue-700 hover:underline"
                      >
                        Download
                      </a>
                      <button
                        type="button"
                        onClick={clearReceipt}
                        className="text-xs text-gray-500 hover:text-gray-800"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                  {receiptMime.includes('pdf') ? (
                    <iframe title="Payment receipt" src={receiptUrl} className="h-64 w-full rounded border bg-white" />
                  ) : (
                    <img
                      src={receiptUrl}
                      alt="Uploaded bank transfer receipt"
                      className="max-h-72 rounded border bg-white object-contain"
                    />
                  )}
                </div>
              )}

              {canVerifyPayment &&
                detail.paymentStatus === 'AWAITING_VERIFICATION' && (
                  <div className="mt-4 space-y-2 border-t border-gray-100 pt-3">
                    <Input
                      label="Verification note (optional)"
                      value={verifyNote}
                      onChange={(e) => setVerifyNote(e.target.value)}
                      placeholder="e.g. Verified CBE transfer #FT24..."
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        loading={verifyMutation.isPending}
                        onClick={() => verifyMutation.mutate('APPROVE')}
                      >
                        Approve Payment
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        loading={verifyMutation.isPending}
                        onClick={() => verifyMutation.mutate('REJECT')}
                      >
                        Reject Payment
                      </Button>
                    </div>
                  </div>
                )}
            </div>

            {/* Fulfillment Status Transition */}
            {canManage && !['CANCELLED', 'DELIVERED', 'REFUNDED'].includes(detail.status) && (
              <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-4">
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-blue-700">
                  Update Order Status
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select
                    label="New Status"
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as typeof nextStatus)}
                    options={NEXT_STATUSES}
                  />
                  <Input
                    label="Note (optional)"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder="e.g. Handed to courier"
                  />
                </div>
                <div className="mt-3 flex justify-end">
                  <Button size="sm" loading={statusMutation.isPending} onClick={() => statusMutation.mutate()}>
                    Apply Status Update
                  </Button>
                </div>
              </div>
            )}

            {/* Refund Form */}
            {canRefund && ['PAID', 'PARTIALLY_REFUNDED'].includes(detail.paymentStatus) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-amber-800">
                  Issue Refund
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label={`Refund Amount (${detail.currency})`}
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={refundAmount}
                    onChange={(e) => setRefundAmount(e.target.value)}
                    placeholder="e.g. 1500.00"
                  />
                  <Select
                    label="Restock Condition"
                    value={restockCondition}
                    onChange={(e) => setRestockCondition(e.target.value as typeof restockCondition)}
                    options={[
                      { value: 'NONE', label: 'No stock return' },
                      { value: 'RESALEABLE', label: 'Restock as resaleable' },
                      { value: 'DAMAGED', label: 'Record as damaged' },
                    ]}
                  />
                  <Input
                    label="Reason"
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="Reason for refund"
                  />
                  <Input
                    label="Provider Ref (optional)"
                    value={refundRef}
                    onChange={(e) => setRefundRef(e.target.value)}
                    placeholder="Bank or Chapa refund ref"
                  />
                </div>
                <div className="mt-3 flex justify-end">
                  <Button
                    size="sm"
                    variant="danger"
                    loading={refundMutation.isPending}
                    onClick={() => {
                      if (!refundAmount.trim() || Number(refundAmount) <= 0) {
                        setActionError('Enter a valid positive refund amount.');
                        return;
                      }
                      if (refundReason.trim().length < 3) {
                        setActionError('Enter a refund reason (at least 3 characters).');
                        return;
                      }
                      refundMutation.mutate();
                    }}
                  >
                    Record Refund
                  </Button>
                </div>
              </div>
            )}

            {/* Status History */}
            {(detail.statusHistory ?? []).length > 0 && (
              <div className="rounded-xl border border-gray-200 p-4">
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                  Order Timeline
                </h3>
                <ul className="space-y-1.5 text-xs">
                  {(detail.statusHistory ?? []).map((h, idx) => (
                    <li key={h.id ?? idx} className="flex flex-wrap items-center justify-between gap-2 text-gray-600">
                      <span>
                        <strong className="text-gray-900">{h.toStatus.replace(/_/g, ' ')}</strong>
                        {h.note ? ` — ${h.note}` : ''}
                      </span>
                      <span className="text-gray-400">{new Date(h.createdAt).toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex justify-end">
              <Button variant="secondary" onClick={closeOrder}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
