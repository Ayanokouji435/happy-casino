// Run after npm run build:server. No database or live accounts required.
const assert = require('node:assert/strict');
const { arcade } = require('../server/dist/packages/shared/src/types/arcade');
const { startGame, playMove, poker } = require('../server/dist/server/src/modules/games/arcade');
const { GamesService } = require('../server/dist/server/src/modules/games/games.service');

const zero = () => 0;
const start = (id, choice = 0, random = zero) => startGame(id, choice, random, 0);
const play = (id, state, move, now = 0) => playMove(id, state, move, zero, now);

// Simulate a restart with an expired Crash round. The second sweep sees a stale
// snapshot, as when another worker already settled under the same wallet lock.
async function checkSettlement(random, payout) {
  const row = { id: 'old', userId: 'demo', betId: 'bet', gameId: 'crash', state: start('crash', 0, random),
    amount: 10, version: 0, status: 'playing' };
  const snapshot = structuredClone(row);
  const wallet = { id: 'test', userId: 'demo', balance: 90 };
  const payments = [];
  const db = {
    $transaction: run => run(db),
    $queryRaw: async () => [],
    gameRound: {
      findMany: async () => [snapshot],
      findFirst: async () => row.status === 'playing' ? row : null,
      update: async ({ data }) => Object.assign(row, data, { version: row.version + data.version.increment }),
    },
    wallet: {
      findUniqueOrThrow: async () => wallet,
      update: async ({ data }) => Object.assign(wallet, data),
    },
    transaction: { create: async ({ data }) => payments.push(data.amount) },
    bet: { update: async ({ data }) => assert.equal(data.payout, payout) },
  };
  const service = new GamesService(db);
  await service.settleCrash();
  await service.settleCrash();
  assert.equal(row.status, 'done');
  assert.equal(row.version, 1);
  assert.equal(wallet.balance, 90 + payout);
  assert.deepEqual(payments, payout ? [payout] : []);
}

async function check() {
  await checkSettlement(zero, 15);
  await checkSettlement(n => n - 1, 0);
  assert.equal(new Set(arcade.map((g) => g.id)).size, 20);
  const service = new GamesService(null);
  let seed = 442;
  function random(max) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * max);
  }
  for (const game of arcade) {
    const { id, choices } = game;
    assert.throws(() => start(id, -1));
    assert.throws(() => start(id, Math.max(1, choices.length)));
    // The old endpoint must never send a new game to its Blackjack fallback.
    await assert.rejects(
      service.placeBet('demo', { gameId: id, amount: 1, requestId: 'example01' }),
      /Juego no admitido/,
    );
    for (let i = 0; i < 100; i++) {
      let s = start(id, i % Math.max(1, choices.length), random);
      let count = 0;
      while (s.view.moves.length) {
        assert.ok(++count < 100, id);
        assert.throws(() => play(id, s, 'invalid'));
        const move = s.view.moves[random(s.view.moves.length)];
        s = playMove(id, JSON.parse(JSON.stringify(s)), move, random, 1200);
      }
      assert.ok(Number.isFinite(s.view.factor) && s.view.factor >= 0, id);
      assert.deepEqual(s.hidden, []);
      assert.throws(() => play(id, s, 'Cobrar'));
    }
  }
  // A-2-3, A-2-3-4-5 and suit-independent ties.
  assert.ok(poker([12, 13, 27]).score < poker([0, 14, 28]).score);
  assert.equal(poker([12, 0, 1, 2, 3]).kind, 8);
  assert.equal(poker([12, 25, 5]).score, poker([38, 51, 18]).score);
  assert.ok(poker([0, 13, 26]).score > poker([0, 14, 28]).score);
  assert.equal(start('sicbo', 2).view.factor, 30);
  assert.equal(start('craps').view.factor, 0);
  assert.equal(start('plinko').view.factor, 10);
  assert.equal(start('wheel').view.factor, 2);
  assert.equal(start('limbo', 5).view.factor, 25);
  assert.equal(start('west').view.frames.length, 3);
  assert.equal(start('pharaoh', 0, (n) => n - 1).view.frames.length, 4);
  assert.equal(start('jaguar').view.frames.length, 10);
  assert.equal(play('scratch', start('scratch'), 'Revelar todo').view.factor, 6);
  const mines = start('mines');
  const safe = mines.view.moves.find((m) => !mines.hidden.includes(Number(m) - 1));
  play('mines', mines, safe);
  assert.throws(() => play('mines', mines, safe));
  assert.equal(play('mines', mines, 'Cobrar').view.factor, 1.19);
  const tower = start('tower');
  play('tower', tower, 'Centro');
  assert.equal(play('tower', tower, 'Izquierda').view.factor, 0);
  assert.equal(play('crash', start('crash'), 'Cobrar', 5000).view.factor, 1.5);
  assert.equal(
    play(
      'crash',
      start('crash', 0, (n) => n - 1),
      'Cobrar',
      0,
    ).view.factor,
    0,
  );
  console.log('OK: 20 games, 2000 deterministic rounds and rule checks');
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
