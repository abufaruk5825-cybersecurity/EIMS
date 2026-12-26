import { apiGet, apiPost } from './api';

export interface PurchaseOrderItem {
  id: string;
  variantId: string;
  orderedQty: string;
  receivedQty: string;
  agreedCost: string;
  variant?: {
    id: string;
    sku: string;
    costPrice: string;
    costCurrency?: 'ETB' | 'USD' | null;
    priceCurrency?: 'ETB' | 'USD' | null;
    product: { id: string; name: string };
  };
}

export interface PurchaseReceipt {
  id: string;
  warehouseId: string;
  receiptDate: string;
  notes?: string;
  warehouse?: { id: string; name: string };
  items: {
    id: string;
    variantId: string;
    acceptedQty: string;
    damagedQty: string;
    unitCost: string;
  }[];
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  status: string;
  expectedDate?: string;
  notes?: string;
  createdAt: string;
  totalAmount?: string;
  currency?: 'ETB' | 'USD' | null;
  supplier: { id: string; name: string; phone?: string; email?: string };
  branch: { id: string; name: string };
  items?: PurchaseOrderItem[];
  receipts?: PurchaseReceipt[];
  _count?: { items: number; receipts: number };
}

export interface SupplierPayment {
  id: string;
  invoiceId: string;
  amount: string;
  currency?: 'ETB' | 'USD' | null;
  method: string;
  reference?: string | null;
  paidAt: string;
}

export interface SupplierInvoice {
  id: string;
  supplierId: string;
  poId?: string | null;
  invoiceRef: string;
  amount: string;
  paidAmount: string;
  outstanding: string;
  currency?: 'ETB' | 'USD' | null;
  dueDate?: string | null;
  status: string;
  createdAt: string;
  supplier: { id: string; name: string };
  po?: { id: string; poNumber: string; currency?: 'ETB' | 'USD' | null } | null;
  payments?: SupplierPayment[];
}

export interface SupplierReturn {
  id: string;
  supplierId: string;
  poId?: string | null;
  warehouseId?: string | null;
  currency?: 'ETB' | 'USD' | null;
  totalAmount?: string | null;
  status: string;
  reason: string;
  createdAt: string;
  supplier: { id: string; name: string };
  items: {
    id: string;
    variantId: string;
    quantity: string;
    unitCostSnapshot: string;
    costCurrency?: 'ETB' | 'USD' | null;
    fromState: string;
  }[];
}

export const purchasingService = {
  getOrders: (params?: { supplierId?: string; branchId?: string; status?: string; page?: number; limit?: number }) =>
    apiGet<PurchaseOrder[]>('/purchasing', params as Record<string, unknown>),
  getOrder: (id: string) => apiGet<PurchaseOrder>(`/purchasing/${id}`),
  createOrder: (data: {
    supplierId: string;
    branchId: string;
    currency?: 'ETB' | 'USD';
    expectedDate?: string;
    notes?: string;
    items: { variantId: string; orderedQty: string; agreedCost: string }[];
  }) => apiPost<PurchaseOrder>('/purchasing', data),
  submitOrder: (id: string) => apiPost<{ id: string; status: string }>(`/purchasing/${id}/submit`),
  approveOrder: (id: string) => apiPost<{ id: string; status: string }>(`/purchasing/${id}/approve`),
  receiveOrder: (
    id: string,
    data: {
      warehouseId: string;
      notes?: string;
      items: { variantId: string; acceptedQty: string; damagedQty?: string; unitCost?: string }[];
    },
  ) => apiPost<{ id: string; poStatus: string }>(`/purchasing/${id}/receive`, data),
  cancelOrder: (id: string) => apiPost<{ id: string; status: string }>(`/purchasing/${id}/cancel`),
  listInvoices: (params?: { supplierId?: string; status?: string; page?: number; limit?: number }) =>
    apiGet<SupplierInvoice[]>('/purchasing/invoices', params as Record<string, unknown>),
  createInvoice: (data: { supplierId: string; poId?: string; invoiceRef: string; amount: string; currency?: 'ETB' | 'USD'; dueDate?: string }) =>
    apiPost<SupplierInvoice>('/purchasing/invoices', data),
  recordInvoicePayment: (id: string, data: { amount: string; currency?: 'ETB' | 'USD'; method: string; reference?: string }) =>
    apiPost<{ id: string; paidAmount: string; status: string }>(`/purchasing/invoices/${id}/payments`, data),
  listReturns: (params?: { supplierId?: string; status?: string; page?: number; limit?: number }) =>
    apiGet<SupplierReturn[]>('/purchasing/returns', params as Record<string, unknown>),
  createReturn: (data: { supplierId: string; poId?: string; warehouseId: string; currency?: 'ETB' | 'USD'; reason: string; items: { variantId: string; quantity: string; unitCost: string; fromState?: 'ON_HAND' | 'DAMAGED' }[] }) =>
    apiPost<SupplierReturn>('/purchasing/returns', data),
  approveReturn: (id: string) => apiPost<SupplierReturn>(`/purchasing/returns/${id}/approve`),
  cancelReturn: (id: string) => apiPost<{ id: string; status: string }>(`/purchasing/returns/${id}/cancel`),
};
