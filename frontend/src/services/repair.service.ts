import { apiGet, apiPost, apiPatch } from './api';

export interface RepairJobPart {
  id: string;
  variantId: string;
  movementType: string;
  quantity: string;
  unitCostSnapshot: string;
  unitCostCurrency?: 'ETB' | 'USD' | null;
  recordedAt: string;
  variant?: { sku: string; product: { name: string } };
}
export interface RepairInvoice {
  id: string;
  invoiceNumber: string;
  currency?: 'ETB' | 'USD' | null;
  status: string;
  partsTotal: string;
  labourCharge: string;
  total: string;
  paidAmount: string;
  payments?: { amount: string; method: string; paidAt: string }[];
}
export interface RepairJob {
  id: string;
  jobNumber: string;
  currency?: 'ETB' | 'USD' | null;
  status: string;
  deviceBrand: string;
  deviceModel: string;
  deviceSerial?: string;
  deviceImei?: string;
  reportedFault?: string;
  diagnosisNotes?: string;
  technicianNotes?: string;
  labourCharge: string;
  estimatedTotal: string;
  intakeAt: string;
  completedAt?: string;
  collectedAt?: string;
  customer: { id: string; name: string; phone?: string; email?: string };
  branch?: { id: string; name: string };
  technician?: { id: string; firstName: string; lastName: string };
  parts?: RepairJobPart[];
  invoices?: RepairInvoice[];
  _count?: { parts: number; invoices: number };
}

export const repairService = {
  getJobs: (params?: { branchId?: string; technicianId?: string; status?: string; customerId?: string; page?: number; limit?: number }) =>
    apiGet<RepairJob[]>('/repair', params as Record<string, unknown>),
  getJob: (id: string) => apiGet<RepairJob>(`/repair/${id}`),
  createJob: (data: {
    customerId: string;
    branchId: string;
    currency?: 'ETB' | 'USD';
    deviceBrand: string;
    deviceModel: string;
    deviceSerial?: string;
    deviceImei?: string;
    deviceColor?: string;
    reportedFault: string;
    conditionNotes?: Record<string, unknown>;
  }) => apiPost<RepairJob>('/repair', data),
  updateJob: (id: string, data: Partial<RepairJob>) => apiPatch<RepairJob>(`/repair/${id}`, data),
  assignTechnician: (id: string, technicianId: string) =>
    apiPost<{ id: string; technicianId: string }>(`/repair/${id}/assign-technician`, { technicianId }),
  recordDiagnosis: (id: string, data: { diagnosisNotes: string; labourCharge: string }) =>
    apiPost<RepairJob>(`/repair/${id}/diagnosis`, data),
  customerApproval: (id: string, decision: 'APPROVED' | 'DECLINED', notes?: string) =>
    apiPost<{ id: string; status: string }>(`/repair/${id}/customer-approval`, { decision, notes }),
  reserveParts: (id: string, data: { warehouseId: string; parts: { variantId: string; quantity: string; notes?: string }[] }) =>
    apiPost<{ id: string; reservedParts: { variantId: string; quantity: string }[] }>(`/repair/${id}/parts/reserve`, data),
  consumeParts: (id: string, data: { warehouseId: string; parts: { variantId: string; quantity: string; notes?: string }[] }) =>
    apiPost<{ id: string; consumedParts: { variantId: string; quantity: string }[] }>(`/repair/${id}/parts/consume`, data),
  updateStatus: (id: string, status: string, notes?: string) =>
    apiPost<{ id: string; status: string }>(`/repair/${id}/status`, { status, notes }),
  getInvoices: (jobId: string) => apiGet<RepairInvoice[]>(`/repair/${jobId}/invoices`),
  createInvoice: (jobId: string, data?: { taxTotal?: string }) =>
    apiPost<RepairInvoice>(`/repair/${jobId}/invoices`, data ?? {}),
  recordPayment: (
    jobId: string,
    invoiceId: string,
    data: { method: string; amount: string; currency?: 'ETB' | 'USD'; reference?: string },
  ) =>
    apiPost<{ invoiceId: string; status: string; paidAmount: string }>(`/repair/${jobId}/invoices/${invoiceId}/payments`, data),
  closeJob: (jobId: string, data?: { warrantyExpiresAt?: string; technicianNotes?: string }) =>
    apiPost<{ id: string; status: string }>(`/repair/${jobId}/close`, data ?? {}),
  checkWarranty: (jobId: string) =>
    apiGet<{
      id: string;
      jobNumber: string;
      deviceBrand: string;
      deviceModel: string;
      deviceSerial?: string | null;
      status: string;
      warrantyExpiresAt?: string | null;
      collectedAt?: string | null;
      isUnderWarranty: boolean;
      warrantyStatus: 'ACTIVE' | 'EXPIRED' | 'NO_WARRANTY' | string;
    }>(`/repair/${jobId}/warranty`),
};
