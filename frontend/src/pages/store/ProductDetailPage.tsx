import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { storefrontService } from '../../services/storefront.service';
import { ProductImage } from '../../components/ui/ProductImage';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

export function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const qc = useQueryClient();
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [qty, setQty] = useState(1);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { data: meta } = useQuery({ queryKey: ['store-meta'], queryFn: storefrontService.getMeta });
  const currency = meta?.store.currency || 'ETB';

  const { data: product, isLoading, error } = useQuery({
    queryKey: ['store-product', slug],
    queryFn: () => storefrontService.getProduct(slug!),
    enabled: !!slug,
  });

  const activeVariant =
    product?.variants.find((v) => v.id === selectedVariantId) ?? product?.variants[0];

  const addMutation = useMutation({
    mutationFn: () => storefrontService.upsertCartItem(activeVariant!.id, qty),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['store-cart'] });
      setFeedback({ type: 'ok', text: 'Added to your shopping cart.' });
    },
    onError: (err: Error) => setFeedback({ type: 'err', text: err.message }),
  });

  if (isLoading) {
    return <div className="h-80 animate-pulse rounded-2xl bg-white" />;
  }
  if (error || !product) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
        <div className="text-base font-semibold text-slate-800">Product not found</div>
        <p className="mt-1 text-sm text-slate-500">This item may be unpublished or no longer available.</p>
        <Link to="/shop" className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
          Back to Store
        </Link>
      </div>
    );
  }

  const specEntries =
    product.specifications && typeof product.specifications === 'object'
      ? Object.entries(product.specifications)
      : [];

  return (
    <div className="space-y-8">
      <div className="text-xs text-slate-500">
        <Link to="/shop" className="hover:text-blue-600">
          Store
        </Link>{' '}
        / <span>{product.category.name}</span> / <span className="text-slate-800">{product.name}</span>
      </div>

      <div className="grid grid-cols-1 gap-8 rounded-2xl border border-slate-200 bg-white p-6 lg:grid-cols-2 lg:p-8">
        <div className="flex aspect-square max-h-[460px] items-center justify-center rounded-xl bg-slate-50 p-6">
          <ProductImage
            src={activeVariant?.imageUrl || product.imageUrl}
            alt={product.name}
            size="lg"
            className="h-full w-full border-0 object-contain"
          />
        </div>

        <div className="flex flex-col">
          <div className="text-xs font-bold uppercase tracking-wider text-blue-600">
            {product.brand.name} · {product.category.name}
          </div>
          <h1 className="mt-2 text-2xl font-bold text-[#0a1628]">{product.name}</h1>
          {product.model && <div className="mt-1 text-xs text-slate-500">Model: {product.model}</div>}

          {activeVariant && (
            <div className="mt-4 flex items-center gap-3">
              <div className="text-3xl font-extrabold text-blue-700">
                {currency} {activeVariant.price}
              </div>
              <Badge
                label={
                  activeVariant.isInStock
                    ? `In Stock (${activeVariant.availableStock})`
                    : 'Out of Stock'
                }
                color={activeVariant.isInStock ? 'green' : 'red'}
              />
            </div>
          )}

          {product.shortDescription && (
            <p className="mt-4 text-sm leading-relaxed text-slate-600">{product.shortDescription}</p>
          )}

          {product.warrantyDays ? (
            <div className="mt-3 text-xs text-slate-600">
              Warranty: <strong>{product.warrantyDays} days</strong>
            </div>
          ) : null}

          {product.variants.length > 0 && (
            <div className="mt-6">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                Select Variant
              </div>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v) => {
                  const selected = activeVariant?.id === v.id;
                  const attrs = Object.entries(v.attributes ?? {})
                    .map(([k, val]) => `${k}: ${String(val)}`)
                    .join(', ');
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedVariantId(v.id);
                        setQty(1);
                        setFeedback(null);
                      }}
                      className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300'
                      }`}
                    >
                      <div className="font-mono font-semibold">{v.sku}</div>
                      {attrs && <div className="text-[11px] text-slate-500">{attrs}</div>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeVariant && (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <div className="flex items-center rounded-lg border border-slate-300 bg-white">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="px-3 py-2 text-sm font-bold text-slate-700"
                >
                  −
                </button>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, activeVariant.availableStock)}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-12 text-center text-sm font-semibold outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setQty((q) =>
                      activeVariant.availableStock > 0
                        ? Math.min(activeVariant.availableStock, q + 1)
                        : q + 1,
                    )
                  }
                  className="px-3 py-2 text-sm font-bold text-slate-700"
                >
                  +
                </button>
              </div>
              <Button
                disabled={!activeVariant.isInStock || (meta?.store.enabled === false)}
                loading={addMutation.isPending}
                onClick={() => addMutation.mutate()}
                className="px-6 py-2.5"
              >
                {activeVariant.isInStock ? 'Add to Cart' : 'Out of Stock'}
              </Button>
              <Link
                to="/cart"
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                View Cart
              </Link>
            </div>
          )}

          {feedback && (
            <div
              className={`mt-4 rounded-lg px-3 py-2 text-xs font-medium ${
                feedback.type === 'ok'
                  ? 'bg-green-50 text-green-700'
                  : 'bg-red-50 text-red-700'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </div>
      </div>

      {(product.description || specEntries.length > 0) && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {product.description && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-sm font-bold text-[#0a1628]">Description</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                {product.description}
              </p>
            </div>
          )}
          {specEntries.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-sm font-bold text-[#0a1628]">Specifications</h2>
              <dl className="mt-3 divide-y divide-slate-100 text-sm">
                {specEntries.map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 py-2">
                    <dt className="font-medium text-slate-500">{k}</dt>
                    <dd className="text-right font-semibold text-slate-800">{String(v)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
