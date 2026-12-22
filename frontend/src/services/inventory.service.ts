import { apiGet, apiPost, apiPatch } from './api';

export interface StockBalance { variantId: string; sku: string; productName: string; category: string; brand: string; warehouse: string; branch: string; onHandQty: string; reservedQty: string; repairResvQty: string; available: string; costPrice: string; retailPrice: string; costValuation: string; retailValuation: string; isLowStock: boolean; reorderPoint: number }
export interface StockMovement { id: string; movementType: string; quantity: string; fromState?: string; toState?: string; sourceType: string; sourceId?: string; actorEmail: string; reasonCode?: string; notes?: string; createdAt: string; variant: { sku: string; product: { name: string } }; warehouse: { name: string } }
export interface StockCount { id: string; warehouseId: string; status: string; startedAt: string; completedAt?: string; notes?: string; warehouse: { name: string }; _count?: { items: number } }

export const inventoryService = {
  getBalances: (params?: { warehouseId?: string; categoryId?: string; page?: number; limit?: number }) =>
    apiGet<StockBalance[]>('/inventory', params as Record<string,unknown>),
  getLowStock: (params?: { warehouseId?: string; page?: number; limit?: number }) =>
    apiGet<StockBalance[]>('/inventory/low-stock', params as Record<string,unknown>),
  getMovements: (params?: { variantId?: string; warehouseId?: string; movementType?: string; from?: string; to?: string; page?: number; limit?: number }) =>
    apiGet<StockMovement[]>('/inventory/movements', params as Record<string,unknown>),
  createAdjustment: (data: { variantId: string; warehouseId: string; quantity: string; reasonCode: string; notes?: string }) =>
    apiPost<StockMovement>('/inventory/adjustments', data),
  listCounts: (params?: { warehouseId?: string; page?: number; limit?: number }) =>
    apiGet<StockCount[]>('/inventory/counts', params as Record<string,unknown>),
  startCount: (data: { warehouseId: string; notes?: string }) =>
    apiPost<StockCount>('/inventory/counts', data),
  getCount: (id: string) => apiGet<StockCount>(`/inventory/counts/${id}`),
  submitCountItems: (id: string, items: { variantId: string; countedQty: string }[]) =>
    apiPatch<{ updated: number }>(`/inventory/counts/${id}/items`, { items }),
  submitCount: (id: string) => apiPost<{ id: string; status: string }>(`/inventory/counts/${id}/submit`),
  approveCount: (id: string) => apiPost<{ id: string; status: string; adjustedItems: number }>(`/inventory/counts/${id}/approve`),
  rejectCount: (id: string) => apiPost<{ id: string; status: string }>(`/inventory/counts/${id}/reject`),
};
