import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { storefrontService } from '../../services/storefront.service';
import { useCustomerAuthStore } from '../../store/customerAuth.store';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

const ALLOWED_PROOF_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_PROOF_BYTES = 5 * 1024 * 1024;

export function CustomerOrdersPage() {
  const qc = useQueryClient();
  const isAuthenticated = useCustomerAuthStore((s) => s.isAuthenticated);
  const isInitializing = useCustomerAuthStore((s) => s.isInitializing);
  const customer = useCustomerAuthStore((s) => s.customer);
  const [proofMessages, setProofMessages] = useState<
    Record<string, { type: 'ok' | 'err'; text: string }>
  >({});

  const { data: meta } = useQuery({
    queryKey: ['store-meta'],
    queryFn: storefrontService.getMeta,
  });

  const { data: orders, isLoading, error } = useQuery({
    queryKey: ['my-online-orders'],
    queryFn: storefrontService.myOrders,
    enabled: isAuthenticated && !isInitializing,
  });

  const cancelMutation = useMutation({
    mutationFn: (orderNumber: string) => storefrontService.cancelMyOrder(orderNumber),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['my-online-orders'] }),
  });

  const uploadProofMutation = useMutation({
    mutationFn: ({ orderNumber, file }: { orderNumber: string; file: File }) =>
      storefrontService.uploadMyBankProof(orderNumber, file),
    onSuccess: (_, vars) => {
      setProofMessages((prev) => ({
        ...prev,
        [vars.orderNumber]: {
          type: 'ok',
          text: 'Payment receipt uploaded. Staff will verify it shortly.',
        },
      }));
      qc.invalidateQueries({ queryKey: ['my-online-orders'] });
    },
    onError: (err: Error, vars) => {
      setProofMessages((prev) => ({
        ...prev,
        [vars.orderNumber]: { type: 'err', text: err.message },
      }));
    },
  });

  if (isInitializing) return <div className="py-12 text-center text-sm text-slate-500">Restoring session…</div>;
  if (!isAuthenticated) return <Navigate to="/account/login" replace />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0a1628]">My Orders</h1>
          <p className="text-sm text-slate-500">{customer?.email}</p>
        </div>
        <Link to="/shop" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">
          Shop More
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {(error as Error).message}
        </div>
      )}

      {isLoading ? (
        <div className="h-48 animate-pulse rounded-2xl bg-white" />
      ) : (orders ?? []).length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
          <div className="text-base font-semibold text-slate-800">No online orders yet</div>
          <p className="mt-1 text-sm text-slate-500">Your purchases from the Online Store will appear here.</p>
          <Link to="/shop" className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
            Browse Catalog
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {(orders ?? []).map((o) => (
            <div key={o.id} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-sm font-bold text-slate-900">{o.orderNumber}</div>
                  <div className="text-xs text-slate-500">
                    {new Date(o.createdAt).toLocaleString()} · {o.deliveryMethod.replace(/_/g, ' ')}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge label={o.status.replace(/_/g, ' ')} color={o.status === 'CANCELLED' ? 'red' : 'blue'} />
                  <Badge label={o.paymentStatus.replace(/_/g, ' ')} color={o.paymentStatus === 'PAID' ? 'green' : 'amber'} />
                  <span className="text-sm font-extrabold text-[#0a1628]">
                    {o.currency} {parseFloat(o.total).toFixed(2)}
                  </span>
                </div>
              </div>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                {o.trackingCode && (
                  <Link
                    to={`/track?orderNumber=${encodeURIComponent(o.orderNumber)}&code=${encodeURIComponent(o.trackingCode)}`}
                  >
                    <Button size="sm" variant="secondary">Track</Button>
                  </Link>
                )}
                {['PENDING_PAYMENT', 'PENDING_CONFIRMATION'].includes(o.status) && (
                  <Button
                    size="sm"
                    variant="danger"
                    loading={cancelMutation.isPending}
                    onClick={() => cancelMutation.mutate(o.orderNumber)}
                  >
                    Cancel Order
                  </Button>
                )}
              </div>

              {o.paymentMethod === 'BANK_TRANSFER' &&
                o.paymentStatus !== 'PAID' &&
                !['CANCELLED', 'DELIVERED', 'REFUNDED'].includes(o.status) && (
                  <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs">
                    <div className="font-semibold text-blue-900">
                      Bank Transfer Payment Proof
                    </div>
                    {meta?.store.bankTransferInstructions && (
                      <p className="mt-1 whitespace-pre-line text-blue-800">
                        {meta.store.bankTransferInstructions}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <label className="inline-flex cursor-pointer items-center rounded-lg border border-blue-300 bg-white px-3 py-1.5 font-semibold text-blue-700 hover:bg-blue-50">
                        <span>
                          {o.payments?.some((p) => p.hasBankReceipt)
                            ? 'Replace Payment Receipt'
                            : 'Upload Payment Receipt'}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            if (!ALLOWED_PROOF_TYPES.includes(f.type)) {
                              setProofMessages((prev) => ({
                                ...prev,
                                [o.orderNumber]: {
                                  type: 'err',
                                  text: 'Only PNG, JPG, or WEBP receipt images are allowed.',
                                },
                              }));
                              return;
                            }
                            if (f.size > MAX_PROOF_BYTES) {
                              setProofMessages((prev) => ({
                                ...prev,
                                [o.orderNumber]: {
                                  type: 'err',
                                  text: 'Receipt image must be 5 MB or smaller.',
                                },
                              }));
                              return;
                            }
                            uploadProofMutation.mutate({ orderNumber: o.orderNumber, file: f });
                          }}
                        />
                      </label>
                      {o.payments?.some((p) => p.hasBankReceipt) && (
                        <span className="text-blue-800">Receipt already submitted (pending verification)</span>
                      )}
                    </div>
                    {proofMessages[o.orderNumber] && (
                      <div
                        className={`mt-2 font-medium ${
                          proofMessages[o.orderNumber].type === 'ok'
                            ? 'text-green-700'
                            : 'text-red-700'
                        }`}
                      >
                        {proofMessages[o.orderNumber].text}
                      </div>
                    )}
                  </div>
                )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
