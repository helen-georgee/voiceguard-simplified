import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Response } from 'express';
import { DbService } from '../common/db.service';
import { JwtAuthGuard, Roles, RolesGuard } from '../common/auth.guard';
import { auditTranscript, calculateScore, transcribeAudio } from '../common/audit.helpers';

@Controller('api/v1/calls')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CallsController {
  constructor(@Inject(DbService) private readonly db: DbService) {}

  private async recomputeCallScore(callId: string) {
    const { rows } = await this.db.query(
      `SELECT crr.ai_status, crr.override_status, r.points, r.is_critical_fail
       FROM call_rule_results crr
       JOIN checklist_rules r ON r.id = crr.rule_id
       WHERE crr.call_id = $1`,
      [callId],
    );
    const { score, riskLevel, isAutomaticFail } = calculateScore(rows);
    const updated = await this.db.query(
      `UPDATE calls
       SET score = $1, risk_level = $2, is_automatic_fail = $3
       WHERE id = $4
       RETURNING id, external_id, agent_name, audio_url, status, score, risk_level, is_automatic_fail, transcript, submitted_at, created_at`,
      [score, riskLevel, isAutomaticFail, callId],
    );
    return updated.rows[0];
  }

  private async processCallInBackground(callId: string, audioBuffer: Buffer, mimeType: string) {
    try {
      await this.db.query(`UPDATE audit_jobs SET status = 'PROCESSING', started_at = NOW() WHERE call_id = $1`, [callId]);
      await this.db.query(`UPDATE calls SET status = 'PROCESSING' WHERE id = $1`, [callId]);

      const transcript = await transcribeAudio(audioBuffer, mimeType);
      const { rows: rules } = await this.db.query(
        'SELECT * FROM checklist_rules WHERE is_active = TRUE ORDER BY created_at ASC',
      );
      const aiResults = await auditTranscript(transcript.fullText, rules);

      for (const r of aiResults) {
        await this.db.query(
          `INSERT INTO call_rule_results (call_id, rule_id, ai_status, ai_reason)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (call_id, rule_id) DO UPDATE
           SET ai_status = EXCLUDED.ai_status, ai_reason = EXCLUDED.ai_reason`,
          [callId, r.ruleId, r.status, r.reason || ''],
        );
      }

      const scoredRows = rules.map((rule: any) => {
        const match = aiResults.find((a) => a.ruleId === rule.id);
        return {
          points: rule.points,
          is_critical_fail: rule.is_critical_fail,
          ai_status: match?.status || 'FAILED',
        };
      });
      const { score, riskLevel, isAutomaticFail } = calculateScore(scoredRows);
      const finalStatus = transcript.error ? 'NEEDS_REVIEW' : riskLevel === 'HIGH' ? 'NEEDS_REVIEW' : 'AUDITED';

      const { rows: updatedCalls } = await this.db.query(
        `UPDATE calls
         SET transcript = $1, score = $2, risk_level = $3, is_automatic_fail = $4, status = $5
         WHERE id = $6
         RETURNING id, external_id, agent_name, status, score, risk_level, created_at`,
        [JSON.stringify(transcript), score, riskLevel, isAutomaticFail, finalStatus, callId],
      );

      await this.db.query(
        `UPDATE audit_jobs SET status = $1, error_message = $2, completed_at = NOW() WHERE call_id = $3`,
        [transcript.error ? 'FAILED' : 'COMPLETED', transcript.error || null, callId],
      );

      const call = updatedCalls[0];
      this.db.broadcast({
        type: riskLevel === 'HIGH' ? 'HIGH_RISK_ALERT' : 'CALL_AUDITED',
        callId: call.id,
        externalId: call.external_id,
        agentName: call.agent_name,
        score: Number(call.score),
        riskLevel: call.risk_level,
        status: call.status,
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      await this.db.query(`UPDATE calls SET status = 'FAILED' WHERE id = $1`, [callId]).catch(() => {});
      await this.db
        .query(`UPDATE audit_jobs SET status = 'FAILED', error_message = $1, completed_at = NOW() WHERE call_id = $2`, [
          err.message,
          callId,
        ])
        .catch(() => {});
    }
  }

  @Get()
  async list(
    @Query('page') pageRaw?: string,
    @Query('limit') limitRaw?: string,
    @Query('search') search?: string,
    @Query('riskLevel') riskLevel?: string,
    @Query('status') status?: string,
  ) {
    const page = Math.max(1, parseInt(pageRaw || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(limitRaw || '10', 10) || 10));
    const offset = (page - 1) * limit;

    const conditions: string[] = [];
    const params: any[] = [];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(external_id ILIKE $${params.length} OR agent_name ILIKE $${params.length})`);
    }
    if (riskLevel && riskLevel !== 'ALL') {
      params.push(riskLevel);
      conditions.push(`risk_level = $${params.length}`);
    }
    if (status && status !== 'ALL') {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRes = await this.db.query(`SELECT COUNT(*)::int AS total FROM calls ${where}`, params);
    const total = countRes.rows[0].total;

    const listParams = [...params, limit, offset];
    const { rows } = await this.db.query(
      `SELECT id, external_id, agent_name, audio_url, status, score, risk_level, is_automatic_fail, created_at
       FROM calls ${where}
       ORDER BY created_at DESC
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams,
    );

    return {
      items: rows.map((r: any) => ({ ...r, score: Number(r.score) })),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  @Get('analytics')
  async analytics() {
    const summaryRes = await this.db.query(`
      SELECT
        COUNT(*)::int AS total_calls,
        COALESCE(ROUND(AVG(score), 1), 0)::float AS avg_score,
        COUNT(*) FILTER (WHERE risk_level = 'HIGH')::int AS high_risk_count,
        COUNT(*) FILTER (WHERE risk_level = 'MEDIUM')::int AS medium_risk_count,
        COUNT(*) FILTER (WHERE risk_level = 'LOW')::int AS low_risk_count,
        COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_count
      FROM calls
    `);

    const trendRes = await this.db.query(`
      SELECT external_id, agent_name, score::float AS score, risk_level, created_at
      FROM calls
      ORDER BY created_at DESC
      LIMIT 10
    `);

    const ruleStatsRes = await this.db.query(`
      SELECT r.name, r.category,
             COUNT(*) FILTER (WHERE COALESCE(crr.override_status, crr.ai_status) = 'PASSED')::int AS passed,
             COUNT(*) FILTER (WHERE COALESCE(crr.override_status, crr.ai_status) = 'FAILED')::int AS failed
      FROM checklist_rules r
      LEFT JOIN call_rule_results crr ON crr.rule_id = r.id
      WHERE r.is_active = TRUE
      GROUP BY r.id, r.name, r.category
      ORDER BY r.name ASC
    `);

    return {
      summary: summaryRes.rows[0],
      trend: trendRes.rows.reverse(),
      ruleStats: ruleStatsRes.rows,
    };
  }

  @Post('upload')
  @HttpCode(202)
  @Roles('ADMIN', 'AUDITOR')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 4 * 1024 * 1024 },
    }),
  )
  async upload(@UploadedFile() file: Express.Multer.File, @Body() body: { agentName?: string }, @Req() req: any) {
    if (!file) throw new BadRequestException('Audio file is required');

    const callId = crypto.randomUUID();
    const agentName = (body?.agentName || '').trim() || 'Agent';
    const externalId = `CALL-${Date.now().toString().slice(-5)}`;
    const audioUrl = `api/v1/calls/${callId}/audio`;
    const mimeType = file.mimetype || 'audio/mpeg';

    const { rows } = await this.db.query(
      `INSERT INTO calls (id, external_id, agent_name, uploaded_by, audio_url, audio_data, audio_mime, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'QUEUED')
       RETURNING id, external_id, agent_name, audio_url, status, score, risk_level, created_at`,
      [callId, externalId, agentName, req.user.id, audioUrl, file.buffer, mimeType],
    );
    const call = rows[0];

    await this.db.query(`INSERT INTO audit_jobs (call_id, status) VALUES ($1, 'QUEUED')`, [call.id]);
    await this.db.query(
      `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
       VALUES ($1, 'CALL_UPLOADED', 'CALL', $2, $3)`,
      [req.user.id, call.id, `Uploaded ${call.external_id} for ${agentName}`],
    );

    if (process.env.VERCEL) {
      await this.processCallInBackground(call.id, file.buffer, mimeType);
    } else {
      setImmediate(() => this.processCallInBackground(call.id, file.buffer, mimeType));
    }

    return { ...call, score: Number(call.score) };
  }

  @Get(':id/audio')
  async streamAudio(@Param('id') id: string, @Req() req: any, @Res() res: Response) {
    const { rows } = await this.db.query(
      'SELECT audio_url, audio_data, audio_mime FROM calls WHERE id = $1',
      [id],
    );
    if (rows.length === 0) throw new NotFoundException('Call not found');

    let buffer: Buffer;
    let mimeType = rows[0].audio_mime || 'audio/mpeg';

    if (rows[0].audio_data) {
      buffer = Buffer.isBuffer(rows[0].audio_data) ? rows[0].audio_data : Buffer.from(rows[0].audio_data);
    } else {
      const fallbackPath = path.join(process.cwd(), 'public', 'uploads', 'sample.mp3');
      if (!fs.existsSync(fallbackPath)) throw new NotFoundException('Audio file not found');
      buffer = fs.readFileSync(fallbackPath);
    }

    const total = buffer.length;
    const range = req.headers?.range;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', mimeType);

    if (range) {
      const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
      const start = parseInt(startStr, 10) || 0;
      const end = endStr ? Math.min(total - 1, parseInt(endStr, 10)) : total - 1;
      const chunk = buffer.subarray(start, end + 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(chunk.length));
      return res.send(chunk);
    }

    res.setHeader('Content-Length', String(total));
    return res.send(buffer);
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const callRes = await this.db.query(
      `SELECT id, external_id, agent_name, uploaded_by, audio_url, status, score, risk_level, is_automatic_fail, transcript, submitted_at, created_at
       FROM calls WHERE id = $1`,
      [id],
    );
    if (callRes.rows.length === 0) throw new NotFoundException('Call not found');

    const resultsRes = await this.db.query(
      `SELECT r.id AS rule_id, r.name, r.description, r.required_phrase, r.category, r.points, r.is_critical_fail,
              crr.ai_status, crr.ai_reason, crr.override_status, crr.override_justification
       FROM call_rule_results crr
       JOIN checklist_rules r ON r.id = crr.rule_id
       WHERE crr.call_id = $1
       ORDER BY r.created_at ASC`,
      [id],
    );

    const notesRes = await this.db.query(
      `SELECT n.id, n.timestamp_ms, n.text, n.created_at, u.name AS author_name
       FROM call_notes n
       LEFT JOIN users u ON u.id = n.author_id
       WHERE n.call_id = $1
       ORDER BY n.timestamp_ms ASC, n.created_at ASC`,
      [id],
    );

    const jobRes = await this.db.query(
      `SELECT status, error_message, started_at, completed_at FROM audit_jobs WHERE call_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [id],
    );

    return {
      call: { ...callRes.rows[0], score: Number(callRes.rows[0].score) },
      results: resultsRes.rows,
      notes: notesRes.rows,
      job: jobRes.rows[0] || null,
    };
  }

  @Post(':id/override')
  @HttpCode(200)
  @Roles('ADMIN', 'AUDITOR')
  async override(
    @Param('id') id: string,
    @Body() body: { ruleId?: string; status?: string; justification?: string },
    @Req() req: any,
  ) {
    const { ruleId, status, justification = 'Manual Auditor Override' } = body || {};
    if (!ruleId || !status || !['PASSED', 'FAILED'].includes(status)) {
      throw new BadRequestException('ruleId and status (PASSED|FAILED) are required');
    }

    const updated = await this.db.query(
      `UPDATE call_rule_results
       SET override_status = $1, override_justification = $2, overridden_by = $3, updated_at = NOW()
       WHERE call_id = $4 AND rule_id = $5
       RETURNING id`,
      [status, justification, req.user.id, id, ruleId],
    );
    if (updated.rowCount === 0) throw new NotFoundException('Call rule result not found');

    const call = await this.recomputeCallScore(id);
    await this.db.query(
      `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
       VALUES ($1, 'RULE_OVERRIDDEN', 'CALL', $2, $3)`,
      [req.user.id, id, `Overrode rule ${ruleId} to ${status}`],
    );

    this.db.broadcast({
      type: 'CALL_UPDATED',
      callId: call.id,
      externalId: call.external_id,
      agentName: call.agent_name,
      score: Number(call.score),
      riskLevel: call.risk_level,
      status: call.status,
      timestamp: new Date().toISOString(),
    });

    return { ...call, score: Number(call.score) };
  }

  @Post(':id/notes')
  @Roles('ADMIN', 'AUDITOR')
  async addNote(@Param('id') id: string, @Body() body: { timestampMs?: number; text?: string }, @Req() req: any) {
    if (!body?.text) throw new BadRequestException('Note text is required');
    const check = await this.db.query('SELECT id FROM calls WHERE id = $1', [id]);
    if (check.rows.length === 0) throw new NotFoundException('Call not found');

    const { rows } = await this.db.query(
      `INSERT INTO call_notes (call_id, author_id, timestamp_ms, text)
       VALUES ($1, $2, $3, $4)
       RETURNING id, timestamp_ms, text, created_at`,
      [id, req.user.id, Math.max(0, Number(body.timestampMs) || 0), body.text],
    );
    return { ...rows[0], author_name: req.user.name };
  }

  @Post(':id/submit')
  @HttpCode(200)
  @Roles('ADMIN', 'AUDITOR')
  async submit(@Param('id') id: string, @Req() req: any) {
    const check = await this.db.query('SELECT id FROM calls WHERE id = $1', [id]);
    if (check.rows.length === 0) throw new NotFoundException('Call not found');

    await this.recomputeCallScore(id);
    const { rows } = await this.db.query(
      `UPDATE calls
       SET status = 'COMPLETED', submitted_at = NOW()
       WHERE id = $1
       RETURNING id, external_id, agent_name, audio_url, status, score, risk_level, is_automatic_fail, transcript, submitted_at, created_at`,
      [id],
    );

    await this.db.query(
      `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
       VALUES ($1, 'AUDIT_SUBMITTED', 'CALL', $2, $3)`,
      [req.user.id, id, `Submitted final audit for ${rows[0].external_id}`],
    );

    return { ...rows[0], score: Number(rows[0].score) };
  }

  @Delete(':id')
  @Roles('ADMIN')
  async remove(@Param('id') id: string, @Req() req: any) {
    const { rows } = await this.db.query('DELETE FROM calls WHERE id = $1 RETURNING id, external_id', [id]);
    if (rows.length === 0) throw new NotFoundException('Call not found');

    await this.db.query(
      `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details)
       VALUES ($1, 'CALL_DELETED', 'CALL', $2, $3)`,
      [req.user.id, rows[0].id, `Deleted call ${rows[0].external_id}`],
    );

    return { success: true };
  }
}
