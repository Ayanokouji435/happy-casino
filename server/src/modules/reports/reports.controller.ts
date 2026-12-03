import { Controller, Get, Query, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { ReportsService } from "./reports.service";

@Controller("reports")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("ADMIN", "MANAGER", "ACCOUNTANT")
export class ReportsController {
  constructor(private reports: ReportsService) {}
  @Get("revenue")
  async revenue(
    @Query() query: any,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader("Cache-Control", "no-store");
    return this.reports.revenue(query);
  }
  @Get("revenue.xlsx")
  async excel(@Query() query: any, @Res() response: Response) {
    const { buffer, filename } = await this.reports.workbook(query);
    response.setHeader("Cache-Control", "no-store");
    response.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${filename}"`,
    );
    response.send(buffer);
  }
}
