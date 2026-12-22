import { apiGet, apiPost, apiPatch, apiDelete } from './api';

export interface Category { id: string; name: string; parentId: string | null; sortOrder: number; isActive: boolean; _count?: { products: number } }
export interface Brand { id: string; name: string; isActive: boolean; _count?: { products: number } }
export interface ProductVariant { id: string; sku: string; attributes: Record<string,unknown>; retailPrice: string; wholesalePrice: string; costPrice: string; reorderPoint: number; unitOfMeasure: string; imageUrl?: string; isActive: boolean; barcodes?: { barcode: string; isPrimary: boolean }[] }
export interface Product { id: string; name: string; model?: string; isActive: boolean; isSerialTracked: boolean; warrantyDays?: number; category: { id: string; name: string }; brand: { id: string; name: string }; _count?: { variants: number }; variants?: ProductVariant[] }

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
  getProducts: (params?: { page?: number; limit?: number; search?: string; categoryId?: string }) =>
    apiGet<Product[]>('/products', params as Record<string,unknown>),
  getProduct: (id: string) => apiGet<Product>(`/products/${id}`),
  createProduct: (data: { categoryId: string; brandId: string; name: string; model?: string; warrantyDays?: number }) =>
    apiPost<Product>('/products', data),
  updateProduct: (id: string, data: Partial<{ name: string; model: string; categoryId: string; brandId: string }>) =>
    apiPatch<Product>(`/products/${id}`, data),
  archiveProduct: (id: string) => apiPost<{ isActive: boolean }>(`/products/${id}/archive`),

  // Variants
  createVariant: (productId: string, data: { sku: string; attributes?: Record<string,unknown>; retailPrice: string; wholesalePrice: string; costPrice: string; unitOfMeasure?: string; reorderPoint?: number }) =>
    apiPost<ProductVariant>(`/products/${productId}/variants`, data),
  updateVariant: (variantId: string, data: Partial<ProductVariant>) =>
    apiPatch<ProductVariant>(`/products/variants/${variantId}`, data),
  archiveVariant: (variantId: string) =>
    apiPost<{ isActive: boolean }>(`/products/variants/${variantId}/archive`),
  updateVariantPrices: (variantId: string, data: { retailPrice?: string; wholesalePrice?: string }) =>
    apiPatch<ProductVariant>(`/products/variants/${variantId}/prices`, data),
  addBarcode: (variantId: string, data: { barcode: string; isPrimary?: boolean }) =>
    apiPost<{ barcode: string }>(`/products/variants/${variantId}/barcodes`, data),
};
