import { Injectable, BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { randomInt, randomUUID } from 'node:crypto';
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

  private pending = new Map<string, { actor: Actor; data: ReturnType<MachinesService['validate']>; expires: number }>();

  private validate(actor: Actor, body: any) {
    if (!STAFF.includes(actor.role)) throw new ForbiddenException();
    exactBody(body, ['serialNumber', 'name', 'section', 'number']);
    text(body.serialNumber, 80); text(body.name, 100); text(body.section, 80);
    if (!/^[a-zA-Z0-9_-]+$/.test(body.serialNumber) || !Number.isSafeInteger(body.number) || body.number < 1 || body.number > 1000000) throw new BadRequestException('Serial o número de máquina inválido');
    return { name: body.name.trim() as string, section: body.section.trim() as string,
      number: body.number as number, serialNumber: body.serialNumber as string };
  }

  pairing(actor: Actor, body: any) {
    exactBody(body, ['name', 'section', 'number']);
    const data = this.validate(actor, { ...body, serialNumber: randomUUID() });
    const now = Date.now();
    for (const [key, entry] of this.pending) {
      if (entry.expires <= now || (entry.data.section === data.section && entry.data.number === data.number))
        this.pending.delete(key);
    }
    if (this.pending.size >= 1000) throw new BadRequestException('Demasiados códigos pendientes');
    let code: string;
    do { code = String(randomInt(100000000000, 1000000000000)); } while (this.pending.has(code));
    this.pending.set(code, { actor: { id: actor.id, role: actor.role }, data, expires: now + 300000 });
    return { code };
  }

  claim(body: any, address?: string) {
    exactBody(body, ['code']);
    const entry = this.pending.get(body.code);
    this.pending.delete(body.code);
    if (!entry || entry.expires <= Date.now()) throw new BadRequestException('Código inválido o caducado');
    return this.register(entry.actor, entry.data, address, true);
  }

  status(actor: Actor, serialNumber: string, body: any) {
    exactBody(body, ['isActive']);
    if (typeof body.isActive !== 'boolean') throw new BadRequestException('Estado inválido');
    return this.prisma.$transaction(async tx => {
      await lockPhysicalOperation(tx, actor, { protectActor: true });
      if (body.isActive) {
        const current = await tx.machine.findUnique({ where: { serialNumber } });
        if (current && await tx.machine.findFirst({ where: {
          section: current.section, number: current.number, isActive: true, NOT: { serialNumber },
        } })) throw new BadRequestException('Ya existe una máquina activa en esa posición');
      }
      const result = await tx.machine.updateMany({ where: { serialNumber }, data: { isActive: body.isActive } });
      if (!result.count) throw new BadRequestException('Máquina desconocida');
      return result;
    });
  }

  async register(actor: Actor, body: any, address?: string, paired = false) {
    const data = { ...this.validate(actor, body), ...(address && isIP(address) ? { ipAddress: address } : {}) };
    return this.prisma.$transaction(async tx => {
      await lockPhysicalOperation(tx, actor, { protectActor: true });
      if (paired && await tx.machine.findFirst({ where: { section: data.section, number: data.number, isActive: true } }))
        throw new BadRequestException('Ya existe una máquina activa en esa posición');
      const machine = await tx.machine.upsert({ where: { serialNumber: data.serialNumber }, create: data, update: { ...data, isActive: true, lastPing: new Date() }, select: MACHINE });
      // Only this serial's heartbeat. Operator JWT/password are never persisted.
      const machineToken = await this.issueToken(machine, actor, paired);
      return { machine, machineToken };
    }, { maxWait: 10000, timeout: 15000 });
  }

  private issueToken(machine: { id: string; serialNumber: string }, actor: Actor, paired: boolean) {
    return this.jwt.signAsync({
      kind: 'machine-ping', paired, sub: machine.id, serial: machine.serialNumber,
      issuerId: actor.id, issuerRole: actor.role,
    }, { algorithm: 'HS256', audience: 'happy-casino-machine', issuer: 'happy-casino', expiresIn: paired ? '90d' : '1h' });
  }

  async ping(serial: string, authorization?: string, address?: string) {
    if (typeof authorization !== 'string' || authorization.length > 4096 || !/^Bearer [a-zA-Z0-9_.-]+$/i.test(authorization)) throw new UnauthorizedException('Credencial de máquina requerida');
    let claim: any;
    try { claim = await this.jwt.verifyAsync(authorization.slice(7), { algorithms: ['HS256'], audience: 'happy-casino-machine', issuer: 'happy-casino' }); } catch { throw new UnauthorizedException('Credencial de máquina inválida o expirada'); }
    if (claim.kind !== 'machine-ping' || typeof claim.sub !== 'string' || claim.serial !== serial || typeof claim.issuerId !== 'string' || !STAFF.includes(claim.issuerRole) || !Number.isSafeInteger(claim.exp)) throw new UnauthorizedException('Credencial de máquina inválida');
    return this.prisma.$transaction(async tx => {
      await lockPhysicalOperation(tx, { id: claim.issuerId, role: claim.issuerRole }, { protectActor: true });
      await tx.$queryRaw`SELECT id FROM "Machine" WHERE id = ${claim.sub} FOR UPDATE`;
      const machine = await tx.machine.findUnique({ where: { id: claim.sub }, select: MACHINE });
      if (machine && !machine.isActive && claim.paired) throw new ForbiddenException('En mantenimiento');
      if (!machine?.isActive || machine.serialNumber !== serial) throw new UnauthorizedException('Máquina no disponible');
      // Recheck expiry after lock waits, not just before them.
      if (claim.exp <= Math.floor(Date.now() / 1000)) throw new UnauthorizedException('Credencial de máquina expirada');
      const updated = await tx.machine.update({
        where: { id: machine.id },
        data: { lastPing: new Date(), ...(address && isIP(address) ? { ipAddress: address } : {}) },
        select: MACHINE,
      });
      if (claim.paired && claim.exp - Date.now() / 1000 < 30 * 86400) {
        const machineToken = await this.issueToken(machine, { id: claim.issuerId, role: claim.issuerRole }, true);
        return { ...updated, machineToken };
      }
      return updated;
    }, { maxWait: 10000, timeout: 15000 });
  }

  async findAll(actor: Actor) {
    if (!STAFF.includes(actor.role)) throw new ForbiddenException();
    const machines = await this.prisma.machine.findMany({ select: MACHINE, orderBy: [{ section: 'asc' }, { number: 'asc' }] });
    return machines.map(machine => ({ ...machine, online: machine.isActive && Date.now() - machine.lastPing.getTime() < 45000 }));
  }
}
