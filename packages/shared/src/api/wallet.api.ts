import type { Transaction, Wallet } from '../types/wallet';
import { apiRequest } from './client';

export const walletApi = {
  resolveCommand: (requestId: string) => apiRequest<{ state: 'cancelled' | 'completed'; response?: unknown }>('/wallet/commands/resolve', { method: 'POST', body: JSON.stringify({ requestId }) }),
  getBalance: () => apiRequest<Wallet>('/wallet'),

  getTransactions: () =>
    apiRequest<Transaction[]>('/wallet/transactions'),

  deposit: (amount: number, requestId: string = crypto.randomUUID()) =>
    apiRequest<Wallet>('/wallet/deposit', {
      method: 'POST',
      body: JSON.stringify({ amount, requestId }),
    }),

  withdraw: (amount: number, requestId: string = crypto.randomUUID()) =>
    apiRequest<Wallet>('/wallet/withdraw', {
      method: 'POST',
      body: JSON.stringify({ amount, requestId }),
    }),
};