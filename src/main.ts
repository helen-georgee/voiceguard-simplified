import express from 'express';
import path from 'path';
import { WebSocketServer } from 'ws';
import { createNestApp } from './app.factory';
import { DbService } from './common/db.service';

const PORT = process.env.PORT || 3000;

async function bootstrap() {
  const app = await createNestApp({ autoSeed: true });
  const publicDir = path.join(process.cwd(), 'public');
  const expressApp = app.getHttpAdapter().getInstance();

  expressApp.use(express.static(publicDir));
  expressApp.get(/^(?!\/api\/).*/, (_req: any, res: any) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  const server = app.getHttpServer();
  const wss = new WebSocketServer({ server, path: '/ws' });
  const db = app.get(DbService);
  db.setBroadcaster((event: any) => {
    const payload = JSON.stringify(event);
    for (const client of wss.clients) {
      if (client.readyState === 1) client.send(payload);
    }
  });

  await app.listen(PORT);
  console.log(`VoiceGuard NestJS running on http://localhost:${PORT} (WS: /ws)`);
}

bootstrap().catch((err) => {
  console.error('Failed to start NestJS app:', err);
  process.exit(1);
});
