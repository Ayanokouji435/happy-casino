import { gameTheme, Die } from './games/GameArt';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { arcade, gamesApi, type Category } from '@happy-casino/shared';
import {
  Search,
  Heart,
  ArrowUpRight,
  X,
  Play,
  Clock3,
  Gem,
  Rocket,
  Pyramid,
  Castle,
  Ticket,
  Cat,
  Target,
  Medal,
  Crown,
  Sparkles,
  Dices,
  Grid3X3,
  CircleDollarSign,
} from 'lucide-react';
import { TouchInput } from '@happy-casino/ui';
import { captureSession, refreshBalance, useAuthStore } from '../store/auth.store';
import './lobby.css';

const classics = [
  { id: 'slots', name: 'Tragaperras', category: 'Tragamonedas' },
  { id: 'roulette', name: 'Ruleta', category: 'Mesa' },
  { id: 'blackjack', name: 'Blackjack', category: 'Cartas' },
  { id: 'dice', name: 'Dados Alto/Bajo', category: 'Mesa' },
  { id: 'keno', name: 'Keno', category: 'Mesa' },
  { id: 'videopoker', name: 'Videopóquer', category: 'Cartas' },
] as const;
const games = [...classics, ...arcade];
const byId = new Map<string, (typeof games)[number]>(games.map((g) => [g.id, g]));
const order = [
  'blackjack',
  'mines',
  'roulette',
  'pharaoh',
  'plinko',
  'baccarat',
  'crash',
  'slots',
  'bingo',
  'hilo',
  'dice',
  'west',
];
const catalog = [...order.map((id) => byId.get(id)!), ...games.filter((g) => !order.includes(g.id))];
const categories: Category[] = ['Cartas', 'Mesa', 'Interactivos', 'Tragamonedas'];
const icons: Record<string, typeof Gem> = {
  mines: Gem,
  crash: Rocket,
  pharaoh: Pyramid,
  tower: Castle,
  scratch: Ticket,
  jaguar: Cat,
  limbo: Target,
  west: Medal,
  keno: Grid3X3,
  craps: Dices,
  sicbo: Dices,
  dice: Dices,
  bingo: CircleDollarSign,
};
const hands: Record<string, string[]> = {
  blackjack: ['A♠', 'K♥'],
  three: ['7♠', '8♠', '9♠'],
  videopoker: ['J♥', 'J♣', 'J♦'],
  war: ['K♣', 'K♦'],
  baccarat: ['4♦', '5♠'],
  dragon: ['A♦', 'Q♠'],
  reddog: ['3♦', '7♠', '9♥'],
  caribbean: ['Q♥', 'K♥', 'A♥'],
  hilo: ['4♣', '8♦'],
};

function Jaguar() {
  return (
    <svg
      aria-hidden="true"
      width="148"
      height="148"
      viewBox="0 0 120 120"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {[false, true].map((mirror) => (
        <g key={String(mirror)} transform={mirror ? 'translate(120 0) scale(-1 1)' : undefined}>
          <path d="M60 24 39 28Q22 9 13 25Q8 35 22 48L18 65 26 80 41 88 46 99 60 104" />
          <path
            d="M30 34Q18 22 21 33L26 40ZM60 71 51 68 45 56 32 50 23 52M29 58 41 61 44 66 34 65Z"
            fill="currentColor"
          />
          <path d="M60 78 51 72 60 71M60 78V85L52 89 43 86M33 70 26 73M35 76 31 80M48 40 44 36M38 44 40 45M52 49 55 53M54 79 48 77M47 82 43 81" />
          <path d="M60 35 55 40 60 45" fill="currentColor" />
        </g>
      ))}
      <path d="M54 95H66" />
    </svg>
  );
}
export function Cover({ id }: { id: string }) {
  const Icon = icons[id] ?? Crown;
  return (
    <div className="cover" aria-hidden="true">
      {['dice','sicbo','craps'].includes(id) ? (
        <div className="flex gap-3"><Die value={id === 'dice' ? 5 : 3} /><Die value={id === 'craps' ? 4 : 6} /></div>
      ) : id === 'jaguar' ? <Jaguar /> : hands[id] ? (
        <div className="hand">
          {hands[id].map((c, i, all) => (
            <span
              key={c}
              style={{
                transform: 'rotate(' + (i - (all.length - 1) / 2) * 22 + 'deg)',
                color: '♥♦'.includes(c[1]) ? '#b42340' : '#142438',
              }}
            >
              {c[0]}
              <b>{c[1]}</b>
            </span>
          ))}
        </div>
      ) : id === 'wheel' || id === 'roulette' ? (
        <div className={'disc ' + id}>
          <i>✦</i>
        </div>
      ) : id === 'slots' ? (
        <strong className="sevens">777</strong>
      ) : id === 'plinko' ? (
        <div className="pegs">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n}>{'● '.repeat(n)}</div>
          ))}
        </div>
      ) : (
        <div className="crest">
          <Icon size={68} strokeWidth={1.5} />
          {id === 'bingo' && <b>75</b>}
        </div>
      )}
    </div>
  );
}
function stored(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => byId.has(x)) : [];
  } catch {
    return [];
  }
}
function save(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    /* private browsing */
  }
}
export function rememberGame(userId: string, id: string) {
  if (!byId.has(id)) return;
  const key = 'recent:' + userId;
  save(key, [id, ...stored(key).filter((x) => x !== id)].slice(0, 8));
}
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export function Lobby() {
  const user = useAuthStore((s) => s.user)!;
  useEffect(() => {
    // Staff may adjust demo credits while the player waits in the lobby.
    const session = captureSession();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshBalance(session).catch(() => {});
    }, 15000);
    return () => clearInterval(timer);
  }, [user.id]);
  return <Library key={user.id} userId={user.id} />;
}
function Library({ userId }: { userId: string }) {
  const key = 'favorites:' + userId;
  const [favorites, setFavorites] = useState(() => stored(key));
  const [recent] = useState(() => stored('recent:' + userId));
  const [filter, setFilter] = useState('Todos');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<Set<string> | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState<Awaited<ReturnType<typeof gamesApi.pending>>>([]);
  useEffect(() => {
    let mounted = true;
    let timer: number;
    async function poll() {
      try {
        const [list, rounds] = await Promise.all([gamesApi.list(), gamesApi.pending()]);
        if (!mounted) return;
        setActive(new Set(list.filter(g => g.isActive).map(g => g.id)));
        setPending(rounds);
        setFailed(false);
      } catch { if (mounted) setFailed(true); }
      if (mounted) timer = window.setTimeout(poll, 15000);
    }
    void poll();
    return () => { mounted = false; clearTimeout(timer); };
  }, []);
  const visible = (filter === 'Recientes' ? recent.map((id) => byId.get(id)!) : catalog).filter(
    (g) =>
      (!active || active.has(g.id)) &&
      (['Todos', 'Recientes'].includes(filter) ||
        filter === g.category ||
        (filter === 'Favoritos' && favorites.includes(g.id))) &&
      normalize(g.name + ' ' + g.category + ' ' + g.id).includes(normalize(query.trim())),
  );
  const toggle = (id: string) => {
    const next = favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id];
    setFavorites(next);
    save(key, next);
  };
  const featured = ['jaguar', 'pharaoh', 'west'].find((id) => !active || active.has(id));
  return (
    <section className="library">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-bold">Sala de juegos</h1>
        <div className="game-search">
          <Search size={19} />
          <TouchInput
            className="!border-0 !bg-transparent"
            type="search"
            placeholder="Buscar un juego"
            aria-label="Buscar un juego"
            value={query}
            onValue={setQuery}
          />
        </div>
      </header>
      {pending.length > 0 && <section className="my-4 flex flex-wrap gap-3" aria-label="Partidas abiertas">
        {pending.map(round => <Link className="rounded-xl border border-casino-gold/40 bg-casino-gold/10 p-4 text-casino-gold"
          key={round.id} to={'/game/' + round.gameId}>
          Reanudar {byId.get(round.gameId)?.name} · {round.amount.toFixed(2)} créditos
        </Link>)}
      </section>}
      {featured && filter === 'Todos' && !query && (
        <Link className="spotlight" to={'/game/' + featured}>
          <div className="relative z-10">
            <small>
              <Sparkles size={15} /> NUEVO · TRAGAMONEDAS
            </small>
            <h2>{byId.get(featured)?.name}</h2>
            <p>
              {featured === 'jaguar'
                ? 'Forma líneas y encadena cascadas para multiplicar tu premio.'
                : featured === 'pharaoh'
                  ? 'Descubre los comodines y desbloquea giros gratis.'
                  : 'Acumula monedas en los carretes y consigue giros extra.'}
            </p>
            <span className="play-link">
              <Play size={15} fill="currentColor" /> Jugar ahora
            </span>
          </div>
          <div className="totem" aria-hidden="true">
            <i />
            {featured === 'jaguar' ? (
              <Jaguar />
            ) : featured === 'west' ? (
              <Medal size={116} />
            ) : (
              <Pyramid size={116} />
            )}
          </div>
        </Link>
      )}
      <div className="filters" role="group" aria-label="Filtrar juegos">
        {['Todos', ...categories, 'Favoritos', 'Recientes'].map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f === 'Favoritos' ? <Heart size={16} /> : f === 'Recientes' ? <Clock3 size={16} /> : null}
            {f}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          {query ? 'Resultados' : filter === 'Todos' ? 'Todos los juegos' : filter}
        </h2>
        <span className="text-sm text-gray-300" role="status">
          {visible.length} {visible.length === 1 ? 'juego' : 'juegos'}
        </span>
      </div>
      {failed && <p role="alert">No se pudo verificar la disponibilidad del catálogo.</p>}
      <div className="shelves">
        {visible.map((g) => (
          <article
            key={g.id}
            className="poster"
            style={gameTheme(g.id)}
          >
            <Link to={'/game/' + g.id}>
              <Cover id={g.id} />
              <div className="caption">
                <div>
                  <small>{g.category}</small>
                  <h3>{g.name}</h3>
                </div>
                <ArrowUpRight size={18} />
              </div>
            </Link>
            <button
              aria-label={'Favorito · ' + g.name}
              aria-pressed={favorites.includes(g.id)}
              onClick={() => toggle(g.id)}
            >
              <Heart size={18} fill={favorites.includes(g.id) ? 'currentColor' : 'none'} />
            </button>
          </article>
        ))}
      </div>
      {!visible.length && (
        <div className="py-12 text-center text-gray-300">
          <p>
            {query
              ? 'Sin coincidencias.'
              : filter === 'Favoritos'
                ? 'Pulsa el corazón de un juego para guardarlo aquí.'
                : filter === 'Recientes'
                  ? 'Aquí aparecerán los juegos que abras.'
                  : 'No hay juegos disponibles.'}
          </p>
          <button
            className="mx-auto mt-4 flex items-center gap-2 text-casino-gold"
            onClick={() => {
              setFilter('Todos');
              setQuery('');
            }}
          >
            <X size={16} /> Quitar filtros
          </button>
        </div>
      )}
    </section>
  );
}
