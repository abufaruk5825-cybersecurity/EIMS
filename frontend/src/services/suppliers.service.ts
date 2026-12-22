import { apiGet, apiPost, apiPatch } from './api';

export interface Supplier { id: string; name: string; contactPerson?: string; phone?: string; email?: string; address?: string; taxNumber?: string; paymentTermDays: number; isActive: boolean; _count?: { purchaseOrders: number; supplierInvoices: number } }

export const suppliersService = {
  getAll: (params?: { page?: number; limit?: number; search?: string }) =>
    apiGet<Supplier[]>('/suppliers', params as Record<string,unknown>),
  getOne: (id: string) => apiGet<Supplier>(`/suppliers/${id}`),
  create: (data: { name: string; contactPerson?: string; phone?: string; email?: string; address?: string; taxNumber?: string; paymentTermDays?: number }) =>
    apiPost<Supplier>('/suppliers', data),
  update: (id: string, data: Partial<{ name: string; contactPerson: string; phone: string; email: string; address: string; paymentTermDays: number }>) =>
    apiPatch<Supplier>(`/suppliers/${id}`, data),
  archive: (id: string) => apiPost<{ isActive: boolean }>(`/suppliers/${id}/archive`),
};
