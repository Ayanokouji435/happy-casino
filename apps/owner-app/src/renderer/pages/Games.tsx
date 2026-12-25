import { useEffect, useState } from 'react';
import { Button, Card, TouchInput } from '@happy-casino/ui';
import { apiRequest, type Game } from '@happy-casino/shared';
import { useAuthStore } from '../store/auth.store';

type Summary = Game & { rounds: number; pending: number; wins: number; wagered: number; paid: number };

function GameCard({ game, saved }: { game: Summary; saved: (updated: Game) => void }) {
  const admin = useAuthStore(s => s.user?.role === 'ADMIN');
  const [min, setMin] = useState(String(game.minBet));
  const [max, setMax] = useState(String(game.maxBet));
  const [active, setActive] = useState(game.isActive);
  useEffect(() => {
    setMin(String(game.minBet));
    setMax(String(game.maxBet));
    setActive(game.isActive);
  }, [game.minBet, game.maxBet, game.isActive]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  return <Card className="space-y-4 p-5">
    <header className="flex items-center justify-between gap-2">
      <h2 className="text-xl font-semibold">{game.name}</h2>
      <span className={game.isActive ? 'text-emerald-300' : 'text-amber-300'}>{game.isActive ? 'Activo' : 'Pausado'}</span>
    </header>
    <div className="grid grid-cols-2 gap-3 text-sm tabular-nums">
      <p>Finalizadas · {game.rounds}</p><p>Abiertas · {game.pending}</p>
      <p>Apostado · {game.wagered.toFixed(2)}</p><p>Pagado · {game.paid.toFixed(2)}</p>
      <p>Con pago · {game.wins}</p><p>Retorno · {game.wagered ? (100 * game.paid / game.wagered).toFixed(1) + '%' : '—'}</p>
    </div>
    {admin ? <form className="space-y-3" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      setMessage('');
      try {
        const updated = await apiRequest<Game>('/games/management/' + game.id, {
          method: 'PATCH', body: JSON.stringify({ minBet: Number(min), maxBet: Number(max), isActive: active }),
        });
        saved(updated);
        setMessage('Cambios guardados');
      } catch (e: any) { setMessage(e.message); }
      finally { setBusy(false); }
    }}>
      <div className="grid grid-cols-2 gap-3">
        <TouchInput required disabled={busy} type="number" min=".01" step=".01" max="1000" label="Mínimo" value={min} onValue={setMin} />
        <TouchInput required disabled={busy} type="number" min={min || '.01'} step=".01" max="1000" label="Máximo" value={max} onValue={setMax} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-h-12 items-center gap-3"><input className="size-5" type="checkbox" checked={active}
          disabled={busy} onChange={event => setActive(event.target.checked)} /> Aceptar apuestas</label>
        <Button disabled={busy}>Guardar</Button>
      </div>
      {message && <p role="status">{message}</p>}
    </form> : <p>Límites · {game.minBet} a {game.maxBet}</p>}
  </Card>;
}

export function Games() {
  const [rows, setRows] = useState<Summary[]>([]);
  const [error, setError] = useState('');
  const [version, refresh] = useState(0);
  useEffect(() => {
    let current = true;
    setError('');
    apiRequest<Summary[]>('/games/management').then(result => { if (current) setRows(result); })
      .catch(e => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [version]);
  return <section className="space-y-5">
    <div className="flex items-center justify-between gap-4">
      <h1 className="font-display text-3xl font-bold">Juegos</h1>
      <Button onClick={() => refresh(v => v + 1)}>Actualizar cifras</Button>
    </div>
    <p className="text-gray-300">Créditos demo de partidas finalizadas desde el inicio. El retorno es el porcentaje pagado sobre lo apostado. Pausar permite terminar las rondas abiertas.</p>
    {error && <p role="alert">{error}</p>}
    <div className="grid gap-5 xl:grid-cols-2">
      {rows.map(game => <GameCard key={game.id} game={game}
        saved={item => setRows(all => all.map(row => row.id === item.id ? { ...row, ...item } : row))} />)}
    </div>
  </section>;
}
