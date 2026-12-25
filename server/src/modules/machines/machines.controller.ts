import { Controller, Patch, Get, Post, Body, Param, UseGuards, Headers, HttpCode, Req } from '@nestjs/common';
import type { Request } from 'express';
import { MachinesService } from './machines.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('machines')
export class MachinesController {
  constructor(private machinesService: MachinesService) {}
  @Post('pairing')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'MANAGER')
  pairing(@CurrentUser() user: any, @Body() body: any) {
    return this.machinesService.pairing(user, body);
  }

  @Post('claim')
  claim(@Body() body: any, @Req() request: Request) {
    return this.machinesService.claim(body, request.socket.remoteAddress);
  }

  @Patch(':serial/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'MANAGER')
  status(@CurrentUser() user: any, @Param('serial') serial: string, @Body() body: any) {
    return this.machinesService.status(user, serial, body);
  }

  @Post('register')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'MANAGER')
  register(@CurrentUser() user: any, @Body() body: any, @Req() request: Request) { return this.machinesService.register(user, body, request.socket.remoteAddress); }
  // Deliberately not a user JWT endpoint: ping() verifies a narrowly-scoped grant.
  @Post(':serial/ping')
  @HttpCode(200)
  ping(@Param('serial') serial: string, @Headers('authorization') authorization: string, @Req() request: Request) { return this.machinesService.ping(serial, authorization, request.socket.remoteAddress); }
  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'MANAGER')
  findAll(@CurrentUser() user: any) { return this.machinesService.findAll(user); }
}
