import { apiGet, apiPost } from './api';

export interface Quotation {
  id: string;
  quotationRef: string;
  currency?: 'ETB' | 'USD' | null;
  status: string;
  total: string;
  subtotal?: string;
  discountTotal?: string;
  validUntil?: string;
  notes?: string;
  customer: { id: string; name: string; creditLimit?: string };
  createdAt: string;
  _count?: { items: number };
}
export interface SalesOrder {
  id: string;
  orderRef: string;
  currency?: 'ETB' | 'USD' | null;
  status: string;
  total: string;
  paymentTermDays: number;
  customer: { id: string; name: string };
  createdAt: string;
  items?: {
    id: string;
    variantId: string;
    orderedQty: string;
    invoicedQty: string;
    unitPriceSnapshot: string;
    variant?: { sku: string; product: { name: string } };
  }[];
  invoices?: { id: string; invoiceNumber: string; status: string; total: string; paidAmount: string }[];
  _count?: { items: number; invoices: number };
}
export interface CreditNoteItem {
  id: string;
  variantId: string;
  productNameSnapshot: string;
  quantity: string;
  unitPriceSnapshot: string;
  lineTotal: string;
}
export interface CreditNote {
  id: string;
  creditNoteRef: string;
  reason: string;
  amount: string;
  issuedAt?: string;
  createdAt?: string;
  items?: CreditNoteItem[];
}
export interface WholesaleInvoiceItem {
  id: string;
  variantId: string;
  productNameSnapshot: string;
  skuSnapshot: string;
  quantity: string;
  unitPriceSnapshot: string;
  lineTotal: string;
}
export interface WholesaleInvoice {
  id: string;
  invoiceNumber: string;
  currency?: 'ETB' | 'USD' | null;
  status: string;
  total: string;
  paidAmount: string;
  outstanding?: string;
  isOverdue?: boolean;
  dueDate?: string;
  issuedAt: string;
  order: { orderRef: string; customer: { id?: string; name: string } };
  items?: WholesaleInvoiceItem[];
  payments?: { id: string; method: string; amount: string; reference?: string | null; paidAt: string }[];
  creditNotes?: CreditNote[];
}

export const wholesaleService = {
  getQuotations: (params?: { customerId?: string; status?: string; page?: number; limit?: number }) =>
    apiGet<Quotation[]>('/wholesale/quotations', params as Record<string, unknown>),
  getQuotation: (id: string) => apiGet<Quotation>(`/wholesale/quotations/${id}`),
  createQuotation: (data: {
    customerId: string;
    branchId: string;
    currency?: 'ETB' | 'USD';
    items: { variantId: string; quantity: string; unitPrice?: string; discountPct?: string }[];
    validUntil?: string;
    notes?: string;
  }) => apiPost<Quotation>('/wholesale/quotations', data),
  sendQuotation: (id: string) => apiPost<{ id: string; status: string }>(`/wholesale/quotations/${id}/send`),
  declineQuotation: (id: string) => apiPost<{ id: string; status: string }>(`/wholesale/quotations/${id}/decline`),
  convertToOrder: (id: string, data?: { paymentTermDays?: number; notes?: string }) =>
    apiPost<SalesOrder>(`/wholesale/quotations/${id}/convert`, data ?? {}),
  getOrders: (params?: { customerId?: string; status?: string; page?: number; limit?: number }) =>
    apiGet<SalesOrder[]>('/wholesale/orders', params as Record<string, unknown>),
  getOrder: (id: string) => apiGet<SalesOrder>(`/wholesale/orders/${id}`),
  cancelOrder: (id: string) => apiPost<{ id: string; status: string }>(`/wholesale/orders/${id}/cancel`),
  fulfillOrder: (id: string, data: { warehouseId: string; variantIds?: string[]; notes?: string }) =>
    apiPost<WholesaleInvoice>(`/wholesale/orders/${id}/fulfill`, data),
  getInvoices: (params?: { customerId?: string; status?: string; page?: number; limit?: number }) =>
    apiGet<WholesaleInvoice[]>('/wholesale/invoices', params as Record<string, unknown>),
  getInvoice: (id: string) => apiGet<WholesaleInvoice>(`/wholesale/invoices/${id}`),
  recordPayment: (
    invoiceId: string,
    data: { method: string; amount: string; currency?: 'ETB' | 'USD'; reference?: string },
  ) =>
    apiPost<{ invoiceId: string; status: string; paidAmount: string }>(`/wholesale/invoices/${invoiceId}/payments`, data),
  issueCreditNote: (
    invoiceId: string,
    data: { reason: string; items: { variantId: string; quantity: string; unitPrice?: string }[] },
  ) => apiPost<CreditNote>(`/wholesale/invoices/${invoiceId}/credit-notes`, data),
  getReceivables: (params?: { customerId?: string; page?: number; limit?: number }) =>
    apiGet<WholesaleInvoice[]>('/wholesale/receivables', params as Record<string, unknown>),
};
