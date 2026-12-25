import { ClassicHeading } from './GameArt';
import { useLimits } from './use-limits';
import { useEffect, useRef, useState } from 'react';
import { Button, Card, TouchInput, colors, spacing } from '@happy-casino/ui';
import { useAuthStore, invalidateBalance, refreshBalance } from '../../store/auth.store';
import { usePendingCommand } from '../../store/use-pending-command';
import { pendingId, isQuarantined } from '../../store/pending-command';
import { useGameSession } from './use-game-session';
import { gamesApi, walletApi, type PlayingCard, type PlayInput, type BlackjackAction, type RoundResponse } from '@happy-casino/shared';

type Pending = { kind: 'start'; input: PlayInput } | { kind: 'action'; roundId: string; input: BlackjackAction };
const CardView = ({ card }: { card: PlayingCard }) => <div className="blackjack-card" style={{ width: 70, height: 100, borderRadius: 8, background: '#fff', color: card.suit === '♥' || card.suit === '♦' ? '#dc2626' : '#000', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 700 }}><div>{card.rank}</div><div>{card.suit}</div></div>;
export function Blackjack() {
  const identity = useAuthStore(state => `${state.sessionGeneration}:${state.user?.id ?? ''}`);
  return <BlackjackSession key={identity} />;
}
function BlackjackSession() {
  const { session, current } = useGameSession();
  const { pending, ready, storageError, load, prepare, finish } = usePendingCommand<Pending>(`casino:${session?.userId}:blackjack:pending`, current);
  const limits = useLimits('blackjack');
  const [amount, setAmount] = useState('10');
  const [round, setRound] = useState<RoundResponse | null>(null);
  const [otherActive, setOtherActive] = useState<RoundResponse | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const busy = useRef(false), viewRead = useRef(0);
  const versions = useRef(new Map<string, number>());
  const apply = (response: RoundResponse) => {
    if (response.version < (versions.current.get(response.roundId) ?? -1)) throw new Error('Lectura de ronda antigua; actualiza antes de actuar');
    versions.current.set(response.roundId, response.version);
    setRound(response);
    setMessage(response.status === 'playing' ? '' : response.payout === response.amount ? 'Empate' : response.payout ? `¡Ganaste ${response.payout} créditos!` : 'Perdiste');
  };
  const reconcile = async (roundId: string | null, sequence: number) => {
    if (!current()) return false;
    const latest = roundId ? await gamesApi.getRound(roundId) : await gamesApi.activeBlackjack();
    if (!current() || sequence !== viewRead.current) return false;
    const active = roundId ? await gamesApi.activeBlackjack() : latest;
    if (!current() || sequence !== viewRead.current) return false;
    const wallet = await refreshBalance(session);
    if (!current() || sequence !== viewRead.current) return false;
    if (!wallet && useAuthStore.getState().balanceStatus !== 'current') throw new Error('Saldo actual pendiente de actualización');
    if (roundId && (!latest || latest.roundId !== roundId)) throw new Error('La lectura no corresponde a la ronda recuperada');
    if (latest) apply(latest); else setRound(null);
    setOtherActive(active && active.roundId !== latest?.roundId ? active : null);
    return true;
  };
  const run = async (operation: Pending, resolve = false) => {
    if (!current() || busy.current || !ready) return;
    busy.current = true; setLoading(true); setMessage('');
    const sequence = ++viewRead.current;
    try {
      const request = await prepare(pending ?? operation, resolve); if (!request || !current()) return;
      invalidateBalance(session);
      let response: RoundResponse | null;
      if (resolve) {
        const settled = await walletApi.resolveCommand(pendingId(request)); if (!current()) return;
        if (!['completed','cancelled'].includes(settled.state)) throw new Error('Resolución no concluyente');
        response = settled.state === 'completed' ? settled.response as RoundResponse : null;
      } else response = request.kind === 'start' ? await gamesApi.placeBet(request.input) : await gamesApi.act(request.roundId, request.input);
      if (!current()) return;
      if (response && response.gameId !== 'blackjack') throw new Error('La resolución no corresponde a Blackjack');
      // A replay's result is immutable; its state/version is NOT the current round.
      const id = response?.roundId ?? (request.kind === 'action' ? request.roundId : null);
      if (!await reconcile(id, sequence) || !current()) return;
      await finish(pendingId(request));
      if (current() && resolve && !response) setMessage('Cancelación confirmada: ningún envío tardío ejecutará esta operación.');
    } catch (error: any) { if (current()) setMessage((error.message || 'Error de conexión') + '. Conserva la misma operación. Reautentica la misma cuenta si expiró la sesión, o resuelve sin nueva ejecución.'); }
    finally { if (current() && sequence === viewRead.current) { busy.current = false; setLoading(false); } }
  };
  useEffect(() => {
    if (!current() || !ready) return;
    const sequence = ++viewRead.current; busy.current = true; setLoading(true);
    void reconcile(pending?.kind === 'action' ? pending.roundId : null, sequence)
      .catch(error => { if (current() && sequence === viewRead.current) setMessage(error.message); })
      .finally(() => { if (current() && sequence === viewRead.current) { busy.current = false; setLoading(false); } });
    return () => { viewRead.current++; };
  }, [ready]);
  const start = async () => {
    if (pending) return;
    const bet = Number(amount), user = useAuthStore.getState().user;
    if (!user || !Number.isFinite(bet) || !limits.valid(bet) || bet > user.balance) { setMessage('Comprueba el saldo y los límites'); return; }
    return run({ kind: 'start', input: { gameId: 'blackjack', amount: bet, requestId: crypto.randomUUID() } });
  };
  const act = async (action: 'hit'|'stand') => { if (round && !pending) return run({ kind: 'action', roundId: round.roundId, input: { action, version: round.version, requestId: crypto.randomUUID() } }); };
  const showActive = async () => {
    if (!current() || busy.current || pending || !otherActive) return;
    const sequence = ++viewRead.current; busy.current = true; setLoading(true);
    try { await reconcile(otherActive.roundId, sequence); } catch (error: any) { if (current()) setMessage(error.message); }
    finally { if (current() && sequence === viewRead.current) { busy.current = false; setLoading(false); } }
  };
  return <div>
    <ClassicHeading id={'blackjack'} title={'Blackjack'} />
    <p>Créditos de demostración · {limits.label} · victoria 2×, empate devuelve apuesta · dealer se planta en 17.</p>
    <Card className="classic-panel blackjack-felt" style={{ marginTop: spacing.lg }}>
      {!ready && <p role="status">Comprobando almacenamiento durable antes de habilitar apuestas.</p>}
      {storageError && <div role="alert">{storageError}<Button onClick={() => load()}>Volver a cargar pendientes</Button></div>}
      {round && <p>Ronda consultada: {round.roundId} · versión {round.version} · {round.status}</p>}
      {otherActive && <p>Existe otra ronda activa: {otherActive.roundId}. No es la ronda recuperada.<Button onClick={showActive} disabled={loading || !!pending}>Ver ronda activa actual</Button></p>}
      <div style={{ marginBottom: spacing.lg }}><div style={{ color: colors.textMuted }}>Banca {round?.status === 'done' ? `(${round.result.dealerScore})` : '(carta oculta)'}</div><div className="blackjack-hand" style={{ display: 'flex', gap: spacing.sm, marginTop: spacing.sm, minHeight: 100 }}>{round?.result.dealer?.map((card,index) => <CardView key={index} card={card} />)}{round?.status === 'playing' && <div aria-label="Carta oculta">🂠</div>}</div></div>
      <div style={{ marginBottom: spacing.lg }}><div style={{ color: colors.textMuted }}>Tú {round ? `(${round.result.playerScore})` : ''}</div><div className="blackjack-hand" style={{ display: 'flex', gap: spacing.sm, marginTop: spacing.sm, minHeight: 100 }}>{round?.result.player?.map((card,index) => <CardView key={index} card={card} />)}</div></div>
      {!round && <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.md, alignItems: 'flex-end' }}><TouchInput label="Apuesta" type="number" min={limits.min} max={limits.max} step="0.01" value={pending?.kind === 'start' ? String(pending.input.amount) : amount} onValue={setAmount} disabled={loading || !!pending || !ready} style={{ width: 140 }} /><Button onClick={start} disabled={loading || !!pending || !ready}>Repartir</Button></div>}
      {round?.status === 'playing' && <div style={{ display: 'flex', gap: spacing.md }}><Button onClick={() => act('hit')} disabled={loading || !!pending || !ready}>Pedir</Button><Button onClick={() => act('stand')} variant="secondary" disabled={loading || !!pending || !ready}>Quedarse</Button></div>}
      {round?.status === 'done' && !otherActive && <Button onClick={() => { setRound(null); setMessage(''); }} disabled={loading || !!pending || !ready}>Nueva partida</Button>}
      {pending && isQuarantined(pending) && <p>Registro inválido en cuarentena ({pendingId(pending)}); solo puede resolverse sin nueva ejecución.</p>}
      {pending && !isQuarantined(pending) && <p>Operación pendiente: {pending.kind === 'start' ? `repartir con ${pending.input.amount} créditos` : `${pending.input.action === 'hit' ? 'Pedir' : 'Quedarse'} en ronda ${pending.roundId}, versión ${pending.input.version}`}. Recuperar ejecutará exactamente esto si antes no llegó. Resolver no revierte lo ya ejecutado y cancela atómicamente lo no ejecutado.</p>}
      {pending && !isQuarantined(pending) && <Button onClick={() => run(pending)} disabled={loading || !ready}>Reintentar operación</Button>}
      {pending && <Button onClick={() => run(pending,true)} disabled={loading || !ready}>Resolver pendiente sin nueva ejecución</Button>}
      <p role="status" style={{ color: colors.text }}>{message}</p>
    </Card>
  </div>;
}
