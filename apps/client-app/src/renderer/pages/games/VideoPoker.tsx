import { ClassicHeading } from './GameArt';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, gamesApi, VIDEO_POKER_PAYOUTS, walletApi } from '@happy-casino/shared';
import { Button, Card, TouchInput } from '@happy-casino/ui';
import { invalidateBalance, refreshBalance, useAuthStore } from '../../store/auth.store';
import { creditCents, formatCredits } from '../../store/demo-bet';
import { pendingId } from '../../store/pending-command';
import { usePendingCommand } from '../../store/use-pending-command';
import {
  checkVideoPokerResponse, checkVideoPokerTransition, handNames, parseVideoPokerRound,
  sameVideoPokerPending, suitNames, videoPokerKey,
} from '../../store/video-poker';
import type { VideoPokerCommand, VideoPokerPending, VideoPokerRound } from '../../store/video-poker';
import { useGameSession } from './use-game-session';

type Availability = { state: 'checking' | 'inactive' | 'error' } | { state: 'active'; min: number; max: number };
const catalogMessages = {
  checking: 'Consultando disponibilidad y límites.',
  inactive: 'El reparto está desactivado. Puedes completar tu mano en curso.',
  error: 'No se pudo verificar el catálogo. Puedes completar tu mano en curso.',
};
const rankNames: Record<string, string> = { A: 'as', J: 'jota', Q: 'reina', K: 'rey' };
const errorText = (error: unknown) => error instanceof Error ? error.message : 'No se pudo confirmar la operación';

export function VideoPoker() {
  const identity = useAuthStore(state => `${state.sessionGeneration}:${state.user?.id ?? ''}`);
  return <VideoPokerSession key={identity} />;
}

function VideoPokerSession() {
  const { session, current } = useGameSession();
  const { pending, ready, storageError, load, prepare, finish } =
    usePendingCommand<VideoPokerPending>(videoPokerKey(session?.userId), current);
  const balance = useAuthStore(state => state.user?.balance);
  const balanceStatus = useAuthStore(state => state.balanceStatus);
  const [availability, setAvailability] = useState<Availability>({ state: 'checking' });
  const [boardReady, setBoardReady] = useState(false);
  const [round, setRound] = useState<VideoPokerRound | null>(null);
  const [active, setActive] = useState<VideoPokerRound | null>(null);
  const [amount, setAmount] = useState('10');
  const [selection, setSelection] = useState<{ roundId: string; indices: number[] } | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const boardRead = useRef(0);
  const catalogRead = useRef(0);
  const seen = useRef(new Map<string, VideoPokerRound>());
  const locked = pending && !('quarantined' in pending) ? pending : null;
  const held = selection && selection.roundId === round?.roundId ? selection.indices : [];
  const stake = creditCents(Number(amount));
  const availableCents = creditCents(balance);
  const inLimits = (limits: Availability) =>
    limits.state === 'active' && stake !== null && stake >= limits.min && stake <= limits.max;
  const canDeal = boardReady && !active && inLimits(availability) && balanceStatus === 'current' &&
    stake !== null && availableCents !== null && stake <= availableCents;
  const blocked = loading || !ready;
  const canDraw = boardReady && !blocked && !pending && round?.status === 'playing' && round.roundId === active?.roundId;
  const differentActive = active?.roundId !== round?.roundId ? active : null;

  async function checkCatalog() {
    if (!current()) return null;
    const sequence = ++catalogRead.current;
    setAvailability({ state: 'checking' });
    let next: Availability;
    try {
      const game = await gamesApi.getById('videopoker');
      if (game?.id !== 'videopoker' || game.type !== 'VIDEOPOKER' || typeof game.isActive !== 'boolean') throw new Error();
      const min = creditCents(game.minBet);
      const max = creditCents(game.maxBet);
      next = !game.isActive ? { state: 'inactive' }
        : min && max !== null && max >= min ? { state: 'active', min, max } : { state: 'error' };
    } catch (error) {
      next = { state: error instanceof ApiError && error.status === 404 ? 'inactive' : 'error' };
    }
    if (!current() || sequence !== catalogRead.current) return null;
    setAvailability(next);
    return next;
  }

  async function readBoard(sequence: number, expectedId?: string, response?: VideoPokerRound, command?: VideoPokerCommand) {
    const isLatest = () => current() && sequence === boardRead.current;
    if (!isLatest()) return false;
    const latest = expectedId ? parseVideoPokerRound(await gamesApi.getRound(expectedId)) : null;
    if (!isLatest()) return false;
    const rawActive = await gamesApi.activeVideoPoker();
    if (!isLatest()) return false;
    const nextActive = rawActive === null ? null : parseVideoPokerRound(rawActive);
    if (nextActive && nextActive.status !== 'playing') throw new Error('La lectura activa devolvió una ronda liquidada');
    if (expectedId && latest?.roundId !== expectedId) throw new Error('La lectura devolvió otra ronda');
    if (latest && (latest.status === 'playing') !== (latest.roundId === nextActive?.roundId)) {
      throw new Error('El estado de la ronda cambió durante la consulta. Actualiza la mesa');
    }
    if (latest && nextActive?.roundId === latest.roundId) checkVideoPokerTransition(latest, nextActive);
    if (latest && response) checkVideoPokerTransition(response, latest);
    if (command?.kind === 'action' && latest) {
      checkVideoPokerTransition({
        roundId: command.roundId, amount: command.before.amount, status: 'playing', version: 0,
        payout: 0, result: { cards: command.before.cards },
      }, latest);
    }
    const selected = latest ?? nextActive;
    for (const entry of [selected, nextActive]) {
      if (!entry) continue;
      const previous = seen.current.get(entry.roundId);
      if (previous) checkVideoPokerTransition(previous, entry);
    }
    for (const entry of [selected, nextActive]) {
      if (entry) seen.current.set(entry.roundId, entry);
    }
    setRound(selected);
    setActive(nextActive);
    setSelection(previous => previous?.roundId === selected?.roundId ? previous : null);
    setBoardReady(true);

    const wallet = await refreshBalance(session, value =>
      !!value && value.userId === session?.userId && creditCents(value.balance) !== null);
    if (!isLatest()) return false;
    if (!wallet) throw new Error('No se pudo confirmar el saldo actual');
    return true;
  }

  async function refreshTable(expectedId?: string, reloadPending = false) {
    if (!current() || busy.current) return;
    const sequence = ++boardRead.current;
    busy.current = true;
    setLoading(true);
    setBoardReady(false);
    setMessage('');
    try {
      const stored = reloadPending ? await load() : pending;
      const operation = stored && !('quarantined' in stored) ? stored : undefined;
      await readBoard(sequence, expectedId ?? (operation?.kind === 'action' ? operation.roundId : undefined),
        undefined, operation);
    } catch (error) {
      if (current() && sequence === boardRead.current) setMessage(errorText(error));
    } finally {
      if (current() && sequence === boardRead.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    void checkCatalog();
    return () => { catalogRead.current++; };
  }, []);
  useEffect(() => () => { boardRead.current++; busy.current = false; }, []);
  useEffect(() => {
    if (!ready) return;
    void refreshTable();
  }, [ready]);

  async function run(candidate: VideoPokerPending, recovery: 'new' | 'retry' | 'resolve') {
    if (!current() || busy.current || !ready) return;
    busy.current = true;
    const sequence = ++boardRead.current;
    const isLatest = () => current() && sequence === boardRead.current;
    setLoading(true);
    setMessage('');
    try {
      const start = 'kind' in candidate && candidate.kind === 'start';
      if (start && recovery === 'new') {
        const limits = await checkCatalog();
        if (!isLatest() || limits?.state !== 'active') return;
        if (!inLimits(limits)) {
          setMessage('Los límites cambiaron. Ajusta la apuesta al rango mostrado.');
          return;
        }
      }
      const request = await prepare(candidate, recovery === 'resolve', recovery !== 'new');
      if (!request || !isLatest()) return;
      if (!sameVideoPokerPending(candidate, request)) {
        throw new Error('Cambió el contenido del pendiente. Revisa los datos mostrados');
      }
      const command = 'quarantined' in request ? undefined : request;
      const id = pendingId(request);
      setBoardReady(false);
      invalidateBalance(session);
      let response: VideoPokerRound | undefined;
      if (recovery === 'resolve') {
        const settled = await walletApi.resolveCommand(id);
        if (!isLatest()) return;
        if (settled?.state === 'completed') {
          if (!command) throw new Error('Hay un resultado para este ID, pero faltan los datos locales para verificarlo');
          response = parseVideoPokerRound(settled.response);
        } else if (settled?.state !== 'cancelled' || settled.response !== undefined) {
          throw new Error('El servidor devolvió una resolución incompatible');
        }
      } else if (command) {
        const result = command.kind === 'start' ? await gamesApi.placeBet(command.input)
          : await gamesApi.act(command.roundId, command.input);
        if (!isLatest()) return;
        response = parseVideoPokerRound(result);
      } else {
        throw new Error('Este pendiente solo se puede resolver por ID');
      }
      if (response && command) checkVideoPokerResponse(response, command);
      const exactId = response?.roundId ?? (command?.kind === 'action' ? command.roundId : undefined);
      if (!await readBoard(sequence, exactId, response, command) || !isLatest()) return;
      await finish(id, stored => isLatest() && sameVideoPokerPending(request, stored));
      if (!isLatest()) return;
      if (!response) setMessage('Operación cancelada. El saldo está actualizado.');
    } catch (error) {
      if (isLatest()) {
        setMessage(`${errorText(error)}. Revisa cualquier pendiente antes de recuperarlo o resolverlo.`);
        await load();
      }
    } finally {
      if (isLatest()) {
        busy.current = false;
        setLoading(false);
      }
    }
  }

  function deal() {
    if (!canDeal || pending || stake === null) return;
    void run({ kind: 'start', input: { gameId: 'videopoker', amount: stake / 100, requestId: crypto.randomUUID() } }, 'new');
  }

  function draw() {
    if (!canDraw || !round) return;
    void run({
      kind: 'action', roundId: round.roundId,
      input: { action: 'draw', version: round.version, holdIndices: held, requestId: crypto.randomUUID() },
      before: { amount: round.amount, cards: round.result.cards },
    }, 'new');
  }

  function toggleHold(index: number) {
    if (!round || !canDraw) return;
    setSelection(previous => {
      const indices = previous?.roundId === round.roundId ? previous.indices : [];
      return { roundId: round.roundId, indices: indices.includes(index) ? indices.filter(item => item !== index)
        : [...indices, index].sort((a, b) => a - b) };
    });
  }

  const shownHeld = locked?.kind === 'action' && locked.roundId === round?.roundId ? locked.input.holdIndices : held;
  const drawLabel = held.length === 5 ? 'Confirmar mano sin cambios'
    : held.length === 4 ? 'Confirmar cambio de 1 carta' : `Confirmar cambio de ${5 - held.length} cartas`;

  return (
    <div className="mx-auto max-h-[calc(100dvh-4rem)] max-w-5xl overflow-y-auto p-2 sm:p-6">
      <Link to="/lobby" className="text-sm text-casino-gold-light underline">Volver al lobby</Link>
      <ClassicHeading id={'videopoker'} title={'Videopóquer · Jotas o mejor'} />
      <p className="mb-5 mt-2 text-gray-300">Recibe cinco cartas y elige cuáles conservar. Puedes cambiar las demás una sola vez con la misma baraja, sin otra apuesta.</p>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <Card className="space-y-5 p-3 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p aria-live="polite" className="text-sm text-gray-300">{availability.state === 'active'
              ? `Apuesta de ${formatCredits(availability.min / 100)} a ${formatCredits(availability.max / 100)} créditos demo.`
              : catalogMessages[availability.state]}</p>
            <Button size="sm" variant="secondary" disabled={blocked} onClick={() => {
              void checkCatalog();
              void refreshTable(undefined, true);
            }}>Actualizar mesa</Button>
          </div>
          {balanceStatus === 'current' && availableCents !== null &&
            <p className="text-sm text-gray-300">Saldo disponible · {formatCredits(availableCents / 100)} créditos demo</p>}
          {!ready && !storageError && <p role="status">Comprobando si hay una operación pendiente…</p>}
          {storageError && <div className="space-y-2">
            <p role="alert">{storageError}</p>
            <Button variant="secondary" disabled={loading} onClick={() => void load()}>Volver a cargar pendientes</Button>
          </div>}
          {pending && <section aria-labelledby="vp-pending" className="space-y-2 rounded-xl border border-casino-gold/50 p-3">
            <h2 id="vp-pending" className="font-semibold text-casino-gold-light">Operación pendiente</h2>
            {locked?.kind === 'start' && <p>Reparto por {formatCredits(locked.input.amount)} créditos demo.</p>}
            {locked?.kind === 'action' && <p>Cambio guardado · {locked.input.holdIndices.length
              ? `Conservar cartas ${locked.input.holdIndices.map(index => index + 1).join(', ')}`
              : 'Cambiar las cinco cartas'}.</p>}
            {!locked && <p className="break-all">Datos locales dañados. Puedes solicitar la cancelación por el ID {pendingId(pending)}.</p>}
            {locked && <p className="text-sm text-gray-300">Recuperar reenvía la operación original con la misma selección y el mismo ID.</p>}
            <p className="text-sm text-gray-300">Resolver sin ejecutar consulta el resultado registrado o cancela la operación si sigue sin ejecutarse.</p>
            <div className="flex flex-wrap gap-2">
              {locked && <Button disabled={blocked}
                onClick={() => void run(locked, 'retry')}>Recuperar operación</Button>}
              <Button variant="secondary" disabled={blocked} onClick={() => void run(pending, 'resolve')}>
                {locked ? 'Resolver sin ejecutar' : 'Solicitar cancelación por ID'}
              </Button>
            </div>
          </section>}

          {differentActive && <div className="flex flex-wrap items-center gap-2">
            <p>Hay otra mano activa.</p>
            <Button size="sm" variant="secondary" disabled={blocked || !!pending}
              onClick={() => void refreshTable(differentActive.roundId)}>Ver mano activa</Button>
          </div>}

          {round && <section className="space-y-3" aria-labelledby="vp-hand">
            <h2 id="vp-hand" className="text-lg font-semibold">{round.status === 'done' ? 'Mano final' : 'Tu mano'}</h2>
            <p className="text-sm text-gray-300">Apuesta · {formatCredits(round.amount)} créditos demo</p>
            <ul className="vp-hand grid grid-cols-5 gap-1.5 sm:gap-2">
              {round.result.cards.map((card, index) => {
                const label = `${rankNames[card.rank] ?? card.rank} de ${suitNames[card.suit]}`;
                const picked = shownHeld.includes(index);
                const face = <span aria-hidden="true" className="flex flex-col items-center text-lg font-bold leading-tight sm:text-2xl">
                  <span>{card.rank}</span><span>{card.suit}</span>
                </span>;
                const style = `flex min-h-16 w-full flex-col items-center justify-center rounded-lg border-2 bg-white py-2 sm:min-h-24 ${card.suit === '♥' || card.suit === '♦' ? 'text-red-700' : 'text-slate-900'}`;
                return <li key={index} className="min-w-0">
                  {round.status === 'playing' ?
                    <button type="button" aria-label={`Conservar carta ${index + 1}, ${label}`}
                      aria-pressed={picked} disabled={!canDraw} onClick={() => toggleHold(index)}
                      className={`${style} ${picked ? 'border-yellow-500 ring-1 ring-yellow-400' : 'border-transparent'} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 enabled:cursor-pointer`}>
                      {face}<span aria-hidden="true" className="mt-1 text-sm text-slate-900">{picked ? '✓' : '·'}</span>
                    </button>
                    : <div className={`${style} border-transparent`}>{face}<span className="sr-only">{label}</span></div>}
                </li>;
              })}
            </ul>
            {round.status === 'playing' && <>
              <p aria-live="polite" className="text-sm text-gray-300">{shownHeld.length} de 5 cartas seleccionadas para conservar.</p>
              {!pending && <Button disabled={!canDraw} onClick={draw}>{drawLabel}</Button>}
            </>}
            {round.status === 'done' && <p role="status" className="font-semibold text-casino-gold-light">
              {handNames[round.result.hand]} · {round.result.hand === 'jacks_or_better'
                ? `Recuperas tu apuesta de ${formatCredits(round.payout)} créditos demo`
                : `Premio bruto de ${formatCredits(round.payout)} créditos demo`}
            </p>}
          </section>}

          {!active && round?.status !== 'playing' && !pending && <div className="flex flex-wrap items-end gap-3">
            <TouchInput id="video-poker-stake" label="Apuesta en créditos demo" type="number" inputMode="decimal" step="0.01"
              min={availability.state === 'active' ? availability.min / 100 : undefined}
              max={availability.state === 'active' ? availability.max / 100 : undefined} value={amount}
              disabled={blocked || availability.state !== 'active'} onValue={setAmount} />
            <Button disabled={blocked || !canDeal} onClick={deal}>Repartir cinco cartas</Button>
            {availability.state === 'active' && !inLimits(availability) &&
              <p className="w-full text-sm text-gray-300">Introduce una apuesta válida en centésimas, dentro del rango.</p>}
            {stake !== null && balanceStatus === 'current' && availableCents !== null && stake > availableCents &&
              <p className="w-full text-sm text-gray-300">Saldo insuficiente.</p>}
          </div>}
          <div role="status">
            {loading && <p>Consultando la mesa y confirmando el saldo…</p>}
            {message && <p>{message}</p>}
          </div>
        </Card>

        <Card className="p-3 sm:p-4">
          <table className="w-full text-left text-sm">
            <caption className="mb-3 text-left text-lg font-semibold">Tabla de premios</caption>
            <thead><tr className="text-gray-300"><th scope="col">Mano</th><th scope="col" className="text-right">Pago bruto</th></tr></thead>
            <tbody>{(Object.keys(handNames) as (keyof typeof handNames)[]).reverse().map(hand =>
              <tr key={hand} className="border-t border-white/10">
                <th scope="row" className="py-1.5 font-normal">{handNames[hand]}</th>
                <td className="text-right tabular-nums">{VIDEO_POKER_PAYOUTS[hand]}×</td>
              </tr>)}</tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
