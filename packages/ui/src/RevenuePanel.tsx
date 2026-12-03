import { useEffect, useRef, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import type { RevenueReportData } from "@happy-casino/shared";
import { Button } from "./components/Button";
import { Card } from "./components/Card";

type Props = {
  load: (from: string, to: string) => Promise<RevenueReportData>;
  download: (from: string, to: string) => Promise<Blob>;
  isCurrent: () => boolean;
};
const day = 86_400_000;
const dateText = (time: number) => new Date(time).toISOString().slice(0, 10);
const money = (value: number) =>
  value.toLocaleString("es", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const dateField = "min-h-11 min-w-36 rounded-lg border border-white/20 bg-[#141722] px-3 text-base text-white scheme-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-casino-gold";

export function RevenuePanel({ load, download, isCurrent }: Props) {
  const end = (Math.floor(Date.now() / day) + 1) * day;
  const [from, setFrom] = useState(() => dateText(end - 30 * day));
  const [to, setTo] = useState(() => dateText(end));
  const [data, setData] = useState<RevenueReportData | null>(null);
  const [loading, setLoading] = useState(false),
    [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(true),
    sequence = useRef(0),
    exportBusy = useRef(false);
  const current = () => mounted.current && isCurrent();
  const read = async () => {
    if (!current()) return;
    const request = ++sequence.current;
    setLoading(true);
    setError("");
    setData(null);
    try {
      const result = await load(from, to);
      if (!current() || request !== sequence.current) return;
      if (
        result.from !== from ||
        result.toExclusive !== to ||
        result.unit !== "demoCredits"
      )
        throw new Error(
          "El período o unidad del reporte no coincide con la consulta",
        );
      setData(result);
    } catch (cause: any) {
      if (current() && request === sequence.current)
        setError(cause.message || "No se pudo consultar el reporte");
    } finally {
      if (current() && request === sequence.current) setLoading(false);
    }
  };
  useEffect(() => {
    mounted.current = true;
    void read();
    return () => {
      mounted.current = false;
      sequence.current++;
    };
  }, []);
  const exportFile = async () => {
    if (!current() || !data || exportBusy.current) return;
    exportBusy.current = true;
    setExporting(true);
    setError("");
    const request = sequence.current;
    try {
      // Export exactly the period currently shown, never unsubmitted input edits.
      const blob = await download(data.from, data.toExclusive);
      if (!current() || request !== sequence.current) return;
      const url = URL.createObjectURL(blob),
        anchor = document.createElement("a");
      try {
        anchor.href = url;
        anchor.download = `happy-casino-${data.from}-${data.toExclusive}.xlsx`;
        document.body.appendChild(anchor);
        anchor.click();
      } finally {
        anchor.remove();
        URL.revokeObjectURL(url);
      }
    } catch (cause: any) {
      if (current() && request === sequence.current)
        setError(cause.message || "No se pudo exportar");
    } finally {
      exportBusy.current = false;
      if (current()) setExporting(false);
    }
  };
  return (
    <section className="mx-auto max-w-7xl space-y-6 text-white">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Contabilidad real</h1>
        <p className="max-w-2xl text-sm text-gray-300">Reporte en créditos de demostración. El neto de juego resta los pagos de las apuestas liquidadas. Las ventas incluyen las bebidas cobradas.</p>
      </header>
      <Card className="flex flex-wrap items-end gap-4 p-4 sm:p-5">
        <label className="grid gap-1.5 text-sm font-medium text-gray-300">
          Inicio incluido (UTC)
          <input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className={dateField}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium text-gray-300">
          Fin excluido (UTC)
          <input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className={dateField}
          />
        </label>
        <Button type="button" onClick={read} disabled={loading}>
          Consultar
        </Button>
        <Button type="button" variant="secondary" onClick={exportFile} disabled={!data || loading || exporting}>
          {exporting ? 'Preparando archivo…' : 'Descargar XLSX'}
        </Button>
      </Card>
      {loading && <p role="status" className="text-sm text-gray-300">Consultando el reporte…</p>}
      {error && (
        <p role="alert" style={{ color: "#fca5a5" }}>
          {error}
        </p>
      )}
      {data && (
        <>
          <div className="space-y-1 text-sm text-gray-300">
            <p><strong className="text-white">Período</strong> · {data.from} a {data.toExclusive} (fin excluido, UTC)</p>
            <p>El corte de la consulta fue {new Date(data.cutoff).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC. La fecha de corte de la exportación aparece en el archivo.</p>
          </div>
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr))]">
            {(
              [
                ["Apuestas liquidadas", data.totals.staked],
                ["Pagos de juego", data.totals.payouts],
                ["Neto de juego", data.totals.gameNet],
                ["Bebidas cobradas", data.totals.drinks],
                ["Neto operativo", data.totals.operatingNet],
                ["Recargas (no ingreso)", data.totals.deposits],
                ["Reducciones (no gasto)", data.totals.withdrawals],
                ["Saldo de billeteras al corte", data.walletBalance],
              ] as [string, number][]
            ).map(([label, value]) => (
              <Card key={label} className="space-y-2 p-4">
                <h2 className="text-sm font-medium text-gray-300">{label}</h2>
                <strong className="block text-2xl font-semibold tabular-nums text-white">{money(value)}</strong>
              </Card>
            ))}
          </div>
          {data.totals.settledBets === 0 && data.totals.drinks === 0 && (
            <p className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-gray-300">Sin ingresos registrados en este período. Los totales incluyen apuestas liquidadas y pedidos cobrados.</p>
          )}
          <Card className="min-w-0 space-y-4 p-4 sm:p-5">
          <h2 className="text-lg font-semibold">Neto diario de juego y bebidas</h2>
          <div className="h-80 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.daily}>
                <CartesianGrid stroke="#475569" />
                <XAxis dataKey="date" stroke="#cbd5e1" />
                <YAxis stroke="#cbd5e1" />
                <Tooltip />
                <Legend />
                <Bar dataKey="gameNet" name="Neto de juego" fill="#eab308" />
                <Bar dataKey="drinks" name="Bebidas cobradas" fill="#38bdf8" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          </Card>
          <Card className="min-w-0 space-y-4 p-4 sm:p-5">
          <h2 className="text-lg font-semibold">Neto operativo diario</h2>
          <div className="h-72 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.daily}>
                <CartesianGrid stroke="#475569" />
                <XAxis dataKey="date" stroke="#cbd5e1" />
                <YAxis stroke="#cbd5e1" />
                <Tooltip />
                <Line
                  dataKey="operatingNet"
                  name="Neto operativo"
                  stroke="#4ade80"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          </Card>
          <h2 className="text-lg font-semibold">Históricos sin fecha explícita de liquidación</h2>
          <p className="text-sm text-gray-300">
            Fuera del período y excluidos de sus totales:{" "}
            {data.undated.settledBets} apuestas · apostado{" "}
            {money(data.undated.staked)} · pagos {money(data.undated.payouts)} ·
            neto {money(data.undated.gameNet)}.
          </p>
          <details>
            <summary>Datos diarios accesibles</summary>
            <div style={{ overflowX: "auto" }}>
              <table className="w-full text-left text-sm tabular-nums [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2 [&_tr]:border-b [&_tr]:border-white/10">
                <caption>Créditos de demostración por fecha UTC</caption>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Juego neto</th>
                    <th>Bebidas</th>
                    <th>Neto operativo</th>
                  </tr>
                </thead>
                <tbody>
                  {data.daily.map((row) => (
                    <tr key={row.date}>
                      <th scope="row">{row.date}</th>
                      <td>{money(row.gameNet)}</td>
                      <td>{money(row.drinks)}</td>
                      <td>{money(row.operatingNet)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
