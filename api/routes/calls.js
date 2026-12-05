import express from 'express';
import fs from 'fs';
import path from 'path';
import { AppError, asyncHandler } from '../middleware/error.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { auditTranscript, calculateScore, transcribeAudio } from '../services.js';

export function createCallsRouter(pool, { upload, uploadsDir, broadcast }) {
  const router = express.Router();
  router.use(requireAuth);

  // Helper: recalculate and persist call score from call_rule_results
  async function recomputeCallScore(callId) {
    const { rows } = await pool.query(
      `SELECT crr.ai_status, crr.override_status, r.points, r.is_critical_fail
       FROM call_rule_results crr
       JOIN checklist_rules r ON r.id = crr.rule_id
       WHERE crr.call_id = $1`,
      [callId],
    );
    const { score, riskLevel, isAutomaticFail } = calculateScore(rows);
    const updated = await pool.query(
      `UPDATE calls SET score = $1, risk_level = $2, is_automatic_fail = $3 WHERE id = $4 RETURNING *`,
      [score, riskLevel, isAutomaticFail, callId],
    );
    return updated.rows[0];
  }

  // Background audit worker triggered asynchronously after upload
  async function processCallInBackground(callId, filePath) {
    try {
      await pool.query(
        `UPDATE audit_jobs SET status = 'PROCESSING', started_at = NOW() WHERE call_id = $1`,
        [callId],
      );
      await pool.query(`UPDATE calls SET status = 'PROCESSING' WHERE id = $1`, [callId]);

      const transcript = await transcribeAudio(filePath);
      const { rows: rules } = await pool.query(
        'SELECT * FROM checklist_rules WHERE is_active = TRUE ORDER BY created_at ASC',
      );
      const aiResults = await auditTranscript(transcript.fullText, rules);

      for (const r of aiResults) {
        await pool.query(
          `INSERT INTO call_rule_results (call_id, rule_id, ai_status, ai_reason)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (call_id, rule_id) DO UPDATE
           SET ai_status = EXCLUDED.ai_status, ai_reason = EXCLUDED.ai_reason`,
          [callId, r.ruleId, r.status, r.reason || ''],
        );
      }

      const scoredRows = rules.map((rule) => {
        const match = aiResults.find((a) => a.ruleId === rule.id);
        return {
          points: rule.points,
          is_critical_fail: rule.is_critical_fail,
          ai_status: match?.status || 'FAILED',
        };
      });
      const { score, riskLevel, isAutomaticFail } = calculateScore(scoredRows);
      const finalStatus = riskLevel === 'HIGH' ? 'NEEDS_REVIEW' : 'AUDITED';

      const { rows: updatedCalls } = await pool.query(
        `UPDATE calls
         SET transcript = $1, score = $2, risk_level = $3, is_automatic_fail = $4, status = $5
         WHERE id = $6
         RETURNING id, external_id, agent_name, status, score, risk_level, created_at`,
        [JSON.stringify(transcript), score, riskLevel, isAutomaticFail, finalStatus, callId],
      );

      await pool.query(
        `UPDATE audit_jobs SET status = 'COMPLETED', completed_at = NOW() WHERE call_id = $1`,
        [callId],
      );

      const call = updatedCalls[0];
      broadcast?.({
        type: riskLevel === 'HIGH' ? 'HIGH_RISK_ALERT' : 'CALL_AUDITED',
        callId: call.id,
        externalId: call.external_id,
        agentName: call.agent_name,
        score: Number(call.score),
        riskLevel: call.risk_level,
        status: call.status,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.error(`[JOB] Failed for call ${callId}:`, err.message);
      await pool.query(`UPDATE calls SET status = 'FAILED' WHERE id = $1`, [callId]).catch(() => {});
      await pool
        .query(
          `UPDATE audit_jobs SET status = 'FAILED', error_message = $1, completed_at = NOW() WHERE call_id = $2`,
          [err.message, callId],
        )
        .catch(() => {});
    }
  }

  // Server-side paginated + filtered calls list
  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
      const offset = (page - 1) * limit;

      const conditions = [];
      const params = [];

      if (req.query.search) {
        params.push(`%${req.query.search}%`);
        conditions.push(`(external_id ILIKE $${params.length} OR agent_name ILIKE $${params.length})`);
      }
      if (req.query.riskLevel && req.query.riskLevel !== 'ALL') {
        params.push(req.query.riskLevel);
        conditions.push(`risk_level = $${params.length}`);
      }
      if (req.query.status && req.query.status !== 'ALL') {
        params.push(req.query.status);
        conditions.push(`status = $${params.length}`);
      }

      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM calls ${where}`, params);
      const total = countRes.rows[0].total;

      const listParams = [...params, limit, offset];
      const { rows } = await pool.query(
        `SELECT id, external_id, agent_name, audio_url, status, score, risk_level, is_automatic_fail, created_at
         FROM calls ${where}
         ORDER BY created_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams,
      );

      res.json({
        items: rows.map((r) => ({ ...r, score: Number(r.score) })),
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      });
    }),
  );

  // Aggregated dashboard analytics
  router.get(
    '/analytics',
    asyncHandler(async (_req, res) => {
      const summaryRes = await pool.query(`
        SELECT
          COUNT(*)::int AS total_calls,
          COALESCE(ROUND(AVG(score), 1), 0)::float AS avg_score,
          COUNT(*) FILTER (WHERE risk_level = 'HIGH')::int AS high_risk_count,
          COUNT(*) FILTER (WHERE risk_level = 'MEDIUM')::int AS medium_risk_count,
          COUNT(*) FILTER (WHERE risk_level = 'LOW')::int AS low_risk_count,
          COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_count
        FROM calls
      `);

      const trendRes = await pool.query(`
        SELECT external_id, agent_name, score::float AS score, risk_level, created_at
        FROM calls
        ORDER BY created_at DESC
        LIMIT 10
      `);

      const ruleStatsRes = await pool.query(`
        SELECT r.name, r.category,
               COUNT(*) FILTER (WHERE COALESCE(crr.override_status, crr.ai_status) = 'PASSED')::int AS passed,
               COUNT(*) FILTER (WHERE COALESCE(crr.override_status, crr.ai_status) = 'FAILED')::int AS failed
        FROM checklist_rules r
        LEFT JOIN call_rule_results crr ON crr.rule_id = r.id
        WHERE r.is_active = TRUE
        GROUP BY r.id, r.name, r.category
        ORDER BY r.name ASC
      `);

      res.json({
        summary: summaryRes.rows[0],
        trend: trendRes.rows.reverse(),
        ruleStats: ruleStatsRes.rows,
      });
    }),
  );

  // Async upload + background transcription/audit job
  router.post(
    '/upload',
    requireRole('ADMIN', 'AUDITOR'),
    upload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) {
        throw new AppError(400, 'Audio file is required', 'VALIDATION_ERROR');
      }

      const agentName = (req.body?.agentName || '').trim() || 'Agent';
      const externalId = `CALL-${Date.now().toString().slice(-5)}`;
      const audioUrl = `uploads/${req.file.filename}`;

      const { rows } = await pool.query(
        `INSERT INTO calls (external_id, agent_name, uploaded_by, audio_url, status)
         VALUES ($1, $2, $3, $4, 'QUEUED')
         RETURNING id, external_id, agent_name, audio_url, status, score, risk_level, created_at`,
        [externalId, agentName, req.user.id, audioUrl],
      );
      const call = rows[0];

      await pool.query(`INSERT INTO audit_jobs (call_id, status) VALUES ($1, 'QUEUED')`, [call.id]);
      await pool.query(
        `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
         VALUES ($1, 'CALL_UPLOADED', 'CALL', $2, $3)`,
        [req.user.id, call.id, `Uploaded ${call.external_id} for ${agentName}`],
      );

      // Run background transcription + AI audit asynchronously
      setImmediate(() => processCallInBackground(call.id, req.file.path));

      res.status(202).json({ ...call, score: Number(call.score) });
    }),
  );

  // Full call workspace details
  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const callRes = await pool.query('SELECT * FROM calls WHERE id = $1', [req.params.id]);
      if (callRes.rows.length === 0) throw new AppError(404, 'Call not found', 'NOT_FOUND');

      const resultsRes = await pool.query(
        `SELECT r.id AS rule_id, r.name, r.description, r.required_phrase, r.category, r.points, r.is_critical_fail,
                crr.ai_status, crr.ai_reason, crr.override_status, crr.override_justification
         FROM call_rule_results crr
         JOIN checklist_rules r ON r.id = crr.rule_id
         WHERE crr.call_id = $1
         ORDER BY r.created_at ASC`,
        [req.params.id],
      );

      const notesRes = await pool.query(
        `SELECT n.id, n.timestamp_ms, n.text, n.created_at, u.name AS author_name
         FROM call_notes n
         LEFT JOIN users u ON u.id = n.author_id
         WHERE n.call_id = $1
         ORDER BY n.timestamp_ms ASC, n.created_at ASC`,
        [req.params.id],
      );

      const jobRes = await pool.query(
        `SELECT status, error_message, started_at, completed_at FROM audit_jobs WHERE call_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [req.params.id],
      );

      res.json({
        call: { ...callRes.rows[0], score: Number(callRes.rows[0].score) },
        results: resultsRes.rows,
        notes: notesRes.rows,
        job: jobRes.rows[0] || null,
      });
    }),
  );

  router.post(
    '/:id/override',
    requireRole('ADMIN', 'AUDITOR'),
    asyncHandler(async (req, res) => {
      const { ruleId, status, justification = 'Manual Auditor Override' } = req.body || {};
      if (!ruleId || !['PASSED', 'FAILED'].includes(status)) {
        throw new AppError(400, 'ruleId and status (PASSED|FAILED) are required', 'VALIDATION_ERROR');
      }

      const updated = await pool.query(
        `UPDATE call_rule_results
         SET override_status = $1, override_justification = $2, overridden_by = $3, updated_at = NOW()
         WHERE call_id = $4 AND rule_id = $5
         RETURNING id`,
        [status, justification, req.user.id, req.params.id, ruleId],
      );
      if (updated.rowCount === 0) throw new AppError(404, 'Call rule result not found', 'NOT_FOUND');

      const call = await recomputeCallScore(req.params.id);
      await pool.query(
        `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
         VALUES ($1, 'RULE_OVERRIDDEN', 'CALL', $2, $3)`,
        [req.user.id, req.params.id, `Overrode rule ${ruleId} to ${status}`],
      );

      broadcast?.({
        type: 'CALL_UPDATED',
        callId: call.id,
        externalId: call.external_id,
        agentName: call.agent_name,
        score: Number(call.score),
        riskLevel: call.risk_level,
        status: call.status,
        timestamp: new Date().toISOString(),
      });

      res.json({ ...call, score: Number(call.score) });
    }),
  );

  router.post(
    '/:id/notes',
    requireRole('ADMIN', 'AUDITOR'),
    asyncHandler(async (req, res) => {
      const { timestampMs = 0, text } = req.body || {};
      if (!text) throw new AppError(400, 'Note text is required', 'VALIDATION_ERROR');

      const callCheck = await pool.query('SELECT id FROM calls WHERE id = $1', [req.params.id]);
      if (callCheck.rows.length === 0) throw new AppError(404, 'Call not found', 'NOT_FOUND');

      const { rows } = await pool.query(
        `INSERT INTO call_notes (call_id, author_id, timestamp_ms, text)
         VALUES ($1, $2, $3, $4)
         RETURNING id, timestamp_ms, text, created_at`,
        [req.params.id, req.user.id, Math.max(0, Number(timestampMs) || 0), text],
      );

      res.status(201).json({ ...rows[0], author_name: req.user.name });
    }),
  );

  router.post(
    '/:id/submit',
    requireRole('ADMIN', 'AUDITOR'),
    asyncHandler(async (req, res) => {
      const callCheck = await pool.query('SELECT id FROM calls WHERE id = $1', [req.params.id]);
      if (callCheck.rows.length === 0) throw new AppError(404, 'Call not found', 'NOT_FOUND');

      await recomputeCallScore(req.params.id);
      const { rows } = await pool.query(
        `UPDATE calls SET status = 'COMPLETED', submitted_at = NOW() WHERE id = $1 RETURNING *`,
        [req.params.id],
      );

      await pool.query(
        `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
         VALUES ($1, 'AUDIT_SUBMITTED', 'CALL', $2, $3)`,
        [req.user.id, req.params.id, `Submitted final audit for ${rows[0].external_id}`],
      );

      res.json({ ...rows[0], score: Number(rows[0].score) });
    }),
  );

  router.delete(
    '/:id',
    requireRole('ADMIN'),
    asyncHandler(async (req, res) => {
      const { rows } = await pool.query('DELETE FROM calls WHERE id = $1 RETURNING id, external_id, audio_url', [
        req.params.id,
      ]);
      if (rows.length === 0) throw new AppError(404, 'Call not found', 'NOT_FOUND');

      const deleted = rows[0];
      if (deleted.audio_url?.startsWith('uploads/') && deleted.audio_url !== 'uploads/sample.mp3') {
        const filePath = path.join(uploadsDir, path.basename(deleted.audio_url));
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }

      await pool.query(
        `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
         VALUES ($1, 'CALL_DELETED', 'CALL', $2, $3)`,
        [req.user.id, deleted.id, `Deleted call ${deleted.external_id}`],
      );

      res.json({ success: true });
    }),
  );

  return router;
}
