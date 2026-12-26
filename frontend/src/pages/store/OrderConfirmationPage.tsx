import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { storefrontService } from '../../services/storefront.service';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

const ALLOWED_PROOF_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_PROOF_BYTES = 5 * 1024 * 1024;

export function OrderConfirmationPage() {
  const { orderNumber } = useParams<{ orderNumber: string }>();
  const [params] = useSearchParams();
  const code = params.get('code') ?? '';
  const [proofMsg, setProofMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { data: meta } = useQuery({
    queryKey: ['store-meta'],
    queryFn: storefrontService.getMeta,
  });

  const { data: order, isLoading } = useQuery({
    queryKey: ['track-order', orderNumber, code],
    queryFn: () => storefrontService.trackOrder(orderNumber!, code),
    enabled: !!orderNumber && !!code,
  });

  const proofMutation = useMutation({
    mutationFn: (file: File) => storefrontService.uploadBankProof(orderNumber!, code, file),
    onSuccess: () => setProofMsg({ type: 'ok', text: 'Payment receipt uploaded. Staff will verify it shortly.' }),
    onError: (err: Error) => setProofMsg({ type: 'err', text: err.message }),
  });

  if (isLoading) return <div className="h-60 animate-pulse rounded-2xl bg-white" />;

  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-2xl text-green-700">
        ✓
      </div>
      <h1 className="mt-4 text-2xl font-bold text-[#0a1628]">Order Placed!</h1>
      <p className="mt-2 text-sm text-slate-600">
        Save your order number and tracking code to check fulfillment progress anytime.
      </p>

      <div className="mt-6 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 text-left sm:grid-cols-2">
        <div>
          <div className="text-[11px] font-semibold uppercase text-slate-400">Order Number</div>
          <div className="font-mono text-base font-bold text-slate-900">{orderNumber}</div>
        </div>
        <div>
          <div className="text-[11px] font-semibold uppercase text-slate-400">Tracking Code</div>
          <div className="font-mono text-base font-bold text-blue-700">{code || 'Check email'}</div>
        </div>
      </div>

      {order && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs">
          <Badge label={order.status.replace(/_/g, ' ')} color="blue" />
          <Badge label={`Payment: ${order.paymentStatus.replace(/_/g, ' ')}`} color="amber" />
          <span className="font-bold text-slate-800">
            {order.currency} {parseFloat(order.total).toFixed(2)}
          </span>
        </div>
      )}

      {order?.paymentMethod === 'BANK_TRANSFER' && order.paymentStatus !== 'PAID' && code && (
        <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-4 text-left text-sm">
          <div className="font-semibold text-blue-900">Bank Transfer Instructions</div>
          <p className="mt-1 whitespace-pre-line text-xs text-blue-800">
            {meta?.store.bankTransferInstructions ||
              'Transfer the exact order total and upload your payment receipt below.'}
          </p>
          <div className="mt-3 border-t border-blue-200 pt-3 font-semibold text-blue-900">
            Upload Bank Transfer Receipt
          </div>
          <p className="mt-1 text-xs text-blue-700">
            Upload a clear screenshot or photo of your bank transfer confirmation (PNG, JPG, WEBP, max 5 MB).
          </p>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="mt-3 block w-full text-xs"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (!ALLOWED_PROOF_TYPES.includes(f.type)) {
                setProofMsg({ type: 'err', text: 'Only PNG, JPG, or WEBP receipt images are allowed.' });
                return;
              }
              if (f.size > MAX_PROOF_BYTES) {
                setProofMsg({ type: 'err', text: 'Receipt image must be 5 MB or smaller.' });
                return;
              }
              setProofMsg(null);
              proofMutation.mutate(f);
            }}
          />
          {proofMsg && (
            <div
              className={`mt-2 text-xs font-medium ${
                proofMsg.type === 'ok' ? 'text-green-800' : 'text-red-700'
              }`}
            >
              {proofMsg.text}
            </div>
          )}
        </div>
      )}

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to={`/track?orderNumber=${encodeURIComponent(orderNumber ?? '')}&code=${encodeURIComponent(code)}`}>
          <Button>Track Order</Button>
        </Link>
        <Link to="/shop">
          <Button variant="secondary">Continue Shopping</Button>
        </Link>
      </div>
    </div>
  );
}
