import { gameTheme, Die, Flight } from './GameArt';
import { useLimits } from './use-limits';
import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, BookOpen, Volume2, VolumeX } from 'lucide-react';
import { Button, TouchInput } from '@happy-casino/ui';
import {
  arcade,
  gamesApi,
  walletApi,
  ApiError,
  type ArcadeId,
  type ArcadeCommand,
  type ArcadeView,
  type RoundResponse,
} from '@happy-casino/shared';
import { useAuthStore, refreshBalance, invalidateBalance } from '../../store/auth.store';
import { usePendingCommand } from '../../store/use-pending-command';
import { isQuarantined } from '../../store/pending-command';
import { useGameSession } from './use-game-session';
import { Cover } from '../Lobby';
import './arcade.css';

type Pending = ArcadeCommand | { quarantined: true; requestId: string };

export function Arcade({ id }: { id: ArcadeId }) {
  const identity = useAuthStore((s) => s.sessionGeneration);
  return <Table key={id + identity} id={id} />;
}
function Table({ id }: { id: ArcadeId }) {
  const game = arcade.find((g) => g.id === id)!;
  const { session, current } = useGameSession();
  const { pending, prepare, finish, ready, storageError, load } = usePendingCommand<Pending>(
    'casino:' + session?.userId + ':arcade-' + id + ':pending',
    current,
  );
  const [round, setRound] = useState<RoundResponse | null>(null);
  const limits = useLimits(id);
  const [amount, setAmount] = useState('10');
  const [choice, setChoice] = useState(0);
  const [error, setError] = useState('');
  const [checked, setChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const busy = useRef(false);
  const syncing = useRef(0);
  const balance = useAuthStore((s) => (s.balanceStatus === 'current' ? s.user?.balance : null));
  const live = round?.status === 'playing';
  const view = round?.result.arcade;
  const blocked = loading || !ready || !!pending || !checked;
  const stake = Number(amount);
  const valid = limits.valid(stake);
  const cash = live && view?.moves.includes('Cobrar') && id !== 'crash';
  const disabled = blocked || !valid || balance == null || stake > balance;
  const message = (e: unknown) => (e instanceof Error ? e.message : 'Conexión interrumpida');
  function click() {
    const ctx = audio.current;
    if (!sound || !ctx) return;
    const tone = ctx.createOscillator(),
      gain = ctx.createGain();
    tone.frequency.value = 640;
    gain.gain.value = 0.04;
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.075);
    tone.connect(gain).connect(ctx.destination);
    tone.start();
    tone.stop(ctx.currentTime + 0.08);
  }
  async function sync() {
    const read = ++syncing.current;
    setChecked(false);
    setError('');
    try {
      const active = await gamesApi.activeArcade(id);
      if (!current() || read !== syncing.current) return;
      setRound(active);
      await refreshBalance(session);
      if (current() && read === syncing.current) setChecked(true);
    } catch (e) {
      if (current()) setError(message(e));
    }
  }
  useEffect(() => {
    void sync();
    return () => {
      syncing.current++;
      void audio.current?.close();
    };
  }, []);
  async function send(command: Pending, resolve = false) {
    if (busy.current || !current()) return;
    busy.current = true;
    setLoading(true);
    setError('');
    let acknowledged = false;
    try {
      const req = await prepare(command, resolve, !!pending);
      if (!req || !current()) return;
      if (JSON.stringify(req) !== JSON.stringify(command))
        throw new Error('La operación cambió. Revisa el pendiente.');
      invalidateBalance(session);
      let answer: RoundResponse | null = null;
      if (resolve) {
        const r = await walletApi.resolveCommand(req.requestId);
        if (r.state === 'completed' && r.response) answer = r.response as RoundResponse;
        else if (r.state !== 'cancelled') throw new Error('No se pudo confirmar el estado');
      } else {
        if ('quarantined' in req) throw new Error('Resuelve el pendiente sin reenviar');
        answer = await gamesApi.playArcade(req);
        acknowledged = true;
      }
      if (!current()) return;
      if (!resolve && !answer) throw new Error('Respuesta incompleta');
      if (
        answer &&
        (answer.gameId !== id ||
          !answer.result?.arcade ||
          !answer.roundId ||
          ('roundId' in req && answer.roundId !== req.roundId))
      )
        throw new Error('Respuesta incompatible');
      const latest = answer ? await gamesApi.getRound(answer.roundId) : await gamesApi.activeArcade(id);
      if (!current()) return;
      if (
        (answer && (!latest || latest.roundId !== answer.roundId || latest.version < answer.version)) ||
        (latest && (!latest.result.arcade || latest.gameId !== id))
      )
        throw new Error('No se pudo confirmar la ronda');
      setRound(latest);
      if (!(await refreshBalance(session, (w) => w.userId === session?.userId && Number.isFinite(w.balance))))
        throw new Error('No se pudo confirmar el saldo');
      if (!current()) return;
      await finish(req.requestId);
      if (current()) {
        setChecked(true);
        click();
      }
    } catch (e) {
      if (!current()) return;
      if (!pending && !acknowledged && e instanceof ApiError && [400, 404, 409].includes(e.status)) {
        await finish(command.requestId);
        await sync();
      }
      if (current()) setError(message(e));
    } finally {
      busy.current = false;
      if (current()) setLoading(false);
    }
  }
  function move(move: string) {
    if (blocked || !live || !round) return;
    void send({
      gameId: id,
      roundId: round.roundId,
      version: round.version,
      move,
      requestId: crypto.randomUUID(),
    });
  }
  return (
    <section className="arcade-room" data-game={id} style={gameTheme(id)}>
      <div className="flex items-center justify-between gap-2">
        <Link to="/lobby" className="flex min-h-11 items-center gap-1 text-sm text-gray-300">
          <ChevronLeft size={18} /> Sala de juegos
        </Link>
        <button
          aria-label="Sonido"
          aria-pressed={sound}
          className="rounded-full bg-white/5 p-3"
          onClick={() => {
            if (!audio.current) audio.current = new AudioContext();
            void audio.current.resume();
            setSound(!sound);
          }}
        >
          {sound ? <Volume2 size={20} /> : <VolumeX size={20} />}
        </button>
      </div>
      <header className="my-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-casino-gold">
            {game.category}
          </span>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">{game.name}</h1>
        </div>
        <span className="text-sm text-gray-300">
          Saldo ·{' '}
          <b className="text-amber-200">
            {balance == null ? 'Sin actualizar' : balance.toFixed(2) + ' créditos'}
          </b>
        </span>
      </header>
      <div className="table-layout">
        <div className="felt">
          {!view ? (
            <>
              <Cover id={id} />
              <p className="text-lg font-semibold">{checked ? 'Todo listo' : 'Consultando partida…'}</p>
              <p className="max-w-lg text-center text-sm text-emerald-50/85">{game.rules}</p>
            </>
          ) : (
            <>
              <Board
                key={round.roundId + ':' + round.version}
                id={id}
                view={view}
                move={move}
                disabled={blocked}
                live={live}
              />
              <div aria-live="polite" className="text-center">
                <p className="text-lg font-semibold">{view.message}</p>
                {!live && (
                  <p className="mt-2 text-2xl font-bold text-amber-200">
                    {round.payout === 0
                      ? 'Sin premio'
                      : round.payout === round.amount
                        ? 'Apuesta devuelta'
                        : 'Pago · ' + round.payout.toFixed(2) + ' créditos'}{' '}
                    <span className="text-sm">{view.factor}×</span>
                  </p>
                )}
              </div>
            </>
          )}
        </div>
        <aside className="controls">
          {pending && !loading ? (
            <>
              <h2>Operación pendiente</h2>
              <p>
                {'amount' in pending
                  ? pending.amount + ' créditos · ' + (game.choices[pending.choice] ?? game.name)
                  : 'move' in pending
                    ? pending.move
                    : 'Registro incompleto'}
              </p>
              <small className="break-all">{pending.requestId}</small>
              {!isQuarantined(pending) && <Button onClick={() => send(pending)}>Reintentar</Button>}
              <Button variant="secondary" onClick={() => send(pending, true)}>
                Resolver sin reenviar
              </Button>
            </>
          ) : live && view ? (
            <>
              <h2>Partida en curso</h2>
              <p>{round.amount.toFixed(2)} créditos en juego</p>
              {cash && <b className="text-xl text-amber-200">{view.factor.toFixed(2)}×</b>}
              {view.moves
                .filter((m) => !/^\d+$/.test(m))
                .map((m) => (
                  <Button
                    disabled={blocked}
                    variant={m === 'Retirarme' || (cash && m !== 'Cobrar') ? 'secondary' : 'primary'}
                    key={m}
                    onClick={() => move(m)}
                  >
                    {m}
                    {m === 'Cobrar' && cash
                      ? ' · ' +
                        (
                          Math.floor((Math.round(round.amount * 100) * Math.round(view.factor * 100)) / 100) /
                          100
                        ).toFixed(2)
                      : ''}
                  </Button>
                ))}
              {id === 'mines' && !cash && <p>Selecciona una casilla en el tablero.</p>}
            </>
          ) : (
            <>
              <label htmlFor="stake">Apuesta en créditos</label>
              <TouchInput
                id="stake"
                aria-label="Apuesta en créditos"
                type="number"
                min={limits.min}
                max={limits.max}
                step=".01"
                value={amount}
                disabled={blocked}
                onValue={setAmount}
              />
              <div className="flex gap-2">
                {[1, 5, 10, 25].filter(limits.valid).map((n) => (
                  <button
                    className="choice flex-1"
                    disabled={blocked}
                    key={n}
                    aria-pressed={stake === n}
                    onClick={() => setAmount(String(n))}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <small>{limits.label}</small>
              {!!game.choices.length && (
                <>
                  <h2>{id === 'crash' ? 'Cobro automático' : 'Tu selección'}</h2>
                  <div className="flex flex-wrap gap-2">
                    {game.choices.map((c, i) => (
                      <button
                        key={c}
                        disabled={blocked}
                        className="choice grow"
                        aria-pressed={choice === i}
                        onClick={() => setChoice(i)}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <Button
                size="lg"
                disabled={disabled}
                onClick={() => send({ gameId: id, choice, amount: stake, requestId: crypto.randomUUID() })}
              >
                {!valid
                  ? 'Ajusta el monto'
                  : balance != null && stake > balance
                    ? 'Saldo insuficiente'
                    : round
                      ? 'Jugar otra vez'
                      : 'Jugar'}
              </Button>
            </>
          )}
          {loading && <span role="status">Confirmando…</span>}
          {(storageError || error) && (
            <p role="alert" className="text-rose-200">
              {storageError || error}
            </p>
          )}
          {!loading && (storageError || error || balance == null) && (
            <Button
              variant="secondary"
              onClick={() => {
                void load();
                void sync();
              }}
            >
              Actualizar
            </Button>
          )}
          <small>Solo créditos de demostración</small>
        </aside>
      </div>
      <details className="rules">
        <summary>
          <BookOpen size={18} /> Cómo jugar y premios
        </summary>
        <p>{game.rules} Los pagos incluyen la apuesta y se redondean hacia abajo a centésimas.</p>
      </details>
    </section>
  );
}

function Board({
  id,
  view: v,
  move,
  disabled,
  live,
}: {
  id: ArcadeId;
  view: ArcadeView;
  move: (m: string) => void;
  disabled: boolean;
  live: boolean;
}) {
  const [frame, setFrame] = useState(0);
  const [replay, setReplay] = useState(false);
  const [clock, setClock] = useState(v.elapsed ?? 0);
  const [stopped, setStopped] = useState(v.stopped);
  const [offline, setOffline] = useState(false);
  const frames = v.frames;
  useEffect(() => {
    if (!replay && frames && frame < frames.length - 1) {
      const t = setTimeout(() => setFrame(frame + 1), 700);
      return () => clearTimeout(t);
    }
  }, [frame, frames, replay]);
  useEffect(() => {
    if (id !== 'crash' || !live || disabled) return;
    let mounted = true,
      timer: number;
    async function tick() {
      try {
        const active = await gamesApi.activeArcade(id);
        if (!mounted) return;
        const data = active?.result.arcade;
        if (!data || data.stopped) {
          setStopped(true);
          move('Cobrar');
          return;
        }
        setClock(data.elapsed ?? 0);
        setOffline(false);
      } catch {
        if (mounted) setOffline(true);
      }
      if (mounted) timer = window.setTimeout(tick, 300);
    }
    void tick();
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [disabled, id, live]);
  if (id === 'crash' && live)
    return (
      <div className="w-full text-center">
        <Flight clock={clock} target={v.target ?? 1} />
        <strong className="text-5xl text-amber-200">
          {stopped ? 'Fin' : (1 + Math.floor(clock / 40) / 100).toFixed(2) + '×'}
        </strong>
        {offline && <p>Reconectando…</p>}
      </div>
    );
  if (id === 'tower') return <div className="tower-track">
    {Array.from({ length: 8 }, (_, i) => <div key={i}>
      <b>{i+1}</b>
      {['←','↑','→'].map(arrow => <span key={arrow} className={v.tiles[i]?.startsWith(arrow) ? 'chosen' : ''}>
        {v.tiles[i]?.startsWith(arrow) ? v.tiles[i] : '·'}
      </span>)}
    </div>)}
  </div>;
  const grid = ['mines', 'scratch', 'bingo', 'jaguar'].includes(id);
  const cells = frames?.[frame] ?? v.tiles;
  return (
    <>
      {id === 'wheel' && (
        <div className="disc wheel spin" aria-hidden="true">
          <i>✦</i>
        </div>
      )}
      {id === 'plinko' && (
        <div className="drop">
          {[0, ...(v.marks ?? [])].map((_, i) => (
            <div key={i}>
              {Array.from({ length: i + 1 }, (_, x) => (
                <b
                  key={x}
                  style={{ animationDelay: i * 100 + 'ms' }}
                  className={v.marks?.slice(0, i).reduce((a, b) => a + b, 0) === x ? 'ball' : ''}
                >
                  ●
                </b>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className={'pieces ' + (grid ? 'matrix ' + id : '')}>
        {cells.map((x, i) => {
          const die = ['⚀','⚁','⚂','⚃','⚄','⚅'].indexOf(x);
          if (die >= 0) return <span className="rolled" key={i}><Die value={die+1} /></span>;
          const face = /^(10|[2-9AJQK])[♣♦♥♠]$/.test(x);
          const label = String(i + 1);
          const marked = id === 'bingo' && (x === '★' || v.marks?.includes(Number(x)));
          if (live && v.moves.includes(label))
            return (
              <button key={i} disabled={disabled} aria-label={'Casilla ' + label} onClick={() => move(label)}>
                {label}
              </button>
            );
          return (
            <span
              key={frame + ':' + i}
              className={marked ? 'marked' : face ? 'face' : x === '·' ? 'divider' : x === '✹' ? 'trap' : x === '◆' ? 'gem' : ''}
              style={face && /[♥♦]/.test(x) ? { color: '#b42340' } : undefined}
            >
              {x}
            </span>
          );
        })}
      </div>
      {id === 'bingo' && !!v.marks?.length && (
        <small className="text-center">Bolas · {v.marks.join(' · ')}</small>
      )}
      {frames && frames.length > 1 && (
        <div className="flex flex-wrap justify-center gap-2">
          {frames.map((_, i) => (
            <button
              key={i}
              className="choice"
              aria-pressed={i === frame}
              onClick={() => {
                setReplay(true);
                setFrame(i);
              }}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
