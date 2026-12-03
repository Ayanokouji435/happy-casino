import { apiRequest, type UserRole } from '@happy-casino/shared';

export interface AdminUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  wallet: { balance: number } | null;
}

export const adminApi = {
  getUsers: () => apiRequest<AdminUser[]>('/admin/users'),
  toggleUserStatus: (id: string, isActive: boolean) => 
    apiRequest(`/admin/users/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }),
  createUser: (data: any) => 
    apiRequest('/admin/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};
