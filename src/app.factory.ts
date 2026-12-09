import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { DbService } from './common/db.service';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { createRateLimiter, getCorsOptions, SanitizePipe, securityHeaders } from './common/security';

export interface CreateAppOptions {
  pool?: any;
  broadcast?: (event: any) => void;
  rateLimitMax?: number;
  autoSeed?: boolean;
}

export async function createNestApp(options: CreateAppOptions = {}) {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  const db = app.get(DbService);

  if (options.pool) db.setPool(options.pool);
  if (options.broadcast) db.setBroadcaster(options.broadcast);

  app.enableCors(getCorsOptions());
  app.use(securityHeaders);
  app.use(createRateLimiter({ windowMs: 60_000, max: options.rateLimitMax ?? 200 }));
  app.useGlobalPipes(new SanitizePipe());

  if (options.autoSeed) {
    app.use(async (_req: any, _res: any, next: any) => {
      try {
        await db.ensureSeeded();
        next();
      } catch (err) {
        next(err);
      }
    });
  }

  app.useGlobalFilters(new AllExceptionsFilter());
  await app.init();
  return app;
}
