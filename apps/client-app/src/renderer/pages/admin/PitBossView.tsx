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

function PitBossSession() {
  const [tables, setTables] = useState<TableWithDealer[]>([]),
    [dealers, setDealers] = useState<{ id: string; username: string }[]>([]);
  const [selected, setSelected] = useState(""),
    [dealerId, setDealerId] = useState(""),
    [reason, setReason] = useState("");
  const [history, setHistory] = useState<PhysicalRound[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const reads = useRef(0);
  const reload = async (): Promise<boolean> => {
    if (!operation.current()) return false;
    const sequence = ++reads.current;
    setLoading(true);
    setError("");
    try {
      const rows = await tablesApi.getTables();
      if (!operation.current() || sequence !== reads.current) return false;
      const roster = await tablesApi.getDealers();
      if (!operation.current() || sequence !== reads.current) return false;
      let rounds: PhysicalRound[] = [];
      if (selected && rows.some((row) => row.id === selected)) {
        if (!operation.current()) return false;
        rounds = await tablesApi.getRounds(selected);
      }
      if (!operation.current() || sequence !== reads.current) return false;
      setTables(rows);
      setDealers(roster);
      setHistory(rounds);
      return true;
    } catch (cause: any) {
      if (operation.current() && sequence === reads.current) {
        setError(cause.message || "No se pudieron consultar mesas y personal");
        setTables([]);
        setDealers([]);
        setHistory([]);
      }
      return false;
    } finally {
      if (operation.current() && sequence === reads.current) setLoading(false);
    }
  };
  const operation = useStaffCommand("pitboss", reload);
  useEffect(() => {
    void reload();
    return () => {
      reads.current++;
    };
  }, [selected]);
  const table = tables.find((row) => row.id === selected);
  const blocked =
    loading || operation.busy || !operation.ready || !!operation.pending;
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Supervisión de Piso</h1>
          <p className="max-w-xl text-sm text-gray-300">Consulta las mesas y asigna un crupier a cada mesa que esté entre rondas.</p>
        </div>
        <Button
        variant="secondary"
        disabled={loading || operation.busy}
        onClick={reload}
      >
        Actualizar Estado
        </Button>
      </header>
      {loading && <p role="status" className="text-sm text-gray-300">Consultando mesas y personal…</p>}
      {error && <p role="alert">{error}</p>}
      <StaffPending command={operation} />
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr))]">
        {tables.map((row) => (
          <Card key={row.id} className="p-5 space-y-3">
            <h2 className="flex items-center gap-2 text-xl font-semibold"><LayoutGrid className="text-casino-gold" size={18} aria-hidden="true" /> Mesa {row.number}</h2>
            <p className="break-words text-sm text-gray-300">{row.dealer ? `Crupier: ${row.dealer.username}` : "Sin crupier asignado"}</p>
            <p className="text-sm text-gray-300">{row.activeRound ? "Ronda abierta" : "Sin ronda abierta"}</p>
            <Button
              variant={row.id === selected ? 'primary' : 'secondary'}
              disabled={blocked}
              onClick={() => {
                setSelected(row.id);
                setDealerId("");
                setReason("");
              }}
            >
              Seleccionar mesa {row.number}
            </Button>
          </Card>
        ))}
      </div>
      {!loading && !error && tables.length === 0 && (
        <Card className="p-5 text-sm text-gray-300">No hay mesas registradas.</Card>
      )}
      {table && (
        <Card className="p-5 space-y-4">
          <h2 className="text-xl font-bold">
            Operaciones de mesa {table.number}
          </h2>
          {!table.activeRound ? (
            <>
              <label htmlFor="staff-dealer" className="block text-sm text-gray-300">Crupier activo para asignar</label>
              <select
                id="staff-dealer"
                value={dealerId}
                disabled={blocked}
                onChange={(event) => setDealerId(event.target.value)}
                className="block min-h-11 w-full max-w-sm rounded-lg border border-white/20 bg-[#141722] px-3 text-white scheme-dark focus-visible:outline-2 focus-visible:outline-casino-gold"
              >
                <option value="">Seleccionar crupier</option>
                {dealers.map((dealer) => {
                  const elsewhere = tables.some(
                    (row) => row.id !== table.id && row.dealerId === dealer.id,
                  );
                  return (
                    <option
                      key={dealer.id}
                      value={dealer.id}
                      disabled={elsewhere}
                    >
                      {dealer.username}
                      {elsewhere ? " — asignado a otra mesa" : ""}
                    </option>
                  );
                })}
              </select>
              {!dealers.length && (
                <p>
                  No hay crupieres activos. Solicita el alta a un
                  administrador autorizado.
                </p>
              )}
              <Button
                disabled={blocked || !dealerId}
                onClick={() =>
                  operation.run({
                    kind: "assign",
                    tableId: table.id,
                    dealerId,
                    requestId: crypto.randomUUID(),
                  })
                }
              >
                Asignar Dealer
              </Button>
              <Button
                variant="secondary"
                disabled={blocked || !table.dealerId}
                onClick={() =>
                  operation.run({
                    kind: "assign",
                    tableId: table.id,
                    dealerId: null,
                    requestId: crypto.randomUUID(),
                  })
                }
              >
                Liberar asignación
              </Button>
            </>
          ) : (
            <>
              <p>
                Ronda abierta {table.activeRound.id} · dealer{" "}
                {table.activeRound.dealerId} · inicio{" "}
                {table.activeRound.startedAt}.
              </p>
              <p>
                Si el dealer no está disponible o fue desactivado, el supervisor
                puede finalizar de forma excepcional. Se conservarán el dealer
                original, actor y motivo del cierre.
              </p>
              <label htmlFor="staff-recovery-reason">
                Motivo obligatorio (5–200 caracteres, sin saltos de línea)
              </label>
              <input
                id="staff-recovery-reason"
                value={reason}
                maxLength={200}
                disabled={blocked}
                onChange={(event) => setReason(event.target.value)}
                className="block min-h-11 w-full max-w-sm rounded-lg border border-white/20 bg-[#141722] px-3 text-white focus-visible:outline-2 focus-visible:outline-casino-gold"
              />
              <Button
                variant="danger"
                disabled={blocked || reason.trim().length < 5}
                onClick={() =>
                  operation.run({
                    kind: "recover",
                    tableId: table.id,
                    roundId: table.activeRound!.id,
                    reason: reason.trim(),
                    requestId: crypto.randomUUID(),
                  })
                }
              >
                Cierre supervisado
              </Button>
            </>
          )}
          <h3 className="border-t border-white/10 pt-4 font-semibold">Últimas 100 rondas de la mesa</h3>
          {!history.length && <p>Sin rondas registradas.</p>}
          {history.map((round) => (
            <p key={round.id} className="break-words text-sm text-gray-300">
              {round.id} · dealer {round.dealerId} · inicio {round.startedAt} ·{" "}
              {round.endedAt
                ? `fin ${round.endedAt} · duración ${round.durationMs} ms · actor ${round.endedById}`
                : "en curso"}
              {round.finishReason ? ` · motivo: ${round.finishReason}` : ""}
            </p>
          ))}
        </Card>
      )}
    </div>
  );
}
export function PitBossView() {
  const user = useAuthStore((state) => state.user),
    generation = useAuthStore((state) => state.sessionGeneration);
  if (!user || !["ADMIN", "MANAGER", "PIT_BOSS"].includes(user.role))
    return <p role="alert">Acceso exclusivo de supervisores autorizados.</p>;
  return <PitBossSession key={`${generation}:${user.id}`} />;
}
