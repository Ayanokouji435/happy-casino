import { ClassicHeading, gameTheme, RouletteWheel } from './GameArt';
import { useLimits } from './use-limits';
import { useEffect, useRef, useState } from 'react';
import { Button, Card, TouchInput, colors, spacing } from '@happy-casino/ui';
import { gamesApi, walletApi, type PlayInput, type RoundResponse } from '@happy-casino/shared';
import { useAuthStore, invalidateBalance, refreshBalance } from '../../store/auth.store';
import { usePendingCommand } from '../../store/use-pending-command';
import { isQuarantined } from '../../store/pending-command';
import { useGameSession } from './use-game-session';

export function SimpleGame({ gameId }: { gameId: 'slots' | 'roulette' }) {
  const { session, current } = useGameSession();
  const { pending, ready, storageError, load, prepare, finish } = usePendingCommand<PlayInput>(`casino:${session?.userId}:${gameId}:pending`, current);
  const limits = useLimits(gameId);
  const [amount, setAmount] = useState('10');
  const [color, setColor] = useState<'red'|'black'>('red');
  const [result, setResult] = useState<RoundResponse | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const roulette = gameId === 'roulette', shownColor = pending?.color ?? color;
  useEffect(() => { void refreshBalance(session).catch(error => { if (current()) setMessage(error.message); }); }, []);
  const spin = async (resolve = false) => {
    if (!current() || busy.current || !ready || (resolve && !pending)) return;
    const bet = Number(amount), user = useAuthStore.getState().user;
    if (!pending && (!user || !Number.isFinite(bet) || !limits.valid(bet) || bet > user.balance)) { setMessage('Monto inválido o saldo insuficiente'); return; }
    const candidate = pending ?? { gameId, amount: bet, requestId: crypto.randomUUID(), ...(roulette ? { color } : {}) };
    busy.current = true; setLoading(true); setMessage('');
    try {
      const request = await prepare(candidate, resolve); if (!request || !current()) return;
      invalidateBalance(session);
      let response: RoundResponse | null;
      if (resolve) {
        const settled = await walletApi.resolveCommand(request.requestId); if (!current()) return;
        if (!['cancelled','completed'].includes(settled.state)) throw new Error('Resolución no concluyente');
        response = settled.state === 'completed' ? settled.response as RoundResponse : null;
      } else response = await gamesApi.placeBet(request);
      if (!current()) return;
      const wallet = await refreshBalance(session); if (!current()) return;
      if (!wallet && useAuthStore.getState().balanceStatus !== 'current') throw new Error('Saldo actual pendiente de actualización');
      if (response) { if (response.gameId !== gameId) throw new Error('La resolución no corresponde a este juego'); setResult(response); }
      setMessage(!response ? 'Cancelación confirmada: ningún envío tardío puede ejecutar esta apuesta.' : response.payout ? `¡Ganaste ${response.payout} créditos!` : roulette && response.result.number === 0 ? 'Salió 0, verde. Pierdes.' : 'Intenta de nuevo');
      await finish(request.requestId);
    } catch (error: any) { if (current()) setMessage((error.message || 'Error de conexión') + '. Conserva la misma operación; si expiró la sesión, reautentica la misma cuenta. Puedes recuperarla o resolverla sin nueva ejecución.'); }
    finally { if (current()) { busy.current = false; setLoading(false); } }
  };
  return <div>
    <ClassicHeading id={gameId} title={roulette ? 'Ruleta' : 'Tragaperras'} />
    <p>{roulette ? 'Demostración: rojo impar, negro par, cero verde. Color ganador paga 2×' : 'Créditos de demostración · tres símbolos iguales pagan 5×'} · {limits.label}</p>
    <Card className="classic-panel" style={{ marginTop: spacing.lg }}>
      <div key={result?.roundId} className="classic-board" style={gameTheme(gameId)}>
        {roulette ? <><RouletteWheel number={result?.result.number} /><span className="roulette-pocket" style={{ backgroundColor: result?.result.color === 'red' ? '#a01c37' :
          result?.result.color === 'black' ? '#121623' : '#126352' }}>{result?.result.number ?? '—'}</span></> :
          (result?.result.reels ?? ['·','·','·']).map((symbol,index) => <span className="reel" key={index}>{symbol}</span>)}
      </div>
      {!ready && <p role="status">Comprobando almacenamiento durable. No se enviarán apuestas hasta recuperarlo.</p>}
      {storageError && <div role="alert">{storageError}<Button onClick={() => load()}>Volver a cargar pendientes</Button></div>}
      {pending && isQuarantined(pending) && <p>Registro inválido en cuarentena ({pending.requestId}); solo puede resolverse sin nueva ejecución.</p>}
      {pending && !isQuarantined(pending) && <p>Operación pendiente: {pending.amount} créditos {roulette ? `al ${pending.color === 'black' ? 'NEGRO' : 'ROJO'}` : 'en Slots'}. Recuperar confirma exactamente esta apuesta si todavía no fue recibida. Resolver sin nueva ejecución recupera un resultado ya confirmado o cancela atómicamente la operación; no revierte una apuesta ya ejecutada.</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing.md, alignItems: 'flex-end', justifyContent: 'center' }}>
        <TouchInput label="Apuesta" type="number" min={limits.min} max={limits.max} step="0.01" value={pending ? isQuarantined(pending) ? '' : String(pending.amount) : amount} onValue={setAmount} disabled={loading || !!pending || !ready} style={{ width: 140 }} />
        {roulette && (['red','black'] as const).map(value => <button key={value} disabled={loading || !!pending || !ready} aria-pressed={shownColor === value} onClick={() => setColor(value)} style={{ background: value === 'red' ? '#dc2626' : '#000', color: '#fff', border: shownColor === value ? '3px solid gold' : '1px solid #333', padding: 12 }}>{value === 'red' ? 'ROJO' : 'NEGRO'}</button>)}
        {!isQuarantined(pending) && <Button onClick={() => spin()} disabled={loading || !ready}>{loading ? 'Girando...' : pending ? 'Recuperar apuesta pendiente' : 'Girar'}</Button>}
        {pending && <Button onClick={() => spin(true)} disabled={loading || !ready}>Resolver pendiente sin nueva ejecución</Button>}
      </div>
      <p role="status" style={{ textAlign: 'center', color: colors.text }}>{message}</p>
    </Card>
  </div>;
}
