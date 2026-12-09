import bcrypt from 'bcrypt';
import { pool } from './pool';
import { runMigrations } from './migrate';

export const SAMPLE_TRANSCRIPT = {
  fullText:
    'Hello, VoiceGuard support. My name is Alex. This call is recorded for quality assurance. Could I please get your email address for the account? Yes it is demo@test.com. Perfect, your booking is confirmed. Thank you for calling, have a great day!',
  words: [
    { word: 'Hello,', startMs: 500, endMs: 900, speaker: 0 },
    { word: 'VoiceGuard', startMs: 950, endMs: 1400, speaker: 0 },
    { word: 'support.', startMs: 1450, endMs: 1900, speaker: 0 },
    { word: 'My', startMs: 2000, endMs: 2200, speaker: 0 },
    { word: 'name', startMs: 2250, endMs: 2500, speaker: 0 },
    { word: 'is', startMs: 2550, endMs: 2700, speaker: 0 },
    { word: 'Alex.', startMs: 2750, endMs: 3300, speaker: 0 },
    { word: 'This', startMs: 3500, endMs: 3750, speaker: 0 },
    { word: 'call', startMs: 3800, endMs: 4050, speaker: 0 },
    { word: 'is', startMs: 4100, endMs: 4250, speaker: 0 },
    { word: 'recorded.', startMs: 4300, endMs: 4900, speaker: 0 },
    { word: 'Could', startMs: 5100, endMs: 5400, speaker: 0 },
    { word: 'I', startMs: 5450, endMs: 5550, speaker: 0 },
    { word: 'get', startMs: 5600, endMs: 5800, speaker: 0 },
    { word: 'your', startMs: 5850, endMs: 6100, speaker: 0 },
    { word: 'email?', startMs: 6150, endMs: 6800, speaker: 0 },
    { word: 'Yes', startMs: 8000, endMs: 8400, speaker: 1 },
    { word: 'it', startMs: 8450, endMs: 8650, speaker: 1 },
    { word: 'is', startMs: 8700, endMs: 8900, speaker: 1 },
    { word: 'demo@test.com.', startMs: 8950, endMs: 10800, speaker: 1 },
    { word: 'Perfect,', startMs: 11800, endMs: 12300, speaker: 0 },
    { word: 'thank', startMs: 12500, endMs: 12900, speaker: 0 },
    { word: 'you.', startMs: 12950, endMs: 13400, speaker: 0 },
  ],
  sttProvider: 'MOCK',
  language: 'en',
};

export async function runSeed(dbPool: any = pool) {
  await runMigrations(dbPool);

  const users = [
    { name: 'Admin User', email: 'admin@voiceguard.ai', pass: 'Admin123!', role: 'ADMIN' },
    { name: 'QA Auditor', email: 'auditor@voiceguard.ai', pass: 'Auditor123!', role: 'AUDITOR' },
    { name: 'Agent Viewer', email: 'viewer@voiceguard.ai', pass: 'Viewer123!', role: 'VIEWER' },
  ];

  const userIds: Record<string, string> = {};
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

  const existingRules = await dbPool.query('SELECT id, name, points, is_critical_fail FROM checklist_rules');
  const rules = existingRules.rows;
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

if (require.main === module) {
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
