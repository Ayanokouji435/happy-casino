import { VIDEO_POKER_PAYOUTS } from '@happy-casino/shared';
import type { PlayingCard, VideoPokerAction, VideoPokerHand, VideoPokerResult } from '@happy-casino/shared';
import { creditCents } from './demo-bet';

export const videoPokerKey = (userId: string | undefined) => `casino:${userId}:videopoker:pending`;

type Start = { kind: 'start'; input: { gameId: 'videopoker'; amount: number; requestId: string } };
type Draw = { kind: 'action'; roundId: string; input: VideoPokerAction; before: { amount: number; cards: PlayingCard[] } };
export type VideoPokerCommand = Start | Draw;
export type VideoPokerPending = VideoPokerCommand | { quarantined: true; requestId: string };

export type VideoPokerRound = { roundId: string; amount: number; payout: number } & (
  | { status: 'playing'; version: 0; result: Pick<VideoPokerResult, 'cards'> }
  | { status: 'done'; version: 1; result: VideoPokerResult & { hand: VideoPokerHand } }
);

export const handNames: Record<VideoPokerHand, string> = {
  none: 'Sin premio',
  jacks_or_better: 'Pareja de jotas o mejor',
  two_pair: 'Doble pareja',
  three_of_a_kind: 'Trío',
  straight: 'Escalera',
  flush: 'Color',
  full_house: 'Full',
  four_of_a_kind: 'Póquer',
  straight_flush: 'Escalera de color',
  royal_flush: 'Escalera real',
};
const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const suitNames: Record<PlayingCard['suit'], string> = {
  '♠': 'picas', '♥': 'corazones', '♦': 'diamantes', '♣': 'tréboles',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasFields(value: Record<string, unknown>, fields: string[]) {
  return Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
}

function validRoundId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
}

const cardKey = (card: PlayingCard) => card.rank + card.suit;
function sameCard(left: PlayingCard, right: PlayingCard) {
  return cardKey(left) === cardKey(right) && left.value === right.value;
}

function sameCards(left: PlayingCard[], right: PlayingCard[]) {
  return left.every((card, index) => sameCard(card, right[index]));
}

function isHand(value: unknown): value is PlayingCard[] {
  if (!Array.isArray(value) || value.length !== 5) return false;
  const cards = Array.from(value);
  return cards.every(card => isRecord(card) && hasFields(card, ['rank', 'suit', 'value']) &&
    typeof card.rank === 'string' && ranks.includes(card.rank) &&
    typeof card.suit === 'string' && Object.hasOwn(suitNames, card.suit) &&
    typeof card.value === 'number' && Number.isInteger(card.value) && card.value >= 2 && card.value <= 14) &&
    new Set(cards.map(cardKey)).size === 5;
}

function classifyHand(cards: PlayingCard[]): VideoPokerHand {
  const counts = new Map<number, number>();
  for (const { rank } of cards) {
    const value = ranks.indexOf(rank) + 2;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const values = [...counts.keys()].sort((a, b) => a - b);
  const groups = [...counts.values()].sort((a, b) => b - a);
  const flush = cards.every(card => card.suit === cards[0].suit);
  const straight = values.length === 5 && (values[4] - values[0] === 4 || values.join(',') === '2,3,4,5,14');
  if (flush && straight) return values[0] === 10 ? 'royal_flush' : 'straight_flush';
  if (groups[0] === 4) return 'four_of_a_kind';
  if (groups[0] === 3 && groups[1] === 2) return 'full_house';
  if (flush) return 'flush';
  if (straight) return 'straight';
  if (groups[0] === 3) return 'three_of_a_kind';
  if (groups[0] === 2 && groups[1] === 2) return 'two_pair';
  return values.some(value => value >= 11 && counts.get(value) === 2) ? 'jacks_or_better' : 'none';
}

export function isVideoPokerCommand(value: unknown): value is VideoPokerCommand {
  if (!isRecord(value) || !isRecord(value.input) || typeof value.input.requestId !== 'string') return false;
  const { input } = value;
  if (value.kind === 'start') {
    return hasFields(value, ['kind', 'input']) && hasFields(input, ['gameId', 'amount', 'requestId']) &&
      input.gameId === 'videopoker' && (creditCents(input.amount) ?? 0) > 0;
  }
  if (value.kind !== 'action' || !hasFields(value, ['kind', 'roundId', 'input', 'before']) ||
    !validRoundId(value.roundId) || !isRecord(value.before) || !hasFields(value.before, ['amount', 'cards']) ||
    (creditCents(value.before.amount) ?? 0) === 0 || !isHand(value.before.cards) ||
    !hasFields(input, ['action', 'version', 'requestId', 'holdIndices']) ||
    input.action !== 'draw' || input.version !== 0 || !Array.isArray(input.holdIndices)) return false;

  const indices = Array.from(input.holdIndices);
  return indices.length <= 5 && indices.every((index, position) =>
    Number.isInteger(index) && index >= 0 && index <= 4 && (position === 0 || indices[position - 1] < index));
}

export function sameVideoPokerPending(left: VideoPokerPending, right: VideoPokerPending) {
  if ('quarantined' in left || 'quarantined' in right) {
    return 'quarantined' in left && 'quarantined' in right && left.requestId === right.requestId;
  }
  if (left.input.requestId !== right.input.requestId) return false;
  if (left.kind === 'start') return right.kind === 'start' && left.input.amount === right.input.amount;
  return right.kind === 'action' && left.roundId === right.roundId && left.input.version === right.input.version &&
    left.input.holdIndices.length === right.input.holdIndices.length &&
    left.input.holdIndices.every((index, position) => index === right.input.holdIndices[position]) &&
    left.before.amount === right.before.amount && sameCards(left.before.cards, right.before.cards);
}

export function parseVideoPokerRound(value: unknown): VideoPokerRound {
  const invalid = () => new Error('La respuesta de la ronda de videopóquer es incompatible o está dañada');
  if (!isRecord(value) || value.gameId !== 'videopoker' || !validRoundId(value.roundId) ||
    !isRecord(value.result) || !isHand(value.result.cards) || creditCents(value.balance) === null) throw invalid();
  const stake = creditCents(value.amount);
  const payout = creditCents(value.payout);
  if (!stake || payout === null) throw invalid();
  const { cards } = value.result;
  const round = { roundId: value.roundId, amount: stake / 100, payout: payout / 100 };
  if (value.status === 'playing' && value.version === 0 && payout === 0 && hasFields(value.result, ['cards'])) {
    return { ...round, status: 'playing', version: 0, result: { cards } };
  }
  if (value.status === 'done' && value.version === 1 && hasFields(value.result, ['cards', 'hand'])) {
    const hand = classifyHand(cards);
    if (value.result.hand === hand && payout === stake * VIDEO_POKER_PAYOUTS[hand]) {
      return { ...round, status: 'done', version: 1, result: { cards, hand } };
    }
  }
  throw invalid();
}

export function matchesVideoPokerDraw(before: PlayingCard[], after: PlayingCard[], held: number[]) {
  return after.every((card, index) => held.includes(index) ? sameCard(before[index], card)
    : before.every(previous => cardKey(previous) !== cardKey(card)));
}

export function checkVideoPokerResponse(round: VideoPokerRound, command: VideoPokerCommand) {
  if (command.kind === 'start' && round.status === 'playing' && round.amount === command.input.amount) return;
  if (command.kind === 'action' && round.status === 'done' && round.roundId === command.roundId &&
    round.version === command.input.version + 1 && round.amount === command.before.amount &&
    matchesVideoPokerDraw(command.before.cards, round.result.cards, command.input.holdIndices)) return;
  throw new Error('El resultado no corresponde a la operación guardada');
}

export function checkVideoPokerTransition(before: VideoPokerRound, after: VideoPokerRound) {
  if (before.roundId === after.roundId && before.amount === after.amount) {
    if (before.status === 'playing' && after.status === 'done') {
      const held = before.result.cards.flatMap((card, index) => sameCard(card, after.result.cards[index]) ? [index] : []);
      if (matchesVideoPokerDraw(before.result.cards, after.result.cards, held)) return;
    } else if (before.version === after.version && before.payout === after.payout &&
      sameCards(before.result.cards, after.result.cards) &&
      (before.status === 'playing' || (after.status === 'done' && before.result.hand === after.result.hand))) return;
  }
  throw new Error('La lectura actual no coincide con la ronda confirmada');
}
