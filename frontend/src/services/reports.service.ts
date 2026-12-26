import { apiGet } from './api';

export const reportsService = {
  getDashboard: (params?: { branchId?: string; from?: string; to?: string }) =>
    apiGet<Record<string,unknown>>('/reports/dashboard', params as Record<string,unknown>),
  getSalesReport: (params?: { from?: string; to?: string; branchId?: string; cashierId?: string; page?: number; limit?: number }) =>
    apiGet<Record<string,unknown>>('/reports/sales', params as Record<string,unknown>),
  getAuditLog: (params?: { from?: string; to?: string; actorId?: string; entityType?: string; action?: string; page?: number; limit?: number }) =>
    apiGet<Record<string,unknown>>('/reports/audit', params as Record<string,unknown>),
  getInventoryReport: (params?: { warehouseId?: string; categoryId?: string; lowStockOnly?: boolean }) =>
    apiGet<Record<string,unknown>>('/reports/inventory', params as Record<string,unknown>),
  getStockMovements: (params?: { from?: string; to?: string; warehouseId?: string; movementType?: string; page?: number; limit?: number }) =>
    apiGet<Record<string,unknown>>('/reports/stock-movements', params as Record<string,unknown>),
  getWholesaleReport: (params?: { from?: string; to?: string; customerId?: string; status?: string; page?: number; limit?: number }) =>
    apiGet<Record<string,unknown>>('/reports/wholesale', params as Record<string,unknown>),
  getRepairReport: (params?: { from?: string; to?: string; technicianId?: string; status?: string; page?: number; limit?: number }) =>
    apiGet<Record<string,unknown>>('/reports/repair', params as Record<string,unknown>),
  getProfitability: (params?: { from?: string; to?: string; branchId?: string }) =>
    apiGet<Record<string,unknown>>('/reports/profitability', params as Record<string,unknown>),
  getBalances: (params?: { from?: string; to?: string }) =>
    apiGet<Record<string,unknown>>('/reports/balances', params as Record<string,unknown>),
  getPurchaseReport: (params?: { from?: string; to?: string; supplierId?: string; branchId?: string; status?: string; page?: number; limit?: number }) =>
    apiGet<Record<string,unknown>>('/reports/purchases', params as Record<string,unknown>),
  getCustomerReport: (params?: { type?: string; page?: number; limit?: number }) =>
    apiGet<Record<string,unknown>>('/reports/customers', params as Record<string,unknown>),
  getSupplierReport: (params?: { page?: number; limit?: number }) =>
    apiGet<Record<string,unknown>>('/reports/suppliers', params as Record<string,unknown>),
};
