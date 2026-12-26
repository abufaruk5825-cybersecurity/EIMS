import { api } from './api';
import { AuthUser } from '../store/auth.store';

export interface LoginResponse {
  accessToken: string;
  user: AuthUser;
}

export const authService = {
  login: async (email: string, password: string): Promise<LoginResponse> => {
    const response = await api.post<{ success: boolean; data: LoginResponse }>(
      '/auth/login',
      { email, password },
    );
    return response.data.data;
  },

  logout: async (): Promise<void> => {
    await api.post('/auth/logout', {});
  },

  getProfile: async (): Promise<AuthUser> => {
    const response = await api.get<{ success: boolean; data: AuthUser }>('/auth/me');
    return response.data.data;
  },

  changePassword: async (currentPassword: string, newPassword: string) => {
    const response = await api.post<{ success: boolean; data: { message: string } }>(
      '/auth/change-password',
      { currentPassword, newPassword },
    );
    return response.data.data;
  },
};
