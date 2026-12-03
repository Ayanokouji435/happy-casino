import { Injectable, BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { cents, credits, exactBody, commandId, walletCommand, ledgerMovement } from '../../common/credits';
import { lockPhysicalOperation } from '../../common/physical-lock';

type Actor = { id: string; role: string };
const STAFF = ['ADMIN', 'MANAGER', 'BARTENDER', 'WAITER'];
const PRODUCT = { id: true, name: true, category: true, price: true, stock: true, imageUrl: true } satisfies Prisma.ProductSelect;
const TABLE = { id: true, number: true, isOccupied: true } satisfies Prisma.TableSelect;
const ORDER = {
  id: true, clientId: true, tableId: true, waiterId: true, status: true, total: true, createdAt: true, updatedAt: true,
  client: { select: { id: true, username: true } }, waiter: { select: { id: true, username: true } }, table: { select: TABLE },
  items: { select: { id: true, productId: true, quantity: true, price: true, product: { select: PRODUCT } }, orderBy: { productId: 'asc' } },
} satisfies Prisma.OrderSelect;
function entity(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(value)) throw new BadRequestException('Identificador inválido');
}

@Injectable()
export class OrdersService {
  constructor(private prisma: PrismaService) {}
  getMenu() { return this.prisma.product.findMany({ select: PRODUCT, orderBy: { name: 'asc' } }); }
  getTables() { return this.prisma.table.findMany({ select: TABLE, orderBy: { number: 'asc' } }); }

  async createOrder(actor: Actor, body: any) {
    exactBody(body, ['tableId', 'items', 'requestId']); entity(body.tableId); commandId(body.requestId);
    if (actor.role !== 'CLIENT') throw new ForbiddenException('Solo clientes crean pedidos');
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) throw new BadRequestException('Selecciona entre 1 y 50 artículos distintos');
    const items: { productId: string; quantity: number }[] = body.items.map((item: any) => {
      exactBody(item, ['productId', 'quantity']); entity(item.productId);
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) throw new BadRequestException('Cantidad entera requerida (1–99)');
      return { productId: item.productId, quantity: item.quantity };
    }).sort((a: { productId: string }, b: { productId: string }) => a.productId.localeCompare(b.productId));
    if (new Set(items.map(item => item.productId)).size !== items.length) throw new BadRequestException('No se permiten artículos duplicados');
    const fingerprint = JSON.stringify(['order', body.tableId, items]);
    return walletCommand(this.prisma, actor.id, body.requestId, fingerprint, async (tx, wallet, balance) => {
      // Same order as every financial/physical command: Wallet -> mutex -> actor.
      await lockPhysicalOperation(tx, actor, { protectActor: true });
      if (!await tx.table.findUnique({ where: { id: body.tableId }, select: { id: true } })) throw new BadRequestException('Mesa no encontrada');
      let total = 0;
      const orderItems: { productId: string; quantity: number; price: number }[] = [];
      // Sorted row locks also protect against concurrent stock changes outside this API.
      for (const item of items) {
        await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${item.productId} FOR UPDATE`;
        const product = await tx.product.findUnique({ where: { id: item.productId } });
        if (!product) throw new BadRequestException('Producto no encontrado');
        if (!Number.isSafeInteger(product.stock) || product.stock < item.quantity) throw new ConflictException('Existencias insuficientes; actualiza el menú');
        const price = cents(product.price, false); total += price * item.quantity; credits(total);
        orderItems.push({ ...item, price: credits(price) });
      }
      if (balance < total) throw new BadRequestException('Créditos de demostración insuficientes');
      for (const item of items) await tx.product.update({ where: { id: item.productId }, data: { stock: { decrement: item.quantity } } });
      await ledgerMovement(tx, wallet, balance, -total, 'DRINK_PURCHASE', 'Pedido de bar con créditos de demostración; sin dinero real');
      return tx.order.create({ data: { clientId: actor.id, tableId: body.tableId, total: credits(total), items: { create: orderItems } }, select: ORDER });
    });
  }

  getActiveOrders(actor: Actor) {
    if (!STAFF.includes(actor.role)) throw new ForbiddenException();
    return this.prisma.order.findMany({ where: { status: { in: ['PENDING', 'PREPARING', 'READY'] } }, select: ORDER, orderBy: { createdAt: 'asc' } });
  }
  getMyOrders(clientId: string) {
    return this.prisma.order.findMany({ where: { clientId }, select: ORDER, orderBy: { createdAt: 'desc' }, take: 100 });
  }
  async getOrder(actor: Actor, orderId: string) {
    entity(orderId);
    if (actor.role !== 'CLIENT' && !STAFF.includes(actor.role)) throw new ForbiddenException();
    const order = await this.prisma.order.findFirst({ where: { id: orderId, ...(actor.role === 'CLIENT' ? { clientId: actor.id } : {}) }, select: ORDER });
    if (!order) throw new NotFoundException('Pedido no disponible');
    return order;
  }
  async updateStatus(actor: Actor, orderId: string, body: any) {
    entity(orderId); exactBody(body, ['status']);
    const status = body.status;
    if (!['PREPARING', 'READY', 'DELIVERED'].includes(status)) throw new BadRequestException('Estado de pedido inválido');
    const allowed = status === 'DELIVERED' ? ['ADMIN', 'MANAGER', 'WAITER'] : ['ADMIN', 'MANAGER', 'BARTENDER'];
    if (!allowed.includes(actor.role)) throw new ForbiddenException('Rol no autorizado para esta transición');
    return this.prisma.$transaction(async tx => {
      await lockPhysicalOperation(tx, actor, { protectActor: true });
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id: orderId }, select: ORDER });
      if (!order) throw new NotFoundException('Pedido no disponible');
      if (order.status === status) return order; // retry, never reassign its waiter
      const previous = { PREPARING: 'PENDING', READY: 'PREPARING', DELIVERED: 'READY' }[status];
      if (order.status !== previous) throw new ConflictException('El pedido cambió; consulta su estado actual');
      return tx.order.update({ where: { id: orderId }, data: { status, ...(status === 'DELIVERED' ? { waiterId: actor.id } : {}) }, select: ORDER });
    }, { maxWait: 10000, timeout: 15000 });
  }
}
