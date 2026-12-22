import { apiGet, apiPost, apiPatch } from './api';

export interface User { id: string; email: string; firstName: string; lastName: string; phone?: string; isActive: boolean; mustChangePassword: boolean; lastLoginAt?: string; createdAt: string; userRoles: { role: { id: string; name: string } }[] }
export interface Role { id: string; name: string; description?: string; isSystem: boolean; permissions: string[] }

export const usersService = {
  getUsers: (params?: { page?: number; limit?: number; search?: string }) =>
    apiGet<User[]>('/users', params as Record<string,unknown>),
  getUser: (id: string) => apiGet<User>(`/users/${id}`),
  createUser: (data: { email: string; password: string; firstName: string; lastName: string; phone?: string; roleNames?: string[] }) =>
    apiPost<User>('/users', data),
  updateUser: (id: string, data: Partial<{ firstName: string; lastName: string; phone: string }>) =>
    apiPatch<User>(`/users/${id}`, data),
  deactivate: (id: string) => apiPost<{ isActive: boolean }>(`/users/${id}/deactivate`),
  activate: (id: string) => apiPost<{ isActive: boolean }>(`/users/${id}/activate`),
  assignRoles: (id: string, roleNames: string[]) => apiPost<{ roles: string[] }>(`/users/${id}/roles`, { roleNames }),

  getRoles: () => apiGet<Role[]>('/roles'),
  getPermissions: () => apiGet<{ permissions: string[] }>('/roles/permissions'),
  createRole: (data: { name: string; description?: string; permissions?: string[] }) =>
    apiPost<Role>('/roles', data),
  updateRole: (id: string, data: { description?: string; permissions?: string[] }) =>
    apiPatch<Role>(`/roles/${id}`, data),
};
