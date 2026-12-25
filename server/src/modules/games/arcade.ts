import { BadRequestException } from '@nestjs/common';
import { arcade, ArcadeId, ArcadeView } from '../../../../packages/shared/src/types/arcade';

type Random = (limit: number) => number;
export interface ArcadeState {
  view: ArcadeView;
  hidden: number[];
  start?: number;
  choice: number;
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const ranks = '23456789TJQKA';
const rank = (card: number) => card % 13;
const card = (c: number) => ranks[rank(c)].replace('T', '10') + '♠♥♦♣'[Math.floor(c / 13)];
const value = (c: number) => ((rank(c) + 1) % 13) + 1;
const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
function shuffled(n: number, random: Random) {
  const a = range(n);
  for (let i = n - 1; i > 0; i--) {
    const j = random(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function done(s: ArcadeState, message: string, factor: number) {
  s.view.message = message;
  s.view.factor = factor;
  s.view.moves = [];
  s.hidden = [];
  return s;
}
function wait(s: ArcadeState, message: string, moves: string[], factor = 0) {
  Object.assign(s.view, { message, moves, factor });
  return s;
}

// Same category, then groups by size, then kickers. Aces can start a straight.
export function poker(cards: number[]) {
  const three = cards.length === 3;
  const r = cards.map(rank).sort((a, b) => b - a);
  const groups = [...new Set(r)];
  const count = (x: number) => r.filter((v) => v === x).length;
  const flush = cards.every((c) => Math.floor(c / 13) === Math.floor(cards[0] / 13));
  const low = r[0] === 12 && r[1] === r.length - 2;
  const straight = groups.length === r.length && (low || r[0] - r[r.length - 1] === r.length - 1);
  if (straight && low) groups.push(groups.shift()!);
  groups.sort((a, b) => count(b) - count(a));
  const top = count(groups[0]),
    second = count(groups[1]);
  const kind =
    straight && flush
      ? 8
      : top === 4
        ? 7
        : top === 3 && second === 2
          ? 6
          : three && top === 3
            ? 5
            : flush
              ? three
                ? 3
                : 5
              : straight
                ? 4
                : top === 3
                  ? 3
                  : second === 2
                    ? 2
                    : top === 2
                      ? 1
                      : 0;
  const name = [
    'Carta alta',
    'Pareja',
    'Dos pares',
    three ? 'Color' : 'Trío',
    'Escalera',
    three ? 'Trío' : 'Color',
    'Full',
    'Póquer',
    'Escalera de color',
  ][kind];
  const opens = kind > 0 || (three ? r[0] >= 10 : r[0] === 12 && r[1] === 11);
  const score = range(5).reduce((total, i) => total * 14 + (groups[i] ?? -1) + 1, kind);
  return { kind, name, opens, score };
}
function baccarat(s: ArcadeState) {
  const draw = () => s.hidden.pop()!;
  const a = [draw(), draw()],
    b = [draw(), draw()];
  const points = (hand: number[]) => sum(hand.map((c) => Math.min(value(c), 10))) % 10;
  if (Math.max(points(a), points(b)) < 8) {
    const bank = points(b);
    if (points(a) <= 5) {
      a.push(draw());
      const t = points([a[2]]);
      if (
        bank <= 2 ||
        (bank === 3 && t !== 8) ||
        (bank === 4 && t >= 2 && t <= 7) ||
        (bank === 5 && t >= 4 && t <= 7) ||
        (bank === 6 && (t === 6 || t === 7))
      )
        b.push(draw());
    } else if (bank <= 5) b.push(draw());
  }
  s.view.tiles = [...a.map(card), '·', ...b.map(card)];
  const p = points(a),
    q = points(b),
    winner = p === q ? 2 : p > q ? 0 : 1;
  return done(
    s,
    'Jugador ' + p + '  ·  Banca ' + q,
    winner === s.choice ? [2, 1.95, 9][winner] : winner === 2 ? 1 : 0,
  );
}
function roll(s: ArcadeState, random: Random, sic = false) {
  const dice = range(sic ? 3 : 2).map(() => random(6) + 1);
  s.view.tiles = dice.map((n) => '⚀⚁⚂⚃⚄⚅'[n - 1]);
  const total = sum(dice),
    label = 'Suma ' + total;
  if (sic) {
    const triple = new Set(dice).size === 1;
    return done(
      s,
      label + (triple ? ' · Triple' : ''),
      (triple ? 2 : total <= 10 ? 0 : 1) === s.choice ? (triple ? 30 : 2) : 0,
    );
  }
  const point = s.hidden[0];
  if (point) {
    if (total === point || total === 7) return done(s, label + ' · Punto ' + point, total === point ? 2 : 0);
  } else {
    if ([7, 11, 2, 3, 12].includes(total)) return done(s, label, [7, 11].includes(total) ? 2 : 0);
    s.hidden = [total];
  }
  return wait(s, label + ' · Repite el ' + s.hidden[0] + ' antes del 7', ['Tirar dados']);
}
function slots(id: ArcadeId, s: ArcadeState, random: Random) {
  const frames: string[][] = [];
  let factor = 0;
  if (id === 'pharaoh') {
    let turns = 1;
    for (let i = 0; i < turns; i++) {
      const row = range(5).map(() => ['☥', '☀', '◆', '☾', '▲', '🪲'][random(6)]);
      const base = row.find((v) => v !== '🪲');
      const end = row.findIndex((v) => v !== '🪲' && v !== base);
      factor += [0, 0, 0, 3, 8, 20][end < 0 ? 5 : end];
      if (!i && row.filter((v) => v === '🪲').length >= 2) turns = 4;
      frames.push(row);
    }
  } else if (id === 'west') {
    let row: string[] = [],
      turns = 1;
    for (let i = 0; i < turns; i++) {
      row = range(5).map((k) => (row[k] === '🪙' ? '🪙' : ['🪙', '★', '♠', '🌵', '♣'][random(5)]));
      const coins = row.filter((v) => v === '🪙').length;
      if (i === 0 && coins >= 2) turns = 3;
      factor = [0, 0, 0, 2, 5, 15][coins];
      frames.push(row);
    }
  } else {
    const draw = () => ['🐆', '🌿', '💎', '🌺', '☀'][random(5)];
    let grid = range(9).map(draw);
    for (let i = 1; i <= 10; i++) {
      frames.push(grid);
      const lines = [
        [0, 1, 2],
        [3, 4, 5],
        [6, 7, 8],
        [0, 3, 6],
        [1, 4, 7],
        [2, 5, 8],
      ].filter((line) => line.every((k) => grid[k] === grid[line[0]]));
      if (!lines.length) break;
      factor += lines.length * 2 * i;
      const removed = new Set(lines.flat()),
        next = [...grid];
      for (let c = 0; c < 3; c++) {
        const keep = [c, c + 3, c + 6].filter((k) => !removed.has(k)).map((k) => grid[k]);
        for (let j = 2; j >= 0; j--) next[j * 3 + c] = keep.pop() ?? draw();
      }
      grid = next;
    }
  }
  s.view.frames = frames;
  s.view.tiles = frames[frames.length - 1];
  return done(
    s,
    frames.length === 1
      ? 'Giro completo'
      : id === 'jaguar'
        ? 'Cascadas · ' + frames.length
        : 'Giros extra · ' + (frames.length - 1),
    factor,
  );
}
export function startGame(id: ArcadeId, choice: number, random: Random, now = Date.now()): ArcadeState {
  const game = arcade.find((g) => g.id === id)!;
  if (!Number.isInteger(choice) || choice < 0 || choice >= Math.max(1, game.choices.length))
    throw new BadRequestException('Selección inválida');
  const v: ArcadeView = { tiles: [], message: '', moves: [], factor: 0 };
  const s: ArcadeState = { view: v, choice, hidden: [] };
  if (game.category === 'Cartas') s.hidden = shuffled(52, random);
  const take = () => s.hidden.pop()!;
  switch (id) {
    case 'baccarat':
      return baccarat(s);
    case 'dragon':
    case 'war': {
      const a = take(),
        b = take();
      v.tiles = [card(a), card(b)];
      if (id === 'war') {
        if (rank(a) === rank(b)) return wait(s, 'Empate · elige cómo continuar', ['Guerra', 'Retirarme']);
        return done(s, rank(a) > rank(b) ? 'Gana tu carta' : 'Gana la banca', rank(a) > rank(b) ? 2 : 0);
      }
      const win = value(a) === value(b) ? 2 : value(a) > value(b) ? 0 : 1;
      return done(s, game.choices[win], win === choice ? (win === 2 ? 12 : 2) : win === 2 ? 0.5 : 0);
    }
    case 'three':
    case 'caribbean': {
      const n = id === 'three' ? 3 : 5;
      s.hidden = s.hidden.slice(0, n * 2);
      const hand = s.hidden.slice(0, n);
      v.tiles = [...hand.map(card), '·', ...range(n).map((i) => (n === 5 && !i ? card(s.hidden[n]) : '?'))];
      return wait(s, poker(hand).name + ' · Tu mano a la izquierda', ['Seguir', 'Retirarme']);
    }
    case 'reddog': {
      const a = take(),
        b = take(),
        c = take();
      const gap = Math.abs(rank(a) - rank(b)) - 1;
      const inside = (rank(a) - rank(c)) * (rank(b) - rank(c)) < 0;
      v.tiles = [card(a), card(c), card(b)];
      return done(
        s,
        gap < 0 ? 'Pareja' : gap === 0 ? 'Consecutivas' : inside ? 'Dentro' : 'Fuera',
        gap < 0 ? (rank(a) === rank(c) ? 12 : 1) : gap === 0 ? 1 : inside ? ([0, 12, 6, 4][gap] ?? 2) : 0,
      );
    }
    case 'hilo':
      v.tiles = [card(take())];
      return hiLo(s, 1);
    case 'sicbo':
    case 'craps':
      return roll(s, random, id === 'sicbo');
    case 'wheel': {
      const i = random(20);
      const winner = i < 10 ? 0 : i < 15 ? 1 : i < 18 ? 2 : i === 18 ? 3 : 4;
      v.tiles = [game.choices[winner]];
      v.marks = [i];
      return done(s, 'Sector ' + (i + 1) + ' de 20', choice === winner ? [2, 3, 5, 10, 15][winner] : 0);
    }
    case 'bingo': {
      const cols = range(5).map((i) =>
        shuffled(15, random)
          .slice(0, 5)
          .map((x) => String(i * 15 + x + 1)),
      );
      v.tiles = range(25).map((i) => cols[i % 5][Math.floor(i / 5)]);
      v.tiles[12] = '★';
      v.marks = [];
      s.hidden = shuffled(75, random).map((x) => x + 1);
      return wait(s, 'Centro libre · 0 de 35', ['Sacar 5 bolas']);
    }
    case 'mines':
      v.tiles = range(16).map(() => '?');
      s.hidden = shuffled(16, random).slice(0, 3);
      return wait(
        s,
        'Elige una casilla',
        range(16).map((i) => String(i + 1)),
      );
    case 'plinko': {
      const steps = range(8).map(() => random(2)),
        bin = sum(steps);
      v.tiles = steps.map((x) => (x ? '↘' : '↙'));
      v.marks = steps;
      return done(s, 'Canal ' + (bin + 1), [10, 4, 2, 0.5, 0.2, 0.5, 2, 4, 10][bin]);
    }
    case 'limbo':
    case 'crash': {
      const target = parseFloat(game.choices[choice]);
      const limit = Math.min(10000, Math.floor(9700000 / (1 + random(100000))));
      v.target = target;
      if (id === 'limbo') {
        v.tiles = [(limit / 100).toFixed(2) + '×'];
        return done(s, 'Objetivo ' + target + '×', limit >= target * 100 ? target : 0);
      }
      s.hidden = [Math.max(100, limit)];
      s.start = now;
      return wait(s, 'Cobro automático a ' + target + '×', ['Cobrar']);
    }
    case 'tower':
      v.tiles = [];
      s.hidden = range(8).map(() => random(3));
      return wait(s, 'Piso 1 de 8', ['Izquierda', 'Centro', 'Derecha']);
    case 'scratch':
      s.hidden = range(9).map(() => random(5));
      v.tiles = range(9).map(() => '?');
      return wait(s, 'Destapa el boleto', [...range(9).map((i) => String(i + 1)), 'Revelar todo']);
    case 'pharaoh':
    case 'west':
    case 'jaguar':
      return slots(id, s, random);
  }
}

function hiLo(s: ArcadeState, factor: number) {
  const v = s.view,
    last = v.tiles[v.tiles.length - 1];
  const r = ranks.indexOf(last.length === 3 ? 'T' : last[0]);
  const moves = ['Mayor', 'Menor'].filter((_, i) => s.hidden.some((c) => (i ? rank(c) < r : rank(c) > r)));
  if (v.tiles.length > 1) moves.push('Cobrar');
  return wait(s, 'Carta actual ' + last, moves, factor);
}
export function playMove(id: ArcadeId, s: ArcadeState, move: string, random: Random, now = Date.now()) {
  const v = s.view;
  if (typeof move !== 'string' || !v.moves.includes(move)) throw new BadRequestException('Movimiento inválido');
  if (move === 'Cobrar' && id !== 'crash') return done(s, 'Cobro confirmado', v.factor);
  if (move === 'Retirarme') return done(s, 'Retirada', 0.5);
  switch (id) {
    case 'war': {
      const [a, b] = s.hidden.slice(3, 5);
      v.tiles = [card(a), card(b)];
      return done(s, 'Guerra · Tu carta a la izquierda', rank(a) >= rank(b) ? 2 : 0);
    }
    case 'three':
    case 'caribbean': {
      const n = s.hidden.length / 2;
      const player = s.hidden.slice(0, n),
        house = s.hidden.slice(n);
      v.tiles = [...player.map(card), '·', ...house.map(card)];
      const a = poker(player),
        b = poker(house);
      const win = id === 'three' ? 2 : [2, 2, 3, 4, 5, 6, 8, 15, 30][a.kind];
      return done(
        s,
        a.name + ' · ' + (b.opens ? b.name : 'La banca no abre'),
        !b.opens ? 1.5 : a.score === b.score ? 1 : a.score > b.score ? win : 0,
      );
    }
    case 'hilo': {
      const last = v.tiles[v.tiles.length - 1];
      const r = ranks.indexOf(last.length === 3 ? 'T' : last[0]);
      const wins = (c: number) => (move === 'Mayor' ? rank(c) > r : rank(c) < r);
      const count = s.hidden.filter(wins).length;
      const next = s.hidden.pop()!;
      v.tiles.push(card(next));
      if (!wins(next)) return done(s, 'Fin de la secuencia', 0);
      const factor = Math.floor((v.factor * 97 * (s.hidden.length + 1)) / count) / 100;
      return v.tiles.length === 6 ? done(s, 'Cinco aciertos', factor) : hiLo(s, factor);
    }
    case 'craps':
      return roll(s, random);
    case 'bingo': {
      v.marks.push(...s.hidden.splice(0, 5));
      const lines = range(5).flatMap((i) => [range(5).map((j) => 5 * i + j), range(5).map((j) => 5 * j + i)]);
      lines.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]);
      if (lines.some((line) => line.every((i) => i === 12 || v.marks.includes(Number(v.tiles[i])))))
        return done(s, '¡Línea completa!', 2);
      return v.marks.length === 35
        ? done(s, 'Sin línea', 0)
        : wait(s, v.marks.length + ' de 35 bolas', ['Sacar 5 bolas']);
    }
    case 'mines':
    case 'scratch': {
      const mine = id === 'mines';
      for (let i = 0; i < v.tiles.length; i++) {
        if (move === 'Revelar todo' || move === String(i + 1))
          v.tiles[i] = mine ? '◆' : ['★', '♣', '♥', '♠', '♦'][s.hidden[i]];
      }
      if (mine && s.hidden.includes(Number(move) - 1)) {
        for (const index of s.hidden) v.tiles[index] = '✹';
        return done(s, 'Encontraste una mina', 0);
      }
      const left = v.tiles.flatMap((tile, i) => (tile === '?' ? [String(i + 1)] : []));
      if (!mine) {
        const stars = v.tiles.filter((x) => x === '★').length;
        return left.length
          ? wait(s, 'Estrellas · ' + stars, [...left, 'Revelar todo'])
          : done(s, 'Estrellas · ' + stars, stars >= 5 ? 6 : stars >= 3 ? 2 : 0);
      }
      const factor =
        Math.floor((97 * 16 * 15 * 14) / (left.length * (left.length - 1) * (left.length - 2))) / 100;
      return left.length === 3
        ? done(s, 'Todas las gemas', factor)
        : wait(s, 'Gemas · ' + (16 - left.length), [...left, 'Cobrar'], factor);
    }
    case 'tower': {
      const index = v.moves.indexOf(move);
      const hit = s.hidden[v.tiles.length] === index;
      v.tiles.push(['←', '↑', '→'][index] + (hit ? ' ✹' : ' ◆'));
      if (hit) return done(s, 'Puerta con trampa', 0);
      const factor = Math.floor(100 * 1.45 ** v.tiles.length) / 100;
      return v.tiles.length === 8
        ? done(s, '¡Cima alcanzada!', factor)
        : wait(
            s,
            'Piso ' + (v.tiles.length + 1) + ' de 8',
            ['Izquierda', 'Centro', 'Derecha', 'Cobrar'],
            factor,
          );
    }
    case 'crash': {
      const at = Math.min(v.target * 100, 100 + Math.floor(Math.max(0, now - s.start) / 40));
      const lost = at >= s.hidden[0];
      v.tiles = [((lost ? s.hidden[0] : at) / 100).toFixed(2) + '×'];
      return done(s, lost ? 'Caída' : 'Cobro confirmado', lost ? 0 : at / 100);
    }
    default:
      throw new BadRequestException('Juego sin acciones');
  }
}
