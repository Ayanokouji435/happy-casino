import { ClassicHeading, Die } from './GameArt';
import { useEffect, useRef, useState } from 'react';
import { ApiError, gamesApi, walletApi } from '@happy-casino/shared';
import type { DicePick } from '@happy-casino/shared';
import { Button, Card, TouchInput } from '@happy-casino/ui';
import { invalidateBalance, refreshBalance, useAuthStore } from '../../store/auth.store';
import { creditCents, demoBetKey, dicePickLabel, formatCredits, isNumberSet } from '../../store/demo-bet';
import type { DemoBet, DemoGameId } from '../../store/demo-bet';
import { usePendingCommand } from '../../store/use-pending-command';
import { useGameSession } from './use-game-session';
import { parseDemoResult } from './demo-result';

type PendingBet = DemoBet | { quarantined: true; requestId: string };
type Availability =
  | { state: 'checking' | 'inactive' | 'error' }
  | { state: 'active'; min: number; max: number };

const gameRules = {
  dice: 'Se lanzan dos dados. Bajo gana con una suma de 2 a 6 y Alto con una suma de 8 a 12. Si sale 7, pierdes con cualquier elección. Un acierto paga 2× la apuesta.',
  keno: 'Elige tres números distintos del 1 al 10. Se sortean tres números. Dos aciertos pagan 4× la apuesta y tres pagan 25×. Con cero o un acierto, pierdes.',
};
const catalogMessage = {
  checking: 'Consultando disponibilidad y límites.',
  inactive: 'El juego no está disponible para nuevas apuestas.',
  error: 'No se pudo verificar el juego. Las nuevas apuestas están bloqueadas.',
};

function sameBet(left: DemoBet, right: DemoBet) {
  if (left.amount !== right.amount || left.gameId !== right.gameId) return false;
  return left.gameId === 'dice'
    ? right.gameId === 'dice' && left.pick === right.pick
    : right.gameId === 'keno' && left.numbers.every((number, index) => number === right.numbers[index]);
}

export function DemoGame({ gameId }: { gameId: DemoGameId }) {
  const identity = useAuthStore(state => `${state.sessionGeneration}:${state.user?.id ?? ''}`);
  return <DemoGameSession key={`${gameId}:${identity}`} gameId={gameId} />;
}

function DemoGameSession({ gameId }: { gameId: DemoGameId }) {
  const { session, current } = useGameSession();
  const { pending, ready, storageError, load, prepare, finish } =
    usePendingCommand<PendingBet>(demoBetKey(session?.userId, gameId), current);
  const balance = useAuthStore(state => state.user?.balance);
  const balanceStatus = useAuthStore(state => state.balanceStatus);
  const [availability, setAvailability] = useState<Availability>({ state: 'checking' });
  const catalogRead = useRef(0);
  const [amount, setAmount] = useState('10');
  const [pick, setPick] = useState<DicePick | null>(null);
  const [numbers, setNumbers] = useState<number[]>([]);
  const [result, setResult] = useState<ReturnType<typeof parseDemoResult> | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);

  async function checkGame() {
    if (!current()) return null;
    const sequence = ++catalogRead.current;
    setAvailability({ state: 'checking' });
    let next: Availability;
    try {
      const game = await gamesApi.getById(gameId);
      if (game?.id !== gameId || typeof game.isActive !== 'boolean') throw new Error();
      const min = creditCents(game.minBet);
      const max = creditCents(game.maxBet);
      if (!game.isActive) next = { state: 'inactive' };
      else if (!min || max === null || max < min) next = { state: 'error' };
      else next = { state: 'active', min, max };
    } catch (error) {
      next = { state: error instanceof ApiError && error.status === 404 ? 'inactive' : 'error' };
    }
    if (!current() || sequence !== catalogRead.current) return null;
    setAvailability(next);
    return next;
  }

  async function checkBalance() {
    const wallet = await refreshBalance(session, value =>
      !!value && value.userId === session?.userId && creditCents(value.balance) !== null);
    if (!current()) return false;
    return !!wallet;
  }

  const updateBalance = () => {
    void checkBalance().catch(() => undefined);
  };
  useEffect(() => {
    if (!current()) return;
    void checkGame();
    updateBalance();
  }, []);

  const stake = creditCents(Number(amount));
  const validSelection = gameId === 'dice' ? pick !== null : isNumberSet(numbers);
  const balanceCents = creditCents(balance);
  const validAmount = availability.state === 'active' && stake !== null
    && stake >= availability.min && stake <= availability.max;
  const canPlay = validSelection && validAmount && balanceStatus === 'current'
    && balanceCents !== null && stake <= balanceCents;
  const locked = pending && !('quarantined' in pending) ? pending : null;
  const blocked = loading || !ready;
  const controlsDisabled = blocked || !!pending || availability.state !== 'active';
  const shownPick = locked?.gameId === 'dice' ? locked.pick : pending ? null : pick;
  const shownNumbers = locked?.gameId === 'keno' ? locked.numbers : pending ? [] : numbers;

  function toggleNumber(value: number) {
    setNumbers(previous => previous.includes(value) ? previous.filter(number => number !== value)
      : previous.length < 3 ? [...previous, value].sort((a, b) => a - b) : previous);
  }

  async function play(resolve = false) {
    if (!current() || busy.current || !ready || (resolve && !pending) ||
      (!resolve && ((pending && !locked) || (!pending && !canPlay)))) return;
    busy.current = true;
    setLoading(true);
    setMessage('');
    setResult(null);
    try {
      let candidate = pending;
      if (!candidate) {
        const settings = await checkGame();
        if (!current() || settings?.state !== 'active') return;
        if (stake === null || stake < settings.min || stake > settings.max) {
          setMessage('Los límites cambiaron. Ajusta el monto a los valores actuales.');
          return;
        }
        const common = { amount: stake / 100, requestId: crypto.randomUUID() };
        if (gameId === 'dice' && pick) candidate = { ...common, gameId, pick };
        else if (gameId === 'keno') candidate = { ...common, gameId, numbers };
        else return;
      }
      const request = await prepare(candidate, resolve, !!pending);
      if (!request || !current()) return;
      if (locked && ('quarantined' in request || !sameBet(locked, request))) {
        throw new Error('La apuesta pendiente cambió. Verifica el monto y la selección mostrados');
      }
      invalidateBalance(session);

      let nextResult: ReturnType<typeof parseDemoResult> | null;
      if (resolve) {
        const settled = await walletApi.resolveCommand(request.requestId);
        if (!current()) return;
        if (settled?.state === 'cancelled' && settled.response === undefined) nextResult = null;
        else if (settled?.state === 'completed') {
          nextResult = parseDemoResult(settled.response, gameId, locked ?? undefined);
        } else throw new Error('La resolución no es concluyente');
      } else {
        if ('quarantined' in request) throw new Error('El pendiente solo se puede resolver');
        const response = await gamesApi.placeBet(request);
        if (!current()) return;
        nextResult = parseDemoResult(response, gameId, request);
      }
      const reconciled = await checkBalance();
      if (!current()) return;
      if (!reconciled) throw new Error('No se pudo confirmar el saldo actual');
      await finish(request.requestId);
      if (!current()) return;
      setResult(nextResult);
      setMessage(nextResult
        ? nextResult.payout > 0 ? `Ganaste ${formatCredits(nextResult.payout)} créditos demo.` : 'Perdiste la apuesta.'
        : 'Apuesta cancelada sin ejecución. El saldo está actualizado.');
    } catch (error) {
      if (current()) {
        const detail = error instanceof Error ? error.message : 'No se pudo confirmar la operación';
        setMessage(`${detail}. Si hay un pendiente, revisa sus datos antes de recuperarlo o resolverlo.`);
        await load();
      }
    } finally {
      if (current()) {
        busy.current = false;
        setLoading(false);
      }
    }
  }

  return (
    <div className="mx-auto max-h-[calc(100dvh-4rem)] max-w-3xl overflow-y-auto">
      <ClassicHeading id={gameId} title={gameId === 'dice' ? 'Dados Alto/Bajo' : 'Keno'} />
      <p className="mb-6 text-gray-300">{gameRules[gameId]}</p>
      <Card className="space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <p aria-live="polite" className="text-gray-300">{availability.state === 'active'
            ? `Apuesta de ${formatCredits(availability.min / 100)} a ${formatCredits(availability.max / 100)} créditos demo, en centésimas.`
            : catalogMessage[availability.state]}</p>
          {(availability.state === 'inactive' || availability.state === 'error') &&
            <Button size="sm" variant="secondary" disabled={loading} onClick={() => void checkGame()}>Consultar de nuevo</Button>}
        </div>
        {balanceStatus === 'current' && balanceCents !== null &&
          <p className="text-sm text-gray-300">Saldo disponible: {formatCredits(balanceCents / 100)} créditos demo.</p>}
        {(balanceStatus === 'error' || balanceStatus === 'stale') && <div className="flex flex-wrap items-center gap-3">
          <p role="status">Saldo sin actualizar.</p>
          <Button size="sm" variant="secondary" disabled={loading} onClick={updateBalance}>Actualizar saldo</Button>
        </div>}
        {!ready && !storageError && <p role="status">Comprobando apuestas pendientes.</p>}
        {storageError && <div className="space-y-2">
          <p role="alert">{storageError}</p>
          <Button variant="secondary" onClick={() => void load()}>Volver a cargar pendientes</Button>
        </div>}
        {pending && <div className="space-y-2 rounded-xl border border-casino-gold/50 p-4">
          <h2 className="font-semibold text-casino-gold-light">Apuesta pendiente</h2>
          {locked ? <>
            <p>{formatCredits(locked.amount)} créditos demo · {locked.gameId === 'dice'
              ? dicePickLabel(locked.pick) : `Números ${locked.numbers.join(', ')}`}</p>
            <p className="text-sm text-gray-300">Recuperar puede ejecutar la apuesta original si el servidor aún no la registró.</p>
          </> : <p>Los datos guardados están dañados. Puedes consultar o cancelar la operación sin reenviarla.</p>}
          <p className="text-sm text-gray-300">Resolver sin ejecutar consulta el resultado ya registrado o cancela la operación si aún no se ejecutó.</p>
        </div>}
        <fieldset disabled={controlsDisabled} className="space-y-3">
          <legend className="mb-2 font-semibold">{gameId === 'dice' ? 'Elige Bajo o Alto' : 'Elige tres números'}</legend>
          <div className="flex flex-wrap gap-2">
            {gameId === 'dice' ? (['low', 'high'] as const).map(value =>
              <Button key={value} variant={shownPick === value ? 'primary' : 'secondary'}
                aria-pressed={shownPick === value} onClick={() => setPick(value)}>{dicePickLabel(value)}</Button>
            ) : Array.from({ length: 10 }, (_, index) => index + 1).map(value =>
              <Button key={value} size="sm" className="min-h-10 min-w-10"
                variant={shownNumbers.includes(value) ? 'primary' : 'secondary'}
                aria-pressed={shownNumbers.includes(value)}
                disabled={shownNumbers.length === 3 && !shownNumbers.includes(value)}
                onClick={() => toggleNumber(value)}>{value}</Button>
            )}
          </div>
          {gameId === 'keno' && <p className="text-sm text-gray-300" aria-live="polite">{shownNumbers.length} de 3 elegidos</p>}
          <TouchInput id={`${gameId}-stake`} label="Apuesta en créditos demo" type="number" inputMode="decimal" step="0.01"
            min={availability.state === 'active' ? availability.min / 100 : undefined}
            max={availability.state === 'active' ? availability.max / 100 : undefined}
            value={locked ? String(locked.amount) : pending ? '' : amount} onValue={setAmount} />
          {!pending && availability.state === 'active' && <p className="text-sm text-gray-300">
            {!validAmount ? 'Introduce un monto válido dentro de los límites.'
              : balanceStatus !== 'current' ? 'Esperando el saldo actual.'
              : balanceCents === null || stake > balanceCents ? 'Saldo insuficiente.' : ''}
          </p>}
        </fieldset>
        <div className="flex flex-wrap gap-3">
          {pending ? <>
            {locked && <Button disabled={blocked} onClick={() => void play()}>Recuperar apuesta</Button>}
            <Button variant="secondary" disabled={blocked} onClick={() => void play(true)}>Resolver sin ejecutar</Button>
          </> : <Button disabled={blocked || !canPlay} onClick={() => void play()}>
            {gameId === 'dice' ? 'Apostar y lanzar' : 'Apostar y sortear'}
          </Button>}
        </div>
        <div role="status" className="space-y-2">
          {result && <div className="flex justify-center gap-4 py-3">
            {result.gameId === 'dice' ? result.dice.map((value,i) => <Die key={i} value={value} />) :
              result.drawn.map(value => <span key={value} className={'keno-ball' + (result.numbers.includes(value) ? ' hit' : '')}>{value}</span>)}
          </div>}
          {loading && <p>Confirmando la operación…</p>}
          {result?.gameId === 'dice' && <p className="font-semibold">
            Elegiste {dicePickLabel(result.pick)}. Dados {result.dice.join(' + ')} · Total {result.total}.
          </p>}
          {result?.gameId === 'keno' && <div className="space-y-1">
            <p>Elegidos {result.numbers.join(', ')}</p>
            <p>Sorteados {result.drawn.join(', ')}</p>
            <p className="font-semibold">Aciertos {result.hits} de 3</p>
          </div>}
          {message && <p>{message}</p>}
        </div>
      </Card>
    </div>
  );
}
