export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  imageUrl?: string;
}

export interface Table {
  id: string;
  number: number;
  isOccupied: boolean;
}

export interface OrderCommand {
  tableId: string;
  items: { productId: string; quantity: number }[];
  requestId: string;
}

export interface OrderItem {
  id: string;
  productId: string;
  quantity: number;
  price: number;
  product: Product;
}

export type OrderStatus = 'PENDING' | 'PREPARING' | 'READY' | 'DELIVERED';

export interface Order {
  id: string;
  clientId: string;
  tableId: string;
  table: Table;
  status: OrderStatus;
  total: number;
  createdAt: string;
  updatedAt: string;
  waiterId?: string | null;
  client?: { id: string; username: string };
  items: OrderItem[];
}