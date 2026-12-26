import { apiGet, apiPost, apiPatch } from './api';

export interface CustomerCreditLimit { id: string; currency: 'ETB' | 'USD'; creditLimit: string; paymentTermDays: number }
export interface Customer { id: string; name: string; type: string; phone?: string; email?: string; address?: string; priceTier: string; creditLimit: string; creditCurrency?: 'ETB' | 'USD' | null; creditLimits?: CustomerCreditLimit[]; paymentTermDays: number; isActive: boolean; isWalkIn: boolean; _count?: { sales: number; salesOrders: number; repairJobs: number } }

export const customersService = {
  getAll: (params?: { page?: number; limit?: number; search?: string; type?: string }) =>
    apiGet<Customer[]>('/customers', params as Record<string,unknown>),
  getOne: (id: string) => apiGet<Customer>(`/customers/${id}`),
  create: (data: { name: string; type?: string; phone?: string; email?: string; address?: string; priceTier?: string; creditLimit?: string; creditCurrency?: 'ETB' | 'USD'; paymentTermDays?: number }) =>
    apiPost<Customer>('/customers', data),
  update: (id: string, data: Partial<{ name: string; type: string; phone: string; email: string; address: string; priceTier: string }>) =>
    apiPatch<Customer>(`/customers/${id}`, data),
  archive: (id: string) => apiPost<{ isActive: boolean }>(`/customers/${id}/archive`),
  updateCredit: (id: string, data: { creditLimit: string; creditCurrency?: 'ETB' | 'USD'; paymentTermDays?: number }) =>
    apiPatch<{ creditLimit: string; creditCurrency?: 'ETB' | 'USD' | null; paymentTermDays: number }>(`/customers/${id}/credit`, data),
  upsertCreditLimit: (id: string, data: { currency: 'ETB' | 'USD'; creditLimit: string; paymentTermDays?: number }) =>
    apiPatch<CustomerCreditLimit>(`/customers/${id}/credit-limits`, data),
};
