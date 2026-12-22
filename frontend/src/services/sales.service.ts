import { apiGet, apiPost } from './api';

export interface Sale { id: string; receiptNumber: string; status: string; subtotal: string; discountTotal: string; total: string; completedAt: string; customer?: { id: string; name: string }; cashier: { firstName: string; lastName: string }; _count?: { items: number } }

export const salesService = {
  getSales: (params?: { branchId?: string; customerId?: string; from?: string; to?: string; page?: number; limit?: number }) =>
    apiGet<Sale[]>('/sales', params as Record<string,unknown>),
  getSale: (id: string) => apiGet<Sale>(`/sales/${id}`),
  createSale: (data: { branchId: string; warehouseId: string; customerId?: string; items: { variantId: string; quantity: string; unitPrice?: string; discountPct?: string }[]; payments: { method: string; amount: string; reference?: string }[]; notes?: string }) =>
    apiPost<Sale>('/sales', data),
  voidSale: (id: string, reason: string) => apiPost<{ status: string }>(`/sales/${id}/void`, { reason }),
  getReturns: (params?: { saleId?: string; branchId?: string; page?: number; limit?: number }) =>
    apiGet<Sale[]>('/sales/returns', params as Record<string,unknown>),
  createReturn: (data: { saleId: string; items: { variantId: string; quantity: string; condition: string }[]; reason: string; refundMethod?: string }) =>
    apiPost<Sale>('/sales/returns', data),
};
