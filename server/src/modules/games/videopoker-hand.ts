import type { PlayingCard, VideoPokerHand } from '@happy-casino/shared';

const rankValue: Record<string, number> = {
  A: 14, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7,
  '8': 8, '9': 9, '10': 10, J: 11, Q: 12, K: 13,
};

export function evaluateVideoPokerHand(cards: readonly PlayingCard[]): VideoPokerHand {
  const counts = new Map<number, number>();
  const ranks = cards.map(({ rank }) => rankValue[rank]).sort((a, b) => a - b);
  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1);

  const groups = [...counts.entries()];
  const flush = cards.every(({ suit }) => suit === cards[0].suit);
  const unique = [...new Set(ranks)];
  const straight = unique.length === 5 &&
    (unique[4] - unique[0] === 4 || unique.join(',') === '2,3,4,5,14');
  const royal = straight && unique.join(',') === '10,11,12,13,14';
  const multiplicities = groups.map(([, count]) => count).sort((a, b) => b - a);

  if (flush && royal) return 'royal_flush';
  if (flush && straight) return 'straight_flush';
  if (multiplicities[0] === 4) return 'four_of_a_kind';
  if (multiplicities[0] === 3 && multiplicities[1] === 2) return 'full_house';
  if (flush) return 'flush';
  if (straight) return 'straight';
  if (multiplicities[0] === 3) return 'three_of_a_kind';
  if (multiplicities[0] === 2 && multiplicities[1] === 2) return 'two_pair';
  if (multiplicities[0] === 2 && groups.find(([rank, count]) => count === 2)![0] >= 11) return 'jacks_or_better';
  return 'none';
}
