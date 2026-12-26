import { api, apiGet, apiPatch, apiPost } from './api';
import { OnlineOrderRecord } from './storefront.service';

export interface OnlineOrdersQuery {
  status?: string;
  paymentStatus?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export const onlineOrdersService = {
  list: (params?: OnlineOrdersQuery) =>
    apiGet<OnlineOrderRecord[]>('/online-orders', params as Record<string, unknown>),

  detail: (id: string) => apiGet<OnlineOrderRecord>(`/online-orders/${id}`),

  verifyPayment: (id: string, data: { decision: 'APPROVE' | 'REJECT'; note?: string }) =>
    apiPost<OnlineOrderRecord>(`/online-orders/${id}/verify-payment`, data),

  updateStatus: (
    id: string,
    data: {
      status:
        | 'CONFIRMED'
        | 'PROCESSING'
        | 'READY_FOR_PICKUP'
        | 'OUT_FOR_DELIVERY'
        | 'DELIVERED'
        | 'CANCELLED';
      note?: string;
    },
  ) => apiPatch<OnlineOrderRecord>(`/online-orders/${id}/status`, data),

  createRefund: (
    id: string,
    data: {
      amount: string;
      reason: string;
      providerRefundRef?: string;
      restockCondition?: 'NONE' | 'RESALEABLE' | 'DAMAGED';
    },
  ) => apiPost<OnlineOrderRecord>(`/online-orders/${id}/refund`, data),

  fetchReceiptBlob: async (orderId: string, paymentId: string): Promise<Blob> => {
    const res = await api.get(`/online-orders/${orderId}/payments/${paymentId}/receipt`, {
      responseType: 'blob',
    });
    return res.data as Blob;
  },
};
