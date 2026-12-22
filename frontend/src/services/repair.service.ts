import { apiGet, apiPost, apiPatch } from './api';

export interface RepairJob { id: string; jobNumber: string; status: string; deviceBrand: string; deviceModel: string; deviceSerial?: string; labourCharge: string; estimatedTotal: string; intakeAt: string; completedAt?: string; collectedAt?: string; customer: { id: string; name: string; phone?: string }; technician?: { id: string; firstName: string; lastName: string }; _count?: { parts: number; invoices: number } }
export interface RepairInvoice { id: string; invoiceNumber: string; status: string; partsTotal: string; labourCharge: string; total: string; paidAmount: string; payments?: { amount: string; method: string; paidAt: string }[] }

export const repairService = {
  getJobs: (params?: { branchId?: string; technicianId?: string; status?: string; customerId?: string; page?: number; limit?: number }) =>
    apiGet<RepairJob[]>('/repair', params as Record<string,unknown>),
  getJob: (id: string) => apiGet<RepairJob>(`/repair/${id}`),
  createJob: (data: { customerId: string; branchId: string; deviceBrand: string; deviceModel: string; deviceSerial?: string; deviceImei?: string; deviceColor?: string; reportedFault: string; conditionNotes?: Record<string,unknown> }) =>
    apiPost<RepairJob>('/repair', data),
  updateJob: (id: string, data: Partial<RepairJob>) => apiPatch<RepairJob>(`/repair/${id}`, data),
  assignTechnician: (id: string, technicianId: string) =>
    apiPost<{ technicianId: string }>(`/repair/${id}/assign-technician`, { technicianId }),
  recordDiagnosis: (id: string, data: { diagnosisNotes: string; labourCharge: string }) =>
    apiPost<RepairJob>(`/repair/${id}/diagnosis`, data),
  customerApproval: (id: string, decision: 'APPROVED' | 'DECLINED', notes?: string) =>
    apiPost<{ status: string }>(`/repair/${id}/customer-approval`, { decision, notes }),
  updateStatus: (id: string, status: string, notes?: string) =>
    apiPost<{ status: string }>(`/repair/${id}/status`, { status, notes }),
  getInvoices: (jobId: string) => apiGet<RepairInvoice[]>(`/repair/${jobId}/invoices`),
  createInvoice: (jobId: string) => apiPost<RepairInvoice>(`/repair/${jobId}/invoices`),
  recordPayment: (jobId: string, invoiceId: string, data: { method: string; amount: string; reference?: string }) =>
    apiPost<{ status: string; paidAmount: string }>(`/repair/${jobId}/invoices/${invoiceId}/payments`, data),
  closeJob: (jobId: string, data?: { warrantyExpiresAt?: string; technicianNotes?: string }) =>
    apiPost<{ status: string }>(`/repair/${jobId}/close`, data),
  checkWarranty: (jobId: string) => apiGet<{ isUnderWarranty: boolean; warrantyStatus: string }>(`/repair/${jobId}/warranty`),
};
