import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { productsService, Product } from '../../services/products.service';
import { useAuthStore } from '../../store/auth.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input, Select } from '../../components/ui/Input';
import { ProductImage } from '../../components/ui/ProductImage';
import { ProductImageField } from '../../components/ui/ProductImageField';
import { validateIntegerRange, validateNonNegativeDecimal } from '../../utils/validation';
import { CURRENCY_OPTIONS, SupportedCurrency, canPublishVariantOnline, formatCurrency } from '../../utils/currency';

interface ProductForm {
  name: string;
  model: string;
  categoryId: string;
  brandId: string;
  warrantyDays: string;
  isPublished: boolean;
  slug: string;
  shortDescription: string;
  specificationsJson: string;
}

interface VariantForm {
  sku: string;
  retailPrice: string;
  wholesalePrice: string;
  costPrice: string;
  priceCurrency: SupportedCurrency;
  costCurrency: SupportedCurrency;
  onlinePrice: string;
  isPublishedOnline: boolean;
  reorderPoint: string;
  unitOfMeasure: string;
}

export function ProductsPage() {
  const qc = useQueryClient();
  const canCreate = useAuthStore((s) => s.hasPermission('products:create'));
  const canEdit = useAuthStore((s) => s.hasPermission('products:edit'));
  const canArchive = useAuthStore((s) => s.hasPermission('products:archive'));
  const canPublish = useAuthStore((s) => s.hasPermission('products:publish'));

  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageRemoved, setImageRemoved] = useState(false);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);

  // Quick category/brand creation
  const [showCategory, setShowCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [catError, setCatError] = useState<string | null>(null);
  const [showBrand, setShowBrand] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [brandError, setBrandError] = useState<string | null>(null);

  // Barcode inline add
  const [barcodeDraft, setBarcodeDraft] = useState<Record<string, string>>({});
  // Variant online store settings draft
  const [variantOnlineDraft, setVariantOnlineDraft] = useState<
    Record<string, { isPublishedOnline: boolean; onlinePrice: string; priceCurrency: string }>
  >({});
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailSuccess, setDetailSuccess] = useState<string | null>(null);

  const { data: products, isLoading, error: loadError } = useQuery({
    queryKey: ['products', search],
    queryFn: () => productsService.getProducts({ search, limit: 50 }),
  });
  const { data: categories } = useQuery({ queryKey: ['categories'], queryFn: productsService.getCategories });
  const { data: brands } = useQuery({ queryKey: ['brands'], queryFn: productsService.getBrands });
  const { data: productDetail, isLoading: detailLoading } = useQuery({
    queryKey: ['product-detail', selectedId],
    queryFn: () => productsService.getProduct(selectedId!),
    enabled: !!selectedId,
  });

  const catOptions = [
    { value: '', label: 'Select category' },
    ...(categories?.data ?? []).map((c) => ({ value: c.id, label: c.name })),
  ];
  const brandOptions = [
    { value: '', label: 'Select brand' },
    ...(brands?.data ?? []).map((b) => ({ value: b.id, label: b.name })),
  ];

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProductForm>({
    mode: 'onTouched',
    defaultValues: {
      name: '',
      model: '',
      categoryId: '',
      brandId: '',
      warrantyDays: '',
      isPublished: false,
      slug: '',
      shortDescription: '',
      specificationsJson: '',
    },
  });

  const {
    register: regVar,
    handleSubmit: handleVarSubmit,
    reset: resetVar,
    formState: { errors: varErrors, isSubmitting: varSubmitting },
  } = useForm<VariantForm>({
    mode: 'onTouched',
    defaultValues: {
      sku: '',
      retailPrice: '',
      wholesalePrice: '',
      costPrice: '',
      priceCurrency: 'ETB',
      costCurrency: 'ETB',
      onlinePrice: '',
      isPublishedOnline: false,
      reorderPoint: '5',
      unitOfMeasure: 'Each',
    },
  });

  const openCreateProduct = () => {
    setEditingProduct(null);
    setImageFile(null);
    setImageRemoved(false);
    setImageUploadError(null);
    createMutation.reset();
    reset({
      name: '',
      model: '',
      categoryId: '',
      brandId: '',
      warrantyDays: '',
      isPublished: false,
      slug: '',
      shortDescription: '',
      specificationsJson: '',
    });
    setShowCreate(true);
  };

  const openEditProduct = (product: Product) => {
    setEditingProduct(product);
    setImageFile(null);
    setImageRemoved(false);
    setImageUploadError(null);
    updateProductMutation.reset();
    reset({
      name: product.name,
      model: product.model ?? '',
      categoryId: product.category.id,
      brandId: product.brand.id,
      warrantyDays: product.warrantyDays != null ? String(product.warrantyDays) : '',
      isPublished: Boolean(product.isPublished),
      slug: product.slug ?? '',
      shortDescription: product.shortDescription ?? '',
      specificationsJson:
        product.specifications && Object.keys(product.specifications).length > 0
          ? JSON.stringify(product.specifications, null, 2)
          : '',
    });
    setShowCreate(true);
  };

  const closeProductModal = () => {
    setShowCreate(false);
    setEditingProduct(null);
    setImageFile(null);
    setImageRemoved(false);
    setImageUploadError(null);
    createMutation.reset();
    updateProductMutation.reset();
    reset({
      name: '',
      model: '',
      categoryId: '',
      brandId: '',
      warrantyDays: '',
      isPublished: false,
      slug: '',
      shortDescription: '',
      specificationsJson: '',
    });
  };

  const parseSpecifications = (raw: string): Record<string, unknown> | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Specifications must be a valid JSON object (e.g. {"Storage": "256GB"})');
    }
    return parsed as Record<string, unknown>;
  };

  const createMutation = useMutation({
    mutationFn: async (d: ProductForm) => {
      const specifications = parseSpecifications(d.specificationsJson);
      let imageUrl: string | undefined;
      if (imageFile) {
        const uploaded = await productsService.uploadImage(imageFile);
        imageUrl = uploaded.url;
      }
      return productsService.createProduct({
        name: d.name.trim(),
        model: d.model.trim() || undefined,
        categoryId: d.categoryId,
        brandId: d.brandId,
        warrantyDays: d.warrantyDays ? Number(d.warrantyDays) : undefined,
        ...(imageUrl ? { imageUrl } : {}),
        ...(canPublish ? { isPublished: d.isPublished } : {}),
        ...(d.slug.trim() ? { slug: d.slug.trim() } : {}),
        ...(d.shortDescription.trim() ? { shortDescription: d.shortDescription.trim() } : {}),
        ...(specifications ? { specifications } : {}),
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['pos-variants'] });
      closeProductModal();
      setSelectedId(res.data.id);
    },
    onError: (err: Error) => setImageUploadError(err.message),
  });

  const updateProductMutation = useMutation({
    mutationFn: async (d: ProductForm) => {
      const specifications = parseSpecifications(d.specificationsJson);
      let imageUrl: string | null | undefined;
      if (imageFile) {
        const uploaded = await productsService.uploadImage(imageFile);
        imageUrl = uploaded.url;
      } else if (imageRemoved) {
        imageUrl = null;
      }
      return productsService.updateProduct(editingProduct!.id, {
        name: d.name.trim(),
        model: d.model.trim() || undefined,
        categoryId: d.categoryId,
        brandId: d.brandId,
        warrantyDays: d.warrantyDays ? Number(d.warrantyDays) : undefined,
        ...(imageUrl !== undefined ? { imageUrl } : {}),
        ...(canPublish ? { isPublished: d.isPublished } : {}),
        ...(d.slug.trim() ? { slug: d.slug.trim() } : {}),
        shortDescription: d.shortDescription.trim() || undefined,
        ...(specifications !== undefined ? { specifications } : {}),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['product-detail', editingProduct?.id] });
      qc.invalidateQueries({ queryKey: ['variants-prices'] });
      qc.invalidateQueries({ queryKey: ['pos-variants'] });
      closeProductModal();
    },
    onError: (err: Error) => setImageUploadError(err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => productsService.archiveProduct(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['products'] }),
  });

  const createCategoryMutation = useMutation({
    mutationFn: (name: string) => productsService.createCategory({ name }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['categories'] });
      setNewCategoryName('');
      setCatError(null);
      setShowCategory(false);
    },
    onError: (err: Error) => setCatError(err.message),
  });

  const createBrandMutation = useMutation({
    mutationFn: (name: string) => productsService.createBrand({ name }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['brands'] });
      setNewBrandName('');
      setBrandError(null);
      setShowBrand(false);
    },
    onError: (err: Error) => setBrandError(err.message),
  });

  const createVariantMutation = useMutation({
    mutationFn: (d: VariantForm) =>
      productsService.createVariant(selectedId!, {
        sku: d.sku.trim().toUpperCase(),
        retailPrice: d.retailPrice.trim(),
        wholesalePrice: d.wholesalePrice.trim(),
        costPrice: d.costPrice.trim(),
        priceCurrency: d.priceCurrency,
        costCurrency: d.costCurrency,
        ...(d.onlinePrice.trim() ? { onlinePrice: d.onlinePrice.trim() } : {}),
        ...(canPublish ? { isPublishedOnline: d.isPublishedOnline } : {}),
        reorderPoint: Number(d.reorderPoint || 5),
        unitOfMeasure: d.unitOfMeasure.trim() || 'Each',
      }),
    onSuccess: () => {
      setDetailError(null);
      setDetailSuccess('Variant added.');
      qc.invalidateQueries({ queryKey: ['product-detail', selectedId] });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['pos-variants'] });
      qc.invalidateQueries({ queryKey: ['variants-prices'] });
      resetVar();
    },
    onError: (err: Error) => {
      setDetailSuccess(null);
      setDetailError(err.message);
    },
  });

  const updateVariantOnlineMutation = useMutation({
    mutationFn: ({
      variantId,
      isPublishedOnline,
      onlinePrice,
      priceCurrency,
    }: {
      variantId: string;
      isPublishedOnline?: boolean;
      onlinePrice: string | null;
      priceCurrency?: 'ETB' | 'USD';
    }) =>
      productsService.updateVariant(variantId, {
        ...(isPublishedOnline !== undefined ? { isPublishedOnline } : {}),
        ...(priceCurrency !== undefined ? { priceCurrency } : {}),
        onlinePrice,
      }),
    onSuccess: () => {
      setDetailError(null);
      setDetailSuccess('Variant online settings updated.');
      qc.invalidateQueries({ queryKey: ['product-detail', selectedId] });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['store-products'] });
    },
    onError: (err: Error) => {
      setDetailSuccess(null);
      setDetailError(err.message);
    },
  });

  const addBarcodeMutation = useMutation({
    mutationFn: ({ variantId, barcode }: { variantId: string; barcode: string }) =>
      productsService.addBarcode(variantId, { barcode, isPrimary: true }),
    onSuccess: (_, vars) => {
      setDetailError(null);
      setBarcodeDraft((prev) => ({ ...prev, [vars.variantId]: '' }));
      qc.invalidateQueries({ queryKey: ['product-detail', selectedId] });
      qc.invalidateQueries({ queryKey: ['pos-variants'] });
    },
    onError: (err: Error) => setDetailError(err.message),
  });

  const removeBarcodeMutation = useMutation({
    mutationFn: ({ variantId, barcode }: { variantId: string; barcode: string }) =>
      productsService.removeBarcode(variantId, barcode),
    onSuccess: () => {
      setDetailError(null);
      qc.invalidateQueries({ queryKey: ['product-detail', selectedId] });
      qc.invalidateQueries({ queryKey: ['pos-variants'] });
    },
    onError: (err: Error) => setDetailError(err.message),
  });

  const archiveVariantMutation = useMutation({
    mutationFn: (variantId: string) => productsService.archiveVariant(variantId),
    onSuccess: () => {
      setDetailError(null);
      qc.invalidateQueries({ queryKey: ['product-detail', selectedId] });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['pos-variants'] });
      qc.invalidateQueries({ queryKey: ['variants-prices'] });
    },
    onError: (err: Error) => setDetailError(err.message),
  });

  const rows: Product[] = products?.data ?? [];
  const detail = productDetail?.data;
  const productMutationError = editingProduct ? updateProductMutation.error : createMutation.error;
  const isSavingProduct = isSubmitting || createMutation.isPending || updateProductMutation.isPending;

  return (
    <div>
      <PageHeader
        title="Products"
        subtitle="Product catalog — categories, brands, variants and barcodes"
        action={
          canCreate ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => { setCatError(null); setShowCategory(true); }}>
                + Category
              </Button>
              <Button variant="secondary" size="sm" onClick={() => { setBrandError(null); setShowBrand(true); }}>
                + Brand
              </Button>
              <Button onClick={openCreateProduct}>
                + New Product
              </Button>
            </div>
          ) : undefined
        }
      />

      {loadError ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load products: {loadError.message}
        </div>
      ) : (
        <>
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
              {
                key: 'name',
                header: 'Product',
                render: (p) => (
                  <div className="flex items-center gap-3">
                    <ProductImage src={p.imageUrl} alt={p.name} size="sm" />
                    <span className="font-medium text-gray-900">{p.name}</span>
                  </div>
                ),
              },
              { key: 'category', header: 'Category', render: (p) => p.category.name },
              { key: 'brand', header: 'Brand', render: (p) => p.brand.name },
              { key: 'model', header: 'Model', render: (p) => p.model || '—' },
              { key: 'variants', header: 'Variants', render: (p) => p._count?.variants ?? 0, className: 'text-center' },
              {
                key: 'status',
                header: 'Status',
                render: (p) => (p.isActive ? <Badge label="Active" color="green" /> : <Badge label="Archived" color="gray" />),
              },
              {
                key: 'online',
                header: 'Online Store',
                render: (p) =>
                  p.isPublished ? (
                    <Badge label="Published" color="blue" />
                  ) : (
                    <Badge label="Internal only" color="gray" />
                  ),
              },
              {
                key: 'actions',
                header: '',
                className: 'text-right',
                render: (p) => (
                  <div className="flex justify-end gap-2">
                    {canEdit && (
                      <Button size="sm" variant="secondary" onClick={() => openEditProduct(p)}>
                        Edit
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => { setDetailError(null); setSelectedId(p.id); }}>
                      Manage
                    </Button>
                    {p.isActive && canArchive && (
                      <Button size="sm" variant="danger" onClick={() => archiveMutation.mutate(p.id)}>
                        Archive
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
            data={rows}
            keyFn={(p) => p.id}
            loading={isLoading}
            emptyIcon="📱"
            emptyTitle="No products in catalog yet"
            emptyMessage="Create a category, brand, and your first product with SKU variants to enable stock and sales."
            emptyAction={
              canCreate ? (
                <Button size="sm" onClick={openCreateProduct}>
                  + Add Product
                </Button>
              ) : undefined
            }
          />
        </>
      )}

      {/* Category Modal */}
      <Modal open={showCategory} title="New Category" onClose={() => setShowCategory(false)}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = newCategoryName.trim();
            if (!trimmed) { setCatError('Category name is required'); return; }
            createCategoryMutation.mutate(trimmed);
          }}
          className="space-y-4"
        >
          {catError && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{catError}</div>}
          <Input
            label="Category name"
            required
            placeholder="e.g. Smartphones"
            value={newCategoryName}
            onChange={(e) => { setNewCategoryName(e.target.value); if (catError) setCatError(null); }}
          />
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setShowCategory(false)}>Cancel</Button>
            <Button type="submit" loading={createCategoryMutation.isPending}>Create Category</Button>
          </div>
        </form>
      </Modal>

      {/* Brand Modal */}
      <Modal open={showBrand} title="New Brand" onClose={() => setShowBrand(false)}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = newBrandName.trim();
            if (!trimmed) { setBrandError('Brand name is required'); return; }
            createBrandMutation.mutate(trimmed);
          }}
          className="space-y-4"
        >
          {brandError && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{brandError}</div>}
          <Input
            label="Brand name"
            required
            placeholder="e.g. Samsung"
            value={newBrandName}
            onChange={(e) => { setNewBrandName(e.target.value); if (brandError) setBrandError(null); }}
          />
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setShowBrand(false)}>Cancel</Button>
            <Button type="submit" loading={createBrandMutation.isPending}>Create Brand</Button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Product Modal */}
      <Modal open={showCreate} title={editingProduct ? `Edit Product — ${editingProduct.name}` : 'New Product'} onClose={closeProductModal}>
        <form onSubmit={handleSubmit((d) => { setImageUploadError(null); editingProduct ? updateProductMutation.mutate(d) : createMutation.mutate(d); })} noValidate className="space-y-4">
          {(productMutationError || imageUploadError) && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {imageUploadError || productMutationError?.message}
            </div>
          )}
          <ProductImageField
            existingUrl={editingProduct?.imageUrl}
            selectedFile={imageFile}
            removed={imageRemoved}
            disabled={isSavingProduct}
            onSelectFile={(file) => {
              setImageFile(file);
              setImageRemoved(false);
              setImageUploadError(null);
            }}
            onRemove={() => {
              setImageFile(null);
              setImageRemoved(true);
              setImageUploadError(null);
            }}
          />
          <Input
            label="Product name"
            required
            {...register('name', {
              validate: (v) => {
                const t = v.trim();
                if (!t) return 'Product name is required';
                if (t.length < 2) return 'Product name must be at least 2 characters';
                if (t.length > 160) return 'Product name must be 160 characters or fewer';
                return true;
              },
            })}
            error={errors.name?.message}
          />
          <Input
            label="Model number"
            {...register('model', {
              maxLength: { value: 80, message: 'Model number must be 80 characters or fewer' },
            })}
            placeholder="e.g. SM-A556B"
            error={errors.model?.message}
          />
          <Select label="Category" required options={catOptions} {...register('categoryId', { required: 'Please select a category' })} error={errors.categoryId?.message} />
          <Select label="Brand" required options={brandOptions} {...register('brandId', { required: 'Please select a brand' })} error={errors.brandId?.message} />
          <Input
            label="Warranty (days)"
            type="number"
            min="0"
            max="3650"
            step="1"
            {...register('warrantyDays', {
              validate: (v) => validateIntegerRange(v, 'Warranty days', 0, 3650, false),
            })}
            placeholder="365"
            error={errors.warrantyDays?.message}
          />
          <div className="space-y-3 rounded-xl border border-blue-100 bg-blue-50/40 p-3.5">
            <div className="text-xs font-bold uppercase tracking-wide text-blue-700">
              Online Store Settings
            </div>
            {canPublish ? (
              <label className="flex items-center gap-2 text-sm text-gray-800">
                <input type="checkbox" {...register('isPublished')} />
                <span>Publish product on public online store (/shop)</span>
              </label>
            ) : (
              <p className="text-xs text-gray-500">
                Requires <code className="font-mono">products:publish</code> permission to change publication status.
              </p>
            )}
            <Input
              label="URL Slug (optional)"
              {...register('slug', {
                validate: (v) => {
                  const t = v.trim();
                  if (!t) return true;
                  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(t)
                    ? true
                    : 'Use lowercase letters, numbers, and hyphens only';
                },
              })}
              placeholder="e.g. samsung-galaxy-a55"
              error={errors.slug?.message}
            />
            <Input
              label="Short Description (optional)"
              {...register('shortDescription', {
                maxLength: { value: 300, message: 'Must be 300 characters or fewer' },
              })}
              placeholder="Concise summary shown on product cards"
              error={errors.shortDescription?.message}
            />
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">
                Specifications JSON (optional)
              </label>
              <textarea
                rows={3}
                {...register('specificationsJson', {
                  validate: (v) => {
                    const t = v.trim();
                    if (!t) return true;
                    try {
                      const p = JSON.parse(t) as unknown;
                      if (!p || typeof p !== 'object' || Array.isArray(p)) {
                        return 'Must be a JSON object like {"RAM": "8GB", "Storage": "256GB"}';
                      }
                      return true;
                    } catch {
                      return 'Invalid JSON format';
                    }
                  },
                })}
                placeholder='{"Display": "6.6 AMOLED", "Storage": "256GB"}'
                className="w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-xs outline-none focus:border-blue-500"
              />
              {errors.specificationsJson?.message && (
                <p className="mt-1 text-xs text-red-600">{errors.specificationsJson.message}</p>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={closeProductModal}>Cancel</Button>
            <Button type="submit" loading={isSavingProduct}>
              {editingProduct ? 'Save Changes' : 'Create Product'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Product Detail & Variants Modal */}
      <Modal
        open={!!selectedId}
        title={detail ? `${detail.name} — Variants & Barcodes` : 'Product Detail'}
        onClose={() => { setSelectedId(null); resetVar(); setDetailError(null); setDetailSuccess(null); setVariantOnlineDraft({}); }}
        size="lg"
      >
        {detailLoading || !detail ? (
          <div className="py-8 text-center text-sm text-gray-400">Loading product…</div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-4 rounded-lg bg-gray-50 p-3 text-sm">
              <ProductImage src={detail.imageUrl} alt={detail.name} size="lg" />
              <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
                <div><span className="block text-[11px] font-semibold uppercase text-gray-400">Category</span>{detail.category.name}</div>
                <div><span className="block text-[11px] font-semibold uppercase text-gray-400">Brand</span>{detail.brand.name}</div>
                <div><span className="block text-[11px] font-semibold uppercase text-gray-400">Model</span>{detail.model || '—'}</div>
                <div><span className="block text-[11px] font-semibold uppercase text-gray-400">Warranty</span>{detail.warrantyDays ? `${detail.warrantyDays}d` : '—'}</div>
              </div>
            </div>

            {detailError && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{detailError}</div>
            )}
            {detailSuccess && (
              <div className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{detailSuccess}</div>
            )}

            {/* Existing variants */}
            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                Active Variants ({detail.variants?.length ?? 0})
              </h3>
              {(detail.variants ?? []).length === 0 ? (
                <div className="rounded-lg border border-dashed border-gray-300 py-5 text-center text-xs text-gray-400">
                  No variants yet. Add a variant below so this product can be purchased, stocked, and sold.
                </div>
              ) : (
                <div className="max-h-72 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
                  {(detail.variants ?? []).map((v) => {
                    const draft = variantOnlineDraft[v.id] ?? {
                      isPublishedOnline: Boolean(v.isPublishedOnline),
                      onlinePrice: v.onlinePrice != null ? String(v.onlinePrice) : '',
                      priceCurrency: v.priceCurrency ?? '',
                    };
                    const eligibleForOnline = canPublishVariantOnline({
                      priceCurrency: draft.priceCurrency || null,
                      onlinePrice: draft.onlinePrice,
                    });
                    return (
                    <div key={v.id} className="space-y-2 p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <ProductImage src={v.imageUrl || detail.imageUrl} alt={`${detail.name} ${v.sku}`} size="sm" />
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-semibold text-gray-900">{v.sku}</span>
                              <Badge
                                label={v.priceCurrency ?? 'Currency Unset'}
                                color={v.priceCurrency === 'ETB' ? 'green' : v.priceCurrency === 'USD' ? 'amber' : 'gray'}
                              />
                              <Badge
                                label={v.isPublishedOnline ? 'Online' : 'Hidden Online'}
                                color={v.isPublishedOnline ? 'blue' : 'gray'}
                              />
                            </div>
                            <div className="text-gray-500">
                              Cost {formatCurrency(v.costPrice, v.costCurrency ?? v.priceCurrency)} · Retail {formatCurrency(v.retailPrice, v.priceCurrency)} · Wholesale {formatCurrency(v.wholesalePrice, v.priceCurrency)}
                              {v.onlinePrice != null ? ` · Online ${formatCurrency(v.onlinePrice, 'ETB')}` : v.priceCurrency === 'ETB' ? ' · Online uses ETB retail' : ' · Needs ETB online price'}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-gray-400">
                              <span>Barcodes:</span>
                              {(v.barcodes ?? []).length === 0 ? (
                                <span>none</span>
                              ) : (
                                (v.barcodes ?? []).map((b) => (
                                  <span key={b.barcode} className="inline-flex items-center gap-1 rounded bg-gray-100 px-1.5 py-0.5 font-mono text-gray-700">
                                    {b.barcode}
                                    {canEdit && (
                                      <button
                                        type="button"
                                        title="Remove barcode"
                                        className="text-gray-400 hover:text-red-600"
                                        onClick={() => removeBarcodeMutation.mutate({ variantId: v.id, barcode: b.barcode })}
                                      >
                                        ×
                                      </button>
                                    )}
                                  </span>
                                ))
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {canEdit && (
                            <>
                              <input
                                value={barcodeDraft[v.id] ?? ''}
                                onChange={(e) => setBarcodeDraft((prev) => ({ ...prev, [v.id]: e.target.value }))}
                                placeholder="Add barcode"
                                className="w-32 rounded border border-gray-300 px-2 py-1 text-xs outline-none focus:border-blue-500"
                              />
                              <Button
                                size="sm"
                                variant="secondary"
                                loading={addBarcodeMutation.isPending}
                                onClick={() => {
                                  const code = (barcodeDraft[v.id] ?? '').trim();
                                  if (code.length < 4) {
                                    setDetailError('Barcode must be at least 4 characters');
                                    return;
                                  }
                                  addBarcodeMutation.mutate({ variantId: v.id, barcode: code });
                                }}
                              >
                                Add
                              </Button>
                            </>
                          )}
                          {canArchive && v.isActive && (
                            <Button
                              size="sm"
                              variant="danger"
                              loading={archiveVariantMutation.isPending}
                              onClick={() => archiveVariantMutation.mutate(v.id)}
                            >
                              Archive
                            </Button>
                          )}
                        </div>
                      </div>

                      {(canEdit || canPublish) && (
                        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-gray-500">Price Cur:</span>
                            <select
                              disabled={!canEdit}
                              value={draft.priceCurrency}
                              onChange={(e) =>
                                setVariantOnlineDraft((prev) => ({
                                  ...prev,
                                  [v.id]: { ...draft, priceCurrency: e.target.value },
                                }))
                              }
                              className="rounded border border-gray-300 bg-white px-2 py-1 text-xs outline-none focus:border-blue-500"
                            >
                              <option value="">Unset</option>
                              <option value="ETB">ETB</option>
                              <option value="USD">USD</option>
                            </select>
                          </div>
                          <label className="flex items-center gap-1.5 text-[11px] font-medium text-gray-700">
                            <input
                              type="checkbox"
                              checked={draft.isPublishedOnline}
                              disabled={!canPublish}
                              onChange={(e) =>
                                setVariantOnlineDraft((prev) => ({
                                  ...prev,
                                  [v.id]: { ...draft, isPublishedOnline: e.target.checked },
                                }))
                              }
                            />
                            Publish variant online
                          </label>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-gray-500">Online price (ETB):</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              disabled={!canEdit}
                              value={draft.onlinePrice}
                              onChange={(e) =>
                                setVariantOnlineDraft((prev) => ({
                                  ...prev,
                                  [v.id]: { ...draft, onlinePrice: e.target.value },
                                }))
                              }
                              placeholder={draft.priceCurrency === 'ETB' ? 'Use ETB retail' : 'Required ETB'}
                              className="w-28 rounded border border-gray-300 px-2 py-1 text-xs outline-none focus:border-blue-500"
                            />
                          </div>
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={updateVariantOnlineMutation.isPending}
                            onClick={() => {
                              const trimmedPrice = draft.onlinePrice.trim();
                              if (trimmedPrice && (!/^\d{1,12}(\.\d{1,4})?$/.test(trimmedPrice) || Number(trimmedPrice) <= 0)) {
                                setDetailError('Online price must be a positive decimal greater than 0.');
                                return;
                              }
                              if (draft.isPublishedOnline && !eligibleForOnline) {
                                setDetailError(
                                  'USD or unset-currency variants require an explicit ETB Online Price before publishing online.',
                                );
                                return;
                              }
                              updateVariantOnlineMutation.mutate({
                                variantId: v.id,
                                ...(canPublish ? { isPublishedOnline: draft.isPublishedOnline } : {}),
                                ...(canEdit && (draft.priceCurrency === 'ETB' || draft.priceCurrency === 'USD')
                                  ? { priceCurrency: draft.priceCurrency }
                                  : {}),
                                onlinePrice: trimmedPrice || null,
                              });
                            }}
                          >
                            Save Online
                          </Button>
                          {!eligibleForOnline && (
                            <span className="text-[10px] text-amber-700">
                              Explicit ETB online price required to publish online
                            </span>
                          )}
                          {!canPublish && (
                            <span className="text-[10px] text-gray-400">
                              Requires products:publish to change visibility
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                  })}
                </div>
              )}
            </div>

            {/* Add Variant Form */}
            <form
              noValidate
              onSubmit={handleVarSubmit((d) => createVariantMutation.mutate(d))}
              className="space-y-3 rounded-xl border border-blue-100 bg-blue-50/40 p-4"
            >
              <h3 className="text-xs font-bold uppercase tracking-wide text-blue-700">Add Variant</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Input
                  label="SKU"
                  required
                  placeholder="e.g. SAM-A55-BLK"
                  {...regVar('sku', {
                    validate: (v) => (v.trim().length >= 2 ? true : 'SKU must be at least 2 characters'),
                  })}
                  error={varErrors.sku?.message}
                />
                <Input
                  label="Unit"
                  placeholder="Each"
                  {...regVar('unitOfMeasure')}
                />
                <Input
                  label="Reorder Point"
                  type="number"
                  min="0"
                  step="1"
                  {...regVar('reorderPoint', {
                    validate: (v) => validateIntegerRange(v, 'Reorder point', 0, 100000, true),
                  })}
                  error={varErrors.reorderPoint?.message}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Input
                  label="Cost Price"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  {...regVar('costPrice', {
                    validate: (v) => validateNonNegativeDecimal(v, 'Cost price', { allowZero: true }),
                  })}
                  error={varErrors.costPrice?.message}
                />
                <Input
                  label="Retail Price"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  {...regVar('retailPrice', {
                    validate: (v) => validateNonNegativeDecimal(v, 'Retail price', { allowZero: false }),
                  })}
                  error={varErrors.retailPrice?.message}
                />
                <Input
                  label="Wholesale Price"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  {...regVar('wholesalePrice', {
                    validate: (v) => validateNonNegativeDecimal(v, 'Wholesale price', { allowZero: false }),
                  })}
                  error={varErrors.wholesalePrice?.message}
                />
              </div>
              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                <Select
                  label="Price Currency (Retail & Wholesale)"
                  required
                  options={CURRENCY_OPTIONS}
                  {...regVar('priceCurrency')}
                />
                <Select
                  label="Cost Currency"
                  required
                  options={CURRENCY_OPTIONS}
                  {...regVar('costCurrency')}
                />
              </div>
              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
                <Input
                  label="Online Price in ETB (required if price currency is USD)"
                  type="number"
                  step="0.01"
                  min="0.01"
                  {...regVar('onlinePrice', {
                    validate: (v) =>
                      !v.trim() ? true : validateNonNegativeDecimal(v, 'Online price', { allowZero: false }),
                  })}
                  error={varErrors.onlinePrice?.message}
                />
                {canPublish ? (
                  <label className="flex items-center gap-2 pb-2 text-xs font-medium text-gray-800">
                    <input type="checkbox" {...regVar('isPublishedOnline')} />
                    Publish variant on Online Store
                  </label>
                ) : (
                  <p className="pb-2 text-[11px] text-gray-500">
                    Requires products:publish to enable online sales.
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Button type="submit" size="sm" loading={varSubmitting || createVariantMutation.isPending}>
                  + Add Variant
                </Button>
              </div>
            </form>

            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setSelectedId(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
