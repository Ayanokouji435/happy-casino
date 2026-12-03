import type { Order, OrderCommand, Product, Table } from '@happy-casino/shared';

const entity = (v: any) => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
const money = (v: any) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 10_000_000_000 && Math.abs(v * 100 - Math.round(v * 100)) <= Number.EPSILON * Math.max(1, v * 100) * 2;
const states = ['PENDING', 'PREPARING', 'READY', 'DELIVERED'];
const itemsIdentity = (order: Order) => JSON.stringify(order.items.map(i => [i.productId, i.quantity, i.price]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
export function validProduct(value: any): value is Product {
  return !!value && entity(value.id) && typeof value.name === 'string' && typeof value.category === 'string' && money(value.price) && Number.isSafeInteger(value.stock) && value.stock >= 0;
}
export function validTable(value: any): value is Table {
  return !!value && entity(value.id) && Number.isSafeInteger(value.number) && value.number >= 1 && typeof value.isOccupied === 'boolean';
}
export function validOrder(value: any): value is Order {
  if (!value || typeof value !== 'object' || !entity(value.id) || !entity(value.clientId) || !entity(value.tableId) || value.table?.id !== value.tableId || !Number.isSafeInteger(value.table?.number) || !states.includes(value.status) || !money(value.total)) return false;
  const created = typeof value.createdAt === 'string' ? Date.parse(value.createdAt) : NaN;
  const updated = typeof value.updatedAt === 'string' ? Date.parse(value.updatedAt) : NaN;
  if (!Number.isFinite(created) || !Number.isFinite(updated) || updated < created || !Array.isArray(value.items) || !value.items.length) return false;
  if (!value.items.every((item: any) => entity(item.id) && entity(item.productId) && item.product?.id === item.productId && typeof item.product?.name === 'string' && Number.isSafeInteger(item.quantity) && item.quantity > 0 && money(item.price))) return false;
  const total = value.items.reduce((sum: number, item: any) => sum + Math.round(item.price * 100) * item.quantity, 0);
  return Number.isSafeInteger(total) && total === Math.round(value.total * 100);
}
export function acknowledgesOrder(command: OrderCommand, response: any, userId?: string): response is Order {
  if (!validOrder(response) || response.clientId !== userId || response.tableId !== command.tableId) return false;
  const params = (items: { productId: string; quantity: number }[]) => JSON.stringify(items.map(i => [i.productId, i.quantity]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  return params(command.items) === params(response.items);
}
export function followsOrder(current: any, original: Order): current is Order {
  return validOrder(current) && current.id === original.id && current.clientId === original.clientId && current.tableId === original.tableId && current.createdAt === original.createdAt && current.total === original.total && itemsIdentity(current) === itemsIdentity(original) && Date.parse(current.updatedAt) >= Date.parse(original.updatedAt) && states.indexOf(current.status) >= states.indexOf(original.status);
}
