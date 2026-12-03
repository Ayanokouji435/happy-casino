import { Injectable, BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { Workbook } from "exceljs";
import { PrismaService } from "../../database/prisma.service";
import { cents, exactBody } from "../../common/credits";

const dayMs = 86_400_000;
function date(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new BadRequestException("Fecha UTC YYYY-MM-DD requerida");
  const parsed = new Date(value + "T00:00:00.000Z");
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  )
    throw new BadRequestException("Fecha UTC inválida");
  return parsed;
}
const empty = () => ({
  settledBets: 0,
  staked: 0,
  payouts: 0,
  gameNet: 0,
  drinks: 0,
  operatingNet: 0,
  deposits: 0,
  withdrawals: 0,
});
type Metrics = ReturnType<typeof empty>;
function add(target: Metrics, key: keyof Metrics, value: number) {
  const sum = target[key] + value;
  if (!Number.isSafeInteger(sum))
    throw new BadRequestException("Total fuera del límite exacto del reporte");
  target[key] = sum;
}
function formatted(value: Metrics) {
  return Object.fromEntries(
    Object.entries(value).map(([key, amount]) => [
      key,
      key === "settledBets" ? amount : amount / 100,
    ]),
  ) as Metrics;
}

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}
  async revenue(query: any) {
    exactBody(query, ["from", "to"]);
    const from = date(query.from),
      to = date(query.to);
    const days = (to.getTime() - from.getTime()) / dayMs;
    if (days < 1 || days > 366)
      throw new BadRequestException(
        "Período [inicio, fin) UTC de 1 a 366 días requerido",
      );
    return this.prisma.$transaction(
      async (tx) => {
        const [{ cutoff }] = await tx.$queryRaw<
          { cutoff: Date }[]
        >`SELECT transaction_timestamp() AS cutoff`;
        const totals = empty(),
          undated = empty();
        const daily = new Map<string, Metrics>();
        const games = new Map<
          string,
          { id: string; name: string; metrics: Metrics }
        >();
        for (
          let instant = from.getTime();
          instant < to.getTime();
          instant += dayMs
        )
          daily.set(new Date(instant).toISOString().slice(0, 10), empty());
        // Sole source of realized gaming profit: settled Bet/GameRound, never BET/WIN
        // ledger again. Legacy completed bets without explicit settlement remain undated.
        const bets = await tx.bet.findMany({
          where: {
            status: { in: ["WON", "LOST"] },
            OR: [
              { round: { is: null } },
              { round: { is: { status: "done", settledAt: null } } },
              {
                round: {
                  is: { status: "done", settledAt: { gte: from, lt: to } },
                },
              },
            ],
          },
          select: {
            amount: true,
            payout: true,
            gameId: true,
            game: { select: { name: true } },
            round: { select: { settledAt: true } },
          },
        });
        for (const bet of bets) {
          const stake = cents(bet.amount),
            payout = cents(bet.payout, false),
            net = stake - payout;
          if (!bet.round?.settledAt) {
            add(undated, "settledBets", 1);
            add(undated, "staked", stake);
            add(undated, "payouts", payout);
            add(undated, "gameNet", net);
            add(undated, "operatingNet", net);
            continue;
          }
          if (!games.has(bet.gameId))
            games.set(bet.gameId, {
              id: bet.gameId,
              name: bet.game.name,
              metrics: empty(),
            });
          for (const target of [
            totals,
            daily.get(bet.round.settledAt.toISOString().slice(0, 10)),
            games.get(bet.gameId).metrics,
          ]) {
            add(target, "settledBets", 1);
            add(target, "staked", stake);
            add(target, "payouts", payout);
            add(target, "gameNet", net);
            add(target, "operatingNet", net);
          }
        }
        const movements = await tx.transaction.findMany({
          where: {
            createdAt: { gte: from, lt: to },
            type: { in: ["DRINK_PURCHASE", "DEPOSIT", "WITHDRAWAL"] },
          },
          select: { amount: true, type: true, createdAt: true },
        });
        for (const movement of movements) {
          if (
            movement.type === "DEPOSIT"
              ? movement.amount <= 0
              : movement.amount >= 0
          )
            throw new BadRequestException(
              "Movimiento histórico con signo no válido; no se altera",
            );
          const amount = cents(Math.abs(movement.amount));
          const key =
            movement.type === "DRINK_PURCHASE"
              ? "drinks"
              : movement.type === "DEPOSIT"
                ? "deposits"
                : "withdrawals";
          for (const target of [
            totals,
            daily.get(movement.createdAt.toISOString().slice(0, 10)),
          ]) {
            add(target, key, amount);
            if (key === "drinks") add(target, "operatingNet", amount);
          }
        }
        let walletCents = 0;
        for (const wallet of await tx.wallet.findMany({
          select: { balance: true },
        })) {
          walletCents += cents(wallet.balance, false);
          if (!Number.isSafeInteger(walletCents))
            throw new BadRequestException("Saldo agregado fuera de límites");
        }
        return {
          from: query.from as string,
          toExclusive: query.to as string,
          cutoff: cutoff.toISOString(),
          unit: "demoCredits" as const,
          walletBalance: walletCents / 100,
          totals: formatted(totals),
          daily: [...daily].map(([date, metrics]) => ({
            date,
            ...formatted(metrics),
          })),
          games: [...games.values()].map(({ id, name, metrics }) => ({
            id,
            name,
            ...formatted(metrics),
          })),
          undated: formatted(undated),
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        maxWait: 10_000,
        timeout: 30_000,
      },
    );
  }
  async workbook(query: any) {
    // One coherent snapshot per request; JSON and XLSX use exactly this same calculation.
    // An export is a fresh snapshot, NOT falsely claimed to match an earlier HTTP request.
    const report = await this.revenue(query);
    const book = new Workbook();
    book.creator = "Happy Casino";
    book.created = new Date(report.cutoff);
    const summary = book.addWorksheet("Resumen");
    summary.addRows([
      ["Happy Casino", "Créditos de demostración sin valor monetario"],
      ["from", report.from],
      ["toExclusive", report.toExclusive],
      ["cutoff", report.cutoff],
      ["unit", report.unit],
      ["walletBalance", report.walletBalance],
      ...Object.entries(report.totals),
    ]);
    const addSheet = (name: string, rows: Record<string, unknown>[]) => {
      const sheet = book.addWorksheet(name);
      if (!rows.length) {
        sheet.addRow(["Sin datos en el período"]);
        return;
      }
      const keys = Object.keys(rows[0]);
      sheet.addRow(keys);
      for (const row of rows) sheet.addRow(keys.map((key) => row[key]));
    };
    addSheet("Diario", report.daily);
    addSheet("Juegos", report.games);
    const legacy = book.addWorksheet("Historicos sin fecha");
    legacy.addRow([
      "Sin fecha explícita de liquidación: excluidos del período y de los totales filtrados",
    ]);
    legacy.addRows(Object.entries(report.undated));
    for (const sheet of book.worksheets) {
      sheet.views = [{ state: "frozen", ySplit: 1 }];
      sheet.getRow(1).font = { bold: true };
      sheet.columns.forEach((column) => {
        column.width = 24;
      });
      sheet.eachRow((row) =>
        row.eachCell((cell) => {
          if (typeof cell.value === "number")
            cell.numFmt = "#,##0.00;[Red]-#,##0.00";
        }),
      );
    }
    return {
      buffer: await book.xlsx.writeBuffer(),
      filename: `happy-casino-${report.from}-${report.toExclusive}.xlsx`,
    };
  }
}
