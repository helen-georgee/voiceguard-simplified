import { Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import path from 'path';
import { DbService } from './common/db.service';
import { AuthController } from './auth/auth.controller';
import { CallsController } from './calls/calls.controller';
import { RulesController } from './rules/rules.controller';
import { AdminController } from './admin/admin.controller';
import { JwtAuthGuard, RolesGuard } from './common/auth.guard';

const staticImports = process.env.VERCEL
  ? []
  : [
      ServeStaticModule.forRoot({
        rootPath: path.join(process.cwd(), 'public'),
        exclude: ['/api/(.*)'],
      }),
    ];

@Module({
  imports: [...staticImports],
  controllers: [AuthController, CallsController, RulesController, AdminController],
  providers: [DbService, JwtAuthGuard, RolesGuard],
  exports: [DbService],
})
export class AppModule {}
