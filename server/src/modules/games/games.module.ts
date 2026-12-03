import { Module } from '@nestjs/common';
import { GamesService } from './games.service';
import { GamesController } from './games.controller';
import { BetsController } from './bets.controller';

@Module({
  controllers: [GamesController, BetsController],
  providers: [GamesService],
})
export class GamesModule {}