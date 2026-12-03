import type { DiceResult, KenoResult } from '@happy-casino/shared';
import { creditCents, isNumberSet, type DemoBet, type DemoGameId } from '../../store/demo-bet';

type DemoResult = { payout: number } & (
  | ({ gameId: 'dice' } & DiceResult)
  | ({ gameId: 'keno' } & KenoResult)
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseDemoResult(value: unknown, gameId: DemoGameId, bet?: DemoBet): DemoResult {
  const invalid = () => new Error('La respuesta no confirma el resultado de esta apuesta');
  if (!isRecord(value) || value.gameId !== gameId || value.status !== 'done' ||
    typeof value.roundId !== 'string' || !value.roundId ||
    typeof value.version !== 'number' || !Number.isSafeInteger(value.version) || value.version < 0 ||
    creditCents(value.balance) === null || !isRecord(value.result)) throw invalid();

  const stake = creditCents(value.amount);
  const payout = creditCents(value.payout);
  if (!stake || payout === null || (bet && (bet.gameId !== gameId || bet.amount !== value.amount))) throw invalid();

  if (gameId === 'dice') {
    const { pick, dice, total } = value.result;
    if ((pick !== 'low' && pick !== 'high') || (bet?.gameId === 'dice' && bet.pick !== pick) ||
      !Array.isArray(dice) || dice.length !== 2) throw invalid();
    const [first, second] = dice;
    const isDie = (n: unknown): n is number =>
      typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 6;
    if (!isDie(first) || !isDie(second) || typeof total !== 'number' || total !== first + second) throw invalid();
    const wins = pick === 'low' ? total <= 6 : total >= 8;
    if (payout !== (wins ? stake * 2 : 0)) throw invalid();
    return { gameId, pick, dice: [first, second], total, payout: payout / 100 };
  }

  const { numbers, drawn, hits } = value.result;
  if (!isNumberSet(numbers) || !Array.isArray(drawn) || !isNumberSet([...drawn].sort((a, b) => a - b)) ||
    (bet?.gameId === 'keno' && numbers.some((number, index) => number !== bet.numbers[index]))) throw invalid();
  const matches = numbers.filter(number => drawn.includes(number)).length;
  if (hits !== matches || payout !== stake * (hits === 3 ? 25 : hits === 2 ? 4 : 0)) throw invalid();
  return { gameId, numbers, drawn, hits, payout: payout / 100 };
}
