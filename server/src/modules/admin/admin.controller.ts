import {
  Controller,
  Get,
  Patch,
  Post,
  Param,
  Body,
  UseGuards,
  BadRequestException,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import { Role, Prisma } from "@prisma/client";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { lockPhysicalOperation } from "../../common/physical-lock";
import { PrismaService } from "../../database/prisma.service";
import { exactBody, cents, credits, commandId, walletCommand, ledgerMovement } from "../../common/credits";
import * as bcrypt from "bcrypt";

// Allowlist at the database boundary: adding a future sensitive column cannot expose it.
const publicUser = {
  id: true,
  email: true,
  username: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  wallet: { select: { balance: true, currency: true } },
} satisfies Prisma.UserSelect;
const ROOT_USER_ID = "00000000-0000-4000-8000-000000000001";

@Controller("admin")
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminController {
  constructor(private prisma: PrismaService) {}

  @Get("users")
  @Roles("ADMIN", "MANAGER")
  getUsers() {
    return this.prisma.user.findMany({
      select: publicUser,
      orderBy: { createdAt: "desc" },
    });
  }

  @Post("users/:id/credits")
  @Roles("ADMIN", "MANAGER")
  adjustCredits(
    @CurrentUser() actor: { id: string; role: string },
    @Param("id") id: string,
    @Body() body: any,
  ) {
    exactBody(body, ["amount", "direction", "reason", "requestId"]);
    const { amount, direction, reason, requestId } = body;
    commandId(requestId);
    if (requestId.length > 94) throw new BadRequestException("Identificador demasiado largo");
    if (direction !== "add" && direction !== "remove")
      throw new BadRequestException("Operación inválida");
    if (typeof reason !== "string" || reason.trim().length < 3 ||
        reason.length > 160 || /[\x00-\x1f]/.test(reason))
      throw new BadRequestException("Indica un motivo de 3 a 160 caracteres");
    const delta = cents(amount) * (direction === "add" ? 1 : -1);
    // Keep staff-only metadata out of the player's transaction and retry response.
    const fingerprint = "adjust:" + JSON.stringify({ actorId: actor.id, reason: reason.trim(), delta });
    return walletCommand(this.prisma, id, "staff-" + requestId, fingerprint, async (tx, wallet, balance) => {
      await lockPhysicalOperation(tx, actor, { protectActor: true });
      const target = await tx.user.findUnique({ where: { id }, select: { role: true, isActive: true } });
      if (!target?.isActive || target.role !== "CLIENT" || actor.id === id)
        throw new ForbiddenException("Solo se permiten ajustes a jugadores activos");
      if (balance + delta < 0) throw new BadRequestException("Saldo insuficiente");
      await ledgerMovement(tx, wallet, balance, delta, delta > 0 ? "DEPOSIT" : "WITHDRAWAL",
        "Ajuste de créditos demo por personal autorizado");
      return { before: credits(balance), after: credits(balance + delta) };
    });
  }

  @Get("audit")
  @Roles("ADMIN", "MANAGER")
  async audit() {
    const entries = await this.prisma.clientCommand.findMany({
      where: { fingerprint: { startsWith: "adjust:" } },
      select: { id: true, createdAt: true, fingerprint: true, response: true, user: { select: { username: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
    });
    const rows = entries.map(entry => {
      const { actorId, reason, delta } = JSON.parse(entry.fingerprint.slice(7));
      return { id: entry.id, date: entry.createdAt, target: entry.user.username,
        actorId, reason, amount: delta / 100, balances: entry.response };
    });
    const staff = await this.prisma.user.findMany({
      where: { id: { in: rows.map(row => row.actorId) } },
      select: { id: true, username: true },
    });
    const names = new Map(staff.map(user => [user.id, user.username]));
    return rows.map(row => ({ ...row, adminName: names.get(row.actorId) ?? row.actorId }));
  }

  @Patch("users/:id/status")
  @Roles("ADMIN", "MANAGER")
  async toggleUser(
    @CurrentUser() actor: { id: string; role: string },
    @Param("id") id: string,
    @Body() body: any,
  ) {
    exactBody(body, ["isActive"]);
    if (typeof body.isActive !== "boolean")
      throw new BadRequestException("isActive debe ser booleano");
    return this.prisma.$transaction(
      async (tx) => {
        await lockPhysicalOperation(tx, actor);
        const target = await tx.user.findUnique({
          where: { id },
          select: { id: true, role: true },
        });
        if (!target) throw new NotFoundException("Usuario no disponible");
        if (target.id === ROOT_USER_ID && !body.isActive)
          throw new ForbiddenException("La cuenta raíz no puede desactivarse");
        if (
          actor.role === "MANAGER" &&
          ["ADMIN", "MANAGER"].includes(target.role)
        )
          throw new ForbiddenException(
            "Un manager no puede modificar cuentas de igual o mayor privilegio",
          );
        if (actor.id === id && !body.isActive)
          throw new ConflictException("No puedes desactivar tu propia cuenta");
        return tx.user.update({
          where: { id },
          data: { isActive: body.isActive },
          select: publicUser,
        });
      },
      { maxWait: 10_000, timeout: 15_000 },
    );
  }

  @Post("users")
  @Roles("ADMIN")
  async createUser(
    @CurrentUser() actor: { id: string; role: string },
    @Body() body: any,
  ) {
    exactBody(body, ["email", "username", "password", "role"]);
    if (
      typeof body.email !== "string" ||
      body.email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email) ||
      typeof body.username !== "string" ||
      body.username.trim().length < 3 ||
      body.username.length > 64 ||
      body.username.trim().toLowerCase() === "root" ||
      /[\x00-\x1f\x7f]/.test(body.username) ||
      typeof body.password !== "string" ||
      body.password.length < 12 ||
      Buffer.byteLength(body.password, "utf8") > 72 ||
      !Object.values(Role).includes(body.role)
    )
      throw new BadRequestException(
        "Correo, nombre, contraseña (12 caracteres–72 bytes) y rol válidos requeridos",
      );
    const hash = await bcrypt.hash(body.password, 10);
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // bcrypt deliberately runs before the lock. Reauthorize afterwards,
          // then protect the actor and privilege until the user/wallet commit.
          await lockPhysicalOperation(tx, actor, { protectActor: true });
          if (actor.role !== "ADMIN") throw new ForbiddenException();
          return tx.user.create({
            data: {
              email: body.email.toLowerCase(),
              username: body.username.trim(),
              password: hash,
              role: body.role,
              wallet: { create: { balance: 0 } },
            },
            select: publicUser,
          });
        },
        { maxWait: 10_000, timeout: 15_000 },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictException("Correo o nombre ya registrado");
      throw error;
    }
  }
}
