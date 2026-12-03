import { useEffect, useRef, useState } from "react";
import { Button, Card } from "@happy-casino/ui";
import {
  tablesApi,
  type PhysicalRound,
  type TableWithDealer,
} from "@happy-casino/shared";
import { useAuthStore } from "../../store/auth.store";
import { useStaffCommand } from "./use-staff-command";
import { StaffPending } from "./StaffPending";
import { LayoutGrid } from 'lucide-react';

function DealerSession() {
  const [table, setTable] = useState<TableWithDealer | null>(null),
    [history, setHistory] = useState<PhysicalRound[]>([]);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const reads = useRef(0);
  const reload = async (): Promise<boolean> => {
    if (!operation.current()) return false;
    const sequence = ++reads.current;
    setLoading(true);
    setError("");
    try {
      const tables = await tablesApi.getTables();
      if (!operation.current() || sequence !== reads.current) return false;
      const own = tables.filter(
        (row) => row.dealerId === operation.session?.userId,
      );
      if (own.length > 1)
        throw new Error(
          "Asignaciones inconsistentes: requiere supervisión, no se iniciará otra ronda",
        );
      let rounds: PhysicalRound[] = [];
      if (own[0]) {
        if (!operation.current()) return false;
        rounds = await tablesApi.getRounds(own[0].id);
      }
      if (!operation.current() || sequence !== reads.current) return false;
      setTable(own[0] ?? null);
      setHistory(rounds);
      return true;
    } catch (cause: any) {
      if (operation.current() && sequence === reads.current) {
        setError(cause.message || "No se pudo consultar la mesa");
        setTable(null);
        setHistory([]);
      }
      return false;
    } finally {
      if (operation.current() && sequence === reads.current) setLoading(false);
    }
  };
  const operation = useStaffCommand("dealer", reload);
  useEffect(() => {
    void reload();
    return () => {
      reads.current++;
    };
  }, []);
  const blocked =
    loading || operation.busy || !operation.ready || !!operation.pending;
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Mesa del dealer</h1>
          <p className="text-sm text-gray-300">Consulta tu mesa y registra el inicio o el cierre de cada ronda.</p>
        </div>
        <Button
        variant="secondary"
        disabled={loading || operation.busy}
        onClick={reload}
      >
        Actualizar Estado
        </Button>
      </header>
      {loading && <p role="status" className="text-sm text-gray-300">Consultando mesa y rondas…</p>}
      {error && <p role="alert">{error}</p>}
      <StaffPending command={operation} />
      {!loading && !error && !table && (
        <Card className="space-y-2 p-5">
          <h2 className="text-lg font-semibold">Sin mesa asignada</h2>
          <p className="text-sm text-gray-300">Espera a que el supervisor de piso te asigne una mesa.</p>
        </Card>
      )}
      {table && (
        <Card className="max-w-2xl space-y-4 p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-2xl font-semibold"><LayoutGrid className="text-casino-gold" size={21} aria-hidden="true" /> Mesa {table.number}</h2>
          {table.activeRound ? (
            <>
              <p className="break-words text-sm text-gray-300">
                Ronda abierta: {table.activeRound.id} · inicio del servidor{" "}
                {table.activeRound.startedAt} · versión{" "}
                {table.activeRound.version}
              </p>
              <Button
                disabled={blocked}
                variant="danger"
                onClick={() =>
                  operation.run({
                    kind: "finish",
                    tableId: table.id,
                    roundId: table.activeRound!.id,
                    version: table.activeRound!.version,
                    requestId: crypto.randomUUID(),
                  })
                }
              >
                Terminar Ronda
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm text-gray-300">Mesa lista para iniciar la próxima ronda.</p>
              <Button
                disabled={blocked}
                onClick={() =>
                  operation.run({
                    kind: "start",
                    tableId: table.id,
                    requestId: crypto.randomUUID(),
                  })
                }
              >
                Iniciar Ronda
              </Button>
            </>
          )}
        </Card>
      )}
      {table && <section className="space-y-3">
      <h2 className="text-lg font-semibold">
        Últimas 100 rondas propias de esta mesa
      </h2>
      {!history.length && <p className="rounded-xl border border-white/10 p-4 text-sm text-gray-300">No hay rondas registradas para mostrar.</p>}
      {history.map((round) => (
        <Card key={round.id} className="p-3">
          <p className="break-words text-sm text-gray-300">
            {round.id} · inicio {round.startedAt} ·{" "}
            {round.endedAt
              ? `fin ${round.endedAt} · duración ${round.durationMs} ms`
              : "en curso"}
            {round.finishReason
              ? ` · cierre supervisado por ${round.endedById}: ${round.finishReason}`
              : ""}
          </p>
        </Card>
      ))}
      </section>}
    </div>
  );
}
export function DealerView() {
  const user = useAuthStore((state) => state.user),
    generation = useAuthStore((state) => state.sessionGeneration);
  if (user?.role !== "DEALER")
    return <p role="alert">Acceso exclusivo de dealer.</p>;
  return <DealerSession key={`${generation}:${user.id}`} />;
}
