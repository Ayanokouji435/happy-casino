import type { ArcadeCommand, ArcadeId } from '../types/arcade';
import type { Game } from '../types/game';
import type { Bet } from '../types/bet';
import type { PlayInput, BlackjackAction, VideoPokerAction, RoundResponse } from '../types/play';
import { apiRequest } from './client';

export const gamesApi = {
  pending: () => apiRequest<{ id: string; gameId: string; amount: number }[]>('/games/pending'),
  playArcade: (input: ArcadeCommand) => apiRequest<RoundResponse>('/games/play', { method: 'POST', body: JSON.stringify(input) }),
  activeArcade: (id: ArcadeId) => apiRequest<RoundResponse | null>('/games/'+id+'/active'),
  list: () => apiRequest<Game[]>('/games'),
  getById: (id: string) => apiRequest<Game>(`/games/${encodeURIComponent(id)}`),
  placeBet: (input: PlayInput) => apiRequest<RoundResponse>('/bets', { method: 'POST', body: JSON.stringify(input) }),
  getRound: (id: string) => apiRequest<RoundResponse>(`/games/rounds/${encodeURIComponent(id)}`),
  activeBlackjack: () => apiRequest<RoundResponse | null>('/games/blackjack/active'),
  activeVideoPoker: () => apiRequest<RoundResponse | null>('/games/videopoker/active'),
  act: (id: string, input: BlackjackAction | VideoPokerAction) => apiRequest<RoundResponse>(`/games/rounds/${encodeURIComponent(id)}/actions`, { method: 'POST', body: JSON.stringify(input) }),
  getMyBets: () => apiRequest<Bet[]>('/bets/me'),
};
