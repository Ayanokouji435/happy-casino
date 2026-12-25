import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { lockPhysicalOperation } from '../../common/physical-lock';
import { randomInt } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { cents, credits, exactBody, walletCommand, ledgerMovement } from '../../common/credits';
import type { CasinoGame, PlayInput, BlackjackAction, VideoPokerAction, DiceResult, PlayingCard, RoundResponse, VideoPokerResult } from '@happy-casino/shared';
// Use the emitted shared module when running the compiled CommonJS server.
import { VIDEO_POKER_PAYOUTS } from '../../../../packages/shared/src/types/play';
import { evaluateVideoPokerHand } from './videopoker-hand';

import { arcade, isArcade, ArcadeCommand } from '../../../../packages/shared/src/types/arcade';
import { startGame, playMove, ArcadeState } from './arcade';

const CATALOG = [
  ...arcade.map(({id,name})=>({id,name,type:id.toUpperCase(),minBet:1,maxBet:100})),
  { id: 'slots', name: 'Tragaperras', type: 'SLOTS', minBet: 1, maxBet: 100 },
  { id: 'roulette', name: 'Ruleta', type: 'ROULETTE', minBet: 1, maxBet: 500 },
  { id: 'blackjack', name: 'Blackjack', type: 'BLACKJACK', minBet: 5, maxBet: 1000 },
  { id: 'dice', name: 'Dados', type: 'DICE', minBet: 1, maxBet: 100 },
  { id: 'keno', name: 'Keno', type: 'KENO', minBet: 1, maxBet: 100 },
  { id: 'videopoker', name: 'Videopóquer', type: 'VIDEOPOKER', minBet: 1, maxBet: 100 },
];
const SELECTION_FIELDS: Partial<Record<CasinoGame, string>> = { roulette: 'color', dice: 'pick', keno: 'numbers' };
const KENO_MULTIPLIERS = [0, 0, 4, 25];
const SYMBOLS = ['🍒', '🍋', '🍊', '⭐', '💎', '7️⃣'];
type State = RoundResponse['result'] & { deck?: PlayingCard[] };
const score = (hand: PlayingCard[]) => {
  let total = hand.reduce((sum, card) => sum + card.value, 0);
  let aces = hand.filter(card => card.rank === 'A').length;
  while (total > 21 && aces-- > 0) total -= 10;
  return total;
};

@Injectable()
export class GamesService {
  constructor(private prisma: PrismaService) {}
  private sweep?: NodeJS.Timeout;
  private stopping = false;
  private readonly log = new Logger(GamesService.name);

  onModuleInit() {
    const run = async () => {
      try { await this.settleCrash(); }
      catch { this.log.error('No se pudo consultar Crash. Se reintentará en el próximo ciclo.'); }
      if (!this.stopping) this.sweep = setTimeout(run, 1000);
    };
    void run();
  }

  onModuleDestroy() {
    this.stopping = true;
    clearTimeout(this.sweep);
  }

  // Use the persisted time and limit, including after a server restart.
  async settleCrash() {
    const rounds = await this.prisma.gameRound.findMany({
      where: { gameId: 'crash', status: 'playing' },
      select: { id: true, userId: true, state: true },
    });
    for (const candidate of rounds) {
      try {
        const state = candidate.state as unknown as ArcadeState;
        const stop = Math.min(state.view.target * 100, state.hidden[0]);
        if (100 + Math.floor((Date.now() - state.start) / 40) < stop) continue;
        await this.prisma.$transaction(async tx => {
          // Same lock as manual cashout. Even a disabled account must settle an existing round.
          const { userId } = candidate;
          await tx.$queryRaw`SELECT id FROM "Wallet" WHERE "userId" = ${userId} FOR UPDATE`;
          const round = await tx.gameRound.findFirst({
            where: { id: candidate.id, userId, gameId: 'crash', status: 'playing' },
          });
          if (!round) return;
          const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
          const next = playMove('crash', round.state as unknown as ArcadeState, 'Cobrar', this.random);
          await this.finishMove(tx, wallet, cents(wallet.balance, false), round, next);
        });
      } catch { this.log.error('Error al liquidar la ronda ' + candidate.id); }
    }
  }

  private async finishMove(tx: import('@prisma/client').Prisma.TransactionClient,
    wallet: import('@prisma/client').Wallet, balance: number,
    previous: import('@prisma/client').GameRound, state: ArcadeState) {
    const live = state.view.moves.length > 0;
    const payout = live ? 0 : Math.floor(cents(previous.amount) * Math.round(state.view.factor * 100) / 100);
    if (payout) await ledgerMovement(tx, wallet, balance, payout, 'WIN', 'Pago de demostración: ' + previous.gameId);
    if (!live) await tx.bet.update({
      where: { id: previous.betId }, data: { status: payout ? 'WON' : 'LOST', payout: credits(payout) },
    });
    const round = await tx.gameRound.update({
      where: { id: previous.id }, data: { state: JSON.parse(JSON.stringify(state)),
        status: live ? 'playing' : 'done', settledAt: live ? null : new Date(), payout: credits(payout),
        version: { increment: 1 } },
    });
    return this.response(round, credits(balance + payout));
  }

  pendingRounds(userId: string) {
    return this.prisma.gameRound.findMany({
      where: { userId, status: 'playing' }, select: { gameId: true, amount: true, id: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async overview() {
    await this.prisma.game.createMany({ data: CATALOG, skipDuplicates: true });
    const ids = CATALOG.map(game => game.id);
    const games = await this.prisma.game.findMany({ where: { id: { in: ids } }, orderBy: { name: 'asc' } });
    const totals = await this.prisma.bet.groupBy({
      by: ['gameId', 'status'], where: { gameId: { in: ids } },
      _count: true, _sum: { amount: true, payout: true },
    });
    return games.map(game => {
      const stats = { rounds: 0, wins: 0, pending: 0, wagered: 0, paid: 0 };
      for (const row of totals.filter(t => t.gameId === game.id)) {
        if (row.status === 'PENDING') { stats.pending = row._count; continue; }
        stats.rounds += row._count;
        if (row.status === 'WON') stats.wins = row._count;
        stats.wagered += row._sum.amount ?? 0;
        stats.paid += row._sum.payout ?? 0;
      }
      return { ...game, ...stats };
    });
  }

  configure(actor: { id: string; role: string }, id: string, body: any) {
    exactBody(body, ['minBet', 'maxBet', 'isActive']);
    const min = cents(body.minBet), max = cents(body.maxBet);
    const definition = CATALOG.find(g => g.id === id);
    if (!definition || typeof body.isActive !== 'boolean' || min > max || max > 100000)
      throw new BadRequestException('Comprueba el juego y los límites de 0,01 a 1000 créditos');
    const data = { minBet: credits(min), maxBet: credits(max), isActive: body.isActive };
    return this.prisma.$transaction(async tx => {
      await lockPhysicalOperation(tx, actor, { protectActor: true });
      return tx.game.upsert({ where: { id }, create: { ...definition, ...data }, update: data });
    });
  }

  // Internal seam for deterministic tests, never configurable by HTTP/client input.
  private random = (max: number) => randomInt(max);
  private makeDeck(): PlayingCard[] {
    const deck: PlayingCard[] = [];
    for (const suit of ['♠', '♥', '♦', '♣'] as const) {
      for (const rank of ['A','2','3','4','5','6','7','8','9','10','J','Q','K']) {
        deck.push({ rank, suit, value: rank === 'A' ? 11 : ['J','Q','K'].includes(rank) ? 10 : Number(rank) });
      }
    }
    for (let index = deck.length - 1; index > 0; index--) {
      const next = this.random(index + 1);
      [deck[index], deck[next]] = [deck[next], deck[index]];
    }
    return deck;
  }
  private draw(state: Pick<State, 'deck'>) {
    const card = state.deck?.shift();
    if (!card) throw new BadRequestException('Mazo no disponible');
    return card;
  }
  private async provision(tx: any, id: string) {
    const definition = CATALOG.find(game => game.id === id);
    if (!definition) throw new BadRequestException('Juego no admitido');
    const game = await tx.game.upsert({ where: { id }, update: {}, create: definition });
    if (!game.isActive || game.type.toLowerCase() !== id) throw new BadRequestException('Juego no disponible');
    return game;
  }
  private catalogReady = false;
  async getGames() {
    if (!this.catalogReady) {
      await this.prisma.game.createMany({ data: CATALOG, skipDuplicates: true });
      this.catalogReady = true;
    }
    return this.prisma.game.findMany({ where: { id: { in: CATALOG.map(game => game.id) }, isActive: true } });
  }
  async getGame(id: string) {
    const game = (await this.getGames()).find(game => game.id === id);
    if (!game) throw new NotFoundException('Juego no disponible');
    return game;
  }
  private response(round: any, balance: number): RoundResponse {
    const state = round.state as State;
    let result: RoundResponse['result'];
    if (isArcade(round.gameId)) {
      const game = round.state as ArcadeState;
      const view = {...game.view};
      if (round.gameId==='crash' && round.status==='playing') {
        view.elapsed = Math.max(0,Date.now()-game.start);
        view.stopped = 100+Math.floor(view.elapsed/40)>=Math.min(game.hidden[0],view.target*100);
      }
      result = {arcade:view};
    } else if (round.gameId === 'blackjack') {
      result = {
        player: state.player, dealer: round.status === 'playing' ? state.dealer.slice(0, 1) : state.dealer,
        playerScore: score(state.player),
        ...(round.status === 'done' ? { dealerScore: score(state.dealer) } : {}),
      };
    } else if (round.gameId === 'slots') result = { reels: state.reels };
    else if (round.gameId === 'dice') result = { pick: state.pick, dice: state.dice, total: state.total };
    else if (round.gameId === 'keno') result = { numbers: state.numbers, drawn: state.drawn, hits: state.hits };
    else if (round.gameId === 'videopoker') {
      const visible: VideoPokerResult = round.status === 'done'
        ? { cards: state.cards, hand: state.hand }
        : { cards: state.cards };
      result = visible;
    } else result = { number: state.number, color: state.color };
    return { roundId: round.id, gameId: round.gameId, amount: round.amount, status: round.status, version: round.version, payout: round.payout, balance, result };
  }
  async placeBet(userId: string, input: PlayInput) {
    if (isArcade(input?.gameId) || !CATALOG.some(game => game.id === input?.gameId)) throw new BadRequestException('Juego no admitido');
    const selectionField = SELECTION_FIELDS[input.gameId];
    exactBody(input, ['gameId', 'amount', 'requestId', ...(selectionField ? [selectionField] : [])]);
    if (input.gameId === 'roulette' && input.color !== 'red' && input.color !== 'black') throw new BadRequestException('Selección inválida');
    if (input.gameId === 'dice' && input.pick !== 'low' && input.pick !== 'high') throw new BadRequestException('Selección de dados inválida');
    if (input.gameId === 'keno') {
      if (!Array.isArray(input.numbers) || input.numbers.length !== 3) {
        throw new BadRequestException('Keno requiere tres enteros distintos del 1 al 10');
      }
      const numbers = [...input.numbers];
      if (numbers.some(number => !Number.isInteger(number) || number < 1 || number > 10) || new Set(numbers).size !== 3) {
        throw new BadRequestException('Keno requiere tres enteros distintos del 1 al 10');
      }
      input = { ...input, numbers: numbers.sort((a, b) => a - b) };
    }
    const stake = cents(input.amount);
    const selection = input.gameId === 'keno' ? input.numbers : input.gameId === 'dice' ? input.pick : input.color ?? null;
    const fingerprint = JSON.stringify(['bet', input.gameId, stake, selection]);
    return walletCommand(this.prisma, userId, input.requestId, fingerprint, async (tx, wallet, balance) => {
      const game = await this.provision(tx, input.gameId);
      if (stake < cents(game.minBet) || stake > cents(game.maxBet)) throw new BadRequestException('Apuesta fuera de límites');
      if (input.gameId === 'videopoker' && await tx.gameRound.findFirst({ where: { userId, gameId: 'videopoker', status: 'playing' } })) {
        throw new ConflictException('Ya tienes una ronda de videopóquer activa');
      }
      if (balance < stake) throw new BadRequestException('Saldo insuficiente');
      if (input.gameId === 'blackjack' && await tx.gameRound.findFirst({ where: { userId, gameId: 'blackjack', status: 'playing' } })) {
        throw new ConflictException('Ya tienes una ronda de Blackjack activa');
      }
      let state: State; let payout = 0;
      const status = input.gameId === 'blackjack' || input.gameId === 'videopoker' ? 'playing' : 'done';
      if (input.gameId === 'slots') {
        const reels = Array.from({ length: 3 }, () => SYMBOLS[this.random(SYMBOLS.length)]);
        state = { reels };
        payout = reels.every(symbol => symbol === reels[0]) ? stake * 5 : 0;
      } else if (input.gameId === 'roulette') {
        const number = this.random(37);
        // Retain the existing red=odd/black=even demonstration rules, 0 always green.
        const color = number === 0 ? 'green' : number % 2 ? 'red' : 'black';
        state = { number, color };
        payout = color === input.color ? stake * 2 : 0;
      } else if (input.gameId === 'dice') {
        const dice: DiceResult['dice'] = [this.random(6) + 1, this.random(6) + 1];
        const total = dice[0] + dice[1];
        const won = input.pick === 'low' ? total <= 6 : total >= 8;
        state = { pick: input.pick, dice, total };
        payout = won ? stake * 2 : 0;
      } else if (input.gameId === 'keno') {
        const pool = Array.from({ length: 10 }, (_, index) => index + 1);
        const drawn = Array.from({ length: 3 }, () => pool.splice(this.random(pool.length), 1)[0]);
        const hits = drawn.filter(number => input.numbers.includes(number)).length;
        state = { numbers: input.numbers, drawn, hits };
        payout = stake * KENO_MULTIPLIERS[hits];
      } else if (input.gameId === 'videopoker') {
        const deck = this.makeDeck();
        state = { cards: deck.splice(0, 5), deck };
      } else {
        state = { deck: this.makeDeck(), player: [], dealer: [] };
        state.player = [this.draw(state), this.draw(state)];
        state.dealer = [this.draw(state), this.draw(state)];
      }
      await ledgerMovement(tx, wallet, balance, -stake, 'BET', `Apuesta de demostración: ${input.gameId}`);
      let after = balance - stake;
      if (payout) {
        await ledgerMovement(tx, wallet, after, payout, 'WIN', `Pago de demostración: ${input.gameId}`);
        after += payout;
      }
      const bet = await tx.bet.create({ data: { userId, gameId: game.id, amount: credits(stake), status: status === 'playing' ? 'PENDING' : payout ? 'WON' : 'LOST', payout: credits(payout) } });
      const round = await tx.gameRound.create({ data: { userId, gameId: game.id, betId: bet.id, amount: credits(stake), payout: credits(payout), status, settledAt: status === 'done' ? new Date() : null, state: state as any } });
      return this.response(round, credits(after));
    });
  }
  async act(userId: string, roundId: string, input: BlackjackAction | VideoPokerAction) {
    const isDraw = input?.action === 'draw';
    exactBody(input, ['action', 'version', 'requestId', ...(isDraw ? ['holdIndices'] : [])]);
    if (!['hit', 'stand', 'draw'].includes(input.action) || !Number.isSafeInteger(input.version) || input.version < 0) throw new BadRequestException('Acción inválida');
    const fingerprintParts = ['action', roundId, input.action, input.version];
    let holdIndices: number[];
    if (input.action === 'draw') {
      if (!Array.isArray(input.holdIndices) || input.holdIndices.length > 5) {
        throw new BadRequestException('Selecciona hasta cinco índices distintos del 0 al 4');
      }
      holdIndices = [...input.holdIndices];
      if (holdIndices.some(index => !Number.isInteger(index) || index < 0 || index > 4) || new Set(holdIndices).size !== holdIndices.length) {
        throw new BadRequestException('Selecciona hasta cinco índices distintos del 0 al 4');
      }
      holdIndices.sort((a, b) => a - b);
    }
    const fingerprint = JSON.stringify(isDraw ? [...fingerprintParts, holdIndices] : fingerprintParts);
    const gameId = isDraw ? 'videopoker' : 'blackjack';
    return walletCommand(this.prisma, userId, input.requestId, fingerprint, async (tx, wallet, balance) => {
      const round = await tx.gameRound.findFirst({ where: { id: roundId, userId, gameId } });
      if (!round) throw new NotFoundException('Ronda no disponible');
      if (round.status !== 'playing' || round.version !== input.version) throw new ConflictException('La ronda cambió o ya terminó; vuelve a consultar');
      const state = round.state as unknown as State;
      if (isDraw) {
        const cards = state.cards.map((card, index) => {
          const { rank, suit, value } = holdIndices.includes(index) ? card : this.draw(state);
          return { rank, suit, value };
        });
        const hand = evaluateVideoPokerHand(cards);
        const payout = cents(round.amount) * VIDEO_POKER_PAYOUTS[hand];
        if (payout) await ledgerMovement(tx, wallet, balance, payout, 'WIN', 'Pago de videopóquer de demostración');
        await tx.bet.update({ where: { id: round.betId }, data: { status: payout ? 'WON' : 'LOST', payout: credits(payout) } });
        const updated = await tx.gameRound.update({
          where: { id: round.id },
          data: { state: { cards, hand }, status: 'done', settledAt: new Date(), version: { increment: 1 }, payout: credits(payout) },
        });
        return this.response(updated, credits(balance + payout));
      }
      if (input.action === 'hit') state.player.push(this.draw(state));
      const done = input.action === 'stand' || score(state.player) > 21;
      let payout = 0;
      if (done) {
        if (score(state.player) <= 21) {
          while (score(state.dealer) < 17) state.dealer.push(this.draw(state));
          const player = score(state.player), dealer = score(state.dealer), stake = cents(round.amount);
          payout = dealer > 21 || player > dealer ? stake * 2 : player === dealer ? stake : 0;
        }
        if (payout) await ledgerMovement(tx, wallet, balance, payout, 'WIN', 'Pago Blackjack de demostración');
        await tx.bet.update({ where: { id: round.betId }, data: { status: payout ? 'WON' : 'LOST', payout: credits(payout) } });
      }
      const updated = await tx.gameRound.update({ where: { id: round.id }, data: { state: state as any, status: done ? 'done' : 'playing', ...(done ? { settledAt: new Date() } : {}), version: { increment: 1 }, payout: credits(payout) } });
      return this.response(updated, credits(balance + payout));
    });
  }
  async getRound(userId: string, roundId: string) {
    const round = await this.prisma.gameRound.findFirst({ where: { id: roundId, userId } });
    if (!round) throw new NotFoundException('Ronda no disponible');
    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    return this.response(round, wallet.balance);
  }
  async activeArcade(userId:string,id:string) {
    if (!isArcade(id)) throw new NotFoundException('Juego desconocido');
    const round=await this.prisma.gameRound.findFirst({where:{userId,gameId:id,status:'playing'}});
    return round ? this.getRound(userId,round.id) : null;
  }

  async playArcade(userId:string, input:ArcadeCommand) {
    if (!isArcade(input?.gameId)) throw new BadRequestException('Juego desconocido');
    const {gameId,requestId}=input;
    const starting='amount' in input;
    exactBody(input,['gameId','requestId',...(starting?['amount','choice']:['roundId','version','move'])]);
    if(!starting && (typeof input.move!=='string'||input.move.length>40||typeof input.roundId!=='string'||!input.roundId||
      !Number.isSafeInteger(input.version)||input.version<0))throw new BadRequestException('Movimiento inválido');
    const fingerprint=JSON.stringify(['arcade',gameId,...(starting?[cents(input.amount),input.choice]:[input.roundId,input.version,input.move])]);
    return walletCommand(this.prisma,userId,requestId,fingerprint,async(tx,wallet,balance)=>{
      let state:ArcadeState;
      let stake:number;
      let previous:import('@prisma/client').GameRound | null=null;
      if(starting) {
        const game=await this.provision(tx,gameId);
        stake=cents(input.amount);
        if(stake<cents(game.minBet)||stake>cents(game.maxBet))throw new BadRequestException('Apuesta fuera de límites');
        if(await tx.gameRound.findFirst({where:{userId,gameId,status:'playing'}}))throw new ConflictException('Ya tienes una partida activa');
        if(stake>balance)throw new BadRequestException('Saldo insuficiente');
        state=startGame(gameId,input.choice,this.random);
        await ledgerMovement(tx,wallet,balance,-stake,'BET','Apuesta de demostración: '+gameId);
        balance-=stake;
      } else {
        previous=await tx.gameRound.findFirst({where:{id:input.roundId,userId,gameId}});
        if(!previous)throw new NotFoundException('Ronda no disponible');
        if (gameId === 'crash' && previous.status === 'done' && input.move === 'Cobrar')
          return this.response(previous, credits(balance));
        if(previous.status!=='playing'||previous.version!==input.version)throw new ConflictException('La partida cambió. Actualiza la ronda.');
        state=playMove(gameId,previous.state as unknown as ArcadeState,input.move,this.random);
        return this.finishMove(tx, wallet, balance, previous, state);
      }
      const live=state.view.moves.length>0;
      const payout=live?0:Math.floor(stake*Math.round(state.view.factor*100)/100);
      if(payout)await ledgerMovement(tx,wallet,balance,payout,'WIN','Pago de demostración: '+gameId);
      const outcome={payout:credits(payout),status:live?'PENDING':payout?'WON':'LOST'} as const;
      const data={state:JSON.parse(JSON.stringify(state)),status:live?'playing':'done',settledAt:live?null:new Date(),payout:outcome.payout};
      const entry={userId,gameId,amount:credits(stake)};
      const bet=await tx.bet.create({data:{...entry,...outcome}});
      const round=await tx.gameRound.create({data:{...entry,...data,betId:bet.id}});
      return this.response(round,credits(balance+payout));
    });
  }
  async activeBlackjack(userId: string) {
    const round = await this.prisma.gameRound.findFirst({ where: { userId, gameId: 'blackjack', status: 'playing' } });
    return round ? this.getRound(userId, round.id) : null;
  }
  async activeVideoPoker(userId: string) {
    const round = await this.prisma.gameRound.findFirst({ where: { userId, gameId: 'videopoker', status: 'playing' } });
    if (!round) return null;
    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    return this.response(round, wallet.balance);
  }
}
