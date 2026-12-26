import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { storefrontService } from '../../services/storefront.service';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';

export function OrderTrackingPage() {
  const [params] = useSearchParams();
  const [orderNumber, setOrderNumber] = useState(params.get('orderNumber') ?? '');
  const [code, setCode] = useState(params.get('code') ?? '');
  const [lookup, setLookup] = useState<{ orderNumber: string; code: string } | null>(
    params.get('orderNumber') && params.get('code')
      ? { orderNumber: params.get('orderNumber')!, code: params.get('code')! }
      : null,
  );

  const { data: order, isFetching, error } = useQuery({
    queryKey: ['track-order', lookup?.orderNumber, lookup?.code],
    queryFn: () => storefrontService.trackOrder(lookup!.orderNumber, lookup!.code),
    enabled: !!lookup,
    retry: false,
  });

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <h1 className="text-2xl font-bold text-[#0a1628]">Track Your Order</h1>
        <p className="mt-1 text-sm text-slate-500">
          Enter your order number and tracking code to view live fulfillment progress.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!orderNumber.trim() || !code.trim()) return;
            setLookup({ orderNumber: orderNumber.trim(), code: code.trim() });
          }}
          className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          <Input label="Order Number" placeholder="ONL-000001" value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} />
          <Input label="Tracking Code" placeholder="ABC123..." value={code} onChange={(e) => setCode(e.target.value)} />
          <div className="flex items-end">
            <Button type="submit" loading={isFetching} className="w-full justify-center">
              Track
            </Button>
          </div>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {(error as Error).message}
        </div>
      )}

      {order && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-lg font-bold text-slate-900">{order.orderNumber}</div>
              <div className="text-xs text-slate-500">
                Placed {new Date(order.createdAt).toLocaleString()}
              </div>
            </div>
            <div className="flex gap-2">
              <Badge label={order.status.replace(/_/g, ' ')} color="blue" />
              <Badge label={order.paymentStatus.replace(/_/g, ' ')} color="amber" />
            </div>
          </div>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
            {(order.items ?? []).map((it, idx) => (
              <div key={idx} className="flex justify-between px-3 py-2 text-xs">
                <span>
                  <strong>{parseFloat(it.quantity).toFixed(0)}×</strong> {it.productNameSnapshot} ({it.skuSnapshot})
                </span>
                <span className="font-semibold">
                  {order.currency} {parseFloat(it.lineTotal).toFixed(2)}
                </span>
              </div>
            ))}
          </div>

          <div>
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Status Timeline</div>
            <div className="space-y-2 border-l-2 border-blue-200 pl-4">
              {(order.statusHistory ?? []).map((h, i) => (
                <div key={i} className="text-xs">
                  <div className="font-semibold text-slate-900">{h.toStatus.replace(/_/g, ' ')}</div>
                  {h.note && <div className="text-slate-600">{h.note}</div>}
                  <div className="text-[11px] text-slate-400">{new Date(h.createdAt).toLocaleString()}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
