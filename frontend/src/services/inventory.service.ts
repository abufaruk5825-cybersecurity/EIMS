import { apiGet, apiPost, apiPatch } from './api';

export interface StockBalance {
  variantId: string;
  warehouseId: string;
  onHandQty: string;
  reservedQty: string;
  repairResvQty: string;
  damagedQty: string;
  available: string;
  costValuation: string;
  isLowStock: boolean;
  isOutOfStock?: boolean;
  variant: {
    id: string;
    sku: string;
    reorderPoint: number;
    costPrice?: string;
    costCurrency?: 'ETB' | 'USD' | null;
    priceCurrency?: 'ETB' | 'USD' | null;
    product: {
      id: string;
      name: string;
      category: { id?: string; name: string };
      brand: { id?: string; name: string };
    };
  };
  warehouse: {
    id: string;
    name: string;
    branch?: { id: string; name: string };
  };
}
export interface StockMovement { id: string; movementType: string; quantity: string; fromState?: string; toState?: string; sourceType: string; sourceId?: string; actorEmail: string; reasonCode?: string; notes?: string; createdAt: string; variant: { sku: string; product: { name: string } }; warehouse: { name: string } }
export interface StockCountItem {
  id: string;
  variantId: string;
  expectedQty: string;
  countedQty: string;
  varianceQty: string;
  movementId?: string | null;
  variant?: {
    id: string;
    sku: string;
    product: { name: string };
  } | null;
}
export interface StockCount {
  id: string;
  warehouseId: string;
  status: string;
  startedAt: string;
  completedAt?: string;
  notes?: string;
  warehouse: { id?: string; name: string };
  items?: StockCountItem[];
  _count?: { items: number };
}

export interface StockTransferItem {
  id: string;
  variantId: string;
  requestedQty: string;
  dispatchedQty?: string | null;
  receivedQty?: string | null;
  discrepancyNotes?: string | null;
  variant?: { id: string; sku: string; product: { name: string } } | null;
}

export interface StockTransfer {
  id: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  status: string;
  requestedAt: string;
  dispatchedAt?: string | null;
  receivedAt?: string | null;
  notes?: string | null;
  fromWarehouse: { id: string; name: string; branch?: { name: string } };
  toWarehouse: { id: string; name: string; branch?: { name: string } };
  items: StockTransferItem[];
  _count?: { items: number };
}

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
  listTransfers: (params?: { warehouseId?: string; status?: string; page?: number; limit?: number }) =>
    apiGet<StockTransfer[]>('/inventory/transfers', params as Record<string, unknown>),
  getTransfer: (id: string) => apiGet<StockTransfer>(`/inventory/transfers/${id}`),
  createTransfer: (data: { fromWarehouseId: string; toWarehouseId: string; notes?: string; items: { variantId: string; requestedQty: string }[] }) =>
    apiPost<StockTransfer>('/inventory/transfers', data),
  confirmTransfer: (id: string) => apiPost<{ id: string; status: string }>(`/inventory/transfers/${id}/confirm`),
  dispatchTransfer: (id: string, data?: { notes?: string; items?: { variantId: string; dispatchedQty: string }[] }) =>
    apiPost<StockTransfer>(`/inventory/transfers/${id}/dispatch`, data ?? {}),
  receiveTransfer: (id: string, data: { notes?: string; items: { variantId: string; receivedQty: string; discrepancyNotes?: string }[] }) =>
    apiPost<StockTransfer>(`/inventory/transfers/${id}/receive`, data),
  cancelTransfer: (id: string) => apiPost<{ id: string; status: string }>(`/inventory/transfers/${id}/cancel`),
};
