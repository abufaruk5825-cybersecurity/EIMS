import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { productsService, CatalogVariant } from '../../services/products.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';
import { validateNonNegativeDecimal } from '../../utils/validation';
import { CURRENCY_OPTIONS, formatCurrency } from '../../utils/currency';

export function PriceListsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const canEdit = useAuthStore((s) => s.hasPermission('price-lists:edit'));
  const canReadCost = useAuthStore((s) => s.hasPermission('products:read-cost'));
  const canCreateProduct = useAuthStore((s) => s.hasPermission('products:create'));

  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [categoryId, setCategoryId] = useState('');

  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null) setSearch(q);
  }, [searchParams]);
  const [editing, setEditing] = useState<CatalogVariant | null>(null);
  const [retailPrice, setRetailPrice] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [priceCurrency, setPriceCurrency] = useState('');
  const [priceErrors, setPriceErrors] = useState<{ retail?: string; wholesale?: string }>({});

  const { data: categories } = useQuery({
    queryKey: ['categories'],
    queryFn: productsService.getCategories,
  });

  const { data, isLoading, error: loadError } = useQuery({
    queryKey: ['variants-prices', search, categoryId],
    queryFn: () =>
      productsService.getVariants({
        search: search || undefined,
        categoryId: categoryId || undefined,
        limit: 100,
      }),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; retailPrice: string; wholesalePrice: string; priceCurrency?: 'ETB' | 'USD' }) =>
      productsService.updateVariantPrices(payload.id, {
        retailPrice: payload.retailPrice,
        wholesalePrice: payload.wholesalePrice,
        ...(payload.priceCurrency ? { priceCurrency: payload.priceCurrency } : {}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['variants-prices'] });
      qc.invalidateQueries({ queryKey: ['pos-variants'] });
      setEditing(null);
    },
  });

  const openEdit = (v: CatalogVariant) => {
    setEditing(v);
    setRetailPrice(String(v.retailPrice));
    setWholesalePrice(String(v.wholesalePrice));
    setPriceCurrency(v.priceCurrency ?? '');
    setPriceErrors({});
    updateMutation.reset();
  };

  const rows = data?.data ?? [];

  return (
    <div>
      <PageHeader
        title="Price Lists"
        subtitle="Manage retail and wholesale pricing across all active product variants"
      />

      {loadError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load price list: {loadError.message}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by SKU, product name, or barcode…"
          className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        />
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">All categories</option>
          {(categories?.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <DataTable
        columns={[
          {
            key: 'sku',
            header: 'SKU',
            render: (v) => <span className="font-mono text-xs text-gray-700">{v.sku}</span>,
          },
          {
            key: 'product',
            header: 'Product',
            render: (v) => (
              <div>
                <div className="font-medium text-gray-900">{v.product.name}</div>
                <div className="text-xs text-gray-400">
                  {v.product.brand.name} · {v.product.category.name}
                </div>
              </div>
            ),
          },
          {
            key: 'barcode',
            header: 'Barcode',
            render: (v) => (
              <span className="font-mono text-xs text-gray-500">
                {v.barcodes?.find((b) => b.isPrimary)?.barcode ?? v.barcodes?.[0]?.barcode ?? '—'}
              </span>
            ),
          },
          ...(canReadCost
            ? [
                {
                  key: 'cost',
                  header: 'Cost',
                  className: 'text-right',
                  render: (v: CatalogVariant) => (
                    <span className="text-gray-500">{formatCurrency(v.costPrice, v.costCurrency ?? v.priceCurrency)}</span>
                  ),
                },
              ]
            : []),
          {
            key: 'retail',
            header: 'Retail Price',
            className: 'text-right font-semibold',
            render: (v) => (
              <span className="text-blue-700">{formatCurrency(v.retailPrice, v.priceCurrency)}</span>
            ),
          },
          {
            key: 'wholesale',
            header: 'Wholesale Price',
            className: 'text-right font-semibold',
            render: (v) => (
              <span className="text-gray-900">{formatCurrency(v.wholesalePrice, v.priceCurrency)}</span>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (v) =>
              v.isActive ? <Badge label="Active" color="green" /> : <Badge label="Inactive" color="gray" />,
          },
          {
            key: 'actions',
            header: '',
            className: 'text-right',
            render: (v) =>
              canEdit ? (
                <Button size="sm" variant="secondary" onClick={() => openEdit(v)}>
                  Edit Prices
                </Button>
              ) : null,
          },
        ]}
        data={rows}
        keyFn={(v) => v.id}
        loading={isLoading}
        emptyIcon="💰"
        emptyTitle="No product variants to price"
        emptyMessage="Add products and SKU variants in the Products catalog to manage retail and wholesale pricing."
        emptyAction={
          canCreateProduct ? (
            <Button size="sm" onClick={() => navigate('/app/products')}>
              + Add Product
            </Button>
          ) : undefined
        }
      />

      <Modal
        open={!!editing}
        title={editing ? `Edit Prices — ${editing.sku}` : ''}
        onClose={() => {
          updateMutation.reset();
          setEditing(null);
        }}
      >
        {editing && (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const rRes = validateNonNegativeDecimal(retailPrice, 'Retail price', { allowZero: false });
              const wRes = validateNonNegativeDecimal(wholesalePrice, 'Wholesale price', { allowZero: false });
              const nextErrors = {
                retail: rRes === true ? undefined : rRes,
                wholesale: wRes === true ? undefined : wRes,
              };
              setPriceErrors(nextErrors);
              if (nextErrors.retail || nextErrors.wholesale) return;
              updateMutation.mutate({
                id: editing.id,
                retailPrice: retailPrice.trim(),
                wholesalePrice: wholesalePrice.trim(),
                ...(priceCurrency === 'ETB' || priceCurrency === 'USD'
                  ? { priceCurrency }
                  : {}),
              });
            }}
            className="space-y-4"
          >
            <div className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-600">
              <strong className="text-gray-900">{editing.product.name}</strong> ({editing.sku})
            </div>
            {updateMutation.error && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {updateMutation.error.message}
              </div>
            )}
            <Select
              label="Price Currency"
              value={priceCurrency}
              onChange={(e) => setPriceCurrency(e.target.value)}
              options={[
                { value: '', label: 'Currency not classified' },
                ...CURRENCY_OPTIONS,
              ]}
            />
            <Input
              label="Retail Price"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={retailPrice}
              onChange={(e) => {
                setRetailPrice(e.target.value);
                if (priceErrors.retail) setPriceErrors((p) => ({ ...p, retail: undefined }));
              }}
              error={priceErrors.retail}
            />
            <Input
              label="Wholesale Price"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={wholesalePrice}
              onChange={(e) => {
                setWholesalePrice(e.target.value);
                if (priceErrors.wholesale) setPriceErrors((p) => ({ ...p, wholesale: undefined }));
              }}
              error={priceErrors.wholesale}
            />
            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  updateMutation.reset();
                  setEditing(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" loading={updateMutation.isPending}>
                Save Prices
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
