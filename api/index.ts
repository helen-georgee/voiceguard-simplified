import type { IncomingMessage, ServerResponse } from 'http';
import { createNestApp } from '../src/app.factory';

let cachedHandler: any = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    const parsed = new URL(req.url, 'http://localhost');
    const forwardedPath = parsed.searchParams.get('__path');
    if (forwardedPath !== null) {
      parsed.searchParams.delete('__path');
      const qs = parsed.searchParams.toString();
      req.url = `/api/${forwardedPath}${qs ? `?${qs}` : ''}`;
    }
  }

  if (!cachedHandler) {
    const app = await createNestApp({ autoSeed: true });
    cachedHandler = app.getHttpAdapter().getInstance();
  }
  return cachedHandler(req, res);
}
