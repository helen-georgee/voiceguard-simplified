import type { IncomingMessage, ServerResponse } from 'http';
import { createNestApp } from '../src/app.factory';

let cachedHandler: any = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!cachedHandler) {
    const app = await createNestApp({ autoSeed: true });
    cachedHandler = app.getHttpAdapter().getInstance();
  }
  return cachedHandler(req, res);
}
