import express from 'express';
import { AppError, asyncHandler } from '../middleware/error.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export function createRulesRouter(pool) {
  const router = express.Router();
  router.use(requireAuth);

  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      const { rows } = await pool.query(
        'SELECT * FROM checklist_rules WHERE is_active = TRUE ORDER BY created_at ASC',
      );
      res.json(rows);
    }),
  );

  router.post(
    '/',
    requireRole('ADMIN'),
    asyncHandler(async (req, res) => {
      const { name, description = '', requiredPhrase, category = 'General', points = 10, isCriticalFail = false } =
        req.body || {};

      if (!name || !requiredPhrase) {
        throw new AppError(400, 'Rule name and requiredPhrase are required', 'VALIDATION_ERROR');
      }
      if (Number(points) < 0) {
        throw new AppError(400, 'Points must be 0 or greater', 'VALIDATION_ERROR');
      }

      const { rows } = await pool.query(
        `INSERT INTO checklist_rules (name, description, required_phrase, category, points, is_critical_fail)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [name, description, requiredPhrase, category, Number(points), Boolean(isCriticalFail)],
      );

      await pool.query(
        `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
         VALUES ($1, 'RULE_CREATED', 'RULE', $2, $3)`,
        [req.user.id, rows[0].id, `Created rule "${rows[0].name}"`],
      );

      res.status(201).json(rows[0]);
    }),
  );

  router.put(
    '/:id',
    requireRole('ADMIN'),
    asyncHandler(async (req, res) => {
      const existing = await pool.query('SELECT * FROM checklist_rules WHERE id = $1', [req.params.id]);
      if (existing.rows.length === 0) throw new AppError(404, 'Rule not found', 'NOT_FOUND');

      const cur = existing.rows[0];
      const { name, description, requiredPhrase, category, points, isCriticalFail } = req.body || {};

      const { rows } = await pool.query(
        `UPDATE checklist_rules
         SET name = $1, description = $2, required_phrase = $3, category = $4, points = $5, is_critical_fail = $6
         WHERE id = $7
         RETURNING *`,
        [
          name ?? cur.name,
          description ?? cur.description,
          requiredPhrase ?? cur.required_phrase,
          category ?? cur.category,
          points !== undefined ? Number(points) : cur.points,
          isCriticalFail !== undefined ? Boolean(isCriticalFail) : cur.is_critical_fail,
          req.params.id,
        ],
      );

      await pool.query(
        `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
         VALUES ($1, 'RULE_UPDATED', 'RULE', $2, $3)`,
        [req.user.id, rows[0].id, `Updated rule "${rows[0].name}"`],
      );

      res.json(rows[0]);
    }),
  );

  router.delete(
    '/:id',
    requireRole('ADMIN'),
    asyncHandler(async (req, res) => {
      const { rowCount } = await pool.query('DELETE FROM checklist_rules WHERE id = $1', [req.params.id]);
      if (rowCount === 0) throw new AppError(404, 'Rule not found', 'NOT_FOUND');

      await pool.query(
        `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
         VALUES ($1, 'RULE_DELETED', 'RULE', $2, $3)`,
        [req.user.id, req.params.id, `Deleted rule ${req.params.id}`],
      );

      res.json({ success: true });
    }),
  );

  return router;
}
