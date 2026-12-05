import http from 'http';
import { WebSocketServer } from 'ws';
import { pool } from './db/pool.js';
import { runSeed } from './db/seed.js';
import { createApp } from './app.js';

const PORT = process.env.PORT || 3001;

async function start() {
  if (process.env.AUTO_MIGRATE !== 'false') {
    await runSeed(pool);
  }

  const server = http.createServer();
  const wss = new WebSocketServer({ server, path: '/ws' });

  const broadcast = (event) => {
    const payload = JSON.stringify(event);
    for (const client of wss.clients) {
      if (client.readyState === 1) {
        client.send(payload);
      }
    }
  };

  const app = createApp({ pool, broadcast });
  server.on('request', app);

  server.listen(PORT, () => {
    console.log(`VoiceGuard API running on http://localhost:${PORT} (WS: /ws)`);
  });
}

start().catch((err) => {
  console.error('Failed to start API:', err);
  process.exit(1);
});
