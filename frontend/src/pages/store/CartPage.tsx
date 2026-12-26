import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { storefrontService } from '../../services/storefront.service';
import { ProductImage } from '../../components/ui/ProductImage';
import { Button } from '../../components/ui/Button';

export function CartPage() {
  const qc = useQueryClient();
  const { data: meta } = useQuery({ queryKey: ['store-meta'], queryFn: storefrontService.getMeta });
  const currency = meta?.store.currency || 'ETB';

  const { data: cart, isLoading } = useQuery({
    queryKey: ['store-cart'],
    queryFn: storefrontService.getCart,
  });

  const updateMutation = useMutation({
    mutationFn: ({ variantId, quantity }: { variantId: string; quantity: number }) =>
      storefrontService.upsertCartItem(variantId, quantity),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['store-cart'] }),
  });

  const removeMutation = useMutation({
    mutationFn: (variantId: string) => storefrontService.removeCartItem(variantId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['store-cart'] }),
  });

  if (isLoading) return <div className="h-60 animate-pulse rounded-2xl bg-white" />;

  const items = cart?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-[#0a1628]">Shopping Cart</h1>
        <Link to="/shop" className="text-sm font-medium text-blue-600 hover:underline">
          ← Continue Shopping
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
          <div className="text-base font-semibold text-slate-800">Your cart is empty</div>
          <p className="mt-1 text-sm text-slate-500">Add electronics from the store to start your order.</p>
          <Link
            to="/shop"
            className="mt-4 inline-block rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Browse Products
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8">
            {items.map((item) => (
              <div
                key={item.variantId}
                className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4"
              >
                <ProductImage src={item.imageUrl} alt={item.productName} size="md" />
                <div className="min-w-[180px] flex-1">
                  <Link to={`/products/${item.slug}`} className="text-sm font-bold text-slate-900 hover:text-blue-700">
                    {item.productName}
                  </Link>
                  <div className="font-mono text-xs text-slate-500">{item.sku}</div>
                  <div className="mt-1 text-xs font-semibold text-blue-700">
                    {currency} {item.unitPrice}
                  </div>
                  {item.stockIssue && (
                    <div className="mt-1 text-xs font-semibold text-red-600">{item.stockIssue}</div>
                  )}
                </div>
                <div className="flex items-center rounded-lg border border-slate-300">
                  <button
                    type="button"
                    disabled={item.quantity <= 1 || updateMutation.isPending}
                    onClick={() => updateMutation.mutate({ variantId: item.variantId, quantity: item.quantity - 1 })}
                    className="px-2.5 py-1 text-sm font-bold disabled:opacity-40"
                  >
                    −
                  </button>
                  <span className="w-8 text-center text-sm font-semibold">{item.quantity}</span>
                  <button
                    type="button"
                    disabled={updateMutation.isPending}
                    onClick={() => updateMutation.mutate({ variantId: item.variantId, quantity: item.quantity + 1 })}
                    className="px-2.5 py-1 text-sm font-bold"
                  >
                    +
                  </button>
                </div>
                <div className="w-28 text-right text-sm font-bold text-slate-900">
                  {currency} {item.lineTotal}
                </div>
                <button
                  type="button"
                  onClick={() => removeMutation.mutate(item.variantId)}
                  className="text-xs font-semibold text-red-500 hover:underline"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          <div className="lg:col-span-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-sm font-bold text-[#0a1628]">Order Summary</h2>
              <div className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Items ({cart?.itemCount ?? 0})</span>
                  <span>
                    {currency} {cart?.subtotal ?? '0.00'}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Delivery fee</span>
                  <span>Calculated at checkout</span>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-3 text-base font-extrabold text-[#0a1628]">
                  <span>Subtotal</span>
                  <span>
                    {currency} {cart?.subtotal ?? '0.00'}
                  </span>
                </div>
              </div>
              {cart?.hasStockIssues && (
                <p className="mt-3 text-xs font-medium text-red-600">
                  Resolve stock availability warnings before checkout.
                </p>
              )}
              <Link to={cart?.hasStockIssues ? '#' : '/checkout'} className="mt-5 block">
                <Button disabled={cart?.hasStockIssues || meta?.store.enabled === false} className="w-full justify-center py-2.5">
                  Proceed to Checkout
                </Button>
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
