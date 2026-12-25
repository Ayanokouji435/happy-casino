export type GameType = 'SLOTS' | 'ROULETTE' | 'BLACKJACK' | 'DICE' | 'KENO' | 'VIDEOPOKER' | Uppercase<import('./arcade').ArcadeId>;

export interface Game {
  id: string;
  name: string;
  type: GameType;
  minBet: number;
  maxBet: number;
  isActive: boolean;
  config?: Record<string, unknown>;
}

export interface GameSession {
  id: string;
  gameId: string;
  userId: string;
  startedAt: string;
  endedAt?: string;
  totalBet: number;
  totalWon: number;
}
