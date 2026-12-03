import { Controller, Get, Post, Body, UseGuards } from '@nestjs/common';
import { GamesService } from './games.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../database/prisma.service';

@Controller('bets')
@UseGuards(JwtAuthGuard)
export class BetsController {
  constructor(private gamesService: GamesService, private prisma: PrismaService) {}

  @Post()
  placeBet(@CurrentUser() user: any, @Body() body: any) {
    return this.gamesService.placeBet(user.id, body);
  }

  @Get('me')
  myBets(@CurrentUser() user: any) {
    return this.prisma.bet.findMany({
      where: { userId: user.id },
      include: { game: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }
}