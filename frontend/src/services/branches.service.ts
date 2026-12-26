import { apiGet, apiPost, apiPatch } from './api';

export interface Warehouse { id: string; name: string; isDefault: boolean; isOnlineFulfillment?: boolean; isActive: boolean; branch: { id: string; name: string } }
export interface Branch { id: string; name: string; address?: string; phone?: string; isActive: boolean; warehouses: Warehouse[] }

export const branchesService = {
  getBranches: () => apiGet<Branch[]>('/branches'),
  getBranch: (id: string) => apiGet<Branch>(`/branches/${id}`),
  createBranch: (data: { name: string; address?: string; phone?: string }) => apiPost<Branch>('/branches', data),
  updateBranch: (id: string, data: Partial<{ name: string; address: string; phone: string }>) => apiPatch<Branch>(`/branches/${id}`, data),
  getWarehouses: (branchId?: string) => apiGet<Warehouse[]>('/branches/warehouses', branchId ? { branchId } : undefined),
  createWarehouse: (data: { branchId: string; name: string; isDefault?: boolean; isOnlineFulfillment?: boolean }) => apiPost<Warehouse>('/branches/warehouses', data),
  updateWarehouse: (id: string, data: Partial<{ name: string; isDefault: boolean; isOnlineFulfillment: boolean }>) => apiPatch<Warehouse>(`/branches/warehouses/${id}`, data),
  archiveWarehouse: (id: string) => apiPost<{ isActive: boolean }>(`/branches/warehouses/${id}/archive`),
};
