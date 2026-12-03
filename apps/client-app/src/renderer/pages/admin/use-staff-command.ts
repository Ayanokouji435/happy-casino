import { useRef, useState } from "react";
import {
  tablesApi,
  walletApi,
  type PhysicalRound,
  type StaffCommand,
} from "@happy-casino/shared";
import { useGameSession } from "../games/use-game-session";
import { usePendingCommand } from "../../store/use-pending-command";
import { isQuarantined, pendingId } from "../../store/pending-command";

function validRound(value: any): value is PhysicalRound {
  if (
    !value ||
    typeof value !== "object" ||
    typeof value.id !== "string" ||
    !value.id ||
    Array.isArray(value) ||
    typeof value.tableId !== "string" ||
    !value.tableId ||
    typeof value.dealerId !== "string" ||
    !value.dealerId
  )
    return false;
  const start =
    typeof value.startedAt === "string" ? Date.parse(value.startedAt) : NaN;
  if (!Number.isFinite(start)) return false;
  if (value.endedAt === null)
    return (
      value.version === 0 &&
      value.durationMs === null &&
      value.endedById == null &&
      value.finishReason == null
    );
  const end =
    typeof value.endedAt === "string" ? Date.parse(value.endedAt) : NaN;
  return (
    Number.isFinite(end) &&
    value.version === 1 &&
    Number.isSafeInteger(value.durationMs) &&
    value.durationMs >= 0 &&
    value.durationMs === end - start &&
    typeof value.endedById === "string" &&
    !!value.endedById &&
    (value.finishReason === null
      ? value.endedById === value.dealerId
      : typeof value.finishReason === "string" &&
        value.finishReason.trim().length >= 5 &&
        value.finishReason.length <= 200 &&
        !/[\x00-\x1f]/.test(value.finishReason))
  );
}
function validTable(value: any): boolean {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    typeof value.id === "string" &&
    !!value.id &&
    Number.isSafeInteger(value.number) &&
    typeof value.isOccupied === "boolean" &&
    (value.dealerId === null
      ? value.dealer === null
      : typeof value.dealerId === "string" &&
        !!value.dealerId &&
        value.dealer?.id === value.dealerId &&
        typeof value.dealer.username === "string")
  );
}
// The same acknowledgment contract applies to POST replay and atomic resolution.
// Never infer the original intent from a response supplied by the server.
function acknowledges(
  command: StaffCommand,
  response: any,
  userId?: string,
): boolean {
  if (isQuarantined(command)) return false;
  if (command.kind === "assign")
    return (
      validTable(response) &&
      response.id === command.tableId &&
      response.dealerId === command.dealerId
    );
  if (!validRound(response) || response.tableId !== command.tableId)
    return false;
  if (command.kind === "start")
    return response.dealerId === userId && response.endedAt === null;
  if (
    response.id !== command.roundId ||
    response.endedAt === null ||
    response.endedById !== userId
  )
    return false;
  return command.kind === "finish"
    ? response.dealerId === userId &&
        response.version === command.version + 1 &&
        response.finishReason === null
    : response.finishReason === command.reason.trim();
}
function followsAcknowledgment(
  latest: any,
  response: PhysicalRound,
): latest is PhysicalRound {
  if (
    !validRound(latest) ||
    latest.id !== response.id ||
    latest.tableId !== response.tableId ||
    latest.dealerId !== response.dealerId ||
    Date.parse(latest.startedAt) !== Date.parse(response.startedAt) ||
    latest.version < response.version
  )
    return false;
  // A completed start can now be closed, but a closure can never become open or
  // change its immutable timing, original dealer, closing actor, or reason.
  return (
    response.endedAt === null ||
    (latest.endedAt !== null &&
      Date.parse(latest.endedAt) === Date.parse(response.endedAt) &&
      latest.durationMs === response.durationMs &&
      latest.endedById === response.endedById &&
      latest.finishReason === response.finishReason)
  );
}
export function staffDescription(command: StaffCommand) {
  if (isQuarantined(command))
    return `Registro en cuarentena ${pendingId(command)}: solo resolución sin nueva ejecución`;
  if (command.kind === "assign")
    return `Mesa ${command.tableId}: ${command.dealerId ? "asignar dealer " + command.dealerId : "liberar asignación"}`;
  if (command.kind === "start")
    return `Iniciar ronda en mesa ${command.tableId}`;
  if (command.kind === "finish")
    return `Finalizar ronda ${command.roundId} de mesa ${command.tableId}, versión ${command.version}`;
  return `Cierre supervisado de ronda ${command.roundId}, mesa ${command.tableId}, motivo: ${command.reason}`;
}
export function useStaffCommand(
  scope: "dealer" | "pitboss",
  reload: () => Promise<boolean>,
) {
  const { session, current } = useGameSession();
  const pending = usePendingCommand<StaffCommand>(
    `casino:${session?.userId}:${scope}:pending`,
    current,
  );
  const locked = useRef(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [lastRound, setLastRound] = useState<PhysicalRound | null>(null);
  const run = async (shown: StaffCommand, resolution = false) => {
    if (!current() || locked.current || !pending.ready) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const command = await pending.prepare(shown, resolution);
      if (!command || !current()) return;
      let response: any,
        cancelled = false;
      if (resolution) {
        const result = await walletApi.resolveCommand(pendingId(command));
        if (
          !result ||
          typeof result !== "object" ||
          !["completed", "cancelled"].includes(result.state) ||
          (result.state === "completed" &&
            !Object.prototype.hasOwnProperty.call(result, "response"))
        )
          throw new Error(
            "Respuesta de resolución no reconocida: no se confirma ni borra el pendiente",
          );
        response = result.response;
        cancelled = result.state === "cancelled";
      } else if (command.kind === "assign")
        response = await tablesApi.assignDealer(
          command.tableId,
          command.dealerId,
          command.requestId,
        );
      else if (command.kind === "start")
        response = await tablesApi.startRound(command.tableId, {
          requestId: command.requestId,
        });
      else if (command.kind === "finish")
        response = await tablesApi.finishRound(
          command.tableId,
          command.roundId,
          { requestId: command.requestId, version: command.version },
        );
      else
        response = await tablesApi.recoverRound(
          command.tableId,
          command.roundId,
          { requestId: command.requestId, reason: command.reason },
        );
      if (!current()) return;
      let latestRound: PhysicalRound | null = null;
      if (!cancelled) {
        if (!acknowledges(command, response, session?.userId))
          throw new Error(
            "Respuesta de operación física inválida: no confirma los parámetros originales ni su propietario",
          );
        if (!current()) return;
        if (command.kind === "assign") {
          const rows = await tablesApi.getTables();
          if (!current()) return;
          const matches = Array.isArray(rows)
            ? rows.filter((row) => row.id === command.tableId)
            : [];
          if (matches.length !== 1 || !validTable(matches[0]))
            throw new Error(
              "No se pudo conciliar la mesa original de la asignación",
            );
          // A later assignment is allowed: the verified original acknowledgment
          // proves this command, while this authorized read shows current state.
        } else {
          const roundId =
            command.kind === "start" ? response.id : command.roundId;
          latestRound = await tablesApi.getRound(command.tableId, roundId);
          if (!current()) return;
          if (!followsAcknowledgment(latestRound, response))
            throw new Error(
              "La conciliación no confirmó la misma ronda, propietario y estado",
            );
        }
      }
      if (!current()) return;
      if (!(await reload()))
        throw new Error(
          "No se pudo conciliar el estado actual; se conserva la operación pendiente",
        );
      if (!current()) return;
      await pending.finish(pendingId(command));
      if (!current()) return;
      setLastRound(latestRound);
      setNotice(
        cancelled
          ? "Comando cancelado definitivamente: ningún envío tardío puede ejecutarlo."
          : "Operación confirmada y estado actual conciliado.",
      );
    } catch (cause: any) {
      if (current()) {
        setError(
          (cause.message || "No se pudo confirmar") +
            ". Los pendientes guardados no se borran por este error. Si la sesión venció, reautentica la misma cuenta.",
        );
        await pending.load();
      }
    } finally {
      locked.current = false;
      if (current()) setBusy(false);
    }
  };
  return {
    ...pending,
    busy,
    error,
    notice,
    lastRound,
    run,
    current,
    session,
    quarantined: isQuarantined(pending.pending),
  };
}
