import { Injectable, BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { isIP } from 'node:net';
import { PrismaService } from '../../database/prisma.service';
import { exactBody } from '../../common/credits';
import { lockPhysicalOperation } from '../../common/physical-lock';

type Actor = { id: string; role: string };
const STAFF = ['ADMIN', 'MANAGER'];
const MACHINE = { id: true, serialNumber: true, name: true, section: true, number: true, ipAddress: true, isActive: true, lastPing: true, createdAt: true } satisfies Prisma.MachineSelect;
function text(value: unknown, limit: number): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || /[\x00-\x1f]/.test(value)) throw new BadRequestException('Datos de máquina inválidos');
}
@Injectable()
export class MachinesService {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  async register(actor: Actor, body: any, address?: string) {
    if (!STAFF.includes(actor.role)) throw new ForbiddenException();
    exactBody(body, ['serialNumber', 'name', 'section', 'number']);
    text(body.serialNumber, 80); text(body.name, 100); text(body.section, 80);
    if (!/^[a-zA-Z0-9_-]+$/.test(body.serialNumber) || !Number.isSafeInteger(body.number) || body.number < 1 || body.number > 1000000) throw new BadRequestException('Serial o número de máquina inválido');
    const data = { serialNumber: body.serialNumber, name: body.name.trim(), section: body.section.trim(), number: body.number, ...(address && isIP(address) ? { ipAddress: address } : {}) };
    return this.prisma.$transaction(async tx => {
      await lockPhysicalOperation(tx, actor, { protectActor: true });
      const machine = await tx.machine.upsert({ where: { serialNumber: data.serialNumber }, create: data, update: { ...data, isActive: true, lastPing: new Date() }, select: MACHINE });
      // Only this serial's heartbeat. Operator JWT/password are never persisted.
      const machineToken = await this.jwt.signAsync({ kind: 'machine-ping', sub: machine.id, serial: machine.serialNumber, issuerId: actor.id, issuerRole: actor.role }, { algorithm: 'HS256', audience: 'happy-casino-machine', issuer: 'happy-casino', expiresIn: '1h' });
      return { machine, machineToken };
    }, { maxWait: 10000, timeout: 15000 });
  }

  async ping(serial: string, authorization?: string) {
    if (typeof authorization !== 'string' || authorization.length > 4096 || !/^Bearer [a-zA-Z0-9_.-]+$/i.test(authorization)) throw new UnauthorizedException('Credencial de máquina requerida');
    let claim: any;
    try { claim = await this.jwt.verifyAsync(authorization.slice(7), { algorithms: ['HS256'], audience: 'happy-casino-machine', issuer: 'happy-casino' }); } catch { throw new UnauthorizedException('Credencial de máquina inválida o expirada'); }
    if (claim.kind !== 'machine-ping' || typeof claim.sub !== 'string' || claim.serial !== serial || typeof claim.issuerId !== 'string' || !STAFF.includes(claim.issuerRole) || !Number.isSafeInteger(claim.exp)) throw new UnauthorizedException('Credencial de máquina inválida');
    return this.prisma.$transaction(async tx => {
      await lockPhysicalOperation(tx, { id: claim.issuerId, role: claim.issuerRole }, { protectActor: true });
      await tx.$queryRaw`SELECT id FROM "Machine" WHERE id = ${claim.sub} FOR UPDATE`;
      const machine = await tx.machine.findUnique({ where: { id: claim.sub }, select: MACHINE });
      if (!machine?.isActive || machine.serialNumber !== serial) throw new UnauthorizedException('Máquina no disponible');
      // Recheck expiry after lock waits, not just before them.
      if (claim.exp <= Math.floor(Date.now() / 1000)) throw new UnauthorizedException('Credencial de máquina expirada');
      return tx.machine.update({ where: { id: machine.id }, data: { lastPing: new Date() }, select: MACHINE });
    }, { maxWait: 10000, timeout: 15000 });
  }

  findAll(actor: Actor) {
    if (!STAFF.includes(actor.role)) throw new ForbiddenException();
    return this.prisma.machine.findMany({ select: MACHINE, orderBy: [{ section: 'asc' }, { number: 'asc' }] });
  }
}
