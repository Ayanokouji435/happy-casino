import { Controller, Get, Post, Body, UseGuards } from '@nestjs/common';
import { WalletService } from './wallet.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { exactBody } from '../../common/credits';

@Controller('wallet')
@UseGuards(JwtAuthGuard)
export class WalletController {
  constructor(private walletService: WalletService) {}
  @Get()
  getWallet(@CurrentUser() user: any) { return this.walletService.getWallet(user.id); }
  @Get('policy')
  policy() { return { unit: 'demoCredits', demoDepositsEnabled: process.env.NODE_ENV === 'development' }; }
  @Get('transactions')
  getTx(@CurrentUser() user: any) { return this.walletService.getTransactions(user.id); }
  @Post('commands/resolve')
  resolve(@CurrentUser() user: any, @Body() body: any) {
    exactBody(body, ['requestId']);
    return this.walletService.resolveCommand(user.id, body.requestId);
  }
  @Post('deposit')
  deposit(@CurrentUser() user: any, @Body() body: any) {
    exactBody(body, ['amount', 'requestId']);
    return this.walletService.deposit(user.id, body.amount, body.requestId);
  }
  @Post('withdraw')
  withdraw(@CurrentUser() user: any, @Body() body: any) {
    exactBody(body, ['amount', 'requestId']);
    return this.walletService.withdraw(user.id, body.amount, body.requestId);
  }
}
