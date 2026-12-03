import { Button, Card } from "@happy-casino/ui";
import { pendingId } from "../../store/pending-command";
import { staffDescription, type useStaffCommand } from "./use-staff-command";
export function StaffPending({
  command,
}: {
  command: ReturnType<typeof useStaffCommand>;
}) {
  const shown = command.pending;
  return (
    <div className="space-y-3 my-4">
      {!command.ready && (
        <p role="status">
          Esperando almacenamiento durable: no se enviarán operaciones.
        </p>
      )}
      {command.storageError && <p role="alert">{command.storageError}</p>}
      {command.error && <p role="alert">{command.error}</p>}
      {command.notice && <p role="status">{command.notice}</p>}
      {shown && (
        <Card className="p-4 space-y-3">
          <p>
            Operación pendiente: {staffDescription(shown)}. Identificador:{" "}
            {pendingId(shown)}.
          </p>
          <p>
            Recuperar ejecutará exactamente esta orden si antes no llegó.
            Resolver no revierte efectos confirmados y cancela atómicamente lo
            no ejecutado. Requiere la misma cuenta.
          </p>
          {!command.quarantined && (
            <Button
              disabled={command.busy || !command.ready}
              onClick={() => command.run(shown)}
            >
              Recuperar operación pendiente
            </Button>
          )}
          <Button
            disabled={command.busy || !command.ready}
            onClick={() => command.run(shown, true)}
          >
            Resolver pendiente sin nueva ejecución
          </Button>
        </Card>
      )}
      {command.lastRound && (
        <p>
          Ronda consultada tras la operación: {command.lastRound.id} · inicio{" "}
          {command.lastRound.startedAt} ·{" "}
          {command.lastRound.endedAt
            ? `fin ${command.lastRound.endedAt} · duración ${command.lastRound.durationMs} ms`
            : "abierta"}
          . El estado de la mesa se consulta por separado.
        </p>
      )}
    </div>
  );
}
