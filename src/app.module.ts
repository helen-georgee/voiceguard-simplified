import { Module } from '@nestjs/common';
import { DbService } from './common/db.service';
import { AuthController } from './auth/auth.controller';
import { CallsController } from './calls/calls.controller';
import { RulesController } from './rules/rules.controller';
import { AdminController } from './admin/admin.controller';
import { JwtAuthGuard, RolesGuard } from './common/auth.guard';

@Module({
  controllers: [AuthController, CallsController, RulesController, AdminController],
  providers: [DbService, JwtAuthGuard, RolesGuard],
  exports: [DbService],
})
export class AppModule {}
