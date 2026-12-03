import type {
  AuthResponse,
  LoginInput,
  RegisterInput,
  User,
} from '../types/user';
import { apiRequest } from './client';

export const authApi = {
  login: (input: LoginInput) =>
    apiRequest<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  register: (input: RegisterInput) =>
    apiRequest<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  me: () => apiRequest<User>('/auth/me'),
};