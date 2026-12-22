import { apiGet, apiPost } from './api';

export interface Quotation { id: string; quotationRef: string; status: string; total: string; validUntil?: string; customer: { id: string; name: string }; createdAt: string; _count?: { items: number } }
export interface SalesOrder { id: string; orderRef: string; status: string; total: string; paymentTermDays: number; customer: { id: string; name: string }; createdAt: string; _count?: { items: number; invoices: number } }
export interface WholesaleInvoice { id: string; invoiceNumber: string; status: string; total: string; paidAmount: string; dueDate?: string; issuedAt: string; order: { orderRef: string; customer: { name: string } } }

export const wholesaleService = {
  getQuotations: (params?: { customerId?: string; status?: string; page?: number; limit?: number }) =>
    apiGet<Quotation[]>('/wholesale/quotations', params as Record<string,unknown>),
  createQuotation: (data: { customerId: string; branchId: string; items: { variantId: string; quantity: string; unitPrice?: string; discountPct?: string }[]; validUntil?: string; notes?: string }) =>
    apiPost<Quotation>('/wholesale/quotations', data),
  sendQuotation: (id: string) => apiPost<{ status: string }>(`/wholesale/quotations/${id}/send`),
  convertToOrder: (id: string, data?: { paymentTermDays?: number; notes?: string }) =>
    apiPost<SalesOrder>(`/wholesale/quotations/${id}/convert`, data),
  getOrders: (params?: { customerId?: string; status?: string; page?: number; limit?: number }) =>
    apiGet<SalesOrder[]>('/wholesale/orders', params as Record<string,unknown>),
  getInvoices: (params?: { customerId?: string; status?: string; page?: number; limit?: number }) =>
    apiGet<WholesaleInvoice[]>('/wholesale/invoices', params as Record<string,unknown>),
  recordPayment: (invoiceId: string, data: { method: string; amount: string; reference?: string }) =>
    apiPost<{ status: string; paidAmount: string }>(`/wholesale/invoices/${invoiceId}/payments`, data),
  getReceivables: (params?: { page?: number; limit?: number }) =>
    apiGet<WholesaleInvoice[]>('/wholesale/receivables', params as Record<string,unknown>),
};
