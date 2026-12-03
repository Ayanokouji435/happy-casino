import { Controller, Get, Post, Body, Param, UseGuards, Headers, HttpCode, Req } from '@nestjs/common';
import type { Request } from 'express';
import { MachinesService } from './machines.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('machines')
export class MachinesController {
  constructor(private machinesService: MachinesService) {}
  @Post('register')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'MANAGER')
  register(@CurrentUser() user: any, @Body() body: any, @Req() request: Request) { return this.machinesService.register(user, body, request.socket.remoteAddress); }
  // Deliberately not a user JWT endpoint: ping() verifies a narrowly-scoped grant.
  @Post(':serial/ping')
  @HttpCode(200)
  ping(@Param('serial') serial: string, @Headers('authorization') authorization?: string) { return this.machinesService.ping(serial, authorization); }
  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'MANAGER')
  findAll(@CurrentUser() user: any) { return this.machinesService.findAll(user); }
}
