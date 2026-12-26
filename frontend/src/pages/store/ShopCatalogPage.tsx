import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { storefrontService } from '../../services/storefront.service';
import { ProductImage } from '../../components/ui/ProductImage';
import { Badge } from '../../components/ui/Badge';

export function ShopCatalogPage() {
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [brandId, setBrandId] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sort, setSort] = useState<'featured' | 'newest' | 'price_asc' | 'price_desc' | 'name_asc'>('featured');
  const [page, setPage] = useState(1);

  const { data: meta } = useQuery({
    queryKey: ['store-meta'],
    queryFn: storefrontService.getMeta,
  });

  const currency = meta?.store.currency || 'ETB';

  const { data, isLoading, error } = useQuery({
    queryKey: ['store-products', q, categoryId, brandId, inStockOnly, sort, page],
    queryFn: () =>
      storefrontService.listProducts({
        q: q || undefined,
        categoryId: categoryId || undefined,
        brandId: brandId || undefined,
        inStockOnly: inStockOnly || undefined,
        sort,
        page,
        limit: 12,
      }),
  });

  const products = data?.data ?? [];
  const totalPages = data?.meta?.totalPages ?? 1;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-[#0a1628] via-blue-900 to-blue-800 px-6 py-8 text-white shadow-sm sm:px-10">
        <span className="inline-block rounded-full bg-yellow-400/20 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-yellow-300">
          EIMS Online Store
        </span>
        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">Shop Quality Electronics</h1>
        <p className="mt-2 max-w-2xl text-sm text-blue-100">
          Browse verified products with real-time store inventory. Order online for delivery or branch pickup.
        </p>
      </div>

      {meta && !meta.store.enabled && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Online checkout is currently paused by the store administrator. You can still browse available products.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="Search phones, laptops, accessories, SKU…"
          className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        />
        <select
          value={categoryId}
          onChange={(e) => {
            setCategoryId(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">All Categories</option>
          {(meta?.categories ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={brandId}
          onChange={(e) => {
            setBrandId(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">All Brands</option>
          {(meta?.brands ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="featured">Featured</option>
          <option value="newest">Newest</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="name_asc">Name: A–Z</option>
        </select>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => {
              setInStockOnly(e.target.checked);
              setPage(1);
            }}
          />
          In stock only
        </label>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Unable to load products right now: {(error as Error).message}
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <div className="text-base font-semibold text-slate-800">No published products found</div>
          <p className="mt-1 text-sm text-slate-500">
            {q || categoryId || brandId || inStockOnly
              ? 'Try clearing your search or filters to see more items.'
              : 'Products published by the store administrator will appear here automatically.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {products.map((p) => (
            <Link
              key={p.id}
              to={`/products/${p.slug}`}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-all hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md"
            >
              <div className="flex h-48 items-center justify-center bg-slate-50 p-4">
                <ProductImage src={p.imageUrl} alt={p.name} size="lg" className="h-full w-full border-0 object-contain" />
              </div>
              <div className="flex flex-1 flex-col p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-600">
                  {p.brand.name} · {p.category.name}
                </div>
                <h2 className="mt-1 line-clamp-2 text-sm font-bold text-slate-900 group-hover:text-blue-700">
                  {p.name}
                </h2>
                {p.shortDescription && (
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500">{p.shortDescription}</p>
                )}
                <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                  <div className="text-base font-extrabold text-[#0a1628]">
                    {currency} {p.minPrice}
                    {p.maxPrice !== p.minPrice ? '+' : ''}
                  </div>
                  <Badge
                    label={p.isInStock ? 'In Stock' : 'Out of Stock'}
                    color={p.isInStock ? 'green' : 'red'}
                  />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2 text-sm">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 disabled:opacity-40"
          >
            ← Previous
          </button>
          <span className="text-slate-600">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 disabled:opacity-40"
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );
}
