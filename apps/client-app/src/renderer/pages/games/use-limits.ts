import { useEffect, useState } from 'react';
import { gamesApi, type Game } from '@happy-casino/shared';

export function useLimits(id: string) {
  const [game, setGame] = useState<Game | null>();
  useEffect(() => {
    let active = true;
    const load = () => gamesApi.getById(id).then(result => {
      if (active) setGame(result);
    }).catch(() => { if (active) setGame(null); });
    void load();
    window.addEventListener('online', load);
    return () => { active = false; window.removeEventListener('online', load); };
  }, [id]);
  return {
    min: game?.minBet, max: game?.maxBet,
    label: game ? 'Mínimo ' + game.minBet + ' · Máximo ' + game.maxBet :
      game === null ? 'Juego no disponible para nuevas apuestas' : 'Consultando límites…',
    valid: (bet: number) => !!game && bet >= game.minBet && bet <= game.maxBet &&
      Math.abs(bet * 100 - Math.round(bet * 100)) < 1e-8,
  };
}
