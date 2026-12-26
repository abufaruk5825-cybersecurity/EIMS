import { apiGet, apiPatch, apiPost } from './api';

export interface OnlineCustomerAccount {
  id: string;
  customerId: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  isEmailVerified: boolean;
  failedLoginCount: number;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  customer: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    type?: string;
    priceTier?: string;
  };
  _count?: {
    orders: number;
    addresses: number;
    refreshTokens?: number;
  };
}

export interface OnlineCustomerAccountDetail extends OnlineCustomerAccount {
  addresses: Array<{
    id: string;
    label: string | null;
    recipientName: string;
    phone: string;
    region: string;
    city: string;
    subCity: string | null;
    streetAddress: string;
    notes: string | null;
    isDefault: boolean;
  }>;
  orders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    paymentStatus: string;
    paymentMethod: string;
    total: string;
    currency: string;
    createdAt: string;
  }>;
}

export interface TempPasswordResult {
  accountId: string;
  email: string;
  temporaryPassword: string;
  notice: string;
}

export const onlineCustomersService = {
  list: (params?: {
    search?: string;
    isActive?: boolean;
    lockedOnly?: boolean;
    page?: number;
    limit?: number;
  }) =>
    apiGet<OnlineCustomerAccount[]>('/online-customers', params as Record<string, unknown>),

  detail: (id: string) =>
    apiGet<OnlineCustomerAccountDetail>(`/online-customers/${id}`),

  setStatus: (id: string, data: { isActive: boolean; reason?: string }) =>
    apiPatch<OnlineCustomerAccountDetail>(`/online-customers/${id}/status`, data),

  unlock: (id: string) =>
    apiPost<OnlineCustomerAccountDetail>(`/online-customers/${id}/unlock`),

  revokeSessions: (id: string) =>
    apiPost<{ accountId: string; revokedSessions: number }>(
      `/online-customers/${id}/revoke-sessions`,
    ),

  resetPassword: (id: string, note?: string) =>
    apiPost<TempPasswordResult>(`/online-customers/${id}/reset-password`, { note }),
};
