import express from 'express';
import { AppError, asyncHandler } from '../middleware/error.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export function createAdminRouter(pool) {
  const router = express.Router();
  router.use(requireAuth, requireRole('ADMIN'));

  router.get(
    '/users',
    asyncHandler(async (_req, res) => {
      const { rows } = await pool.query(
        'SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC',
      );
      res.json(rows);
    }),
  );

  router.patch(
    '/users/:id/role',
    asyncHandler(async (req, res) => {
      const { role } = req.body || {};
      if (!['ADMIN', 'AUDITOR', 'VIEWER'].includes(role)) {
        throw new AppError(400, 'Role must be ADMIN, AUDITOR, or VIEWER', 'VALIDATION_ERROR');
      }

      const { rows } = await pool.query(
        'UPDATE users SET role = $1 WHERE id = $2 RETURNING id, name, email, role, created_at',
        [role, req.params.id],
      );
      if (rows.length === 0) throw new AppError(404, 'User not found', 'NOT_FOUND');

      await pool.query(
        `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
         VALUES ($1, 'ROLE_UPDATED', 'USER', $2, $3)`,
        [req.user.id, rows[0].id, `Changed ${rows[0].email} role to ${role}`],
      );

      res.json(rows[0]);
    }),
  );

  router.delete(
    '/users/:id',
    asyncHandler(async (req, res) => {
      if (req.params.id === req.user.id) {
        throw new AppError(400, 'Cannot delete your own admin account', 'SELF_DELETE');
      }
      const { rowCount } = await pool.query('DELETE FROM users WHERE id = $1', [req.params.id]);
      if (rowCount === 0) throw new AppError(404, 'User not found', 'NOT_FOUND');
      res.json({ success: true });
    }),
  );

  router.get(
    '/logs',
    asyncHandler(async (req, res) => {
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
      const offset = (page - 1) * limit;

      const countRes = await pool.query('SELECT COUNT(*)::int AS total FROM activity_logs');
      const total = countRes.rows[0].total;

      const { rows } = await pool.query(
        `SELECT l.id, l.action, l.entity_type, l.entity_id, l.details, l.created_at,
                u.name AS actor_name, u.email AS actor_email, u.role AS actor_role
         FROM activity_logs l
         LEFT JOIN users u ON u.id = l.user_id
         ORDER BY l.created_at DESC
         LIMIT $1 OFFSET $2`,
        [limit, offset],
      );

      res.json({ items: rows, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
    }),
  );

  return router;
}
