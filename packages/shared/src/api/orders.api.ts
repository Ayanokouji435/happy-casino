import type { Product, Table, Order, OrderCommand } from '../types/order';
import { apiRequest } from './client';

export const ordersApi = {
  getMenu: () => apiRequest<Product[]>('/orders/menu'),
  getTables: () => apiRequest<Table[]>('/orders/tables'),
  
  createOrder: (data: OrderCommand) =>
    apiRequest<Order>('/orders', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
    
  getMyOrders: () => apiRequest<Order[]>('/orders/my-orders'),
  getById: (id: string) => apiRequest<Order>(`/orders/${encodeURIComponent(id)}`),

  // Rutas para el Staff
  getActiveOrders: () => apiRequest<Order[]>('/orders/active'),
  
  updateStatus: (id: string, status: string) =>
    apiRequest<Order>(`/orders/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
};