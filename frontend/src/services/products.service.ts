import { api, apiGet, apiPost, apiPatch, apiDelete } from './api';

export interface Category { id: string; name: string; parentId: string | null; sortOrder: number; isActive: boolean; _count?: { products: number } }
export interface Brand { id: string; name: string; isActive: boolean; _count?: { products: number } }
export interface ProductVariant {
  id: string;
  sku: string;
  attributes: Record<string, unknown>;
  retailPrice: string;
  wholesalePrice: string;
  costPrice: string;
  priceCurrency?: 'ETB' | 'USD' | null;
  costCurrency?: 'ETB' | 'USD' | null;
  onlineCurrency?: 'ETB';
  onlinePrice?: string | null;
  isPublishedOnline?: boolean;
  reorderPoint: number;
  unitOfMeasure: string;
  imageUrl?: string | null;
  isActive: boolean;
  barcodes?: { barcode: string; isPrimary: boolean }[];
}
export interface Product {
  id: string;
  name: string;
  model?: string;
  imageUrl?: string | null;
  isActive: boolean;
  isSerialTracked: boolean;
  warrantyDays?: number;
  isPublished?: boolean;
  publishedAt?: string | null;
  slug?: string | null;
  shortDescription?: string | null;
  specifications?: Record<string, unknown> | null;
  category: { id: string; name: string };
  brand: { id: string; name: string };
  _count?: { variants: number };
  variants?: ProductVariant[];
}

export interface CatalogVariant extends ProductVariant {
  availableStock?: string;
  product: {
    id: string;
    name: string;
    model?: string;
    imageUrl?: string | null;
    category: { id: string; name: string };
    brand: { id: string; name: string };
  };
}

export interface UploadedProductImage {
  url: string;
  filename: string;
  mimeType: string;
  size: number;
}

export const productsService = {
  // Categories
  getCategories: () => apiGet<Category[]>('/products/categories'),
  createCategory: (data: { name: string; parentId?: string; sortOrder?: number }) => apiPost<Category>('/products/categories', data),
  updateCategory: (id: string, data: Partial<{ name: string }>) => apiPatch<Category>(`/products/categories/${id}`, data),
  deleteCategory: (id: string) => apiDelete<{ deleted: boolean }>(`/products/categories/${id}`),

  // Brands
  getBrands: () => apiGet<Brand[]>('/products/brands'),
  createBrand: (data: { name: string }) => apiPost<Brand>('/products/brands', data),
  updateBrand: (id: string, data: { name: string }) => apiPatch<Brand>(`/products/brands/${id}`, data),
  deleteBrand: (id: string) => apiDelete<{ deleted: boolean }>(`/products/brands/${id}`),

  // Products
  uploadImage: async (file: File): Promise<UploadedProductImage> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post<{ success: boolean; data: UploadedProductImage }>(
      '/products/upload-image',
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );
    return res.data.data;
  },
  getProducts: (params?: { page?: number; limit?: number; search?: string; categoryId?: string }) =>
    apiGet<Product[]>('/products', params as Record<string,unknown>),
  getProduct: (id: string) => apiGet<Product>(`/products/${id}`),
  createProduct: (data: {
    categoryId: string;
    brandId: string;
    name: string;
    model?: string;
    warrantyDays?: number;
    imageUrl?: string;
    isPublished?: boolean;
    slug?: string;
    shortDescription?: string;
    specifications?: Record<string, unknown>;
  }) => apiPost<Product>('/products', data),
  updateProduct: (
    id: string,
    data: Partial<{
      name: string;
      model: string;
      categoryId: string;
      brandId: string;
      warrantyDays?: number;
      imageUrl?: string | null;
      isPublished?: boolean;
      slug?: string;
      shortDescription?: string;
      specifications?: Record<string, unknown>;
    }>,
  ) => apiPatch<Product>(`/products/${id}`, data),
  archiveProduct: (id: string) => apiPost<{ isActive: boolean }>(`/products/${id}/archive`),

  // Variants
  getVariants: (params?: { page?: number; limit?: number; search?: string; categoryId?: string; warehouseId?: string }) =>
    apiGet<CatalogVariant[]>('/products/variants', params as Record<string, unknown>),
  createVariant: (
    productId: string,
    data: {
      sku: string;
      attributes?: Record<string, unknown>;
      retailPrice: string;
      wholesalePrice: string;
      costPrice: string;
      priceCurrency?: 'ETB' | 'USD';
      costCurrency?: 'ETB' | 'USD';
      onlinePrice?: string | null;
      isPublishedOnline?: boolean;
      unitOfMeasure?: string;
      reorderPoint?: number;
    },
  ) => apiPost<ProductVariant>(`/products/${productId}/variants`, data),
  updateVariant: (variantId: string, data: Partial<ProductVariant>) =>
    apiPatch<ProductVariant>(`/products/variants/${variantId}`, data),
  archiveVariant: (variantId: string) =>
    apiPost<{ isActive: boolean }>(`/products/variants/${variantId}/archive`),
  updateVariantPrices: (
    variantId: string,
    data: { retailPrice?: string; wholesalePrice?: string; priceCurrency?: 'ETB' | 'USD' },
  ) => apiPatch<ProductVariant>(`/products/variants/${variantId}/prices`, data),
  addBarcode: (variantId: string, data: { barcode: string; isPrimary?: boolean }) =>
    apiPost<{ barcode: string }>(`/products/variants/${variantId}/barcodes`, data),
  removeBarcode: (variantId: string, barcode: string) =>
    apiDelete<{ deleted: boolean }>(`/products/variants/${variantId}/barcodes/${encodeURIComponent(barcode)}`),
};
