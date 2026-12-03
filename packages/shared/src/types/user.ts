export type UserRole = 'ADMIN' | 'MANAGER' | 'ACCOUNTANT' | 'PIT_BOSS' | 'BARTENDER' | 'WAITER' | 'DEALER' | 'CLIENT';

export interface User {
  id: string;
  email: string;
  username: string;
  firstName?: string | null;
  lastName?: string | null;
  role: UserRole;
  balance: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  accessToken: string;
  user: User;
}

export type LoginInput = { password: string } & (
  { username: string; email?: never } | { email: string; username?: never }
);

export interface RegisterInput {
  email: string;
  username: string;
  firstName: string;
  lastName: string;
  password: string;
  confirmPassword: string;
}
