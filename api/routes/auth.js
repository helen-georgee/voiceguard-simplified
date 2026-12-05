import express from 'express';
import bcrypt from 'bcrypt';
import { AppError, asyncHandler } from '../middleware/error.js';
import {
  generateRefreshToken,
  hashToken,
  requireAuth,
  signAccessToken,
} from '../middleware/auth.js';

const REFRESH_DAYS = 7;

export function createAuthRouter(pool) {
  const router = express.Router();

  async function issueTokenPair(user) {
    const accessToken = signAccessToken(user);
    const refreshToken = generateRefreshToken();
    const expiresAt = new Date(Date.now() + REFRESH_DAYS * 86400 * 1000);

    await pool.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
      [user.id, hashToken(refreshToken), expiresAt],
    );

    return {
      accessToken,
      refreshToken,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    };
  }

  router.post(
    '/register',
    asyncHandler(async (req, res) => {
      const { name, email, password } = req.body || {};
      if (!name || !email || !password || password.length < 6) {
        throw new AppError(400, 'Name, valid email, and password (6+ chars) are required', 'VALIDATION_ERROR');
      }

      const normalizedEmail = email.toLowerCase();
      const existing = await pool.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
      if (existing.rows.length > 0) {
        throw new AppError(409, 'Email is already registered', 'EMAIL_EXISTS');
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const inserted = await pool.query(
        `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'VIEWER')
         RETURNING id, name, email, role`,
        [name, normalizedEmail, passwordHash],
      );

      const user = inserted.rows[0];
      await pool.query(
        `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
         VALUES ($1, 'USER_REGISTERED', 'USER', $2, $3)`,
        [user.id, user.id, `${user.email} registered as VIEWER`],
      );

      res.status(201).json(await issueTokenPair(user));
    }),
  );

  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const { email, password } = req.body || {};
      if (!email || !password) {
        throw new AppError(400, 'Email and password are required', 'VALIDATION_ERROR');
      }

      const result = await pool.query(
        'SELECT id, name, email, password_hash, role FROM users WHERE email = $1',
        [email.toLowerCase()],
      );
      const user = result.rows[0];
      if (!user || !(await bcrypt.compare(password, user.password_hash))) {
        throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
      }

      await pool.query(
        `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
         VALUES ($1, 'USER_LOGIN', 'USER', $2, $3)`,
        [user.id, user.id, `${user.email} signed in`],
      );

      res.json(await issueTokenPair(user));
    }),
  );

  router.post(
    '/refresh',
    asyncHandler(async (req, res) => {
      const { refreshToken } = req.body || {};
      if (!refreshToken) {
        throw new AppError(400, 'Refresh token is required', 'VALIDATION_ERROR');
      }

      const tokenHash = hashToken(refreshToken);
      const found = await pool.query(
        `SELECT rt.id, rt.user_id, rt.expires_at, rt.revoked, u.name, u.email, u.role
         FROM refresh_tokens rt
         JOIN users u ON u.id = rt.user_id
         WHERE rt.token_hash = $1`,
        [tokenHash],
      );

      const record = found.rows[0];
      if (!record || record.revoked || new Date(record.expires_at) < new Date()) {
        throw new AppError(401, 'Refresh token is invalid or expired', 'INVALID_REFRESH_TOKEN');
      }

      // Rotate: revoke old token before issuing new pair
      await pool.query('UPDATE refresh_tokens SET revoked = TRUE WHERE id = $1', [record.id]);

      const user = { id: record.user_id, name: record.name, email: record.email, role: record.role };
      res.json(await issueTokenPair(user));
    }),
  );

  router.post(
    '/logout',
    asyncHandler(async (req, res) => {
      const { refreshToken } = req.body || {};
      if (refreshToken) {
        await pool.query('UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash = $1', [
          hashToken(refreshToken),
        ]);
      }
      res.json({ success: true });
    }),
  );

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
