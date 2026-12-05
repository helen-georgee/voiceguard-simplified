import express from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { fileURLToPath } from 'url';
import { createCorsMiddleware, createRateLimiter, sanitizeInputs, securityHeaders } from './middleware/security.js';
import { errorHandler } from './middleware/error.js';
import { createAuthRouter } from './routes/auth.js';
import { createCallsRouter } from './routes/calls.js';
import { createRulesRouter } from './routes/rules.js';
import { createAdminRouter } from './routes/admin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp({ pool, broadcast = () => {}, rateLimitMax = 200 } = {}) {
  const uploadsDir = path.join(__dirname, 'uploads');
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

  const upload = multer({
    storage: multer.diskStorage({
      destination: uploadsDir,
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname) || '.mp3';
        cb(null, `call-${Date.now()}${ext}`);
      },
    }),
    limits: { fileSize: 25 * 1024 * 1024 },
  });

  const app = express();
  app.use(securityHeaders);
  app.use(createCorsMiddleware());
  app.use(createRateLimiter({ windowMs: 60_000, max: rateLimitMax }));
  app.use(express.json({ limit: '1mb' }));
  app.use(sanitizeInputs);
  app.use('/uploads', express.static(uploadsDir));

  // Health check endpoint (required for cloud readiness probes)
  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', db: 'connected', timestamp: new Date().toISOString() });
    } catch (err) {
      res.status(503).json({ status: 'error', db: 'disconnected', message: err.message });
    }
  });

  // Versioned REST API (/api/v1/...)
  app.use('/api/v1/auth', createAuthRouter(pool));
  app.use('/api/v1/calls', createCallsRouter(pool, { upload, uploadsDir, broadcast }));
  app.use('/api/v1/rules', createRulesRouter(pool));
  app.use('/api/v1', createAdminRouter(pool));

  app.use(errorHandler);
  return app;
}
