type LegacyCasinoGame = 'slots' | 'roulette' | 'blackjack';
export type CasinoGame = LegacyCasinoGame | 'dice' | 'keno' | 'videopoker';
export interface PlayingCard { rank: string; suit: '♠' | '♥' | '♦' | '♣'; value: number }
export type DicePick = 'low' | 'high';

interface BetInputBase { amount: number; requestId: string }
export interface DicePlayInput extends BetInputBase {
  gameId: 'dice';
  pick: DicePick;
  color?: never;
  numbers?: never;
}
export interface KenoPlayInput extends BetInputBase {
  gameId: 'keno';
  numbers: number[];
  color?: never;
  pick?: never;
}
export interface VideoPokerPlayInput extends BetInputBase {
  gameId: 'videopoker';
  color?: never;
  pick?: never;
  numbers?: never;
}
interface LegacyPlayInput extends BetInputBase {
  gameId: LegacyCasinoGame;
  color?: 'red' | 'black';
  pick?: never;
  numbers?: never;
}
export type PlayInput = LegacyPlayInput | DicePlayInput | KenoPlayInput | VideoPokerPlayInput;

export interface DiceResult { pick: DicePick; dice: [number, number]; total: number }
export interface KenoResult { numbers: number[]; drawn: number[]; hits: number }
export interface BlackjackAction { action: 'hit' | 'stand'; version: number; requestId: string }
export const VIDEO_POKER_PAYOUTS = {
  none: 0,
  jacks_or_better: 1,
  two_pair: 2,
  three_of_a_kind: 3,
  straight: 4,
  flush: 6,
  full_house: 9,
  four_of_a_kind: 25,
  straight_flush: 50,
  royal_flush: 250,
} as const;
export type VideoPokerHand = keyof typeof VIDEO_POKER_PAYOUTS;
export type VideoPokerResult = { cards: PlayingCard[]; hand?: never } | { cards: PlayingCard[]; hand: VideoPokerHand };
export interface VideoPokerAction { action: 'draw'; holdIndices: number[]; version: number; requestId: string }
export interface RoundResponse {
  roundId: string;
  gameId: string;
  amount: number;
  status: 'playing' | 'done';
  version: number;
  payout: number;
  balance: number;
  result: {
    arcade?: import('./arcade').ArcadeView;
    reels?: string[];
    number?: number;
    color?: 'red' | 'black' | 'green';
    player?: PlayingCard[];
    dealer?: PlayingCard[];
    playerScore?: number;
    dealerScore?: number;
  } & Partial<DiceResult & KenoResult & { cards: PlayingCard[]; hand: VideoPokerHand }>;
}
