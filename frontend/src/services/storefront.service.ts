import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { CustomerProfile, useCustomerAuthStore } from '../store/customerAuth.store';
import { ApiError } from './api';

export const storeApi = axios.create({
  baseURL: '/api/v1/store',
  withCredentials: true,
  timeout: 30_000,
  headers: { 'Content-Type': 'application/json' },
});

let inFlightCustomerRefresh: Promise<string> | null = null;

export function refreshCustomerToken(): Promise<string> {
  if (inFlightCustomerRefresh) return inFlightCustomerRefresh;

  inFlightCustomerRefresh = (async () => {
    const startVersion = useCustomerAuthStore.getState().sessionVersion;
    try {
      const { data } = await axios.post<{
        data: { accessToken: string; customer: CustomerProfile };
      }>('/api/v1/store/auth/refresh', {}, { withCredentials: true });
      const current = useCustomerAuthStore.getState();
      if (current.sessionVersion !== startVersion) {
        throw new Error('Customer session changed during refresh');
      }
      current.setAuth(data.data.customer, data.data.accessToken);
      return data.data.accessToken;
    } catch (err) {
      if (useCustomerAuthStore.getState().sessionVersion === startVersion) {
        useCustomerAuthStore.getState().clearAuth();
      }
      throw err;
    } finally {
      inFlightCustomerRefresh = null;
    }
  })();

  return inFlightCustomerRefresh;
}

storeApi.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = useCustomerAuthStore.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

storeApi.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const orig = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    const url = orig?.url ?? '';
    const isAuth = url.includes('/auth/login') || url.includes('/auth/register') || url.includes('/auth/refresh');
    if (error.response?.status === 401 && orig && !orig._retry && !isAuth && useCustomerAuthStore.getState().isAuthenticated) {
      orig._retry = true;
      try {
        const tok = await refreshCustomerToken();
        orig.headers.Authorization = `Bearer ${tok}`;
        return storeApi(orig);
      } catch {
        // cleared inside refreshCustomerToken
      }
    }
    const body = error.response?.data as { message?: string; error?: { code?: string } } | undefined;
    throw new ApiError(
      error.response?.status ?? 0,
      body?.error?.code ?? 'NETWORK_ERROR',
      body?.message ?? error.message ?? 'Request failed',
    );
  },
);

export interface StoreMeta {
  store: {
    enabled: boolean;
    currency: string;
    defaultDeliveryFee: string;
    reservationMinutes: number;
    bankTransferExpiryHours: number;
    bankTransferInstructions?: string;
    hasFulfillmentWarehouse: boolean;
  };
  categories: { id: string; name: string }[];
  brands: { id: string; name: string }[];
}

export interface CustomerAddress {
  id: string;
  label?: string | null;
  recipientName: string;
  phone: string;
  region: string;
  city: string;
  subCity?: string | null;
  streetAddress: string;
  notes?: string | null;
  isDefault: boolean;
}

export interface CustomerAccountProfile {
  id: string;
  customerId: string;
  email: string;
  fullName: string;
  phone?: string | null;
  isEmailVerified: boolean;
  addresses: CustomerAddress[];
}

export interface StoreProductSummary {
  id: string;
  slug: string;
  name: string;
  model?: string | null;
  shortDescription?: string | null;
  imageUrl?: string | null;
  warrantyDays?: number | null;
  category: { id: string; name: string };
  brand: { id: string; name: string };
  minPrice: string;
  maxPrice: string;
  variantCount: number;
  availableStock: number;
  isInStock: boolean;
}

export interface StoreVariant {
  id: string;
  sku: string;
  attributes: Record<string, unknown>;
  price: string;
  imageUrl?: string | null;
  unitOfMeasure: string;
  availableStock: number;
  isInStock: boolean;
}

export interface StoreProductDetail {
  id: string;
  slug: string;
  name: string;
  model?: string | null;
  shortDescription?: string | null;
  description?: string | null;
  specifications?: Record<string, unknown> | null;
  imageUrl?: string | null;
  warrantyDays?: number | null;
  category: { id: string; name: string };
  brand: { id: string; name: string };
  variants: StoreVariant[];
}

export interface StoreCartItem {
  variantId: string;
  productId: string;
  slug: string;
  productName: string;
  sku: string;
  attributes: Record<string, unknown>;
  imageUrl?: string | null;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  availableStock: number;
  stockIssue?: string | null;
}

export interface StoreCart {
  items: StoreCartItem[];
  itemCount: number;
  subtotal: string;
  hasStockIssues: boolean;
}

export interface OnlineOrderRecord {
  id: string;
  orderNumber: string;
  trackingCode?: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  deliveryMethod: string;
  subtotal?: string;
  shippingFee?: string;
  total: string;
  currency: string;
  createdAt: string;
  customer?: { id: string; name: string; phone?: string | null; email?: string | null };
  warehouse?: { id: string; name: string };
  items?: Array<{
    id: string;
    productNameSnapshot: string;
    skuSnapshot: string;
    quantity: string;
    unitPriceSnapshot: string;
    lineTotal: string;
    imageUrlSnapshot?: string | null;
  }>;
  payments?: Array<{
    id: string;
    provider: string;
    providerTxRef?: string;
    status: string;
    amount: string;
    currency: string;
    bankReceiptPath?: string | null;
    hasBankReceipt?: boolean;
  }>;
  statusHistory?: Array<{
    id?: string;
    toStatus: string;
    note?: string | null;
    createdAt: string;
  }>;
  shippingAddressSnapshot?: Record<string, unknown> | null;
  _count?: { items: number };
}

export const storefrontService = {
  getMeta: () => storeApi.get<{ data: StoreMeta }>('/catalog/meta').then((r) => r.data.data),
  listProducts: (params: Record<string, unknown>) =>
    storeApi
      .get<{ data: StoreProductSummary[]; meta: { total: number; page: number; totalPages: number } }>(
        '/catalog/products',
        { params },
      )
      .then((r) => r.data),
  getProduct: (slugOrId: string) =>
    storeApi.get<{ data: StoreProductDetail }>(`/catalog/products/${slugOrId}`).then((r) => r.data.data),

  // Cart
  getCart: () => storeApi.get<{ data: StoreCart }>('/cart').then((r) => r.data.data),
  upsertCartItem: (variantId: string, quantity: number) =>
    storeApi
      .post<{ data: StoreCart }>('/cart/items', { variantId, quantity: String(quantity) })
      .then((r) => r.data.data),
  removeCartItem: (variantId: string) =>
    storeApi.delete<{ data: StoreCart }>(`/cart/items/${variantId}`).then((r) => r.data.data),
  clearCart: () => storeApi.delete<{ data: StoreCart }>('/cart').then((r) => r.data.data),

  // Customer Auth
  register: (body: { fullName: string; email: string; phone?: string; password: string }) =>
    storeApi
      .post<{ data: { accessToken: string; customer: CustomerProfile } }>('/auth/register', body)
      .then((r) => r.data.data),
  login: (body: { email: string; password: string }) =>
    storeApi
      .post<{ data: { accessToken: string; customer: CustomerProfile } }>('/auth/login', body)
      .then((r) => r.data.data),
  logout: () => storeApi.post('/auth/logout'),
  getProfile: () =>
    storeApi.get<{ data: CustomerAccountProfile }>('/auth/me').then((r) => r.data.data),
  updateProfile: (body: { fullName?: string; phone?: string }) =>
    storeApi.patch<{ data: CustomerAccountProfile }>('/auth/me', body).then((r) => r.data.data),
  listAddresses: () =>
    storeApi.get<{ data: CustomerAddress[] }>('/auth/addresses').then((r) => r.data.data),
  createAddress: (body: Omit<CustomerAddress, 'id'>) =>
    storeApi.post<{ data: CustomerAddress }>('/auth/addresses', body).then((r) => r.data.data),
  updateAddress: (id: string, body: Partial<Omit<CustomerAddress, 'id'>>) =>
    storeApi
      .patch<{ data: CustomerAddress }>(`/auth/addresses/${id}`, body)
      .then((r) => r.data.data),
  deleteAddress: (id: string) =>
    storeApi.delete<{ data: { deleted: boolean } }>(`/auth/addresses/${id}`).then((r) => r.data.data),

  // Checkout & Orders
  checkout: (body: Record<string, unknown>, idempotencyKey: string, isCustomer: boolean) =>
    storeApi
      .post<{ data: OnlineOrderRecord }>(
        isCustomer ? '/orders/customer/checkout' : '/orders/checkout',
        body,
        { headers: { 'Idempotency-Key': idempotencyKey } },
      )
      .then((r) => r.data.data),
  trackOrder: (orderNumber: string, trackingCode: string) =>
    storeApi
      .get<{ data: OnlineOrderRecord }>('/orders/track', { params: { orderNumber, trackingCode } })
      .then((r) => r.data.data),
  myOrders: () => storeApi.get<{ data: OnlineOrderRecord[] }>('/orders/my').then((r) => r.data.data),
  cancelMyOrder: (orderNumber: string, reason?: string) =>
    storeApi.post<{ data: OnlineOrderRecord }>(`/orders/my/${orderNumber}/cancel`, { reason }).then((r) => r.data.data),
  uploadMyBankProof: (orderNumber: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return storeApi
      .post(`/orders/my/${encodeURIComponent(orderNumber)}/bank-proof`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
  uploadBankProof: (orderNumber: string, trackingCode: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return storeApi
      .post(`/orders/${orderNumber}/bank-proof?trackingCode=${encodeURIComponent(trackingCode)}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
  initiateChapa: (orderNumber: string, trackingCode: string) =>
    storeApi
      .post<{ data: { checkoutUrl: string; txRef: string } }>('/orders/payments/chapa/initiate', {
        orderNumber,
        trackingCode,
      })
      .then((r) => r.data.data),
};
