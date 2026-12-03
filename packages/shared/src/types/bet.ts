export type BetStatus = 'PENDING' | 'WON' | 'LOST' | 'CANCELLED';

export interface Bet {
  id: string;
  userId: string;
  gameId: string;
  amount: number;
  status: BetStatus;
  payout: number;
  details?: Record<string, unknown>;
  createdAt: string;
  resolvedAt?: string;
}

export type { PlayInput as PlaceBetInput } from './play';