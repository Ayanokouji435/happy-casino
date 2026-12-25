import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Controller, Get, Patch, Post, Body, Param, UseGuards } from '@nestjs/common';
import { GamesService } from './games.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('games')
@UseGuards(JwtAuthGuard)
export class GamesController {
  constructor(private gamesService: GamesService) {}
  @Get()
  getGames() { return this.gamesService.getGames(); }
  @Get('pending')
  pending(@CurrentUser() user: any) { return this.gamesService.pendingRounds(user.id); }

  @Get('management')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'MANAGER')
  overview() { return this.gamesService.overview(); }

  @Patch('management/:id')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  configure(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) {
    return this.gamesService.configure(user, id, body);
  }

  @Get('blackjack/active')
  active(@CurrentUser() user: any) { return this.gamesService.activeBlackjack(user.id); }
  @Get('videopoker/active')
  activeVideoPoker(@CurrentUser() user: any) { return this.gamesService.activeVideoPoker(user.id); }
  @Post('play')
  play(@CurrentUser() user: any, @Body() body: any) { return this.gamesService.playArcade(user.id, body); }
  @Get(':id/active')
  activeArcade(@CurrentUser() user: any, @Param('id') id: string) { return this.gamesService.activeArcade(user.id, id); }
  @Get('rounds/:id')
  round(@CurrentUser() user: any, @Param('id') id: string) { return this.gamesService.getRound(user.id, id); }
  @Post('rounds/:id/actions')
  act(@CurrentUser() user: any, @Param('id') id: string, @Body() body: any) { return this.gamesService.act(user.id, id, body); }
  @Get(':id')
  game(@Param('id') id: string) { return this.gamesService.getGame(id); }
}
