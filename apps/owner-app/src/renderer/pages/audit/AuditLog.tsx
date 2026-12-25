import { useEffect, useState } from 'react';
import { Button, Card } from '@happy-casino/ui';
import { adminApi, type AuditLog as Entry } from '../../api/mock';

export function AuditLog() {
  const [logs, setLogs] = useState<Entry[]>([]);
  const [error, setError] = useState('');
  const [version, refresh] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    adminApi.getLogs().then(rows => { if (active) setLogs(rows); })
      .catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [version]);

  return <section className="space-y-5">
    <div className="flex items-center justify-between gap-4">
      <div><h1 className="font-display text-3xl font-bold">Auditoría de créditos</h1>
        <p className="text-gray-400">Últimos 100 ajustes de personal · Créditos demo</p></div>
      <Button disabled={loading} onClick={() => refresh(version + 1)}>Actualizar</Button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!loading && !error && !logs.length && <p>Sin ajustes registrados.</p>}
    <Card className="divide-y divide-white/10">
      {logs.map(row => <article key={row.id} className="flex flex-wrap justify-between gap-4 p-5">
        <div className="min-w-0 break-words">
          <p className="text-sm text-gray-400">{new Date(row.date).toLocaleString()} · {row.adminName}</p>
          <strong>{row.target}</strong><p>{row.reason}</p>
        </div>
        <div className="text-right tabular-nums">
          <strong className={row.amount > 0 ? 'text-emerald-300' : 'text-red-300'}>
            {row.amount > 0 && '+'}{row.amount.toFixed(2)}
          </strong>
          <p>{row.balances.before.toFixed(2)} → {row.balances.after.toFixed(2)}</p>
        </div>
      </article>)}
    </Card>
  </section>;
}
