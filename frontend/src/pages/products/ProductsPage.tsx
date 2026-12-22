import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { productsService, Product } from '../../services/products.service';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';
import { useForm } from 'react-hook-form';

export function ProductsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState<Product | null>(null);

  const { data: products, isLoading } = useQuery({
    queryKey: ['products', search],
    queryFn: () => productsService.getProducts({ search, limit: 50 }),
  });
  const { data: categories } = useQuery({ queryKey: ['categories'], queryFn: productsService.getCategories });
  const { data: brands } = useQuery({ queryKey: ['brands'], queryFn: productsService.getBrands });

  const catOptions = [{ value: '', label: 'Select category' }, ...(categories?.data ?? []).map((c) => ({ value: c.id, label: c.name }))];
  const brandOptions = [{ value: '', label: 'Select brand' }, ...(brands?.data ?? []).map((b) => ({ value: b.id, label: b.name }))];

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<{ name: string; model: string; categoryId: string; brandId: string; warrantyDays: string }>();

  const createMutation = useMutation({
    mutationFn: (d: { name: string; model: string; categoryId: string; brandId: string; warrantyDays: string }) =>
      productsService.createProduct({ name: d.name, model: d.model || undefined, categoryId: d.categoryId, brandId: d.brandId, warrantyDays: d.warrantyDays ? Number(d.warrantyDays) : undefined }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['products'] }); setShowCreate(false); reset(); },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => productsService.archiveProduct(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['products'] }),
  });

  const rows = products?.data ?? [];

  return (
    <div>
      <PageHeader
        title="Products"
        subtitle="Product catalog — categories, brands, variants and barcodes"
        action={<Button onClick={() => setShowCreate(true)}>+ New Product</Button>}
      />

      <div className="mb-4 flex gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or model…"
          className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        />
      </div>

      <DataTable
        columns={[
          { key: 'name', header: 'Product', render: (p) => <span className="font-medium text-gray-900">{p.name}</span> },
          { key: 'category', header: 'Category', render: (p) => p.category.name },
          { key: 'brand', header: 'Brand', render: (p) => p.brand.name },
          { key: 'model', header: 'Model', render: (p) => p.model || '—' },
          { key: 'variants', header: 'Variants', render: (p) => p._count?.variants ?? 0, className: 'text-center' },
          { key: 'status', header: 'Status', render: (p) => p.isActive ? <Badge label="Active" color="green" /> : <Badge label="Archived" color="gray" /> },
          { key: 'actions', header: '', render: (p) => (
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setSelected(p)}>Manage</Button>
              {p.isActive && <Button size="sm" variant="danger" onClick={() => archiveMutation.mutate(p.id)}>Archive</Button>}
            </div>
          )},
        ]}
        data={rows}
        keyFn={(p) => p.id}
        loading={isLoading}
        emptyMessage="No products yet. Create your first product."
      />

      {/* Create product modal */}
      <Modal open={showCreate} title="New Product" onClose={() => { setShowCreate(false); reset(); }}>
        <form onSubmit={handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
          <Input label="Product name" required {...register('name', { required: 'Name is required' })} error={errors.name?.message} />
          <Input label="Model number" {...register('model')} placeholder="e.g. SM-A556B" />
          <Select label="Category" required options={catOptions} {...register('categoryId', { required: 'Select a category' })} error={errors.categoryId?.message} />
          <Select label="Brand" required options={brandOptions} {...register('brandId', { required: 'Select a brand' })} error={errors.brandId?.message} />
          <Input label="Warranty (days)" type="number" {...register('warrantyDays')} placeholder="365" />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={() => { setShowCreate(false); reset(); }}>Cancel</Button>
            <Button type="submit" loading={isSubmitting || createMutation.isPending}>Create Product</Button>
          </div>
        </form>
      </Modal>

      {/* Product detail modal */}
      <Modal open={!!selected} title={selected?.name ?? ''} onClose={() => setSelected(null)} size="lg">
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><span className="font-medium text-gray-500">Category:</span> {selected.category.name}</div>
              <div><span className="font-medium text-gray-500">Brand:</span> {selected.brand.name}</div>
              <div><span className="font-medium text-gray-500">Model:</span> {selected.model || '—'}</div>
              <div><span className="font-medium text-gray-500">Warranty:</span> {selected.warrantyDays ? `${selected.warrantyDays} days` : '—'}</div>
            </div>
            <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-700">
              Manage variants, barcodes and prices via the API (Swagger: http://localhost:3000/api/docs).
            </div>
            <div className="flex justify-end"><Button variant="secondary" onClick={() => setSelected(null)}>Close</Button></div>
          </div>
        )}
      </Modal>
    </div>
  );
}
