import { apiGet, apiPost } from './api';

export interface SaleItem {
  id: string;
  variantId: string;
  productNameSnapshot: string;
  skuSnapshot: string;
  quantity: string;
  unitPriceSnapshot: string;
  discountPct: string;
  taxPct: string;
  lineTotal: string;
}
export interface SalePayment {
  id: string;
  method: string;
  amount: string;
  currency?: 'ETB' | 'USD' | null;
  reference?: string | null;
  paidAt: string;
}
export interface SaleReturnItem {
  id: string;
  variantId: string;
  quantity: string;
  condition: 'RESALEABLE' | 'DAMAGED' | 'QUARANTINE' | string;
  destinationState: string;
}
export interface SaleReturn {
  id: string;
  saleId: string;
  reason: string;
  refundMethod?: string | null;
  refundAmount: string;
  currency?: 'ETB' | 'USD' | null;
  status: string;
  createdAt: string;
  sale?: { receiptNumber: string };
  items: SaleReturnItem[];
}
export interface Sale {
  id: string;
  receiptNumber: string;
  currency?: 'ETB' | 'USD' | null;
  status: string;
  subtotal: string;
  discountTotal: string;
  taxTotal?: string;
  total: string;
  completedAt: string;
  customer?: { id: string; name: string; phone?: string };
  cashier: { firstName: string; lastName: string };
  branch?: { id: string; name: string };
  items?: SaleItem[];
  payments?: SalePayment[];
  returns?: SaleReturn[];
  _count?: { items: number };
}

export const salesService = {
  getSales: (params?: { branchId?: string; customerId?: string; from?: string; to?: string; page?: number; limit?: number }) =>
    apiGet<Sale[]>('/sales', params as Record<string, unknown>),
  getSale: (id: string) => apiGet<Sale>(`/sales/${id}`),
  createSale: (data: {
    branchId: string;
    warehouseId: string;
    currency?: 'ETB' | 'USD';
    customerId?: string;
    items: { variantId: string; quantity: string; unitPrice?: string; discountPct?: string }[];
    payments: { method: string; amount: string; currency?: 'ETB' | 'USD'; reference?: string }[];
    notes?: string;
  }) => apiPost<Sale>('/sales', data),
  voidSale: (id: string, reason: string) => apiPost<{ id: string; status: string }>(`/sales/${id}/void`, { reason }),
  getReturns: (params?: { saleId?: string; branchId?: string; page?: number; limit?: number }) =>
    apiGet<SaleReturn[]>('/sales/returns', params as Record<string, unknown>),
  createReturn: (data: {
    saleId: string;
    items: { variantId: string; quantity: string; condition: string }[];
    reason: string;
    refundMethod?: string;
  }) => apiPost<SaleReturn>('/sales/returns', data),
};
