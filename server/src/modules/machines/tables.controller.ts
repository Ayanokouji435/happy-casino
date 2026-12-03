import {
  Controller,
  Get,
  Patch,
  Post,
  Body,
  Param,
  UseGuards,
} from "@nestjs/common";
import { TablesService } from "./tables.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";

@Controller("tables")
@UseGuards(JwtAuthGuard, RolesGuard)
export class TablesController {
  constructor(private tablesService: TablesService) {}
  @Get()
  getTables(@CurrentUser() user: any) {
    return this.tablesService.getTables(user);
  }
  @Get("dealers")
  @Roles("ADMIN", "MANAGER", "PIT_BOSS")
  getDealers() {
    return this.tablesService.getDealers();
  }
  @Patch(":id/assign")
  @Roles("ADMIN", "MANAGER", "PIT_BOSS")
  assignDealer(
    @CurrentUser() user: any,
    @Param("id") id: string,
    @Body() body: any,
  ) {
    return this.tablesService.assignDealer(user, id, body);
  }
  @Post(":id/rounds/start")
  @Roles("DEALER")
  start(@CurrentUser() user: any, @Param("id") id: string, @Body() body: any) {
    return this.tablesService.start(user, id, body);
  }
  @Post(":id/rounds/:roundId/finish")
  @Roles("DEALER")
  finish(
    @CurrentUser() user: any,
    @Param("id") id: string,
    @Param("roundId") roundId: string,
    @Body() body: any,
  ) {
    return this.tablesService.finish(user, id, roundId, body);
  }
  @Post(":id/rounds/:roundId/recover")
  @Roles("ADMIN", "MANAGER", "PIT_BOSS")
  recover(
    @CurrentUser() user: any,
    @Param("id") id: string,
    @Param("roundId") roundId: string,
    @Body() body: any,
  ) {
    return this.tablesService.finish(user, id, roundId, body, true);
  }
  @Get(":id/rounds")
  @Roles("ADMIN", "MANAGER", "PIT_BOSS", "DEALER")
  rounds(@CurrentUser() user: any, @Param("id") id: string) {
    return this.tablesService.rounds(user, id);
  }
  @Get(":id/rounds/:roundId")
  @Roles("ADMIN", "MANAGER", "PIT_BOSS", "DEALER")
  round(
    @CurrentUser() user: any,
    @Param("id") id: string,
    @Param("roundId") roundId: string,
  ) {
    return this.tablesService.rounds(user, id, roundId);
  }
}
