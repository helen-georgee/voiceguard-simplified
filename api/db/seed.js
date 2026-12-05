import bcrypt from 'bcrypt';
import { fileURLToPath } from 'url';
import { pool } from './pool.js';
import { runMigrations } from './migrate.js';
import { SAMPLE_TRANSCRIPT } from '../services.js';

export async function runSeed(dbPool = pool) {
  await runMigrations(dbPool);

  // 1. Seed 3 demo users across the 3 RBAC roles
  const users = [
    { name: 'Admin User', email: 'admin@voiceguard.ai', pass: 'Admin123!', role: 'ADMIN' },
    { name: 'QA Auditor', email: 'auditor@voiceguard.ai', pass: 'Auditor123!', role: 'AUDITOR' },
    { name: 'Agent Viewer', email: 'viewer@voiceguard.ai', pass: 'Viewer123!', role: 'VIEWER' },
  ];

  const userIds = {};
  for (const u of users) {
    const existing = await dbPool.query('SELECT id FROM users WHERE email = $1', [u.email]);
    if (existing.rows.length > 0) {
      userIds[u.role] = existing.rows[0].id;
    } else {
      const hash = await bcrypt.hash(u.pass, 10);
      const inserted = await dbPool.query(
        'INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id',
        [u.name, u.email, hash, u.role],
      );
      userIds[u.role] = inserted.rows[0].id;
    }
  }

  // 2. Seed compliance rules if none exist
  const existingRules = await dbPool.query('SELECT id, name, points, is_critical_fail FROM checklist_rules');
  let rules = existingRules.rows;
  if (rules.length === 0) {
    const defaultRules = [
      ['Greeting Check', 'Agent introduces themselves clearly', 'name is', 'Greeting', 10, false],
      ['Recording Disclosure', 'Agent informs caller that call is recorded', 'recorded', 'Compliance', 15, true],
      ['Contact Verification', 'Agent collects customer email or phone number', 'email', 'Process', 15, true],
      ['Closing Check', 'Agent thanks the customer before ending the call', 'thank', 'Closing', 10, false],
    ];
    for (const r of defaultRules) {
      const res = await dbPool.query(
        `INSERT INTO checklist_rules (name, description, required_phrase, category, points, is_critical_fail)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, name, points, is_critical_fail`,
        r,
      );
      rules.push(res.rows[0]);
    }
  }

  // 3. Seed realistic demo calls if none exist
  const existingCalls = await dbPool.query('SELECT COUNT(*)::int AS count FROM calls');
  if (existingCalls.rows[0].count === 0) {
    const demoCalls = [
      { ext: 'CALL-101', agent: 'Alex Morgan', status: 'COMPLETED', score: 100, risk: 'LOW', autoFail: false, passCount: 4 },
      { ext: 'CALL-102', agent: 'Sarah Chen', status: 'NEEDS_REVIEW', score: 70, risk: 'HIGH', autoFail: true, passCount: 3 },
      { ext: 'CALL-103', agent: 'James Patel', status: 'AUDITED', score: 80, risk: 'MEDIUM', autoFail: false, passCount: 3 },
      { ext: 'CALL-104', agent: 'Alex Morgan', status: 'COMPLETED', score: 100, risk: 'LOW', autoFail: false, passCount: 4 },
      { ext: 'CALL-105', agent: 'Elena Ortiz', status: 'NEEDS_REVIEW', score: 40, risk: 'HIGH', autoFail: true, passCount: 2 },
      { ext: 'CALL-106', agent: 'Sarah Chen', status: 'COMPLETED', score: 80, risk: 'MEDIUM', autoFail: false, passCount: 3 },
    ];

    for (let i = 0; i < demoCalls.length; i++) {
      const dc = demoCalls[i];
      const callRes = await dbPool.query(
        `INSERT INTO calls (external_id, agent_name, uploaded_by, audio_url, status, score, risk_level, is_automatic_fail, transcript, submitted_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW() - ($11 || ' hours')::interval)
         RETURNING id`,
        [
          dc.ext,
          dc.agent,
          userIds.AUDITOR,
          'uploads/sample.mp3',
          dc.status,
          dc.score,
          dc.risk,
          dc.autoFail,
          JSON.stringify(SAMPLE_TRANSCRIPT),
          dc.status === 'COMPLETED' ? new Date() : null,
          String((demoCalls.length - i) * 3),
        ],
      );
      const callId = callRes.rows[0].id;

      for (let rIdx = 0; rIdx < rules.length; rIdx++) {
        const rule = rules[rIdx];
        const passed = rIdx < dc.passCount;
        await dbPool.query(
          `INSERT INTO call_rule_results (call_id, rule_id, ai_status, ai_reason)
           VALUES ($1, $2, $3, $4)`,
          [
            callId,
            rule.id,
            passed ? 'PASSED' : 'FAILED',
            passed ? `Satisfied "${rule.name}" in transcript.` : `Missing requirement for "${rule.name}".`,
          ],
        );
      }

      await dbPool.query(
        `INSERT INTO audit_jobs (call_id, status, started_at, completed_at) VALUES ($1, 'COMPLETED', NOW(), NOW())`,
        [callId],
      );

      if (i === 1) {
        await dbPool.query(
          `INSERT INTO call_notes (call_id, author_id, timestamp_ms, text) VALUES ($1, $2, 2100, $3)`,
          [callId, userIds.AUDITOR, 'Recording disclosure was missed at start of call.'],
        );
      }
    }

    await dbPool.query(
      `INSERT INTO activity_logs (user_id, action, entity_type, details) VALUES ($1, 'SEED_COMPLETED', 'SYSTEM', 'Initialized demo calls, rules, and RBAC accounts')`,
      [userIds.ADMIN],
    );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runSeed()
    .then(() => {
      console.log('Seed completed successfully.');
      return pool.end();
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
