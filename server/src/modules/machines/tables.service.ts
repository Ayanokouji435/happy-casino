import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { exactBody, walletCommand } from "../../common/credits";
import { lockPhysicalOperation } from "../../common/physical-lock";

type Actor = { id: string; role: string };
const supervisors = ["ADMIN", "MANAGER", "PIT_BOSS"];
const staffTable = {
  id: true,
  number: true,
  isOccupied: true,
  dealerId: true,
  dealer: { select: { id: true, username: true } },
} satisfies Prisma.TableSelect;
const validId = (id: unknown) => {
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(id))
    throw new BadRequestException("Identificador inválido");
};
function roundDto(round: any) {
  return {
    id: round.id,
    tableId: round.tableId,
    dealerId: round.dealerId,
    startedAt: round.startedAt.toISOString(),
    endedAt: round.endedAt?.toISOString() ?? null,
    durationMs: round.durationMs === null ? null : Number(round.durationMs),
    version: round.version,
    endedById: round.endedById,
    finishReason: round.finishReason,
  };
}

@Injectable()
export class TablesService {
  constructor(private prisma: PrismaService) {}

  async getTables(actor: Actor) {
    if (!supervisors.includes(actor.role) && actor.role !== "DEALER") {
      // Authenticated bar/table picker does not expose a staff directory.
      return this.prisma.table.findMany({
        select: { id: true, number: true, isOccupied: true },
        orderBy: { number: "asc" },
      });
    }
    const tables = await this.prisma.table.findMany({
      where: actor.role === "DEALER" ? { dealerId: actor.id } : {},
      select: {
        ...staffTable,
        physicalRounds: { where: { endedAt: null }, take: 1 },
      },
      orderBy: { number: "asc" },
    });
    return tables.map(({ physicalRounds, ...table }) => ({
      ...table,
      activeRound: physicalRounds[0] ? roundDto(physicalRounds[0]) : null,
    }));
  }
  getDealers() {
    return this.prisma.user.findMany({
      where: { role: "DEALER", isActive: true },
      select: { id: true, username: true },
      orderBy: { username: "asc" },
    });
  }

  // Wallet row is also the command-resolution arbitration lock. The global physical
  // advisory lock serializes assignment/start/end across users and server processes.
  // Financial casino mutations never need this second lock, so ordering cannot cycle.
  private command(
    actor: Actor,
    requestId: string,
    fingerprint: unknown[],
    operation: (tx: Prisma.TransactionClient) => Promise<any>,
  ) {
    return walletCommand(
      this.prisma,
      actor.id,
      requestId,
      JSON.stringify(fingerprint),
      async (tx) => {
        await lockPhysicalOperation(tx, actor);
        return operation(tx);
      },
    );
  }
  async assignDealer(actor: Actor, tableId: string, body: any) {
    exactBody(body, ["dealerId", "requestId"]);
    validId(tableId);
    if (body.dealerId !== null) validId(body.dealerId);
    if (!supervisors.includes(actor.role)) throw new ForbiddenException();
    return this.command(
      actor,
      body.requestId,
      ["table-assign", tableId, body.dealerId],
      async (tx) => {
        const table = await tx.table.findUnique({ where: { id: tableId } });
        if (!table) throw new NotFoundException("Mesa no disponible");
        if (
          await tx.physicalRound.findFirst({
            where: { tableId, endedAt: null },
          })
        )
          throw new ConflictException(
            "No se puede reasignar una mesa con ronda abierta",
          );
        if (body.dealerId !== null) {
          const dealer = await tx.user.findUnique({
            where: { id: body.dealerId },
            select: { role: true, isActive: true },
          });
          if (!dealer?.isActive || dealer.role !== "DEALER")
            throw new BadRequestException("Debe ser un dealer activo");
          if (
            await tx.table.findFirst({
              where: { dealerId: body.dealerId, id: { not: tableId } },
            })
          )
            throw new ConflictException(
              "El dealer ya tiene otra mesa asignada",
            );
          if (
            await tx.physicalRound.findFirst({
              where: { dealerId: body.dealerId, endedAt: null },
            })
          )
            throw new ConflictException("El dealer tiene una ronda abierta");
        }
        return tx.table.update({
          where: { id: tableId },
          data: { dealerId: body.dealerId },
          select: staffTable,
        });
      },
    );
  }
  async start(actor: Actor, tableId: string, body: any) {
    exactBody(body, ["requestId"]);
    validId(tableId);
    if (actor.role !== "DEALER") throw new ForbiddenException();
    return this.command(
      actor,
      body.requestId,
      ["table-start", tableId],
      async (tx) => {
        const table = await tx.table.findUnique({ where: { id: tableId } });
        if (!table) throw new NotFoundException("Mesa no disponible");
        if (table.dealerId !== actor.id)
          throw new ForbiddenException("Solo el dealer asignado puede iniciar");
        if (
          await tx.physicalRound.findFirst({
            where: { OR: [{ tableId }, { dealerId: actor.id }], endedAt: null },
          })
        )
          throw new ConflictException("Ya hay una ronda abierta");
        const round = await tx.physicalRound.create({
          data: {
            tableId,
            dealerId: actor.id,
            activeTableId: tableId,
            activeDealerId: actor.id,
          },
        });
        await tx.table.update({
          where: { id: tableId },
          data: { isOccupied: true },
        });
        return roundDto(round);
      },
    );
  }
  async finish(
    actor: Actor,
    tableId: string,
    roundId: string,
    body: any,
    recovery = false,
  ) {
    exactBody(
      body,
      recovery ? ["requestId", "reason"] : ["requestId", "version"],
    );
    validId(tableId);
    validId(roundId);
    if (recovery ? !supervisors.includes(actor.role) : actor.role !== "DEALER")
      throw new ForbiddenException();
    if (
      recovery
        ? typeof body.reason !== "string" ||
          body.reason.trim().length < 5 ||
          body.reason.length > 200 ||
          /[\x00-\x1f]/.test(body.reason)
        : !Number.isSafeInteger(body.version) || body.version < 0
    )
      throw new BadRequestException(
        "Versión o motivo de recuperación inválido",
      );
    return this.command(
      actor,
      body.requestId,
      [
        "table-finish",
        tableId,
        roundId,
        recovery,
        recovery ? body.reason.trim() : body.version,
      ],
      async (tx) => {
        const table = await tx.table.findUnique({ where: { id: tableId } });
        const round = await tx.physicalRound.findFirst({
          where: { id: roundId, tableId },
        });
        if (!table || !round)
          throw new NotFoundException("Ronda no disponible");
        if (
          !recovery &&
          (table.dealerId !== actor.id || round.dealerId !== actor.id)
        )
          throw new ForbiddenException(
            "Solo el dealer asignado vigente puede finalizar",
          );
        if (round.endedAt || (!recovery && round.version !== body.version))
          throw new ConflictException("La ronda cambió o ya terminó");
        const endedAt = new Date();
        const duration = endedAt.getTime() - round.startedAt.getTime();
        if (!Number.isSafeInteger(duration) || duration < 0)
          throw new ConflictException(
            "Reloj de servidor no válido para finalizar",
          );
        const updated = await tx.physicalRound.update({
          where: { id: round.id },
          data: {
            endedAt,
            durationMs: BigInt(duration),
            endedById: actor.id,
            finishReason: recovery ? body.reason.trim() : null,
            activeTableId: null,
            activeDealerId: null,
            version: { increment: 1 },
          },
        });
        await tx.table.update({
          where: { id: tableId },
          data: { isOccupied: false },
        });
        return roundDto(updated);
      },
    );
  }
  async rounds(actor: Actor, tableId: string, roundId?: string) {
    validId(tableId);
    if (roundId) validId(roundId);
    const supervisor = supervisors.includes(actor.role);
    if (!supervisor && actor.role !== "DEALER") throw new ForbiddenException();
    const table = await this.prisma.table.findUnique({
      where: { id: tableId },
    });
    if (!table) throw new NotFoundException("Mesa no disponible");
    if (
      !supervisor &&
      table.dealerId !== actor.id &&
      !(await this.prisma.physicalRound.findFirst({
        where: { tableId, dealerId: actor.id },
      }))
    )
      throw new ForbiddenException();
    const where = {
      tableId,
      ...(roundId ? { id: roundId } : {}),
      ...(!supervisor ? { dealerId: actor.id } : {}),
    };
    const rounds = await this.prisma.physicalRound.findMany({
      where,
      orderBy: { startedAt: "desc" },
      take: roundId ? 1 : 100,
    });
    if (roundId && !rounds[0])
      throw new NotFoundException("Ronda no disponible");
    return roundId ? roundDto(rounds[0]) : rounds.map(roundDto);
  }
}
