import { apiGet, apiPost, apiPatch } from './api';

export interface Customer { id: string; name: string; type: string; phone?: string; email?: string; address?: string; priceTier: string; creditLimit: string; paymentTermDays: number; isActive: boolean; isWalkIn: boolean; _count?: { sales: number; salesOrders: number; repairJobs: number } }

export const customersService = {
  getAll: (params?: { page?: number; limit?: number; search?: string; type?: string }) =>
    apiGet<Customer[]>('/customers', params as Record<string,unknown>),
  getOne: (id: string) => apiGet<Customer>(`/customers/${id}`),
  create: (data: { name: string; type?: string; phone?: string; email?: string; address?: string; priceTier?: string; creditLimit?: string; paymentTermDays?: number }) =>
    apiPost<Customer>('/customers', data),
  update: (id: string, data: Partial<{ name: string; type: string; phone: string; email: string; address: string; priceTier: string }>) =>
    apiPatch<Customer>(`/customers/${id}`, data),
  archive: (id: string) => apiPost<{ isActive: boolean }>(`/customers/${id}/archive`),
  updateCredit: (id: string, data: { creditLimit: string; paymentTermDays?: number }) =>
    apiPatch<{ creditLimit: string; paymentTermDays: number }>(`/customers/${id}/credit`, data),
};
