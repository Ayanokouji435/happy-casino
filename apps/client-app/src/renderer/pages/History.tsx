import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@happy-casino/ui';
import { useAuthStore } from '../store/auth.store';
import { useGameSession } from './games/use-game-session';
import { arcade, isArcade, gamesApi, type Bet } from '@happy-casino/shared';
import { History as HistoryIcon } from 'lucide-react';
import { demoBetKey, formatCredits } from '../store/demo-bet';
import { readPending } from '../store/pending-command';
import { videoPokerKey } from '../store/video-poker';

type HistoryBet = Bet & { game?: { name?: string } };
const demoNames:Record<string,string> = { ...Object.fromEntries(arcade.map(g=>[g.id,g.name])), dice: 'Dados Alto/Bajo', keno: 'Keno', videopoker: 'Videopóquer · Jotas o mejor' };
const pendingGames = ['dice', 'keno', 'videopoker', ...arcade.map(g=>g.id)] as const;

function betOutcome(bet: Bet) {
  switch (bet.status) {
    case 'PENDING': return 'Pendiente';
    case 'CANCELLED': return 'Cancelada';
    case 'WON': return bet.payout < bet.amount ? `Pago parcial · ${formatCredits(bet.payout)} créditos demo` : bet.payout === bet.amount
      ? `${bet.gameId === 'videopoker' ? 'Premio de 1×' : 'Devuelta'} · ${formatCredits(bet.amount)} créditos demo`
      : `Ganada · ${formatCredits(bet.payout)} créditos demo`;
    case 'LOST': return 'Perdida';
    default: return 'Estado sin confirmar';
  }
}

export function History() {
  const identity = useAuthStore(state => `${state.sessionGeneration}:${state.user?.id ?? ''}`);
  return <HistorySession key={identity} />;
}
function HistorySession() {
  const { session, current } = useGameSession();
  const [bets, setBets] = useState<HistoryBet[]>([]);
  const [pending, setPending] = useState<(typeof pendingGames)[number][]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [storageError, setStorageError] = useState(false);

  useEffect(() => {
    if (!current()) return;
    let active = true;
    void gamesApi.getMyBets()
      .then(result => {
        if (!active || !current()) return;
        if (!Array.isArray(result)) throw new Error();
        setBets(result);
        setStatus('ready');
      })
      .catch(() => { if (active && current()) setStatus('error'); });
    void Promise.allSettled(pendingGames.map(gameId => readPending(isArcade(gameId) ? `casino:${session?.userId}:arcade-${gameId}:pending` : gameId === 'videopoker'
      ? videoPokerKey(session?.userId) : demoBetKey(session?.userId, gameId))))
      .then(results => {
        if (!active || !current()) return;
        setPending(pendingGames.filter((_, index) => {
          const result = results[index];
          return result.status === 'fulfilled' && result.value !== null;
        }));
        setStorageError(results.some(result => result.status === 'rejected'));
      });
    return () => { active = false; };
  }, []);

  return (
    <div className="p-2 sm:p-8 max-w-5xl mx-auto max-h-[calc(100dvh-4rem)] overflow-y-auto">
      <h1 className="text-3xl font-display font-bold text-white mb-8">Historial de Apuestas</h1>
      {pending.length > 0 && <Card className="mb-4 space-y-2 p-4">
        <h2 className="font-semibold">Apuestas por confirmar en este equipo</h2>
        {pending.map(gameId => <Link className="block text-casino-gold-light underline" key={gameId} to={`/game/${gameId}`}>
          Revisar pendiente de {demoNames[gameId]}
        </Link>)}
      </Card>}
      {storageError && <p role="status" className="mb-4">No se pudieron consultar todos los pendientes locales.</p>}
      {status === 'loading' && <p role="status">Cargando apuestas registradas…</p>}
      {status === 'error' && <p role="alert">No se pudo cargar el historial de apuestas registradas.</p>}
      {status === 'ready' && (bets.length === 0 ? (
        <div className="text-center p-10 border border-white/5 rounded-2xl bg-white/5">
          <p className="text-gray-400">Aún no hay apuestas registradas.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {bets.map(b => (
            <Card key={b.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center">
                  <HistoryIcon size={20} className="text-gray-300" />
                </div>
                <div>
                  <p className="font-semibold text-white">{b.gameId === 'videopoker' ? demoNames.videopoker
                    : b.game?.name || (b.gameId === 'dice' || b.gameId === 'keno' ? demoNames[b.gameId] : 'Juego')}</p>
                  <p className="text-xs text-gray-400">{new Date(b.createdAt).toLocaleString()}</p>
                  {b.status==='PENDING' && isArcade(b.gameId) && <Link className="text-casino-gold-light underline" to={'/game/'+b.gameId}>Continuar partida</Link>}
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs text-gray-400 mb-1">Apostado {formatCredits(b.amount)} créditos demo</p>
                <p className={`font-bold ${b.status === 'WON' && b.payout > b.amount ? 'text-casino-green' : b.status === 'LOST' ? 'text-casino-red' : 'text-white'}`}>
                  {betOutcome(b)}
                </p>
              </div>
            </Card>
          ))}
        </div>
      ))}
    </div>
  );
}
