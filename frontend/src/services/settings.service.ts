import { apiGet, apiPost, apiPatch } from './api';

export interface Setting { key: string; value: string; dataType: string }
export interface TaxRate { id: string; name: string; rate: string; isInclusive: boolean; isDefault: boolean; isActive: boolean }

export const settingsService = {
  getAll: () => apiGet<Setting[]>('/settings'),
  upsert: (data: { key: string; value: string; dataType?: string }) => apiPost<Setting>('/settings', data),
  bulkUpsert: (settings: { key: string; value: string; dataType?: string }[]) =>
    apiPost<{ updated: number }>('/settings/bulk', { settings }),
  getTaxRates: () => apiGet<TaxRate[]>('/settings/tax-rates'),
  createTaxRate: (data: { name: string; rate: number; isInclusive?: boolean; isDefault?: boolean }) =>
    apiPost<TaxRate>('/settings/tax-rates', data),
  updateTaxRate: (id: string, data: Partial<{ name: string; rate: number; isInclusive: boolean; isDefault: boolean; isActive: boolean }>) =>
    apiPatch<TaxRate>(`/settings/tax-rates/${id}`, data),
};
