import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { jwtSecret } from '../../config/jwt-secret';
import { MachinesController } from './machines.controller';
import { MachinesService } from './machines.service';
import { TablesController } from './tables.controller';
import { TablesService } from './tables.service';

@Module({
  imports: [JwtModule.registerAsync({ useFactory: () => ({ secret: jwtSecret() }) })],
  controllers: [MachinesController, TablesController],
  providers: [MachinesService, TablesService],
})
export class MachinesModule {}