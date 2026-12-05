import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { AppError } from './error.js';

const getJwtSecret = () => process.env.JWT_SECRET || 'voiceguard-dev-secret-change-in-prod';

export function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name, role: user.role },
    getJwtSecret(),
    { expiresIn: '15m' },
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, getJwtSecret());
}

export function generateRefreshToken() {
  return crypto.randomBytes(40).toString('hex');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return next(new AppError(401, 'Authentication token required', 'UNAUTHORIZED'));
  }

  try {
    const payload = verifyAccessToken(token);
    req.user = { id: payload.sub, email: payload.email, name: payload.name, role: payload.role };
    next();
  } catch {
    next(new AppError(401, 'Invalid or expired access token', 'TOKEN_EXPIRED'));
  }
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required', 'UNAUTHORIZED'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, `Requires role: ${roles.join(' or ')}`, 'FORBIDDEN'));
    }
    next();
  };
}
