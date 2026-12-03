import type { DicePick, DicePlayInput, KenoPlayInput } from '@happy-casino/shared';

export type DemoBet = DicePlayInput | KenoPlayInput;
export type DemoGameId = DemoBet['gameId'];

export const demoBetKey = (userId: string | undefined, gameId: DemoGameId) =>
  `casino:${userId}:${gameId}:pending`;

export function creditCents(value: unknown): number | null {
  if (typeof value !== 'number' || value < 0) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && cents / 100 === value ? cents : null;
}

export function isNumberSet(value: unknown): value is number[] {
  if (!Array.isArray(value) || value.length !== 3) return false;
  const [first, second, third] = value;
  return Number.isInteger(first) && Number.isInteger(second) && Number.isInteger(third)
    && first >= 1 && first < second && second < third && third <= 10;
}

export const formatCredits = new Intl.NumberFormat('es-MX', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}).format;

export const dicePickLabel = (pick: DicePick) => pick === 'low' ? 'Bajo' : 'Alto';
