import { Controller, Get, Post, Patch, Body, Param, UseGuards } from '@nestjs/common';
import { OrdersService } from './orders.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('orders')
@UseGuards(JwtAuthGuard, RolesGuard)
export class OrdersController {
  constructor(private ordersService: OrdersService) {}
  @Get('menu')
  getMenu() { return this.ordersService.getMenu(); }
  @Get('tables')
  getTables() { return this.ordersService.getTables(); }
  @Post()
  @Roles('CLIENT')
  createOrder(@CurrentUser() user: any, @Body() body: any) { return this.ordersService.createOrder(user, body); }
  @Get('my-orders')
  @Roles('CLIENT')
  getMyOrders(@CurrentUser() user: any) { return this.ordersService.getMyOrders(user.id); }
  @Get('active')
  @Roles('BARTENDER', 'WAITER', 'ADMIN', 'MANAGER')
  getActiveOrders(@CurrentUser() user: any) { return this.ordersService.getActiveOrders(user); }
  @Get(':id')
  @Roles('CLIENT', 'BARTENDER', 'WAITER', 'ADMIN', 'MANAGER')
  getOrder(@CurrentUser() user: any, @Param('id') id: string) { return this.ordersService.getOrder(user, id); }
  @Patch(':id/status')
  @Roles('BARTENDER', 'WAITER', 'ADMIN', 'MANAGER')
  updateStatus(@Param('id') id: string, @Body() body: any, @CurrentUser() user: any) { return this.ordersService.updateStatus(user, id, body); }
}
